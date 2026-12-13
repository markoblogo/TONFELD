# PLAYER → STUDIO · MEDIA Preview 0.32.1

13 December 2026 · Mac arm64 · private, local QA. [Donor notes](../research/player-studio-0320.md).

## Try it

1. Open a local file or queue. Choose audio, subtitles and delays. Seek or play.
2. Select **Continue in STUDIO…** in LOCAL or press **⌘⌥S**. Ordinary STUDIO (⌘⇧S) still opens the last review.
3. For video, compare the confirmed source PTS with the PLAYER cursor. Play to see selected subtitles and hear the selected audio. Pause to confirm the clean frame again. For audio use Play, Pause and Go to time.
4. Choose LOCAL to return paused. With no timeline changes the original PLAYER is left at its cursor. After a seek, the same queue item receives the requested time if the original transport, selection, revision and file identity still match. mpv can round to a playable frame.

## Boundaries

- Only explicit transfer starts full hashing and indexing. One file grant, no library-folder registration. A review is reused for matching canonical path, SHA-256 and selected audio stream. Changing audio creates a separate review to avoid reusing a previous range export. Audio disabled maps to silence for video export.
- Runtime track IDs are resolved via ff-index. Subtitle text and sidecar paths are excluded from the saved handoff. Reload external subtitles in PLAYER and transfer again after restart. Preview offsets and subtitle overlays do not modify exports or evidence frames.
- Native playback in the linked review uses a bounded software surface. The original PLAYER remains loaded. Audio-only sessions provide listening and time navigation. Frame-based actions require video. The existing STUDIO video decoder, duration and HDR constraints still apply. GIF, multivideo streams, Bluetooth and real listening have no acceptance here.
- No changes to FW protocols, system defaults or installed release. No independent FW verdict.

## Verification

- 268 Node checks, 13 API reruns. FFprobe verified explicit second audio stream, disabled audio, wrong-type rejection, and a simulated library entry using a real silent WAV at 1.750 s.
- In development, the first two-step pause exposed a transient paused-preview state. The workspace now confirms the still inside the transport transaction.
- 0.32.0 packaged run showed one playing report after return from STUDIO. 0.32.1 clears stale play intent and forwards pause during GPU handover. Separate 0.32.0 SIGSEGV on the Electron main thread during an instrumented queue test, PID 92796. Cause unresolved. Repeat passed. Do not mark the crash fixed based on passing repeats.
- Packaged 0.32.1 passed six fresh-profile launches with normal exit. Three LOCAL selector runs preserved the two-item queue, source ID, revision, untouched position and disabled subtitles. Three transport runs verified MP4 → selected audio 2, subtitle 1, 100 ms audio delay in the transferred state, confirmed PTS, native frame acknowledgement, pause, return, session reuse and WAV playback. Silent synthetic fixtures. Checked ad hoc signature and compared the native payload up to LC_CODE_SIGNATURE. The earlier crash did not recur.
