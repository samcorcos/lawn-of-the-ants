#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p target
rustc --edition 2024 -O --target wasm32-unknown-unknown --crate-type cdylib -C strip=symbols game.rs -o target/game.wasm
python3 build.py "$@"
