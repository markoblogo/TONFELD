#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
o=${1:?new RC directory}
base=${2:?618 zip}
[[ "$o" = /* && "$(shasum -a 256 "$base"|cut -d' ' -f1)" = 0d7d3236514a2216377b73e7b13d1f8ea948003db3fd9c4c5d285e260daea7ac ]]
k="$o/TONFELD R6-D"
if [[ ! -d "$k" ]]; then ditto -x -k "$base" "$o"; fi
p="$k/TONFELD PLAYER R6-D.app/Contents"
b="$k/TONFELD Browser R6-D.app/Contents"
t="$k/TONFELD TV.app/Contents"
s="$k/Sources/src/studio-prototype"
export RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.rustup}" CARGO_HOME="${CARGO_HOME:-$HOME/.cargo}"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
export TF_RC_VERSION=0.46.0
cargo build --offline --locked --release -j2 -p tonfeld-r3e --features bundle
lib="$CARGO_TARGET_DIR/release"
cargo build --offline --locked --release -j2 -p tonfeld-browser-bridge --features bundle
cp "$lib/tonfeld-browser-bridge" "$k/MCP/bridge"
codesign -fs - "$k/MCP/bridge"
L="$p/Resources/media/lib"
out="$p/MacOS"
clang -mmacosx-version-min=27.2 -DTF_046_RELEASE -arch arm64 -fobjc-arc -Wall -O2 -Wno-deprecated-declarations -I"${MPV_HEADERS:-/opt/homebrew/include}" -DTF_R3 -DTF_R3{C,D,E,F,G,H,I,J,K} -DTF_R4 -DTF_R4B -DTF_R4C -DTF_R4C1 -DTF_R4D -DTF_R6A1 -DTF_R6A2 -DTF_R6B -DTF_R6D r3c/player.m gpui/video.m "$lib/libtonfeld_r3e.a" "$L/libmpv.2.dylib" -Wl,-rpath,@executable_path/../Resources/media/lib -framework MediaPlayer -framework ImageIO -framework UniformTypeIdentifiers -framework AppKit -framework Metal -framework QuartzCore -framework IOSurface -framework OpenGL -framework Security -o "$out/PLAYER"
bash release/tv046.sh "$k"
cp release/router.js "$b/Resources/app/index.js"
cp ../app/src/studio-prototype/{composition.mjs,photo*,main.js,index.html,video_composition.mjs,video_editor.mjs,video_export.cjs,video_postflight.cjs,video_audio_check.cjs,video_scan.cjs,video_visual.cjs,video_sampling.cjs,video_preview.cjs,video_projects.cjs,video_session.cjs,audio_editor.mjs,audio_store.cjs} "$s/"
bash photo/build.sh "$s"
OUT="$s" bash fx/studio-build.sh
codesign -fs - "$s/tonfeld-fx"
cp release/bundle.cjs "$o/bundle.snapshot"
TF_RC_VERSION=0.46.0 node release/bundle.cjs "$k" "$o/inputs.jsonl"
python3 release/seal046.py "$k"
