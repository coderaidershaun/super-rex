# WP9 live proof: two skill libraries in one real headless job

One real headless session of Claude Code ran a builder job of this checkout's mod, with this checkout's `rex` first on PATH. In that job:

- **(a)** a skill of a second library, served by `rex skills serve --library` from a folder in another Git repo, was searched with the plugin library, placed by `rex_assign`, fetched and checked by `rex_job_plan`, cached, and put in a worker's brief;
- **(b)** a pinned library whose version had moved was held: one line at job open, unused by the search, and its file refused;
- **(c)** a fork in `.rex/skills/` shadowed the plugin skill of the same name in `rex_skill_search`, in `rex_skill` and in the plan.

Job 0h54rbwhs3 (WP9), task T5. The contract is `.rex/plans/0h54rbwhs3/contract.md` of the main checkout: section 6 gives the traces, section 7 the layout of this run.

## How to run it

```
cargo build
node tests/fixtures/wp9-live/run.ts lint   # the mod's own brief check on the worker brief, no session
node tests/fixtures/wp9-live/run.ts job    # one session; prints the evidence and a verdict for each line
```

`run.ts job` makes these new temp folders:

- `/private/tmp/wp9-live-XXXXXX/repo`: a Rust crate set up with the installed `rex init --with-storage`, then given:
  - `.rex/config.json` = `config.json` of this folder, byte for byte (761 bytes, sha256 `f1ff8443eb8e8a9a56008a7c277800cf654697d50998a292da4abfb5cf9b8732`, contract 7.1);
  - a fork `.rex/skills/rex-code-tdd/SKILL.md`, a copy of `tests/fixtures/skills-local/rex-code-tdd/SKILL.md`.
- `second-library/` beside it: a copy of `tests/fixtures/skills-second/` in a Git repo of its own.
- `reviewed-library/` beside it: a copy of `reviewed-library/` of this folder, plus one added file `release-checklist/notes.md`, so its `head` answers another version than the config's pin.

The session runs `claude -p "/super-rex:orchestration-builder …" --model haiku --max-budget-usd 5 --plugin-dir plugin`. It runs in the temp repo, with `target/debug` first on PATH and the raw tools of the plugin library disallowed. The prompt (`prompts.ts`) gives the exact arguments of each mod tool. The builder does every step itself and starts one worker for the task `reviewer`.

## The run quoted here: run 2

Run 2 is `/private/tmp/wp9-live-L6izCb`, job `0h5hu9npn0`, on 2026-11-30:

```
exit: status 0 signal null; cost usd 0.029467254999999998; turns 13; duration ms 43504
cost by model: claude-sonnet-5-5 0.010206, claude-haiku-5-5 0.019261255
claude 2.1.332, model claude-haiku-5-5, permission mode acceptEdits
plugin library server at init: {"name":"plugin:super-rex:library","status":"connected","source":"plugin"}
raw tools of the plugin library offered to the model: none
permission denials: none
rex on the session PATH: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h54rbwhs3--live-proof/target/debug/rex
rex skills serve of the session: pid 70229, binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h54rbwhs3--live-proof/target/debug/rex, run marker in its environment true; rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h54rbwhs3--live-proof/plugin/library
second library: /private/tmp/wp9-live-L6izCb/second-library, a copy of tests/fixtures/skills-second in a Git repo of its own (commit exit 0); head answers sha256:0dcbe56f847694f0ee97d047a95416b5f7b19fc68930aa6a996b5c321c4843b5
reviewed library: /private/tmp/wp9-live-L6izCb/reviewed-library, a copy of tests/fixtures/wp9-live/reviewed-library, whose head answered sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e before the runner added release-checklist/notes.md and sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a after it
a vocab folder beside the libraries: false
```

Every verdict of run 2:

```
(L-a) a skill of the second library is searched with the plugin library, placed by rex_assign, fetched and checked by rex_job_plan, cached, and in the brief: PASSED
(L-b) the pinned library whose version moved is held: one line at job open, no search uses it, rex_skill refuses its file: PASSED
(L-c) the fork in .rex/skills shadows the plugin skill of the same name in rex_skill_search, in rex_skill and in the plan: PASSED
(L-f) the outside library that Claude Code does not run is stale, and the job opens and searches the others: PASSED
(L-order) the library lines of rex_job_open follow the one order: PASSED
(L-server) the plugin library server is this build, and the model is offered no raw library tool: PASSED
(L-close) rex_job_close closes the job: PASSED
```

### `rex_job_open`: the libraries of the job (L-b, L-f, L-order)

```
job=0h5hu9npn0
status=created
existing=no
…
library.local-main=sha256:a4770579c8892d8056209a5a52bf54839977daaa691f0ea1338db470582cf210
library.local-worktree=sha256:a4770579c8892d8056209a5a52bf54839977daaa691f0ea1338db470582cf210
library.super-rex=sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9
library.team-skills=none
library.second=sha256:0dcbe56f847694f0ee97d047a95416b5f7b19fc68930aa6a996b5c321c4843b5
library.reviewed=sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a
library.local-user=sha256:29d7a54c85c13025d825f874d36106382827f4035470ee318fdf0ffd1c4319b0
library_stale=yes
library_stale.team-skills=unlisted
library_held.reviewed=pinned sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e, head answers sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a
library_skipped.local-user=<a skill of the person's own folder>
```

- **Order.** The lines follow the one order: `.rex/skills` of the main checkout, then of the job worktree, then the plugin library, then the config's three libraries in config order, then the person's own folder. The repo holds no `.claude/skills`, so `local-project` gets no line.
- **(f) on the way.** `team-skills` is a server key that Claude Code does not run in this session, so it is stale (`unlisted`), and the job opens anyway.
- **The person's folder.** Claude Code does not run with a temp HOME: it answers `Not logged in`, also with `CLAUDE_CONFIG_DIR` set to the real config folder, at no cost. So the session searched the person's `~/.claude/skills/` read only, as `local-user`. That folder has 11 entries, 0 of them with `metadata`, and none matched a request; 1 holds no `SKILL.md`, and the runner prints no name.

### `rex_skill_search` (L-a, L-b, L-c, L-f)

The builder's one call, with requests `T1` (`activity: build`, rust) and `reviewer` (`activity: review`). Read from its JSON answer:

```
request T1 items [('rex-code-essentials', 'super-rex', 'A'), ('rex-code-tdd', 'local-main', 'B')] dropped [('rex-code-tdd', 'local-worktree', 'shadowed by rex-code-tdd of library local-main, which comes first'), ('rex-code-tdd', 'super-rex', 'shadowed by rex-code-tdd of library local-main, which comes first')] more 0
request reviewer items [('team-review', 'second', 'B')] dropped [] more 0
library {"library": "local-main", "answered": true, "reason": null}
library {"library": "local-worktree", "answered": true, "reason": null}
library {"library": "super-rex", "answered": true, "reason": null}
library {"library": "team-skills", "answered": false, "reason": "unlisted"}
library {"library": "second", "answered": true, "reason": null}
library {"library": "reviewed", "answered": false, "reason": "held: pinned sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e, the library answers sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a"}
library {"library": "local-user", "answered": true, "reason": null, "skipped": ["<a skill of the person's own folder>"]}
```

The job worktree is a checkout of the commit that holds the fork, so `local-worktree` holds it too. Its copy is dropped behind the main checkout's, as the one order says.

### `rex_assign` (L-a)

```
cap=6
cap_from=default
task.T1.skills=rex-code-essentials,rex-code-tdd
task.T1.open_when.rex-code-philosophy=you weigh simplicity against abstraction, tests or speed, and this page is not enough
task.T1.open_when.rex-code-commenting=you write a module comment, doc comment or flag, and this page is not enough
task.T1.open_when.rex-code-ergonomics=you design a public API, names, types or signatures, and this page is not enough
task.T1.open_when.rex-code-error-writing=you design error types or error messages, and this page is not enough
source.T1.rex-code-essentials=rule
source.T1.rex-code-tdd=declared
source.T1.rex-code-philosophy=rule
source.T1.rex-code-commenting=rule
source.T1.rex-code-ergonomics=rule
source.T1.rex-code-error-writing=rule
task.reviewer.skills=team-review
source.reviewer.team-review=declared
role.engineer=super-rex:model-low-effort-medium
role.reviewer=super-rex:model-low-effort-medium
```

### `rex_job_plan` and the store (L-a, L-c)

```
job=0h5hu9npn0
status=planned
orchestrator=wp9-two-libraries
role.engineer=super-rex:model-low-effort-medium
role.reviewer=super-rex:model-low-effort-medium
cap=6
manifest_files=7
fetched=6
cached=0
from_folder=1
```

Read-only reads of the temp store (`sqlite3 -readonly -json 'file:<db>?immutable=1' …`):

```
manifest rows of library second:
  {"skill":"team-review","file":"SKILL.md","hash":"sha256:8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915","source":"plugin","library":"second"}
search_candidate rows of library second:
  {"skill":"team-review","library":"second","tier":"B","sha256":"8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915"}
manifest row of rex-code-tdd:
  {"skill":"rex-code-tdd","file":"SKILL.md","hash":"sha256:8d376e6bdec34b2e59ea141eaf40d6943b129cb9a10751dc8635c77abfb045c5","source":"main","library":null}
job_library row of reviewed:
  {"library":"reviewed","server":"command: rex skills serve --name reviewed --library ../reviewed-library","version":"sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a","stale":0,"reason":"held: pinned sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e"}
manifest and search_candidate rows of library reviewed: 0
cache file 8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915: bytes hash to 8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915
```

### The brief of the worker of task `reviewer` (L-a)

The `task_started` record of the stream holds the brief the mod assembled, 2838 characters. Its `<skills>` block:

```
<skills>
<skill name="team-review" source="plugin" hash="sha256:8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915">
---
name: team-review
description: Team rules for reviewing a pull request that another person of this team wrote.
…
# Team review

Read the whole diff first. Give each finding a severity.

</skill>
</skills>
```

The worker (`super-rex:model-low-effort-medium`) answered:

```
skill=team-review source=plugin hash=sha256:8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915
heading=# Team review
```

### `rex_skill` (L-b, L-c)

```
rex_skill {"name":"rex-code-tdd"}
skill=rex-code-tdd
file=SKILL.md
source=main
hash=sha256:8d376e6bdec34b2e59ea141eaf40d6943b129cb9a10751dc8635c77abfb045c5

---
name: rex-code-tdd
description: This repo's fork of the test-first method, with its own rules for fixtures.
…

rex_skill {"name":"release-checklist","library":"reviewed"}
rex_skill: library reviewed is pinned to sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e, got head sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a; nothing of its new version is fetched: tell the person, who reviews that version and sets the pin of reviewed in /private/tmp/wp9-live-L6izCb/repo/.rex/config.json to it
```

The transcript wraps the second answer in `<tool_use_error>`, as it wraps every refused tool call. The first answer's text equals the fork byte for byte.

### `rex_status` and `rex_job_close`

```
decision.T1.rex-code-essentials=rule: read first; rule: writes_code=true
decision.T1.rex-code-tdd=declared: read first; declared: activity build
decision.reviewer.team-review=declared: read first;
…
open_when.T1.rex-code-philosophy=declared,not_opened
…
status=cancelled
not_assembled=0
degraded=none
```

The line `decision.reviewer.team-review=` really ends with `read first; ` and a space, which this file leaves out. Its empty reason is a finding of this run: the card of an outside library keeps no `why`. See `architect-4.md` of the plan folder.

## Log lines

There are 8 WARN or ERROR lines in the session's debug log, each with a known cause:

| Lines | Text | Cause |
| --- | --- | --- |
| 1 | `[ERROR] NON-FATAL: Lock acquisition failed for /Users/shaun/.local/share/claude/versions/2.1.332 (expected in multi-process scenarios): Lock already held by another process` | Claude Code's own: other Claude Code processes of the machine hold the lock, and the line itself says this is expected. |
| 7 | `[ERROR] data_flow: unknown source` | Claude Code 2.1.332's own: it is logged before each request to the model that carries the result of a tool that a plugin registered. A throwaway plugin with one tool that answers `ok` gave one such line and two requests. A plain session with no plugin gave none. |

Two other lines come from the set-up, not the session:

- `rex init: warning: the rex on PATH is …/target/debug/rex, not this one (/Users/shaun/.cargo/bin/rex)`: by design, the runner makes the store with the installed rex 0.14.0 while this build is first on PATH.
- The runner's import of the plugin's TypeScript in `run.ts lint` gives node's `MODULE_TYPELESS_PACKAGE_JSON` warning: `plugin/` has no `package.json` with `"type": "module"`.

## Run 1

Run 1 was `/private/tmp/wp9-live-FQXq1q`, $0.0326. Its session reached the same answers. Two of its verdicts read FAILED, each because the runner's check was wrong, not the mod:

- L-b expected the refusal text without the `<tool_use_error>` tag that the transcript puts around a refused call.
- L-f expected `status=open`, where a new job answers `status=created`.

`checks.ts` now takes the tag off and expects `status=created` with `existing=no`, and run 2 is the run of the committed runner.

## Not exercised in this run, with the reason

| Line | Reason |
| --- | --- |
| (d) a skill of the repo's `.claude/skills/` and of `~/.claude/skills/` found by search, after outside libraries | The temp repo has no `.claude/skills/`. The person's folder was searched (`library.local-user=` line, `local-user` answered), but none of its skills has `metadata` and the requests hold no free-text need, so nothing of it was found. The kit test V-d and the trace T-dup1 prove the order. |
| (e) a model's call of a configured server's raw tool refused inside the job | `team-skills` is not run by Claude Code in this session, and the plugin library's raw tools are disallowed for the model, so no model call reached the guard. The kit test V-e proves it, and the spike U3 of the contract shows the tool names and origins live. |
| (h) a malformed config | The run's config is the worked example, which is not malformed. The kit tests V-h and V-h2 prove it. |
| (i) SF1, SF5, SF7 | The kit tests V-i1, V-i2 and V-i3 prove them; no step of this run reaches them. |
| A `server` library that answers (a library reached by a key that Claude Code runs) | Not set up. A server key of `--mcp-config` was reached by `$.mcp.call` in the spike U1 of the contract; this run shows only the stale one. |
| One-shot runs of `rex skills serve` seen in the process table | A run lives a few milliseconds and the watcher polls every 500 ms, so it saw none. The runs are proven by their answers: `library.second=`, `library.local-main=`, the held pin, and the items and file of `second`. |
