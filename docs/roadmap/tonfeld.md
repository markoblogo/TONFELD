# TONFELD roadmap

[0.42.0 for Apple Silicon](../releases/v0.42.0.md) is the published baseline. The milestones below describe planned work. Each release needs its own package, checksums and acceptance record.

## Next combined update · through 0.44

Keep 0.42.0 installed while developing RADIO, STUDIO Audio and STUDIO Video. Run short isolated checks after each block. Reuse the audio timeline and markers in video. Treat 0.42.2 and 0.43 as development milestones.

After Video, build one candidate for PLAYER, Browser and both MCP services. Check migration on copies, rollback, profile and project retention, then run owner and independent Framewright acceptance. Resolve blockers before updating the Mac. Assess AuraFi, Audacity and ChatCut separately under the retirement rule below.

## 0.42.1 · Transition

Keep the native PLAYER, independent Browser, STUDIO and both MCP services compatible with existing profiles and file associations. Clean up visible labels while preserving bundle identifiers, storage keys, on-disk names and the shared folder layout. Verify the installed pair separately from the next build. Check a fresh MCP connection after replacement, the production downloader, upgrade, reverse swap and return. Confirm authentication with the owner before replacing a live profile.

## 0.42.2 · PLAYER → RADIO (local preview)

With PLAYER running, choose the radio icon in the Mac menu bar. Open Radio shows the directory and recording controls. A mood starts a stream with the window hidden. Use Show Radio to inspect the station or Return to PLAYER to exit. Sleep pauses playback only. Station availability depends on the directory. Focus uses chillout stations.

Design references include [Radiola](https://github.com/SokoloffA/radiola) for menu bar playback and AuraFi for presets. No station collection is imported automatically.

Replace the everyday workflow of [AuraFi](https://ariv.one/tools/) using the existing radio transport. Compare behavior with [Ariv's description of stored settings](https://ariv.one/privacy). Implement an original menu bar control with one-click playback while the main window is hidden. Offer lo-fi, focus, ambient, jazz, nature and sleep stations. Include favorites, volume, sleep timer, next station and unavailable-stream recovery.

Accept after a short real-stream check, a failed stream, timer expiry, and restart with favorites and preferences preserved. Switching between LOCAL, RADIO and YouTube Music must stop overlapping playback. Keep personal station data local. Check the owner's favorites before retiring AuraFi.

## 0.43 · STUDIO Audio

[0.43-A isolated prototype](../../rust/audio/README.md) covers PCM peaks, clip placement, gain, markers and WAV rendering through a test MCP. The following slice adds interactive editing.

0.43-B adds the [in-memory STUDIO editor](../../rust/audio/README.md#043-b--studio-audio-editor) with a PCM WAV timeline, range loops, split, trim, gain and undo.

[0.43-C](../../rust/audio/README.md#043-c--saved-versions-fades-and-export) adds manual project versions, decoded media storage, per-clip fades, eight import formats, four export formats and isolated studio_audio MCP edits. Local short checks cover restart, content verification and WAV equality. Independent FW acceptance, long-job cancellation and recovery remain pending.

[0.43-D Mix FX](../../rust/audio/README.md#043-d--mix-fx) adds master processing, presets and a shared processed preview/export cache. Short local checks passed. Still qualify real voice material, extended workloads and FW before retiring Audacity.

[0.43-E](../../rust/audio/README.md#043-e--tracks-capture-and-spectrum) adds per-lane effects before master processing, a user-only microphone recorder and spectrum views. Virtual input passed. Keep Audacity installed pending hardware, project migration, recovery and independent checks.

[0.43-F](../../rust/audio/README.md#043-f--recovery-markers-and-overdub) adds rotating drafts, recovery, timeline cues, fixed-tempo beats and overdub. Local virtual-input and restart checks passed. Keep Audacity through hardware, legacy project and independent acceptance checks.

Target Audacity workflows. Evaluate WaveSurfer.js and cached peaks for long recordings, FFmpeg and Rust DSP. Add zoom, multitrack alignment, loop regions, beat markers, trim, split, fades, levels, noise reduction and export. Verify sample alignment, undo and repeatable agent exports.

## 0.44 · STUDIO Video

[0.44-D](../../rust/video/README.md#044-d--composition-preview) · canvas composition, timed text, SRT, animated clip transforms and black or white dips in Preview. [0.44-E](../../rust/video/README.md#044-e--versions-recovery-mp4-and-studio-mcp) adds local revisions, draft recovery, rendered MP4 and isolated studio_video. [0.44-F](../../rust/video/README.md#044-f--combined-acceptance-candidate) adds media packages, verified relinking and denser edits. Local checks and independent Framewright acceptance passed for the isolated Studio MCP. The combined application candidate still needs qualification.

[0.44-A architecture and checks](../../rust/video/README.md) · isolated linked-cut model. [0.44-B](../../rust/video/README.md#044-b--linked-editing-preview) adds an isolated Rust planner and session-only V1 and A1 editing. [0.44-C](../../rust/video/README.md#044-c--audiovisual-preview) adds short audiovisual playback, waveforms, thumbnails and picture proxies. [0.44-C.1](../../rust/video/README.md#044-c1--continuous-preview-and-variable-timestamps) streams one preview, reduces peaks incrementally and maps detected VFR to the project grid. Dense timelines and exhaustive timestamp detection remain open.

Target everyday ChatCut workflows. Build a nondestructive timeline, titles, subtitles, transforms, speed, transitions, keyframes and aspect presets. Share audio markers with video edits. Study TEMPU's agent workflow and compare it with the existing review and export commands. Check project reopen, media relinking and matching GUI and MCP output.

## 0.45 · STUDIO Photo

Add crop, resize, color, layers, background removal, text, thumbnails and batch conversion. Preserve originals. Inventory small media utilities by actual task before replacing them.

## 0.46 · VHS and TV

Discuss [VHS Productions](https://github.com/dmitrykurash/vhs-productions) before integration. Review licenses and test effect stacks in preview and export. Explore a retro TV view for approved streams, YouTube and compatible services. Qualify protected playback separately.

## 0.47–0.48 · Browser and shared media

Measure concurrent personal and agent workloads, resource use and capture quality before moving more logic to Rust or changing engines. Keep process isolation. Unify asset references, search, presets and job tracking while retaining separate permissions and compatible MCP entry points.

## Retirement rule

Research donors and licenses first. Compare actual daily workflows on a short fixture. Obtain owner acceptance and complete any required data transfer before removing an application. Obtain independent Framewright acceptance for agent-facing changes. A roadmap entry alone never authorizes removal.
