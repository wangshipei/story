"""Check site metadata, picture length, exact subtitle visibility and audio parity.
Run after bash scripts/hudie-v4/build.sh and node site/build.js.
"""

import json
import subprocess
from pathlib import Path

import numpy as np

site = Path(__file__).resolve().parents[2] / "site"

data = json.loads(
    (site / "film-data.js").read_text().split(" = ", 1)[1].strip().removesuffix(";")
)
p = next(x for x in data["projects"] if x["project"]["id"] == "hudie")
revision = p["project"]["revision"]
src = site / "media/hudie" / revision
assert revision in ("v4", "v5") and p["project"]["durationAnimatic"] == "01:11"
assert [s["tc"] for s in p["cues"]] == [
    0,
    4,
    8,
    13,
    17,
    20,
    24,
    27,
    31,
    34,
    39,
    43,
    47,
    50,
    53,
    56,
    60,
    64,
    69,
]
assert p["shots"][17]["subtitle"] == "还是温的。"
assert [s["status"] for s in p["pipeline"]] == ["done"] * 3 + ["pending"] * 3
srt = src.joinpath("subtitles.srt").read_text().strip()
assert srt == "\n\n".join(
    str(c["index"]) + "\n" + c["start"] + " --> " + c["end"] + "\n" + c["text"]
    for c in p["srtEntries"]
)
for shot in p["shots"]:
    for key in ("rawImg", "subImg"):
        url, version = shot[key].split("?")
        assert version == "v=20261231" + revision and (site / url).stat().st_size > 0
variants = {}
for f in ("sub", "clean"):
    path = src / (f + ".mp4")
    info = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", path]
        )
    )
    v, a = info["streams"]
    assert (
        int(v["nb_frames"]) == 1704
        and float(v["duration"]) == float(a["duration"]) == 71
    )
    assert v["avg_frame_rate"] == "24/1" and v["width"] == 1920 and v["height"] == 804
    audio = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", path, "-vn", "-c:a", "copy", "-f", "adts", "-"]
    )
    frames = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            path,
            "-vf",
            "crop=1400:100:260:668,scale=560:40,format=gray",
            "-an",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    variants[f] = (
        audio,
        np.frombuffer(frames, dtype=np.uint8).reshape(-1, 40, 560).astype("int16"),
    )
assert variants["sub"][0] == variants["clean"][0]
diff = np.abs(variants["sub"][1] - variants["clean"][1])
visible = (diff > 50).sum((1, 2)) > 80
change = np.where(np.diff(np.r_[0, visible, 0]))[0]
expected = np.rint(
    np.array([4.25, 7.875, 13.75, 16.625, 50, 53.8, 54, 56.6, 57.5, 59.5, 64.8, 68])
    * 24
)
print("Subtitle visibility boundaries", change)
assert np.all(change == expected)
print("Verified timing, audio parity, six actual subtitle windows, delivery status")
