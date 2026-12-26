# PLAYER 0.47-F · local QA

Use a fresh private Mac staging folder with a disposable copy of the PLAYER pair in pair/ and an empty home/tmp. Never point this harness at a working profile. Use Python 3 with Pillow, FFmpeg and Tesseract English. Run sync.py and screens.py from staging. The flash detector assumes the generated zero-based 30 fps clips and 8 kHz continuous PCM only.

Build the normal PLAYER with the collection and bundle features. Compile the isolated test entry with TF047_PROBE. For a cached static archive predating quality.rs, link the standalone quality.o from rustc --edition 2024 --crate-type lib --emit=obj -C panic=abort -O rust/r3e/quality.rs. Do not link the object twice. Sign only the staged application. Run play.py 150 -150 auto text then results.py. Each case needs a fresh output directory. select.rs is the initial external policy comparison only.

The HTTP fixture is loopback-only. PLAYER chooses three aligned MPEG-TS renditions using known segment sizes and a scripted capacity trace. The server paces bytes and serves only generated files. No live throughput inference or production source handling. Use the actual window PNGs for scoring. The separate 1280×720 conversion is diagnostic only. Ignore blank OCR separators and score each of the ten source lines exactly. Check the external SRT as an additional line. Clock skew is engine telemetry, not physical acoustic delay. Do not automatically compensate user content from it.

Donors – https://mpv.io/manual/stable/ (avsync and audio-delay), https://ffmpeg.org/ffmpeg-filters.html (reference signals), https://github.com/video-dev/hls.js (rendition selection).
