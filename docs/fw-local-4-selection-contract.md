# FW-LOCAL-4 — selection handoff, agreed contract

Status: **FORMAT AGREED with FW (variant A); implementation is not yet independently accepted.**
12 December 2026. Branch `codex/fw-local-4-20261212`; base1175bd4 is the exact318-file source snapshot from verified0.19.0. MEDIA-3 acceptance is paused, with no new verdict. No0.19.0 package/build/profile/acceptance procedure changes. No FW code, Applications installation, push, publication, paid calls, YTM or personal-directory indexing.

## Bounded result

Explicitly choose one local folder → filter photos/videos by name, manual labels, type and known duration → group byte-identical SHA-256 duplicates without deletion → choose one exact local occurrence → preview in the existing STUDIO view → confirm a video frame → mark in/out → export one or more choices as versioned JSON. Static images have no invented duration, FPS, origin, frame index or in/out.

## Existing seams: short audit

- `studio-prototype/session.js`: full streamed digest, root grant, source signature check, indexed source PTS, confirmed-still seek. Current material ID is path-derived: keep it unchanged for existing contracts; add content-based IDs only for this feature.
- `studio-prototype/media.js`: bounded ffprobe metadata and exact frame table, including VFR/origin; two-hour/4096×2160/200000-frame/HDR restrictions remain on exact video operations. Do not copy these constraints onto ordinary PLAYER.
- `studio/store.js`: one locked/atomic `library.json`; session records already survive restart. Additive optional collection/selection fields belong here, with additive validation and the same writer. No second catalog DB and no duplicate frame table persisted.
- `studio/workspace.js`: one selected engine, source validation and confirmed frame, saved versions/notes. Reuse its view/transport for video. Photo preview is a still in that same view, with transport disabled; no second player.
- `studio/inspection.js` + `inspection_workspace.js`: reuse existing sampled-frame preparation, integrity verification and native sheet helper. Do not alter `tonfeld-inspection/1`, review/1, review/2, existing job/registration meanings, or FW adapter.

## Agreed JSON

Schema: `tonfeld-selections/1`. Source identity is `sha256:<full SHA-256>`, not a path, scan ordinal, mtime or display name. One source row per content hash; all local occurrences stay distinct and visible in the local catalog. No source deletion/deduplication on disk.

A video choice contains integer **original source PTS** with an explicit rational `timeBase` and bounds `[in,out)`. The selection explicitly repeats `streamIndex`, checked against its source. Zero-based `inFrame` / `outFrameExclusive` allow the same exact frame to be reached without decimal rounding. Last-frame out is allowed only if its end is established by the existing frame table; unknown or nonrepresentable end refuses export. Display seconds/SMPTE are derived views, not authoritative selection identity. A known timeline origin may be carried as a rational number of seconds; missing origin stays unknown. No forced24/30fps or CFR assumption.

An image choice has `kind:image` and a source ID only. No temporal fields are permitted.

`selectionId` hashes schema, exact source hash, media kind, selected video stream and PTS/frame bounds. It is stable across restart, repeat export and path/display-name changes. `packetId` hashes the canonical portable body: schema, sorted source rows and sorted unique choices including sorted manual labels. Reordering the same set does not create duplicates. No timestamps, paths or ephemeral job/session IDs enter these identities. Canonical identity bytes use UTF-8 compact JSON with sorted ASCII object keys, safe integers only, NFC labels sorted by Unicode scalar value, sources sorted by sourceId and choices sorted by selectionId. The actual exported file also has its own SHA-256.

### Agreed local path resolution

**Agreed variant A: one JSON with an optional `local` member.** The portable body has no paths. The optional `local` member carries exact explicit source locators for local FW only; it is excluded from content identities and must be omitted for sharing. A receiver must validate the chosen path and SHA before use, not silently find another duplicate. The portable specimen deliberately omits this member and contains no personal paths. Locator identity/stat witness stays local, bound to the exact selected occurrence. Same-content inode replacement still requires explicit reauthorisation.

A receiver treats local locators as data, never as new filesystem permission. For transfer/sharing, omit `local` entirely by default. Local `bindings` carry selectionId/sourceId/locationId/path/root/witness; no automatic duplicate substitution. Different occurrences for one selection refuse with AMBIGUOUS_LOCAL_BINDING until the earlier saved choice is explicitly removed. No sidecar or FW receiver change is introduced.

A portable packet without a local binding is **UNRESOLVED**, not accepted proof that FW can open that material. The specimen illustrates structure, not executable media evidence; its hashes identify literal synthetic labels, not real PNG/MP4 bytes.

## Refusal / persistence rules

Recheck the selected occurrence before preview, exact seek and export. Missing/unmounted/unreadable/changed source refuses the operation with its existing pinned identity retained. Another duplicate must never be substituted automatically. Refresh may show a changed observation; it must not rewrite a saved choice to new bytes. Explicit reauthorisation creates a new pin; old choices remain stale/history. Ignore symlinks/out-of-root paths; only the chosen folder scope is granted.

Manual labels, selected occurrence and saved choices persist through the existing atomic store; no existing session/note/history fields are rewritten. Only explicitly selected synthetic test folders are scanned during development. Unknown durations are not coerced to0; images do not satisfy video-duration filters.

## Minimal verification after format agreement

1. Synthetic PNG/JPEG/video and exact-byte copies: grouping, labels/name/type/duration filters, no writes/deletions in source folder.
2. Replace/move/unmount selected occurrence while identical copy remains: refuse, no substitution, explicit reauthorisation only.
3. Restart: identical source/selection/packet IDs and same saved choices, unchanged older sessions/notes/history.
4. Numbered VFR video with nonzero origin: confirmed preview frame equals exported source PTS; out is exclusive; no fabricated image time; old inspection output remains valid.
5. Same set exported twice and after restart: identical portable IDs/body and same local binding bytes if unchanged; conflicting/tampered pins refused. No FW DB/code changes; FW can initially validate/read the sample independently.

No scene discovery, perceptual similarity, semantic models, automatic tags, personal folder scans, automatic installs or heavy packaging. No runtime/package version is bumped for this source-only implementation.

## Exact interoperable canonicalization

The JSON Schema is `specimens/tonfeld-selections-1.schema.json`; it describes shape, not referential/media validation. The real path-free export is `specimens/fw-local-4-selections-v1.generated.json`. The earlier `.proposed.json` specimen remains the original agreed illustrative example.

1. Input text is Unicode scalar values only (no lone surrogates); reject duplicate object keys. All contract object keys are ASCII, sorted by ascending codepoint. Arrays retain their specified order. No floating numbers, exponents, NaN or Infinity: signed base-10 integers within ±9007199254740991, negative zero encoded as `0`.
2. Encode JSON without spaces. Strings use double quotes; escape quote/backslash, U+0008/0009/000A/000C/000D as `\b`/`\t`/`\n`/`\f`/`\r`, remaining U+0000–001F as lowercase `\u00xx`. Leave all other Unicode characters literal, including slash, U+2028/2029 and astral scalars. Encode UTF-8, no BOM. Do not normalize paths or arbitrary strings during hashing.
3. Manual labels are trimmed with ECMAScript String.trim whitespace rules, then NFC-normalized and deduplicated; sort by Unicode scalar value (equivalently valid UTF-8 byte order). Max32 input labels, max80 UTF-16 code units each, no control U+0000–001F or empty label. Hash receivers validate already-exported labels without re-trimming. Source rows sort by sourceId, unique choices and optional local bindings by selectionId (all ASCII).
4. `selectionId = "sha256:" + lowercase_hex(SHA256(canonical({schema:"tonfeld-selections/1", ...choiceWithoutLabelsAndSelectionId})))`. Image core is only kind/sourceId. Video core includes kind/sourceId/streamIndex/time/frames. Labels never change selectionId.
5. `packetId = "sha256:" + lowercase_hex(SHA256(canonical({schema,sources,selections})))`. Exclude packetId and the entire local member. File bytes are canonical(full packet) plus exactly one LF byte; file SHA-256 covers that LF and optional local member.

Independent Python stdlib implementation: `scripts/verify-selection-packet.py`. Run it against the generated export; it checks hashes, ordering, references and range relationships, but does not open files or replace the JSON Schema/full source validation. Known nonzero origin converts as `displaySeconds = originalPTS × numerator(timeBase) / denominator(timeBase) − originSeconds`; `[2100,2300)` at1/1000 with origin2 is `[0.1,0.3)` seconds. Integer PTS remain authoritative.

`sourceId` is the prefix plus SHA-256 of exact file bytes, without JSON encoding. Local-only `locationId` uses the same canonical hash function on `{root,path,witness,sha256}`, where root/path are the stored exact real paths and witness contains dev/ino/size/mtimeNs as decimal strings. Root dev/ino is additionally retained internally and checked; it is not part of the portable packet. Location IDs differ by occurrence; changing them never silently rebinds a saved selection.
