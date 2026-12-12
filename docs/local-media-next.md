# MEDIA-3 — direct files and reliable playback on Apple Silicon Mac

Owner-selected12December2026, following FW acceptance of private0.18.2. Product target: personal Apple Silicon Mac, shared on GitHub. Windows/Linux/Intel are outside scope. Current native minimum remains macOS27.2+.

Implementation: candidate0.19.0, locally tested. See qualification and remaining release gates (private QA). The accepted0.18.2 archive remains unchanged.

## User result

Open/drop a supported file or several files into TONFELD or its Dock icon; playback uses one existing window without adding a library folder. The material and time are retained predictably through file switching, failures and sleep/resume. Ordinary playback starts before full hashing/frame indexing.

## Bounded work

1. Route window/Dock drops through the existing Finder/Cmd+O/direct-open path: cold/warm launch, one/multiple/repeated files, Unicode/spaces, deterministic temporary queue; preserve live/pending recording safeguards.
2. Define compatible shared identity/time/capability references for the opened material, so accepted review tools can be connected incrementally without rewriting their pins/PTS/session APIs. Keep ordinary playback independent of evidence preparation.
3. Handle external-disk disappearance, denied/missing/changed files, rapid replacements/seeks, sleep/resume and normal Quit/restart. Preserve user data and source-switch isolation. Retain the single startup-loader observation as INCONCLUSIVE until a valid reproducer establishes its cause.
4. Measure actual Full HD/4K playback/seek/A-V sync, CPU/memory and startup on a fixed real-file matrix. The existing4K raster/8fps SDR proof is not smooth4K30–60 proof. Choose GPU/render-path changes only if measurements establish a need.

## Acceptance

- Exact candidate identity/ZIP/source provenance, explicit isolated test userData, supported-format outcomes and real native actions recorded separately from generated tests.
- Finder/Open File/window/Dock all use the same flow, no duplicate product window or silent folder import; no double foreground playback or lost recording.
- Valid media keeps expected position/state through supported lifecycle operations; errors remain visible/actionable. No arbitrary codec/OS promise from one passing file.
- Existing PLAYER/radio/YTM, saved sessions/notes/A-B, review1/2/inspection/FW idempotence and original-file/settings inventory remain intact.
- Record startup/seek/resource/sync results and any UNKNOWN/INCONCLUSIVE. Repeat touched FW contracts; do not claim the old exact0.18.2 approval covers new bytes.

## Public release follows this block

Preserve the accepted0.18.2 artifacts and commit-ready source baseline. Assign the next candidate/release version to concrete reviewed bytes, align app/lock/companion metadata, then qualify the public Mac identity and installed update from0.12.0, session retention/import, external integration prerequisites, runtime minimum and signing/install flow. No silent cookie copying or default-app reassignment. Compare the CI SDK/source provenance with the reviewed candidate; different SDK inputs create a new candidate requiring qualification before publication.

Release only Mac arm64 DMG/ZIP plus matching media sources, optional companion and SHA256SUMS. Existing release automation must verify that exact asset set. Ordinary playback requires no separate runtime install. Publish after the Mac candidate passes its gate, then continue the unified roadmap. A preliminary beta release and Windows/Linux work are not part of this sequence.

This scope document records the selected work; changing policy/build targets does not itself implement drag/drop, fix startup-loader or qualify a new playback scenario. No release trigger/tag is changed while this work is incomplete.
