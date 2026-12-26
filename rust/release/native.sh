#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -m) == arm64 && $(uname) == Darwin ]]
deployment=27.2
# LaunchServices must be able to reopen PLAYER on the disposable CI host.
if [[ ${TF_CI_HOST_BUILD:-0} == 1 ]]; then
    [[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == macOS ]] || exit 2
    deployment=$(sw_vers -productVersion | cut -d. -f1,2)
    [[ $deployment =~ ^[0-9]+[.][0-9]+$ ]] || exit 2
fi
out=${1:?output directory}
L=${2:?libmpv directory}
export CARGO_TARGET_DIR="$out/target"
# The Apple Silicon toolchain ships LLVM alongside rustc.
export DYLD_FALLBACK_LIBRARY_PATH="$(rustc --print sysroot)/lib${DYLD_FALLBACK_LIBRARY_PATH:+:$DYLD_FALLBACK_LIBRARY_PATH}"
mkdir -p "$out"
cargo build --locked --release -j 2 -p tonfeld-video -p tonfeld-r3e -p tonfeld-browser-bridge -p tonfeld-review -p tonfeld-jobs --features tonfeld-r3e/bundle,tonfeld-browser-bridge/bundle,tonfeld-review/tonfeld-jobs,tonfeld-jobs/transfer
lib="$CARGO_TARGET_DIR/release"
cp "$lib/tonfeld-jobs" "$out/studio-jobs"
cp "$lib/tonfeld-browser-bridge" "$out/bridge"
cp "$lib/tonfeld-video" "$out/tonfeld-video"
clang -mmacosx-version-min="$deployment" -arch arm64 -Wall -Werror -bundle -Wl,-undefined,dynamic_lookup -I"${NODE_HEADERS:-/opt/homebrew/include/node}" r4b/addon.c "$lib/libtonfeld_review.a" -o "$out/review.node"
codesign -fs - "$out/review.node"
cargo build --locked --release -j 2 -p tonfeld-jobs --features browser,transfer
cp "$lib/tonfeld-jobs" "$out/browser-jobs"
clang -Wl,-S -mmacosx-version-min="$deployment" -arch arm64 -fobjc-arc -DTF047_ADAPTIVE -DTF047_NETWORK -framework WebKit -Wall -O2 -Wno-deprecated-declarations -I"${MPV_HEADERS:-/opt/homebrew/include}" -DTF_046_RELEASE -DTF_R3 -DTF_R3{C,D,E,F,G,H,I,J,K} -DTF_R4 -DTF_R4B -DTF_R4C -DTF_R4C1 -DTF_R4D -DTF_R6A1 -DTF_R6A2 -DTF_R6B -DTF_R6D r3c/player.m gpui/video.m "$lib/libtonfeld_r3e.a" "$L/libmpv.2.dylib" -Wl,-rpath,@executable_path/../Resources/media/lib -framework MediaPlayer -framework ImageIO -framework UniformTypeIdentifiers -framework AppKit -framework Metal -framework QuartzCore -framework IOSurface -framework OpenGL -framework Security -o "$out/PLAYER"

bash photo/build.sh "$out"
