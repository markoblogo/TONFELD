# TONFELD 0.12 preparation: project review

8 December 2026. Scope: cumulative accepted local/vinyl/playlist and internal-music blocks, the new managed updater, existing radio/recording/integration boundaries, packaging, dependencies, storage and documentation. This is a bounded source review plus automated evidence, not a penetration test or a certification of every service/platform. The tested updater implementation is 0.11.3; 0.12.0 is the combined release candidate; publication and native installer acceptance are separate checkpoints.

## Review and fixes

| Area | Reviewed behavior / result |
| --- | --- |
| Updates | Fixed official stable feed, numeric upgrade comparison, exact repo/tag/platform package binding, bounded HTTPS redirects and payloads, size/SHA-256 verification, disk reserve, cancellation cleanup and rehash before installer handoff. Notes remain inert text. |
| OS trust | Node-created installers explicitly receive macOS quarantine or Windows Internet-zone metadata before becoming ready. A marking failure discards the partial file. No Gatekeeper, certificate, account or signature protection is disabled. |
| Installer and recording | Owned update-window main frame only; duplicate handoffs/check/download are blocked during confirmation. Recording is checked before/after the dialog and again after the last asynchronous hash. Only successful system opening causes quit. Linux portable files are revealed, not run. |
| Profile persistence | Settings previously overwrote their final file directly. They now write an exclusive private sibling and atomically replace the final file; simulated partial-write/rename failure retains the previous data and removes the temporary file. No schema/path/account migration. |
| Player IPC | The compact player now requires both its own webContents and exact main-frame identity/file URL. Quit gained the same guard as playback/folder/recording commands; a same-URL foreign frame is rejected. |
| Idle resources | The oscilloscope previously kept drawing continuously while paused. Continuous drawing now stops on pause/hide and resumes on playback/show. Native minimize/restore also gates visualization without pausing audio. Reopening Updates no longer accumulates session download listeners. |
| Internal music | Lazy isolated persistent partition, no page API/Node privileges, exact HTTPS music/account navigation, bounded main-frame metadata/wave/capture reports, source-switch pause and explicit capture. Actual account login/playback/Next/waveform were accepted by the owner on 0.11.1/0.11.2. |
| Local collection and lists | Original selected files only; realpath/inode/no-follow checks, ID-only media requests, scan/cache/list bounds, unavailable-drive retention and paused restore. Queue changes retain the current audio revision. |
| Radio and recording | Public-address validation/pinned DNS on each redirect, bounded artwork/decoder previews/city cache, source-pinned session/PCM validation, real-time writer limit, recording recovery and native Save As destination. No expansion of travel providers. |
| Integration | Loopback defaults, required token for non-loopback HTTP, explicit origin allowlists, authenticated production bridge, v1 envelope and source routing preserved. Updater/filesystem/recording installation commands are not exposed over HTTP or bridge. |
| Packaging | Legacy bundle/package/profile identity stays fixed. All app/lock/companion versions must agree. Release publication remains gated by native platform builds and uploaded-asset checksum verification. |

Generated Electron checks measure stable canvas frame counts on pause/hide and advancing audio while hidden; these are operation-count checks, not a claim of a measured whole-app CPU/battery improvement. Other accepted source/audio paths remain unchanged.

## Dependencies and remaining limits

The detailed npm audit report is retained in CI artifacts. The baseline has 11 moderate build-tool-chain findings, no high/critical findings. Root advisories:

- [glob absolute ignore with braces in cwd/root](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), fixed in 14.0.6.
- [minimatch globparts amplification](https://github.com/advisories/GHSA-g3hv-75wg-m249), fixed in 11.0.1.
- [minimatch.escape literal matching](https://github.com/advisories/GHSA-c859-jr93-m5j4), fixed in 11.0.8.

These are transitive packaging dependencies, not runtime music/catalog pattern inputs. Current npm's proposed forced fix downgrades electron-builder across a major version; globally forcing modern glob would break older callback APIs. Keep reproducible fixed builder/Electron versions and the unchanged high-severity gate. Current CI uses a controlled checkout path and checked-in packaging patterns. Compatibility-tested build-tool replacement/backports remain maintenance debt; this narrows exposure rather than proving the findings unreachable.

Mac builds are ad-hoc signed and not notarized. SHA-256 checks rely on the same official GitHub repository over HTTPS; they are not an independent publisher signature or malware certification. Fully automatic installation needs a separate signing/notarization setup.

Google/YT selectors and ordinary media capture remain service compatibility dependencies. Explicit capture still uses Chromium's supported but deprecated ScriptProcessor API; migrating that capture path to AudioWorklet remains maintenance work. Protected/unsupported media may not be recordable. No Netflix/TV support is claimed.

Live radio availability changes, HLS-only streams are unsupported, and historical decoder counts are not current listening guarantees. Windows/Linux interactive clean installs, media keys/tray behavior and native account/installer retention are not implied by packaging tests.

## Evidence

The 0.11.3 runtime candidate passed [CI 48102627376](https://github.com/markoblogo/TONFELD/actions/runs/48102627376) on all three platforms, 142 tests plus 13 repeated integration checks and all generated desktop checks. Real public DMG download/hash/quarantine verification also passed without installer execution. The small test artifacts were downloaded/hash-verified and the Updates screenshot was visually inspected. Exact immutable source commits, CI IDs, artifacts, tests and native outcomes are recorded in [smoke-test.md](smoke-test.md). Earlier reviews remain historical at [0.10](audit-0.10.0.md) and [0.11](audit-0.11.0.md). The final updater candidate and public release must each pass their own gates; earlier green runs are not evidence for later code. See [native update checklist](test-0.11.3.md) and [work plan](workplan-0.12.md).

Platform references: [Apple quarantine](https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/LaunchServicesKeys.html), [Windows Internet-zone stream](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-fscc/6e3f7352-d11c-4d76-8c39-2516a9df36e8), [Electron update signing](https://www.electronjs.org/docs/latest/api/auto-updater).

Native preview checkpoint: the owner installed the exact 0.11.3 artifact and reported that everything works. The real 0.11.3-to-0.12 installer cycle and public asset verification remain subsequent checkpoints. The release workflow includes a post-publication Mac check through the production downloader, including the expected latest version, bytes/hash and quarantine, without executing the downloaded installer.

Final release checkpoint: code a39c2f09035a6eb0e49532000f3722e3577c690f passed CI 48105378323 with 143 tests plus 13 repeated integration checks on all three platforms. Main CI 48106332873 and release workflow 48106332865 passed. All seven public packages and the production Mac updater download from simulated 0.11.3 to 0.12.0 were verified. See [release verification](releases/v0.12.0-verification.md).

Native final checkpoint, 8 December 2026: after the published 0.12.0 update instructions (Help / Check for updates, download, normal Mac replacement, reopen and retained settings/playlists/internal-account check), the owner reported that everything worked. This closes the user-driven 0.11.3-to-0.12.0 update acceptance on the owner's Mac. It does not imply interactive Windows/Linux acceptance or independent observation of every negative test. The agreed updates/audit/documentation/release block is complete.
