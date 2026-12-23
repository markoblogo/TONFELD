#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out=${1:?absolute output directory}
[[ "$out" == /* ]]
mkdir -p "$out"
tmp=$(mktemp -d "$out/.photo.XXXXXX")
trap 'rm -f "$tmp/libgeometry.a"; rmdir "$tmp"' EXIT
rustc --edition 2024 --crate-type staticlib -C opt-level=2 -C panic=abort bridge.rs -o "$tmp/libgeometry.a"
swiftc -O -module-cache-path "${SWIFT_MODULE_CACHE_PATH:-$HOME/Library/Caches/clang/ModuleCache.noindex}" main.swift "$tmp/libgeometry.a" -o "$out/tonfeld-photo"
codesign -fs - "$out/tonfeld-photo"
