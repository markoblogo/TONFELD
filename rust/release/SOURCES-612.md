# TONFELD 0.42.0 build 612 · local source review

This companion covers the local Apple Silicon ZIP with SHA-256
`21378d8e178734c6059d3ba9fcb12cf5139694e43cd6548e6460d039a5e2f16e`.
It is a private review artifact. Release approval is pending. Rebuild the inventory for any other binary, including a GitHub Actions build with the same version.

## Contents

- TONFELD.tar.gz contains the tracked tree of commit dcf15a89ee8a73302e89cfbbcad0570759188395. See rust/release/README.md and .github/workflows/native-mac.yml inside that tree for the build steps. Use the original build scripts for the original package. The separate tools directory contains the later audit scripts.
- inventory.json maps the output to the component hashes in build.json, the Rust package inventory, npm integrity values and the five MCP files. mcp-inputs.jsonl records esbuild inputs per output. The extra bundle.cjs option only records metadata. The replay must match every bundled JS file byte for byte.
- rust contains Cargo source archives verified against rust/Cargo.lock for the Apple Silicon workspace. This includes optional dependencies. See licenses/rust for each package's terms, including Unicode and WHATWG notices. Keep these alongside the binaries.
- npm includes node-addon-api build headers and registry tarballs verified against app and agent lockfiles. The mcp field flags esbuild inputs. See licenses/npm for terms. The tokenizer token package publishes its MIT text in README.md. Mediabunny source and MPL terms are in its npm tarball and under node_modules/mediabunny in the kit.
- media contains upstream source archives, resources, patches, licenses, build recipes and receipts. See source-specs.json and downloads.json. Git inputs use pinned revisions and locally computed archive checksums. See app/scripts/collect-media-sources.py and app/scripts/media-source-specs.rb in the source tree. The media libraries keep their own terms.
- upstream/yt-dlp.tar.gz is the release source for 2026.12.12. upstream/yt-repository.tar.gz includes the build workflow and PyInstaller scripts at revision 86991dfea6bcfd83eb25c29579026f60460aed13. upstream/pypi includes source distributions for the pinned pip, macos and macos-curl_cffi requirements, including build tools and conditional entries. See licenses/yt-dlp for the Unlicense and the third-party terms extracted from the actual executable. Treat the PyInstaller distribution as GPL-3.0-or-later per https://github.com/yt-dlp/yt-dlp#licensing.
- upstream/Python-* contains CPython 3.15.2 for the yt-dlp framework and 3.11.15 for the separate TONFELD runtime, from https://www.python.org/ftp/python/. Their recorded hashes are local checksums. See licenses for Electron, Chromium, Node, Python and TONFELD notices.

## Recreate the inventory

Use a fresh private working directory W and an absent output directory OUT. Run from the repository root with the documented build dependencies, matching Homebrew kegs, installed npm packages, the Cargo registry cache and CARGO_HOME set.

1. Place the original ZIP outside W. Download yt-dlp.tar.gz from https://github.com/yt-dlp/yt-dlp/releases/tag/2026.12.12, the pinned GitHub source tree from codeload.github.com as yt-repository.tar.gz and both Python tar.xz files into W.
2. Run python3 app/scripts/collect-media-sources.py against the matching media build. Save the output of cargo metadata --format-version 1 --offline --locked --all-features --filter-platform aarch64-apple-darwin from rust/ to W/cargo.json.
3. Create W/replay/MCP/Browser/agent/browser-service, W/replay/MCP/Browser/app/src/browser and W/replay/MCP/Studio/agent. Run node rust/release/bundle.cjs W/replay W/input.jsonl once, with a new input log.
4. Run python3 rust/release/yt_sources.py W and python3 rust/release/source_612.py W ORIGINAL_ZIP OUT. Use Python 3.11 or later. These steps require network access to public package registries.
5. In OUT run shasum -a 256 -c SHA256SUMS. Check the outer archive against its separate digest before extracting.

## Distribution boundary

This inventory does not establish a byte-identical rebuild of native libraries. Review the exact standalone Python build, native libraries inside wheels and linked system components separately. A list of Python source packages alone does not establish coverage of every statically linked dependency. Preserve upstream notices and validate the final distribution and corresponding-source access together. Do not publish this review ZIP automatically.
