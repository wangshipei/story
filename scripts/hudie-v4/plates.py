"""Prepare 24 fps shots for the second cut, reusing the original A–D plates."""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
V3 = HERE.parent / "hudie-v3"
args = argparse.ArgumentParser(description=__doc__)
args.add_argument("folder", type=Path)
args.add_argument("--timeline", type=Path, default=HERE / "timeline.json")
args.add_argument(
    "ids", nargs="*", help="optionally render specific two-digit shot IDs"
)
opt = args.parse_args()
frames = opt.folder / "frames"
frames.mkdir(parents=True, exist_ok=True)
ff = ["ffmpeg", "-loglevel", "error", "-y"]


def prepare(shot, tmp):
    board, n = shot["board"], shot["duration"] * 24
    if board == "black":
        return
    page, strip = board
    sheet = opt.folder if page in "EFH" else HERE.parents[1] / "storyboard/hudie/v3"
    src = sheet / (page + ".png")
    w, h = map(
        int,
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "stream=width,height",
                "-of",
                "csv=p=0",
                str(src),
            ]
        ).split(b","),
    )
    row = int(strip) - 1
    rows = 2 if page == "H" else 4
    y = round(row * h / rows) + 3
    height = round((row + 1) * h / rows) - 3 - y
    width = min(w, round(height * 1920 / 804))
    still = frames / (shot["id"] + ".png")
    subprocess.run(
        ff
        + [
            "-i",
            src,
            "-vf",
            f"crop={width}:{height}:{(w - width) // 2}:{y}:exact=1",
            "-frames:v",
            "1",
            still,
        ],
        check=True,
    )
    if shot["src"].endswith(".png"):
        return
    # The holdout masks and lighting are indexed by original board position.
    plate = "ABCDEFGH".index(page) * 4 + row + 1
    program = "puddle" if board in ("C1", "C2", "F2") else "rain"
    rgb = subprocess.check_output(
        ff
        + [
            "-i",
            still,
            "-vf",
            "scale=1920:804:flags=lanczos",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    with subprocess.Popen(
        [tmp / program, str(plate), str(n)],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    ) as fx:
        fx.stdin.write(rgb)
        fx.stdin.close()
        subprocess.run(
            ff
            + [
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "-s",
                "1920x804",
                "-framerate",
                "24",
                "-i",
                "-",
                "-vf",
                "scale=out_color_matrix=bt709:out_range=tv",
                "-colorspace",
                "bt709",
                "-color_primaries",
                "bt709",
                "-color_trc",
                "bt709",
                "-pix_fmt",
                "yuv420p",
                "-c:v",
                "libx264",
                "-crf",
                "12",
                "-preset",
                "veryfast",
                opt.folder / shot["src"],
            ],
            stdin=fx.stdout,
            check=True,
        )
        if fx.wait():
            raise RuntimeError(f"Effect failed on {board}")


with tempfile.TemporaryDirectory() as d:
    tmp = Path(d)
    for name in ["rain", "puddle"]:
        subprocess.run(
            ["clang++", "-std=c++17", "-O3", V3 / (name + ".cpp"), "-o", tmp / name],
            check=True,
        )
    for shot in json.loads(opt.timeline.read_text())["shots"]:
        if opt.ids and shot["id"] not in opt.ids:
            continue
        print(shot["id"], shot["board"], flush=True)
        prepare(shot, tmp)
