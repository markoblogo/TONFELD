# Build 635 distribution checklist

0.48.6 and 0.48.7 track acceptance and preparation. The tested application version is 0.48.5 (635).

## Evidence for the private build

Framewright verified the local test ZIP with SHA-256 `2f8564c8b086a7c361fb1f5da4f8b6a6e38a8508cc08be6bab6ad2ceb21c804a`. One synthetic half-second export passed audio and 15 frame checks. An altered export was detected. Local installation and rollback rehearsal used a customized baseline. Ten delivery checks were registered for the installed identity. After restarting the client both working chats negotiated Browser and both Studio connections and listed projects.

## Public distribution blocked

Seven files contain workstation paths. The local installer depends on a customized earlier installation. The license inventory lacks CPython, Electron MPV and yt-dlp notices and several dependency directories. Keep this DMG and its manifests private.

1. Use a clean checkout and the [build instructions](../../rust/release/README.md). Replace the package.py invocation with `bash rust/release/public-build.sh "$work" "$(uv python find 3.11.15)" "$work/yt-dlp_macos"` using absolute paths and a fresh output directory. Reserve a new build identifier before distributing changed bytes.
2. Collect matching notices and corresponding source archives using the [626 procedure](native-0470.md) as a reference. Reconcile actual dependencies and hashes. Run `python3 -B rust/release/public048.py RUNTIME.zip` on the inner ZIP after adding notices. This checks paths, metadata and presence of notices only.
3. Build DMG and installer ZIP with the same verified payload. Rehearse a fresh install and upgrade from stock 626, diagnostics and rollback on isolated copies. Preserve profiles. Repeat FW acceptance and template checks on the final identity.
4. Pin the new inventory and verifier, update native release and live update workflows, then require green CI and an approved merge. Keep the legacy tag publisher disabled. Verify staged hashes before publication and anonymous downloads afterwards.
