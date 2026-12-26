# Adaptive PLAYER Preview 0.47-F.1

Build the isolated 0.47-F harness with TF047_PROBE and TF047_ADAPTIVE and the updated quality.rs, linking it only once. Stage a trusted 30 fps reference ref0.mkv as the test path, a short local real.mp4 with audio and a private home/tmp. Run clips.py once in staging, then test.py real auto text and check.py. Use test.py demo for manual Video → Streaming Quality selection during the short clip. Only use fresh staging directories.

The nine aligned 800 ms MPEG-TS segments are delivered over a loopback-only origin with capacity changes known to the server. PLAYER estimates throughput and requests each level. The text floor is configured at 720p for this ladder. A partial response may be abandoned once before any bytes reach mpv. Decisions affect future requests, not queued frames. This test harness does not implement a public HLS or DASH client.
