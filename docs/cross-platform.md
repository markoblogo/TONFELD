# Cross-platform packaging

TONFELD builds packages on native GitHub Actions runners. The companion is optional for internal YouTube Music and is shipped separately for the compatibility backend.

| Platform | Packages | Managed update handoff | Separate interactive checks |
| --- | --- | --- | --- |
| Apple Silicon Mac | DMG, app ZIP | Verified DMG, normal app replacement | OS approval, profile/account retention, menu bar, media keys, login item |
| Windows x64 | NSIS EXE, ZIP | Verified NSIS installer | SmartScreen, installed/portable profile paths, tray, media keys, startup |
| Linux x64 | AppImage, DEB | DEB package handler; AppImage revealed for manual replacement | Distribution compatibility, tray/AppIndicator, media keys, autostart |
| Chromium companion | Extension ZIP | Manual extension reload | Per-profile pairing, service controls, explicit tab capture |

Mac packages are ad-hoc signed, not Apple-notarized. Windows packages are unsigned. Unsupported architectures are not offered an incompatible package. An AppImage update is never executed automatically.

CI runs clean install, version checks, high-severity audit gate, lint, unit/integration tests and unpacked packaging on all three platforms. Generated Electron fixtures run separately from actual account/installer acceptance; Mac signature/archive/helper checks are additional build checks. See [test log](smoke-test.md), [updating](updating.md) and [browser support](browser-support.md).
