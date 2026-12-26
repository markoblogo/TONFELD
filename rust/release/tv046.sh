#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
k=${1:?absolute staging directory}
t="$k/TONFELD TV.app/Contents"
L="$k/TONFELD PLAYER R6-D.app/Contents/Resources/media/lib"
mkdir -p "$t/MacOS" "$k/TV"
clang -mmacosx-version-min=27.2 -O2 -fobjc-arc release/tv046.m -framework Foundation -o "$t/MacOS/TV"
clang -mmacosx-version-min=27.2 -I"${NODE_HEADERS:-/opt/homebrew/include/node}" -DTV_NODE -bundle -undefined dynamic_lookup  -O2 -fobjc-arc -fblocks -Wno-deprecated-declarations -I"${MPV_HEADERS:-/opt/homebrew/include}" fx/tv.m "$L/libmpv.2.dylib" -Wl,-rpath,'@loader_path/../TONFELD PLAYER R6-D.app/Contents/Resources/media/lib' -framework WebKit -framework Metal -framework AppKit -framework QuartzCore -framework OpenGL -framework IOSurface -o "$k/TV/tv.node"
cp fx/{youtube.cjs,effects.metal} "$k/TV/"
"$k/bin/ffmpeg" -v error -y -f lavfi -i testsrc2=size=640x360:rate=30:duration=2 -threads 2 -c:v libx264 -movflags +faststart "$k/TV/demo.mp4"
codesign -fs - "$k/TV/tv.node"
