# Attributed native donor

Derived from yscoder/electron-mpv-video 0.1.1:
https://github.com/yscoder/electron-mpv-video/tree/4944079b4133715848ea3c3bdaf99742b8c68406

Copied files: `src/mpv_addon.cc`, `binding.gyp`. MIT license is retained at
`../../licenses/ELECTRON-MPV-VIDEO-MIT.txt` and packaged with the private preview.
TONFELD changes: restricted runtime options, decoder end-file error reporting,
viewport-sized output with allocation guards, synchronized callback lifetime and
relative library linkage.
No donor preload/service or UI is used. See `../../../docs/research/media-core-donors-2026-12-11.md`.

Build with `npm run build:media` from app/. This local qualification links to the
installed Homebrew SDK on the build machine. The build script copies and relocates
all runtime libraries into the app. See `../../../docs/media-runtime.md` for sources,
licenses, supported Mac range and qualification.
