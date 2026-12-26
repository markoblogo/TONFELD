#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
lib="${CARGO_TARGET_DIR:?}/release"
L="/Applications/TONFELD.app/Contents/Resources/media/lib"
out=$(mktemp -d)
clang -mmacosx-version-min=27.2 -DTF_046_RELEASE -arch arm64 -fobjc-arc -Wall -O2 -Wno-deprecated-declarations -I"${MPV_HEADERS:-/opt/homebrew/include}" -DTF_R3 -DTF_R3{C,D,E,F,G,H,I,J,K} -DTF_R4 -DTF_R4B -DTF_R4C -DTF_R4C1 -DTF_R4D -DTF_R6A1 -DTF_R6A2 -DTF_R6B -DTF_R6D r3k/read_test.m gpui/video.m "$lib/libtonfeld_r3e.a" "$L/libmpv.2.dylib" -Wl,-rpath,"$L" -framework MediaPlayer -framework ImageIO -framework UniformTypeIdentifiers -framework AppKit -framework Metal -framework QuartzCore -framework IOSurface -framework OpenGL -framework Security -o "$out/PLAYER"
"$out/PLAYER"
