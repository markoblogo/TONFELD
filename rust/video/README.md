# STUDIO Video · 0.44-A architecture decision

Status: isolated reference model. No application registration, renderer, migration, new MCP tool or shipping format yet. The JavaScript model is an executable specification for the Rust planner. Keep one production planner shared by the desktop and MCP.

## Donors and decisions

- [OpenTimelineIO ranges](https://opentimelineio.readthedocs.io/en/v0.17.0/tutorials/time-ranges.html) — separate available source range, selection in source and placement in parent. Interchange can come later.
- [MLT](https://www.mltframework.org/docs/mltxml/) — separate sources, tracks and composition. Use existing FFmpeg jobs, with no second playback framework.
- [Kdenlive proxies](https://docs.kdenlive.org/en/project_and_asset_management/project_settings/proxy_settings.html) — disposable previews, original files for export. If an original is offline, require relink and verification.
- [TEMPU](https://github.com/ethanplusai/tempu/blob/main/README.md) — compare a proposed edit with its starting state. [Rushcut](https://github.com/RFingAdam/rushcut) — expose editing operations independently of the rendering backend. Keep TONFELD version checks and explicit export separate from review decisions.

No third-party code or dependencies added.

## Time and editing contract

Video positions are integer frames at a rational project rate. Source and timeline intervals are half-open. A cut at frame k puts k in the right clip. Audio uses absolute 48 kHz sample boundaries rounded once, ties upward. Use differences of mapped boundaries for durations. A linked edit either commits both tracks in one undo step or leaves both unchanged. Project cues remain sample-accurate even between frames. Snap the picture to the nearest frame without rewriting the cue.

The spike supports matching constant frame rates, unity speed, silent layers and optional embedded tonfeld-audio/1. Link indices are append-only for split tests. Before persistence, replace these indices with stable clip IDs independent of source IDs. For mixed rates or variable frame rate, retain stream time base, first PTS and frame presentation index. Resolve each requested time to the source interval containing it. Never infer source timestamps from average FPS. Check actual sync with a flash and click fixture before enabling these imports.

## Integration plan

1. **0.44-B · media and timeline.** Rust owns verified asset identity, stream choices, time conversion and transactions. Desktop owns selection, zoom and drag previews. Import an Audio version as a copy, preserving its markers, lane effects and fades. A silent project needs no fake PCM. Lift the 16-clip ceiling with bounded active-interval mixing and matching validator, storage and MCP limits before long edits. Keep legacy Audio documents readable. Test linked move, trim, split, unlink, undo and reopen.
2. **0.44-C · playback.** Share one immutable edit plan between preview and export. Reuse waveform peaks and lane-before-master processing. Cache thumbnails and proxies by source identity, stream and settings. Cancel stale seeks. Compare original and proxy frames at cuts. Test short VFR, rotation and disconnected Work cases.
3. **0.44-D · composition.** Evaluate layers bottom-up by lane, black for gaps, explicit transitions for overlaps. Add canvas presets, transforms, titles, subtitles, speed curves and keyframes. Verify 16:9 and 9:16 fixtures.
4. **0.44-E · persistence and automation.** Reuse two rotating drafts, immutable versions and source verification in a separate video namespace. Record only confirmed edits. GUI and MCP submit the same typed operations with base revision and operation ID. Reject stale edits, return the previous result on retry. Preview a proposed revision before applying. Export separately with cancellation, temporary output, verification and atomic publication. No raw shell, microphone or implicit FW send.
5. **0.44-F · acceptance.** Compare rendered frames and PCM from identical desktop and MCP edits. Exercise recovery, relinking and rollback on copies. Require independent FW and owner checks before the combined update.

Run from repository root with Node:
```sh
node --test rust/video/timeline.test.mjs rust/audio/{editor.test.mjs,spectrum.test.mjs,recovery.test.cjs}
```
The hour check samples mathematical boundaries at six rates. It does not decode an hour of footage or measure real playback.

## 0.44-B · linked editing preview

Build with `cargo build --offline --manifest-path rust/Cargo.toml -p tonfeld-video`. Stage the resulting tonfeld-video executable beside video_session.cjs in an isolated Sources/src/studio-prototype with the updated main.js, index.html, style.css and video_editor.mjs. The editor button requires the staged binary. No installation or release changes.

Select Video, then Import a local constant-rate MP4, MOV or M4V with frame count metadata. Each import appends to V1 with optional linked A1. Click the ruler to seek, click a region to select it, drag either lane to move, use the arrows for single frames and S to split. Trim left and Trim right keep the material after or before the cursor respectively. Unlink allows independent edits. To link again, align the same source, trims and placement. Same-lane overlaps reject the whole transaction. Undo/redo retain up to 64 steps. Back to review keeps the in-memory session. Quitting discards edits.

Rust owns edit geometry. A linked region uses one identity, two projections and half-open source frame bounds. Split preserves the left ID. Audio positions are absolute boundaries in 48 kHz samples. The main process owns chosen paths and history. Only public metadata, IDs and stills reach the isolated renderer. Files remain untouched. This preview uses the first non-cover picture and first audio stream. AVG and nominal rates are a preliminary compatibility check, not a full presentation timestamp scan. Mixed rates, missing frame counts, offset sound and unsynchronized trims need explicit handling before broader import. No sound rendering, continuous playback, saved project conversion or MCP in this stage. The 512-region planner limit does not raise the Audio mixer's 16-clip limit.

[Grouping in Kdenlive](https://docs.kdenlive.org/en/cutting_and_assembling/grouping.html) informed shared split and move. The editor follows the existing Audio desk, with a frame monitor over two lanes.

For the isolated QA harness use check.cjs with a local demo.mp4 in the working directory (30 frames at 30000/1001, 320×180 testsrc2 and 48 kHz sine, 1.001 s). Run with the preview profile only. The last overlap error is intentional and tests unchanged state.

## 0.44-C · audiovisual preview

Play or Space starts at the playhead. Stop, seek or edit to leave playback. A single WebM contains VP9 and Opus. Missing picture becomes black and missing sound becomes silence. FFmpeg renders at most ten seconds per request with up to 48 input segments. Subsequent windows prepare on demand and can pause at boundaries. This is a preview, not a continuous long-form transport or export. The player supplies the displayed frame time to the cursor.

Imports above 1280×720 pixels automatically request a temporary H.264 picture proxy. Toggle Proxy / Original for picture comparison. The audio always comes from the chosen original. Reject changed file stamps and mismatched proxy counts or rates. Proxies have a 512 MiB per-file limit and 120 s timeout. Normal session shutdown removes the temporary directory. Concurrent analysis jobs of the same kind supersede one another. The overview samples up to twelve thumbnail frames per source and up to 4096 mono min/max blocks. The current waveform pass buffers 8 kHz PCM up to 32 MiB. Longer clips need streaming analysis. CFR import constraints still apply.

References: [Kdenlive timeline](https://docs.kdenlive.org/en/user_interface/timeline.html), [BBC audiowaveform](https://github.com/bbc/audiowaveform), [video frame callbacks](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback). No new runtime dependencies.

Stage video_preview.cjs and style.css with the B kit. Use 30 frames of 1920×1080 at 30000/1001 with 48048 PCM samples at 48 kHz. For check-play.cjs use pattern.mov (testsrc2 with modulated tone) in the muted Electron harness. For node check-sync.cjs use flash.mov (black with frame 15 white, 1 kHz burst starting at sample 24024) and kit bin/ffmpeg and bin/ffprobe. Both original and proxy previews after a split and three-frame gap decoded to 33 frames, 52853 samples, flash 18 and first absolute amplitude above 5000 at sample 28832. This measures file timing, not physical speaker latency.

## 0.44-C.1 · continuous preview and variable timestamps

This supersedes C's ten-second windows. Stage video_stream.cjs alongside video_preview.cjs and the updated main, editor and session modules. A single FFmpeg process muxes WebM from the cursor through the remaining edit. The private STUDIO protocol serves a non-cacheable response under a random playback ID. Each pull reads stdout on demand. A stale cancellation cannot stop the replacement stream. The player supplies its own buffering. Seeking starts a new stream. The 48 decoder-input limit now applies to the remaining edit (a linked region costs two). This is a known limit for dense edits. The preview does not guarantee real-time decoding under CPU pressure.

The waveform pass retains up to 4096 peak pairs, carries a partial sample across reads and no longer accumulates the complete PCM. For sources longer than 60 seconds, sample up to twelve thumbnail positions by seeking. The preview still limits proxy generation to 120 seconds and 512 MiB. Timing out leaves original playback available.

For a detected VFR stream, use the existing project grid or 30 fps for an empty timeline. Map presentation times to the next grid boundary using FFmpeg fps round=up. Keep decoder preroll when seeking into a held picture. Still extraction, overview, proxy and playback use the same mapping. Audio stays on the project sample clock. Metadata detection compares average and nominal rates and frame count versus duration. It can miss irregular timestamps with matching metadata. This is not a full packet index. Offset audio and mismatched CFR sources remain outside the import profile.

References: [FFmpeg fps](https://ffmpeg.org/ffmpeg-filters.html#fps), [BBC audiowaveform](https://github.com/bbc/audiowaveform), [MediaSource buffers](https://developer.mozilla.org/en-US/docs/Web/API/MediaSource/sourceBuffers). Chromium rejected the manual SourceBuffer trial for nonmonotone WebM block order. The staged application uses its existing streaming scheme instead.

Short checks from the staged kit:

- check-seam.cjs in the muted hidden harness with seam.mov (10.8 seconds at 25 fps, 48 kHz tone). At 2×, one initial waiting event at zero, playing at zero and ended at 10.801. No mid-stream waiting or stalls. This does not measure physical output.
- node check-sync.cjs and node check-sync.cjs --vfr. For vfr.mov start with one second at 30 fps, white frame 12 and otherwise black. Drop odd frames before frame 18 without renumbering timestamps, retain 48 kHz PCM with tone onset at 19200. After split and three-frame gap, flash at 15, held at 16, threshold at 24003 with both picture paths.
- node --test rust/video/stream.test.cjs from repo root. One hour of synthetic samples uses a reused 64000-byte block. This is a bounded aggregation check, not a one-hour playback measurement.

## 0.44-D · composition preview

Stage video_composition.mjs with the updated studio-prototype modules, index and stylesheet. The renderer uses the same canvas paint function for stills and live frames. It removes preview padding before applying source crop, rotation, scaled fit and translation. Choose 16:9, 9:16 or 1:1, select a V1 clip and place the cursor inside it. Fill calculates centered cover up to 500%. Apply sets a fixed transform. Key adds or replaces a source-time point. Numeric parameters interpolate linearly. Reset clears the picture settings including the transition. A dip belongs to the incoming clip. Each side is capped at half its clip. Splitting preserves the motion curve without creating another dip.

Text uses independent title and subtitle lanes in project frames. The out frame is exclusive. Choose an existing entry to edit it. SRT imports UTF-8 literal text with timestamps rounded to project frames. Same-lane overlaps and out-of-range imports reject the entire batch. Limit 1 MiB, 2000 cues combined and 300 characters per cue. Review cues after shortening an edit. Text does not ripple with picture edits.

Composition shares session undo/redo with cuts. The encoded preview stream remains clean. Canvas effects are visible in STUDIO only. Persistence, export and MCP integration are pending. The paused JPEG and playing WebM are different encodings, so pixel equality is not assumed.

References: [Kdenlive transforms](https://docs.kdenlive.org/en/compositing/compositions/composite_and_transform.html), [subtitle lanes](https://docs.kdenlive.org/en/effects_and_filters/subtitles.html), [fades](https://docs.kdenlive.org/en/effects_and_filters/video_effects/motion/fade_out.html).

Run node --test rust/video/*.test.* and check-compose.cjs in the muted isolated C harness with pattern.mov. The latter checks three canvas sizes, advancing playback, sampled bright pixel counts, titles, subtitles and history. It does not measure sustained presentation rate.

## 0.44-E · versions, recovery, MP4 and Studio MCP

Stage the E studio-prototype modules, main.js, index.html, style.css and Rust planner. Install the pinned renderer in rust/video/render with npm ci --ignore-scripts and stage that directory including the native Canvas dependency at Sources/src/studio-prototype/render. Rebuild the isolated MCP bundles. This is a local preview recipe. Release packaging and third-party notices still need review.

New opens a fresh session. Save version records the name and an immutable operation log. Reopen Video to see the latest drafts, choose Recover and save the restored state as a version. The last two successful drafts per editing session are retained separately from manual saves. Each log has a SHA-256 integrity check and is published after file sync. Restoration replays into a separate session before swapping. Source identity uses filesystem metadata, not content hashes. Keep originals in place. Relinking, portable archives and recovery of pending edits are not implemented. Limits are 4096 operations and 8 MiB per log. Replay time grows with edit count.

Export MP4 renders original media through the common composition function, H.264 and stereo AAC. Landscape is 1920×1080, vertical 1080×1920, square 1440×1440. The output folder must support hard links. Publication verifies stream metadata, frame count, duration and source identity, then links the completed file under a unique name. The 48 decoder-input limit remains. Temporary space is needed for PCM and intermediate video. System fonts and rasterization may differ from the live browser canvas.

### Framewright · isolated preview

Run studio_diagnostics first. studio_video accepts create, edit, open, list and export. Use only approved Input basenames. Projects stay under the agent Output/Video root and MP4s under Output. Desktop projects are separate. Use the returned version for subsequent requests. Edit forks its base. An interrupted or failed batch may leave intermediate drafts. Export is synchronous. Timeline times are frame numbers with exclusive ends.

    {"action":"create","name":"Demo","steps":[{"op":"append","file":"pattern.mov"},{"op":"compose","details":{"action":"format","ratio":"9:16"}}]}
    {"action":"edit","version":"<base>","steps":[{"op":"split","id":1,"at":15},{"op":"compose","details":{"action":"fade","id":2,"duration":4,"color":"white"}}]}
    {"action":"export","version":"<edited>"}

QA uses check-save.cjs twice with the same isolated profile and qa/Input/pattern.mov. Run check-recovery.cjs from the staged kit. Run node rust/video/check-mcp.cjs KIT KIT/qa from the repo. Fixture is the C test pattern. The GUI recovery export and equivalent MCP title export produced the same SHA-256. A separate motion test decodes the dip and compares frames 15 and 25. This is not independent FW acceptance.

References: [Kdenlive backups](https://docs.kdenlive.org/en/project_and_asset_management/file_management/folder_structure.html), [Remotion frame rendering](https://www.remotion.dev/docs/renderer/render-frames), [Rushcut agent commands](https://github.com/RFingAdam/rushcut).

## 0.44-F · combined acceptance candidate

Files → Pack with media writes the current video edit and copies the original sources into a fresh folder. Keep project.tfvideo and its hash-named media together. Open package verifies the media and saves a new local version. The package is referenced in place, so keep its folder available. Files → Locate missing files operates on the chosen version, verifies replacement bytes and forks on success. A pre-F source with no stored digest cannot be manually relinked. Package it with originals present first.

MCP pack and restore use Output and Input respectively. Relink takes an explicit version and a files array of {from,to} basenames. Only exact SHA-256 replacements are accepted. Imports hash sources incrementally, which adds I/O for large media. The preview merges consecutive runs of the same source independently for each lane without removing composition boundaries. Up to 48 discontinuous decoder inputs remain supported. This does not qualify arbitrary long renders. Audio allows 256 clips, 16 sources and 16 track effect chains.

Local evidence covers virtual input, GUI restart, CFR/VFR sync, 256-part PCM equality, 30 contiguous video regions, package round trip and rejection of changed files. Independent scope is in [FW-044F.md](FW-044F.md). Physical microphone, legacy editor project migration, release licensing and replacement of installed software remain separate.

### Framewright 0.44-F acceptance · PASS

The isolated Studio MCP passed the [agreed checks](FW-044F.md). FW verified 437 files, 19 tools, PCM equality after 32 cuts, preserved markers, a 36-frame 1080×1920 export at 30 fps with 0.042 ms sync offset, identical restored MP4, decoded frames and audio, and rejection of changed input and path traversal.

The first reconnect omitted diagnostics and returned STALE_CONNECTION. Call studio_diagnostics after every new connection. The follow-up ran only diagnostics (3 ms) and reopened the one-clip and 32-clip audio projects (37 and 9 ms) and original video version (175 ms). This closed the original PARTIAL without rerunning the export. Desktop installation, physical microphone and replacement of other apps remain outside this verdict.
