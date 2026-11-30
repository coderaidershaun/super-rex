#!/usr/bin/env bash
# Makes the eval's workspace a repo the mod acts in, with storage off, so that a search of a session with no job reaches the plugin's library server.
set -euo pipefail

command -v rex >/dev/null 2>&1 || { echo "scaffold: rex is not on PATH; put the job binary (target/debug) first on PATH" >&2; exit 1; }
git init -q -b main
mkdir -p .rex
printf '%s\n' '{ "version": 1, "storage": "off", "depth": 4, "jobs_from_sdk": true, "min_claude_code": "2.1.323" }' >.rex/config.json
