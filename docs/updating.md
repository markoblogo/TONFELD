# Updating TONFELD on Apple Silicon Mac

Use [the latest stable release](https://github.com/markoblogo/TONFELD/releases/latest) to check which package is public. The [0.41.7 package](releases/v0.41.7.md) includes two separate applications. Older single-app packages contain only TONFELD.app.

## Native 0.48.8 candidate

[Build 636](releases/v0.48.8.md) targets a clean installation or an exact stock 626 runtime. Browser MCP expects app 0.48.8 and build 636. Studio handshakes remain unchanged. Preserve custom installations separately.

## Local 0.48.5 candidate

Build 635 has a private installer tied to one local baseline. Keep using the public installer below for released upgrades. [Distribution checklist](releases/native-0485.md).

After replacing the runtime, reconnect clients and negotiate Browser with app 0.48.5, build 635, bridge browser-bridge/2 and schema browser-r5d2/2. For both Studio connections use R4-D.1, bridge 0.2.0-r4d1 and schema studio-r4d1/1. Check studio_video with action list before opening a project. A fresh diagnostic process cannot establish connectivity in an existing chat.

## Native 0.47.0

Build 626 supports fresh installs and complete 0.46.0 installations (620 or 621 with TV 620). From 0.44.0 or 0.44.3, [install 620 first](#native-0460). Internal 625 installations are outside this upgrade path. Keep the previous installer and rollback folder.

1. Match the DMG or installer ZIP to its release SHA256SUMS. Mount or unpack it. Run Diagnostics.command to verify a disposable copy. This does not test your active client or sign-ins.
2. Finish work, quit PLAYER, Browser and TV and stop both MCP clients. Back up projects and profiles separately, including the TONFELD R6-D Preview and TONFELD TV 046 RC folders under ~/Library/Application Support.
3. Run Install.command and type `install`. Keep the complete folder at `/Applications/TONFELD 0.42.0`. Reopen the apps and check your library, sign-ins and copies of existing projects.
4. Restart clients that report Transport closed or still list 11 Browser tools. Keep existing data directories and origin grants. Use the stdio commands below. On each new connection initialize and list tools, then call the diagnostic with the exact arguments. Require connected and compatible to be true.

| Executable under /Applications/TONFELD 0.42.0/MCP | Tools | Diagnostic | Arguments |
|---|---:|---|---|
| browser-mcp | 12 | browser_diagnostics | `{"app":"0.47.0","build":"626","bridge":"browser-bridge/2","schema":"browser-r5d2/2"}` |
| studio-mcp | 20 | studio_diagnostics | `{"app":"R4-D.1","bridge":"0.2.0-r4d1","schema":"studio-r4d1/1"}` |

An empty Browser probe reports versions with compatible=null. A stale or incomplete tuple returns VERSION_MISMATCH. Studio uses its own protocol identifiers. Negotiate before file operations.

**Rollback.** Close all apps and clients. Run Rollback.command from the same package and type `rollback`. It swaps application files with `/Applications/.TONFELD-047-rollback/previous`. A fresh install has no previous copy. Preserve any occupied slot. Rollback leaves projects, profiles and newer edits in place. Restore a separate backup only if required.

## Native 0.46.0

Build 620 accepts a fresh installation or a complete 616 (0.44.0) or 618 (0.44.3) installation. From 613, first follow the [616 guide](#native-0440). Keep each installer and a separate backup of projects and profiles.

1. Verify the DMG or ZIP against SHA256SUMS. Quit PLAYER, Browser and TV. Stop both MCP clients after active jobs finish.
2. Mount the DMG or unpack the entire ZIP. Open **Install.command** and type `install`. The app folder remains `/Applications/TONFELD 0.42.0`. Keep its contents together.
3. Reconnect via stdio using `/Applications/TONFELD 0.42.0/MCP/browser-mcp` (11 tools) and `/Applications/TONFELD 0.42.0/MCP/studio-mcp` (20 tools). The installer leaves client configuration and permissions unchanged. Check your library, sign-ins and copies of existing projects.
4. To reverse an upgrade, quit all components, open **Rollback.command** from the same package and type `rollback`. Preserve the existing backup in `/Applications/.TONFELD-046-rollback/previous`. Rollback restores application files only. Restore profiles or projects separately if needed.

## Native 0.44.0

Build 616 supports fresh installs and an in-place update from the complete **0.42.0 build 613** pair. Check the version in the release notes before downloading. Keep the 616 installer for rollback.

1. Finish exports, quit both applications and disconnect the MCP clients. Back up projects and `~/Library/Application Support/TONFELD R6-D Preview` with both applications closed. Keep any custom agent data directory intact.
2. Check the DMG or ZIP against the matching SHA256SUMS. Mount the DMG or extract the entire ZIP. Open **Install.command** and confirm in Terminal. If Gatekeeper blocks it, stop. The installer needs write access to Applications.
3. Launch both apps from `/Applications/TONFELD 0.42.0`. The retained directory name preserves shortcuts. Check both versions, a saved session, the media library and sign-in state before resuming work.
4. To revert an upgrade, quit both apps and MCP clients and open **Rollback.command** from the same package. It exchanges the whole pair with `/Applications/.TONFELD-044-rollback/previous`. A fresh install has no previous pair. The switch leaves user data in place. Keep 616 projects and their sources separately. Opening new edits in 613 is unverified.

### MCP clients

Use the full executable path over stdio. Keep any existing `TF_R6B_DATA` setting and separate permissions. Connect a fresh client after the swap.

| Executable | Expected tools |
| --- | ---: |
| `/Applications/TONFELD 0.42.0/MCP/browser-mcp` | 11 |
| `/Applications/TONFELD 0.42.0/MCP/studio-mcp` | 19 |

Run Studio diagnostics after each connection before calling `studio_audio` or `studio_video`. If a chat reports a closed transport or the old tool count, reconnect before submitting work. The installer leaves client configuration unchanged.

## Native 0.42.0

Follow the [installation instructions](releases/v0.42.0.md) for release build 613. Keep the DMG or the extracted package for rollback. Install.command checks the payload, app identifiers and signatures before switching a managed installation. It will refuse to overwrite a retained backup. The installer does not merge older 0.41.x profiles or replace those apps.

Quit PLAYER and Browser and stop both MCP clients before switching builds. Rollback.command exchanges the live directory with `/Applications/.TONFELD-042-rollback/previous`. Running it again switches back. A fresh installation has no previous copy. Preserve any interrupted staging directories for inspection. Keep separate profile backups before opening the new build.

To configure an MCP client, choose the executable under `/Applications/TONFELD 0.42.0/MCP/` named `browser-mcp` or `studio-mcp`. Use the full path as the executable, with no shell or extra arguments. Both use stdio. Keep personal sessions, site approvals and project permissions separate. The installer does not grant access or edit client settings.

Start a fresh client after replacing the executables. A disconnected chat can retain a closed transport. Check Browser with list, create, stop and a final empty list in an isolated workspace. Check Studio diagnostics and a synthetic inspection. Build 613 exposes 11 Browser and 17 Studio tools. Keep existing TF_R6B_DATA settings. Use local executables even when media lives on an external drive.

The 0.42.0 installer checks its own version and build. If a previous backup already exists, preserve it separately before updating. For a first installation alongside 0.41.x, reopen the previous standalone pair to go back. Switching app folders does not restore any profile. Keep the existing Application Support folder named TONFELD R6-D Preview intact.

## Legacy updates through 0.41.x

The separate Updates window shows the installed/public versions and plain-text release notes. Manual checking is always available. Optional startup discovery is enabled by default, waits 15 seconds and checks at most once per 24 hours after a successful check. It contacts the public GitHub release API, without a personal token, account/cookie access or profile upload. A background result updates the tray entry; it does not open a window or interrupt playback. Disable startup checks in the update window if preferred. Development previews can be newer than the latest stable public release; this is reported as up to date, never offered as a downgrade.

Download update is explicit. Music can continue during downloading. Cancel removes partial data and permits retry. The application accepts only stable numeric versions from markoblogo/TONFELD, exact version/platform asset names and HTTPS endpoints on its fixed GitHub/CDN host list. It checks size and SHA-256 against SHA256SUMS and the API asset digest when supplied. This detects corruption/mismatched packages; the trust anchor is the official GitHub repository over HTTPS, not an independent publisher signature or malware certification.

Before a download becomes ready, it receives the normal macOS quarantine metadata. If that fails, the partial package is discarded. System approval warnings are not suppressed.

After verification choose Open installer. Finish/save or discard any recording first. Confirming the handoff stops playback and quits TONFELD only if the operating system opened the package successfully. Cancellation or an opening failure leaves the existing app running. The package is rehashed before handoff, including after the confirmation dialog.

| Platform | Managed package and final step |
| --- | --- |
| Apple Silicon Mac | Open the verified DMG. Quit Browser separately and replace both apps in Applications using the same package. Reopen either app. |
| Other operating systems/architectures | No current installer/update is selected. Historical release downloads remain on GitHub. |

The bundled runtime requires macOS 27.2 or later on Apple Silicon. See [platform policy](cross-platform.md).

The updater cache is the dedicated `updates` subdirectory of the existing app profile. It holds at most one matching installer during normal operation (maximum 512 MiB) and a partial file while downloading. A fresh download removes only updater-named cache files, never other profile entries or folders. A 256 MiB reserve is required in addition to the declared package size. Failed/cancelled partial files are removed; abandoned updater files after a crash are cleaned on the next download. The installer cache can be removed after quitting if space is needed; do not remove the whole profile.

## Profiles and rollback

1. Save work and quit both applications before backing up. Keep the previous application bundles and the matching profile folders together in private storage. Profiles can contain sensitive session data.
2. Under `~/Library/Application Support`, PLAYER reuses its existing profile, typically `ytmamp` or `YTMamp`. Some installations use `TONFELD`. Browser uses `TONFELD Browser`. Keep your media, exported files and chosen download folders separately.
3. Private builds such as `TONFELD RC 0.41.0` have independent PLAYER and Browser data. There is no automatic merge. Retain the RC profiles and export any needed work before retiring a preview. Avoid overwriting a stable profile with an RC folder.
4. After copying both apps, verify library entries, a STUDIO session, Reader bookmarks, Browser history and access to your usual sites. Authentication may need renewal.
5. To roll back, quit both applications, set aside the newer profiles and restore the earlier apps with their matching backups. For single-app 0.32.4, set the newer Browser aside. A failed download leaves installed apps in place.

Current packages use ad hoc signatures without Apple notarization. Gatekeeper may block opening an app. TONFELD preserves macOS security checks.

Automated tests cover version/package selection, origin/sender isolation, malformed metadata, corruption, declared-size overflow, low disk, cache symlinks, cancellation/retry, installer cancellation/failure, explicit handoff and retained profile sentinels. A generated desktop test uses a synthetic package and intercepts installer execution. A separate public stable download diagnostic verifies real release transport/hashes but never installs or downgrades that package. These do not replace native owner installation checks.
