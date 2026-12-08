# TONFELD development notes for WARP

Follow the root [AGENTS.md](../AGENTS.md) and [README](../README.md). Current public release is 0.12.0. Product behavior, exact verification and deferred features are in [the roadmap](../docs/roadmap/multi-source-player.md) and [release verification](../docs/releases/v0.12.0-verification.md).

From app/: npm ci, npm run check, npm audit --audit-level=high, npm run pack, npm start. Packaging uses dist:mac, dist:win and dist:linux; generated output is in dist/. Mac builds need Xcode command-line tools for the native location helper. Keep app/package/lock/companion versions consistent.

## Architecture

- src/main/main.js orchestrates lifecycle, source routing, compact layout, permissions, recording, optional bridge/API and the updater.
- Local collection/media/playlists modules handle bounded selected-folder metadata, original-file ID-only serving and atomic saved lists. Settings use private atomic replacement through settings_file.js. Keep the legacy app ID/profile paths and ytmamp-media scheme.
- radio_library/radio_player and network/directory modules separate catalog streams from actual local FM facts. Public-address checks, pinned DNS, redirect/preview/cache limits and source checks remain required.
- embedded_ytm.js owns the lazy persistent internal YouTube session; ytm_preload.js supplies bounded metadata, real visualization and explicit ordinary-media capture. No remote page API, Node privileges, cookie imports, account or DRM bypass.
- app_updates.js owns the fixed official stable feed, bounded download/hash/OS metadata checks. update_ui.js owns the separate isolated local window and explicit normal-installer handoff. No update actions over HTTP/bridge and no automatic app replacement helper.
- The local preload exposes narrow source/library/recording controls. Privileged player/update/internal-service IPC requires the exact owned main frame. Renderers keep sandbox/context isolation/CSP and blocked navigation.
- Renderer modules handle the compact UI, albums/playlists/queue, radio, shared audio/recording and optional vinyl. Pause/hide suspend continuous visualization without stopping hidden playback.
- ws_bridge.js retains authenticated loopback v1 compatibility for the optional Chromium companion. The internal session is the default, not an external-browser dependency. HTTP LAN access requires a token and explicit origin allowlists.

## Checks and boundaries

Generated Electron checks use isolated profiles/audio. They cover local/library/vinyl/playlists, internal playback/sign-in navigation, recording and update UI; the synthetic update installer is never executed. Live service diagnostics are separate. A real OS install/account/profile check is not proved by packaging. Public release verification records exact immutable commits, CI and asset checks.

Preserve the accepted compact experience and source isolation. TV/video services, travel-provider expansion and recordings/transcription are deferred. Do not start them as incidental maintenance.
