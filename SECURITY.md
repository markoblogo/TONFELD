# Security policy

Only the latest TONFELD release receives security updates.

## Network model

The desktop-extension WebSocket bridge listens on `127.0.0.1:18765` and requires a per-install pairing token by default. The HTTP integration API listens on `127.0.0.1:18880` by default.

LAN access is opt-in. A non-loopback `INTEGRATION_HOST` requires `INTEGRATION_TOKEN`, and browser-based cast clients require an explicit `CAST_ORIGIN_ALLOWLIST`. Optional Last.fm integration sends playback metadata to Last.fm only when configured.

The 0.11.0 review preview's internal YouTube Music window uses a separate persistent Electron partition, sandbox/context isolation, disabled Node integration and no page-exposed application API. Top-level navigation is restricted to music/account hosts, device permissions and downloads are denied, and privileged playback/capture reports require that window's music main frame. Cookies stay in the app profile; Chrome cookies are not imported. Google/YouTube receive normal website requests when this mode is opened. Internal recording uses the page's ordinary media stream after REC, not system-wide audio or microphone capture. Service sign-in and protected-content compatibility require real account testing.

## Report a vulnerability

Please use GitHub's **Report a vulnerability** form in the repository Security tab. If private reporting is unavailable, contact the maintainer without publishing exploit details in a public issue.
