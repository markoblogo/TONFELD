# Release checklist · TONFELD 0.44.0

[Notes](v0.44.0.md) · [Pinned inputs](../../rust/release/616.sha256) · [Update and rollback](../updating.md#native-0440)

## Evidence for build 616

| Check | Observed result |
| --- | --- |
| RC-A | 89 binaries checked. Two applications and two MCP services. |
| RC-B | Isolated 613 → 616 → 613 swap. Six review sessions, copied libraries and project hashes retained. Relink required for copied video inputs. |
| RC-C | Read-only DMG matched the ZIP installer. Fresh test install, local UI checks, independent Framewright acceptance. |
| RC-D | Live upgrade from 613 on one Mac. Profile matched the backup before launch. Owner confirmed three retained sign-ins. Fresh MCP clients listed 11 Browser and 19 Studio tools. |

Framewright used a 1.2-second fixture. The 1080×1920 export at 30 fps had 36 frames. The audio marker differed by 0.042 ms. The restored MP4 matched byte for byte. Audio projects with one and 32 clips reopened with matching samples. This test did not cover prolonged use.

## Prepare and publish

1. Keep the six files in 616.sha256 together. Add an identical copy of that manifest named SHA256SUMS. The three 613 archives cover inherited dependencies. Use the 616 addendum for this application snapshot, patch and Canvas sources. Skia external sources are referenced by revision. Preserve notices.zip. A rebuilt installer requires a new review and hashes.
2. Run `python3 -B rust/release/release_044.py verify PATH_TO_ASSETS`. Review CI, including the native Mac build. The CI package is a fresh test build. Keep the reviewed installer bytes.
3. Only after merge and authorization, use a clean checkout of merged main and run `python3 -B rust/release/release_044.py stage PATH_TO_ASSETS`. This creates a draft and checks all seven GitHub assets. Do not push a manual tag.
4. Run the native release verification workflow on main with the draft ID. Confirm the target commit, source coverage, notes and checksums. Publish only after explicit approval.
5. Check the published workflow and test public downloads without credentials. Verify the release tag resolves to the intended merge commit. Check the latest-release link and record the results separately.

The legacy Electron publishing workflow must skip the native tag. Keep the historical 613 verifier for its original release.
