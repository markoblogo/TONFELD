# Native Mac development build 0.48.8 (636)

[Distribution preparation](../../docs/releases/v0.48.8.md) · The development ZIP is for isolated testing.

Build 613 is the published 0.42.0 package. Use its tagged checkout to reproduce the historical procedure.

This checkout builds PLAYER, Browser, TV, standalone Browser and Studio MCP entry points and local test ZIP. The previous installed applications, private archives and test profiles are not inputs. Existing R6-D application identifiers, folder names and storage keys are retained for compatibility. The legacy release workflow excludes v0.42.0, v0.44.0, v0.46.0 and v0.47.0. Use the [native checklist](../../docs/releases/native-0420.md) to verify build 613. A fresh build has different hashes and requires a separate review.

Use an Apple Silicon Mac with a desktop session, Xcode tools, Homebrew, Node with headers and license, rustup and uv. The workflow in .github/workflows/native-mac.yml is the reference clean build. Run from the repository root.

```bash
brew install mpv ffmpeg pkg-config uv
uv python install 3.11.15
work=$(mktemp -d)
curl -fLsS https://github.com/yt-dlp/yt-dlp/releases/download/2026.12.12/yt-dlp_macos -o "$work/yt-dlp_macos"
export NODE_HEADERS="$(node -p "require('path').dirname(require('path').dirname(process.execPath))")/include/node"
export npm_package_config_node_gyp_nodedir="$(cd "$NODE_HEADERS/../.." && pwd)"
export MPV_HEADERS="$(brew --prefix mpv)/include"
npm ci --prefix agent
npm ci --prefix rust/video/render --ignore-scripts
(cd app && npm ci && node node_modules/electron/install.js && npm run build:media && node scripts/build-mac-location.js)
(cd rust && cargo test --workspace --locked)
python3 -B rust/release/package.py "$work" "$(uv python find 3.11.15)" "$work/yt-dlp_macos"
bash rust/release/verify.sh "$work"
```

Use Python 3.11 or newer for packaging. The downloaded yt-dlp executable is checked against its SHA-256 before use. Rust and npm use lockfiles. Homebrew libraries and the Xcode SDK depend on the builder. The result is locally signed and is not guaranteed to be byte-identical across machines.

The layout manifest maps each runtime file to a repository source. Shared code comes from app and agent. The src directory contains additional sources and native integration variants. The bundle script compiles both MCP transports and preserves the background recording contract. The two job executables use separate feature sets. Verification extracts the ZIP, checks hashes, links, signatures and dynamic libraries, then exercises temporary MCP workspaces, playback, Studio, Reader and one-second exports. It does not publish or install the candidate.

The hosted UI smoke test uses software rendering for Electron on the virtual Mac. A separate ten-second renderer check checks the bundled Sources window with network resolution disabled. Standalone STUDIO must open a workspace within ten seconds. Reader and Browser run before the PLAYER to STUDIO round trip, so the latter measures a fresh process with a warm runtime cache. Run smoke.py with video first on a physical Mac to check cold startup. Both UI scenarios retain the ten-second PLAYER deadline.

For the packaging revision run `python3 rust/release/candidate_613.py BASE SCRATCH OUTPUT` on macOS with Python 3.11+. BASE holds the five locked 612 assets. Both destination directories must be new. The supplemental archive retains historical base recipes. The 613 source review contains the packaging delta. New signatures or archive timestamps require a new review.

### R6-G.1 · External media and MCP

Use one local program copy per QA run. Keep workspace data on Work. Running Electron and the media runtime directly off a slow volume can exhaust the connect deadline. This preparation step is specific to the locked 613 ZIP and requires macOS and Python 3.11+. It copies the archive once, checks the SHA-256, extracts both applications locally and verifies their signatures and component hashes. It prints the temporary kit path on stdout and cumulative timing on stderr. Do not configure production clients with this temporary path.

```sh
kit=$(python3 -B rust/release/prepare_mcp_613.py "$archive") || exit 1
TF_SMOKE_PARENT="$work_test_directory" python3 -B rust/release/smoke.py "$kit" browser studio
```

Use a dedicated absolute path on Work for the parent. Smoke diagnostics measure cumulative milliseconds from each client launch. Subtract adjacent timestamps for request latency. The first empty list only checks the relay. Confirm create, stop and the final list. Run the independent test on a fresh copy. Remove only that temporary program copy once all clients and jobs finish. The default installation already keeps program files in Applications.

For focus sampling compile focus.swift with swiftc. Pass an absent stop-file path, wait for ready, then create the stop file after shutdown. The three counters measure samples, foreground PID changes and samples with a TONFELD R6-D application active. Ensure the monitor covers the whole run. No window names or typed input are collected.

## Build 626 distribution

Use the [0.47.0 checklist](../../docs/releases/native-0470.md) for the installer, source kit and release checks.

## Historical build 620 distribution

Use the [0.46.0 checklist](../../docs/releases/native-0460.md). A clean CI build tests the current source. Only the pinned installer assets carry the accepted hashes.

## Build 616 distribution

The development ZIP contains the paired runtime. The [release checklist](../../docs/releases/native-0440.md) covers the separate reviewed installer, license notices, source archives and GitHub verification. The local rehearsal generator only supports private test roots. The final packaging script adds the interactive installer path.

### Local icon builds

Build 622 was an icon preview. Historical release locks and the published 620 installer remain immutable. Keep the approved Player.icns, Browser.icns and TV.icns in icons/. seal046.py uses icon046.py before signing. Both the raw runtime ZIP and the extracted kit must match these resources. To rehearse the installer, run from rust/release:

    python3 installer/preview_icons.py /path/to/TONFELD-0.46.0-mac.zip /path/to/TONFELD-0.46.0-622-arm64.zip /new/output/directory

The generated preview ZIP and DMG accept only --test-root under /private/tmp/tf-r6f4-*/Applications. Do not distribute as the public release.
