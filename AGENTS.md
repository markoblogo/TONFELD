# TONFELD agent guide

Current public release: **v0.12.0**, published and verified on 8 December 2026. The owner accepted the 0.11.3 updater preview. Candidate/main/release and production Mac download checks passed; see docs/releases/v0.12.0-verification.md. The agreed updates/audit/documentation/release block is closed. The owner also confirmed the real 0.11.3-to-0.12.0 update, installation/reopen and retained-data check; do not begin further features without the next agreed block.

TONFELD is an Electron desktop mini-player for local collections, online radio and YouTube Music. The owner accepted 0.11.2 internal music controls/waveform and authorised updates, then a bounded comprehensive audit/optimisation, refreshed documentation and a public release. See `docs/workplan-0.12.md`. The selected updater downloads/verifies a package and opens the normal system installer; Apple-signed automatic replacement is deferred. Preserve native acceptance separately from generated tests. The Manifest V3 companion remains optional compatibility support. Do not start TV or transcription features in this block.

## Start here

Read `README.md`, `docs/protocol.md`, `docs/integration-api.md`, and `app/package.json`. Keep app, extension, protocol, and installation docs consistent.

## Security invariants

- Bind HTTP and WebSocket services to loopback by default.
- Require `INTEGRATION_TOKEN` whenever `INTEGRATION_HOST` exposes the HTTP API beyond loopback.
- Never reflect arbitrary browser origins. Use the explicit OBS and cast origin allowlists.
- Keep bridge authentication enabled in production; `LOCAL_TRUST=true` is development-only.
- Keep Electron renderer isolation, sandboxing, navigation blocking, and CSP intact.
- Keep internal music in its own persistent partition with no page-exposed application API. Accept internal playback/capture reports only from that window's music main frame. Do not import external browser cookies or bypass account warnings. Preserve lazy loading and source-switch pause behavior.

## Verification

From `app/`, run:

```bash
npm ci
npm run check
npm audit --audit-level=high
npm run pack
```

Do not treat a package build as an interactive desktop or browser smoke test. Record those separately in `docs/smoke-test.md`.

## Release consistency

Before tagging, keep these versions equal:

- `app/package.json`
- `app/package-lock.json`
- `extension/manifest.json`

A tag starts release builds for macOS, Windows, Linux, and the extension ZIP. Confirm the workflow and public release assets before calling a release complete.

## Rename compatibility

Keep the legacy application ID, profile, media scheme, bridge/API names and browser storage keys stable. The visible product is TONFELD. The approved TF monogram uses F rotated 180 degrees.
