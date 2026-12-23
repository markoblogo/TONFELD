# STUDIO

## Editing in 0.46.0

Keep an editable Photo composition alongside exported images. Use layers, masks and text to build a cover, then bring the composition into Video. Save a new video version before applying an analog effect. Compare the exported clip with the original and check audio separately.

For agent edits see [Photo operations](../rust/photo/AGENT.md) and [Video FX](../rust/fx/README.md). Reconnect and run diagnostics before reopening saved projects. Keep source media available until you have tested Pack and Restore.

## Editing in 0.44.0

Open STUDIO from PLAYER. Review sessions retain timecoded notes and comparisons. For a new edit, choose **Audio** or **Video** and import media. Give the project a name and use **Save version** to create a checkpoint.

### Audio

Drag the clip header to move it. Drag across the waveform to select a passage. Loop the range, split or trim, and use Undo or Redo before saving. Use markers for cues. Check track effects and listen to the mix before exporting. Physical microphone capture was outside the 616 acceptance pass.

### Video

Import a MOV, MP4 or M4V. Split linked video and audio on the timeline. Check the canvas format, titles, subtitles and transitions in preview. Export the finished MP4. Keep a project version for further edits.

### Recovery and transfer

Pick a saved version or recover a draft from the versions list. Use **Pack with media** before moving a video project. Restore the package on the destination and check the cut. For a copied source, use relink and select the identical original. STUDIO checks its digest. A changed file may raise `SOURCE_CHANGED` even if its name matches. Keep the original revision until the restored export is verified.

[Agent setup](updating.md#native-0440) · [Audio implementation](../rust/audio/README.md) · [Video implementation](../rust/video/README.md)

## Historical review workspace design

Unreleased review-workspace block, 11 December 2026. Choose STUDIO in the mode
selector or Workspace menu (Cmd/Ctrl+Shift+S). PLAYER and STUDIO share one native
window and retain separate transports, media state and Electron partitions.
Opening STUDIO is lazy; ordinary listening
does not load its video decoder or Framewright adapter.

The private Mac preview contains both modes, with a separate application ID
and profile. It does not replace the installed public 0.12.0 app or import its
account cookies. Automatic public-release update checks are disabled in that
preview. The normal application retains its legacy IDs/profile/bridge contracts.
The independently accepted baseline is private preview 0.14.0. FW accepted its bounded A/B
scope on 11 December 2026 (15 groups PASS, FW-LOCAL-1 closed); TF-STUDIO-001 remains
closed. See [A/B workflow, acceptance and review/2 contract](studio-ab.md).
The owner next selected FW-LOCAL-3: [agent inspection packs](studio-inspection.md).
Private 0.15.0 adds this bounded operation; independent FW acceptance is pending.
Private 0.16.0 adds the owner-selected [one-window UX and shared PLAYER components](studio-ux.md).
Private 0.17.0 adds [direct audio/video/GIF opening](local-media.md); 0.18.0 adds
the [bundled runtime and physical-resolution output](media-runtime.md). The owner
requested cumulative FW acceptance of **all changes since approved 0.14.0**;
see the complete test handoff (private QA).
A separate film, further features and public release require a separate owner decision.

## Review workflow

1. Choose Open video, grant a media folder and select a video. Original media stays
   in place. Name the review and use Saved sessions / New session for another review.
2. Select a frame or time. Save In/Out under Export. Continuous playback and exact
   paused-frame confirmation are separate states; confirm an exact frame before export.
3. Under Notes, save a point note or an In/Out note, choose its category, and use
   Go to frame, Edit or Resolve/Reopen. Notes retain their own source revision.
4. Close/reopen STUDIO or restart the app. The selected session, source version,
   position, range, notes, Framewright binding and latest export return paused.
5. To exchange a project, choose Framewright / Connect project, select an existing
   schema-2 project.json, refresh its registered sources and open the intended
   retained material. Send review registers the review packet and current export.

Source changes never silently adopt a new version on restore. Missing sources
remain in the review. Explicitly opening changed bytes records the new version;
old notes remain visible as earlier-version notes and cannot jump into the new
version. Text/status history is retained. A resolved note is not a Framewright
creative/listening acceptance.

## Persistence

STUDIO stores library.json and its last complete backup under userData/studio.
Documents use same-directory atomic replacement and fsync. The directory is mode
0700 and documents/connection credentials are mode 0600. A live-writer lock rejects
another workspace writer; a dead process lock can be recovered. An invalid store
is preserved and reported, never silently replaced with a fresh empty library.

A failed checkpoint shows Not saved and preserves the draft/last durable state.
Closing waits for a successful save, or reports the error and keeps the window
available. Review limits: 50 sessions, 500 notes per session, 4096 characters per
note and a 16 MiB library. File references are local, not cross-machine media copies.

The shared window delegates shutdown to the durable workspace. Only the current
engine owns a cancellable export; persisted interrupted/unavailable history is
not submitted as an active job for cancellation. Standalone prototype shutdown
retains its own cancellation/wait path. Save errors are still propagated.

Exports record a durable intent before execution. Only decoded/validated results
are promoted from staging. After a hard process termination, unfinished work is
interrupted, never complete, and is not automatically retried. Private partial
files may remain for diagnosis; no unfinished file is offered as a finished result.

## Agent API

Open STUDIO first. userData/studio/connection.json contains its private ephemeral
loopback URL and bearer token. Every request needs Authorization: Bearer TOKEN;
browser-origin requests are denied. PLAYER's existing HTTP v1 API is unchanged.

GET /status advertises tonfeld-studio/1, capabilities and state. Wait for state.ready.
STUDIO_LOADING distinguishes startup/restoration from command readiness. BUSY
rejects overlapping operations; SESSION_CONFLICT rejects a stale expectedRevision.
The revision is a monotonically increasing workspace generation, so switching
sessions cannot accidentally make an old command valid against another session.

| Route | Request |
| --- | --- |
| GET /sessions | Saved review summaries |
| POST /sessions/create | title (optional), expectedRevision |
| POST /sessions/select | id, expectedRevision |
| POST /sessions/rename | title, expectedRevision |
| POST /open | path inside a granted root, expectedRevision |
| POST /seek | frameIndex or timeSec, expectedRevision |
| POST /transport | action: play or pause, expectedRevision; returns actual playback state |
| POST /range | startSec, endSec, expectedRevision |
| POST /notes/add | text, category, optional startSec/endSec, expectedRevision |
| POST /notes/update | id, optional text/category/status, expectedRevision |
| POST /notes/jump | id, expectedRevision; rejects earlier source versions |
| POST /export | optional startSec/endSec, expectedRevision; 202 jobId |
| POST /cancel | jobId; wait for cancelled in /status |
| GET /framewright/status | Bound project and registered source descriptors |
| POST /framewright/import | subject (input:ID / output:ID), expectedRevision |
| POST /framewright/export | expectedRevision |

Use the newest returned generation after a mutation. Notes have open/resolved/
archived statuses and general/picture/motion/audio/timing categories. Export
requires a confirmed still, has a maximum frame-aligned range of 30 seconds, and
returns PNG/WAV/MP4 plus a timing/source receipt. Only the latest export is kept
in in-memory session status; its files and retained project history remain on disk.
See the [technical media qualification](studio-prototype.md) for inherited timing,
codec, color and long-source limits.

## Framewright adapter

The checkpoint grant comes from the native picker or explicit launch argument
--framewright-project PATH. An agent cannot bind an arbitrary project through HTTP.
Imported source access is scoped to the selected pinned file, not its whole folder.
A later folder grant remains explicit.

The adapter uses the installed Framewright project library, its project lock,
validated load/retain/journal/save functions and one atomic project commit. It
does not overwrite frozen plans, create a parallel project database, complete
production tasks or publish anything. It rechecks source pins and exported file
hashes under that lock. A retry of the same packet is idempotent.

The review packet contains current-revision notes, ranges, source identity,
unperformed-analysis labels and verified export references. Earlier-version
notes remain in STUDIO and are counted separately rather than attached to the new
source. PNG, WAV, MP4, timing receipt and review packet become separate retained
artifacts when a matching export exists; a notes-only packet is also supported.
Its observation is technical/pending, bound to the exact source pin. Replacing the
source in Framewright makes the old dependency evidence stale. Sending a packet
does not assert that a person or model watched/listened to the source.

The default library is ~/.codex/skills/video-production-router/scripts/project.py.
TONFELD_FRAMEWRIGHT_PROJECT_CLI and TONFELD_PYTHON are trusted launch configuration,
not HTTP command fields. Missing/incompatible libraries and schema-1 projects
report an error; migration/installation is not automatic. The Python bridge is
unpacked beside app.asar for packaged execution. No external runtime is downloaded.

## Developer entrypoints and checks

- app/src/studio/workspace.js and store.js own durable review state.
- app/src/studio/window.js owns the integrated window and agent/UI command mapping.
- app/src/studio/framewright.js and framewright_bridge.py own the project adapter.
- app/src/studio-prototype retains the qualified media engine and shared view.
  Its standalone historical entry remains available; it has no durable-workspace UI.
- app/src/main/main.js registers both schemes once, opens STUDIO lazily and waits
  for its save/close before application shutdown. The STUDIO partition has its
  own permission/protocol handlers, preserving PLAYER and internal YT behavior.

From app/:

    npm ci
    npm run check
    npm audit --audit-level=high
    npm run test:studio:framewright
    npm run test:studio:media
    npm run test:studio:workspace
    npm run pack:studio:preview
    npm run test:studio:preview
    npm run pack

The opt-in native/Framewright commands use generated media, isolated profiles and
disposable projects. They fail on missing prerequisites. The packaged preview
check restarts a real .app process and tests interrupted-export recovery.
Do not install dependencies while a packaging task is reading node_modules.

Qualification artifacts are private under .tmp/studio-workspace-qualification and
.tmp/studio-preview-qualification. No owner media/project was used for these tests.
Full-film coverage tracking, calibrated color/HDR, transcription and browser
capture remain later blocks. The separately authorised manual A/B extension is
documented in studio-ab.md; it does not assert automated quality or film approval.

## FW-LOCAL-4 source-only branch

The agreed `tonfeld-selections/1` adapter adds a bounded, explicitly chosen local collection and source-pinned photo/video choices to this same store/view. See [contract](fw-local-4-selection-contract.md) and implementation/independent checks (private QA). It is isolated on `codex/fw-local-4-20261212`; no new public build or independent acceptance, and no change to the frozen MEDIA-3 candidate/procedure.

FW accepted the retained source and explicit importer scope on 12 December 2026. Private Preview 0.20.0 and FW checks (private QA) supersede the earlier pending source status. The Preview awaits independent acceptance.
