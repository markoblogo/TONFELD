# Daily Mac player and current material · donor review · 2026-12-13

Research before 0.31–0.32. The installed public 0.27.0 is the baseline. Its plist declares a single Viewer/Alternate group with 19 extensions. Check actual files before changing associations. The current native adapter uses loadfile replace. The library uses HTML Audio. Their codec results are separate.

| Reference | Adopt | Boundary |
|---|---|---|
| [IINA Info.plist](https://github.com/iina/iina/blob/082d79d3b10c8a51522bb6bf6eca98d420ddce94/iina/Info.plist) · GPL-3.0 | Separate document declarations and native content identifiers for types with stable mappings. Test Open With against the exact bundle. | Do not copy Default ranks. Multiple installed previews can share a display name. |
| [VLC document types](https://github.com/videolan/vlc/blob/dae214300e8faa3ab93af49df28acd5c1c4eee35/share/Info.plist.in) · GPL-2.0 project | Check both extension and content type. Separate audio and video from shared or ambiguous types such as .ts. | Avoid claiming entire format families or all images. GIF remains opt-in. |
| [Apple NSWorkspace](https://developer.apple.com/documentation/appkit/nsworkspace) · macOS SDK | Query urlsForApplications(toOpen:) and urlForApplication(toOpen:) for synthetic files. Check resolved application paths. | Queries do not change defaults. Changes require an explicit owner decision. No private Launch Services database edits. |
| [mpv v0.42.0 options](https://github.com/mpv-player/mpv/blob/v0.42.0/DOCS/man/options.rst) · [license mix](https://github.com/mpv-player/mpv/blob/v0.42.0/Copyright) | Existing packaged mpv 0.42.0_1. Use track/album ReplayGain tags before dynamic processing. Evaluate equalizer filters with preamp headroom. Keep the output device alive across transitions. | Setting gapless-audio alone cannot prove gapless playback. Measure sample continuity at track boundaries and test sample rate changes separately. |
| [LosslessCut features](https://github.com/mifi/lossless-cut/blob/717376cfb3ba172e87a687ee8a29b2f3bd5cca4c/docs/features.md) · GPL-2.0 | Explicit ranges and separate fast keyframe cut from exact frame export. | Keep STUDIO source identity, original timestamps and half-open Out. No second editor. |

Reference patterns only. No external source copied or new runtime dependency. Reuse the bundled FFmpeg, libmpv, Electron and STUDIO exporters. Keep the project's distribution and license review separate from these design decisions.
