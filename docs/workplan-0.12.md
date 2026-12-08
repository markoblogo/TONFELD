# Updates, audit and public release: 8 December 2026

## Current status

The requested block is released as [v0.12.0](releases/v0.12.0-verification.md). Candidate/main/release checks, all uploaded packages and the production Mac update download passed. The owner accepted the exact 0.11.3 preview. The owner subsequently confirmed that the real 0.11.3-to-0.12.0 update/installer/reopen and retained-data check worked; no further features are started. Earlier paragraphs below retain the implementation checkpoints.

The owner accepted 0.11.2 native internal music controls/waveform, then authorised the next sequence: convenient updates, followed by a comprehensive bounded project audit/optimisation, refreshed documentation and a public release. This supersedes older release-deferred/stop wording for those agreed tasks. It does not authorise TV/video services or the future transcription/calls workspace.

The owner explicitly selected managed installer updates for now: discovery, release notes, download and integrity verification inside TONFELD, followed by the normal macOS installer step. Current ad-hoc builds do not qualify for standard Squirrel.Mac automatic replacement. Apple Developer signing/notarisation and fully automatic installation remain a separate future setup; no protection or account-warning bypass is part of this block.

## Work sequence

1. Implement a lazy isolated update window, manual discovery and optional once-daily startup checks, stable exact-repository/platform package selection, bounded streaming SHA-256 verification, progress/cancellation, disk reserve and guarded system installer handoff. Preserve legacy app identity/profile paths and never mutate collections or cookies. First updater preview is 0.11.3; its first installation is manual. Planned combined public release is 0.12.0, enabling a real newer-version update from that preview.
2. Verify negative/security cases and generated desktop UI; separately inspect the actual public stable feed/download without installing/downgrading it. Obtain native preview checks for window behavior, retained collections/settings/account session and normal playback. Prepare audit work independently while owner checks run.
3. Audit cumulative local/vinyl/playlist/internal-music/updater code, IPC/origin/path/network boundaries, installer trust and cancellation, recording coexistence, resource/storage limits, dependency findings and release workflow. Fix demonstrated issues and measure/verify optimisations; avoid speculative feature additions. Record remaining limits and exact tests. Detailed dependency reports belong in CI artifacts; current baseline has 11 moderate build-tool findings.
4. Consolidate current README/install/update/browser/recording/privacy instructions and roadmap; retain historical results in test logs. Record 0.11.2 owner acceptance. Prepare release notes, upgrade/recovery instructions and owner-applied GitHub About text. Do not invent a landing URL or change Website/About against the owner's manual preference.
5. Reconcile accepted stacked PRs/trees into main, keep app/lockfile/companion versions consistent at 0.12.0, publish through the existing explicit release workflow only after required checks and native issues are resolved. Verify all distributable assets and hashes, then check the production updater against the newly public release. Report automated checks, actual native observations and any remaining limits separately.

## Acceptance boundaries

Generated package/UI tests never execute an installer. A public-release download check verifies transport, package selection and integrity, not installation. Normal macOS replacement keeps the existing app profile because the bundle/app ID/storage identity stay stable; the updater does not erase it. Actual owner replacement/account retention is recorded separately. No background download, forced installation, arbitrary feed, updater HTTP/bridge endpoint, new microphone/system-capture permission or automatic application replacement is included.

## Implementation checkpoint

The 0.11.3 updater/audit runtime candidate passed CI 48102627376 on three platforms, 142 tests plus 13 repeated integration checks and generated desktop checks. Production public-package download/hash/quarantine checks passed without installation. The owner was given the immutable 0.11.3 Mac artifact for native profile/window/playback checks. Documentation is consolidated and 0.12.0 release notes are prepared; accepted local and internal-music PRs #21/#22 are merged into main. The 0.12.0 versioned candidate still needs its own CI result. Native update acceptance/publication are not claimed by this checkpoint.

The owner has now installed 0.11.3 and reports that everything works. Native preview acceptance is complete. Continue final 0.12.0 candidate/release gates and publication within the existing authorisation; the release workflow will separately download/verify the published Mac update from a simulated 0.11.3 client without executing it.
