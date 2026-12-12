# STUDIO technical prototype

Historical technical qualification. The integrated review workspace is documented
in [STUDIO reviews](studio.md); the original standalone prototype remains available.

Local Mac qualification: 11 December 2026. Unreleased development work on
codex/studio-prototype-20261210. The public PLAYER release remains 0.12.0.

## Run

From app/:

    npm ci
    npm run studio:prototype

Or open app/studio-dist/mac-arm64/TONFELD STUDIO Prototype.app after:

    npm run pack:studio

The standalone app has its own identifier and profile: TONFELD Studio Prototype
under the system application-support directory. It does not open the PLAYER
profile. The prototype is ad-hoc signed for local testing, not notarized.
FFmpeg/ffprobe are external; the current Mac uses /opt/homebrew/bin/ffmpeg and
/opt/homebrew/bin/ffprobe. TONFELD_FFMPEG / TONFELD_FFPROBE override those paths.

Choose Open video, grant a media folder, then select a file inside it.
CLI users may explicitly grant a folder and output location:

    npm run studio:prototype -- --root /path/to/media --output /path/to/exports

The optional --profile path is for isolated test runs. Source files remain in
their folders. Each export creates a new directory containing frame.png,
range.wav, range.mp4 and receipt.json.

## What is implemented

- An isolated sandboxed Electron window and a token-protected loopback API.
- Source identity and SHA-256 revision, explicit folder containment, range reads,
  source-change and unavailable-source errors.
- Real Mediabunny/WebCodecs decode with a metadata-only presentation-order index
  checked against the ffprobe frame table. Precise paused-frame presentation;
  ordinary continuous audiovisual preview uses the browser media element.
- PNG at the selected source frame, stereo 48 kHz PCM WAV and re-encoded MP4 for
  a frame-aligned range, with a common source timeline and original audio offsets.
- One heavy operation per session, progress, real process cancellation, staged
  partial results, final decode/frame-count/duration checks and atomic promotion.

Frame numbers are zero-based. Time lookup selects the frame at or before the
requested time. Range In selects its containing frame; Out is the next boundary
at or after the requested time and is exclusive. The actual aligned interval
must be at most 30 seconds. Receipt data distinguish requested and actual times,
original stream timebase/PTS, file revision, selected stream indices, generated
output hashes, tool version and validation results.

Video without source audio gets an explicitly labelled silence track for aligned
WAV/MP4 output. This never establishes listening or model audio analysis.

## Agent API

The private profile contains connection.json with the current URL and token;
the file is mode 0600 in a mode-0700 directory and is removed on normal close.
Never commit or share it. Every HTTP route requires Authorization: Bearer TOKEN.
Browser-origin requests are denied. No arbitrary command/executable endpoint exists.

| Route | Request / result |
| --- | --- |
| GET /status | API identifier, capabilities, root requirement, session and latest job |
| POST /open | JSON path inside the launch/picker-granted root; returns only after confirmed initial decode |
| POST /seek | frameIndex or timeSec and expectedRevision; returns after exact presentation |
| POST /export | startSec, endSec, expectedRevision; 202 with jobId |
| POST /cancel | jobId; wait for cancelled in /status before considering the process stopped |

Use the session revision returned by open/seek for subsequent mutating requests.
BUSY and SESSION_CONFLICT reject overlapping/stale commands. A failed operation
is an error, not a confirmed new frame. Exports progress through accepted,
frame, audio, video, validating, committing and complete, or failed/cancelled.
Poll /status for completion. This prototype keeps only the latest job in memory.

Folder grants can only come from launch arguments or the native picker.
The media scheme resolves registered IDs, never a renderer-supplied filesystem path.
The renderer has no Node integration or exposed general filesystem API.

## Qualification and repeatable checks

    npm run check
    npm audit --audit-level=high
    npm run test:studio:media
    npm run test:studio:desktop
    node_modules/.bin/electron scripts/qualify-studio-long.js
    npm run pack:studio
    node scripts/qualify-studio-package.js
    npm run pack
    npm run test:desktop

The media and desktop qualification commands require the configured FFmpeg tools.
They use generated sources and separate profiles, fail on absent prerequisites,
and are separate from the ordinary Node test suite.

Evidence:

- .tmp/studio-qualification/qualification.json and studio-prototype.png:
  five 1080p cases and native preview/control/failure checks.
- .tmp/studio-long/qualification.json: 20-minute 320x180 source, late exact seek,
  overlapping commands and a late range export.
- .tmp/studio-qualification/packaged-qualification.json: actual packaged Mac app.
- Retained qualification summary (private QA).

On Apple M4 / 16 GiB, the five short 1080p cases passed exact PTS/index checks,
pixel-identical FFmpeg PNG/source comparisons and WAV timing. Browser-decoded
stills were compared against those PNGs with an explicit RGB tolerance for
tagged BT.709 sources: mean absolute channel error <=3/255 and at most 3% of
channels differing by more than 16/255. Observed mean was approximately 1.75/255.
This is a technical fixture comparison, not calibrated display/color approval.

Untagged video showed a substantial browser/FFmpeg color interpretation difference.
It is marked unknown-preview-color and visibly warned; its color fidelity is
unqualified. Tagged SDR is the initial working scope; HDR is rejected when
identified. Codec support is runtime-dependent; only the recorded H.264 MP4/MOV
cases are qualified.

The maximum sampled sum of Electron process working sets in the short-source
run was about 507 MiB. This may count shared pages more than once, excludes
external FFmpeg processes and is not a continuous peak/RSS budget measurement.
The long-source open was about 8.8 seconds and its final-frame seek about 46 ms
in that run. It was lower resolution; long 1080p/4K performance is unqualified.

## Boundaries for the next STUDIO pass

The prototype has no durable session restoration, notes, Framewright adapter,
SDK compatibility promise, A/B or publication-quality color pipeline.
It supports videos for this test slice; standalone audio/image workflows remain
for STUDIO. Metadata inspection currently decodes the complete source through
ffprobe; late PNG/range exports can also decode from the beginning. Replace this
with a qualified packet index and bounded accurate-seek strategy before claiming
scalable long/high-resolution workflows.

The next coherent product pass can reuse this service boundary for a separate
STUDIO window with durable source/version references, session restore, simple
revision-bound notes and a Framewright review-packet round trip. Keep the compact
PLAYER transport and profile independent. A/B belongs to the following pass.

Mediabunny is pinned at 1.66.7 and unmodified. Its MPL license and exact installed
covered source accompany both packaging configurations under Resources/licenses.
See app/licenses/MEDIABUNNY.md. No FFmpeg binary is redistributed.
