# Native release review · 0.42.0 build 613

**Published build 613.** [Release](https://github.com/markoblogo/TONFELD/releases/tag/v0.42.0) · [Verified assets](https://github.com/markoblogo/TONFELD/actions/runs/51077527549) · [Verified production downloader](https://github.com/markoblogo/TONFELD/actions/runs/51077527023). The procedure below records the original release gates. Do not restage an existing tag.

## Scope of verification

Framewright checked the [locked ZIP](../../rust/release/613.sha256) with executables on local storage and workspace data on an external volume. Studio inspection completed in 4.32 seconds. Browser created a workspace in 391 ms. A single three-second background recording produced 92 distinct frames at 1920 × 1080 with a maximum interval of 50 ms. A new client verified the saved file after disconnect. Two changes of foreground application went to other apps according to WindowServer. An Electron Helper resource permission warning remains. Direct execution from external storage previously timed out. Use local executables for both MCP services.

The release-time native CI build tested the 612 source baseline. The 613 packaging step changes bundle versions and ad hoc signatures. The archived base source commit is dcf15a89ee8a73302e89cfbbcad0570759188395. The 613 source kit includes the packaging delta. Historical build scripts in the supplement refer to 612. Never substitute a CI archive for a locked asset.

## What to retain

Keep these five assets together with SHA256SUMS. The reference list is [613.sha256](../../rust/release/613.sha256). Every file is checked before staging and after download. The candidate ZIP and DMG contain the same installer. Only use one.

| File suffix | Contents |
| --- | --- |
| mac.dmg and mac.zip | Installer, rollback, original application payload and third-party notices |
| 613-source-review.zip | TONFELD source at dcf15a8, Rust and npm inputs, media sources, Python, yt-dlp and build recipes |
| 613-source-supplement.zip | Installer code, CPython build recipe, curl-impersonate patches, curl, OpenSSL, zlib-ng and zstd |
| 613-native-sources.zip | 21 upstream source references in 20 archives with inventory.json. Both recipes use zlib 1.3.1. |

## License review

The verifier matches 26 Rust archives, 37 npm packages and 25 Python source distributions against inventory digests. It checks Rust and npm notices, compares all five MCP bundles inside the installer against their recorded hashes and checks the native recipes below. These are technical coverage checks. Review remaining distribution questions before staging.

The MIT license covers TONFELD code. Keep the upstream notices with the binaries. The [yt-dlp release licensing notes](https://github.com/yt-dlp/yt-dlp#licensing) describe the PyInstaller distribution as GPLv3 or later. Keep sources and build scripts accessible alongside release downloads under [GPL section 6](https://www.gnu.org/licenses/gpl-3.0.en.html#section6). The GitHub-generated repository archive alone omits dependency sources.

The [source collector](../../rust/release/native_sources.py) reads pinned upstream recipes as text. It checks SHA-256 for nine curl-impersonate inputs (Brotli, BoringSSL, nghttp2, ngtcp2, nghttp3, zlib, zstd, c-ares and curl) and twelve CPython inputs (bzip2, Expat, libedit, libffi, mpdecimal, ncurses, OpenSSL, SQLite, libuuid, xz, zlib and zlib-ng). The stock curl tarball and the GitHub archive used by the patch recipe are distinct inputs. Preserve both.

For independent verification, unpack the supplement in a fresh directory and run the collector with that directory and a new downloads folder. Compare inventory entries by name and hash. ZIP timestamps may differ. The exact supplier recipes and hashes establish source coverage for the identified dependencies. They cannot establish binary reproducibility or the absence of undeclared static inputs. Keep external distribution on hold until the maintainer reviews this limitation and the package. RELEASE_CANDIDATE identifies the artifact, without conferring approval.

## Historical operator procedure

1. Run from the repository root with Python 3.11 or later. Keep asset files outside the checkout. Run `python3 -B rust/release/release_042.py verify /path/to/assets` and `python3 -B rust/release/test_release_042.py`. The latter mocks GitHub writes.
2. Before any external staging, review the entire archive set for private data and rights, collect the FW verdict for the exact hashes and get explicit owner authorization. Use a clean checkout of merged main. Do not edit the legacy release request or push a v0.42.0 tag.
3. Only for approved private staging, run `python3 -B rust/release/release_042.py stage /path/to/assets`. The authenticated GitHub CLI creates a draft, uploads the six files and verifies downloaded bytes. An existing tag or release stops staging. Inspect an interrupted draft manually. No overwrite or automatic deletion is performed.
4. On main, run the GitHub Actions workflow **Verify native 0.42.0 assets** with the numeric draft ID. The draft job needs GitHub write-level repository access for private drafts and issues only read requests. The published job uses read-only access. Neither executes downloaded files. The target must still match main for draft verification.
5. Keep publication separate. Before public promotion, resolve the distribution hold, confirm the locked packages and update the stable links. A changed package needs a new build identifier and a fresh FW verdict. Verify the tag, source access, SHA256SUMS and public downloader after publication. The 0.41.7 downloader expects the exact Mac DMG name and a 512 MiB ceiling. The legacy packed extension is outside this candidate.

The legacy release workflow excludes this tag. The new workflow never publishes. Human publication via GitHub triggers remote asset checks and the compatibility downloader check. These checks cannot undo publication.
