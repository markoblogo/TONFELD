# Local media / MEDIA-1 + MEDIA-2 — private Preview 0.18.0

The owner authorised the first implementation slice of the unified media roadmap:
qualify a playback core, then open a standalone audio/video/GIF file from Finder in
one native TONFELD window without adding its parent folder to the music library.
This document describes the bounded private Mac implementation, not public 0.12.0.

## Current PLAYER preview

Media, favorites and Mac playback commands in 0.26.1 (private QA)
extend the saved queue. Direct files may also be retained by explicit Media
imports or favorites. Clearing recent files removes history references only.

Queue, recent files and playlists in 0.25.1 (private QA)
supersede the transient queue below. The private profile now retains exact file
paths and stat signatures for items referenced by the queue, playlists or recent
history. Opening a file still grants no parent folder. Only the main process
resolves saved paths. Runtime stream tokens expire when the file is unloaded.

## Original MEDIA-1 / MEDIA-2 use

1. Start the private preview. Choose **File → Open File…** or **Cmd+O**, then select
   audio, video or GIF. Multiple selected files form a transient playback queue.
2. From Finder, use **Open With → Other…** and select the preview app (enable “All Applications” in the picker if needed). The equivalent
   qualification command is `open -a '/path/TONFELD STUDIO Preview.app' '/path/file'`.
   Do not select “Always Open With” during this private qualification.
3. Audio uses the compact PLAYER. Video/GIF appears below the same controls in the
   same resizable native window. Use the existing pause, seek and volume controls;
   fullscreen uses the frame's ⛶ control or a double click.
4. Radio, YouTube and STUDIO stay in the shared mode selector. Opening a file pauses
   the previous foreground source and any running STUDIO continuous preview. A live
   or pending recording must be saved/discarded first. Merely switching to STUDIO
   retains the previously accepted independent transport behavior.

No folder scan, media copy, persistent queue/history or default-app reassignment
happens on file opening. The folder ADD and saved music library remain separate
existing actions. File → Close keeps the existing native window-close semantics;
normal Quit stops media and closes the native engine.

## Contract

`file_media.js` validates native picker/Finder paths as nonempty regular files with
an allowed extension, resolves symlinks to the canonical target and grants
random IDs for those exact files. Entries are session-only, deduplicated by path
and capped at 128. A bad batch is refused before replacing playback. Early
`open-file` AppleEvents wait for renderer readiness; CLI/second-instance events are
serialized through the same queue. No renderer/HTTP arbitrary-path open API exists.

The local player transport is reused with a separate ephemeral catalog, `roots:[]`.
Saved collection files, selected library track and existing public commands keep
their meaning. Root sender/revision guards apply to file state and frame acks.

- Native candidate: pinned MIT N-API donor → main-process `NativeMedia` → checked
  file descriptor → bundled libmpv → viewport-sized software RGBA surface → root canvas.
  One frame is in flight; no new native video window. Config/scripts/sidecar loading
  and external references are disabled. Renderer sandbox stays enabled.
- Electron fallback: the existing secure `ytmamp-media:` scheme streams only granted
  files with range/HEAD/abort support and a fresh file identity/size/mtime signature. Finder last-used xattrs do not revoke a grant; exact evidence remains hash-bound in STUDIO. No arbitrary URL,
  directory traversal, unknown token or identity/size/mtime mismatch is accepted.
- GIF: same checked scheme → bounded ImageDecoder → explicit one-cycle timeline.
  Source delays and repeat count are used; GIF is silent. Animation pause and seek
  are real timeline operations. Limits: 32 MiB, 4096² canvas, 2000 frames, 24-hour cycle.
- Ordinary playback never runs a full hash or all-frame probe. Exact evidence,
  hashes, notes and FW exports continue to use the accepted STUDIO engine.

## Native build and limits

See donors and licenses (private QA).
`npm ci`; `npm run build:media`; `npm run pack:studio:preview`.
The N-API binary is outside asar and ad-hoc signed with the package. The Mac arm64 package bundles
libmpv, FFmpeg/ffprobe and their linked libraries. Native contact sheets need no Python.
See [runtime, corresponding sources and build requirements](media-runtime.md).
VLC is installed and inspected but not integrated. A missing/unloadable addon falls
back to Electron's confirmed formats. Decoder failure is shown to the user.

The extension allowlist is not a universal codec guarantee. File selection supports
mp3/wav/flac/m4a/aac/ogg/opus/aiff/aif, mp4/m4v/mov/mkv/webm/avi/ts/mts/m2ts and gif.
Tested codecs and observed results are recorded in the accompanying JSON matrix.
Native display follows the physical viewport, up to source resolution; full-HD and
4K buffers are qualified. GPU, sustained 4K playback, HDR/color accuracy, older Macs,
Windows/Linux native integration and default-app readiness remain later gates.

## Verification

- `node --test test/file_media.test.js test/gif_timeline.test.js`: exact-file grants,
  range reads, changed-file refusal, serialized readiness, invalid batches, GIF timing.
- `./node_modules/.bin/electron scripts/qualify-media-core.js`: actual Chromium codec subset and GIF decoder.
- `node scripts/qualify-native-media.js`: actual installed libmpv decode, frame pixels,
  duration, time advancement, settled pause and seek over the generated matrix.
- `./node_modules/.bin/electron scripts/smoke-file-media.js`: one real root window, early/warm file events,
  native menu picker, transport, GIF pixel pause/seek/loop, isolated profile and no folder.
- `node scripts/qualify-file-package.js`: actual packaged Mac LaunchServices cold/warm
  delivery, one PID/window, Unicode path, fullscreen, source round-trip, ordinary Quit.
- Required `npm ci`, `npm run check`, audit at high, public package build; private
  package + STUDIO workspace/export/recovery/inspection/FW regression recorded separately.

Finder qualification keeps its test profile under `/private/tmp/tonfeld-file-profiles`,
outside protected Documents. A profile placed in Documents can block on macOS privacy
access before the media engine starts; that is not the normal application data path.

All verification profiles, generated clips and disposable FW projects are isolated.
Generated output is evidence of execution, not owner visual/listening acceptance or
independent FW approval. Public release and OS defaults still need separate decisions.

## MEDIA-3 candidate0.19.0

The isolated PLAYER and STUDIO preloads resolve only OS-backed File objects with Electron webUtils; neither renderer receives an arbitrary path-opening API. Window drops and macOS open-file/Dock delivery enter the same main-process serial queue. OS bursts coalesce for40ms. Up to128 supported files are accepted in received order; repeated paths receive fresh grants and move into the newly opened batch. Other temporary entries remain until app restart. An invalid batch is refused before replacing playback; no parent folder is registered.

The main-only `tonfeld-media-reference/1` gives source path, grant ID, stat version, current seconds and play/pause/seek/video capabilities. The ID is temporary, and `versionKind: stat` is a change detector, **not** a cryptographic evidence pin. Review/export operations retain their existing full hash/index/PTS contracts. Automatically connecting ordinary playback to a review workspace is later work.

The active source is checked every2s. Missing/replaced/unreadable files pause and unload the decoder/URL, retain the position and show a nonmodal action message. Reconnecting a volume does not resume automatically; reopen explicitly. Suspend pauses; resume validates the source and seeks to the saved time while staying paused. Engine revisions reject stale controls and accept a newer unload.

Software RGBA rendering allocates one JS-owned native frame, then presents a typed-array view of the IPC-owned buffer with its original offset. This removes two application-level pixel copies; IPC/canvas copies remain. No shared GPU texture path or HDR claim is introduced. See candidate evidence and limits (private QA).
