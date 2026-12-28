#!/bin/bash
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)
out=${1:?absolute output directory}
[[ "$out" == /* && -d "$out/package" ]]
cd "$out/package"
digest=$(awk '$2=="TONFELD-0.48.8-636-RC048.zip" {print $1}' "$out/SHA256SUMS")
[[ $digest =~ ^[0-9a-f]{64}$ ]]
echo "$digest  payload.zip" | shasum -a256 -c -
for action in Install Rollback Diagnostics; do install -m755 "$src/Install.command" "$action.command"; done
cp "$src"/{README.txt,diagnostics.cjs} .
clang -arch arm64 -O2 "$src/../swap.c" -o swap
codesign --verify --strict swap
shasum -a256 payload.zip baseline.sha256 runtime.sha256 links.txt swap *.command diagnostics.cjs README.txt >payload.sha256
name=TONFELD-0.48.8-636-RC048.dmg
cd "$out"
hdiutil create -quiet -volname 'TONFELD 0.48.8 RC-048' -fs HFS+ -srcfolder package -format UDZO "$name"
hdiutil verify -quiet "$name"
shasum -a256 "$name" >>SHA256SUMS
