#!/bin/bash
# Rebuild the 71 s animatic from the original A-D sheets, E-F and audio stems.
# macOS dependencies: clang++, ffmpeg/ffprobe with libx264, Python 3 with Pillow,
# numpy, scipy, soundfile. MIX_PYTHON can select a separate audio environment.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
sources=${1:-"$root/storyboard/hudie/v4"}
out=${2:-"$root/site/media/hudie/v4"}
python3 "$here/plates.py" "$sources"
"${MIX_PYTHON:-python3}" "$here/mix.py" "$sources"
python3 "$here/../hudie-v3/edit.py" "$here/timeline.json" --source "$sources" --out "$out" --thumbnails --crf 19
ffmpeg -v error -y -i "$out/sub/%02d.jpg" -vf 'scale=480:-2,tile=4x5:padding=3:color=black' \
  -frames:v 1 -q:v 2 "$sources/contact.jpg"
