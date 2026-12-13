# Audio controls · 0.31.3 donor notes

- Apple Music on Mac and the existing [0.31.2 review](audio-0312.md) inform the ten frequency bands and presets. Lazyweb settings and player references from Tidal and BlueNote informed the compact separation of tone, metering and routing. Reuse TONFELD's actual panel, LCD and button rules.
- [mpv audio-device-list and audio-device](https://mpv.io/manual/stable/#command-interface-audio-device-list) support per-player CoreAudio routing. Keep system default available. Do not write to the system output or expose an arbitrary device string via IPC.
- [FFmpeg astats](https://ffmpeg.org/ffmpeg-filters.html#astats) provides rolling per-channel peak metadata. Read it through [mpv af-metadata](https://mpv.io/manual/stable/#command-interface-af-metadata) from the current filter graph. Use a genuine peak history, never a fabricated waveform. Web Audio already supplies PCM analysis for ordinary library playback.
- Local proof on this Mac with the mpv null sink returned both channel readings on the test fixture. No microphone, system audio capture or second decoder is required.
