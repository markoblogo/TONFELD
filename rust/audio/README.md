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

## 0.43-D · Mix FX

Open Mix FX in STUDIO Audio. Voice · narration, Podcast and Music are starting points. Adjust the controls and use FX on/off to compare against the original mix. Settings belong to the entire mix, survive Save version and participate in undo/redo. Existing C projects open dry. The display shows the source waveforms with gain and fades. The output meter reports pre-normalization loudness, applied gain and processed sample peak.

The chain uses [FFmpeg audio filters](https://ffmpeg.org/ffmpeg-filters.html) from the packaged runtime. [Audacity noise reduction](https://manual.audacityteam.org/man/noise_reduction.html) informed the noise controls. This preview uses a manually set noise floor without capturing a noise profile.

1. High-pass, FFT noise reduction, five peaking EQ filters and de-essing. At 48 kHz, flush and trim 1200 frames for the tested afftdn build.
2. Stereo compressor with 10 ms attack and 150 ms release.
3. Optional integrated LUFS measurement followed by fixed gain, capped at +24 dB. Unmeasurable input is left at its prior gain. Limiting can change final loudness.
4. Optional lookahead sample limiter with latency compensation. The ceiling applies to PCM samples. Encoded true peaks may exceed it.

The processed stereo mix is cached on disk at 48 kHz PCM16 until replaced or closed. The first play processes the whole mix, including when a region is selected. Stop cancels preparation. Preview and export share the same samples. Allow about 691 MB of scratch space per hour plus source storage. The existing studio_audio tool accepts an optional project.fx. Example for narration:

```json
{"enabled":true,"cut":80,"noise":8,"floor":-50,"deEss":0.25,"eq":[0,-2,0,2,1],"threshold":-18,"ratio":3,"target":-16,"ceiling":-1}
```

EQ gains in dB run from 100 Hz through 300 Hz, 1 kHz, 3 kHz and 10 kHz. Omit target or ceiling to bypass that stage. Run node rust/audio/check-fx.cjs PATH_TO_FFMPEG. The check-project.cjs integration test accepts an optional third argument pointing to the matching GUI narration WAV from a one-second 440 Hz tone with 100/200 ms fades.

## 0.43-E · Tracks, capture and spectrum

Choose Master or Track N to target FX and Spectrum. A track processor runs across the lane, including gaps between cuts. Stereo float stems preserve headroom until the master is rendered. Temporary stem space is 8 bytes per active stereo frame at 48 kHz, in addition to the cached mix. Project tracks are optional for older versions. The existing studio_audio save command accepts tracks such as [{"lane":0,"fx":{"enabled":true,"eq":[0,0,6,0,0]}}]. Lanes are zero-based. MCP does not expose a recorder.

Press Record in the STUDIO window to request the default microphone. Stop places the take on a new lane at the initial playhead. The worklet captures mono at 48 kHz, writes dual mono in bounded blocks and does not monitor to speakers. Save a version to keep the take. Recording stops ordinary playback. No simultaneous backing track or punch-in recording is provided.

Spectrum reads the selection or starts at the playhead for up to 30 seconds. Master includes all effects. Track N includes just that lane and its processing. An initial processed render can cover the whole timeline. The graph uses a periodic Hann window and 1024, 4096 or 8192 samples, channel power averaging, up to 480 analysis windows and a logarithmic 20 Hz–24 kHz scale. A fitted peak is an estimate. Use longer windows for frequency resolution and shorter windows for timing. No spectral editing.

References include [Audacity spectrogram view](https://manual.audacityteam.org/man/spectrogram_view.html), [Plot Spectrum](https://manual.audacityteam.org/man/plot_spectrum.html) and [WaveSurfer Spectrogram](https://wavesurfer.xyz/docs/classes/plugins_spectrogram.default.html). The implementation uses local JS, Web Audio and the bundled FFmpeg.

### Local qualification

Run node --test rust/audio/editor.test.mjs rust/audio/spectrum.test.mjs, then check-fx.cjs and check-project.cjs as described above. check-tracks.cjs expects an isolated, active STUDIO pane and data/Input/tone.wav from the integration fixture. It injects a synthetic MediaStream before pressing Record and substitutes the picker and Finder. It does not test the OS microphone permission prompt, physical input or human listening.

The short checks cover a 440 Hz clip and a virtual 1 kHz recording, track settings saved and reloaded, independent and overlapping stems, preview/export and cleanup. The 1 kHz estimate was 1000.2 Hz. A 96,000-frame MCP export matched the separate dry and wet references byte for byte. Remaining retirement gates include real microphone and listening checks, review of existing project files, long-session recovery and independent FW acceptance. See the 0.44.2 candidate below for the AUP3 import subset.

## 0.43-F — recovery, markers and overdub

In the desktop editor, wait for **Autosaved** after editing a nonempty mix. Reopen Audio, select a Draft and choose **Recover**. Save Version creates an independent manual snapshot. The last two successful drafts per editing session are retained. Opening a draft starts a separate editing session. If the newest manifest cannot be parsed, select the preceding draft. Recovery depends on the retained PCM files. Empty timelines, pending writes and recordings interrupted before Stop are outside this guarantee.

Use M or + Marker to mark the cursor, select a cue to seek, edit its label or remove it. Add Beats places up to 256 total timeline markers from the selection start or cursor using a fixed tempo (30–300 BPM). It does not detect tempo. Markers stay at absolute project positions when moving clips. The optional markers (at, label), cursor and bpm fields round-trip through Studio MCP with positions in 48 kHz frames. Recording remains user-only.

For overdub, position the cursor inside the mix, use headphones, enable Overdub and press Record. Stop adds the input on a separate lane. Playback and input use one AudioContext clock. Physical device latency and acoustic leakage require a hardware check.

Short verification: run node --test rust/audio/{editor.test.mjs,spectrum.test.mjs,recovery.test.cjs}. The isolated Electron harness runs check-overdub.cjs twice with a two-second 440 Hz tone.wav and synthetic 1 kHz input. Exit after Autosaved, then reopen with the same test profile and export. The recovered take began at frame 24000. The middle half-second measured 0.180 at 1 kHz and below 0.001 at 440 Hz (linear full scale).

Design references: [Audacity recovery](https://manual.audacityteam.org/man/recovery.html), [overdubs](https://manual.audacityteam.org/man/tutorial_recording_multi_track_overdubs.html), [Ardour markers](https://manual.ardour.org/working-with-markers/) and [AudioWorklet currentFrame](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletGlobalScope/currentFrame).

## 0.44-F · combined acceptance

Audio now permits 256 clips across up to 16 sources and 16 track effect chains. Project manifests are bounded to 256 KiB. check-project.cjs verifies the rendered PCM after 256 splits, including the original fades. See [independent acceptance](../video/FW-044F.md).

## 0.44.2 candidate — Audacity migration

From an empty STUDIO Audio timeline choose **Add audio** and select a closed,
saved .aup3 project. **Save version** writes an independent TONFELD version.
Keep the original. There is no AUP3 writer or round trip. The optional reader
uses packaged Python 3.11+ and SQLite in immutable mode. It is local to the
desktop picker. No microphone or project-reader permission was added to MCP.

Supported scope: mono and paired stereo wave tracks, 16-bit integer and
float32 blocks, clip offsets and trims, basic track gain and point labels.
The editor works in 48 kHz stereo PCM16. Limits include 16 clips per import
and 512 MiB estimated decoded source data. Effects, envelopes, pitch changes,
stretch, pan, range labels and unsaved recovery states are outside scope.
For complex sessions retain Audacity and export rendered stems. AUP3 contains
multiple schema variants. Verify the result before relying on imported edits.

References: [Audacity project tools](https://github.com/audacity/audacity-project-tools)
and [py-aup3](https://github.com/mildsunrise/py-aup3). No donor library is bundled.
Run python3 -I rust/audio/test_aup3.py. For microphone acceptance use a trusted
click in Audio, Record, speak briefly, Stop and play back the resulting clip.
Virtual samples do not establish device permission or listening quality.
