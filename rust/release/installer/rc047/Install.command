#!/bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077
cd "$(dirname "$0")"
fail(){ echo "Stopped. $*" >&2; exit 1; }
[[ $(uname -m) == arm64 && $EUID != 0 ]] || fail "Run as the Mac owner on Apple Silicon."
root=/Applications
package="$PWD"
action=install
[[ $(basename "$0") != Rollback.command ]] || action=rollback
if [[ $(basename "$0") == Diagnostics.command ]]; then
    [[ $# == 0 ]] || fail "Unexpected option."
    action=diagnose
elif [[ $# != 0 ]]; then
    [[ $# == 2 && $1 == --test-root ]] || fail "Unexpected option."
    root=$(cd "$2" && pwd -P)
    [[ $root == /private/tmp/tf-r6f4-*/Applications && -O $root ]] || fail "Invalid test folder."
else
    echo "Quit PLAYER, Browser and TV. Stop both MCP clients. Back up your profiles first."
    read -r -p "Type $action to continue in /Applications: " answer
    [[ $answer == "$action" ]] || exit 1
fi
shasum -a 256 -c payload.sha256
live="$root/TONFELD 0.42.0"
store="$root/.TONFELD-047-rollback"
[[ ! -L $store && ! -L $live ]] || fail "Unexpected symbolic link."
if [[ $action != diagnose ]]; then
if [[ ! -e $store ]]; then mkdir -m 700 "$store"; fi
[[ -d $store && -O $store && $(stat -f %Lp "$store") == 700 ]] || fail "Unsafe backup directory."
mkdir "$store/lock" || fail "Installation already in progress or stale lock."
fi
stage=
cleanup(){
    if [[ -n $stage && $stage == "$store"/incoming.* ]]; then rm -rf -- "$stage"; fi
    if [[ $action != diagnose ]]; then rmdir "$store/lock"; fi
}
trap cleanup EXIT
check(){
    local folder=$1 role app id version first
    [[ -d $folder && -O $folder && ! -L $folder ]] || fail "Invalid installation."
    for role in PLAYER Browser; do
        app="$folder/TONFELD $role R6-D.app"
        [[ -d $app && ! -L $app ]] || fail "Missing $role."
        id=$(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist")
        [[ $id == local.tonfeld.r6d."$(echo "$role" | tr '[:upper:]' '[:lower:]')" ]] || fail "Unexpected app ID."
        version=$(plutil -extract CFBundleShortVersionString raw -o - "$app/Contents/Info.plist")
        local build pair
        build=$(plutil -extract CFBundleVersion raw -o - "$app/Contents/Info.plist")
        pair="$version-$build"
        [[ $pair == 0.46.0-620 || $pair == 0.46.0-621 || $pair == 0.47.0-626 ]] || fail "Unexpected version or build."
        [[ $role != PLAYER ]] || first="$pair"
        [[ $pair == "$first" ]] || fail "Mixed application pair."
        [[ ${2:-} != candidate || $pair == 0.47.0-626 ]] || fail "Wrong candidate."
        [[ ${2:-} != baseline || $pair == 0.46.0-620 || $pair == 0.46.0-621 ]] || fail "Wrong baseline."
        codesign --verify --deep --strict "$app"
    done
    local tvver=0.46.0 tvbuild=620
    if [[ $first == 0.47.0-626 ]]; then tvver=0.47.0; tvbuild=626; fi
    if [[ -n $first ]]; then
        local tv="$folder/TONFELD TV.app"
        [[ -d $tv && ! -L $tv ]] || fail "Missing TV."
        [[ $(plutil -extract CFBundleIdentifier raw -o - "$tv/Contents/Info.plist") == local.tonfeld.tv.rc046 ]] || fail "TV ID."
        [[ $(plutil -extract CFBundleShortVersionString raw -o - "$tv/Contents/Info.plist") == "$tvver" && $(plutil -extract CFBundleVersion raw -o - "$tv/Contents/Info.plist") == "$tvbuild" ]] || fail "TV version."
        codesign --verify --deep --strict "$tv"
        for part in TV/tv.node TV/youtube.cjs TV/demo.mp4 TV/effects.metal Sources/src/studio-prototype/tonfeld-photo Sources/src/studio-prototype/tonfeld-fx; do
            [[ -s "$folder/$part" && ! -L "$folder/$part" ]] || fail "Missing $part."
        done
        local link dest
        while IFS=$'\t' read -r link dest; do
            [[ -L "$folder/$link" && "$(readlink "$folder/$link")" == "$dest" ]] || fail "Unexpected link: $link"
        done < "$package/links.txt"
        [[ $(find "$folder" -type l | wc -l) -eq $(wc -l < "$package/links.txt") ]] || fail "Unexpected links."
        if [[ $first == 0.47.0-626 ]]; then
            [[ $(find "$folder" -type f | wc -l) -eq $(wc -l < "$package/runtime.sha256") ]] || fail "Unexpected files."
            (cd "$folder" && shasum -a 256 --quiet -c "$package/runtime.sha256") || fail "Changed runtime."
        fi
    fi
    for part in MCP/browser-mcp MCP/studio-mcp MCP/bridge bin/node electron bin/ffmpeg; do
        [[ -x "$folder/$part" ]] || fail "Missing $part."
    done
}
idle(){
    local files
    files=$(lsof -nP -u "$(id -un)" -Fn) || fail "Cannot check open files."
    if grep -F -e "n$live/" -e "n$store/previous/" <<<"$files" >/dev/null; then fail "Close TONFELD and MCP first."; fi
}
if [[ $action == diagnose ]]; then
    store=$(mktemp -d /private/tmp/tf-047diag.XXXXXXXX)
    trap 'cleanup; rmdir "$store"' EXIT
    stage=$(mktemp -d "$store/incoming.XXXXXX")
    ditto -x -k payload.zip "$stage"
    new="$stage/TONFELD R6-D"
    check "$new" candidate
    cd "$stage"
    mkdir home tmp
    env -i HOME="$stage/home" CFFIXED_USER_HOME="$stage/home" TMPDIR="$stage/tmp/" TF_R6B_DATA="$stage/home/Agent" PATH="$PATH" "$new/bin/node" "$package/diagnostics.cjs" "$new"
    exit 0
fi
old="$store/previous"
[[ ! -L $old ]] || fail "Unexpected backup link."
if [[ $action == rollback ]]; then
    check "$old"
    check "$live"
    idle
    ./swap swap "$old" "$live"
    echo "Previous installation restored. Run Rollback again to switch back."
    exit 0
fi
[[ ! -e $old ]] || fail "Backup exists. Move it to safe storage before another update."
kind=new
if [[ -e $live ]]; then check "$live" baseline; kind=swap; idle; fi
stage=$(mktemp -d "$store/incoming.XXXXXX")
ditto -x -k payload.zip "$stage"
new="$stage/TONFELD R6-D"

check "$new" candidate
if [[ $kind == swap ]]; then
    idle
    ./swap new "$new" "$old"
    ./swap swap "$old" "$live"
else
    ./swap new "$new" "$live"
fi
echo "Ready. Open PLAYER or Browser in $live."
