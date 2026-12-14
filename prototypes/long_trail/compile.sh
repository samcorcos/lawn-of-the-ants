set -eu
cd "$(dirname "$0")"
mkdir -p target
rustc --edition 2024 -O --target wasm32-unknown-unknown --crate-type cdylib -C strip=symbols game.rs -o target/game.wasm
rustc --edition 2024 -O --test game.rs -o target/test
target/test
