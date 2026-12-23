# TONFELD 0.46.0 release checklist

RC-G.1 supersedes RC-G. It relocates Python configuration, excludes Python bytecode and removes local debug paths from four native modules. Use the RC-G.1 checksums even though the app version stays at 620. Repeat acceptance on these exact files before staging.

Framewright checked the RC-D runtime with 3,991 files, three app signatures and icons, both MCP inventories, Photo PNG export, Film8 export and identical MP4 after restore. Local TV decoded 42 of 42 frames with a permission warning. The silent fixture cannot establish audible output. RC-F changes the installer around the same payload. Local copy tests upgraded builds 616 and 618 to 620 and restored each baseline.

## Distribution

Keep the DMG, installer ZIP, three 613 source volumes, 616 addendum, 620 sources and SHA256SUMS together. The older archives supply shared dependencies. The 620 archive adds the project snapshot, runtime scripts, build metadata, installer scripts and notices. See the [build guide](../../rust/release/README.md).

1. Run `python3 -B rust/release/release_046.py verify /path/to/assets` against the exact eight files. Compare the manifest with [620.sha256](../../rust/release/620.sha256).
2. After approval, green CI and merge, use a clean checkout of main. Replace `verify` with `stage` to create a draft and download its assets for verification.
3. Run the native release workflow on main with the draft ID. Confirm the target commit before publication.
4. After publication check the tag, published workflow and anonymous downloads against the same manifest.

## Evidence from 0.46-F.1

Framewright verified 489 files, two preview signatures, six links and 20 Studio MCP tools. Photo retained a layer and exported a 768 × 768 PNG. Film8 at 80 persisted across restore. Both one-second 1080p30 exports have SHA-256 ed4ef9f306385b4ac28c5cb78b255b5910c9257440557e03d70b5d484f8a86e5.

Channel 03 manual playback and pause passed at 480p through nine seconds. Audio unverified. Automated start returned AbortError with zero frames. Keep that failure visible. Owner confirmed embedded YouTube playback with sound and channel switching. Netflix untested.

## Short acceptance on a Mac

Use Python 3.11+ and run `python3 -B rust/release/local_preview.py /path/to/package/payload.zip` from the reviewed checkout. This verifies the pinned archive and extracts a new private copy under /private/tmp. Record preparation time separately. Start each service cold from the printed path. Use a fresh HOME, a private short local TMPDIR and a separate TF_R6B_DATA directory on the test volume. Verify checksums, signatures and links before running tests. Preserve the existing deadlines. Keep the external-drive launch result separate from the local installation result. Remove only the temporary copy after all its processes exit.
