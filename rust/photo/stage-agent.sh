#!/bin/bash
# Isolated developer kit only. Supply trusted, verified ARM64 618 archive.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
zip=${1:?618 archive}
q=${2:?fresh absolute directory}
[[ "$q" == /* && ! -e "$q" ]]
mkdir -p "$q"/{kit,QA/Input,FW/Input}
unzip -q "$zip" 'TONFELD R6-D/Sources/*' 'TONFELD R6-D/MCP/Studio/*' 'TONFELD R6-D/MCP/studio-mcp' 'TONFELD R6-D/bin/node' 'TONFELD R6-D/TONFELD Browser R6-D.app/Contents/Resources/native/*' 'TONFELD R6-D/TONFELD PLAYER R6-D.app/Contents/Resources/media/*' -d "$q/kit"
k="$q/kit/TONFELD R6-D"
ln -s "$PWD/agent/node_modules" "$k/node_modules"
ln -s "$PWD/app/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" "$k/preview-electron"
cp app/src/studio-prototype/{composition.mjs,photo*} "$k/Sources/src/studio-prototype/"
cp rust/release/src/MCP/Studio/agent/{photo.cjs,server.js} "$k/MCP/Studio/agent/"
cp rust/photo/preview-client.cjs "$q/client.cjs"
bash rust/photo/build.sh "$k/Sources/src/studio-prototype"
