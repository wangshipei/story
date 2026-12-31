"""Build the 71 s 48 kHz stereo Sound score and foley mixes for 蝴蝶.
Usage: python3 scripts/hudie-v4/mix.py storyboard/hudie/v4 [--stems]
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
args.add_argument("--seated", action="store_true", help="V5: both bottles stay together in his lap")
opt = args.parse_args()
folder = opt.folder
S = 48000


def n(t):
    return round(t * S)


def db(x):
    return 10.0 ** (x / 20.0)


tracks = defaultdict(lambda: np.zeros((n(71), 2)))
src = {}
v3 = Path(__file__).resolve().parents[2] / "storyboard/hudie/v3/audio"
music_dir = v3.parents[1] / "v4/audio" if opt.seated else folder / "audio"
for f in [*v3.glob("*.flac"), *music_dir.glob("*.flac")]:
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
    if i < 0 or i + len(y) > n(71):
        raise ValueError(f"Out-of-range cue: {name} at {at}")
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


# The same rain returns to an empty place. The second pass omits the hands.
def awning(at, duration):
    put("street", "street", at, 0.12, 0.12 + duration, 14, fi=0.42, fo=0.88)
    put("rain", "canopy", at, 1, 1 + duration, -1, lp=5200, fi=0.54, fo=1)


awning(0, 9.7)
awning(63.5, 7.5)
put(
    "street",
    "street",
    8.24,
    8.36,
    26.62,
    [
        (8.24, 14),
        (12, 16),
        (16.92, 19),
        (17.08, -15),
        (19.87, -16),
        (20.06, 20),
        (24, 18),
        (26.5, 10),
    ],
    fi=1.46,
    fo=0.009,
)
put("street", "street", 16.7, 6, 9.8, 13, lp=900, fi=0.35, fo=0.45)
put(
    "rain",
    "canopy",
    8.57,
    0.18,
    8.76,
    [(8.57, 9), (11.1, 7), (13, 5), (16.9, 2)],
    fi=0.31,
    fo=0.18,
    flip=True,
)
put(
    "rain",
    "canopy",
    19.93,
    5.2,
    11.77,
    [(19.93, 10), (22, 13), (23.9, 11), (24.2, 4), (26.5, 1)],
    fi=0.22,
    fo=0.008,
)


# Contact sounds: her two hands over his, then a remembered gesture over the cards.
def touch(at, level):
    put("hands", "palm", at, 0.2, 1.75, level, -0.14, 0.83, echo=True)
    put("hands", "card", at + 1.83, 0.1, 0.66, level - 1, 0.21, 0.72, lp=5000)


touch(0.53, 16)
touch(53.14, 14)
put("hands", "palm", 4.5, 2.65, 3.6, 13, -0.1, 0.78)
put("umbrella", "umbrella", 8.02, 0.12, 2.2, -2.4, 0.29, 0.87, echo=True)
put(
    "steps",
    "steps",
    10.92,
    0.08,
    5.9,
    [(10.92, 9), (13.6, 7), (16.74, 0)],
    [(11, 0.22), (16.8, -0.22)],
    0.98,
    echo=True,
)
put("steps", "steps", 20.25, 3.18, 7.7, 8, -0.04, 1.05)
put(
    "car",
    "brake",
    22.23,
    0.06,
    4.33,
    [(22.23, -5), (23.8, 4), (24.9, 9), (26.5, 10)],
    [(22.23, -0.65), (25.3, -0.16), (26.5, 0.29)],
    fi=0.8,
    fo=0.008,
)
put(
    "car",
    "skid",
    24.64,
    0.05,
    1.24,
    -6,
    [(24.64, -0.24), (26.5, 0.25)],
    0.64,
    fi=0.15,
    fo=0.011,
    lp=5100,
)
# He hears only the umbrella and the low component of the street.
put(
    "low",
    "street",
    26.52,
    7,
    17.8,
    [(26.52, 2), (28, 7), (32, 5), (34, 12), (37, 10)],
    lp=145,
    fi=1.35,
    fo=1.2,
)
put("low", "umbrella", 26.95, 0.49, 1.72, -9, 0.02, 0.45, fi=0.087, lp=330, fo=0.6)
put(
    "low",
    "canopy",
    30.87,
    3.1,
    7.5,
    [(31, -1), (33, 1), (34, 6)],
    lp=610,
    fi=1.5,
    fo=0.8,
)
put(
    "street",
    "street",
    32,
    12,
    27.81,
    [(32, -10), (34, 3), (35.8, 16), (39, 21), (44, 20), (47, 16)],
    fi=1.6,
    fo=2,
)
put(
    "street",
    "street",
    45,
    1.5,
    21.5,
    [(45, 13), (49.75, 16), (50.22, -8), (55.7, -8), (56.2, 16), (60, 16), (64, 14)],
    fi=2,
    fo=1.46,
    flip=True,
)
put("street", "street", 49.5, 3.3, 10.9, 10, lp=1600, fi=0.7, fo=1)
put(
    "rain",
    "canopy",
    34.14,
    0.2,
    11.94,
    [(34.14, -3), (39, 5), (43, 7), (45, 4)],
    fi=2,
    fo=1,
)
put("rain", "canopy", 44.36, 1, 6.95, 2, fi=1.3, fo=0.54, flip=True)
put("rain", "canopy", 55.77, 1, 10.23, [(56, 3), (59, 1), (63, -2)], fi=0.7, fo=1)
put("steps", "steps", 38.92, 0.09, 3.24, 10, [(39, -0.21), (43, 0.03)], 0.77, echo=True)
put("steps", "steps", 42.94, 5.14, 5.76, 9, 0.15, 0.69)
put("umbrella", "umbrella", 43.07, 2.68, 6.14, 10, -0.03, 0.95, echo=True)
put("umbrella", "umbrella", 46.81, 6.04, 6.82, -7, -0.07, 0.86, echo=True, lp=5500)
put("umbrella", "umbrella", 48.1, 6.09, 7.03, -3.5, 0.04, 1, echo=True)
put("card", "card", 50.04, 0.03, 2.34, 17, 0.02, 0.95, echo=True)
put("card", "card", 52.1, 4.55, 5.21, 8, 0.05, 0.91, echo=True)
put("card", "palm", 52.97, 4.36, 4.97, 6, 0.16, 0.77, lp=3100, echo=True)
put("hands", "palm", 56.28, 2.5, 3.25, 13, 0.04, 0.65)
if not opt.seated:
    put("hands", "palm", 59.66, 0.14, 0.78, 12, -0.1, 0.6)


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


clink(17.73, 0.56, 0.13, 0, 0.99)
clink(17.92, 1.56, 0.14, -5, 1.024)
clink(19.22, 4.96, 0.17, -4, 0.98)
if opt.seated:
    # One muted contact when both bottles are resting together on his lap.
    clink(57.04, 3.25, 0.02, -3.5, 1.012)
else:
    clink(57.04, 3.25, 0.07, 1, 1.012)
    clink(57.19, 1.56, 0.08, -5, 0.993)
    clink(60.58, 4.96, -0.05, -2, 0.984)
    clink(60.77, 0.56, 0.05, -9, 0.996)
# Allow soft notes, card stock, and the few close hand gestures to surface.
for name in ("street", "rain"):
    tracks[name] *= db(
        env(
            np.arange(n(71)) / S,
            [
                (0, 0),
                (3.5, 0),
                (4.25, -2),
                (7.9, -2),
                (8.35, 0),
                (8.9, -2),
                (10, -2),
                (11.4, 0),
                (12.65, -1.6),
                (14, -1.6),
                (16.4, 0),
            ],
        )
    )
foley = sum(tracks.values())


# 《等我》. Revoice the two attacks in the original Sound take as four widely
# spaced gestures. Restate the first three under the cards and warm bottles.
def score(at, returning):
    put(
        "strings",
        "cello",
        at,
        0.0,
        13.8,
        [(at, 12), (at + 4, 10), (at + 7, 8), (at + 10, 12), (at + 13, 12)],
        fi=1,
        fo=1.7,
        hp=64,
        speed=1.01,
    )
    put(
        "piano",
        "score",
        at + 0.67,
        0.20,
        5.2,
        [(at, 0), (at + 1, 0), (at + 2, 6), (at + 4, 9)],
        -0.06,
        1,
        fo=1.65,
        hp=110,
    )
    put(
        "piano",
        "score",
        at + 3.91,
        7.34,
        12.88,
        [(at + 3.91, -1), (at + 4.5, -1), (at + 6, 6)],
        0.04,
        1,
        fo=1.66,
        hp=90,
    )
    put(
        "piano",
        "score",
        at + 8.73,
        0.19,
        4.8,
        [(at + 8.73, -0.5), (at + 9.5, -0.5), (at + 10.6, 6)],
        -0.03,
        0.89,
        fo=1.73,
        hp=110,
    )
    if not returning:
        put("piano", "score", at + 12.72, 0.20, 2.64, -0.5, -0.085, 0.75, fo=1, hp=90)


score(0, False)
score(50, True)
music = tracks["piano"] + tracks["strings"]
assert not np.any(music[n(16) : n(50)]) and not np.any(music[n(64) :])
for k, v in tracks.items():
    print(
        k,
        round(20 * np.log10(abs(v).max()), 1),
        round(20 * np.log10(np.sqrt(np.mean(v**2))), 1),
    )
    if opt.stems:
        (folder / "stems").mkdir(exist_ok=True)
        sf.write(folder / "stems" / (k + ".wav"), v, S, subtype="FLOAT")
for filename, mix in [("mix.wav", foley + music), ("mix-foley.wav", foley)]:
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
                str(folder / filename),
            ],
            check=True,
        )
