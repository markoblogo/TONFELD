#!/bin/bash
set -euo pipefail
c=${1:?}
base=${2:?}
m="$c/mount"
t=$(mktemp -d /private/tmp/tf-r6f4-XXXXXXXX)
root="$t/Applications"
live="$root/TONFELD 0.42.0"
mkdir "$root"
diskutil image attach --nobrowse --readOnly --mountPoint "$m" "$c/TONFELD-0.47.0-626-RCF.dmg"
trap 'diskutil eject "$m"; if [[ "$t" == /private/tmp/tf-r6f4-???????? ]]; then rm -rf "$t"; fi' EXIT
"$m/Diagnostics.command"
ditto -x -k "$base/payload.zip" "$t"
mv "$t/TONFELD R6-D" "$live"
(cd "$live" && shasum -a256 --quiet -c "$base/runtime.sha256")
echo BASELINE_OK
"$m/Install.command" --test-root "$root"
(cd "$live" && shasum -a256 --quiet -c "$m/runtime.sha256")
echo UPDATE_OK
"$m/Rollback.command" --test-root "$root"
(cd "$live" && shasum -a256 --quiet -c "$base/runtime.sha256")
echo ROLLBACK_OK
