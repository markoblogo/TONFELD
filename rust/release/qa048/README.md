# TONFELD 0.48-A • STUDIO preflight and Quick Sites

## Framewright
Use an authorized local Studio MCP connection. Negotiate studio_diagnostics first. Call studio_video with the saved version and action preflight. The direct adapter uses the same protocol via an isolated stdio process.

```sh
python3 rust/release/fw_preflight.py "$RUNTIME" "$AGENT_WORKSPACE" "$VERSION"
```

The workspace must have Input and Output and the pinned Studio version. The report schema is tonfeld.video.preflight/1. PASS returns 0. REVIEW and BLOCKED return 2. A transport or input error is not a pass. Review findings contain zero-based half-open frame intervals and sample indices, not rendered images. At most 100 findings are returned with uncapped counts. Existing projects keep their schema.

Export runs the check automatically. A warning returns blocked=true without output. Review first and edit a new version, or explicitly approve a warning with allowReview=true on that version. A renderer limit cannot be overridden. Changed or unavailable media raises an error. Recheck exported pixels, audio, sync and packaging separately.

Text uses export canvas metrics. Warn below 75% horizontal fit or 2% of the shorter edge, for vertical overflow and potential collisions between text lanes. Gaps are uncovered timeline spans, not detection of silent samples or black image content. A completely absent audio lane is allowed. At most 48 decoder inputs after merging contiguous runs.

## Quick Sites
A new bookmark queues one unsigned-in HTTPS page capture. The two banks remain separate. Use ↻ to refresh older cards. A failed preview keeps the card usable. Static pages only, no site JS, no session cookies from existing tabs. The thumbnail is stored locally in browser-library.json.covers, with one JPEG per card, up to 120 KiB each. Removing a card prunes it. Hidden cards are not encrypted.

## Reproduction
From the assembled preview root, run node on layout.cjs. Run editor.cjs and sites.cjs with PW and CH pointing to Playwright and Chromium. sites.cjs takes a sample JPEG and an output screenshot path. Use fw_preflight.py RUNTIME --smoke for a short isolated test with FFmpeg on PATH. It creates a 9-frame project in a temporary directory, tests the review gate, and exports the passing revision.

Design references: [Bloodshot](https://github.com/anomalyco/bloodshot/blob/dev/ARCHITECTURE.md), [Vivaldi](https://help.vivaldi.com/desktop/bookmarks-speed-dial/speed-dials/), [Electron](https://www.electronjs.org/docs/latest/api/web-contents#contentscapturepagerect-opts).

## 0.48-B visual sampling

The same preflight and export paths inspect up to 12 composed frames. The version-pinned FW command above requires visual schema tonfeld.video.visual/1. Check visual.checked, selected, candidates, and samples (at, reasons, mean, blackPct, whitePct, fade). First and last video frames are reserved. Remaining slots cover clip boundaries, motion keys, title/subtitle midpoints and clip centres. Large sets are sampled. No full-timeline or final Metal equivalence claim.

Uses original local media, a 640×360 preview decode and the regular monitor compositor. At least 98% near black (luma below 12) or near white (above 245) yields REVIEW unless the matching fade is at least 90% opaque. Intentional black slates may need manual review. Read failures and exhausted sampling budget block export. Never pass allowReview automatically. No snapshots or source paths in visual reports.

Run from the candidate directory with QA pointing to this directory. Use node "$QA/visual.cjs" and python3 -B "$QA/visual_mcp.py" "$PWD".

## 0.48-B.1 contact sheet and possible freezes

Check displays a sheet of the sampled monitor frames. Export checks the same samples without embedding images. For an explicit saved revision use studio_video preflight with contactSheet=true. visual.sheet contains JPEG bytes in base64, dimensions and SHA-256. Keep images local. The FW adapter accepts an optional final destination, refuses overwrite and removes the base64 payload before printing JSON.

    python3 -B rust/release/fw_preflight.py RUNTIME WORKSPACE VERSION NEW.jpg

visual.freeze lists half-open timeline windows and holds. Up to three non-overlapping windows, each at most five seconds or 600 frames, use adjacent 64×36 grayscale frames from the source clip. Selection favors long clips and their centers. No comparisons across cuts. Mean absolute differences up to 0.55 from the reference and preceding frame for at least 2 s mark a hold. A boundary difference above 1 yields POSSIBLE_FREEZE and REVIEW. Entirely still windows are recorded without a warning. A hold can be deliberate, including when motion is applied later in the compositor. Review before overriding. Shorter holds and unsampled intervals can be missed. Decode errors and timeouts block export.

Run python3 -B rust/release/qa048/freeze.py RUNTIME for the synthetic controls. Set SHEET to a local JPEG for the isolated editor UI test.

## 0.48-B.2 full video scan and subtitle contrast

This supersedes B.1 window sampling. Every used video frame is decoded at 160×90 RGBA on the source presentation grid. Adjacent runs of the same continuous source are joined, unrelated cuts reset the detector. Compare mean RGB differences to both the previous and reference frame. A hold of at least two seconds with motion at a boundary triggers POSSIBLE_FREEZE. Entirely still runs are recorded. The expected count excludes gaps and audio-only tails, which have separate timeline checks. Holds are reported as zero-based half-open ranges. Per-run reports retain at most 100 holds. Decoder stalls (4.5 s without pipe output) and short reads block export.

At each subtitle midpoint the monitor compositor paints the same scene twice, once without the subtitle glyphs but with their backing plate. Contrast uses linearized sRGB relative luminance, the fifth percentile of glyph interiors with mask alpha ≥230 and a review threshold of 4.5. Up to 100 details retained. Missing background frames block export. This is a reduced-resolution heuristic, not WCAG conformance or a final Metal inspection.

The FW adapter expects complete coverage. Its response wait is 60 s for preflight/export, 8 s for setup and other calls. Very long edits may exceed that wait. No scan result can replace final output QA. Run node ../repo/rust/release/qa048/full.cjs from preview for threshold controls.

## 0.48-C audio preflight

Run `python3 -B repo/rust/release/qa048/audio.py preview` from the isolated candidate directory. The FW adapter checks the nested `tonfeld.audio.preflight/1` report. CHECKED requires a complete 48 kHz stereo timeline. NO_TRACK distinguishes missing audio from digital silence. Removing original sound triggers review.

Preview defaults request REVIEW outside −24 to −12 LUFS, above −1 dBTP, at full scale, for silence at or below −50 dBFS on both channels lasting at least two seconds or the entire track, and for same-source edit offsets. Export requires explicit review clearance. Decode, meter and sample-count failures are BLOCKED. Integrated loudness can be null for short or gated material. Full-scale counts measure current PCM before encoding. Sync compares source positions on overlapping edits only. Unrelated material, lip sync, original capture drift and hardware latency require separate checks.

## 0.48-D · reversible audio correction

Check → AUTO → Preview auditions a temporary plan. Apply creates one undoable edit. Cancel or playback end discards the audition. Check again to bring back the proposal. Use ⌘Z to undo an applied correction.

Framewright can read audio.correction from preflight. If present, fork the checked version with studio_video action edit and one step with op correct and details containing exactly gainDb and align from the report. gainDb is absolute. deltaDb and shiftFrames are display values. Recheck the new version and retain the original. No automatic export or review override.

The target is −16 LUFS with a −1.2 dBTP pre-encode ceiling, using uniform gain bounded between −48 and +12 dB. Peak headroom takes priority. Dynamics remain unchanged. True peaks may change after lossy encoding. Silence has no gain proposal. Auto alignment only moves a detached audio clip when exactly one same-source video and audio pair shares identical trim points and overlaps. Check intentional offsets manually.

Run qa048/correction.py and qa048/audition.cjs with the isolated runtime path. The headless editor.cjs fixture mocks IPC.

## 0.48-D.1 · dynamic limiter

Check offers LIMIT when targeting −16 LUFS would exceed static peak headroom. The optional audio.dynamic proposal uses the same edit step as correction with limiter:true. Copy gainDb, align and limiter only. Recheck the edited version. The 192 kHz stereo limiter uses a −2 dB sample ceiling, 5 ms lookahead, compensated latency, 80 ms release and no auto makeup. Very short transients can change measured integrated loudness substantially. Target loudness is approximate.

Preview starts on B. A Before and B After restart at the same edit position. Cancel discards the temporary edit. Apply commits one undoable step. Reopening old projects defaults to static gain.

After mux, encodedAudio reports decoded AAC loudness, true peak, full-scale frames and length. One AAC frame of padding is tolerated. With limiter enabled, a measured true peak above −1 dBTP or full-scale samples prevent publication of the temporary output. Unrestricted exports expose peak warnings via REVIEW. PASS covers these delivery checks only.

Use python3 -B repo/rust/release/qa048/limiter.py preview from the isolated candidate folder. One 18-frame generated signal exercises the edit and export, decoded steady gain, peak location and preserved original version.

## 0.48-E · delivery verification

Export returns postflight (tonfeld.video.postflight/1) after decoding the temporary MP4 and before linking it into Output. Hard errors abort publication. REVIEW retains the file for inspection. Use fw_preflight.delivery_status(result, version, output_path) on the trusted export receipt and the selected local MP4. This verifies version, counts, audio receipt, filename and SHA-256. A previous REVIEW still requires review even when the encode itself passes.

Every decoded frame is compared with the pre-encoder composite via sampled RGB averages. Mean absolute channel error above 12 requests review and above 35 aborts. These are experimental thresholds. Each title and subtitle uses up to 192 glyph probes at first, middle and last distinct frames. Fewer than three usable probes or below 80% agreement requests review. Effects modifying text can trigger review. This does not transcribe or proofread text.

Timing checks cover track starts, rate, duration and decoded counts. AAC checks include loudness drift above 1 LU, peak, clipping, length and loss of signal. They cannot establish semantic lip sync. Temporary grid records use roughly 5 KiB per frame and are removed with render scratch files.

From the candidate folder run python3 -B repo/rust/release/qa048/postflight.py preview and node repo/rust/release/qa048/damage.cjs preview. All fixtures are isolated.

## 0.48-E.1 · frame order

postflight.order.checked must match the number of decoded frames. The verifier compares each decoded grid with the expected grid and its immediate neighbors, retaining three reference records and one previous decoded grid in memory. Motion evidence requires a change of at least 24 channel levels over at least 0.5% of the grid channels (minimum 18), and agreement on 80% of these changes. FRAME_SKIPPED and FRAME_REPEATED identify likely shift boundaries. ORDER_DRIFT and ORDER_AMBIGUOUS require inspection. Frame indices start at zero. Large mismatches and invalid lengths still block output.

The counts represent suspected events, not an exact reconstruction of lost frames. Static or near-identical frames, long shifts and differences already present in the input may be indistinguishable. A normal static hold is expected to pass. Use node repo/rust/release/qa048/order.cjs preview from the isolated candidate directory. For real_order.cjs set TF_REFERENCE_RUNTIME to the retained E runtime. Both real_order.cjs and combined.py read TF_FIXTURES containing Downhill.mp4, Signals.mp4 and matching JSON files with an expected SHA-256 field named expected. The combined test also needs Air-Keys.mp4 and its JSON receipt. It re-encodes one second starting at 10 s for each input and compares both analyzers on the same resulting file.
