"""Build the 60 s 48 kHz stereo Sound foley mix for 蝴蝶.
Usage: python3 scripts/hudie-v3/mix.py storyboard/hudie/v3 [--stems]
Requires numpy, scipy, soundfile, and ffmpeg. All source FLACs are local.
"""

import argparse
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal as sg

args = argparse.ArgumentParser(description=__doc__)
args.add_argument("folder", type=Path)
args.add_argument("--stems", action="store_true", help="write pre-master mix stems")
opt = args.parse_args()
folder = opt.folder
S = 48000


def n(t):
    return round(t * S)


def db(x):
    return 10.0 ** (x / 20.0)


tracks = defaultdict(lambda: np.zeros((n(60), 2)))
src = {}
for f in (folder / "audio").glob("*.flac"):
    data, sr = sf.read(f)
    if sr != S or data.ndim != 2 or data.shape[1] != 2:
        raise ValueError(f"{f} must be stereo 48 kHz")
    src[f.stem] = data


def filt(y, hz, kind="low", order=2):
    return sg.sosfilt(sg.butter(order, hz, kind, fs=S, output="sos"), y, axis=0)


def env(t, points):
    return np.interp(t, *zip(*points))[:, None]


def put(
    track,
    name,
    at,
    a,
    b,
    gain=0,
    pan=0,
    speed=1,
    fi=0.015,
    fo=0.045,
    lp=0,
    hp=35,
    echo=False,
    flip=False,
):
    y = src[name][n(a) : n(b)].copy()
    if flip:
        y = y[:, ::-1]
    if speed != 1:
        y = sg.resample_poly(y, 100, round(speed * 100), axis=0)
    if hp:
        y = filt(y, hp, "high")
    if lp:
        y = filt(y, lp)
    t = np.arange(len(y)) / S
    amp = db(env(t + at, gain)) if type(gain) == list else db(gain)
    p = env(t + at, pan) if type(pan) == list else pan
    y *= (
        np.sqrt(1 + np.array([-1, 1]) * p)
        * amp
        * np.minimum(np.clip(t / fi, 0, 1), np.clip((t[-1] - t) / fo, 0, 1))[:, None]
    )
    i = n(at)
    tracks[track][i : i + len(y)] += y
    if echo:
        w = filt(y, 3600)
        for delay, wt in [
            (0.016, 0.13),
            (0.029, 0.1),
            (0.047, 0.066),
            (0.072, 0.044),
            (0.126, 0.025),
        ]:
            j = i + n(delay)
            tracks[track][j : j + len(w)] += w[:, ::-1] * wt


# Street scene. Change depth at the cut indoors.
put(
    "street",
    "street",
    0,
    0.12,
    25.62,
    [
        (0, 17),
        (5, 17),
        (12, 17),
        (15.92, 21),
        (16.06, -15),
        (18.87, -16),
        (19.06, 20),
        (23, 18),
        (25.5, 10),
    ],
    fi=0.22,
    fo=0.009,
)
put("street", "street", 15.7, 6, 9.8, 13, lp=900, fi=0.35, fo=0.45)
put(
    "rain", "canopy", 0, 1, 10, [(0, 2), (4, 1), (7, 4), (9, 0)], lp=5200, fi=0.32, fo=1
)
put(
    "rain",
    "canopy",
    8.45,
    0.18,
    7.8,
    [(8.45, 12), (10.1, 11), (12, 7), (15.9, 1)],
    fi=0.25,
    fo=0.18,
    flip=True,
)
put(
    "rain",
    "canopy",
    18.93,
    5.2,
    11.77,
    [(18.93, 10), (21, 13), (22.9, 11), (23.2, 4), (25.5, 1)],
    fi=0.22,
    fo=0.008,
)
put("hands", "palm", 0.5, 0.2, 2.26, 17, -0.14, 0.83, echo=True)
put("hands", "palm", 3.45, 2.65, 3.6, 14, -0.1, 0.78)
put("hands", "card", 5.6, 0.1, 0.66, 16, 0.21, 0.72, lp=5000)
put("umbrella", "umbrella", 7.87, 0.12, 2.2, -0.7, 0.29, 0.87, echo=True)
put(
    "steps",
    "steps",
    9.92,
    0.08,
    5.9,
    [(9.92, 12), (12.6, 10), (15.74, 0)],
    [(10, 0.22), (15.8, -0.22)],
    0.98,
    echo=True,
)
put("steps", "steps", 19.25, 3.18, 7.7, 8, -0.04, 1.05)
put("steps", "steps", 34.92, 0.09, 3.24, 10, [(35, -0.21), (39, 0.03)], 0.77, echo=True)
put("steps", "steps", 38.94, 5.14, 5.76, 9, 0.15, 0.69)
# Return of acoustic perspective
put(
    "low",
    "street",
    25.52,
    7,
    15,
    [(25.52, 2), (27, 7), (30, 13), (33, 10)],
    lp=145,
    fi=1.35,
    fo=1.2,
)
put("low", "umbrella", 25.95, 0.49, 1.72, -9, 0.02, 0.45, fi=0.087, lp=330, fo=0.6)
put(
    "street",
    "street",
    28,
    12,
    27.81,
    [(28, -10), (30, 3), (31.8, 16), (35, 21), (40, 20), (43, 16)],
    fi=1.6,
    fo=2,
)
put(
    "street",
    "street",
    41,
    1.5,
    20.5,
    [(41, 13), (45.9, 16), (46.22, -8), (50.7, -8), (51.2, 18), (55, 18), (59, 16)],
    fi=2,
    fo=0.88,
    flip=True,
)
put("street", "street", 45.5, 3.3, 9.9, 13, lp=1600, fi=0.7, fo=1)
put("rain", "canopy", 31, 0.2, 11.94, [(31, -3), (35, 5), (39, 7), (42, 4)], fi=2, fo=1)
put("rain", "canopy", 41, 1, 6.3, 2, fi=1.3, fo=0.54, flip=True)
put("rain", "canopy", 50.77, 1, 10.23, [(51, 6), (54, 3), (59, 0)], fi=0.7, fo=1)
put("umbrella", "umbrella", 39.07, 2.68, 6.14, 10, -0.03, 0.95, echo=True)
put("umbrella", "umbrella", 42.81, 6.04, 6.82, -7, -0.07, 0.86, echo=True, lp=5500)
put("umbrella", "umbrella", 44.1, 6.09, 7.03, -3.5, 0.04, 1, echo=True)
put("card", "card", 46.04, 0.03, 2.34, 18, 0.02, 0.95, echo=True)
put("card", "card", 48.5, 4.55, 5.21, 8, 0.05, 0.91, echo=True)
put("card", "palm", 49.21, 4.36, 4.97, 6, 0.16, 0.77, lp=3100, echo=True)
put("card", "card", 49.4, 3.03, 4.2, 17, -0.14, 0.76, lp=4500)
put("hands", "palm", 51.28, 2.5, 3.25, 15, 0.04, 0.65)
put("hands", "palm", 54.66, 0.14, 0.78, 13, -0.1, 0.6)
put(
    "car",
    "brake",
    21.23,
    0.06,
    4.33,
    [(21.23, -5), (22.8, 4), (23.9, 9), (25.5, 10)],
    [(21.23, -0.65), (24.3, -0.16), (25.5, 0.29)],
    fi=0.8,
    fo=0.008,
)
put(
    "car",
    "skid",
    23.64,
    0.05,
    1.24,
    -6,
    [(23.64, -0.24), (25.5, 0.25)],
    0.64,
    fi=0.15,
    fo=0.011,
    lp=5100,
)


# Damped contact of two small full bottles
def clink(at, a, p, g=0, rate=1):
    put(
        "glass",
        "bottles",
        at - 0.086,
        a - 0.086,
        a + 0.355,
        15 + g,
        p,
        rate,
        echo=True,
        lp=9000,
    )
    t = np.arange(n(0.45)) / S
    for f, amp, tau, side in [
        (940, 0.035, 0.036, -0.12),
        (1083, 0.032, 0.043, 0.1),
        (2230, 0.018, 0.032, -0.14),
        (3180, 0.016, 0.029, 0.14),
        (410, 0.085, 0.021, 0.02),
    ]:
        h = (
            amp
            * np.exp(-t / tau)
            * np.sin(t * f * rate * 2 * np.pi)
            * (1 - np.exp(-t / 0.00038))
        )
        i = n(at)
        tracks["glass"][i : i + len(h)] += (
            h[:, None] * db(g) * np.sqrt(1 + np.array([-1, 1]) * (p + side))
        )


clink(16.73, 0.56, 0.13, 0, 0.99)
clink(16.92, 1.56, 0.14, -5, 1.024)
clink(18.22, 4.96, 0.17, -4, 0.98)
clink(52.04, 3.25, 0.07, 1, 1.012)
clink(52.19, 1.56, 0.08, -5, 0.993)
clink(55.58, 4.96, -0.05, -2, 0.984)
clink(55.77, 0.56, 0.05, -9, 0.996)
mix = sum(tracks.values())
for k, v in tracks.items():
    print(
        k,
        round(20 * np.log10(abs(v).max()), 1),
        round(20 * np.log10(np.sqrt(np.mean(v**2))), 1),
    )
    if opt.stems:
        (folder / "stems").mkdir(exist_ok=True)
        sf.write(folder / "stems" / (k + ".wav"), v, S, subtype="FLOAT")
out = 0.62 * np.tanh(mix * db(4.6) / 0.62)
with tempfile.TemporaryDirectory() as tmp:
    temp = Path(tmp) / "premaster.wav"
    sf.write(temp, out, S, subtype="PCM_24")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-i",
            str(temp),
            "-af",
            "volume=1.4dB",
            "-c:a",
            "pcm_s24le",
            str(folder / "mix.wav"),
        ],
        check=True,
    )
