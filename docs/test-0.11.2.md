# Internal YouTube Music controls and waveform: 0.11.2

[Download the Apple Silicon preview](https://github.com/markoblogo/TONFELD/actions/runs/48093779953/artifacts/16183276359). Final code `cd021eaee1a86da56c0cda1533e8a753b3399352`; [CI passed on all three platforms](https://github.com/markoblogo/TONFELD/actions/runs/48093779953). The archive contains the DMG/app ZIP and optional matching companion. [smoke-test.md](smoke-test.md) records exact automated/native boundaries and archive digests.

0.11.1 login and initial audible playback are confirmed on the owner's Mac. The next reported issues are an artificial sine-wave display and non-working compact Next. Native UI showed a modern transport group while TONFELD reported an unavailable control and retained a generic track title. This patch supports that accessible transport layout plus the legacy bar, reads Media Session metadata, and analyses the ordinary captured media stream for the waveform. No account/cookie migration, engine upgrade or public release is included.

## Mac check

1. Quit the old player and install the patch over it, keeping the existing profile. Select YT MUSIC and start a playlist through OPEN if no track is selected. Check the real title/artist and duration in compact TONFELD.
2. Press compact Next, then Prev. The actual playing track and displayed metadata should change together. Test Play/Pause, volume and seek. Service-disabled controls, including restrictions during advertising, remain under YouTube's control; the app does not force them or bypass advertising.
3. During music the waveform should follow the actual sound. Pause should yield a flat line rather than a moving synthetic sine. If a track does not expose a stream for analysis, a flat NO WAVE indicator is expected; report that limitation instead of accepting artificial activity.
4. Hide the compact player: audio should continue while analysis is suspended. Restore it: the waveform should return. Closing the separate service window should keep compact playback/analysis active. Switch LOCAL/RADIO: YouTube must pause and stop its analyser.
5. Try explicit REC during music, pause/resume capture and Save As WAV. Recording and visualization have independent lifetimes: hiding the visualizer must not stop a requested recording, and stopping REC must not stop listening or visualization. Check the saved file audibly.

The display uses at most 256 unsigned byte samples at 20 Hz, accepted only from the owned music main frame while the selected internal source and compact visualizer are active. A separate AudioContext reads `captureStream()` through an AnalyserNode with no speaker connection. It does not record/store/send audio externally, request microphone access or alter the site's playback graph. A stream unavailable for analysis remains a compatibility limitation.

Generated Electron fixtures use a modern accessible transport group, a decoy page-carousel Next button, main-world Media Session metadata, real generated audio and a silent track. They check Next/Prev, metadata, non-flat signal, flat actual silence, hide/resume, continued audio and explicit recording. They establish engine/adapter behavior on generated media; current account playback controls and native waveform still need this owner check. Stop here before another feature block or public release.

Owner checkpoint, 8 December 2026: the owner subsequently reported that it works and authorised the updater/audit/release block. This is native acceptance of the corrected controls/real waveform, separate from the exact generated checks above.
