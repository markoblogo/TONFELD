# Release smoke plan

## v0.4.0 release candidate

Automated gates run on macOS, Windows, and Ubuntu:

- clean dependency install;
- JavaScript lint and unit/integration tests;
- production dependency audit;
- unpacked Electron package build;
- API smoke-summary and checklist validation.

Before publishing v0.4.0, manually confirm on each supported platform:

1. App launches and tray/menu icon appears.
2. **Copy bridge token** pairs a newly loaded extension.
3. Play/pause, previous, next, seek, volume, like, shuffle, and repeat work.
4. Waveform begins after one user interaction with the YouTube Music page.
5. Hide/show, media keys, reconnect, and quit behave correctly.
6. Each published installer launches from a clean install.

Observed locally on macOS on 2026-09-11: both the source app and packaged arm64 app started, the main window reported visible, the WebSocket bridge listened on loopback, and `GET /status` returned HTTP 200 with API version 1. Browser pairing and clean-install checks remain pending.

Record automated CI, release asset publication, and manual runtime checks separately. The v0.3.3 matrix in repository history is evidence for that release, not for v0.4.0.
# Local folder playback (development branch)

- Launch without network or companion: LOCAL is selected and playback is paused.
- Open a music folder containing nested folders. LIST shows the queue; the picker cancel action preserves the previous queue. Selecting a track plays it from its original location.
- Check MP3, WAV, FLAC and M4A samples available on the test machine. Check pause/resume, seek, previous/next, shuffle and repeat. Verify audible output and that the oscilloscope reacts to audio.
- Restart: the same folder/track and volume return paused. No audio copies appear in app data.
- Disconnect/reconnect an external drive; verify actionable feedback and successful folder re-selection. Check a corrupt file and an empty folder.
- Switch to YT MUSIC with the updated companion and a signed-in tab. Verify YT controls. Switch back to LOCAL: outgoing YT pauses, local metadata returns and local audio stays paused until Play.
- `npm run test:desktop` covers generated WAV playback, analyzer output, seek, pause, next, switching and bad files with muted output and isolated settings. macOS listening, actual YT authentication and external-drive recovery remain separate interactive checks.

## Stage 2 music library (0.6.0 development preview)

Automated coverage is separate from the following owner checks:

1. Update the existing Mac app while retaining its profile. Confirm the stage 1 folder and selected track migrate, with LOCAL selected and playback paused.
2. Use ADD to select two music folders. Confirm tags, embedded covers and folder covers; nested/overlapping folders do not duplicate tracks.
3. Open LIBRARY. Search by artist, album, Cyrillic text and genre; test the folder filter and no-results feedback. Switch between tracks and albums without interrupting audio.
4. Play an album with numbered tracks. Confirm its queue ends at the album boundary; repeat/shuffle remain scoped to that queue. Add or refresh another folder during playback and confirm continuity.
5. Restart. Disconnect an external music drive and refresh: its albums remain searchable but offline. Reconnect and refresh, then play again.
6. Remove one root from the library. Verify its original files are intact and overlapping tracks still belong to any remaining root. Test canceling a large import.
7. Confirm the mini-player remains compact and the expanded library stays within the display. Check audible output on representative MP3, FLAC, M4A and WAV files.
8. Collapse the library with COLLAPSE and reopen with LIBRARY. Confirm the query, album/folder selection and playback are preserved. The future vinyl deck must follow the same panel behavior and suspend rendering when collapsed.
9. Set Player size to 75% by right click or View menu. Confirm the full transport fits in 270 × 87, reopen the library, then test 125%/150% and reset with Cmd/Ctrl+0. Reopen the app and confirm the chosen size persists. Scaling must preserve the selected track, playback and filters and keep the window in the display's work area.

`npm run test:library:desktop` covers generated tagged WAV decoding, image decoding, multiple roots, accent-insensitive search, album playback boundaries, offline/reconnect and safe removal under Linux Xvfb. Unit tests cover restart, cancellation, containment, cache budgets and public catalog fields. A Mac CI check loads the real metadata worker and parser from the signed app's ASAR. These checks use generated music and temporary profiles, not the owner's collection.

Observed on the owner's Apple Silicon Mac, 11 November 2026: the 0.6.0 development preview replaced the existing app through Finder and launched from the installed Applications folder without the previous damaged-app warning. The saved external-drive folder produced 165 tracks with tags and embedded covers; search narrowed the list, playback time advanced on an actual MP3, pause worked, and volume remained 31%. Album browsing exposed seven folder/tag groups. Listening quality, a physical drive disconnect and YouTube authentication were not claimed by this UI check. The first migration selection issue found during this check has a regression test; final preview validation is linked from PR #15.

Follow-up verification, 11 November 2026: 75% (270 × 87), 100% (360 × 116), 125% (450 × 145) and 150% (540 × 174) mini-player layouts were observed on the Mac without clipped controls. The View menu's Larger action worked; automated input did not activate its increase shortcut, which is an input/shortcut observation rather than a confirmed application defect. COLLAPSE hid the library while the same local track continued from 02:30 to 02:44; Pause remained available. The owner then reported that everything appeared to work and accepted this pass. Multiple-root/restart/offline tests retain their automated status; no physical external drive was disconnected.

## 0.6.1 hide-button pass

- Click **_** during playback: the window disappears, the track keeps advancing and its identity/revision stays unchanged.
- Restore using the menu-bar/tray icon or Dock: the same track, scale, query and album/folder view return.
- **X** remains Quit and ends playback. Hiding and quitting are distinct actions with explicit tooltips.
- At 75%, both window buttons and the library controls remain visible inside the header.
- With YT selected, a new playingStarted event must not reopen a window explicitly hidden by the user. Explicit restore re-enables the normal show behavior.

The Electron library smoke exercises real audio while hidden and restored. Routing tests cover sender validation, lack of pause/reload on hide, tray restoration and suppression of YouTube auto-show. Manual Mac observation is recorded separately from automated checks.

## 0.7.0 radio and recording pass

Owner acceptance update: local playback works well. Native diagnosis of the installed 0.7.0 app reproduced the confusing RADIO entry state and a failing HLS variant of FIP. A direct AAC FIP stream then played on the owner's Mac, with Pause state and an actual oscilloscope signal observed. The earlier unsupported-HLS message remained visible over successful playback. These observations motivate 0.7.1 source onboarding/catalog fixes; recording, full local-frequency coverage and native geolocation were not validated by this diagnosis.

0.7.1 checks: selecting RADIO should automatically load supported distinct station cards and request device location independently. Denied/unavailable location must leave the online catalog usable. No city/country/region input is required. FIP duplicates should select a compatible direct stream; an unavailable address gets a bounded cooldown and another compatible cached address is tried. LIVE replaces stale error text. Prev/Next sweep toward the next/previous known local frequency; cancellation or rapid presses must not resume an old stream. YT selection opens the default browser only when disconnected, with cooldown and a retry button. A connected session is left alone; companion pairing remains required.

The Core Location helper compiles locally for Apple Silicon and its noninteractive `--check` passes. Unit tests validate coordinate bounds/rounding, permission errors, default-browser launch rules, address classification, distinct-stream choice and failed-address cooldown. All three 0.7.1 CI jobs passed. Native checks are recorded below; compilation alone does not establish the OS permission flow.

Local focused tests validate public URL restrictions, explicit frequency parsing, directory query/cache/favorites, geographical/frequency ordering, exclusion of internet-only stations from the dial, stale reports, recording pause/resume and PCM WAV headers/samples. Existing local playback/routing tests remain required.

`npm run test:radio:desktop` uses generated audio and an isolated profile. It stubs transport only within the test process; production has no private-network exception. The test checks RADIO selection, the same LIBRARY toggle, station cards, local frequency order, real decoding/analyzer data, Prev/Next, worklet capture, pause without stopping listening, WAV save, hide/collapse, compact layout at four scales and return to LOCAL. This does not establish real Radio Browser availability or native macOS permissions.

Native acceptance checklist:

1. Install the latest signed preview, retaining local folders/settings. Launch LOCAL paused, then select RADIO from the same switch.
2. LIBRARY opens radio cards. Search a real station, combine genre/language filters, sort and favorite it. Check a failed stream and retry. Test an online-only stream as well as a terrestrial station's online stream.
3. Request device location without entering a city/country/region. Inspect supplied local FM frequencies, assign a known frequency if needed, and check Prev/Next and dial use only the local list. No supplied local data must produce a clear empty state. Denied/unavailable device location must leave online stations usable and provide an actionable retry path.
4. Check waveform and volume, optional short tuning noise, 75/100/125/150% sizes, collapse/reopen, explicit hide and Dock/tray restore while audio keeps playing.
5. Record, pause only the recording, resume and STOP. Save WAV to an external drive and play it back. Cancel Save As and then save/discard from the panel. Switch away during recording and try normal quit with a pending recording.
6. Return to LOCAL and verify the collection/selected track are preserved, the stream stops, and local playback still works. Do not claim physical-drive disconnect, YouTube authentication, verified FM coverage or listening quality from an automated fixture.

Verified code checkpoint, 11 November 2026: commit `777ecbc9fdc3bb07c34deecb140bdf2e2b778a8a`, [CI run 43072684050](https://github.com/markoblogo/TONFELD/actions/runs/43072684050), passed macOS/Windows/Ubuntu clean install, lint/tests/audit and packaging. Mac archive signatures and ASAR metadata passed. Ubuntu local-player, library and radio/recording desktop smokes all passed. The 21 focused local tests also cover recovery of an interrupted recording. A preceding smoke failure read a destination WAV before its asynchronous copy completed; the test now waits for the app's saved state before checking header/sample length.

Apple Silicon preview: [YTMamp-0.7.0-macos-arm64](https://github.com/markoblogo/TONFELD/actions/runs/43072684050/artifacts/13878138151), artifact 13878138151, archive SHA-256 `13e50df9670b78d40ff3d6647748ccc5982a2cd29aceb90af9790f7fb343b7ff`. This is an ad-hoc signed preview, not a tagged/notarized public release.

Native 0.7.1 check, 11 November 2026: installed in the owner's user Applications folder after verifying artifact 13896667236, SHA-256 `38a1de7429f2d524236c423cc85ea346507c494e6df961fa03df671c4de0d479`. Installed ASAR SHA-256 `0d99b13e97147cc39fd546c984d99782aff9503827f01a0d9f596d2372025a3a` matches the strictly verified package. [CI run 43112024710](https://github.com/markoblogo/TONFELD/actions/runs/43112024710) passed macOS, Windows and Ubuntu, including the native helper --check and Electron SEEK cancellation/WAV smoke. The native UI showed automatic catalog loading, active Prev/Next controls and no manual city/country/region fields. Existing macOS permission for YTMamp was off; after enabling this requested app-specific permission, Core Location resolved Nantes successfully. The first permission dialog was not observed. Before enabling access, the helper returned a timeout, so existing denial feedback still needs refinement.

Nantes returned zero supplied local FM matches. This is a real acceptance gap: automatic SEEK passes generated-audio tests but cannot yet tune actual nearby stations using this sparse directory alone. Arcom publishes city-based FM data, for example [FIP in Nantes](https://www.arcom.fr/radio-et-audio-numerique/radio-fm-dab/radios-detail/fip--nantes-44200). A bounded provider/matching pass is needed before local FM acceptance. No 0.7.1 native recording, complete browser pairing or listening-quality acceptance is claimed. The owner's local collection was retained. The owner then confirmed several catalog streams fail, motivating the 0.7.2 pass below.

## 0.7.2 catalog availability pass

Before exposing a new card, the renderer briefly decodes a muted audio preview through the same controlled protocol and decoder as listening. Three previews run at most, each capped at 128 KiB and six seconds. Search pages contain 24 provider records and show successful cards progressively. Source changes/new searches cancel previews without marking the addresses bad. A working check is cached for 15 minutes and bound to the exact address; failed addresses are hidden for five minutes, with one compatible alternate preview attempted. Favorites are retained. The default catalog uses provider popularity to avoid starting with a long alphabetic list of promotional duplicates; other sorts remain available.

Each successful catalog check indicates that a stream decoded on the device at the time of the check; it does not establish perpetual availability or audible program quality. A subsequent playback failure removes its visible card and expires its successful check. Offline checks do not condemn stations. Code checkpoint `26d2b55bf5870437d35b8cdbf8b564c896bf8e35` passed all three jobs in [CI run 43116237066](https://github.com/markoblogo/TONFELD/actions/runs/43116237066). This includes the Electron decoder smoke with generated WAV previews and an invalid HTML stream that must be hidden, sorting after incremental checks, no main-player start during checks, SEEK cancellation and recording. These fixtures do not establish real-stream behavior on the owner's Mac. All 26 focused local tests passed.

Apple Silicon [0.7.2 preview artifact 13898966284](https://github.com/markoblogo/TONFELD/actions/runs/43116237066/artifacts/13898966284), ZIP SHA-256 `316c69510432e10bc79d35d79c72aa9b79bd92666843ecb078fa21c36ab7bb31`. Package signatures and the bundled native helper passed CI. Native 0.7.2 installation/testing remains open: two attempts to access Comet through desktop control timed out, so no install or real-station acceptance is claimed. Read-only verification confirmed the installed app is still 0.7.1 with ASAR SHA-256 `0d99b13e97147cc39fd546c984d99782aff9503827f01a0d9f596d2372025a3a`. Resume with this exact verified artifact, finish the real-station/dead-stream and recording checks, then stop for review. The next radio data pass should address city-based FM frequencies before audit/release.

## 17 November 2026 follow-up

The owner requested completion of the radio block and real-world testing. The Mac still has 0.7.1 installed; 0.7.2 has not been installed or tested interactively on that Mac. The 0.7.2 CI artifact was downloaded from GitHub, its SHA-256 matched the documented artifact digest, and its extracted app passed `codesign --verify --deep --strict`. Its packaged Core Location helper returned `YTMAMP_CORE_LOCATION_READY` with `--check`; this noninteractive check does not request or confirm location permission.

From the packaged 0.7.2 ASAR, an isolated Electron-as-Node fixture check exercised a two-station local FM queue, the Next tuning command and stale-revision rejection, WAV recording pause behavior, and good/bad catalog-preview results. The 26 focused source tests passed locally. These checks used generated inputs and do not establish actual station availability, audio output quality, native recording, or the real FM dial.

The desktop control surface needed to install the app and operate the Mac UI was unavailable in this session. The owner can obtain the [0.7.2 preview artifact](https://github.com/markoblogo/TONFELD/actions/runs/43116237066/artifacts/13898966284), extract the Mac package and install it using Finder. Before calling radio complete, test real station discovery and playback, WAV recording, location and local FM SEEK on the installed preview.

A source assessment found that the [Arcom website terms](https://www.arcom.fr/mentions-legales) state electronic reproduction of website content requires express agreement; confirm the applicable reuse conditions before integrating or redistributing its content. [ANFR's open-data portal](https://data.anfr.fr/) states that its published datasets use open licences, but matching its transmitter records to station names, frequencies and playable streams still requires evaluation. The CC0 [verified-radio-streams](https://github.com/eyalev/verified-radio-streams) catalogue reports checks from August 2026 and does not provide comprehensive local frequencies; it is a possible supplementary stream source, not evidence of current playback or a solution for local FM.

## 0.7.3 location-following FM pass

Owner testing confirms most catalog stations play in installed 0.7.2. Read-only profile diagnosis found a saved location, 95 records with frequencies and coordinates, but zero within 60 km and zero user tuning assignments. Empty frequency data explains the inactive dial/Next/Prev behavior.

The new tests resolve reviewed Nantes frequencies to compatible national streams whose directory coordinates are in Paris, exclude themed channels and similarly named/wrong-country streams, and move the location to Menton without changing the playing stream or its audio revision. RFM changes from 90.1 to 97.6 MHz through the location-based catalogue; Nantes-only channels disappear from the local queue. Internet-only city matches stay outside the local FM list. The draft now has 33 researched Nantes channels and the owner’s 19-station Menton selection; M Radio is confirmed at 104.1 MHz. Regional stream preference and July 2026 France Info/Musique assignments are tested separately. A desktop smoke also moves an isolated profile and verifies Next selects the new city's queue while recording/source-isolation checks remain intact. Native acceptance and 0.7.3 CI/build outcomes are pending until recorded explicitly.

17 November source/cache clarification: the owner requests terrestrial local FM counterparts and an on-demand visited-place directory, not arbitrary nearby web radios. The source assessment and pending cache policy are documented in `radio-frequency-sources.md`. The current draft contains 33 Nantes assignments and 19 owner Menton candidates, not an integrated automatic frequency provider. Local `npm run check` linted 61 JavaScript files and ran 83 tests: 82 passed, and the real metadata-worker test could not import the locally absent `music-metadata` dependency. This is an environment dependency failure, not a completed clean-install gate. CI must run `npm ci`, the full check, audit and packaging before any new installer is described as verified. Native Mac 0.7.3 listening remains untested.

## 0.8.0 combined directory and recording preview

The owner authorized on-demand new-place lookup, concrete Nantes playback checks and recording in every source before the next test build. Changes add French per-city frequency parsing/cache, regional stream matching, microphone capture, an explicit browser action/offscreen YT Music capture, one session-pinned bounded PCM/WAV writer, pause/STOP/save and capture cancellation on source change. New generated tests cover fresh/stale/restarted/evicted place caches, FM-only parser boundaries, capture envelope validation, session/source rejection and extension action/source guards. CI also runs generated microphone desktop recording and a separate real Nantes decoder/new-place Rennes diagnostic. Clean-install CI, resulting artifact and native acceptance outcomes will be recorded after execution; no native 0.8.0 playback or permission acceptance is claimed here.

17 November intermediate service check: run 44089720071 decoded 28 of 33 Nantes streams (three unresolved, two failed) and fetched 29 Rennes FM entries without a bundled Rennes grid, retaining them through a cache restart. Rennes is now bundled at the owner’s request. macOS and Windows clean-install/check/audit/package gates passed, including signed Mac microphone entitlement/usage description and the location-helper check. The generated microphone desktop smoke failed because its injected function assignment returned a non-cloneable JavaScript value; a shell pipeline masked that failure. Both the fixture return and pipeline error propagation are fixed for the next run. Do not treat that earlier green job as microphone acceptance. The final candidate and native interactive checks remain pending.

Run [44092901384](https://github.com/markoblogo/TONFELD/actions/runs/44092901384) passed clean-install checks/audit/packaging across macOS, Windows and Ubuntu, including generated microphone capture with nonzero PCM, pause/resume, source-change saving/released tracks and compact-scale controls. Its live Nantes check decoded 30/33 streams: Rire & Chansons and Euradio failed, RCA was unresolved. These service diagnostics remain separate from audible listening. The owner then added saved-directory switching and explicitly requested Kyiv. The next candidate therefore adds persistent manual/device selection, 35 Kyiv references and bounded unavailable-channel SEEK; the earlier artifact does not contain these additions and is not the final candidate.

## Final 0.8.0 test candidate, 17 November 2026

Code commit `7aaef79f1ab07f0e0be6e81b55d86f43cfe60826`, [CI 44095939679](https://github.com/markoblogo/TONFELD/actions/runs/44095939679), [Apple Silicon artifact 14334790172](https://github.com/markoblogo/TONFELD/actions/runs/44095939679/artifacts/14334790172). The artifact contains the Mac DMG/ZIP and matching 0.8.0 companion ZIP. GitHub artifact digest: `sha256:154364896790f0e8251c85fcfe7779a84e7b9e004fac2a76bf87c6812761b681`. The [service-check artifact](https://github.com/markoblogo/TONFELD/actions/runs/44095939679/artifacts/14334430877) digest is `sha256:5427e06b35bd71fcf45f2fe946c8b45b69f7079f8850e499e821749dbd1e7bed`; its downloaded JSON reports were hash-verified locally.

All three CI platforms passed clean install, audit, lint, 100 tests (plus the separately repeated 13 integration checks) and packaging. Ubuntu desktop checks passed local/library playback, radio cards and muted verification, saved-city selection/manual GPS override/return to device city, local-only Next/Prev, generated microphone capture, pause/resume, source-change saving, released capture tracks and compact scaling. macOS verified the final package/ZIP signatures, microphone entitlement and usage text, location helper and packaged metadata. The preview is ad-hoc signed and not Apple-notarized.

| Service diagnostic | Final observed result | Remaining gap |
| --- | --- | --- |
| Nantes | 31 of 33 frequency slots decoded | Rire & Chansons 88.4 and Euradio 101.3 failed |
| Rennes | 29 FM facts refreshed and cached across restart | No audible/complete stream acceptance |
| Kyiv | 14 of 35 referenced frequency slots decoded | 19 online counterparts unresolved; Priamyi FM 88.4 and My Ukraine 106.0 failed in this run |

The earlier Kyiv result included two addresses for Radio ROKS on 103.6; the final queue keeps one slot per frequency and prefers mapped facts over loose supplied labels. A regression test covers the observed duplicate. Service availability fluctuated between runs; successful muted decoding is not a guarantee or audible listening test. No final native Mac installation, live location permission, physical microphone recording or real browser-tab capture is claimed. Follow [the owner test pass](test-0.8.0.md), update the companion and stop for block review before audit/release or vinyl work.

17 November owner acceptance: the owner reports “everything works” in the 0.8.0 test version and moves the discussion to branding, missing-art placeholders, tuning hiss, explicit radio favorites and coverage improvements. The combined test block is accepted by the owner. No further instrumented native checks were run for this confirmation; remaining diagnostic coverage limits above are retained.

## Final TONFELD 0.9.0 candidate, 17 November 2026

Final code commit `90e2d9032c91742f446ce156b8ca66dfed15ce48`, [CI run 44110614752](https://github.com/markoblogo/TONFELD/actions/runs/44110614752). macOS, Windows and Ubuntu jobs all passed clean install, identity/version consistency, lint, 102 tests plus the repeated 13 integration checks, audit at high severity and packaging. The audit still reports six moderate build-tool-chain findings, reviewed in [audit-0.9.0.md](audit-0.9.0.md); a passing high-severity gate is not a zero-findings claim.

Ubuntu Electron checks passed local playback, library metadata/search/albums, radio/recording and generated microphone capture. Added interactions verify header/fallback SVG image decoding, Save/Saved synchronization between mini-player and cards, removing the last saved card immediately and preserving compact controls. Restart tests preserve old profile/token bytes and saved variants including codec/bitrate suffixes. The downloaded radio-library screenshot was visually inspected: typographic TONFELD header, rotated-F placeholders, saved-station filter, city control and compact transport remain legible. Generated fixtures use temporary profiles, not the owner's music.

macOS verified the app and extracted app ZIP with `codesign --verify --deep --strict`, the microphone entitlement/usage description, native location helper `--check` and ASAR metadata worker/parser/artwork. These are automated Apple Silicon package checks; this session did not install or open the final candidate on the owner's Mac.

| Artifact | GitHub artifact ZIP SHA-256 |
| --- | --- |
| [TONFELD-0.9.0-macos-arm64, 14340961777](https://github.com/markoblogo/TONFELD/actions/runs/44110614752/artifacts/14340961777) | `4f803376a89f7b48ee9eda51ea84722b8d7a063a0276e056f640d1242986161f` |
| [Ubuntu UI/service summary, 14340177488](https://github.com/markoblogo/TONFELD/actions/runs/44110614752/artifacts/14340177488) | `f802157e432c29ed40e45e33f86012a482cf05414c9c77ed8a5e6add1ff4622d` |

The Mac artifact contains the DMG/app ZIP and matching companion 0.9.0 ZIP. Its digest is GitHub-reported; Mac bundle verification ran in CI. The small Ubuntu summary was separately downloaded and hash-verified locally before inspecting its test summary and stream JSONs.

| Final service diagnostic | Observed result | Remaining gap |
| --- | --- | --- |
| Nantes | 33/33 FM online counterparts decoded | Audible listening on the owner's Mac remains part of acceptance |
| Rennes | 29 FM entries refreshed and retained across cache restart | Not a complete stream/listening test |
| Kyiv | 29/35 referenced FM counterparts decoded | Prosto Radio 102.5 unresolved; Champion 92.8, Pyatnytsya 101.1, My Ukraine 106.0, Europa Plus 107.0 and Avtoradio 107.4 failed |

The preceding 0.9.0 run 44109195022 decoded 33/33 Nantes and 30/35 Kyiv; Pyatnytsya succeeded then. Coverage improved from the accepted 0.8.0 remote check (31/33 Nantes and 14/35 Kyiv), but addresses remain time-dependent. Muted remote decoding does not establish physical RF coverage or program quality.

Follow [the 0.9.0 Mac pass](test-0.9.0.md), update the companion and stop for owner review. Native upgrade/profile reuse, microphone/location permissions, real browser-tab recording and audible hiss/listening have not been reaccepted for the renamed candidate. The previous 0.8.0 owner acceptance remains valid for that version. The new candidate is ad-hoc signed, not notarized; no public 0.9.0 tag/release has been published. GitHub About text is prepared for the owner to paste manually; Website/landing page is deferred.

17 November 0.9.0 owner acceptance: the owner reports that everything works and authorizes public release. The only reported issue is the wide missing-art placeholder: center its mark on both axes and consider a full wordmark or a larger mark aligned with normal station artwork. The owner explicitly defers this cosmetic change to later blocks. This records owner acceptance of the tested candidate; no additional instrumented native checks are claimed. Release build/download outcomes are recorded separately after publication.

17 November release completion: [v0.9.0](https://github.com/markoblogo/TONFELD/releases/tag/v0.9.0) is public, with tag commit `15a17e8479500c6fb05c1f3bdddd25e14c4875d5`. PRs #14–16 are merged. [Release workflow 44118028477](https://github.com/markoblogo/TONFELD/actions/runs/44118028477) and [main CI 44118028510](https://github.com/markoblogo/TONFELD/actions/runs/44118028510) passed. Seven distributable assets plus SHA256SUMS were uploaded; the publish job downloaded all seven and verified each checksum before making the release public. The public API confirmed a stable non-draft release, all eight assets and the expected tag commit. [Release verification](releases/v0.9.0-verification.md) records exact digests and remaining limits. This closes the authorized block without changing the accepted player's code or the deferred placeholder.

## TONFELD 0.10.0 vinyl/playlist preview, 8 December 2026

Final code `572986230e19ff9ab217c42600a2fc1b7bfb2af6`, [CI 48072241785](https://github.com/markoblogo/TONFELD/actions/runs/48072241785). All three platform jobs passed clean install, identity/version checks, audit at high severity, lint, 110 tests plus the separately repeated 13 integration checks and packaging.

New storage/routing tests cover saved ordering/labels after restart, offline references, bounded/corrupt manifests, failed atomic writes, queue revision preservation, Next/Prev after removing a current item and trusted-frame/source checks. Existing album/source/recording tests remain green. Generated Electron checks additionally exercise playlist creation/rename/reorder/play, queue edits, vinyl pause/resume/seek, shared track metadata/art, independent panel collapse, hidden-window frame suspension, four scales, offline/reconnect and saved renderer reload. Existing local/library/radio/microphone desktop checks passed. Radio fallback centering and square dimensions are measured in the desktop fixture.

The first CI audit found new high/critical dependencies. Reviewed lockfile changes update ws to 8.23.1 and cross-spawn to 7.1.2, with a tar 8.1.5 build-chain override. The resolution artifact was hash-verified before application; its temporary CI job was removed. Final audit reports 11 moderate build-chain findings, no high/critical findings. See [the bounded review](audit-0.10.0.md).

| Artifact | GitHub artifact ZIP SHA-256 |
| --- | --- |
| [TONFELD-0.10.0-macos-arm64, 16173785424](https://github.com/markoblogo/TONFELD/actions/runs/48072241785/artifacts/16173785424) | `c0473accb3572b496a8783c9fd33c67ddcf4bb6e4a27a1ec69c95b84831779d9` |
| [Ubuntu UI/test summary, 16173052966](https://github.com/markoblogo/TONFELD/actions/runs/48072241785/artifacts/16173052966) | `1775236af4ca159145999417007a7c6682944c33a3a8658c101d8938ba2ba1f4` |

Mac artifact: DMG, app ZIP and matching 0.10.0 companion. Mac app and extracted ZIP passed strict signature verification; microphone entitlement/usage description, native location helper and packaged metadata also passed. The full bundle was checked in CI; this session did not install it or exercise native permissions on the owner's Mac. It is ad-hoc signed and not Apple-notarized. The small Ubuntu artifact was downloaded/hash-verified locally; its deck-alone, deck+queue and radio-art screenshots were visually inspected.

Separate live service diagnostics: Nantes 33/33 streams decoded, Kyiv 31/35 with one unresolved counterpart; Rennes refreshed/cached 29 FM entries. These are time-dependent remote muted checks, not listening/RF coverage claims and not new radio-provider work.

Owner testing follows [test-0.10.0.md](test-0.10.0.md). The previous 0.9.0 acceptance remains historical; native 0.10.0 acceptance is pending. This branch is a draft preview, not merged or publicly tagged/released. Stop here for review before updates, internal YouTube browsing, video or other feature blocks.

8 December owner acceptance: the owner reports that the 0.10.0 preview works. No new instrumented native check was performed for this statement. The owner explicitly defers public release until several more substantial updates and prioritises internal YouTube Music ahead of the updater. The accepted 0.10.0 block remains intact; the next preview uses its development branch as a base.

## TONFELD 0.11.0 internal YouTube Music preview, 8 December 2026

Final code `1533d7168bffe97c0cd78e608b739687a0e43188`, [CI 48080077132](https://github.com/markoblogo/TONFELD/actions/runs/48080077132). All three platform jobs passed clean install, version consistency, high-severity dependency audit, lint, 118 tests plus 13 repeated integration checks and packaging. Dependencies remain unchanged from accepted 0.10.0; audit still reports 11 moderate build-tool findings, no high/critical findings.

New tests cover lazy persistent/sandboxed windows, restricted navigation, main-frame/sender checks, bounded metadata/state, source pause, session/sequence validation, renderer-crash retry, clearing stale public track/status, capture cancellation during pending audio-context resume and full-navigation capture termination. Inactive companion reports cannot overwrite the internal backend. Existing source/playlist/queue/recording checks remain green.

Ubuntu Electron checks passed local decoding, library, vinyl/playlists, radio and shared microphone recording. The new internal-engine fixture runs the real isolated preload and generated HTTP audio: it checks metadata, play/pause, hidden-window audio progression, seek, volume feedback, Next, real media-stream PCM, capture pause/resume, a nonzero 48 kHz WAV, source pause and reuse of the session window. This uses a test-process-only entry/origin policy; production accepts no alternate site URL. It does not test Google sign-in or actual YouTube streams. The first seek check failed because the generated HTTP server did not implement byte ranges; the server now implements bounded ranges. A subsequent vinyl check exposed clicking ADD before initial cache readiness; it now waits for the same ready state as the existing library check. The gates were retained, and the final full run passed.

| Artifact | GitHub artifact ZIP SHA-256 |
| --- | --- |
| [TONFELD-0.11.0-macos-arm64, 16177152301](https://github.com/markoblogo/TONFELD/actions/runs/48080077132/artifacts/16177152301) | `63a377012d253609ed8d8498063afb26e1952e6bf6da95eace0f1b5d8fbb4bd9` |
| [Ubuntu desktop/test summary, 16177470587](https://github.com/markoblogo/TONFELD/actions/runs/48080077132/artifacts/16177470587) | `c71b5254ccf0d91c2cf2fbe5c8821592b015cf087323fd54862d3988e296417e` |
| [Windows test summary, 16176781407](https://github.com/markoblogo/TONFELD/actions/runs/48080077132/artifacts/16176781407) | `6ce37c0a6cd94b9260661ebba5912f827b6bdca231f6d2366c7f4feeaf498f85` |

The Mac artifact contains the DMG, app ZIP and optional matching companion. The app and extracted ZIP passed strict signature verification; the location helper, microphone entitlement/usage description and packaged metadata passed. The full Mac bundle was verified in CI, not downloaded/installed on the owner's Mac in this pass. Its digest is GitHub-reported. The small Ubuntu and Windows summary archives were independently downloaded and hash-verified; their test outputs confirm 118 + 13 passed. Existing 0.10.0 UI layouts were retained; this pass does not claim a visual or listening test of the actual Google page.

Optional live diagnostics remained separate from feature gates: Nantes 33/33 and Kyiv 31/35 online counterparts decoded remotely; Rennes retained its directory. These timed muted checks do not establish native listening or physical RF coverage.

The internal session is isolated from Chrome and the local renderer; it is created only when requested. HTTP cache is disabled while cookies persist. Remote pages get no application API or device permissions. Close hides the service window, source changes pause it and app quit destroys it. No authentication/cookie import or service-protection bypass is included. See [bounded review](audit-0.11.0.md).

Stop for [owner Mac acceptance](test-0.11.0.md): real Google login, account/playlist playback, hidden listening, compact controls, login after restart and actual-track capture remain unverified. A service refusing embedded sign-in is a compatibility result, not a passed test. The app is ad-hoc signed, not Apple-notarized. Draft PR #22 is stacked on accepted #21; no merge/tag/public release or updater/video work is part of this pass. Public release remains 0.9.0.

8 December native login result: the owner reached password entry, then reported a stalled phone/key-access confirmation or generic error. Exact challenge type remains unconfirmed. This is a failed/incomplete login path, not acceptance of internal YouTube Music. Code review and upstream documentation identify incomplete Electron passkey/phone-hybrid support as a relevant limitation, not a confirmed account-specific root cause. The next check is Google's own Try another way with an already configured alternative factor, if offered. No permission widening, cookie import, account-security change, engine upgrade or new test build was made from this report. Actual library playback, persistent login and real-track recording remain pending.

8 December clarification: the owner's screenshot shows an ordinary Google device security-code challenge, not passkey/WebAuthn. The owner additionally reports the same failure to advance with several offered confirmation methods. An initial read-only native window inspection confirmed the normal two-step code page; no code was entered/submitted by the agent, and no account data or screenshot was copied into the repository. The previous passkey hypothesis is not a diagnosis of this screen. Inspection found `accounts.youtube.com` absent from TONFELD's navigation allowlist, causing that legitimate session-handoff destination to be cancelled silently. 0.11.1 corrects the exact host and adds bounded, in-memory, opt-in connection diagnostics for any remaining failure. Actual failure-path causality and successful native login still require verification; see [test-0.11.1.md](test-0.11.1.md).

## TONFELD 0.11.1 sign-in navigation fix preview, 8 December 2026

Final code `4cec210f9c0f98da0ba08635426a9db1594c1755`, [CI 48087588177](https://github.com/markoblogo/TONFELD/actions/runs/48087588177). All three platform jobs passed clean installation, version checks, dependency audit at high severity, lint (88 JavaScript files), 120 tests plus 13 repeated integration checks and packaging. Audit still reports 11 moderate build-tool findings, no high/critical findings. Runtime/dependency versions are unchanged; app/lockfile/companion versions are 0.11.1.

The exact HTTPS account hosts `accounts.youtube.com` and `accounts.google.fr` are now permitted alongside the existing sign-in hosts. No wildcard, arbitrary destination, Node access, device permission, external cookie import or account-warning bypass was added. Blocked main-frame navigation/popups now generate a compact-player notice. An explicit tray/menu-bar Copy connection diagnostics action copies only app/runtime/backend state and at most 20 in-memory host/event/status records; paths, queries, fragments, credentials, cookies, headers, request bodies and response bodies are not retained. Tests verify bounded records, secret omission and copied-snapshot isolation.

The new Electron regression intercepts HTTPS in a fresh test-only session and supplies generated responses: a form POST on an account fixture, 302 through the YouTube account host and French Google account host, the YouTube signin route, and return to a generated music fixture. It checks POST preservation, completed navigation, rejection of account-page music reports, a visible blocked untrusted destination and secret-free diagnostics. The production navigation policy is used unchanged; no real Google request, code or account is used. It passed together with internal playback/capture, local/library/vinyl/radio/shared recording desktop checks. This is stronger navigation coverage, not Google login acceptance.

| Artifact | GitHub artifact ZIP SHA-256 |
| --- | --- |
| [TONFELD-0.11.1-macos-arm64, 16180343230](https://github.com/markoblogo/TONFELD/actions/runs/48087588177/artifacts/16180343230) | `5d76dd95132d8084674c75176fdc4a1a333a16ebdadfcf2ca0fed6f9b6ad65e8` |
| [Ubuntu desktop/test summary, 16180785602](https://github.com/markoblogo/TONFELD/actions/runs/48087588177/artifacts/16180785602) | `7c63b1c0cc0fce70917de921faa06d9653660b13a172378f95e1fc171770c722` |
| [Windows test summary, 16177954532](https://github.com/markoblogo/TONFELD/actions/runs/48087588177/artifacts/16177954532) | `ae4b34eb58055bc437616d24b7b04f14485c2435294405ab205a8a2fabe66ddc` |

Mac app and extracted ZIP passed strict signature verification; microphone entitlement/usage description, native location helper and packaged metadata also passed. The full Mac artifact was checked in CI, not downloaded/installed on the owner's Mac in this pass; its digest is GitHub-reported. The small test summary archives were independently downloaded and hash-verified. Changed source blobs were compared with the remote source tree. No account data was collected to reproduce the synthetic test.

A read of the already installed app bundle confirmed 0.11.0 and the missing account host; the user's profile was not inspected or cleared. Native login on the installed 0.11.0 remains failed/incomplete, and neither the screenshot nor the synthetic fixture proves that the specific failed attempt reached the blocked host. Re-test [0.11.1](test-0.11.1.md) with a fresh Google confirmation. If it stalls, copy the redacted connection diagnostics. Stop for that result before declaring internal music accepted, releasing publicly or starting another feature block. The build remains ad-hoc signed, not Apple-notarized.

8 December 0.11.1 native playback checkpoint: the owner reported successful sign-in, and read-only bundle inspection confirmed the installed version is 0.11.1. Native UI showed the signed-in music home/library, then service advertising and a real track with advancing elapsed time. The owner confirmed audible playback. This confirms login and initial real-track playback inside TONFELD; it does not claim that the agent heard sound. An attempted UI click was rejected after user activity changed the window, so the agent does not claim to have initiated playback. No account identifier, track/playlist name or screenshot is stored in this record. Compact transport, hidden listening, source switching, restart persistence and real-track capture were not verified in this interaction. Stop at this checkpoint for the remaining owner tests; no new build or public release is required by this result.

## TONFELD 0.11.2 internal controls and real waveform preview, 8 December 2026

After the native playback checkpoint, the owner reported an artificial sine wave instead of real audio visualization and non-working compact Next. Native UI inspection showed a modern accessible transport group and an unavailable-control notice in compact TONFELD, plus a generic track title despite a running media timer. This is separate from the successful login fix. No account identifier, track/playlist name, credential or screenshot is retained in this record.

Final code `cd021eaee1a86da56c0cda1533e8a753b3399352`, [CI 48093779953](https://github.com/markoblogo/TONFELD/actions/runs/48093779953). All three platform jobs passed clean installation, matching 0.11.2 versions, high-severity audit gate, lint, 125 tests plus 13 repeated integration checks and packaging. Dependencies/runtime are unchanged, with the same 11 moderate build-tool findings and no high/critical findings.

The adapter now scopes modern button lookup to PLAYBACK_CONTROLS, recognizes Russian Next/Prev plus supported English/French labels, respects disabled/hidden controls and retains the legacy bar. Media Session metadata is preferred, with bounded legacy/current DOM and document-title fallbacks. The display uses actual ordinary media capture through a separate AnalyserNode with no speaker connection; it does not replace the site's audio graph. Emitted 256-byte samples run at 20 Hz; owned music-frame/source/visibility checks and bounded byte/rate validation apply before renderer forwarding. Hidden/paused/inactive analysis is torn down independently of explicit recording. Missing signal is a flat NO WAVE line; the synthetic fallback sine was removed.

The extended Electron fixture has no legacy player bar: it uses the observed accessible transport layout with Russian Next/Prev, a decoy page-carousel Next button, main-world Media Session metadata, generated tone and silence tracks. It passes actual hidden-window Next/Prev, title changes, non-flat signal, flat true silence, waveform hide/resume without pausing audio, real capture/pause/save and source pause. The first run exposed stale analysis after a track/source change: the previous graph remained attached. The fix reconnects on current source changes and emptied/loadedmetadata events, with generation guards for pending contexts. The final gate passed rather than being relaxed. Existing local/library/vinyl/radio/shared recording and synthetic authentication-handoff desktop checks also passed.

| Artifact | GitHub artifact ZIP SHA-256 |
| --- | --- |
| [TONFELD-0.11.2-macos-arm64, 16183276359](https://github.com/markoblogo/TONFELD/actions/runs/48093779953/artifacts/16183276359) | `1b7738c75147fdf4bd6777331ec67e091810945463f5a08d5d2d30aadd42439d` |
| [Ubuntu desktop/test summary, 16183626620](https://github.com/markoblogo/TONFELD/actions/runs/48093779953/artifacts/16183626620) | `a3ed0b5b1d1ea9e37ab0e0426c329890e60a82571fe2b6bf3176a0233772dc22` |
| [Windows test summary, 16183391661](https://github.com/markoblogo/TONFELD/actions/runs/48093779953/artifacts/16183391661) | `7e12ef0089b81e953e7e3f807bc31236f66d50df01daf3597664c0e41382f713` |

Mac app/extracted ZIP strict signatures, microphone entitlement/usage description, native location helper and packaged metadata passed. The full bundle was verified in CI, not downloaded/installed on the owner's Mac in this pass; its digest is GitHub-reported. The small test summary archives were independently downloaded and hash-verified; their outputs confirm 125 + 13 passed. Changed source blobs were compared with the remote source tree. There is no new real-account acceptance claim for 0.11.2 controls, metadata, visualization or recording. Stream exposure remains service/content-dependent; unavailable analysis is reported rather than fabricated. Stop for [native re-test](test-0.11.2.md), retaining the confirmed 0.11.1 login/playback checkpoint. No public release or next feature block is included.

## 8 December 2026: native 0.11.2 acceptance and updates authorisation

After the controls/waveform preview the owner reported that it works, then explicitly authorised managed updates followed by audit/optimisation, refreshed documentation and a public release. The selected update route is in-app discovery/download/verification followed by the normal macOS installer; fully automatic signed replacement is deferred. This supersedes older release-deferred/stop wording for that agreed sequence. It is not evidence that the new updater has been installed or that an older-to-newer update was tested.

## 0.11.3 managed updates and audit candidate, 8 December 2026

Final preview code `55d4707e6e7faee5f2bb618ef3ed53cc3ddc0613`. [CI 48102627376](https://github.com/markoblogo/TONFELD/actions/runs/48102627376) passed macOS, Windows and Ubuntu: 142 tests plus 13 repeated integration checks, clean install, version/identity checks, unchanged high-severity audit gate, lint and packaging. Detailed audit: 11 moderate build-tool-chain findings, no high/critical findings.

Ubuntu passed generated local/library/vinyl/playlists, internal music, synthetic sign-in navigation, update-window, radio and shared-recording checks. Local smoke additionally measured unchanged oscilloscope frame counts during pause/hide, continuing audio while hidden and resumed drawing after show. Update smoke uses inert malicious-note text, synthetic package/hash and intercepted installer execution/quit; it never installs a real package.

Mac package checks passed strict bundle/extracted-ZIP signatures, location helper, microphone entitlement and packaged metadata. The separate production updater diagnostic downloaded the actual public 0.9.0 DMG (127,238,587 bytes), verified size/SHA-256 and retained macOS quarantine, then deleted it without execution or owner-profile access. This diagnostic deliberately simulates an older version; the actual 0.11.3 preview must not offer public 0.9.0 as an update.

| Artifact | ID | GitHub SHA-256 |
| --- | --- | --- |
| Apple Silicon preview archive | 16186334984 | `afdad54106315d0bea01d66650c0b5d420e791c0cd2dd179049f0349651b96b8` |
| Ubuntu UI/test summary | 16186908481 | `10c766c2ddc5affd8d59a6be40564539bc5921a622bd81644399ff1c3795de0c` |
| Mac test/download summary | 16187182560 | `dd526c0f71fae2d435a9c6ddd550f2abe71eae5e7d9e807a7bd777a3e5870bef` |
| Windows summary | 16186981638 | `62d7a89639abf85ca18b7c35511e610668fbbf6acf12e8d322e2977f3f450518` |

The small Ubuntu/Mac evidence archives were downloaded and SHA-256 verified before extraction; the update-window screenshot was visually inspected. The full Mac bundle was verified in CI, not installed during this pass. Native 0.11.3 installation/profile retention and a real newer-version update remain separate checks in [test-0.11.3.md](test-0.11.3.md). No public 0.12.0 release is claimed here.

Fresh optional radio diagnostics decoded Nantes 33/33 and Kyiv 29/35 (one unresolved counterpart); this is remote generated decoding, not local audible acceptance or permanent availability.

Native owner checkpoint, 8 December 2026: after receiving the 0.11.3 artifact/checklist, the owner downloaded, installed and reported that everything works. This accepts the preview installation/profile/window/playback check; a real 0.11.3 → public 0.12.0 installer cycle remains a subsequent check, possible only after publication.

## Public 0.12.0 release completion

Final code a39c2f09035a6eb0e49532000f3722e3577c690f passed CI 48105378323 on macOS, Windows and Ubuntu: 143 tests plus 13 repeated integration checks, audit, packaging and generated desktop paths. The added regression starts recording during the final async hash and confirms no installer/quit. Forty changed file hashes/modes matched the remote tree.

PRs #21/#22/#23 are merged. Main merge d4f0a6da68054174bd4ccf3dad10a6de6fafb97d exactly matched the candidate tree. Release source 998ca0efe789d705e1dfac8a00d6854e5be99e76 only changes the explicit request. Main CI 48106332873 and release workflow 48106332865 passed all jobs. The public stable/latest v0.12.0 has eight assets; seven uploaded packages were re-downloaded and checksum-verified before publication. The post-publication Mac job discovered 0.12.0 from simulated 0.11.3, downloaded 127,256,973 bytes and verified hash/quarantine without execution or owner-profile access. See the [complete verification/digests](releases/v0.12.0-verification.md).

Final optional service diagnostic decoded Nantes 33/33 and Kyiv 28/35 with one unresolved counterpart. The preceding preview diagnostic was 29/35; availability varies. These are remote decoding results, not native listening guarantees. Native 0.11.3 preview was accepted by the owner; the actual 0.11.3-to-0.12.0 in-app installer cycle remains a final follow-up. No TV/transcription or further feature work is started.

Native final checkpoint, 8 December 2026: after the published 0.12.0 update instructions (Help / Check for updates, download, normal Mac replacement, reopen and retained settings/playlists/internal-account check), the owner reported that everything worked. This closes the user-driven 0.11.3-to-0.12.0 update acceptance on the owner's Mac. It does not imply interactive Windows/Linux acceptance or independent observation of every negative test. The agreed updates/audit/documentation/release block is complete.

## STUDIO technical prototype — 11 December 2026

The separately authorised prototype passed local qualification on Apple M4 / 16 GiB,
Electron 44.11.1 / Chromium 152. Five generated 1080p H.264 cases cover fractional
FPS, VFR, nonzero timeline/audio offsets, no audio, and missing color tags.
The real renderer confirmed source-frame PTS; FFmpeg PNGs matched the selected
source frame's decoded pixels. WAV duration, initial silence and later source-tone
presence were checked separately. No owner listening or model audio analysis occurred.

Native checks passed token/origin enforcement, permitted roots, stale/overlapping
commands, cancellation/partial cleanup, missing/changed sources and browser preview
followed by exact paused presentation. A 20-minute 320x180 source passed late seek
and export; long 1080p/4K performance is not qualified. The maximum sampled sum of
Electron working sets was about 507 MiB, excluding FFmpeg and not a continuous peak.

The actual ad-hoc-signed standalone .app passed startup, bundled Mediabunny decode,
seek and PNG/WAV/MP4 export, with covered source/license files present.
The ordinary PLAYER also passed its generated native local-playback smoke test.
Local checks: 147 Node tests + 13 repeated API checks; 7 separate FFmpeg tests;
high-level audit passed with the existing 11 moderate findings; both package
configurations built. No CI, public release or owner acceptance is asserted.

Untagged sources visibly warn about unqualified preview color. See
[prototype runbook and limitations](studio-prototype.md) and the
retained qualification summary (private QA).
The UI reference research is retained in
[private Lazyweb Agentic Search](https://www.lazyweb.com/agentic-search/1e9149b3-73f5-4475-9479-edd8bedd00cc).

## Integrated STUDIO reviews — 11 December 2026

The authorised session/note/Framewright block passed on the same Apple M4 / 16 GiB
Mac. In a real Electron run, PLAYER continued playing a generated local track
while STUDIO used its own persistent partition and transport. Two review sessions
kept their own positions, ranges, notes and text/status history. UI note entry,
resolve/reopen/edit and jump-to-frame passed. Closing/reopening STUDIO restored
the selected review, confirmed frame, notes, range and project binding.

The installed Framewright project library was exercised against generated private
schema-2 projects. Import grants only the selected retained source file. Exchange
registered the packet plus PNG/WAV/MP4/receipt under one project lock, with a
technical/pending observation and source dependency. Repeated exchange was
idempotent. A changed project source pin was rejected without mutating the project.
No creative/listening approval or production step completion was asserted.

The actual ad-hoc-signed TONFELD STUDIO Preview 0.13.0 .app passed decode, export,
five-artifact exchange and two hard process restarts. Completed reviews recovered;
an in-flight export recovered as interrupted, with no registered final directory.
Dead-writer lock recovery and idempotent exchange after restart passed. The Python
adapter was verified in app.asar.unpacked. The preview has its own identity/profile
and no automatic public updater; it is not notarized or publicly released.

Verification: clean npm ci; 152 Node tests + 13 repeated API checks; 7 separate
FFmpeg checks; installed Framewright qualification; native integrated workspace
and packaged process-recovery checks. npm audit --audit-level=high passed with
11 existing moderate build-dependency findings. Both normal and private preview
package builds and codesign verification passed. Generated media/projects only;
owner acceptance, audible listening and long 1080p/4K performance remain separate.

See [STUDIO runbook](studio.md) and
retained qualification evidence (private QA).

## TF-STUDIO-001 — targeted fix and retest, 11 December 2026

Independent FW acceptance of private Preview 0.13.0 found 15 passing scenarios
and a blocking ordinary-Quit error after interrupted export recovery. The earlier
packaged qualification killed its process at teardown and did not verify this
ordinary-Quit path; its prior pass does not imply this scenario passed.

The same native workspace command reproduced UNKNOWN_JOB (exit 1) before the fix
and passed (exit 0) afterward. The shared window now delegates shutdown to the
workspace that owns the live engine. Historical interrupted/unavailable jobs are
preserved, not cancelled as live jobs. Actual save errors still reject close and
allow a later successful retry, with notes and pending position preserved.

Native window-close checks passed for restored interrupted/cancelled/unavailable/
complete history, preserving notes and continued PLAYER playback. Standalone
prototype close cancelled its live export. The actual Preview 0.13.1 .app passed
real interrupted-export recovery followed by ordinary app.quit(), confirmed exit
code 0 without a signal, repeated reopening, cancelled/complete/unavailable Quit,
and a new successful export plus idempotent five-artifact FW exchange. Inspector
was an ephemeral loopback test-launch option, not an application configuration.

Verification: 153 Node tests + 13 API checks, 7 FFmpeg checks, real installed-FW
source-pin/idempotence checks, standalone native and integrated native checks,
both package builds and codesign verification. Media/projects in this fix retest
were generated/private fixtures. Independent FW acceptance of 0.13.1 on the real
material remains pending; no A/B approval, public release, commit or push asserted.

Evidence: fix qualification (private QA).

## Bounded A/B block — private Preview 0.14.0, 11 December 2026

FW's independent 0.13.1 acceptance closed TF-STUDIO-001 and authorised this
development block. New A/B acceptance and public release remain separate gates.

Local verification passed 161 Node tests + 13 API checks, both real-library FW
review/1 and review/2 checks, native integrated A/B and standalone media cases,
and the final packaged .app. The actual UI exercised explicit pins, different FPS
and offset, manual sections and unmapped gaps, an explicit operator decision,
pixel-identical PNG evidence from both sources, missing/changed B, inactive-A pin
refusal without project mutation, idempotent two-dependency exchange, restored
pair/mapping/decision and continued PLAYER playback. Restored job close cases
interrupted/cancelled/complete/unavailable are retained in the native and packaged
checks. A hidden STUDIO seek acknowledged its frame and restored the idle policy.

The actual .app additionally passed 30-to-24-fps comparison, source-specific PTS,
evidence capture, review/2 retry after restart and ordinary Quit with confirmed
code 0/signal null. Exact preview events from a hidden video element cannot reset
the confirmed canvas frame: the same targeted regression failed before that fix
and passed afterward, with broader checks captured.

A read-only copy of FW's existing 0.13.1 profile loaded with 7 sessions / 9 notes
and all history data unchanged. The original manifest bytes remained unchanged;
no owner media was opened by that structural compatibility check. Runtime tests
used generated sources and disposable projects. No owner listening, creative
acceptance, long-source performance or independent FW A/B acceptance is asserted.

Normal and preview packages built; signatures and bundled-source equality were
checked. Audit passed the high threshold with 11 existing moderate findings.
See [A/B runbook](studio-ab.md) and
qualification evidence (private QA).

## Independent FW acceptance of 0.14.0 — 11 December 2026

The canonical FW approval/report records ACCEPTED FOR RETAINED SCOPE and 15 groups
PASS for the delivered ZIP SHA-256
ae91fc724d11d1f2cde756f279a148d93386ab03ba6a1749f62ba6eda3b215c0.
FW-LOCAL-1 is closed; no confirmed application defect was found. Reported checks
cover 30/24 fps, signed offset and explicit sections/gap refusal, all eight exact
comparison PNGs, byte-identical single-export PCM, both pins, review/2 replay
before/after restart, review/1, PLAYER and lifecycle. Seven earlier sessions,
nine notes/history, the original profile/checkpoint and production masters were
preserved. TF-STUDIO-001 did not recur. Driver/setup incidents were classified
separately, without changing TONFELD code.

This entry records the independent report; it is not another execution of the
author's 161 tests/13 API checks. Evidence and full scope limitations are linked
from the acceptance record (private QA).
Keep all locally retained profile/media/evidence files. The next step is
FW-LOCAL-2 in an appropriate existing correction cycle. No further feature block,
separate film launch, public release, creative/listening acceptance, HDR/4K or
other-platform qualification follows from this approval.

The owner/FW separately reports an old affiliate-role validation problem in the
general-plan HTML summary; canonical plan status was already updated by FW.
That issue is outside this TONFELD acceptance and was not investigated here.

## FW-LOCAL-3 — private Preview 0.15.0, 11 December 2026

The owner selected bounded inspection packs after the accepted 0.14.0 baseline.
Developer qualification passed; independent FW acceptance remains pending.
See [contract and operator entry point](studio-inspection.md) and
complete evidence (private QA).

- 27 real PNGs from unchanged sample media v2/v3 and portrait sources matched separate
  FFmpeg RGB pixel hashes. V2/v3 each requested 11 frames: 13 files including sheet
  and manifest, 6,090,232 / 4,869,326 bytes, 48.274 / 23.345 seconds in the recorded run.
  Portrait requested five frames: seven files, 5,517,765 bytes, 7.456 seconds.
- 48 requests / three sheets, duplicate request correspondence, full-list validation,
  explicit numbered VFR with origin=2 seconds, final frame and excluded duration passed.
  Changed source copy, missing source immediately before promotion, changed outputs,
  traversal and symlinks refused without project mutation. Masters were rehashed unchanged.
- The actual .app in a separate external-disk checkpoint/profile passed active-B pinning,
  inspection complete/Quit/restart/reuse/exchange, cancel, hard kill/interrupted recovery,
  ordinary Quit after interruption and successful later inspection. Seven process starts
  reached ready in 5.93–11.24 seconds; startup performance is not claimed fixed.
- Native PLAYER+STUDIO passed independent playback/partitions, sessions/notes/ranges,
  A/B smoke, review/1–2, exchange deduplication and restored terminal-history close.
  An initial GUI harness click raced the renderer's API range revision and was correctly
  refused with SESSION_CONFLICT. The harness now waits for the displayed saved range;
  the final run passed. No application behavior was changed for this harness issue.
- npm ci passed using a temporary cache after the first environment failure; 163 Node
  and 13 API tests passed in the permitted loopback runtime; four focused contract
  tests and Python syntax passed. Audit: 11 existing moderate, zero high/critical.
  Normal PLAYER and private Preview builds and deep/strict signatures passed (ad-hoc).
  Eight relevant packaged runtime files matched source hashes.

The original public app/profile, retained masters and FW production checkpoint were
not modified. No creative/listening/full-film acceptance or public release is asserted.
FW must independently execute its five groups and actually open the sheets/full PNGs
before recording an observation. Developer visual layout inspection is a separate event.

## UX-1 — private Preview 0.16.0, 11 December 2026

The owner superseded the two-window presentation: normal startup is PLAYER;
LOCAL / YT MUSIC / RADIO / STUDIO are modes in one native window. STUDIO retains
its independent partition/transport and all previous agent contracts.
The owner then requested literal reuse of PLAYER components after rejecting the
first, flatter approximation. See [UX contract](studio-ux.md) and
qualification (private QA).

Native shell PASS: one actual BrowserWindow at startup and after STUDIO entry;
lazy creation; mode round trip; same session and confirmed frame; independent
PLAYER audio; distinct partitions/preloads; icon names/tooltips; computed-style
matching for shared PLAYER buttons/window controls; 800×560 without page overflow.
Visual inspection covered 1120×760 empty/video and 800×560 video states. The shared
CSS and SVG wordmark are the existing PLAYER components, not recreated assets.

The full workspace/A-B/native media/history smoke passed using the pane, including
restored interrupted/cancelled/unavailable/complete history close. Actual packaged
0.16.0 passed review/1–2 and inspection exchange, ordinary Quit/restart, cancellation,
hard-kill recovery and successful later inspection in a disposable external-disk
checkpoint/profile. Twelve packaged UX runtime files matched source hashes.

npm ci, 163 Node + 13 API tests, private/normal builds and deep/strict signatures
passed. Audit has zero high/critical and 11 existing moderate findings. One
intermediate routing test run lacked a CommonJS module object in its VM; the fixture
was corrected and the complete suite rerun successfully. Owner visual acceptance,
independent FW inspection acceptance, and public release remain separate gates.


## MEDIA-1 — private Preview 0.17.0, 11 December 2026

Qualified on this Apple Silicon Mac / macOS 27.2.1 / Electron 44.11.1. See
[local-media contract](local-media.md) and pinned donors (private QA).

- `npm ci`, `npm run check`: 167 Node tests + 13 API tests pass; high/critical npm
  audit findings: zero (11 existing moderate build-tool findings). Standard package
  build and private package build pass; final private sources compared byte-for-byte.
- Installed libmpv 0.42.0: 14/14 generated format cases pass for duration, advance,
  settled pause, seek and video pixels; H.264 replay after EOF also passes. Actual
  Chromium subset is 11/13 ordinary fixtures; AIFF and MPEG-4/AVI are rejected there.
- Actual root window passes early/warm file events, native Cmd+O picker, exact-file
  grants, no library-folder registration, GIF animation/pause/seek/loop and isolation.
- Actual packaged macOS LaunchServices: 11 checks pass, including cold Unicode path,
  one PID/window on warm opens, EOF replay, fullscreen, GIF/finite replay, AVI,
  PLAYER/STUDIO round trip, refreshed paused frame after hidden seek and ordinary Quit.
- Finder metadata-only ctime/xattr updates no longer revoke ordinary-file access;
  identity/size/mtime and canonical no-follow file handles remain checked. Exact
  evidence stays hash-bound in STUDIO. EOF replay waits for native pause + rewind.
- FFmpeg/ffprobe 9.1: workspace/A-B/export/FW pass and 7 exact-media checks pass.
  Final packaged regression passes range + review/1, ordinary Quit/restart/restore,
  A/B FPS/offset, review/2 idempotence, inspection exchange/cancel/hard-kill recovery,
  ordinary Quit after interrupted inspection and successful inspection afterwards.
- Inspection prerequisite restored to Homebrew Python 3.15.3 + Pillow 13.0.0; earlier
  Pillow 12.0.0 belonged to Python 3.14. Homebrew also upgraded its installed dependents
  img2pdf and OCRmyPDF; launcher checks pass. No owner PDFs were processed.

Finder test profiles use `/private/tmp`, outside protected Documents. A profile in
Documents blocked on reading settings before the media engine was loaded; that
harness setup is not the normal Application Support profile. All project/media
fixtures are disposable; owner profiles, notes and production masters are not used.

Private app signature validates, ad-hoc / not notarized. The native software surface
is capped at 960x540 and links to this Mac's Homebrew libmpv. Portable runtime,
GPU/4K/HDR, all codec profiles, independent owner/FW acceptance and public release
are not established by these checks. Preview output and evidence use the shared
chat outputs directory; public version fields remain 0.12.0.


## Private Preview 0.18.0 / MEDIA-2 — 11 December 2026

On this Mac arm64 / macOS 27.2.1, the signed private package carries 52 native
runtime files (42 formulae; about 64 MiB), including libmpv, FFmpeg and ffprobe.
Native AppKit/CoreGraphics contact sheets remove the Python/Pillow prerequisite.
The declared minimum is macOS 27.2, matching this libmpv binary's load commands.
The previous 0.17 software-size limit and installed-library requirement are superseded.

- `npm ci`, `npm run check`: PASS (167 Node + 13 API checks). High-level audit:
  no high/critical findings; 11 moderate findings remain in the dependency tree.
- Native generated format matrix: 14/14 PASS after synchronized callback lifetimes.
  Exact media checks: 7/7 PASS, including frame pixels and PCM comparisons.
- Full-HD + 4K native buffers, physical viewport resize and invalid-size refusal:
  PASS; actual GUI canvas 3840x2160 verified. This is not a sustained 4K/30 claim.
- Final signed package Finder regression: 11 checks PASS, including cold/warm file
  delivery, one PID/window, Unicode, EOF replay, GIF pause/seek/replay, fullscreen,
  Studio round-trip, hidden paused-frame refresh, no folder registration and Quit.
- Relocated GUI package: 6 checks PASS with empty external tool/DYLD paths and
  loaded-image audit showing no Homebrew libraries. Renderer sandbox/isolation on.
- Separate OS-denied backend proof: 5 checks PASS while Homebrew, /usr/local,
  Python and CLT paths are unreadable: libmpv 4K, exact export and native sheets.
- Full final packaged STUDIO/FW regression PASS: review/1, repeat after restart,
  interrupted/cancelled/unavailable export recovery and normal Quit, notes,
  A/B across FPS, review/2 deduplication, inspection lifecycle/cancellation/crash
  recovery and FW exchange. Only generated media, profiles and FW projects used.
- Actual package load-command closure and deep/strict ad-hoc signature: PASS.
  Public and private package builds recorded in delivery logs; no release published.

An intermediate Finder run crashed during Studio startup. The donor callback
lifetime race was corrected and the harness now awaits Studio creation before
inspecting its contents. Final signed-package Finder and relocated GUI runs PASS.
Intermediate logs are retained with the final evidence; root-cause attribution
between the two changes is not established by those final passes alone.

The companion source archive contains 51 pinned archives, exact recipes/receipts,
component licenses, N-API headers and application/build source. GPU rendering,
HDR/color accuracy, sustained high-frame-rate UHD and older-Mac/cross-platform
qualification remain outside this block. Public release and owner/FW creative
acceptance remain separate. Controlled tests used disposable profiles and generated
media/FW projects; no production masters were used. After an intermediate crash,
LaunchServices also started a process without explicit test-profile arguments; it
was stopped. Its profile access was not established by the qualification harness.


## Private Preview 0.18.1 — FW-018-001, 11 December 2026

The received independent FW decision for 0.18.0 is FIX AND RETEST:24 PASS,
9 PARTIAL,1 FAIL,1 BLOCKED,1 NOT_TESTED. The failed geometry was reproduced on
both MP4/GIF:800×566 at (620,635),245 logical points below workArea bottom956.
After the scoped fix the same command returns (620,390,800,566); audio restores
(620,635,360,116). Native matrix83 PASS (40 format/scale/corner transitions plus
fullscreen return, smaller workArea and one-window STUDIO). Display-area change
is simulated inside the test process; physical multi-monitor is not established.
Geometry unit tests cover negative origins. npm ci/check/audit/standard+Preview
pack pass;171 Node+13 API tests. Finder11 checks and packaged STUDIO narrow
regression (7 process starts, range/review/1, restore, A/B/review/2 deduplication,
inspection cancellation/crash recovery/FW) pass. Signature/closure valid.
All54 media runtime/addon/native-helper binaries match0.18.0 byte-for-byte;
85 other packaged source files unchanged. Captured local classification FIX_PROVEN
is not independent FW approval. Remaining native/auth/recording/A-B/status/soak
coverage stays as reported by FW. See testing/fw-retest-0.18.1-2026-12-11.md.

## Private Preview 0.18.2 — cumulative completion, 11 December 2026

Local cumulative matrix:35 PASS /1 PARTIAL;24 inherited independent FW passes
are explicitly distinguished from11 newly closed gaps. No FW approval/release.
Native MP3/MP4/GIF pickers/cancel, authorized YTM/radio, live/pending recording
save/discard/replay, mode/draft/range isolation, shared control states,800×560
Studio at100/125%, and real Retina UHD fullscreen were exercised. New FW-018-002:
focused Escape reached0.18.1 but did not exit fullscreen. Explicit main-window
handling in0.18.2 passes the identical captured target; FIX_PROVEN,171+13 tests.
Exact delivered0.18.1 and0.18.2 each passed13-start packaged lifecycle and120s
post-interruption autosave soak with12 mutations; ordinary Quit exits after
complete/interrupted/cancelled/unavailable. Native Studio X on0.18.2 exits0.
Six native A/B decision PNGs are pixel-exact to independent source decode.
Nonempty frozen FW plan/10steps and foreign creative/listening rows survive
review1/review2/inspection+retries.10legacy sessions/13notes and collection/queue
JSON preserve stored data in a copied profile. Signature and media package pass.

L-08 remains PARTIAL. Before final native setup21 original hashes matched;
a stale QA launcher path then caused CUA to briefly launch0.18.2 without explicit
userData. It was closed; default private settings.json changed. Final20/21 hashes
match, including masters/checkpoints/library/playlists; pre-launch setting values
were not retained, so no guessed restoration. Earlier FW historical development
profile also remains UNKNOWN. The corrected native run verified version/PID/test
profile first. Evidence and limits:testing/fw-completion-0.18.2-2026-12-11.md.


## L-08 closeout on unchanged private0.18.2, 11 December 2026

Only private windowBounds.x/y changed:555/420 to152/392. Reconstructed365-byte
settings exactly match the pre-incident SHA-256; atomically restored with a
private0600 backup while the app was closed. A new data-only-profile qualifier
requires explicit absolute app/source/baseline paths, verifies executable/version/
PID/userData, opens all10 legacy sessions/13notes, deep-compares entire stored
session records and collections/queues, then performs normal Quit/restart/Quit.
PASS: both exits0;21/21 original hashes match before/after, including settings.
The early helper identity-read setup failure is retained as INCONCLUSIVE; final
run waits for main readiness.158JS syntax checks and5 settings/session tests pass.
No delivered app code/binary changed. Current cumulative local matrix36 PASS,
not independent FW approval; historical out-of-inventory development profile
remains UNKNOWN. See testing/fw-l08-closeout-0.18.2-2026-12-11.md.


## Independent FW acceptance,12December2026

ACCEPTED FOR RETAINED SCOPE on exact private0.18.2 for cumulative0.15–0.18.
FW independently verified120delivery-manifest files, identity/signature,21originals,
10sessions/13notes/full history, idempotent review1/review2/completed-inspection,
review2 after restart, interrupted recovery, real native UHD/fullscreen/focused
Escape and X/CmdQ exit0. The supplied36PASS remains cumulative evidence, not36new
independent executions. Received17-file approval manifest and both local delivery
ZIP identities verified; raw report/decision retained unchanged.
Historical out-of-inventory development profile remains UNKNOWN. One post-crash
black PLAYER is INCONCLUSIVE/startup-loader: ordinary same-profile restart and the
native scenario passed; no cause or fix is asserted. An inspection send after job
replacement returned INSPECTION_REQUIRED and was NOT_COUNTED as fresh successful
restart coverage. No new app launch, profile write, feature or release in this
approval import. See testing/fw-approval-0.18.2-2026-12-12.md.


## Mac-only policy/build switch,12December2026

Owner selected Apple Silicon Mac only for current/future development and public
releases, with direct-file opening/playback reliability before release. Windows/
Linux/Intel targets and future ports removed from active docs/roadmap, npm/build
metadata, CI/release jobs and update asset selection. Historical evidence/assets
unchanged. Package/lock constrain darwin/arm64; release asset set is Mac DMG/ZIP,
matching media sources, companion ZIP and SHA256SUMS. Linux-generated desktop
checks are moved to Mac without Xvfb/--no-sandbox. Native SDK/source collection
is explicit in CI; this remote configuration has not been executed/pushed here.

Local clean install,171Node+13API checks,10focused updater tests, version/platform
consistency,6Mac-only YAML jobs/36bash syntax checks, Mac arm64 package and native
closure/signature verification pass. Final packaged updater matches source.
Audit:0high/critical,11moderate unchanged. Accepted private0.18.2 ZIP remains
unchanged. No release request/tag/publication, installation/default change or
new direct-file feature acceptance is claimed by this policy patch. Actual
MEDIA-3/native-update qualification remains the gate before the selected public
Mac-only release. See research/mac-only-policy-2026-12-12.json and local-media-next.md.


## MEDIA-3 candidate0.19.0 —12December2026

181 Node +13API PASS; exact public Mac ZIP/signature/source/runtime qualification, owner window/warm Dock drop, real cold/warm LaunchServices, direct-file lifecycle/APFS loss,13 Studio starts/FW idempotence,10sessions/13notes/21originals, and staged public0.12 data-only retention passed locally. Quiet foreground FHD/4K measurements and limits, exact artifact provenance and remaining independent FW/real installed update gates are recorded in the candidate report (private QA). Public release not performed; historical UNKNOWN and startup-loader INCONCLUSIVE retained.
