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
        [[ $pair == 0.42.0-613 || $pair == 0.44.0-616 ]] || fail "Unexpected version or build."
        [[ $role != PLAYER ]] || first="$pair"
        [[ $pair == "$first" ]] || fail "Mixed application pair."
        [[ ${2:-} != candidate || $pair == 0.44.0-616 ]] || fail "Wrong candidate."
        [[ ${2:-} != baseline || $pair == 0.42.0-613 ]] || fail "Wrong baseline."
''' + template[end:]
template = template.replace('root=/Applications', '[[ $# == 2 && $1 == --test-root ]] || fail "Test root required."')
template = template.replace('local folder=$1 role app id version','local folder=$1 role app id version first')
template = template.replace('.TONFELD-042-rollback', '.TONFELD-044-rollback')
template = template.replace('then check "$live"; kind=swap', 'then check "$live" baseline; kind=swap')
for action in ('Install', 'Rollback'):
    path = out / (action + '.command')
    path.write_text(template)
    path.chmod(0o700)
