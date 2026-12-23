# TONFELD FX · 0.46-B

Isolated macOS arm64 experiment. Original shader implementations inspired by [VHS Productions](https://github.com/dmitrykurash/vhs-productions) A13 (tape) and E04 (scan lines), not exact ports. No donor assets or code included. Only preview.m defines TF_FX_PREVIEW. Normal builds retain the original copy path.

Run from repository root with OUT an absolute scratch directory and MPV_LIB the directory containing libmpv.2.dylib and its runtime. Requires mpv headers in /opt/homebrew/include. Use a trusted local 1080p30 demo.mp4 in OUT.

    OUT="$OUT" MPV_LIB="$MPV_LIB" bash rust/fx/build.sh
    TF_FX_SHADER="$OUT/effects.metal" "$OUT/FXPreview" "$OUT/demo.mp4"
    ffmpeg -v error -i "$OUT/demo.mp4" -frames:v 1 -pix_fmt bgra -f rawvideo "$OUT/sample.bgra"
    "$OUT/check" "$OUT/effects.metal" "$OUT/sample.bgra"
    cp rust/fx/reference.html "$OUT/"
    app/node_modules/.bin/electron rust/fx/reference.cjs "$OUT/reference.html" --user-data-dir="$(mktemp -d)"
    app/node_modules/.bin/electron rust/fx/sites.cjs --user-data-dir="$(mktemp -d)"

## Short checks on M4

Muted looping demo, 1920×1080 drawable, shared IOSurface → single Metal render pass. Last launch 43 submitted / 43 completed / 0 command errors / 0 skipped drawables. This does not measure source frame drops. Time seed uses mpv time-pos quantized to 30 Hz. For editing supply the exact project tick instead. No extra CPU pixel copy during playback.

Offscreen single-frame GPU means in ms, eight timed submissions per case after warmup. Copy 0.149, VHS 0.224, CRT 0.179, combined 0.320–0.514 across three cases. Original and zero strength byte-identical to input. All effects distinct. Same tick reproduces bytes and advancing the tick changes tape noise. WebGL2 control on the same clip at 5/30 s produced four distinct central sample sums. Combined wall time 1.00 ms including 64×64 readback. Different timing boundaries preclude speed ranking. No visual parity, sustained cadence, memory or 4K qualification yet.

## Anonymous web probes

Separate temporary Electron sessions, muted, no capture or account use. CSS sepia and contrast were temporarily applied to the first video, then restored. CSS and video frame callbacks do not prove Metal access or pixel accuracy.

- YouTube watch page 854×480, computed CSS changed, one frame callback, total 19→26. No embedded-player overlays. [YouTube requirements](https://developers.google.com/youtube/terms/required-minimum-functionality).
- Netflix public preview 1280×720, one callback, 9→18. Widevine request returned NotSupportedError in this build. No subscription title tested. Keep protected playback outside FX. [Supported browsers](https://help.netflix.com/en/node/30081).
- Rezka UA first film page, video readyState 0, zero frames, one iframe. Playback and FX unverified. No cross-origin frame extraction.

Next gate before integration: memory, bypass overhead, visual review including captions, real presentation timing and controllable fallback. Transfer only effect settings into STUDIO.

## 0.46-D · STUDIO Video

Composition log action fx uses preset off/vhs/crt/both, integer strength 0–100 and boolean text. Default off bypasses FX. Apply after transforms and fades, before titles and subtitles unless text=true. Old projects without fx stay unchanged. Time is rounded to a 30 Hz tick from the rational edit frame. The monitor approximates the look at half size. Export starts a single Metal helper per active render and transfers RGBA one frame at a time. No silent fallback on helper failure. Original audio graph unchanged.

Build with OUT pointing to the staged studio-prototype directory via bash rust/fx/studio-build.sh. Run node rust/fx/check-studio.cjs KIT with a one-second flower.mp4 in KIT and prepared Sources. Local Preview only. UI switching, old state, undo/redo, save and reopen, both title orders and two orientations checked. One intermittent incomplete render before extended diagnostics, subsequent short exports succeeded. Full package and FW not tested.

## 0.46-E · Studio MCP

Use studio_video with action edit and a saved version. One composition step applies a global preset. Export the returned version separately. The original remains available. No tool count change.

```json
{"op":"compose","details":{"action":"fx","preset":"tracking","strength":90,"text":false}}
```

All three parameters are required. Strength is an integer percentage. The text switch includes titles and subtitles in the effect. Presets in Metal mode order are off, vhs, crt, both, film8 (warm grain and flicker), mono (monochrome CRT), rgb (channel separation) and tracking (rolling tape distortion). These original approximations add no third-party assets. The TV web channels remain separate.

Tests: node --test rust/video/composition.test.mjs, python3 rust/fx/check-effects.py /absolute/path/to/tonfeld-fx and node rust/fx/check-mcp.cjs KIT QA (new QA/Input/flower.mp4, 30 frames). See [FW protocol](FW-046E.md). This is an isolated development kit, not a standalone distribution.
