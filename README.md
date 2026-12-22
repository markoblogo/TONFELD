<picture><source media="(prefers-color-scheme: dark)" srcset="app/src/renderer/assets/tonfeld-wordmark.svg"><img alt="TONFELD" src="docs/branding/tonfeld-wordmark.svg" width="360"></picture>

[![CI](https://github.com/markoblogo/TONFELD/actions/workflows/ci.yml/badge.svg)](https://github.com/markoblogo/TONFELD/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/markoblogo/TONFELD)](LICENSE)

**TONFELD brings media playback, video review and web capture to Apple Silicon Macs.** One download includes two independent apps. Open a recording from **TONFELD Browser** in **PLAYER**, close the browser and keep watching. Switch to **STUDIO** to mark the frames you want to review.

[Download for Mac](https://github.com/markoblogo/TONFELD/releases/latest) · [Installation](#install-and-update) · [Release notes](docs/releases/v0.41.7.md)

**[Watch the demo on YouTube](https://youtu.be/YEk6wQTMyag)** · [Framewright](https://markoblogo.github.io/framewright/) reviews *ZERO CENSUS* frame by frame in TONFELD.

<a href="https://youtu.be/YEk6wQTMyag"><img src="https://i.ytimg.com/vi/YEk6wQTMyag/maxresdefault.jpg" alt="Watch Framewright review ZERO CENSUS in TONFELD" width="640"></a>

## Install and update

| Version | What to use |
| --- | --- |
| [0.41.7 stable](https://github.com/markoblogo/TONFELD/releases/tag/v0.41.7) | Public Mac download. Follow the two-app instructions below. |
| [0.42.0 candidate](docs/releases/v0.42.0.md) | Release candidate 613. Use Install.command and keep the entire shared folder together. |

### 0.42.0 preview

PLAYER now uses AppKit and libmpv with Rust components. Click **LOCAL** to change sources. Browser runs independently on Electron. STUDIO retains its Electron interface and uses native review and export components. Agents can use separate Browser and Studio MCP processes without opening the personal Browser. See [setup and rollback](docs/updating.md#native-candidate-0420).

### Stable 0.41.7

**Requires macOS 27.2 or later on Apple Silicon.** The [0.41.7 release](https://github.com/markoblogo/TONFELD/releases/tag/v0.41.7) includes the media runtime. Both apps use ad hoc signatures and lack Apple notarization. Gatekeeper may block the first launch.

1. Choose the Mac DMG or ZIP. Compare its SHA-256 with the matching entry in `SHA256SUMS` on the release page.
2. If updating, finish any recordings and exports, quit both apps and back up the apps and their [profiles](docs/updating.md).
3. Copy **TONFELD.app** and **TONFELD Browser.app** into Applications. Keep their original names and matching versions in the same folder so the switch buttons work.

Launch either app independently. Your default file associations stay unchanged. Browser has its own profile. Private preview profiles and sign-ins do not merge automatically.

Use **Help → Check for updates** for future releases. See [updates and rollback](docs/updating.md) before restoring an earlier version.

## PLAYER and Reader

- **Open a file.** Use Finder or drop audio, video or an animated GIF onto the window or Dock icon. You can play a single file without adding its folder to the library.
- **Watch and edit a selection.** Switch audio tracks and subtitles, step through frames or return to a bookmark. Drag the In and Out points on the timeline, loop the selection and export a clip, audio or GIF. You can also save a single frame.
- **Listen.** Search your library, build playlists and queue tracks. Adjust the ten-band equalizer, choose track or album ReplayGain and set a sleep timer. Switch to the vinyl view, online radio, the local FM dial or YouTube Music.
- **Read.** Choose a folder of plain text or Markdown books in Reader. Adjust the font and size or switch to speed reading. Reader remembers your place, bookmark and speed.

## TONFELD Browser

**Browser in the 0.42.0 candidate** includes search provider selection, Kagi, page translation, full-page screenshots and bookmark import. Translation sends the selected public URL to the chosen service. [Browser MCP](agent/README.md) runs separately. The packaged release linked above remains 0.41.7.

Browse with tabs, bookmarks and history. Right-click a linked picture to open or copy either the link or the image address. Use **Save As** to choose a destination or manage downloads in the queue. Individual media files go straight into the selected folder. Matching names get numbered.

Record a tab, window or display with your choice of audio sources. Review saved takes, recover eligible interrupted recordings and export MP4. Screen capture and microphone access require macOS permissions.

Open a compatible download or recording in **PLAYER**, or send a video directly to **STUDIO** for review.

## STUDIO and Framewright

[STUDIO](docs/studio.md) opens from PLAYER. Save a review session, attach notes to timecodes and [compare two cuts](docs/studio-ab.md) at corresponding frames.

[Framewright](https://markoblogo.github.io/framewright/) uses TONFELD to review footage and prepare releases. The [Framewright project](https://github.com/markoblogo/framewright) is also on GitHub.

| Task | Workflow |
| --- | --- |
| Select footage | Filter a local folder by type, label or duration. Group exact duplicates, mark In and Out, then export [source-linked selections](docs/fw-local-4-selection-contract.md). |
| Check an edit | Request an [inspection pack](docs/studio-inspection.md) of exact PNG frames and contact sheets. Send timecoded feedback to the linked Framewright project. |
| Review a delivery | Switch between the available YouTube, Shorts and TikTok versions. Save the video, cover and subtitles, or copy the supplied title, description, tags or caption for the selected version. |

The desktop package does not install or switch the Browser MCP server or STUDIO Agent.

## Recording and privacy

In PLAYER, **REC** uses the microphone in LOCAL mode or the current stream in RADIO. For YouTube Music, capture depends on the session and stream. Stop to choose where to save the WAV file. Only record or download material you have permission to use.

The built-in YouTube Music session is separate from external browsers. The [optional companion](docs/browser-support.md) connects an external Chromium browser. Online services receive normal network requests when you use them. The FM dial plays internet streams. Device location is optional.

The [integration API](docs/integration-api.md) and [WebSocket bridge](docs/protocol.md) listen on loopback by default. Keep authentication and origin restrictions enabled. See the [security policy](SECURITY.md).

## Build from source

For the **native 0.42.0 candidate**, use the [Apple Silicon build guide](rust/release/README.md). It builds PLAYER, Browser and both MCP services. The [release checklist](docs/releases/native-0420.md) explains how the source archives match the installers.

### Legacy Electron pair

The commands below build the 0.41.x implementation in app/.

Use an Apple Silicon Mac with Xcode Command Line Tools, Homebrew and Node.js 22.12 or later. CI uses Node.js 24.

```sh
git clone https://github.com/markoblogo/TONFELD.git
cd TONFELD/app
brew install mpv ffmpeg pkg-config
npm ci
npm run build:media
npm run check
npm audit --audit-level=high
export TONFELD_PAIR_OUT="$(mktemp -d)"
npm run dist:mac
npm run check:pair
```

[Contributing](CONTRIBUTING.md) · [Media runtime](docs/media-runtime.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)

TONFELD is independent of Google, YouTube and the vintage electronics brands that inspired its design.

<!-- ABVX:ECOSYSTEM:BEGIN -->
## ABVX ecosystem

- [AGENTS.md_generator](https://agentsmd.abvx.xyz/) — Keeps repository guidance and machine-readable context current. Current release: `v0.5.1`.
- [abvx-agent-skills](https://abvx.xyz/work/abvx-agent-skills) — Uses shared, reviewable agent capabilities during maintenance. Current release: `v0.16.1`.

_This block is generated from the reviewed ABVX ecosystem registry._
<!-- ABVX:ECOSYSTEM:END -->
