# Native Mac candidate 0.42.0 (612)

This checkout builds the paired applications, standalone Browser and Studio MCP entry points and local test ZIP. The previous installed applications, private archives and test profiles are not inputs. Existing R6-D application identifiers, folder names and storage keys are retained for compatibility. The existing public release workflow remains separate.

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
(cd app && npm ci && node node_modules/electron/install.js && npm run build:media && node scripts/build-mac-location.js)
(cd rust && cargo test --workspace --locked)
python3 -B rust/release/package.py "$work" "$(uv python find 3.11.15)" "$work/yt-dlp_macos"
bash rust/release/verify.sh "$work"
```

Use Python 3.11 or newer for packaging. The downloaded yt-dlp executable is checked against its SHA-256 before use. Rust and npm use lockfiles. Homebrew libraries and the Xcode SDK depend on the builder. The result is locally signed and is not guaranteed to be byte-identical across machines.

The layout manifest maps each runtime file to a repository source. Shared code comes from app and agent. The src directory contains additional sources and native integration variants. The bundle script compiles both MCP transports and preserves the background recording contract. The two job executables use separate feature sets. Verification extracts the ZIP, checks hashes, links, signatures and dynamic libraries, then exercises temporary MCP workspaces, playback, Studio, Reader and one-second exports. It does not publish or install the candidate.

The hosted UI smoke test uses software rendering for Electron on the virtual Mac. A separate ten-second renderer check checks the bundled Sources window with network resolution disabled. Standalone STUDIO must open a workspace within ten seconds. Reader and Browser run before the PLAYER to STUDIO round trip, so the latter measures a fresh process with a warm runtime cache. Run smoke.py with video first on a physical Mac to check cold startup. Both UI scenarios retain the ten-second PLAYER deadline.
