#!/bin/bash
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd -P)
pair=$(cd "${1:?pass staged pair directory}" && pwd -P)
case "$pair/" in /Applications/*|"$HOME"/Applications/*) exit 1 ;; esac
player="$pair/TONFELD PLAYER R6-D.app"
helpers="$player/Contents/Helpers"
app="$helpers/TONFELD Network.app"
[[ -d "$player/Contents" && ! -L "$player" && ! -L "$player/Contents" && ! -L "$helpers" && ! -e "$app" && ! -L "$app" ]] || exit 1
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if [[ -n "${SHAKA_ARCHIVE:-}" ]]; then
    cp "$SHAKA_ARCHIVE" "$tmp/shaka.tgz"
else
    curl -fsSL https://registry.npmjs.org/shaka-player/-/shaka-player-4.16.12.tgz -o "$tmp/shaka.tgz"
fi
cd "$tmp"
test "$(openssl dgst -sha512 -binary shaka.tgz | openssl base64 -A)" = 'bUne2YBbpMId8tU9kPSeZWSJHKbt2t5XyH3all6OsReRrfFYP9apOgohInbaDXNd0T/S8hUgWQT+wqLKH41XJg=='
mkdir unpack
tar -xzf shaka.tgz -C unpack package/dist/shaka-player.compiled.js package/LICENSE package/third_party/language-mapping-list/LICENSE package/third_party/closure-uri/LICENSE.txt
dir="$app/Contents/Resources"
mkdir -p "$dir" "$app/Contents/MacOS"
cp "$src"/{index.html,player.js,style.css} "$dir/"
cp unpack/package/dist/shaka-player.compiled.js "$dir/shaka.js"
cp unpack/package/LICENSE "$dir/Shaka-LICENSE"
cp unpack/package/third_party/language-mapping-list/LICENSE "$dir/Language-LICENSE"
cp unpack/package/third_party/closure-uri/LICENSE.txt "$dir/URI-LICENSE.txt"
cat > "$app/Contents/Info.plist" <<'PL'
<plist version="1.0"><dict><key>CFBundleExecutable</key><string>Network</string><key>CFBundleIdentifier</key><string>local.tonfeld.network047g</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleName</key><string>TONFELD Network</string><key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict></dict></plist>
PL
clang -arch arm64 -fobjc-arc -O2 -Wall -framework Cocoa -framework WebKit "$src/network.m" -o "$app/Contents/MacOS/Network"
codesign -fs - "$app"
