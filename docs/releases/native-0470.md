# Native release checklist · 0.47.0 (626)

The [release notes](v0.47.0.md) describe the candidate. Check [GitHub Releases](https://github.com/markoblogo/TONFELD/releases) for availability. The earlier FW pass, production upgrade and sign-in observations covered **625**. Build 626 strips local debug paths and changes the Browser handshake pin. Repeat independent acceptance on the exact new DMG. The Electron Helper sandbox warning remains under review.

## Prepare and check

1. Follow the [build guide](../../rust/release/README.md) with a fresh target and remap Cargo, rustup and home paths through RUSTFLAGS. Check the uncompressed runtime for private paths. Keep the generated test ZIP separate from the public installer ZIP.
2. Collect notices with notices046.py. The source archive includes the Rust crates, Shaka tarball, build metadata, licenses, input evidence and runtime manifest. Preserve the four matching 613 and 616 source archives in [the inventory](../../rust/release/626.sha256). The 626 supplement replaces earlier application sources.
3. Use qa047rcf/finish.py in rust/release with a dedicated staging directory containing src, work/stage, compliance, BUILD.md, legacy.sha and core_detect.crate. Run installer/rc047/build.sh with the verified runtime ZIP copied to package/payload.zip, its runtime.sha256 and approved links.txt. Archive the entire package directory for the installer ZIP. Never publish the inner ZIP alone.
4. Verify the DMG and ZIP contain the [same payload](../../rust/release/626.payload). Run Diagnostics.command from a read-only mount and rehearse upgrade and rollback on a disposable 620 copy. Require the exact 626 FW report, green CI and an approved merge before staging a GitHub release. Any changed artifact needs fresh verification.

## GitHub procedure

Run from the repository root. Verify the eight files with `python3 -B rust/release/release_047.py verify ASSET_DIR`. The two installers, five source archives and SHA256SUMS belong together. Hashes apply only to the reviewed artifacts.

After approval, use a clean checkout of merged main and run `python3 -B rust/release/release_047.py stage ASSET_DIR` once. This creates a draft. Run native-release.yml on main with the draft ID. Confirm the commit and all uploaded hashes before authorizing publication. After publication check both native verification and the live update from 0.46.0. Download the public installers anonymously and compare both hashes. Leave the legacy Electron tag workflow disabled for this tag.
