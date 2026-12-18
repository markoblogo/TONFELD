#!/bin/bash
set -eu
cd "$(dirname "$0")"
target="${1:?Pass an absolute, new staging directory}"
[[ "$target" == /* && ! -e "$target" ]] || exit 1
mkdir -p "$target/app/native/bin" "$target/app/src/reader" "$target/agent" "$target/app/src/"{browser,studio-prototype,main} "$target/app/native/runtime"
node_modules/.bin/esbuild browser.js --bundle --platform=node --target=node22 --external:electron '--external:../app/src/browser/*' '--external:./browser-service/*' --outfile="$target/agent/browser.cjs"
mkdir -p "$target/agent/browser-service"
cp browser-service/{index,owner,replay}.cjs "$target/agent/browser-service/"
NODE_PATH="$PWD/../app/node_modules" node_modules/.bin/esbuild browser-service/public-source.js --bundle --platform=node --target=node22 '--external:../../app/src/browser/*' --outfile="$target/agent/browser-service/public.cjs"
cp allow-attachment.cjs grants.js "$target/agent/"
cd ../app
cp src/browser/* "$target/app/src/browser/"
cp ../agent/browser-runtime/policy.js "$target/app/src/browser/"
patch -s -d "$target/app/src/browser" -p1 -F0 < ../agent/browser-runtime/worker.patch
cp src/studio-prototype/{session,media}.js "$target/app/src/studio-prototype/"
../agent/node_modules/.bin/esbuild src/browser/post-assets.js --bundle --platform=node --target=node22 --external:./posts --external:./policy --outfile="$target/app/src/browser/post-assets.js"
cp native/bin/tonfeld-pointer "$target/app/native/bin/"
cp src/reader/{shelf,model}.js "$target/app/src/reader/"
cp src/main/settings_file.js "$target/app/src/main/"
cp src/main/media_runtime.js "$target/app/src/main/"
cp -R native/runtime/darwin-arm64 "$target/app/native/runtime/"
if [[ "${TONFELD_SHARED_ELECTRON:-0}" != 1 ]]; then ditto node_modules/electron/dist/Electron.app "$target/Electron.app"; fi
