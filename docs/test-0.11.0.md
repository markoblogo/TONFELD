# Internal YouTube Music preview: 0.11.0

The owner accepted the vinyl/playlist/artwork 0.10.0 preview, deferred public release until several more updates, and prioritised internal YouTube Music before the updater. This branch builds on that accepted preview. No merge/tag/public release is part of this pass.

[Download the Apple Silicon preview](https://github.com/markoblogo/TONFELD/actions/runs/48080077132/artifacts/16177152301). The archive contains the DMG, app ZIP and optional matching companion. Final code `1533d7168bffe97c0cd78e608b739687a0e43188`; [all three CI jobs passed](https://github.com/markoblogo/TONFELD/actions/runs/48080077132). Archive digest and test boundaries are recorded in [smoke-test.md](smoke-test.md).

## First Mac check

1. Quit the old TONFELD and install the new preview over it, preserving the original profile. LOCAL still starts paused. Confirm music folders, saved local playlists, vinyl, radio favourites and cities remain.
2. Select YT MUSIC. The app lazily loads its internal music window. Sign in there if needed; no Chrome companion is needed in internal mode. This is a separate app session, not an import of Chrome cookies. A browser window is visible for sign-in and choosing music; it can then be hidden.
3. Use your actual library/playlist in the music window and start a track. Close that window: it should hide while music continues. In the compact player, check track/artist, Play/Pause, Next/Prev, seek and volume. OPEN and LIBRARY reopen the internal music window.
4. Hide/restore the compact player and keep listening. Switch to LOCAL or RADIO: YouTube must pause. Return to YT MUSIC and resume. Quit/restart TONFELD, then check whether your account session remains signed in. App startup must not start hidden YouTube audio.
5. Press REC during a playing track, pause/resume recording, STOP and Save As WAV. Play the saved WAV. Capture uses the page's ordinary media capture API; if a track does not expose a recordable stream, show the error and do not claim a successful recording. Source changes/navigation/crashes must end capture safely.

If Google rejects this browser or sign-in fails, report the exact visible message and stage. Opening the website, seeing the library, or passing generated-audio tests alone does not establish real authenticated YouTube Music compatibility. No password/cookie extraction, token copying, account-warning bypass or hidden login is implemented.

## Existing companion option

Tray/menu bar → YouTube Music connection → Browser companion (compatibility) preserves the previous workflow. Stop recording before changing backends. Choose Internal player to return. An inactive companion must not overwrite internal track/state or play through another source.

## Boundaries

The internal window has an isolated persistent partition, no Node integration or page-exposed application API, sandbox/context isolation enabled, deny-by-default device permissions, denied downloads/popups to arbitrary destinations and restricted top-level music/account navigation. It shares neither the local renderer session nor Chrome's profile. HTTP cache is disabled for this partition; cookies persist for sign-in. Music controls and capture reports are accepted only from its music main frame.

The original browser companion remains unchanged except matching version. Generated Electron fixtures use a test-process-only entry/origin policy with synthetic audio; production does not accept a custom site URL. Google sign-in, actual account playlists, protected-content behavior and native Mac audio capture remain owner acceptance items.

The build is ad-hoc signed, not Apple-notarized. Read the corresponding smoke-test.md entry for exact CI/code/artifact evidence. Public release remains 0.9.0. Updates, video services and the recording/transcription workspace remain deferred.
