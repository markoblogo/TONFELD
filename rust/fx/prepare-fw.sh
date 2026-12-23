#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
: "${OUT:?candidate directory}" "${FIXTURES:?test photo folder}"
dst="$OUT/FW"
mkdir "$dst"
mkdir "$dst/fixtures"
cp "$FIXTURES"/{sample.png,check.tfphoto} "$OUT/kit/flower.mp4" "$dst/fixtures/"
cp -Rc "$OUT/kit" "$OUT/TONFELD 046F1.app" "$OUT/TONFELD TV 046F1 Preview.app" "$dst/"
mv "$dst/kit/SHA256SUMS" "$dst/kit/previous-checksums.txt"
sed -i '' 's|dir=.*|dir="${TF_R6B_DATA:?isolated QA directory required}"|' "$dst/kit/MCP/studio-mcp"
cp "$OUT"/{studio.cjs,tv.node,demo.mp4,effects.metal} youtube.cjs FW-046F1.md playback.sh "$dst/"
cd "$dst"
find . -type l -exec ls -ld {} + > SYMLINKS
find . -type f ! -name SHA256SUMS -print0 | xargs -0 shasum -a 256 > SHA256SUMS
shasum -a 256 -c SHA256SUMS >/dev/null
wc -l SHA256SUMS
