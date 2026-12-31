#!/usr/bin/env python3
"""Frame-accurate 24 fps assembly for 蝴蝶. Requires FFmpeg, ffprobe and Pillow.

python3 edit.py timeline.json --out export
Paths in the manifest are relative to the timeline. --source overrides this base.
For each shot, src can be a clip, a still (explicit storyboard), or "black".
"in" and duration use seconds, frames overrides duration. x/y anchor the crop.
No missing clips or short takes are silently replaced with stills.
"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1920, 804, 24
FF = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y"]
FONT = "/System/Library/Fonts/Supplemental/Songti.ttc"


def frames(shot):
    return int(shot["frames"]) if "frames" in shot else round(FPS * shot["duration"])


def timestamp(frame):
    seconds, milliseconds = divmod(round(frame * 1000 / FPS), 1000)
    minutes, seconds = divmod(seconds, 60)
    return f"{minutes//60:02}:{minutes%60:02}:{seconds:02},{milliseconds:03}"


def write_titles(cues, tmp, total, font):
    captions, blocks, prev = [], [], 0
    face = ImageFont.truetype(font, 58, index=6 if font == FONT else 0)
    for i, cue in enumerate(cues, 1):
        a, b = [round(cue[k] * FPS) for k in ("start", "end")]
        text = cue["text"]
        if not (prev <= a < b <= total and text.strip()):
            raise ValueError(f"Invalid cue {i}")
        prev = b
        blocks.append(f"{i}\n{timestamp(a)} --> {timestamp(b)}\n{text}\n")
        line = Image.new("RGBA", (W, 100))
        draw = ImageDraw.Draw(line)
        if draw.textlength(text, font=face) > W * .85:
            raise ValueError(f"Cue too wide: {text}")
        for offset, color, stroke in [(1, (0, 0, 0, 188), 3), (0, (250, 247, 236, 247), 0)]:
            draw.text((W // 2, 50 + offset), text, font=face, anchor="mm",
                      fill=color, stroke_width=stroke)
        path = tmp / f"title{i}.png"
        line.save(path)
        captions.append((a, b, path))
    (tmp / "subtitles.srt").write_text("\n".join(blocks), encoding="utf8")
    return captions


def decode(shot, base, stream, grain):
    src = shot["src"]
    n = frames(shot)
    start = shot.get("in", 0)
    x, y = [shot.get(key, .5) for key in ("x", "y")]
    if not (n > 0 and start >= 0 and 0 <= x <= 1 and 0 <= y <= 1):
        raise ValueError(shot)
    cmd = FF + ["-progress", "pipe:2"]
    if src == "black":
        cmd += ["-f", "lavfi", "-i", f"color=black:s={W}x{H}:r={FPS}"]
    else:
        path = base / src
        still = path.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")
        cmd += ["-framerate", str(FPS)] if still else ["-ss", str(start)]
        cmd += ["-i", str(path)]
        vf = [
            f"scale={W}:{H}:force_original_aspect_ratio=increase:force_divisible_by=2:"
            "flags=lanczos:out_color_matrix=bt709:out_range=tv:reset_sar=1",
            f"crop={W}:{H}:(iw-ow)*{x}:(ih-oh)*{y}",
            "format=yuv420p", "setsar=1",
            f"tpad=stop_mode=clone:stop={n-1}" if still else f"fps={FPS}",
        ]
        if grain:
            vf.append(f"noise=c0s={grain}:c0f=t+u:c0_seed={n+157}")
        cmd += ["-vf", ",".join(vf)]
    cmd += ["-an", "-frames:v", str(n), "-pix_fmt", "yuv420p", "-f", "rawvideo", "pipe:1"]
    result = subprocess.run(cmd, stdout=stream, stderr=subprocess.PIPE, text=True)
    counts = [int(line.split("=")[1]) for line in result.stderr.splitlines() if line.startswith("frame=")]
    if result.returncode or not counts or counts[-1] != n:
        raise RuntimeError(f"Shot {src} requires {n} frames.\n{result.stderr}")


def assemble(data, base, tmp, args):
    total = sum(map(frames, data["shots"]))
    mix = args.audio or base / data["audio"]
    if not mix.is_file():
        raise FileNotFoundError(mix)
    captions = write_titles(data.get("cues", []), tmp, total, args.font)
    cmd = FF + ["-f", "rawvideo", "-s", f"{W}x{H}", "-pix_fmt", "yuv420p",
                "-framerate", str(FPS), "-i", "pipe:0", "-i", str(mix)]
    outputs = [("clean", "clean.mp4")]
    filters = []
    if captions and not args.clean_only:
        filters.append("[0:v]split[clean][c0]")
        for index, (a, b, path) in enumerate(captions):
            cmd += ["-framerate", str(FPS), "-i", str(path)]
            margin = int(data["cues"][index].get("margin", 35))
            filters.append(f"[c{index}][{index+2}:v]overlay=0:H-h-{margin}:"
                           f"enable='between(n,{a},{b-1})'[c{index+1}]")
        outputs.append((f"c{len(captions)}", "sub.mp4"))
    else:
        filters.append("[0:v]null[clean]")
    cmd += ["-filter_complex", ";".join(filters)]
    for label, name in outputs:
        cmd += ["-map", f"[{label}]", "-map", "1:a:0", "-c:v", "libx264",
                "-crf", str(args.crf), "-preset", args.preset, "-g", "48",
                "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709",
                "-color_trc", "bt709", "-color_range", "tv", "-c:a", "aac", "-ar", "48000",
                "-ac", "2", "-b:a", "192k", "-af", f"apad,atrim=end={total/FPS}",
                "-movflags", "+faststart", str(tmp / name)]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        try:
            for shot in data["shots"]:
                print(shot["src"], frames(shot), flush=True)
                decode(shot, base, encoder.stdin, data.get("grain", 4))
            encoder.stdin.close()
            if encoder.wait():
                raise RuntimeError("Encoding failed")
        finally:
            if encoder.poll() is None:
                encoder.kill()
    for _, name in outputs:
        info = json.loads(subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(tmp / name)]))
        v, audio = info["streams"]
        if (v["width"], v["height"], v["avg_frame_rate"], int(v["nb_frames"])) != (W, H, "24/1", total):
            raise RuntimeError(f"Invalid picture: {v}")
        if abs(float(audio["duration"]) - total / FPS) > 1 / FPS:
            raise RuntimeError(f"Audio drift: {audio}")
    print(f"{total} frames, {total/FPS:.3f}s")
    return [name for _, name in outputs] + ["subtitles.srt"]


def thumbnails(data, tmp, output):
    # Sample on the edit timeline so the review board matches grading and titles.
    for variant, directory in (("clean", "raw"), ("sub", "sub")):
        if not (tmp / (variant + ".mp4")).exists():
            continue
        folder = output / directory
        folder.mkdir(exist_ok=True)
        t = 0
        for shot in data["shots"]:
            end = t + frames(shot) / FPS
            onsets = [c for c in data["cues"] if t <= c["start"] < end]
            at = (t + end) / 2
            if onsets:
                at = (onsets[0]["start"] + min(end, onsets[0]["end"])) / 2
            cmd = FF + ["-ss", str(at), "-i", str(tmp / (variant + ".mp4")),
                        "-frames:v", "1", "-q:v", "2"]
            if directory == "raw" and shot["id"] == "03":
                subprocess.run(cmd + [str(output / "poster.jpg")], check=True)
            subprocess.run(cmd + ["-vf", "scale=960:402:flags=lanczos",
                                  str(folder / (shot["id"] + ".jpg"))], check=True)
            t = end


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("timeline", type=Path)
    ap.add_argument("--source", type=Path)
    ap.add_argument("--audio", type=Path)
    ap.add_argument("--out", type=Path, default=Path("export"))
    ap.add_argument("--font", default=FONT)
    ap.add_argument("--crf", type=int, default=17)
    ap.add_argument("--preset", default="fast")
    ap.add_argument("--thumbnails", action="store_true")
    ap.add_argument("--clean-only", action="store_true")
    args = ap.parse_args()
    data = json.loads(args.timeline.read_text(encoding="utf8"))
    args.out.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=args.out) as folder:
        tmp = Path(folder)
        names = assemble(data, args.source or args.timeline.parent, tmp, args)
        if args.thumbnails:
            thumbnails(data, tmp, args.out)
        for name in names:
            (tmp / name).replace(args.out / name)


if __name__ == "__main__":
    main()
