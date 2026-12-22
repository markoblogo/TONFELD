# STUDIO Audio 0.43-A · isolated experiment

[Audacity clips](https://manual.audacityteam.org/man/audacity_tracks_and_clips.html) inform independent source trims and placement. [WaveSurfer](https://wavesurfer.xyz/docs/) is a candidate for regions and zoom with precomputed peaks. [BBC audiowaveform](https://github.com/bbc/audiowaveform) informs min/max envelopes. The current SVG monitor and Rust code are original. No donor code or new frontend dependency is bundled. [FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html) render the edit.

From rust/ with agent npm dependencies installed, run cargo test -p tonfeld-audio and cargo build -p tonfeld-audio. Then run:

    node audio/check.cjs "$(mktemp -d)" "$PWD/target/debug/tonfeld-audio" "$(command -v ffmpeg)"

Use the actual Cargo target path if overridden. This starts an isolated MCP over stdio. Never point it at a personal profile. Numbered fixtures are canonical PCM16 stereo WAVs at 48 kHz, loaded once per session. Restart after changing input. The test generates review.html next to the sources, a mix and edit.json. The monitor seeks in the rendered mix. Its peaks are source envelopes, approximate at trim boundaries.

Clip start is inclusive, end exclusive, at is placement. Markers are absolute stereo frame indices. Up to 16 clips and 60 seconds per source in this harness. Gain is linear. Sums above full scale can clip. The blocking renderer, process-local cache and private output directories are for short tests only. Before integration use existing STUDIO jobs, source version checks, cancellation, disk peak cache, overload detection, undo and editable regions. Keep production MCP unchanged.

## 0.43-B · STUDIO Audio editor

Choose Audio beside the STUDIO session selector. Add 48 kHz mono or stereo PCM16 RIFF WAV files, up to 16 clips. Drag the colored title horizontally to reposition, drag the waveform to select, or click to seek. S splits at the playhead. Keep range trims the selected clip. L toggles looping of the range or entire timeline. Space plays or pauses. Use Cmd-Z and Shift-Cmd-Z for 80 levels of edit history. Changes are shared across the current STUDIO window only. Back to review stops sound and keeps the edit in memory. Closing STUDIO discards it.

The isolated renderer reads user-selected File slices with a maximum 1 MiB per scan read and builds a min/max pyramid in memory. Preview schedules one-second Web Audio buffers or a single repeating buffer for short selections. No new IPC or filesystem privileges. The UI does not yet invoke the 0.43-A test MCP. Saved projects, disk cache, additional decoders, render/export and equivalent agent edits are pending.

[Audacity](https://manual.audacityteam.org/man/audacity_tracks_and_clips.html) informed clip movement and splitting. [WaveSurfer](https://wavesurfer.xyz/docs/) informed the separation of waveform data from playback. No third-party editor code was imported.

Run node --test rust/audio/editor.test.mjs for the generated two-hour sparse input and short mix checks. For an isolated 1040×690 active STUDIO pane with a muted temporary profile, call check-editor.cjs with its webContents from the test host after startup. It expects no prior audio edit and writes desk.png in the test working directory. Use node rust/audio/demo.cjs /tmp/tonfeld-audio.html with a new filename to generate an offline audition using two synthesized tracks.

## 0.43-C · Saved versions, fades and export

The packaged STUDIO preview supersedes the B-only file picker. In Audio, use Add audio for WAV, FLAC, MP3, M4A, AAC, OGG, Opus or AIFF. The bundled FFmpeg decodes the first audio stream to 48 kHz stereo PCM16. Set each clip's gain and linear fades in milliseconds. Use Save version to keep the current edit, then select a timestamp and Open to restore. This is manual save. Undo history is in memory. Export renders the current full mix to a new WAV, FLAC, MP3 or M4A in a chosen folder. The range is for monitoring. When clipping is reported, lower gain and render again.

Project metadata and SHA-256-addressed decoded audio live in AudioProjects within the STUDIO profile. The original source can move after saving. PCM uses about 691 MB per hour before deduplication. Keep the whole directory together. There is no automatic project deletion. Normal shutdown removes temporary import files. Forced shutdown may leave staging files. The preview limits a mix to six hours and sixteen clips. Peak levels are rebuilt on open. The standalone B demo only exercises in-memory editing.

[Audacity's linear fades](https://manual.audacityteam.org/man/fades.html) informed the gain envelope. Playback and export use the same JS mixer. The A Rust planning experiment remains independent. The preview has no automatic loudness matching or limiter.

### Studio MCP

The candidate adds studio_audio behind the existing studio_diagnostics negotiation. The working installation stays separate. The agent uses its own Input and Output/Audio store. No access to personal sessions is needed.

1. Call with action import and file set to an Input basename. Keep the returned source object. Import and save on the same connection.
2. Use action save with project containing schema tonfeld-audio/1, name, sources and clips. Each clip has a zero-based source id and lane, start inclusive and end exclusive within that source, timeline offset at, linear gain 0–2 and optional fadeIn and fadeOut. Times are integer stereo frames at 48000 Hz. Optional left/right preserve the number of frames trimmed from the original envelope on each side. Optional range is a pair of timeline frame indices.
3. Use list, then open with version. To edit, submit the changed project with save to get a new version. To export, send action export, version and format wav, flac, mp3 or m4a. The response includes output path, frame count and number of clipped channel samples. Operations await completion. Long jobs and recovery after disconnect still need qualification.

Run node rust/audio/check-project.cjs KIT EMPTY_TEST_ROOT using a freshly bundled development kit with separate empty Input and Output folders. This writes synthetic tones, checks negative paths, reconnects and compares a split inside a fade. Never run this test against personal files. In the short Mac test standalone AAC decoded to 50156 frames at 48 kHz including encoded padding. The M4A fixture decoded to 48000. No arbitrary silence trimming is applied.
