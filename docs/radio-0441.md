# PLAYER 0.44.1 radio candidate

In the radio tray menu choose **Import from AuraFi…**. This explicitly reads
favorites.json and recents.json from the local AuraFi Application Support folder.
Existing favorites and recent plays stay first. Duplicate station IDs or URLs
are skipped. Recently played keeps up to 100 distinct entries, moving a station
to the top when playback starts. Favorites remain limited to 500.

The network handler accepts legacy ICY 200 responses over HTTP by reconnecting
to the same checked public address. TLS never falls back to plaintext. Metadata
blocks are stripped before decoding, following the interval convention in
[FFmpeg HTTP](https://ffmpeg.org/doxygen/trunk/http_8c_source.html).
No external code was copied. Song-title display is outside this change.

Run node --test app/test/radio*.test.js rust/release/test_radio_menu.cjs.
Short isolated checks covered two live streams, silent Web Audio output,
AudioWorklet capture, stereo WAV and repeat import. The installed app still
needs a tray and Save dialog check before retiring AuraFi.
