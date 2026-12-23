#!/bin/bash
set -eu
cd "$(dirname "$0")"
: "${MPV_LIB:?directory with libmpv.2.dylib}" "${OUT:?output directory}"
mkdir -p "$OUT"
cp effects.metal "$OUT/"
clang -I/opt/homebrew/include/node -DTV_NODE -bundle -undefined dynamic_lookup -mmacosx-version-min=27.2 -O2 -fobjc-arc -fblocks -Wno-deprecated-declarations -I/opt/homebrew/include tv.m "$MPV_LIB/libmpv.2.dylib" -Wl,-rpath,@loader_path/kit/Sources/native/runtime/darwin-arm64/lib -Wl,-rpath,"$MPV_LIB" -framework WebKit -framework Metal -framework AppKit -framework QuartzCore -framework OpenGL -framework IOSurface -o "$OUT/tv.node"
clang -mmacosx-version-min=27.2 -O2 -fobjc-arc -fblocks -Wno-deprecated-declarations -I/opt/homebrew/include tv.m "$MPV_LIB/libmpv.2.dylib" -Wl,-rpath,@loader_path/kit/Sources/native/runtime/darwin-arm64/lib -Wl,-rpath,"$MPV_LIB" -framework WebKit -framework Metal -framework AppKit -framework QuartzCore -framework OpenGL -framework IOSurface -o "$OUT/TVPreview"
cp TV.command "$OUT/"
chmod +x "$OUT/TV.command"
if [[ -f "$OUT/demo.mp4" ]]; then
    app="$OUT/TONFELD TV 046F1 Preview.app"
    mkdir -p "$app/Contents/"{MacOS,Resources}
    cp "$OUT/TVPreview" "$app/Contents/MacOS/"
    cp "$OUT/"{demo.mp4,effects.metal} "$app/Contents/Resources/"
    cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>TVPreview</string>
<key>CFBundleIdentifier</key><string>xyz.abvx.tonfeld.tv.preview046f1</string>
<key>CFBundleName</key><string>TONFELD TV Preview</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.46.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
    codesign -s - --force "$app"
    codesign --verify --strict "$app"
fi
