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
