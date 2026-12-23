#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
out="$OUT/TONFELD 046F1.app/Contents/MacOS"
mkdir -p "$out"
L="$OUT/kit/Sources/native/runtime/darwin-arm64/lib"
lib=/Volumes/Work/Work/TONFELD-Rust/target/release
clang -mmacosx-version-min=27.2 -arch arm64 -fobjc-arc -Wall -O2 -Wno-deprecated-declarations -I"${MPV_HEADERS:-/opt/homebrew/include}" -DTF_046F -DTF_R3 -DTF_R3{C,D,E,F,G,H,I,J,K} -DTF_R4 -DTF_R4B -DTF_R4C -DTF_R4C1 -DTF_R4D -DTF_R6A1 -DTF_R6A2 -DTF_R6B -DTF_R6D r3c/player.m gpui/video.m "$lib/libtonfeld_r3e.a" "$L/libmpv.2.dylib" -Wl,-rpath,@executable_path/../../../kit/Sources/native/runtime/darwin-arm64/lib -framework MediaPlayer -framework ImageIO -framework UniformTypeIdentifiers -framework AppKit -framework Metal -framework QuartzCore -framework IOSurface -framework OpenGL -framework Security -o "$out/PLAYER"
echo '<plist version="1.0"><dict><key>CFBundleExecutable</key><string>PLAYER</string><key>CFBundleIdentifier</key><string>xyz.abvx.tonfeld.player046f1</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleName</key><string>TONFELD 046F</string></dict></plist>' > "$out/../Info.plist"
codesign -fs - "$OUT/TONFELD 046F1.app"
