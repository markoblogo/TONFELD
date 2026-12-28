# TONFELD changelog

## [0.48.8](docs/releases/v0.48.8.md) · build 636 · unreleased

- Save single podcast episodes in MP3 or M4A and preview Quick Sites with local covers.
- Select the current Instagram item or a carousel and improve media downloads from X.
- Check edits before export, audition audio corrections and compare encoded results with the timeline.
- Align Browser MCP and both STUDIO connections with the combined runtime.

## [0.47.0](docs/releases/v0.47.0.md) · build 626

- Open HLS and DASH in PLAYER and hand off links from Browser and TV. Select audio, subtitles and quality.
- Improve resume and seeking, add local HTML support, recent searches and two shortcut groups.
- Extend Reader file support and give the three apps distinct icons.
- Add Browser MCP version negotiation and installer diagnostics. Refresh both MCP clients after updates.

## [0.46.0](docs/releases/v0.46.0.md) · build 620

- Launch TV from PLAYER or on its own. Switch between local files, online streams and web channels.
- Edit layered covers in Photo and transfer a composition to Video. Apply analog FX to the video export.
- Add Photo to STUDIO MCP, bringing the tool count to 20. Browser MCP retains 11.
- Include ICY radio metadata and limited AUP3 import from the 0.44.x development cycle.
- Restore the TF icon on PLAYER, Browser and TV.

## [0.44.0](docs/releases/v0.44.0.md) · build 616

- Edit audio tracks and linked video in STUDIO. Save revisions, recover drafts and export finished media.
- Pack video projects with their sources and relink identical copies after a move.
- Use the new `studio_audio` and `studio_video` MCP tools. Browser retains its 11 tools.
- Upgrade both apps together from build 613 and retain the prior pair for rollback.

## 0.42.2 · Included in 0.44.0

- Start internet radio from the PLAYER menu bar icon. Choose Lo-Fi, Focus, Ambient, Jazz, Nature or Sleep.
- Change stations, save favorites, adjust volume and set a sleep timer while the radio window stays hidden.

## [0.42.1](docs/releases/v0.42.1.md) · Included in 0.44.0

- Use one version for the Browser MCP executor and its Rust bridge.
- Clarify native installation, MCP setup and rollback. Track the [roadmap](docs/roadmap/tonfeld.md).
- Simplify PLAYER and Browser display names while retaining existing profile and bundle paths.

## [0.42.0](docs/releases/v0.42.0.md) · 2026-12-22 · build 613

- Moved PLAYER to AppKit with libmpv and Rust components. Restored source switching through LOCAL.
- Included separate Browser and Studio MCP entry points, asynchronous recording and recovery checks.
- Added a shared-folder installer, reversible application updates and matching source inventories.

## 0.41.14 · previous source preview

- Expand PLAYER file support, stream handling and default-player controls on Apple Silicon.
- Add Browser search providers, translation, full-page PNG capture and bookmark import. Keep tab controls responsive while media discovery runs.
- Allow media on pages with passive sign-in elements. Guard active password and verification-code fields.
- Include the optional Browser MCP worker, isolated service profiles and guest recording tests.

## 0.41.7 · Mac arm64

- Package PLAYER, STUDIO and Reader alongside a separately launchable Browser with two-way switching and media handoff.
- Add a combined context menu for links and media, direct file saving, download history, screencasting, recovery and MP4 export. [Installation and release notes](docs/releases/v0.41.7.md).

## 0.32.4 · Mac arm64

- Integrate daily Mac playback and library fixes, local audio controls, PLAYER to STUDIO transfer, Quick Tools, visual ranges and hover previews. [Release notes](docs/releases/v0.32.4.md).

## 0.12.0

- Combine the accepted vinyl/playlists and internal YouTube Music blocks with managed installer updates and audit fixes. See docs/releases/v0.12.0.md. Public assets and the production update download are verified in docs/releases/v0.12.0-verification.md; user-driven installer replacement remains a separate native check.
- Consolidate current installation, browser/recording, security/privacy, platform, recovery and roadmap documentation. Retain historical results in the test log.

## 0.11.3 managed updates preview

- Add a separate Updates window with stable-version checks, release notes, optional once-daily startup discovery, progress and cancellation. Discovery uses only official TONFELD releases; downloading is explicit.
- Stream the matching platform installer into a bounded private cache, checking declared size and SHA-256 against release checksums and the GitHub asset digest when available. Reserve disk space, remove failed partial downloads and reverify before system handoff.
- Open the normal system installer only after explicit confirmation and outside recording; quit only when handoff succeeds. Preserve app/profile identity and collections. macOS still requires the normal installer replacement step with the current ad-hoc builds; fully automatic Apple-signed updates are deferred by owner choice.
- Preserve normal OS download marking, use the app package version under Electron test runners and reject non-owner frame Quit requests. Save settings by private atomic replacement; suspend continuous waveform drawing while paused/hidden and avoid repeated update-session listeners.
- This preview prepares the agreed audit/documentation/release sequence; it is not the final public 0.12.0 release.

## 0.11.2 internal music controls and real waveform preview

- Support the modern accessible YouTube Music transport group, including Russian Next/Prev labels, while retaining the legacy player bar. Scope control lookup to the transport group and respect disabled buttons.
- Read title/artist/album from Media Session with bounded DOM/title fallbacks, fixing missing track metadata on the modern page.
- Analyse the ordinary media capture stream for a real waveform at 20 Hz, without rerouting or duplicating speaker audio. Suspend analysis when the compact player is hidden, paused or in another source. Keep visualization separate from explicit recording.
- Show a flat missing-signal indicator instead of an artificial sine wave. Generated checks cover modern controls, metadata, actual waveform, silence, visibility suspension and recording coexistence; native re-test remains required.

## 0.11.1 sign-in navigation fix preview

- Permit the exact `accounts.youtube.com` host needed for the Google-to-YouTube session handoff, plus the explicit French account host `accounts.google.fr`. Other navigation restrictions, renderer isolation and device-permission defaults remain enabled.
- Report blocked destinations instead of silently cancelling them. Add opt-in copying of at most 20 in-memory connection events with hosts/status codes only, without URL paths/queries, request data, cookies or account values.
- Add a synthetic Electron form-POST/302 handoff regression. Actual Google sign-in still requires owner verification; the reported screen is ordinary two-step security-code confirmation, not evidence of a passkey failure.

## 0.11.0 internal YouTube Music preview

- Add a lazy, isolated persistent YouTube Music window, hidden during everyday listening and visible for sign-in/library selection.
- Route compact controls/metadata and explicit media-stream recording to the internal session. Preserve the browser companion as an explicit compatibility backend.
- Preserve the owner-accepted vinyl/playlist/artwork block. Public release and updater work are deferred by owner priority.
- Generated tests do not establish Google account sign-in or actual subscribed-service playback; native acceptance remains required.

## 0.10.0 test candidate

- Add persistent local playlists and an editable playback queue, including saved ordering, unavailable-track labels and restart without autoplay.
- Add an independently collapsible vinyl deck, driven by existing local playback, with artwork, tonearm progress and shared transport/seek. Animation stops while collapsed, hidden, paused or in another source.
- Center a full TONFELD wordmark in square missing/broken radio artwork.
- Add bounded atomic playlist storage, trusted-frame/source checks and generated desktop coverage. This is a review preview, not a tagged public release.
- Refresh ws to 8.23.1, cross-spawn to 7.1.2 and pin the packaging chain's tar to 8.1.5 after newly reported high/critical advisories. Build/compatibility checks remain required.

## [0.9.0] - 2026-11-17

- Rename the visible player and companion to TONFELD with the approved typographic TF identity; preserve existing profiles, app ID and integration compatibility.
- Use TF artwork for missing/broken station covers and a dedicated monochrome tray icon.
- Synchronize station Save/Saved controls, mini-player saving and Saved stations; retain saving across compatible stream alternatives.
- Replace faint tuning crackle with one volume-scaled search hiss outside the recording path.
- Refresh reviewed Nantes/Kyiv online counterparts and retain on-demand saved-city directories.
- Audit implementation/release checks, remove unused probes and reconcile current documentation.
- First public release of the combined multi-folder library, local FM directories and microphone/radio/YT tab WAV recording, following owner acceptance on macOS.
- Known cosmetic follow-up: center and rebalance missing station artwork, considering the full TONFELD wordmark.

Historical YTMamp releases:

# Changelog

All notable changes to this project will be documented in this file.

## [0.6.1] - Unreleased development preview

### Added
- An explicit hide button next to Quit: the window leaves the screen while the existing audio engine continues playing, with restoration through the tray/menu bar or Dock.
- Clear Quit/Hide labels and keyboard-accessible window buttons, including at the smallest player size.

### Fixed
- An explicit hide is no longer undone by a new YouTube playingStarted event. Showing the player explicitly restores normal auto-show behavior.
- Validate the renderer sender before accepting a hide-window request.

## [0.6.0] - Unreleased development preview

### Added
- Persistent library from several explicitly selected music folders, including nested folders and external drives; overlapping selections do not duplicate tracks.
- Read-only embedded metadata through the MIT-licensed `music-metadata` parser in a bounded worker, with filename/folder fallbacks.
- Embedded and folder cover art, album browsing, disc/track ordering and album-scoped playback queues.
- Accent-insensitive collection search and a folder filter in an expandable library window.
- Explicit library collapse/reopen controls that preserve browsing and playback, plus saved 75%/100%/125%/150% player sizes through context, tray and View menus.
- Refresh, cancel, safe folder removal and cached offline albums that return after reconnecting and refreshing.
- Generated tagged-audio tests, an Electron library smoke and a signed Mac package worker-loading check.

### Changed
- Migrate the stage 1 music folder automatically; retain the paused startup behavior and preserve playback while updating the library.
- Bound metadata and artwork storage without copying music or searching the whole computer.

## [0.5.0] - Unreleased development preview

### Added
- Local folder playback and queue, local startup mode and switching to the existing YouTube Music browser companion.
- Sandboxed media streaming with seeking, local waveform, saved folder/track/volume and an isolated Electron playback smoke.
- Ad-hoc signed Apple Silicon previews with strict signature verification before and after ZIP extraction.

## [0.4.1] - 2026-09-14

### Added
- Published a machine-readable v1 Cardputer integration contract for Pocket OS.
- Added a regression test that keeps the contract aligned with the implemented cast routes, actions, token header, and API version.

## [0.4.0] - 2026-09-11

### Added
- Packaged the Chromium companion as a versioned release ZIP.
- Added a tray action to copy the generated bridge token and an explicit extension pairing flow.
- Added CI packaging checks and dependency audits on macOS, Windows, and Linux.
- Documented the Cardputer ownership boundary: YTMamp maintains the remote API while device UX and validation live in [Pocket-OS-Cardputer-ABV](https://github.com/markoblogo/Pocket-OS-Cardputer-ABV).

### Changed
- Made the HTTP integration API loopback-only by default.
- Updated Electron, electron-builder, ws, and GitHub Actions.
- Synchronized desktop and extension versions and refreshed installation, contribution, security, and API documentation.

### Security
- Require `INTEGRATION_TOKEN` when the HTTP API binds beyond loopback.
- Apply authentication to cast routes and replace reflected CORS origins with `CAST_ORIGIN_ALLOWLIST`.
- Enable Electron renderer sandboxing, navigation blocking, and restrictive content security policies.

### Fixed
- Correct main-process paths for OBS and Last.fm modules so the Electron app starts from source and packaged builds.
- Disable the bundled Track Logger development sample so its panel does not cover playback controls.

## [0.3.3] - 2026-08-03
### Added
- Implemented local integration API contract baseline (`/status`, `/current-track`, `/events`) with versioned headers and auth/rate-limit behavior.
- Added Last.fm scrobbling with retry queueing and graceful degrade on failure scenarios.
- Added OBS overlay endpoint (`/obs`) with origin allowlist + CORS preflight handling + minimal payload contract.
- Extended CI smoke reporting with `/status` and `/current-track` contract matrix artifacts.
- Added a CI smoke-checklist validation and PR description automation for local API hardening.

### Changed
- CI now validates API contracts for `/status`, `/current-track`, `/events`, and `/obs` via checklist and smoke-summary export.

## [0.3.2] - 2026-06-09
### Added
- Added CI smoke-checklist generator artifact for every OS matrix run.
- Added detached tray/autostart hardening checks to the release smoke plan.

### Changed
- Hardened settings parsing around `startAtLogin`, `autoShowOnPlay`, and startup window bounds.
- Improved tray safety when window is closed/hidden before click actions.

### Fixed
- Guarded autostart application with error handling and explicit success/failure path.
- Added robust guard around tray/window lifecycle edge cases in startup and runtime.

## [0.3.1] - 2026-06-09
### Added
- Stabilization notes for Windows and Linux release artifacts and manual smoke checks.
- Documented verified desktop/browser matrix for users and contributors.

### Changed
- Updated app/extension versions to `0.3.1` for the stabilization patch release.
- Cleaned up tray lifecycle and autostart wiring for cross-platform shutdown and reconnect paths.

### Fixed
- Added defensive tray click guard when window is not available.
- Improved Windows/macOS autostart behavior to avoid hidden startup mode.
- Ensured tray object is released on app shutdown.

## [0.3.0] - 2026-06-09
### Added
- Windows release targets: NSIS installer and ZIP archive.
- Linux release targets: AppImage and DEB package.
- Cross-platform CI matrix for macOS, Windows, and Ubuntu.
- Linux autostart support via `~/.config/autostart/ytmamp.desktop`.
- Platform-specific installation and smoke-test documentation.

### Changed
- Release workflow now builds platform assets on matching GitHub-hosted runners.
- Local build scripts now expose `dist:mac`, `dist:win`, and `dist:linux`.

## [0.2.0] - 2026-06-08
### Added
- Like, dislike, shuffle, and repeat command support.
- Window position persistence across app sessions.
- WebSocket protocol validation and track metadata normalization.
- Unit and integration tests plus CI checks for lint/test on pushes and pull requests.

### Changed
- Reworked renderer-to-extension command relay to use one global IPC listener.
- Replaced tight playback polling with media-element events and a slower fallback loop.
- Reduced waveform payload frequency and bin count for lower content-script overhead.
- Updated tray menu refresh to reuse the existing system tray instance.

### Fixed
- Prevented stale IPC listeners after broken WebSocket connections.
- Added disconnected tab state so the app does not keep showing stale track data.

## [0.1.0] - 2026-01-19
### Added
- Initial public release of YTMamp.
- Electron-based mini-player for macOS.
- Chrome Extension (unpacked) to bridge YouTube Music with the desktop app.
- Retro-modern UI with neon green accents.
- Oscilloscope (waveform visualizer) with fallback animation.
- Media controls (Play/Pause, Next, Prev, Seek).
- Volume control with GainNode support.
- Auto-show player on playback start.
- Auto-hide native YTM mini-player overlay.
- System tray integration with visibility toggles.
- Automated DMG and ZIP packaging for macOS.
# 0.5.0 (unreleased)

- Add stage 1 local folder playback, a local queue, seek/volume/shuffle/repeat and paused restoration of the last selected folder and track. Music is streamed in place.
- Start in LOCAL mode and route controls/status through the selected source. Add an idempotent companion `pause` command for switching away from YouTube Music.
- Add isolated Electron playback automation and an Apple Silicon preview artifact. Whole-computer audio discovery is excluded; multiple-folder library, metadata, radio and vinyl remain subsequent stages.
- Update Electron to 44.11.1 and compatible locked transitive dependency patches to pass the high-severity dependency check.

## Stage 1 macOS installation follow-up

- Confirmed local playback on the owner's Mac with the MyMusic folder (15 tracks).
- Corrected ad-hoc signing for Apple Silicon previews. Pull-request builds had skipped signing, leaving an invalid outer Electron bundle signature.
- Added strict verification of the built app and the app extracted from the preview ZIP before uploading installers. Preview signing requires no developer certificate; Apple notarization remains a later release task.
