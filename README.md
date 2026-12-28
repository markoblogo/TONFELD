<picture><source media="(prefers-color-scheme: dark)" srcset="app/src/renderer/assets/tonfeld-wordmark.svg"><img alt="TONFELD" src="docs/branding/tonfeld-wordmark.svg" width="360"></picture>

[![CI](https://github.com/markoblogo/TONFELD/actions/workflows/ci.yml/badge.svg)](https://github.com/markoblogo/TONFELD/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/markoblogo/TONFELD)](LICENSE)

**Play, record and edit media on an Apple Silicon Mac.** Open a movie in PLAYER, browse or record a tab in Browser, or watch a channel in TV. In STUDIO you can cut the recording, mix its soundtrack and design a cover from the same material.

[Latest public download](https://github.com/markoblogo/TONFELD/releases/latest) · [Install and update](#install-and-update) · [0.48 candidate](docs/releases/v0.48.8.md) · [0.47.0 notes](docs/releases/v0.47.0.md) · [Roadmap](docs/roadmap/tonfeld.md)

**[Watch the demo on YouTube](https://youtu.be/YEk6wQTMyag)** · [Framewright](https://markoblogo.github.io/framewright/) reviews *ZERO CENSUS* frame by frame in TONFELD.

<a href="https://youtu.be/YEk6wQTMyag"><img src="https://i.ytimg.com/vi/YEk6wQTMyag/maxresdefault.jpg" alt="Watch Framewright review ZERO CENSUS in TONFELD" width="640"></a>

## Install and update

Check the [public downloads page](https://github.com/markoblogo/TONFELD/releases/latest) for the published version. **0.47.0 (626)** is the published baseline. **0.48.8 (636)** is a distribution candidate with podcast downloads, Quick Sites covers and STUDIO checks before and after export. See [distribution readiness](docs/releases/v0.48.8.md). Use the [0.46.0 guide](docs/updating.md#native-0460) for build 620. Both require Apple Silicon and macOS 27.2 or later. The apps carry local ad hoc signatures without Apple notarization. Check the [upgrade paths and rollback instructions](docs/updating.md#native-0470) first.

1. Choose either the DMG or ZIP. Compare its SHA-256 with the same release’s `SHA256SUMS`.
2. Finish recordings and exports. Quit all three apps and stop their MCP clients. Back up profiles and projects.
3. Mount the DMG or unpack the entire ZIP. Open **Install.command** and confirm in Terminal. If macOS blocks launch, stop and report the message.
4. Open PLAYER, Browser or TV from `/Applications/TONFELD 0.42.0`. Keep all three apps and their supporting folders together. The folder name and R6-D app names stay the same after the upgrade.

PLAYER uses AppKit and libmpv with Rust components. Click **LOCAL** to switch sources. Browser runs independently on Electron. STUDIO retains its Electron interface. See [MCP setup, updates and rollback](docs/updating.md#native-0470). Older standalone apps and their profiles remain separate.

## PLAYER and Reader

- **Open a stream.** Press **⌘U** in PLAYER or **⇧⌘U** in Browser or TV. For a direct HLS or DASH link, PLAYER keeps playback in one window. Choose Auto or a listed resolution, select a language and add WebVTT subtitles. See [network playback](rust/network/README.md) for restrictions.
- **Resume and seek.** Continue supported videos from the saved position or jump by 5 or 10 seconds.

- **Open a file.** Use Finder or drop audio, video or an animated GIF onto the window or Dock icon. You can play a single file without adding its folder to the library.
- **Watch and edit a selection.** Switch audio tracks and subtitles, step through frames or return to a bookmark. Drag the In and Out points on the timeline, loop the selection and export a clip, audio or GIF. You can also save a single frame.
- **Listen.** Search your library, build playlists and queue tracks. Adjust the ten-band equalizer, choose track or album ReplayGain and set a sleep timer. Switch to the vinyl view, online radio, the local FM dial or YouTube Music.
- **Read.** Choose a folder of plain text or Markdown books in Reader. Adjust the font and size or switch to speed reading. Reader remembers your place, bookmark and speed.

See [radio metadata, recording and favorites](docs/radio-0441.md). Use the **radio icon in the Mac menu bar** for stations, favorites, volume and a sleep timer while the main window is hidden.

## TONFELD TV

Choose **LOCAL → TV** in PLAYER or launch TV directly. Use the channel buttons for YouTube, Netflix or Rezka UA. Use **+** for online TV and **LOCAL** for files. The TV keeps its own sign-ins.

Try VHS or CRT on a local clip and switch **FX** off to compare. Web channels have different controls. Netflix playback remains unverified. A preset does not guarantee service compatibility.

## TONFELD Browser

Use **+** on an empty tab to add up to eight shortcuts. **…** opens a second group with its own eight slots. Click outside to dismiss it. The second group is a display preference, not a private profile. The address bar offers local matches before search and remembers up to 20 distinct searches. Browsing history is separate.

**Browser** includes search provider selection, Kagi, page translation, full-page screenshots and bookmark import. Translation sends the selected public URL to the chosen service. [Browser MCP](agent/README.md) runs separately.

Browse with tabs, bookmarks and history. Right-click a linked picture to open or copy either the link or the image address. Use **Save As** to choose a destination or manage downloads in the queue. Individual media files go straight into the selected folder. Matching names get numbered.

Record a tab, window or display with your choice of audio sources. Review saved takes, recover eligible interrupted recordings and export MP4. Screen capture and microphone access require macOS permissions.

Open a compatible download or recording in **PLAYER**, or send a video directly to **STUDIO** for review.

## STUDIO and Framewright

[STUDIO](docs/studio.md) opens from PLAYER. Save a review session, attach notes to timecodes and [compare two cuts](docs/studio-ab.md) at corresponding frames.

Choose **Photo**, **Audio** or **Video** from the STUDIO toolbar.

- **Photo** — crop, adjust color and combine images, editable masks and text. Make a cover, export a PNG or JPEG, or use the composition in Video.
- **Audio** — import supported [Audacity projects](rust/audio/README.md), arrange tracks, trim a selection, loop a passage, place markers and apply effects per track. Save a version before exporting WAV, FLAC, MP3 or M4A.
- **Video** — split linked picture and sound, add titles or SRT subtitles and adjust the framing. Choose an analog effect and adjust its strength. Export MP4 in 16:9, 9:16 or 1:1. Pack the project with its media before moving it to another disk.

[Editing and recovery](docs/studio.md#editing-in-0460) · [MCP setup](docs/updating.md#native-0470)

[Framewright](https://markoblogo.github.io/framewright/) uses TONFELD to review footage and prepare releases. The [Framewright project](https://github.com/markoblogo/framewright) is also on GitHub.

| Task | Workflow |
| --- | --- |
| Select footage | Filter a local folder by type, label or duration. Group exact duplicates, mark In and Out, then export [source-linked selections](docs/fw-local-4-selection-contract.md). |
| Check an edit | Request an [inspection pack](docs/studio-inspection.md) of exact PNG frames and contact sheets. Send timecoded feedback to the linked Framewright project. |
| Review a delivery | Switch between the available YouTube, Shorts and TikTok versions. Save the video, cover and subtitles, or copy the supplied title, description, tags or caption for the selected version. |

The installer includes [Browser and STUDIO MCP executables](docs/updating.md#native-0470). Run **Diagnostics.command** from the installer to check an isolated copy. Register each service in your MCP client and refresh its tool list after updating. Installing the apps leaves existing client configuration and permissions unchanged.

## Recording and privacy

In PLAYER, **REC** uses the microphone in LOCAL mode or the current stream in RADIO. For YouTube Music, capture depends on the session and stream. Stop to choose where to save the WAV file. Only record or download material you have permission to use.

The built-in YouTube Music session is separate from external browsers. The [optional companion](docs/browser-support.md) connects an external Chromium browser. Online services receive normal network requests when you use them. The FM dial plays internet streams. Device location is optional.

The legacy 0.41.x [integration API](docs/integration-api.md) and [WebSocket bridge](docs/protocol.md) listen on loopback by default. Keep authentication and origin restrictions enabled. See the [security policy](SECURITY.md).

## Build from source

For the **native development build**, use the [Apple Silicon build guide](rust/release/README.md). It builds PLAYER, Browser, TV and both MCP services. The [release checklist](docs/releases/native-0470.md) explains how the source archives match the installers.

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
