# PLAYER Quick Tools · Preview 0.32.2

Mac arm64 · 13 December 2026 · [donor notes](../research/player-tools-0322.md)

## Local workflow

1. Open a file in LOCAL. Use Quick Tools in the mode selector, local context menu, or Workspace (⌘⌥T). Pause or frame-step for precise placement.
2. Save Frame as PNG captures the clean source frame at the action time. Add Note at Cursor pins time before typing. Save with Return, dismiss with Escape.
3. Set In, move forward, Set Out. The range is [In, Out). Video starts at the frame containing In and ends before the first frame at or after Out. Audio-only notes and boundaries use seconds. In alone is a draft. Completing the pair saves it in STUDIO.
4. Choose WAV (48 kHz PCM), MP4 (H.264, selected AAC audio if enabled) or looping GIF (12 fps, up to 720 px wide). Choose a new name. Reopen Quick Tools for cancellation. Restore Saved Range loads the selection for the matching file, SHA-256 and audio stream. Clear Selection removes the current selection. Continue in STUDIO opens the linked review.
5. The original, queue and active manual review are preserved. No automatic FW send. Source audio bypasses playback EQ, volume and preview delay. No burned-in subtitles.

## Limits

Local files only. Existing STUDIO source limits apply including finite duration up to two hours, supported timestamps and SDR video up to 4096 × 2160. MP4 up to 120 seconds, GIF up to 15 seconds. GIF timing is quantized. Frame indexing and hashing run on explicit operations, potentially slow on long files. One task at a time. Changed files and existing destinations are rejected. Saving requires a destination supporting hard links. A cancelled operation can be requested again. No persistent export queue.

## Local verification

- 272 automated checks and 13 API reruns. Ad hoc signature verified. The native payload matched before the signature region.
- Packaged app, temporary profile, silent two-track MP4. Exercised selector, menu handlers and inline note form. The harness intercepted native menu presentation and supplied save paths. Verified no STUDIO renderer until explicit handoff. Then checked one note, range [1,3) and audio stream 2 in STUDIO. PNG at 3 s matched decoded RGB byte for byte. MP4 50 video frames, GIF 24 frames, WAV and both video files 2.000 s.
- Component checks on real media included a WAV note at 1.750 s, session reopen and note jump, refusal to overwrite, cancellation and source replacement without partial files. Variable frame rate with origin 2 s gave 36 frames over [0.400,2.120), MP4 1.720 s and GIF 1.750 s.
- Manual macOS save panel, keyboard shortcut, physical listening, independent FW approval and public release are outside this verification. Earlier 0.32.0 crash remains inconclusive.
- Second packaged profile with silence on stream 1 and synthetic noise on stream 2. WAV and MP4 both contained stream 2 signal (mean levels −46.3 and −46.4 dB across the pair). Switched files, restored the saved range, cleared it and verified the note remained.
