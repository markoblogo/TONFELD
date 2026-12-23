#!/bin/bash
set -eu
cd "$(dirname "$0")"
: "${OUT:?STUDIO module directory}"
clang -O2 -fobjc-arc -mmacosx-version-min=27.2 studio.m -framework Metal -framework Foundation -o "$OUT/tonfeld-fx"
cp effects.metal "$OUT/"
