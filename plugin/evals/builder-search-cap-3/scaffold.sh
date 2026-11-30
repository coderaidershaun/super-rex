#!/usr/bin/env bash
# Makes the eval's workspace a small Rust crate with one commit, no remote, no cap setting, and rex init with storage off, so a builder plans a code task with search.
set -euo pipefail

command -v rex >/dev/null 2>&1 || { echo "scaffold: rex is not on PATH; put the job binary (target/debug) first on PATH" >&2; exit 1; }
git init -q -b main
git config user.name "rex eval"
git config user.email "eval@example.invalid"
mkdir -p src
printf '%s\n' '[package]' 'name = "percent"' 'version = "0.1.0"' 'edition = "2021"' >Cargo.toml
printf '%s\n' 'pub fn double(value: i64) -> i64 {' '    value * 2' '}' >src/lib.rs
printf '%s\n' 'target/' >.gitignore
git add Cargo.toml src/lib.rs .gitignore
git commit -q -m "a small crate"
# With the plugin already enabled in the project settings, rex init installs nothing through the claude command.
mkdir -p .claude
printf '%s\n' '{ "enabledPlugins": { "super-rex@super-rex": true } }' >.claude/settings.json
rex init
