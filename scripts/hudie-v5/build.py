"""Replace shots 16–17 and align the subtitle carried over from shot 15.
Run from the repo with python3 scripts/hudie-v5/build.py. Uses the same
MIX_PYTHON audio environment as scripts/hudie-v4/build.sh.
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
V4 = HERE.parent / "hudie-v4"
SOURCE = ROOT / "storyboard/hudie/v5"
MEDIA = ROOT / "site/media/hudie"
FF = ["ffmpeg", "-v", "error", "-y"]
MIX_PYTHON = os.environ.get("MIX_PYTHON", sys.executable)


def run(*cmd):
    subprocess.run(cmd, check=True)


def patch(tmp, variant):
    start = 53 if variant == "sub.mp4" else 56
    original = MEDIA / "v4" / variant
    fmt = tmp / "piece-%d.mp4"
    run(
        *FF,
        "-i",
        original,
        "-an",
        "-c:v",
        "copy",
        "-f",
        "segment",
        "-segment_times",
        f"{start},64",
        "-reset_timestamps",
        "1",
        fmt,
    )
    files = tmp / "cut.txt"
    carry = "file previous/sub.mp4\nduration 3\n" if start == 53 else ""
    files.write_text(
        f"file piece-0.mp4\nduration {start}\n{carry}file {variant}\nduration 8\nfile piece-2.mp4\n"
    )
    target = tmp / ("new-" + variant)
    run(
        *FF,
        "-f",
        "concat",
        "-i",
        files,
        "-i",
        SOURCE / "mix.wav",
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        target,
    )

    # Removing the unchanged pictures would mean a timing or GOP boundary error.
    def hashes(path):
        out = subprocess.check_output([*FF, "-i", path, "-an", "-f", "framemd5", "-"])
        return [
            line.split(b",")[-1]
            for line in out.splitlines()
            if not line.startswith(b"#")
        ]

    a, b = hashes(original), hashes(target)
    assert len(a) == len(b) == 1704
    changed = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
    assert all(start * 24 <= i < 64 * 24 for i in changed)
    assert set(range(56 * 24, 64 * 24)).issubset(changed)
    print(
        variant, len(a) - len(changed), "frames retained, 192 new pictures", flush=True
    )
    target.replace(MEDIA / "v5" / variant)


def build(tmp):
    old = json.loads((V4 / "timeline.json").read_text())
    replacements = json.loads((HERE / "shots.json").read_text())
    shots = [dict(old["shots"][int(s["id"]) - 1], **s) for s in replacements]
    cues = [
        dict(c, start=max(c["start"] - 56, 0), end=c["end"] - 56, margin=5)
        for c in old["cues"]
        if c["end"] > 56 and c["start"] < 64
    ]
    timeline = tmp / "timeline.json"
    timeline.write_text(json.dumps(dict(old, shots=shots, cues=cues)))
    run(sys.executable, V4 / "plates.py", SOURCE, "--timeline", timeline)
    run(MIX_PYTHON, V4 / "mix.py", SOURCE, "--seated")
    run(*FF, "-ss", "56", "-t", "8", "-i", SOURCE / "mix.wav", tmp / "excerpt.wav")
    run(
        sys.executable,
        HERE.parent / "hudie-v3/edit.py",
        timeline,
        "--source",
        SOURCE,
        "--audio",
        tmp / "excerpt.wav",
        "--out",
        tmp,
        "--thumbnails",
        "--crf",
        "19",
    )
    # The line crossing the cut starts on shot 15. Keep its baseline fixed
    # from 54 s through 56.583 s without moving the preceding invitation cue.
    previous = dict(old["shots"][14], src=str(SOURCE.parent / "v4/frames/15.png"))
    if not Path(previous["src"]).is_file():
        run(sys.executable, V4 / "plates.py", SOURCE.parent / "v4", "15")
    carry = [
        dict(
            c,
            start=max(0, c["start"] - 53),
            end=min(3, c["end"] - 53),
            margin=5 if c["start"] >= 54 else 35,
        )
        for c in old["cues"]
        if c["end"] > 53 and c["start"] < 56
    ]
    timeline.write_text(json.dumps(dict(old, shots=[previous], cues=carry)))
    run(
        sys.executable,
        HERE.parent / "hudie-v3/edit.py",
        timeline,
        "--audio",
        tmp / "excerpt.wav",
        "--out",
        tmp / "previous",
        "--thumbnails",
        "--crf",
        "19",
    )
    for variant in ("clean.mp4", "sub.mp4"):
        patch(tmp, variant)
    for name in ("subtitles.srt", "poster.jpg"):
        shutil.copy2(MEDIA / "v4" / name, MEDIA / "v5" / name)
    for folder in ("raw", "sub"):
        shutil.copytree(
            MEDIA / "v4" / folder, MEDIA / "v5" / folder, dirs_exist_ok=True
        )
        shutil.copytree(tmp / folder, MEDIA / "v5" / folder, dirs_exist_ok=True)
    # Shot 16 opens on the previous cue. Keep the board on its own line.
    for num, at in [("15", "55"), ("16", "58.5")]:
        run(
            *FF,
            "-ss",
            at,
            "-i",
            MEDIA / "v5/sub.mp4",
            "-frames:v",
            "1",
            "-q:v",
            "2",
            "-vf",
            "scale=960:402:flags=lanczos",
            MEDIA / f"v5/sub/{num}.jpg",
        )
    run(
        *FF,
        "-i",
        MEDIA / "v5/sub/%02d.jpg",
        "-vf",
        "scale=480:-2,tile=4x5:padding=3:color=black",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        SOURCE / "contact.jpg",
    )


if not all(
    (MEDIA / "v4" / file).exists()
    for file in ["clean.mp4", "sub.mp4", "poster.jpg", "subtitles.srt"]
):
    run("bash", V4 / "build.sh")
(MEDIA / "v5").mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=SOURCE) as tempdir:
    build(Path(tempdir))
