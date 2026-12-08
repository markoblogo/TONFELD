# TONFELD 0.10.0 test pass

This is the agreed vinyl, local-playlist and artwork block. No public release is authorized by delivery of the preview. Use an isolated generated library for automated checks; preserve the owner's existing profile when upgrading the app.

[Download the checked Apple Silicon preview](https://github.com/markoblogo/TONFELD/actions/runs/48072241785/artifacts/16173785424): Mac DMG/app ZIP and companion 0.10.0. Quit TONFELD before replacing the app. It is ad-hoc signed, not Apple-notarized. Do not delete the original profile. Full test results and artifact digest are in [smoke-test.md](smoke-test.md).

## Use the new controls

- **VINYL** opens a separate local deck. It can coexist with LIBRARY or remain open alone. Collapse either panel independently. The same transport, current track, volume and seek position drive the deck; it adds no second audio source or physical vinyl effects.
- **LIBRARY / Playlists**: enter a name and press New. Rename uses the name field; Delete removes only the playlist.
- In **Tracks**, select the destination in Add tracks to. Add results adds the current track search results; check individual tracks to use Add checked instead. Albums remains the album browser.
- Select **Playlists**, choose a list and press Play playlist, or click a track. The playlist becomes a copy in the playback queue. Editing the saved list applies on the next Play playlist; Queue edits affect the current traversal immediately.
- **Queue** provides Play queue, up/down, remove and Clear queue. Editing does not reload the current audio. Removing the playing item lets it finish; Next selects the head and Prev the tail of the remaining queue. Clear queue lets the current item finish without an automatic successor.
- Missing/broken radio artwork now shows a centered TONFELD wordmark in the same square area as ordinary station logos.

## Owner Mac acceptance

1. Quit the previous TONFELD before installing the preview. Open LOCAL and confirm folders, metadata, saved stations, city directories and preferred scale remain. Startup must be paused.
2. Create and rename a playlist. Search music; add all results, then test checked-track selection. Reorder/remove entries and play the list. Next/Prev should follow its order. Album playback should still remain in its album.
3. Edit Queue during playback. Sound and play position should continue. Test removing the current item, an empty queue, shuffle/repeat and reaching the last item. Restart; verify the saved playlist/queue survive without autoplay.
4. Open VINYL. Check artwork on the centre label, track/artist, rotation, tonearm progress, pause/resume and the deck's seek/Prev/Next. Collapse the deck without interrupting playback. Hide/restore the app and check continued listening.
5. Test library alone, deck alone and both together at 75/100/125/150%. The transport and Collapse controls should remain reachable. Switch to RADIO/YT MUSIC; the local deck must close and local audio stop.
6. With a playlist saved, disconnect an external drive and refresh. Tracks stay in the list as unavailable; available queue entries still work. Reconnect and refresh. Do not remove any original files for this check.
7. Open radio cards with missing artwork. Confirm the full wordmark is centered vertically/horizontally and its square container matches ordinary covers. Check Save/Saved, FM tuning and a short radio recording for regression.
8. Confirm the existing LOCAL microphone and explicit YT tab recording flows still work when used. The vinyl controls do not change the recorded source.

## Storage and scope

Saved lists use `local-playlists-v1.json` in the existing profile. Limits: 100 playlists, 10,000 entries per list/queue, 20,000 total playlist references and a 4 MiB manifest. IDs and short metadata labels are stored; audio is not copied. Original folders and library metadata retain their previous storage and permission model.

The renderer is an original lightweight Canvas deck. [rauchg/vinyl](https://github.com/rauchg/vinyl) is the upstream concept reference; no upstream code, recordings, groove preprocessing or physical audio engine is bundled. No new runtime dependency is introduced. Expanded radio metadata, internal YT browsing, updates and video services remain separate blocks.

Clean CI passed on three platforms. Generated audio/remote build checks do not substitute for the owner's Mac listening test. Native 0.10.0 acceptance is pending. Stop after preview delivery for review.
