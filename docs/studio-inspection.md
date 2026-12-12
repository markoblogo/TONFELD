# STUDIO inspection-pack/1 — FW-LOCAL-3

Private Preview development; FW accepted the retained cumulative scope on0.18.2,
12December2026. Approval and evidence limits (private QA).
Public release is separate.
This additive operation uses the current selected source, granted file/folder, live job,
loopback Bearer authentication and workspace generation. No parallel queue or new project DB.

## Frozen specimen and registration rules (before adapter extension)

`tonfeld-inspection/1` is a standalone manifest at `manifest.json` under its export root.
The following structural specimen uses placeholders, not qualification evidence:

```json
{
  "schema": "tonfeld-inspection/1",
  "inspectionId": "SHA256_OF_CANONICAL_SELECTION",
  "source": {
    "subject": "output:v2", "materialId": "FILE_ID", "sha256": "FULL_SOURCE_SHA256",
    "file": "/granted/video.mp4", "name": "video.mp4", "origin": 0,
    "duration": 120, "video": { "width": 1280, "height": 720, "timeBase": "1/15360" }
  },
  "timesSec": [112.7, 112.71],
  "requests": [
    { "requestIndex": 0, "subject": "output:v2", "materialRevision": "FULL_SOURCE_SHA256", "requestedTimeSec": 112.7, "frameIndex": 3381,
      "sourcePts": 1731072, "timeBase": "1/15360", "normalizedTimeSec": 112.7,
      "file": "frame-003381.png", "sheet": "sheet-01.png", "cell": 0 },
    { "requestIndex": 1, "subject": "output:v2", "materialRevision": "FULL_SOURCE_SHA256", "requestedTimeSec": 112.71, "frameIndex": 3381,
      "sourcePts": 1731072, "timeBase": "1/15360", "normalizedTimeSec": 112.7,
      "file": "frame-003381.png", "sheet": "sheet-01.png", "cell": 1 }
  ],
  "files": [
    { "role": "frame-003381", "path": "frame-003381.png", "width": 1280, "height": 720, "sha256": "FULL_PNG_SHA256", "bytes": 123 },
    { "role": "sheet-01", "path": "sheet-01.png", "width": 1344, "height": 240, "sha256": "FULL_SHEET_SHA256", "bytes": 123 }
  ],
  "coverage": "sampled-frames", "continuousViewing": false, "audioObserved": false
}
```

No image files contain credentials or connection data. File paths in `files` are relative
single PNG names below this root; symlinks, traversal, missing files and changed hashes
are refused before registration. Manifest hash is reported by the job (self-hashing is
not possible). PNGs are full decoded source geometry; sheets preserve aspect ratio and
place source name/hash, actual time and frameIndex outside the image. One cell per
request, including duplicates; up to 16 cells/page and three pages.

Registration uses the existing installed FW schema-2 library under one lock, checks the
exact source pin/bytes and every output before any project save, retains the manifest
and each unique PNG as artifacts, appends one `technical/pending` observation depending
on the source subject, then rechecks the source and atomically saves. Identity is
`tonfeld-inspection:<inspectionId>:<role>`; retries cannot duplicate artifacts/journal.
No global FW schema, frozen plan, creative/listening result or review/1–2 semantics change.

## Agent API

`GET /status` advertises `inspection-pack/1`. Wait for `state.ready === true`,
`state.busy === false` and an explicitly selected retained source. Use the existing
GUI grant/Framewright connection or trusted launch arguments; HTTP creates no grants.
Read `studio/connection.json` privately; never forward its token with a packet.

`POST /inspection` (202):

```json
{ "expectedRevision": 42, "expectedMaterialRevision": "FULL_SOURCE_SHA256", "timesSec": [112.7, 113, 113.5, 114, 114.5, 115, 115.5, 116] }
```

Returns `{jobId, phase: "accepted", inspectionId}`. Poll `/status`, requiring the
same job ID. Only `complete` exposes a ready directory, manifest/receipt, its SHA-256
and actual `metrics: {elapsedMs, fileCount, bytes, reused}`. An invalid list (empty,
over 48, non-finite/non-number, before the first valid normalized time, or at/after
duration) fails in full. `expectedRevision` is the global workspace generation;
`expectedMaterialRevision` must equal the selected source's complete SHA-256.
No confirmed UI still is needed; no playback seek or position change is performed.
For A/B the operation samples the **active side's own timeline**, with its source pin.
It does not interpret times as the common A timeline or infer correspondence.

`POST /cancel {jobId}` cancels the existing live job. The accepted intent is durable;
a dead writer recovers it as `interrupted`, without ready files. Ordinary Quit owns
only live engine jobs, preserving historical records. A successful retry verifies
the source and complete outputs before reusing a content-addressed directory.
The ordered normalized list, exact source identity/hash/subject and schema determine
the logical identity; session ID, job ID and timestamps do not.

`POST /inspection/framewright {expectedRevision}` (200) registers the current complete
inspection in the already connected checkpoint. It refuses a different active source,
changed pin, changed/missing PNG, modified manifest, traversal and symlinks. Result:
`{packetId, artifactIds, observationId?, unchanged, packetPath, packetSha256}`.
`POST /framewright/export` retains its existing review/1–2 behavior; it never packages
inspection images as a range export. The GUI's existing export status/reveal controls
can reveal the ready folder; no new inspection navigation section is introduced.

Agent convenience (Node >=22.12; reads the private connection but prints no token):

```sh
node app/scripts/request-studio-inspection.js /absolute/private-profile/studio/connection.json '[112.7,113,113.5,114,114.5,115,115.5,116]' --exchange
```

After preparation, pass the sheet and selected full-resolution PNG paths to a real
visual tool, then record observations through the existing FW journal. Export,
visual consumption and a quality decision remain three distinct events. No tool
automatically records that an agent watched or listened.

## Runtime and qualification boundary

Private 0.18.0 bundles FFmpeg/ffprobe and uses a native Mac contact-sheet helper;
inspection needs no external Homebrew/Python/Pillow installation. The older Python
sheet helper remains an explicit compatibility override via
`TONFELD_INSPECTION_PYTHON`; it is not the Mac default. The separate Framewright
adapter still uses the installed FW project library and Python (normally
`/usr/bin/python3`), as described in studio.md. See media-runtime.md for runtime,
platform and source/license boundaries. Missing/invalid tools fail visibly;
partial outputs are not complete.

Initial qualification covers local H.264 SDR MP4, 1280×720 landscape under five minutes
and a short 720×1280 portrait. VFR has a numbered fixture with origin=2 seconds and
known timestamps. Other codecs, MOV variants/rotation, 4K, HDR and color workflows
remain unqualified. Full PNG geometry is preserved; thumbnail cells fit inside 320×180
without stretching/cropping, on sheets of four columns and at most four rows.
The operation does not observe audio or continuous movement and does not detect defects.

The developer report and independent FW acceptance are separate. FW's five acceptance
groups (real files, timestamps, integrity, lifecycle/exchange, real visual consumption)
must remain explicit; untested cases cannot be relabelled PASS.

Developer evidence: 0.15.0 qualification (private QA).
It records 27 real-source PNG pixel comparisons, numbered VFR/origin/limits,
tamper/refusal and source loss before promotion, native packaged restart/crash tests,
PLAYER continuity and retained review/1–2 compatibility. Subsequent FW retained-scope
acceptance is recorded above; its cumulative evidence and fresh repeats stay distinct.
Technical acceptance does not assert creative judgment or continuous visual consumption.


### MEDIA-1 environment retest — 11 December 2026

Private 0.17.0 packaged inspection/recovery/FW tests also pass with Homebrew
Python 3.15.3 and Pillow 13.0.0 after the media-core dependency installation.
The earlier Python 3.14/Pillow 12.0.0 qualification remains historical.
See `docs/local-media.md` and the MEDIA-1 smoke-test entry for current scope.

### Cumulative FW acceptance after 0.14.0

The owner requested independent testing of **all changes after the last FW
approval**, not inspection alone. Private 0.18.0 is the candidate for accumulated
0.15 inspection, 0.16 one-window/shared controls, 0.17 direct audio/video/GIF opening
and 0.18 bundled runtime/physical-resolution output. The original five inspection
acceptance groups remain required within that larger pass. See
the full FW handoff (private QA).
