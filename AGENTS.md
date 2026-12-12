# TONFELD agent guide

Release 0.27.0 integrates the player through 0.26.1 and FW-LOCAL-4. The owner selected local verification, publication, Mac installation and then independent Framewright testing. Preserve public profile identity and isolated previews. See docs/releases/v0.27.0.md. Earlier milestones below are historical.

## Start here

Read `README.md`, `docs/protocol.md`, `docs/integration-api.md`, and `app/package.json`. Keep app, extension, protocol, and installation docs consistent.

## Platform and next release direction (12 December2026)

Owner selected **Mac only / Apple Silicon arm64** for the whole project, personal
use and GitHub sharing. Windows/Linux/Intel are removed from active development,
CI/package/update targets and future roadmap. Keep historical assets/reports/data;
no destructive cleanup or cross-platform rewrites. Current runtime minimum27.2+
remains until independently rebuilt/qualified. See docs/cross-platform.md.
MEDIA-3 is implemented in candidate0.19.0: window/Dock file delivery, bounded OS-event grouping, main-only stat identity/time/capabilities, missing/changed/denied-source handling, paused sleep/resume and bounded startup diagnostics. See docs/testing/media3-0.19.0-2026-12-12.md. Local tests and owner warm drop checks are separate from new FW approval.
Next is the bounded Mac candidate acceptance slice;
then Mac candidate acceptance/retention/update checks and public Mac-only release.
Continue the unified roadmap after release. Do not publish before these gates or
mistake the accepted private0.18.2 archive for a newly qualified public package.
Keep release versions consistent and assign the new version to the reviewed candidate.
Before a post-approval private build, advance preview metadata; do not reuse0.18.2
for changed bytes or overwrite its accepted ZIP/evidence.

## Unified media-player direction

The owner selected one local audio/video product, ultimately usable as the Mac
default media app. The canonical dependency order is docs/roadmap/multi-source-player.md:
qualified playback core → direct file opening → complete transport/tracks/subtitles →
daily queue/history/library → Mac default-app readiness → tools for the same material →
online video/sources → recording → time-bound text → further platforms/extensions.
Do not split this into competing PLAYER/STUDIO product queues. Reuse accepted tools
through compatible adapters; preserve service isolation, old sessions/pins and APIs.
Ordinary playback must not wait for full evidence hashing/frame indexing. The owner subsequently authorised MEDIA-1: qualify/install the media core and
open ordinary audio/video/GIF from Finder or native Open File in one window without
registering a library folder. See docs/local-media.md and the pinned donor report.
The owner then authorised MEDIA-2: remove the 960×540 ceiling and bundle mpv.
Private 0.18.0 carries the complete Mac arm64 libmpv/FFmpeg runtime and native contact
sheets; see docs/media-runtime.md. Runtime binaries require macOS 27.2+.
System defaults remain unchanged. Existing 0.15/0.16 acceptance gates and the public-release boundary remain.

## Security invariants

- Bind HTTP and WebSocket services to loopback by default.
- Require `INTEGRATION_TOKEN` whenever `INTEGRATION_HOST` exposes the HTTP API beyond loopback.
- Never reflect arbitrary browser origins. Use the explicit OBS and cast origin allowlists.
- Keep bridge authentication enabled in production; `LOCAL_TRUST=true` is development-only.
- Keep Electron renderer isolation, sandboxing, navigation blocking, and CSP intact.
- Keep internal music in its own persistent partition with no page-exposed application API. Accept internal playback/capture reports only from that window's music main frame. Do not import external browser cookies or bypass account warnings. Preserve lazy loading and source-switch pause behavior.

## Verification

From `app/`, run:

```bash
npm ci
npm run check
npm audit --audit-level=high
npm run pack
```

Do not treat a package build as an interactive desktop or browser smoke test. Record those separately in `docs/smoke-test.md`.

## Release consistency

Before tagging, keep these versions equal:

- `app/package.json`
- `app/package-lock.json`
- `extension/manifest.json`

A tag starts Apple Silicon Mac DMG/ZIP, matching media sources and optional companion ZIP builds. Confirm the workflow and public release assets before calling a release complete.

## Rename compatibility

Keep the legacy application ID, profile, media scheme, bridge/API names and browser storage keys stable. The visible product is TONFELD. The approved TF monogram uses F rotated 180 degrees.

## STUDIO reviews (unreleased)

The owner authorised integrated STUDIO: a separate partition and independent
transport, durable sessions, version-bound notes and Framewright exchange.
Start with docs/studio.md; it owns the command/storage/verification contract.
The qualified media core remains in app/src/studio-prototype; durable state and
the adapter live in app/src/studio. Preserve PLAYER settings, transport and APIs.
Private preview builds have their own app identity/profile and are not public releases.

FW independently accepted Preview 0.14.0 on 11 December 2026: 15 groups PASS,
ACCEPTED FOR RETAINED SCOPE; FW-LOCAL-1 closed. TF-STUDIO-001 remains closed.
See docs/studio-ab.md and docs/research/studio-ab-fw-acceptance-2026-12-11.json.
The owner selected FW-LOCAL-3: exact sampled inspection PNGs/contact sheets and
source-pinned idempotent FW exchange, up to 48 explicit times. See docs/studio-inspection.md.
Private 0.15.0 implements this bounded block; FW accepted the retained cumulative
scope on private 0.18.2 on 12 December 2026 (see the current gate below).
The owner then selected UX-1: PLAYER at normal startup; LOCAL / YT MUSIC / RADIO /
STUDIO as modes of one native window, preserving isolated transports and partitions.
Private 0.16.0 uses a WebContentsView and shared literal PLAYER components. This
supersedes the earlier separate-window UX. See docs/studio-ux.md; technical FW
acceptance and visual owner acceptance remain separate.
No separate film is selected. The next Mac slice and release sequence are defined above; broader features remain in the unified roadmap.
Preserve review/1, saved sessions and all locally retained evidence dependencies;
never infer Fixed or creative/listening approval from a new version or test PASS.
Keep restored historical jobs separate from live engine jobs.

## FW cumulative 0.18 gate

FW returned FIX AND RETEST for 0.18.0: 24 PASS, 9 PARTIAL, 1 FAIL, 1 BLOCKED,
1 NOT_TESTED. FW-018-001: MP4/GIF expands PLAYER below the display work area.
Private 0.18.1 supplied the scoped window-geometry fix; the historical FW result
is retained at docs/research/studio-fw-0.18.0-results-2026-12-11.json.

Local completion now targets private 0.18.2: native UHD testing found Escape could
leave PLAYER fullscreen (FW-018-002), fixed with explicit main-window key handling.
Same-command native proof is FIX_PROVEN; both exact ZIPs passed 13-start lifecycle
and 120-second autosave soak. L-08 is now locally closed: the QA setup incident
changed only window position (555,420) to (152,392). The exact original settings
were recovered against the pre-incident SHA-256 and atomically restored. A fresh
data-only profile test preserved all 10 session records/13 notes, collections and
queues through two normal Quits/restart; all 21 original hashes match again.
FW independently accepted the retained 0.15–0.18 scope on private 0.18.2 on
12 December 2026: ACCEPTED FOR RETAINED SCOPE. The 36 PASS cumulative matrix
is not 36 new independent executions. Canonical decision and exact ZIP hashes:
docs/testing/fw-approval-0.18.2-2026-12-12.md. Keep all earlier evidence.
One post-crash black PLAYER/startup-loader observation remains INCONCLUSIVE:
ordinary same-profile restart and the native scenario passed; cause unconfirmed.
Do not mark it Fixed or begin an unsolicited investigation; retain load/PID evidence
if it recurs. Inspection send after replacement by a range job was NOT_COUNTED.
Earlier uninventoried development-profile history remains UNKNOWN; do not claim
retrospective proof outside the named inventory. See
docs/testing/fw-l08-closeout-0.18.2-2026-12-11.md and its research JSON.
Always verify app version/PID/explicit test userData before binding CUA; requesting
an absent app path can launch it with the default profile. The next Mac slice/release sequence is defined above.
