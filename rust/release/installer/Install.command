#!/bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077
cd "$(dirname "$0")"
fail(){ echo "Stopped. $*" >&2; exit 1; }
[[ $(uname -m) == arm64 && $EUID != 0 ]] || fail "Run as the Mac owner on Apple Silicon."
root=/Applications
action=install
[[ $(basename "$0") != Rollback.command ]] || action=rollback
if [[ $# != 0 ]]; then
    [[ $# == 2 && $1 == --test-root ]] || fail "Unexpected option."
    root=$(cd "$2" && pwd -P)
    [[ $root == /private/tmp/tf-r6f4-*/Applications && -O $root ]] || fail "Invalid test folder."
else
    echo "Quit both apps and stop MCP clients before continuing."
    read -r -p "Type $action to continue in /Applications: " answer
    [[ $answer == "$action" ]] || exit 1
fi
live="$root/TONFELD 0.42.0"
store="$root/.TONFELD-042-rollback"
[[ ! -L $store && ! -L $live ]] || fail "Unexpected symbolic link."
if [[ ! -e $store ]]; then mkdir -m 700 "$store"; fi
[[ -d $store && -O $store && $(stat -f %Lp "$store") == 700 ]] || fail "Unsafe backup directory."
mkdir "$store/lock" || fail "Installation already in progress or stale lock."
stage=
cleanup(){
    if [[ -n $stage && $stage == "$store"/incoming.* ]]; then rm -rf -- "$stage"; fi
    rmdir "$store/lock"
}
trap cleanup EXIT
check(){
    local folder=$1 role app id version
    [[ -d $folder && -O $folder && ! -L $folder ]] || fail "Invalid installation."
    for role in PLAYER Browser; do
        app="$folder/TONFELD $role R6-D.app"
        [[ -d $app && ! -L $app ]] || fail "Missing $role."
        id=$(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist")
        [[ $id == local.tonfeld.r6d."$(echo "$role" | tr '[:upper:]' '[:lower:]')" ]] || fail "Unexpected app ID."
        version=$(plutil -extract CFBundleShortVersionString raw -o - "$app/Contents/Info.plist")
        [[ $version == 0.42.0 ]] || fail "Unexpected version."
        if [[ ${2:-} == candidate ]]; then
            [[ $(plutil -extract CFBundleVersion raw -o - "$app/Contents/Info.plist") == 612 ]] || fail "Unexpected build."
        fi
        codesign --verify --deep --strict "$app"
    done
    for part in MCP/browser-mcp MCP/studio-mcp MCP/bridge bin/node electron bin/ffmpeg; do
        [[ -x "$folder/$part" ]] || fail "Missing $part."
    done
}
idle(){
    local files
    files=$(lsof -nP -u "$(id -un)" -Fn) || fail "Cannot check open files."
    if grep -F -e "n$live/" -e "n$store/previous/" <<<"$files" >/dev/null; then fail "Close TONFELD and MCP first."; fi
}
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
shasum -a 256 -c payload.sha256
[[ ! -e $old ]] || fail "Backup exists. Move it to safe storage before another update."
kind=new
if [[ -e $live ]]; then check "$live"; kind=swap; idle; fi
stage=$(mktemp -d "$store/incoming.XXXXXX")
ditto -x -k payload.zip "$stage"
new="$stage/TONFELD R6-D"
ditto -x -k notices.zip "$new/Third-party"
check "$new" candidate
if [[ $kind == swap ]]; then
    idle
    ./swap new "$new" "$old"
    ./swap swap "$old" "$live"
else
    ./swap new "$new" "$live"
fi
echo "Ready. Open PLAYER or Browser in $live."
