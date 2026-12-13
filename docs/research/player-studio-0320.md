# PLAYER → STUDIO · 0.32 Preview
13 December 2026

- [mpv track properties](https://mpv.io/manual/stable/#command-interface-track-list) distinguish the runtime track ID from ff-index. Match embedded streams by type and ff-index. Keep disabled tracks explicit.
- [FFmpeg stream selection](https://ffmpeg.org/ffmpeg.html#Stream-selection) supports explicit stream maps. Bind the audio selected at handoff to the STUDIO source before export.
- [LosslessCut](https://github.com/mifi/lossless-cut/blob/master/docs/features.md) treats stream choice and timeline selection separately. Do not turn a playback cursor into an export range.
- Descript and Edits workflow references (Lazyweb) informed a distinct edit action adjacent to playback. Keep ordinary STUDIO navigation independent.

Keep the PLAYER queue loaded and paused. Revalidate file identity across asynchronous inspection. Preserve both the original cursor and the confirmed frame. No full indexing on ordinary playback.
