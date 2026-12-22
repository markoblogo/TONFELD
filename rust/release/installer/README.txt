TONFELD 0.42.0 | Apple Silicon | build 612 | PRIVATE REVIEW

This is an ad hoc signed candidate. It has no Apple notarization. Verify the
outer SHA-256 against a trusted copy before opening. If Gatekeeper blocks it,
stop and report the message. Do not remove quarantine or disable system checks.

1. Quit PLAYER and Browser and stop TONFELD MCP clients.
2. Open Install.command and confirm in Terminal. A writable /Applications
   folder is required. Do not run as root. Keep the installer files together.
3. Launch either app directly from /Applications/TONFELD 0.42.0.
   The R6-D names preserve existing links. Keep the whole directory together.
   Existing 0.41.x standalone apps are left in place. No links, Finder defaults,
   profile migrations, account settings or MCP connections are changed here.
4. To undo an update, quit both apps and MCP again, then open Rollback.command.
   It exchanges the installed folder with /Applications/.TONFELD-042-rollback/previous.
   Running it twice restores the newer version. A fresh install has no previous
   version. Back up profiles separately before opening a new build. Switching
   app files does not reverse data or schema changes.
5. The installer will not overwrite a retained backup. On interruption, keep
   both folders and any lock or incoming directory for inspection before retrying.

Third-party notices are installed under Third-party/. The separate source
companion is TONFELD-0.42.0-612-source-review.zip. Its upstream notices are
supplemented here with the CPython standalone 20260510 license directory.
Source and distribution review remains open for transitive native dependencies.
The zlib-ng notice comes from the matching CPython source dependency 2.2.4.
See also the R6-F.4 source supplement for build scripts and native inputs.
