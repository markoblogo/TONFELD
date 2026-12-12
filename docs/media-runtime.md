# Bundled media core / MEDIA-2 — private Preview 0.18.0

The owner authorised removal of the 960×540 preview ceiling and inclusion of mpv
in the app so ordinary media playback needs no separate runtime installation.
This Mac arm64 preview bundles **libmpv, FFmpeg/ffprobe and their full non-system
Mach-O dependency closure**. Native macOS contact sheets replace the default
Python/Pillow helper. Framewright remains an optional external integration.

## Rendering

`NativeMedia.setViewport` receives a sender/revision-checked physical viewport
from a ResizeObserver, including devicePixelRatio. The software renderer fits the
source into that viewport without upscaling past source pixels. The old 960×540
adapter/IPC ceiling and 1920×1080 C++ clamp are gone. Real 1920×1080 and 3840×2160
buffers are qualified; fullscreen/Retina use the same path. A 16,384-axis / 64-Mpixel
allocation guard prevents oversized requests; it is not an output preset.

The pipeline remains software RGBA with one outstanding frame. GPU/shared texture,
HDR/colour accuracy and sustained 4K/8K high-frame-rate performance are separate
gates. Native wake/render callbacks and callback replacement/freeing share a mutex
to avoid racing the lifetime of a thread-safe function. Renderer sandbox, context isolation, sender checks and exact-file descriptor
grants stay enabled. Existing source switching, GIF controls and saved reviews stay.

## Runtime and build

Build prerequisites: Apple command-line tools, Node/npm and a Homebrew libmpv SDK
on the **build machine**. The resulting app needs no Homebrew install for media.

From `app/`:

```
npm ci
npm run build:media
npm run pack:studio:preview
```

`build-media-addon.js` compiles the attributed N-API module, invokes
`bundle-media-runtime.js`, signs staged files, and builds ContactSheets.swift.
The bundler follows real Mach-O references recursively, rejects unresolved names
or filename collisions, copies only that closure, rewrites install names/rpaths
to relative locations, and records matching source hashes/recipes/receipts.
Installed Homebrew files are never modified. The current closure is 52 files,
about 64 MiB from 42 formulae; it includes FFmpeg and ffprobe executables.

App resources:

- `Resources/media/lib`: relocated dylibs; system Apple libraries remain external.
- `Resources/media/bin`: FFmpeg and ffprobe.
- `Resources/media/manifest.json`, `licenses`, `recipes`, `NOTICE.md`: provenance.
  `stagedSha256` describes the pre-packaging stage; signing can change final bytes.
  Delivery ZIP hashes and qualification evidence identify the signed artifact.
- `Resources/native/tonfeld-contact-sheets`: CoreGraphics/AppKit PNG sheet helper.
- `app.asar.unpacked/src/main/native/mpv_addon.node`: relative rpaths for packaged
  and development layouts, with no executable Homebrew load command.

`media_runtime.js` resolves packaged tools first. An incomplete packaged core
fails explicitly; it does not silently substitute installed Homebrew tools.
Explicit development tool overrides remain available. On Mac the native sheet
helper is the default; the Python helper remains an explicit compatibility path.

This SDK's libraries target **macOS 27.2+ / Apple Silicon**. The private bundle
states that minimum. Earlier macOS needs a separate SDK build and real qualification. Intel, Windows
and Linux are outside the project plan by the owner decision of12December2026. Public0.12.0 remains the published baseline. Candidate0.19.0 has synchronized app/lock/companion metadata; legacy IDs/profiles and public-release gates remain.

## Sources and licenses

`collect-media-sources.py` reads the exact installed recipes, obtains pinned
sources/build resources/patches and validates archive hashes or Git revisions.
The delivery includes a companion source-materials archive: 51 archives, recipes,
installation receipts, licenses and a TONFELD source/build snapshot. Binary
relocation changes and the modified N-API source are included. These materials
accompany the private app; no public publication is authorised by this block.

Original TONFELD/N-API source licensing remains MIT. Bundled mpv/FFmpeg and linked
components retain their own licenses (including GPL/LGPL); the MIT label does not
replace those terms. Sources are delivered with the corresponding binaries.

## Qualification

- `scripts/qualify-native-hd.js`: actual full-HD/4K coloured rasters, resize and
  invalid viewport refusal through the native adapter.
- `scripts/qualify-media-standalone.js`: relocated GUI app, empty tool/DYLD paths,
  loaded-image audit, actual 4K canvas, renderer isolation, export, inspection and Quit.
- `scripts/qualify-denied-runtime.js`: packaged Electron Node runtime and native
  engine under an OS deny policy for Homebrew, /usr/local, Python and CLT paths;
  proves denied reads, 4K decode, exact export and native sheets. No renderer is
  created for this policy test, so Electron's renderer sandbox is never disabled.
- Existing Finder, GIF, EOF replay, one-window/Studio round-trip and saved review /
  A-B / export / inspection / Framewright regressions are recorded separately.

Controlled qualification uses disposable profiles/media/projects. Production
masters are not test inputs. Default-app assignments, release tags and public
uploads are outside this block. See smoke-test.md for intermediate-run observations.


## Private 0.18.1 window-geometry fix

FW returned FIX AND RETEST for 0.18.0 (FW-018-001). The 0.18.1 candidate fits
expanded MP4/GIF windows to the selected display work area, preserves compact
geometry and handles fullscreen exit/display changes. Media binaries and contracts
are unchanged; no source-pixel cropping is used. See
fix proof and remaining FW retest (private QA).
The cumulative retained 0.15–0.18 scope was independently accepted by FW on
private0.18.2 on12December2026; the0.18.0/1 reports remain historical evidence.

Private 0.18.2 adds only explicit Escape handling for fullscreen PLAYER
(FW-018-002). Bundled media resources are byte-identical to 0.18.1; native
fullscreen/return, package verification and the 83-case geometry regression pass.
The local cumulative result is now 36 PASS after exact settings restoration and
fresh L-08 preservation/restart verification. FW accepted the retained scope;
see approval and open observations (private QA).


## Mac-only direction,12December2026

Apple Silicon Mac is the sole current/future product target. Windows/Linux/Intel
ports are removed from the roadmap. Keep the current27.2minimum and accepted
runtime provenance; no broader compatibility claim follows from Mac-only scope.
Complete direct opening/playback reliability before the next public Mac release.
CI builds a new matching native SDK closure and collects its corresponding sources;
its resulting bytes still require the release candidate checks. Historical binaries
and FW approvals remain unchanged. See [platform policy](cross-platform.md).
