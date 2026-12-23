#!/bin/bash
set -eu
cd "$(dirname "$0")"
: "${MPV_LIB:?directory with libmpv.2.dylib}" "${OUT:?output directory}"
mkdir -p "$OUT"
cp effects.metal "$OUT/"
clang -mmacosx-version-min=27.2 -O2 -fobjc-arc -fblocks -Wno-deprecated-declarations -I/opt/homebrew/include preview.m "$MPV_LIB/libmpv.2.dylib" -Wl,-rpath,"$MPV_LIB" -framework Metal -framework AppKit -framework QuartzCore -framework OpenGL -framework IOSurface -o "$OUT/FXPreview"
clang -mmacosx-version-min=27.2 -O2 -fobjc-arc check.m -framework Metal -framework Foundation -o "$OUT/check"
