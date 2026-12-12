# Contributing to TONFELD

Development and releases target **Apple Silicon Mac only** (owner decision12December2026).
No Windows/Linux/Intel port or test matrix is maintained. Current bundled runtime
minimum: macOS27.2+. See [platform policy](docs/cross-platform.md).


## Set up

```bash
git clone https://github.com/markoblogo/TONFELD.git
cd TONFELD/app
brew install mpv ffmpeg pkg-config
npm ci
npm run build:media
npm run check
npm start
```

Internal YouTube Music is the default in current development builds. To test the optional compatibility companion, open `chrome://extensions`, enable Developer mode, choose **Load unpacked**, and select `extension/`.

## Before a pull request

Run these checks from `app/`:

```bash
npm run check
npm audit --audit-level=high
npm run pack
```

Describe any interactive desktop/browser checks separately. A successful package build does not prove tray, media-key, browser, or playback behavior.

Keep the black and neon-green compact interface, do not add DRM or ad-bypass behavior, and preserve the security invariants in [AGENTS.md](AGENTS.md). If a release version changes, update the app package, lockfile, and extension manifest together.

Generated Electron checks run against isolated profiles/fixtures: test:desktop, test:library:desktop, test:vinyl:desktop, test:ytm:desktop, test:ytm:signin:desktop and test:updates:desktop. The updates fixture intercepts installer execution and quit. scripts/smoke-updates-live.js separately downloads/verifies a public package without installing it. Do not mix fixture success with real account/installer acceptance. See docs/smoke-test.md for exact immutable CI results.


Before future packaging on a fresh checkout, build the media SDK with `npm run
build:media`. CI builds this closure on Mac, includes matching source materials,
and selects only Mac arm64 targets. For QA, always use an explicit isolated userData;
verify version/executable/PID/profile before native actions. Preserve historical
release assets, FW evidence and owner profiles. The selected next slice is
[MEDIA-3](docs/local-media-next.md), followed by the qualified Mac-only release.
