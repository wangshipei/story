#!/bin/bash
# Usage: bash scripts/hudie-v3/puddle.sh /path/to/asset-folder [09 10]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$1"
shift
tmpdir=$(mktemp -d)
trap 'unlink "$tmpdir/puddle" 2>/dev/null || true; rmdir "$tmpdir"' EXIT
clang++ -O3 -std=c++17 "$here/puddle.cpp" -o "$tmpdir/puddle"
if [ "$#" -eq 0 ]; then set -- 09 10; fi
for num in "$@"; do
  echo "Puddle $num"
  n=$(python3 -c "import json;print(next(q['duration']*24 for q in json.load(open('$here/timeline.json'))['shots'] if q['id']=='$num'))")
  ffmpeg -v error -i "frames/$num.png" -vf scale=1920:804:flags=lanczos -pix_fmt rgb24 -f rawvideo - |
    "$tmpdir/puddle" "$num" "$n" |
    ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 1920x804 -framerate 24 -i - -vf scale=out_color_matrix=bt709:out_range=tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -pix_fmt yuv420p -c:v libx264 -crf 12 -preset veryfast "frames/$num.mp4"
done
