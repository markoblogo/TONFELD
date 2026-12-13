# PLAYER visual ranges · 0.32.3

13 December 2026 · Mac arm64 · [Research](../research/player-range-0323.md)

## Local playback

- Use **[** at the cursor, move forward and use **]**. The brackets are buttons beside the time display. The selected interval includes In and excludes Out. Quick Tools uses the same range.
- Drag either edge. Normal scrubbing still works between the handles. Escape or losing focus cancels an unfinished gesture. A focused handle accepts Left/Right for 100 ms and Shift+Left/Right for 1 s. The resulting video range snaps out to source frames.
- **↻** starts from In and repeats the selection. Toggle again to continue without repeat. Seeking outside the selection disengages repeat. The queue's repeat setting is independent. A local range loop temporarily suspends native gapless preloading.
- Hover over video to see a small preview. Thumbnails use a separate decoder after a short dwell, one task and up to 24 RGBA frames in memory. Preview time is approximate near VFR boundaries and EOF. Use Save Frame for exact output. Audio has time hints only.
- Completed ranges persist in the existing STUDIO session. Use Quick Tools → Restore Saved Range after reopening. Draft positions and loop mode are transient. The first selection can take time to index. Dragging reuses the index for unchanged material.

## Verification

277 tests plus 13 API reruns. Three 160×90 RGBA thumbnails at frames 10, 100 and 170 of the 25 fps synthetic MP4 matched full decode and scale byte for byte. Superseded request and cache invalidation passed. No manual listening or independent FW verdict. No public release.

Packaged 0.32.3, isolated profiles, synthetic files, instrumented Electron input. MP4 handles were dragged from [1,3) to [1.48,2.52) with the paused cursor still at 3.000 s. Verified repeated returns, disabled loop, switched to WAV and verified the old selection was absent. WAV loop at approximately [1,2) passed. Both saved ranges were present after exit. A separate GIF run looped [1,3) and disabled repeat on seek to 4 s. Verified ad hoc signature and matching native binary payload outside the signature. These checks do not establish sample-perfect audio joins or exact thumbnail timing across all codecs.
