# STUDIO Audio 0.43-A · isolated experiment

[Audacity clips](https://manual.audacityteam.org/man/audacity_tracks_and_clips.html) inform independent source trims and placement. [WaveSurfer](https://wavesurfer.xyz/docs/) is a candidate for regions and zoom with precomputed peaks. [BBC audiowaveform](https://github.com/bbc/audiowaveform) informs min/max envelopes. The current SVG monitor and Rust code are original. No donor code or new frontend dependency is bundled. [FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html) render the edit.

From rust/ with agent npm dependencies installed, run cargo test -p tonfeld-audio and cargo build -p tonfeld-audio. Then run:

    node audio/check.cjs "$(mktemp -d)" "$PWD/target/debug/tonfeld-audio" "$(command -v ffmpeg)"

Use the actual Cargo target path if overridden. This starts an isolated MCP over stdio. Never point it at a personal profile. Numbered fixtures are canonical PCM16 stereo WAVs at 48 kHz, loaded once per session. Restart after changing input. The test generates review.html next to the sources, a mix and edit.json. The monitor seeks in the rendered mix. Its peaks are source envelopes, approximate at trim boundaries.

Clip start is inclusive, end exclusive, at is placement. Markers are absolute stereo frame indices. Up to 16 clips and 60 seconds per source in this harness. Gain is linear. Sums above full scale can clip. The blocking renderer, process-local cache and private output directories are for short tests only. Before integration use existing STUDIO jobs, source version checks, cancellation, disk peak cache, overload detection, undo and editable regions. Keep production MCP unchanged.
