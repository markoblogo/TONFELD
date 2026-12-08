# 0.11.3 updates and audit preview

[Download the checked Apple Silicon preview](https://github.com/markoblogo/TONFELD/actions/runs/48102627376/artifacts/16186334984). CI 48102627376 passed all three platforms, 142 tests plus 13 repeated integration checks and generated desktop flows.

First install this preview manually over TONFELD, keeping the existing profile. The public stable feed is still 0.9.0 until the combined release is published. A development preview must report this as up to date; it must not offer a downgrade.

## Native Mac check

1. Quit the old player, replace the app using the DMG, reopen. Confirm folders, playlists, saved stations/city, scale/volume and internal YouTube login remain present.
2. Start a local track. Open Help / Check for updates or the tray entry. Confirm installed 0.11.3, the public version/status and a readable window; checking must not stop music.
3. Disable startup checks, close and reopen TONFELD; reopen Updates and confirm the preference remains disabled. Manual checking must still work. Re-enable if desired.
4. Briefly check RADIO and internal YT MUSIC, Next/Prev, hide/restore and the real waveform. Pause and resume local playback. Save a short recording as usual.
5. After 0.12.0 becomes public, check from this preview, review the real changes, download and cancel once, then retry. Open installer must be blocked by an active/pending recording. After saving/discarding, cancel the native installer confirmation once: music/app should stay open.
6. Confirm Open installer again. TONFELD quits after macOS accepts the DMG; replace the app normally and reopen. Check About/version, retained settings/library/playlists/saved stations and the existing internal account session. macOS approval prompts remain possible with ad-hoc signing.

Do not delete the profile to test installation. Report the exact visible error/status if a check fails; do not send passwords, account codes, cookies or tokens.

Generated tests cover synthetic download/integrity/installer handoff and isolated profiles, not an actual installed-account update. Live-download diagnostics fetch a public package but never execute it. The actual older-to-newer install is a separate native check.

Owner checkpoint, 8 December 2026: the owner downloaded/installed this exact preview and reported that everything works. Items concerning a real newer public release follow after 0.12.0 publication.

Native final checkpoint, 8 December 2026: after the published 0.12.0 update instructions (Help / Check for updates, download, normal Mac replacement, reopen and retained settings/playlists/internal-account check), the owner reported that everything worked. This closes the user-driven 0.11.3-to-0.12.0 update acceptance on the owner's Mac. It does not imply interactive Windows/Linux acceptance or independent observation of every negative test. The agreed updates/audit/documentation/release block is complete.
