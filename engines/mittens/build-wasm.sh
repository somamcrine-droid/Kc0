#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENGINE="$ROOT/engines/mittens/mittens-ccrl-2026-10-16-r2"

command -v cargo >/dev/null || { printf 'Rust stable with wasm32-unknown-unknown is required.\n' >&2; exit 1; }
command -v wasm-bindgen >/dev/null || { printf 'Install wasm-bindgen-cli 0.2.130 before building.\n' >&2; exit 1; }
rustup target list --installed | grep -qx wasm32-unknown-unknown || { printf 'Install the wasm32-unknown-unknown Rust target.\n' >&2; exit 1; }

cargo build --manifest-path "$ENGINE/Cargo.toml" --release --lib --target wasm32-unknown-unknown --target-dir "$ENGINE/target"
wasm-bindgen "$ENGINE/target/wasm32-unknown-unknown/release/mimotor_core.wasm" --target web --out-dir "$ROOT/public/mittens" --out-name mittens
