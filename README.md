<picture><source media="(prefers-color-scheme: dark)" srcset="app/src/renderer/assets/tonfeld-wordmark.svg"><img alt="TONFELD" src="docs/branding/tonfeld-wordmark.svg" width="360"></picture>

**Mac only / Apple Silicon (arm64).** A personal media player, shared on GitHub. Current development and future releases target macOS only; the bundled media core currently requires macOS 27.2+. [Platform policy](docs/cross-platform.md).


[![CI](https://github.com/markoblogo/TONFELD/actions/workflows/ci.yml/badge.svg)](https://github.com/markoblogo/TONFELD/actions/workflows/ci.yml) [![License](https://img.shields.io/github/license/markoblogo/TONFELD)](LICENSE)

A compact retro media player for local audio/video, collections, online radio and YouTube Music. Formerly **YTMamp**. Without an incoming file, starts paused in LOCAL mode. Play files directly or from their original music folders.

**[Watch the TONFELD demo on YouTube](https://youtu.be/YEk6wQTMyag)** · Framewright reviews ZERO CENSUS frame by frame.

<a href="https://youtu.be/YEk6wQTMyag"><img src="https://i.ytimg.com/vi/YEk6wQTMyag/maxresdefault.jpg" alt="Watch Framewright review ZERO CENSUS in TONFELD" width="640"></a>

## Download

[Download the latest stable version for Apple Silicon](https://github.com/markoblogo/TONFELD/releases/latest). Requires macOS 27.2 or later. Choose the DMG or ZIP for Mac. Check the version on the release page before installing.

[Version 0.41.7](docs/releases/v0.41.7.md) packages **TONFELD.app** (PLAYER, STUDIO and Reader) and **TONFELD Browser.app** together. Either app can run alone. Browser supports tabs, media downloads, screencasts and sending files to PLAYER or STUDIO. The [0.32.4 release](docs/releases/v0.32.4.md) contains only the player.

Open files directly, drop them on the window or Dock, use the timeline and media keys, switch tracks and subtitles, and save bookmarks. The mixed queue, recents, favourites and playlists work alongside radio and YouTube Music.

## Listen

| Mode | Features |
| --- | --- |
| LOCAL | Multiple selected folders, external drives, tags, embedded/folder covers, albums and search. Play MP3, WAV, FLAC, M4A, AAC, OGG and OPUS where Electron supports decoding. No whole-computer scan or music copying. |
| Playlists and Queue | Under LIBRARY, create/rename lists and add checked tracks or search results. Playing a list copies it into the editable Queue. Reordering does not restart the current track. Unavailable files stay listed; saved lists and queue return paused after restart. |
| VINYL | Optional collapsible local deck, shared transport/seek, album label and progress-driven tonearm. Opens alone or beside LIBRARY. Original Canvas visualization, without physical groove simulation or preprocessing. |
| RADIO | Global catalog; search by name, genre and language; sort by popularity/name/genre/language/country/region. Save stations and filter Saved stations. Compatible stream alternatives share saved state. Missing artwork uses a centered TONFELD wordmark. |
| Local FM | Online counterparts of local terrestrial stations on a frequency dial. Next/Prev SEEK tries compatible streams and skips unavailable channels; drag to tune manually. Optional search hiss stays outside the recording signal. |
| FM city | Choose Device location or a saved directory: Nantes, Rennes, Menton, Kyiv and visited French places. Manual selection survives location changes and restart. Switching directories keeps the current stream until a station is chosen. |
| YT MUSIC | A lazy internal YouTube Music session, independent of external Chrome. OPEN/LIBRARY show the site for sign-in and playlist selection; closing the service window hides it while listening. The compact player controls playback, volume, Next/Prev and supported service actions. |

Google login and playback, then the corrected Next control and real waveform, were accepted on the owner's Mac in 0.11.1/0.11.2. The internal session persists in its separate app partition. Leaving YT MUSIC pauses it; ordinary LOCAL startup does not load it. Site changes can affect compatibility. Missing audio-analysis data shows a flat NO WAVE line rather than simulated music.

The compact player is **360 × 116**. LIBRARY/VINYL collapse independently. View, right-click and tray menus plus Cmd/Ctrl `-`, `=` and `0` select 75/100/125/150% size. **_** hides the player while audio continues; restore it from the Dock/menu bar/tray. **X** quits. Waveform/deck rendering stops when inactive or hidden.

## Record

| Mode | REC captures |
| --- | --- |
| LOCAL | Microphone/dictaphone, with permission requested after REC |
| RADIO | Current station audio, without tuning hiss |
| YT MUSIC, internal | Ordinary media stream of the internal session, when capture is available |
| YT MUSIC, companion | Explicitly approved active YouTube Music browser tab |

REC, recording pause and STOP are separate from listening. STOP opens **Save As** for stereo 48 kHz / 16-bit WAV. Cancel retains the pending file for Save As or Discard. Source changes/quit end capture and offer to save; interrupted WAVs can recover on restart. The 512 MiB writer limit and 256 MiB disk reserve bound storage, about 11 MiB/minute. No recordings library, meeting capture, transcription or summarization is included.

Internal YT recording needs no companion and captures neither microphone nor all system audio. For the optional browser backend, press desktop REC and explicitly START RECORDING in the active tab's companion popup. See [browser support and limits](docs/browser-support.md).

## Install and update

Finish any recordings and quit both apps. Back up your closed profiles and previous apps. Copy both apps from the same package into Applications, keeping their names unchanged. The switch buttons require matching versions in one folder. Private preview profiles remain separate. See [profile paths and rollback](docs/updating.md).

The first update-capable version needs one manual installation. Thereafter use **Help / Check for updates** or the tray/menu-bar entry. Review the version and changes, explicitly download, then open the verified system installer. Optional once-daily startup checks do not download or interrupt music. A recording must be saved/discarded before installation. See [updating, integrity checks and recovery](docs/updating.md).

The optional **YouTube Music connection / Browser companion** menu retains external-browser support. Only for that backend: extract the matching extension ZIP, load it unpacked in your Chromium profile, copy the bridge token from TONFELD into its popup and connect. Keep the same extension folder when updating to retain its identity/preferences.

## Coverage, privacy and storage

Frequency facts are separate from stream availability and RF reception. Bundled references contain Nantes 33, Rennes 29, Menton 19 owner-selected candidates and Kyiv 35 FM services. Counts are not guarantees of playable streams. France is the automatic frequency provider; travel-radio expansion is deferred. See [sources, refresh and availability limits](docs/radio-frequency-sources.md).

Optional macOS device location uses Core Location and Apple's city lookup. Locations are rounded locally; the private visited-place cache holds at most 50 areas/1 MiB. French facts refresh weekly on use and online addresses daily or after failure, with last-good fallback. The global catalog works without device location.

Radio Browser provides the catalog. Station audio/artwork providers see the normal network request/IP. Muted decoder previews run three at a time, bounded to six seconds/128 KiB; success is reused for 15 minutes and failure cools down for five minutes. HLS-only streams remain unsupported.

Local collection limits: 20 folders, 10,000 unique tracks, 5,000 tracks/50,000 examined entries per root, a 16 MiB manifest and 32 MiB artwork cache. Scans skip symlinks. Audio stays in the original locations. Settings use private atomic replacement; installation does not relocate music or import external browser cookies.

Opening internal YT MUSIC contacts Google/YouTube normally. Update discovery/download contacts the public GitHub repository/CDN without account tokens, cookies or profile upload. The browser companion's stored preferences/token may sync through its browser account. Recordings go to the local writer and your Save As destination. No transcription service is contacted. Last.fm is disabled unless configured.

HTTP/WebSocket bind to loopback by default; LAN exposure requires authentication and explicit browser-origin allowlists. Compatibility IDs, headers and protocols retain their YTMamp spelling. See [security policy](SECURITY.md), [bridge protocol](docs/protocol.md), [integration API](docs/integration-api.md) and [current audit](docs/audit-0.12.0.md).

## Develop

Node.js 22.12+; CI uses Node.js 24.

Select [STUDIO](docs/studio.md) in the same window for saved sessions, timed notes, [A/B comparisons](docs/studio-ab.md), [inspection packs](docs/studio-inspection.md) and [Framewright selections](docs/fw-local-4-selection-contract.md).

The owner-selected development direction is one local audio/video player, suitable
for opening files directly and eventually acting as the Mac default media app.
The [unified implementation order](docs/roadmap/multi-source-player.md) connects
playback, files, library, review, online sources and recording on one foundation.
This is the development plan, not a claim that the current preview handles all formats.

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

[Contributing](CONTRIBUTING.md) explains the generated Electron checks and native-test boundaries. Building needs an Apple Silicon Mac, Xcode command-line tools and the documented Homebrew SDK; the packaged player carries its runtime. Brand vectors/raster assets need no runtime font download. No new runtime dependency was added for vinyl, internal music or managed updates.

See [roadmap](docs/roadmap/multi-source-player.md), [changelog](CHANGELOG.md), [Mac platform policy](docs/cross-platform.md) and [license](LICENSE). TONFELD is independent of Google, YouTube and the vintage electronics brands that inspired its visual direction.

<!-- ABVX:ECOSYSTEM:BEGIN -->
## ABVX ecosystem

- [AGENTS.md_generator](https://agentsmd.abvx.xyz/) — Keeps repository guidance and machine-readable context current. Current release: `v0.5.1`.
- [abvx-agent-skills](https://abvx.xyz/work/abvx-agent-skills) — Uses shared, reviewable agent capabilities during maintenance. Current release: `v0.16.1`.

_This block is generated from the reviewed ABVX ecosystem registry._
<!-- ABVX:ECOSYSTEM:END -->
