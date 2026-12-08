# Security policy

Only the latest TONFELD release receives security updates.

## Network model

The desktop-extension WebSocket bridge listens on `127.0.0.1:18765` and requires a per-install pairing token by default. The HTTP integration API listens on `127.0.0.1:18880` by default.

LAN access is opt-in. A non-loopback `INTEGRATION_HOST` requires `INTEGRATION_TOKEN`, and browser-based cast clients require an explicit `CAST_ORIGIN_ALLOWLIST`. Optional Last.fm integration sends playback metadata to Last.fm only when configured.

The internal YouTube Music window uses a separate persistent Electron partition, sandbox/context isolation, disabled Node integration and no page-exposed application API. Top-level navigation is restricted to music/account hosts, device permissions and downloads are denied, and privileged playback/capture reports require that window's music main frame. Cookies stay in the app profile; Chrome cookies are not imported. Google/YouTube receive normal website requests when this mode is opened. Internal recording uses the page's ordinary media stream after REC, not system-wide audio or microphone capture. Service sign-in and protected-content compatibility require real account testing.

## Report a vulnerability

Please use GitHub's **Report a vulnerability** form in the repository Security tab. If private reporting is unavailable, contact the maintainer without publishing exploit details in a public issue.

## Managed installer updates

The fixed official GitHub stable feed and exact version/platform asset names are used over validated HTTPS redirects. Download size, bounded cache/disk reserve, SHA256SUMS/API digest and a fresh pre-handoff hash are checked. Node-written packages receive normal OS internet-download metadata before being offered. Notes are rendered as text in an isolated window; the exact owned main frame alone may request update actions. No updater commands are exposed through integration APIs or the companion.

Installation is explicit and blocked by pending/active recording. The normal system installer completes replacement; no custom replacement helper or OS-protection bypass is included. Mac packages are ad-hoc signed, not notarized. Checksums trust the publishing repository and do not provide an independent publisher signature. See [updating](docs/updating.md) and [the bounded audit](docs/audit-0.12.0.md) for remaining limits, including moderate build-tool findings.
