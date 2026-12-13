# PLAYER quick tools · 13 December 2026

- [VLC](https://docs.videolan.me/vlc-user/desktop/3.0/en/support/faq/vlcmediaplayer.html) exposes snapshots through a menu and keyboard shortcut. Keep export accessible in the current window.
- [IINA screenshot issue](https://github.com/iina/iina/issues/4822) and [mpv](https://mpv.io/manual/stable/#command-interface-screenshot) distinguish source frames and window captures. Export clean source PNG without PLAYER overlays or subtitles.
- [LosslessCut](https://github.com/mifi/lossless-cut/blob/master/docs/features.md) separates segment marking from export. Keep the range visible in Quick Tools and reusable across output formats.
- [FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html#palettegen) provide trim, atrim and palettegen/paletteuse. Use the existing bundled runtime. Re-encode for cuts away from keyframes.
- Lazyweb surfaced Videoleap's trim landing page. It did not establish desktop player behavior. Follow TONFELD's existing native menus and compact panel styling.
