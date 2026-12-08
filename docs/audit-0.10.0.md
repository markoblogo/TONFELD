# TONFELD 0.10.0 bounded review

8 December 2026. Scope: the owner-authorized vinyl/playlist/artwork preview and the dependency fixes needed for the existing audit gate. This is a bounded implementation review and automated validation record, not a penetration test or a new native listening certification.

## Implementation

- Lists use stable track IDs and short labels, not audio copies or renderer-visible absolute paths. Storage is bounded to 100 playlists, 10,000 entries per list/queue, 20,000 total playlist references and a 4 MiB manifest. Atomic replacement leaves committed state intact if a write fails. A malformed/over-limit file is not installed as partial state and is retained until an explicit list change.
- Playlist and queue mutation accepts only the trusted main renderer while LOCAL is active. Unknown actions/invalid IDs, oversized lists and external frames are rejected. No integration/bridge command or arbitrary filesystem access was added.
- Current audio/revision remains unchanged while editing a queue. Missing/offline references remain saved, while traversal skips unavailable files. Startup restores paused. Album playback and source isolation retain existing tests.
- The deck is original Canvas code over existing local audio. No new audio graph, preprocessing, collection copies, upstream records/assets or runtime dependency was added. Transport and seek route through the existing validated command path. Animation is canceled when collapsed, hidden, paused, reduced-motion is requested or another source is active.
- The approved full wordmark now sits in a square station-art frame. Desktop assertions measure centering in both axes; generated screenshots were visually inspected.

## Dependency maintenance

The first clean CI stopped at newly reported dependency findings: cross-spawn critical, tar high and ws high. The gate was not relaxed. A temporary runner resolved lockfile-only changes with install scripts disabled, and the downloaded lockfile artifact was SHA-256 verified before review/application.

Reviewed changes: ws 8.21.3 → 8.23.1; cross-spawn 7.0.6 → 7.1.2; packaging tar 7.5.22 → 8.1.5 through an explicit override. The builder and Electron versions remain unchanged. The tar major-version override is a compatibility consideration; final packaging passed on all platforms, including Mac archive/helper/metadata checks. The temporary resolution job was removed from the final workflow.

Final audit: **11 moderate findings**, in the glob/minimatch build-tool chain, and no high/critical findings. These remaining findings are recorded rather than hidden by a forced builder downgrade. Follow-up dependency maintenance remains separate from the product feature queue.

## Evidence and stop point

Final code `572986230e19ff9ab217c42600a2fc1b7bfb2af6`, [CI 48072241785](https://github.com/markoblogo/TONFELD/actions/runs/48072241785): macOS/Windows/Ubuntu clean install, version consistency, audit, lint, 110 tests plus 13 repeated integration checks and packaging passed. Ubuntu generated desktop checks passed local/library/radio/shared recording plus vinyl/playlists, including actual WAV decoding, pause/seek, queue revision preservation, offline/reconnect, frame suspension, scale and reload. Mac signatures, extracted app ZIP, microphone entitlement, location helper and packaged metadata passed.

Exact archive IDs/digests and service diagnostics are in [smoke-test.md](smoke-test.md). The small UI/test artifact was downloaded, checksum-verified and visually inspected. The full Mac bundle was verified in CI, not installed on the owner's Mac in this pass. It remains ad-hoc signed, not notarized. [Native acceptance](test-0.10.0.md) is pending; stop at preview delivery. Do not merge, tag or publicly release 0.10.0 yet.
