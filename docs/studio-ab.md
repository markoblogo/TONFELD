# STUDIO A/B and explicit note verification (unreleased)

FW independently accepted private Preview 0.14.0 on 11 December 2026:
**ACCEPTED FOR RETAINED SCOPE**, 15 groups PASS; FW-LOCAL-1 closed.
TF-STUDIO-001 remains closed. The next step is FW-LOCAL-2: apply the accepted
feature in a suitable existing correction cycle. A further feature block,
separate film and public release are not authorised by this acceptance.

Canonical approval and evidence are on the Work volume under
FramewrightStudio/records/tonfeld-studio-acceptance-20261211/acceptance-0.14.0/:
TONFELD-STUDIO-0.14.0-AB-FW-APPROVAL-2026-12-11.md and
TONFELD-STUDIO-0.14.0-AB-FW-ACCEPTANCE-2026-12-11.md. Local pointers, source hashes
and accepted artifact identity: acceptance record (private QA).

## Operator workflow

1. Connect the existing schema-2 Framewright project and Refresh its sources.
   Import A if you want to use its existing session/notes. Under A/B choose two
   distinct retained subjects, Reference A and New version B, then Use this pair.
   Each selection is bound to the exact SHA-256. A pair belongs to one session;
   choose New session for another pair so prior reviews are preserved.
2. Add reference notes on A under Notes if needed. Under A/B / Edit correspondence
   explicitly confirm the same edit and set offset seconds, where B = A + offset.
   The common timeline uses A's normalized source time (source PTS × time base
   minus container origin). Each file selects its own containing frame by time;
   equal frame numbers are never assumed. Switching pauses at a confirmed frame.
3. For a changed edit choose explicit sections. Each section maps A [start,end)
   to a B start with slope 1. No sections may overlap in either source. Gaps remain
   unmapped; a range note must fit wholly in one matched section. This is manual
   correspondence, not scene recognition, time stretching or an edit decision list.
4. Select an original A note and Go to counterpart in B. Enter Checked by,
   Fixed / Not fixed / Unclear, and a comment. Record check + A/B frames captures
   two exact-source PNGs and a receipt. The original note/version/status is not
   rewritten or automatically resolved. Evidence frames opens their private folder.
5. Send review under Framewright. A comparison uses tonfeld-review/2 with both
   pins and explicit decisions. Single-source sessions continue using review/1.
   Repeating an identical packet creates no duplicate artifacts or observations.

Without a confirmed match, A/B can show each source independently at its last
position. The strip stays unconfirmed/unmapped/out-of-range and no corresponding
frame or verification is asserted. Show corresponding frame rejects gaps and
out-of-range targets. No silent clamping to a supposedly matched frame occurs.

The selected pair, active side, common time/side positions, mapping, evidence and
checks persist. Restart restores paused. Missing/changed bytes never become the
saved version automatically; Check source files refreshes each side's availability.
A failed switch keeps the previous source and restores its view. Pinned file grants
do not become folder grants when creating another session. PLAYER remains independent.

## State and limits

The existing tonfeld-studio/1 library gains an optional comparison object; an old
session without it retains its previous behavior. No destructive migration is
performed. A comparison contains id, project, sources A/B (file, revision, summary,
startSec and subject/sha256 pin), mapping id/mode/offset/sections, activeSide,
sideTimes, commonTimeSec, per-side export history and append-only verifications.

There are at most 50 explicit sections and 100 checks per pair. Existing session,
note and 16 MiB library limits remain. A different pair requires another session.
Both retained source files must remain available, including the inactive side.

A verification contains an immutable noteSnapshot/noteHash and noteId, both pins,
mapping snapshot/id, source frame index/PTS/time base/time for A and B, mapped note
ranges, result, self-declared operator name, comment, timestamp and three evidence
file records. It is not authenticated identity or film approval. A changed question
or mapping makes prior checks visibly stale; they remain in history. New version
existence never produces a Fixed decision.

The evidence coverage is two point frames. A range is recorded as context, not a
claim that an operator/model watched the whole range or film. No listening or
creative acceptance is inferred. All FW observations remain technical/pending.

## Agent API additions

Use the existing private connection, bearer token, ready and expectedRevision
contract from studio.md. Never use PLAYER API v1 for comparison operations.

| POST route | Body besides expectedRevision |
| --- | --- |
| /comparison/create | aSubject, bSubject from the already granted FW project |
| /comparison/mapping | mode: unconfirmed / same-edit / segments; offsetSec; segments: [{aStart,aEnd,bStart}] |
| /comparison/switch | side: A / B; optional aTime requires a confirmed mapping |
| /comparison/seek | timeSec on common A timeline, requires a match |
| /comparison/note | id of an original A note; presents its counterpart on B |
| /comparison/verify | noteId, actor, result: fixed / not-fixed / unclear, comment; requires the exact counterpart still on B |
| /comparison/check | Refresh both pinned files' availability |

/status.state.comparison exposes the pair, mappingStatus, sourceErrors and
verifications with computed stale flags. A GUI-only comparison-reveal action
opens a verified evidence file; HTTP does not gain arbitrary file/project grants.

## Exchange extension: tonfeld-review/2

The root retains the review/1 fields for the active source (subject,
materialRevision, material, notes, range, files and unperformed-analysis labels).
An additional comparison holds id, activeSide, commonTimeSec, mapping,
pins {A:{subject,sha256}, B:{subject,sha256}}, materials {A,B}, referenceNotes bound
to A, and the explicit verifications. No old A note is attached to B's revision.

The packet is content addressed as before. Artifact IDs are
 tonfeld:<sessionUUID>:<packetHash16>:<role>.
Standard packet/frame/audio/video/receipt roles remain. Each check adds
v-<verificationUUID>-a, -b and -receipt. A packet with one check and no range export
therefore retains four artifacts (packet + two PNGs + receipt); with a current
range export it additionally retains its four standard files. Up to 305 artifacts
are bounded by 100 checks + optional export + packet. The 4 MiB packet limit remains.

The TONFELD-owned Python adapter accepts review/1 and review/2. Under one FW lock it
loads/validates the project, validates the exact current pins AND retained source
bytes for both A and B, checks every artifact hash, declares/retains files, appends
one technical/pending observation depending on both subjects, rechecks source
bytes and saves once. Changed inactive A is as invalid as changed active B. A
refused exchange does not partly register artifacts. An identical retry is a no-op.
No receiving FW library code or production checkpoint is changed for this block.

Evidence and outputs are local references, not cross-machine copies. Do not remove
profile files while a FW project retains them. The verification receipt is checked
against the immutable decision and the two frame records before exchange.

## Implementation and verification

- comparison.js: pure correspondence/range rules, note identity, position updates.
- comparison_workspace.js: pair activation, availability, note checks and evidence.
- workspace.js/store.js: compatible persistence, existing transport/export lifecycle.
- framewright_bridge.py: versioned two-pin validation over the existing FW library.
- shared renderer/window: A/B controls, GUI commands and authenticated API routes.

The temporary media engine is exposed to the bounded media protocol while a new
side decodes; saved state changes only after decode and save succeed. A failed
save restores the old view. Exact-frame requests temporarily disable background
throttling, restoring the prior policy when the request settles, so a hidden
window can acknowledge a drawn frame. Renderer isolation, sandbox, CSP, file-only
grants and loopback authentication remain enabled.

Relevant Electron API: https://www.electronjs.org/docs/latest/api/web-contents#contentssetbackgroundthrottlingallowed
UI reference: https://www.lazyweb.com/agentic-search/b2f2f415-9d71-4e6e-81f4-73925008c54d

Run npm run check; test:studio:framewright (v1 and v2); test:studio:workspace
(real UI, PLAYER, exact A/B pixels, offset/FPS/gaps, pin refusal and restoration);
pack:studio:preview then test:studio:preview (actual packaged app, restart, A/B and
ordinary Quit). Preserve the earlier interrupted/cancelled/complete/unavailable
close regressions. Use generated fixtures/private projects for these checks;
FW acceptance on the specified real media is recorded above; broader platform,
format, long-source and production/creative acceptance remain separate.
