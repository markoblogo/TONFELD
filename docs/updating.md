# Updating TONFELD

The first update-capable preview is 0.11.3 and must be installed manually over the existing app. The public update target is now [0.12.0](releases/v0.12.0-verification.md); its production Mac download/checksum/quarantine check from a simulated 0.11.3 client passed without installer execution. Earlier apps have no built-in updater. Thereafter use Help → Check for updates or the TONFELD tray/menu-bar update entry.

The separate Updates window shows the installed/public versions and plain-text release notes. Manual checking is always available. Optional startup discovery is enabled by default, waits 15 seconds and checks at most once per 24 hours after a successful check. It contacts the public GitHub release API, without a personal token, account/cookie access or profile upload. A background result updates the tray entry; it does not open a window or interrupt playback. Disable startup checks in the update window if preferred. Development previews can be newer than the latest stable public release; this is reported as up to date, never offered as a downgrade.

Download update is explicit. Music can continue during downloading. Cancel removes partial data and permits retry. The application accepts only stable numeric versions from markoblogo/TONFELD, exact version/platform asset names and HTTPS endpoints on its fixed GitHub/CDN host list. It checks size and SHA-256 against SHA256SUMS and the API asset digest when supplied. This detects corruption/mismatched packages; the trust anchor is the official GitHub repository over HTTPS, not an independent publisher signature or malware certification.

Before a download becomes ready, it receives the normal macOS quarantine or Windows Internet-zone metadata. If that fails, the partial package is discarded. System approval warnings are not suppressed.

After verification choose Open installer. Finish/save or discard any recording first. Confirming the handoff stops playback and quits TONFELD only if the operating system opened the package successfully. Cancellation or an opening failure leaves the existing app running. The package is rehashed before handoff, including after the confirmation dialog.

| Platform | Managed package and final step |
| --- | --- |
| Apple Silicon Mac | Verified DMG opens in macOS; replace TONFELD in Applications using the normal installer window, then reopen it. The updater does not replace the bundle itself or suppress macOS warnings. |
| Windows x64 | Verified NSIS installer opens; complete the normal installer. Existing Windows builds remain unsigned. |
| Linux x64 package installation | Verified DEB opens with the system package handler. This requires a compatible Debian-family installation. |
| Linux x64 AppImage | The verified AppImage is revealed in its folder, never executed automatically; quit and replace the old portable file manually. |
| Other architectures | No incompatible package is offered; use the release page for current availability. |

The updater cache is the dedicated `updates` subdirectory of the existing app profile. It holds at most one matching installer during normal operation (maximum 512 MiB) and a partial file while downloading. A fresh download removes only updater-named cache files, never other profile entries or folders. A 256 MiB reserve is required in addition to the declared package size. Failed/cancelled partial files are removed; abandoned updater files after a crash are cleaned on the next download. The installer cache can be removed after quitting if space is needed; do not remove the whole profile.

The app's legacy bundle ID/package/profile identity stays unchanged. Updating does not copy/delete original music, playlists, saved stations/cities, pairing settings or the internal music session. Normal system installation replaces the application bundle while leaving that profile in place. Actual native replacement/account-session retention is recorded separately from generated tests. If an update fails, keep using the installed app; the releases page remains available. A previous compatible installer can be installed manually for recovery without deleting the profile. Do not select an older release through the updater or erase account security data to troubleshoot it.

Current Mac builds are ad-hoc signed, not Apple-notarised. Standard Squirrel.Mac automatic replacement requires suitable signing; the owner chose the managed installer path for this block. Future Apple Developer signing/notarisation is separate setup. No signature check, Gatekeeper protection, certificate validation or account warning is disabled by this implementation.

Automated tests cover version/package selection, origin/sender isolation, malformed metadata, corruption, declared-size overflow, low disk, cache symlinks, cancellation/retry, installer cancellation/failure, explicit handoff and retained profile sentinels. A generated desktop test uses a synthetic package and intercepts installer execution. A separate public stable download diagnostic verifies real release transport/hashes but never installs or downgrades that package. These do not replace native owner installation checks.
