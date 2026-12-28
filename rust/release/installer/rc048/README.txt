TONFELD 0.48.8 RC-048 (636) | Apple Silicon | macOS 27.2+
Local ad hoc signatures. Verify the SHA256SUMS supplied separately.
Quit PLAYER, Browser and TV and stop both MCP clients. Back up your data.
Run Install.command and type install. Supports fresh installs, stock 0.47.0 (626).
Open the three apps in /Applications/TONFELD 0.42.0. This legacy path keeps existing links working.
To switch back after an upgrade, quit all components, run Rollback.command from this same image and type rollback.
The .TONFELD-048-rollback slot preserves one previous install. Never overwrite an existing slot.
Rollback switches binaries only. It does not undo profile or project edits. Keep separate backups.
Diagnostics.command verifies the image payload and tests both MCPs in a disposable copy.
It does not inspect installed profiles, playback or live client connections.
Studio clients must call studio_diagnostics on every new connection with
{"app":"R4-D.1","bridge":"0.2.0-r4d1","schema":"studio-r4d1/1"}
and check connected and compatible before calling tools.
Notices are in the runtime licenses directory. Retain the RC-048 source companions.
Browser MCP has 12 tools. Call browser_diagnostics after tools/list with
{"app":"0.48.8","build":"636","bridge":"browser-bridge/2","schema":"browser-r5d2/2"}
Require connected and compatible. An empty request is discovery only.
