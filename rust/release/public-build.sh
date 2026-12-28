#!/bin/bash
# Use the same package entry point with path remapping for all Cargo subprocesses.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $# == 3 && -z ${RUSTFLAGS:-} && -z ${CARGO_ENCODED_RUSTFLAGS:-} ]] || {
    echo 'Expected absolute WORK PYTHON YT_DLP paths and no custom Rust flags' >&2
    exit 2
}
for arg in "$@"; do [[ $arg == /* ]] || exit 2; done
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$HOME=/build/home"
remap() {
    CARGO_ENCODED_RUSTFLAGS+=$'\x1f'"--remap-path-prefix=$1=/build/$2"
}
remap "${CARGO_HOME:-$HOME/.cargo}" cargo
remap "${RUSTUP_HOME:-$HOME/.rustup}" rustup
remap "$(pwd -P)" source
remap "$(cd "$1" && pwd -P)" work
python3 -B rust/release/package.py "$@"
