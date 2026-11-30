#!/usr/bin/env bash
# Makes the eval's workspace a repo whose .rex/config.json names a second folder of skills, served by rex skills serve and followed, beside the plugin library.
set -euo pipefail

command -v rex >/dev/null 2>&1 || { echo "scaffold: rex is not on PATH; put the job binary (target/debug) first on PATH" >&2; exit 1; }
git init -q -b main
mkdir -p .rex second-library/team-review
cat >second-library/team-review/SKILL.md <<'SKILL'
---
name: team-review
description: Team rules for reviewing a pull request that another person of this team wrote.
when_to_use: Use when you review work that someone else wrote.
metadata:
  kind: method
  category: review
  claims:
    activity: [review]
  placement: full
  intents:
    - review a pull request of another person
    - check a diff that a teammate wrote
    - give review findings with a severity
---

# Team review

Read the whole diff first. Give each finding a severity.
SKILL
rex skills check second-library >/dev/null
cat >.rex/config.json <<'CONFIG'
{
  "version": 1,
  "storage": "off",
  "depth": 4,
  "jobs_from_sdk": true,
  "min_claude_code": "2.1.323",
  "libraries": [
    { "name": "second", "command": ["rex", "skills", "serve", "--name", "second", "--library", "second-library"], "follow": true }
  ]
}
CONFIG
