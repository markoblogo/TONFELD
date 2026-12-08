# YouTube Music sign-in fix preview: 0.11.1

[Download the Apple Silicon preview](https://github.com/markoblogo/TONFELD/actions/runs/48087588177/artifacts/16180343230). Final code `4cec210f9c0f98da0ba08635426a9db1594c1755`; [CI passed on macOS, Windows and Ubuntu](https://github.com/markoblogo/TONFELD/actions/runs/48087588177). The archive contains the DMG/app ZIP and optional matching companion. Exact test limits and archive digests are recorded in [smoke-test.md](smoke-test.md).

The owner reached Google's password step and then reported that several two-step confirmation routes stopped advancing. The screenshot confirms a normal Google device security-code form, not a passkey challenge. The previous passkey explanation does not diagnose this failure.

Code inspection found a concrete navigation defect: `accounts.youtube.com` was absent from the allowed first-party authentication hosts. A Google-to-YouTube session handoff to that host was silently cancelled by TONFELD. This patch permits that exact HTTPS host and the explicit French account host `accounts.google.fr`; further blocked destinations become visible. It is a relevant fix, not proof that the owner's particular request reached that redirect. [Google's hostname guidance](https://support.google.com/chrome/a/answer/6334001?hl=en) includes `accounts.youtube.com` and regional account hosts.

## Observed native result, 8 December 2026

The installed bundle was read-only checked as 0.11.1. The owner reported successful sign-in; native UI inspection showed the actual signed-in music home/library, then service advertising and a real track with advancing elapsed time. The owner confirmed audible playback. No account identifier, track/playlist name or screenshot is retained in this record. An attempted agent click was rejected because the user had changed the UI, so playback initiation is not attributed to the agent. Compact transport, hidden-window listening, source pause, restart persistence and actual-track recording were not verified in this interaction.

## Mac check

1. Quit the old player and install 0.11.1 over it. Keep the existing app profile; do not clear cookies or change account-security settings for this test.
2. Select YT MUSIC and start the sign-in flow. Complete the confirmation directly in Google's window with a current code or offered phone confirmation. Do not send the code to the maintainer. Check whether Next reaches YouTube Music and your library.
3. If login succeeds, play a real track, close the service window and test compact Play/Pause, Next/Prev, volume and seek. Switch sources to check that YouTube pauses. Restart and check whether sign-in persists. Real-track recording remains a separate check.
4. If Next stalls again, use the tray/menu-bar **YouTube Music connection → Copy connection diagnostics** and send that text. It contains app/runtime/backend state and at most 20 in-memory host/event/status records. It excludes paths, queries, fragments, credentials, codes, cookies, headers, request bodies and response bodies. It is not automatically saved or transmitted. A newly blocked host should also appear as a compact-player notice.

The synthetic desktop regression supplies generated HTTPS responses in a temporary Electron profile, sends a generated form POST through account-host 302 redirects and returns to a generated music page. No actual Google requests or account credentials are used. This verifies app navigation handling, not Google's acceptance of the account.

The original 0.10.0 owner acceptance remains valid. 0.11.1 login and initial real-track playback are confirmed; broader native controls/capture acceptance is still pending. No public release, engine upgrade, cookie import, account-warning bypass, updater or TV work is included.
