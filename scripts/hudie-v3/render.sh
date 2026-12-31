#!/bin/bash
# Usage: bash render.sh /path/to/asset-folder [01 02 ...]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$1"
shift
tmpdir=$(mktemp -d)
trap 'unlink "$tmpdir/rain" 2>/dev/null || true; rmdir "$tmpdir"' EXIT
clang++ -O3 -std=c++17 "$here/rain.cpp" -o "$tmpdir/rain"
if [ "$#" -eq 0 ]; then set -- 01 02 03 04 06 07 08 11 12 14 15; fi
for num in "$@"; do
  echo "Rain $num"
  n=$(python3 -c "import json;print(next(q['duration']*24 for q in json.load(open('$here/timeline.json'))['shots'] if q['id']=='$num'))")
  ffmpeg -v error -i "frames/$num.png" -vf scale=1920:804:flags=lanczos -pix_fmt rgb24 -f rawvideo - |
    "$tmpdir/rain" "$num" "$n" |
    ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 1920x804 -framerate 24 -i - -vf scale=out_color_matrix=bt709:out_range=tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -pix_fmt yuv420p -c:v libx264 -crf 12 -preset veryfast "frames/$num.mp4"
done
