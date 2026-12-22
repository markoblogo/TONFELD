#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
work=${1:?absolute destination}
payload=${2:?original build 612 ZIP}
sources=${3:?source companion}
pythonDist=${4:?CPython 3.11.15 20260510 arm64 pgo+lto full.tar.zst}
zlibSource=${5:?zlib-ng-2.2.4 source archive}
mkdir "$work"
mkdir "$work"/{tmp,output,package}
export TMPDIR="$work/tmp"
p="$work/package"
cp "$payload" "$p/payload.zip"
python3 -B verify.py "$p/payload.zip" "$sources" "$p/notices.zip"
echo "0fdbc1a816bb04d0c8244c51ef623372f92870c6e8f7e6c603575976cbb0d1ea  $pythonDist" | shasum -a 256 -c -
zstd -dc "$pythonDist" | tar -xf - -C "$work" python/licenses
echo "00bbd88709bc416cb96160ab61d3e1c8f76e106799af7328d0fe434dc7dd5004  $zlibSource" | shasum -a 256 -c -
tar -xOzf "$zlibSource" cpython-source-deps-zlib-ng-2.2.4/LICENSE.md > "$work/python/licenses/LICENSE.zlib-ng.txt"
(cd "$work"; zip -qr "$p/notices.zip" python/licenses)
clang -O2 -Wall -Werror swap.c -o "$p/swap"
codesign -s - -f "$p/swap"
cp Install.command README.txt "$p/"
cp Install.command "$p/Rollback.command"
cd "$p"
shasum -a 256 payload.zip notices.zip swap >payload.sha256
base="$work/output/TONFELD-0.42.0-mac"
(cd "$work"; zip -0qry "$base.zip" package)
hdiutil create -quiet -volname 'TONFELD 0.42.0' -fs HFS+ -srcfolder "$p" -format UDZO "$base.dmg"
hdiutil verify -quiet "$base.dmg"
cd "$work/output"
shasum -a 256 *.dmg *.zip >SHA256SUMS
