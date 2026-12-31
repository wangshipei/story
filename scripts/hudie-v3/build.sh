#!/bin/bash
# Rebuild from four original boards and nine lossless foley sources.
# macOS: clang++, ffmpeg/ffprobe with libx264, Python 3 + Pillow, numpy, scipy, soundfile.
# Optional positional arguments are the source folder and output folder.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
sources=${1:-"$root/storyboard/hudie/v3"}
out=${2:-"$root/site/media/hudie/v3"}
(cd "$sources" && python3 "$here/cut.py" A.png B.png C.png D.png)
"${MIX_PYTHON:-python3}" "$here/mix.py" "$sources"
bash "$here/render.sh" "$sources"
bash "$here/puddle.sh" "$sources"
python3 "$here/edit.py" "$here/timeline.json" --source "$sources" --out "$out" --thumbnails --crf 19
ffmpeg -v error -y -i "$out/sub/%02d.jpg" -vf 'scale=480:-2,tile=4x4:padding=3:color=black' \
  -frames:v 1 -q:v 2 "$sources/contact.jpg"
