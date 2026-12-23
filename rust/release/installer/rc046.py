"""Generate test-root-only commands. Preserve 0.42 launch paths and the old rollback slot."""
from pathlib import Path
import sys
out = Path(sys.argv[1])
template = Path(__file__).with_name('Install.command').read_text()
start = template.index('        [[ $version == 0.42.0 ]]')
end = template.index('        codesign', start)
template = template[:start] + '''        local build pair
        build=$(plutil -extract CFBundleVersion raw -o - "$app/Contents/Info.plist")
        pair="$version-$build"
        [[ $pair == 0.44.3-618 || $pair == 0.46.0-619 ]] || fail "Unexpected version or build."
        [[ $role != PLAYER ]] || first="$pair"
        [[ $pair == "$first" ]] || fail "Mixed application pair."
        [[ ${2:-} != candidate || $pair == 0.46.0-619 ]] || fail "Wrong candidate."
        [[ ${2:-} != baseline || $pair == 0.44.3-618 ]] || fail "Wrong baseline."
''' + template[end:]
template = template.replace('root=/Applications', '[[ $# == 2 && $1 == --test-root ]] || fail "Test root required."')
template = template.replace('local folder=$1 role app id version','local folder=$1 role app id version first')
template = template.replace('.TONFELD-042-rollback', '.TONFELD-046-rollback')
template = template.replace('then check "$live"; kind=swap', 'then check "$live" baseline; kind=swap')
extra = '''    if [[ $first == 0.46.0-619 ]]; then
        local tv="$folder/TONFELD TV.app"
        [[ -d $tv && ! -L $tv ]] || fail "Missing TV."
        [[ $(plutil -extract CFBundleIdentifier raw -o - "$tv/Contents/Info.plist") == local.tonfeld.tv.rc046 ]] || fail "TV ID."
        [[ $(plutil -extract CFBundleShortVersionString raw -o - "$tv/Contents/Info.plist") == 0.46.0 && $(plutil -extract CFBundleVersion raw -o - "$tv/Contents/Info.plist") == 619 ]] || fail "TV version."
        codesign --verify --deep --strict "$tv"
        for part in TV/tv.node TV/youtube.cjs TV/demo.mp4 TV/effects.metal Sources/src/studio-prototype/tonfeld-photo Sources/src/studio-prototype/tonfeld-fx; do
            [[ -s "$folder/$part" && ! -L "$folder/$part" ]] || fail "Missing $part."
        done
        (cd "$folder" && shasum -a 256 --quiet -c "$package/runtime.sha256") || fail "Changed runtime."
    fi
'''
template=template.replace('    for part in MCP/',extra+'    for part in MCP/').replace('action=install','package="$PWD"\naction=install')
template=template.replace('ditto -x -k notices.zip "$new/Third-party"','')
template=template.replace('    ./swap swap "$old" "$live"', '    ./swap swap "$old" "$live"')
for action in ('Install', 'Rollback'):
    path = out / (action + '.command')
    path.write_text(template)
    path.chmod(0o700)
