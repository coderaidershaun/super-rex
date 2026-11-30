# WP10, live: a headless builder of release 0.15.0 plans at the default cap of 3 and gives its reviewer rex-pr-review from search

Run on 2026-11-30 on branch `rex/0h5q154drs` at commit `b670516` (release 0.15.0), with this runner on top. Tools: Claude Code 2.1.332 (model `claude-opus-5-5` for the builder), node v24.4.0, tsc 5.7.3, sqlite3 3.43.2. The `rex` of the nested session is `target/debug/rex` of the job worktree, built by `cargo build` (`rex 0.15.0`), first on PATH only in the child's environment (the installed `rex` is 0.14.0 and has no `rex skills serve`). The session loads only this checkout's plugin through `--plugin-dir`: its init record shows one super-rex plugin, `super-rex@inline` version `0.15.0` at `<worktree>/plugin`, and the server `plugin:super-rex:library` connected.

## How to run it

```
cargo build
node tests/fixtures/wp10-live/run.ts                      # one nested session; prints the evidence and a verdict per line
node tests/fixtures/wp10-live/run.ts check <temp repo>    # reads the verdicts again from the saved transcript and the kept store
```

The runner makes a temp Git repo `/private/tmp/wp10-live-<marker>-XXXXXX` (a tiny Rust crate whose `ratio_percent` overflows `u32`) and sets it up with `rex init --with-storage` of this build. That writes `.rex/config.json` with `jobs_from_sdk: true` and no `skill_cap`. The child environment has no `REX_` or `CLAUDE` variable of this session, except `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1`, which names no job, tree, agent or session. The runner adds `REX_STORE=<temp repo>/.rex`, `WP10_LIVE_MARKER=<marker>` and this build first on PATH, and sets no `REX_SKILL_CAP`. Each run has a fresh random marker. It is in the temp repo's name, the set-up commit, the child environment, the prompt, and from there the stored request of the job. The session has `--max-budget-usd 8`. The runner kills it at 30 minutes and polls the temp store's `job_transition` every 3 seconds. At the first row with `to_status = 'planned'` it stops the session with SIGTERM, so no prompt tells the builder when to stop.

Nested sessions used: 1 of the 3 allowed. That one run passed every line, so no second run was needed.

## The prompt

The whole prompt is the slash command and a small fix with a test. It names no skill and gives no tool argument. It asks in plain words for a reviewer who did not write the fix, so that the plan has a reviewer task:

```text
/super-rex:orchestration-builder Fix ratio_percent in src/lib.rs of this Rust crate: part * 100 overflows u32 when part is large. Compute it in u64 so it cannot overflow, and add a unit test with a large part. A reviewer who did not write the fix must check it before the job ends. merge: no. Run tag 5ea115e3-e557-4515-87d9-27fde0bd8b14.
```

The builder's briefs to its two sub-agents do not name the skill either: `rex-pr-review` occurs 0 times in the brief of the decision agent ("Decide plan for ratio fix", 5,011 characters) and 0 times in that of the challenger (2,788 characters), counted from the transcript's `Agent` calls. The decision agent read the stage files itself with `rex_skill`: `stages/1-skills/assign.md`, `stages/3-orchestration/build-new.md`, `stages/3-orchestration/role-skills.md`, `rex-skill-language`, `stages/3-orchestration/briefs.md`.

## Verdicts

Run 1: temp repo `/private/tmp/wp10-live-5ea115e3-PBAxUL`, marker `5ea115e3-e557-4515-87d9-27fde0bd8b14`, job `0h5tzqrxvs`, session `c0498d78-f89a-4513-bbb1-b52a5d19bd3a`.

| Line | Verdict | Proof (quoted from the runner output below) |
| --- | --- | --- |
| (a) The whole prompt, with `grep -c rex-pr-review` = 0 | PASSED | prompt above; `grep -c rex-pr-review /private/tmp/wp10-live-5ea115e3-PBAxUL-logs/prompt.txt: 0`; `grep -c -E 'rex_\|mcp__\|skill\|\{' …/prompt.txt: 0` (no tool name, skill word or JSON argument) |
| (b) The nested job reached status=planned, with the job ID and the marker | PASSED | `job_transition` of job `0h5tzqrxvs`: `{"from_status":"created","to_status":"planned","event":"job plan","at":"2026-11-30T15:10:35.018Z"}`; `job` row `{"id":"0h5tzqrxvs","origin":"sdk","status":"planned","work_type":"fix",…,"orchestrator_name":"engineer-then-reviewer","request":"Fix ratio_percent … merge: no. Run tag 5ea115e3-e557-4515-87d9-27fde0bd8b14."}`; `rex job show 0h5tzqrxvs` prints `status=planned` |
| (c) `cap=3` and `cap_from=default` | PASSED | both `rex_assign` answers: `cap=3 cap_from=default`; `rex_job_plan` answer: `cap=3 … status=planned` (`rex_job_plan` gives no `cap_from` line); `REX_SKILL_CAP in the session environment: unset`; `skill_cap in /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/config.json: absent` |
| (d) The `rex_skill_search` answer that holds `rex-pr-review` for the reviewer task | PASSED | call of the decision agent with request `{"id":"reviewer","facts":{"writes_code":false,"languages":["rust"],"role":"reviewer"},"activity":"review",…}`; its answer: `request reviewer: {"skill":"rex-pr-review","library":"super-rex","kind":"method","category":"review","slot":"method","tier":"B","why":"declared: activity review",…,"placement":"full","words":1401}`. The challenger's own search answered the same item. Store: `search_candidate` 7 (`rex-pr-review`, `super-rex`, tier B, rank 0, request `reviewer`, call `search-1-19e42fa4`) and 15 (call `search-2-22bb2871`) |
| (e) The decision line of the reviewer task places `rex-pr-review` from search, not from `add` or an override | PASSED | decision row `{"subject":"task:reviewer","item":"skill","value":"rex-pr-review","source":"declared","reason":"declared: activity review","candidate_id":7,…,"candidate_skill":"rex-pr-review","candidate_tier":"B","candidate_request":"reviewer"}`; `rex_assign calls: 2; with rex-pr-review under add: 0; every add of every call: []`; both `rex_assign` answers: `task.reviewer.skills=rex-pr-review` and `source.reviewer.rex-pr-review=declared`; `plan_file` `{"task":"reviewer","skill":"rex-pr-review","file":"SKILL.md","placement":"full"}`; `manifest` `{"skill":"rex-pr-review","file":"SKILL.md","source":"plugin","library":"super-rex","hash":"sha256:2e3d651c…"}` |
| (f) Spend and time of the nested session against $8 and 30 minutes | PASSED | `spend: $1.62 (store at list prices, a lower bound: the session was stopped before its result record)`, from `session_tokens` 396040800 + `sub_agent_run` 748689200 (decision-maker) + 471096000 (decision-challenger) nanodollars; `time: 3.8 min from 2026-11-30T15:06:47.379Z to 2026-11-30T15:10:35.935Z`; `runner ending: stopped at planned; exit status 143` |
| (g) Home store change time and user_version before and after, equal | PASSED | before: `stat -f '%Sm %Sc' /Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db: Nov 14 23:03:00 2026 Nov 27 15:53:06 2026; … 'PRAGMA user_version': 1`; after: the same line, byte for byte |

| Check of the runner | Verdict | Proof |
| --- | --- | --- |
| Type check | PASSED | `tsc -p tests/fixtures/wp10-live; echo "tsc exit $?"` prints `tsc exit 0` |

## What the run did not exercise

- **The work after the plan.** The runner stops the session at the first `planned` row, so no engineer, reviewer or merge step ran. No line of this proof needs them. The eval sandbox finding of the release task (no `git` or `cargo` in a job worktree) does not apply here: this session ran outside the eval sandbox, and it was stopped before any worker started. The nested job stays `planned` in its temp store; it was not closed.
- **The result record of the session.** SIGTERM ends the session before Claude Code writes its `total_cost_usd`, so the spend is the store's figure at list prices, a lower bound. `--max-budget-usd 8` bounded the session all the same.

## Notes

- The skill text tells the decision agent to expect this result: `stages/3-orchestration/role-skills.md` says "Role that reviews work that it did not write: its request form has `activity` `review`. Search returns `rex-pr-review` for it. Do not `add` it." The proof is that the placement came from search: the decision row has source `declared` and points at search candidate 7, which the server's search returned for the `reviewer` request. It is not an `add` (`source` would be `override`), and no `rex_assign` call holds an `add`.
- The reviewer is a role with no task of its own, so its row is `task:reviewer` with request id `reviewer`, as `role-skills.md` teaches ("Lead, and role with `—`: it gets a request form + a search too. `id` = role name").
- The decision agent called `rex_assign` twice: once before the challenge and once after its correction. Both calls give `choices` for three tier C candidates of T1 (`rex-mermaid-diagrams`, `rex-gap-ts`, `find-docs`, each `place: no`), and no `add`.
- The challenger opened `rex-pr-review` with `rex_skill` to check the reviewer's skill.
- The temp repo, its store and the runner's files (`transcript.jsonl`, `debug.log`, `report.txt`, `run.json`) are kept under `/private/tmp/wp10-live-5ea115e3-PBAxUL` and `…-logs`.

## Runner output

The first output of the run cut each search answer at 900 characters, which hid the `rex-pr-review` item inside its single JSON line. The runner now quotes that item by itself, and lists only the super-rex servers of the init record. The block below is the output of `node tests/fixtures/wp10-live/run.ts check /private/tmp/wp10-live-5ea115e3-PBAxUL` after those two changes. It reads the same saved transcript and kept store, and its seven verdicts are the same as those of the first output (`diff` of the verdict lines: no difference). The arguments of the two `rex_assign` calls are shortened to their `tasks` field, as the runner prints them. The block was regenerated from the same saved run after a later change that stopped the runner printing a `cap_from` key for `rex_job_plan`, which that tool does not answer; the seven verdicts are unchanged.

````text
plugin: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/plugin
build: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/target/debug/rex
marker: 5ea115e3-e557-4515-87d9-27fde0bd8b14
store made by: (cd /private/tmp/wp10-live-5ea115e3-PBAxUL && REX_STORE=/private/tmp/wp10-live-5ea115e3-PBAxUL/.rex /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/target/debug/rex init --with-storage), rex 0.15.0, exit 0
  rex init: .claude/settings.local.json created
  rex init: .rex/config.json created
  rex init: plugin super-rex@super-rex skipped (already installed at project scope)
  rex init: AGENTS.md created
  rex init: .gitignore created
  rex init: .rex/rex.db created
  rex init: .pre-commit-config.yaml created
  rex init: pre-commit hooks installed
  rex init: commit .rex/config.json, AGENTS.md, .gitignore and .pre-commit-config.yaml (git add + git commit); a job works in the main checkout only when it is clean
set-up commit: exit 0
.rex/config.json: { "version": 1, "storage": "on", "depth": 4, "jobs_from_sdk": true, "auto_merge": false, "min_claude_code": "2.1.323" }
store version of the temp store: 2
command: (cd /private/tmp/wp10-live-5ea115e3-PBAxUL && PATH=/Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/target/debug:$PATH REX_STORE=/private/tmp/wp10-live-5ea115e3-PBAxUL/.rex WP10_LIVE_MARKER=5ea115e3-e557-4515-87d9-27fde0bd8b14 claude "-p" "/super-rex:orchestration-builder Fix ratio_percent in src/lib.rs of this Rust crate: part * 100 overflows u32 when part is large. Compute it in u64 so it cannot overflow, and add a unit test with a large part. A reviewer who did not write the fix must check it before the job ends. merge: no. Run tag 5ea115e3-e557-4515-87d9-27fde0bd8b14." "--model" "opus" "--max-turns" "200" "--max-budget-usd" "8" "--plugin-dir" "/Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/plugin" "--output-format" "stream-json" "--verbose" "--debug-file" "/private/tmp/wp10-live-5ea115e3-PBAxUL-logs/debug.log" "--permission-mode" "acceptEdits" "--allowedTools" "ToolSearch" "Agent" "SendMessage" "Read" "Glob" "Grep" "Write" "Edit" "Bash" "mcp__super-rex__rex_status" "mcp__super-rex__rex_skill" "mcp__super-rex__rex_job_open" "mcp__super-rex__rex_recall" "mcp__super-rex__rex_skill_search" "mcp__super-rex__rex_assign" "mcp__super-rex__rex_job_plan" "mcp__super-rex__rex_job_close" "mcp__super-rex__rex_note" "mcp__super-rex__rex_report" "mcp__super-rex__rex_raise" "mcp__super-rex__rex_ask_owner" "mcp__super-rex__rex_worktree" "mcp__super-rex__rex_continue" "mcp__super-rex__rex_cancel" "mcp__super-rex__rex_merge" "mcp__super-rex__rex_build" "--disallowedTools" "mcp__plugin_super-rex_library" "mcp__plugin_super-rex_library__*")
temp repo: /private/tmp/wp10-live-5ea115e3-PBAxUL
runner files: /private/tmp/wp10-live-5ea115e3-PBAxUL-logs
REX_, CLAUDE and marker variables of the session: CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 REX_STORE=/private/tmp/wp10-live-5ea115e3-PBAxUL/.rex WP10_LIVE_MARKER=5ea115e3-e557-4515-87d9-27fde0bd8b14
job: 0h5tzqrxvs
claude 2.1.332, model claude-opus-5-5, permission mode acceptEdits
super-rex plugins at init: [{"name":"super-rex","path":"/Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/plugin","source":"super-rex@inline","version":"0.15.0"}]
super-rex MCP servers at init: [{"name":"plugin:super-rex:library","status":"connected","source":"plugin"},{"name":"super-rex","status":"connected","source":"plugin"}]
permission denials: none
tool calls: mcp__super-rex__rex_status, mcp__super-rex__rex_skill, mcp__super-rex__rex_skill, Bash, ToolSearch, mcp__super-rex__rex_job_open, mcp__super-rex__rex_recall, mcp__super-rex__rex_skill, Bash, Agent, mcp__super-rex__rex_skill in toolu_01KHdXrE3Thrf5WB9RUXPneo, Bash in toolu_01KHdXrE3Thrf5WB9RUXPneo, ToolSearch in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill_search in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill_search in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_assign in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill in toolu_01KHdXrE3Thrf5WB9RUXPneo, Bash in toolu_01KHdXrE3Thrf5WB9RUXPneo, Write in toolu_01KHdXrE3Thrf5WB9RUXPneo, Bash in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_assign in toolu_01KHdXrE3Thrf5WB9RUXPneo, Write in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill, Agent, ToolSearch in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Bash in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Read in toolu_01UnPRKmsiEnK8dmuRCppZ8f, mcp__super-rex__rex_skill_search in toolu_01UnPRKmsiEnK8dmuRCppZ8f, mcp__super-rex__rex_status in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Bash in toolu_01UnPRKmsiEnK8dmuRCppZ8f, mcp__super-rex__rex_skill_search in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Bash in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Bash in toolu_01UnPRKmsiEnK8dmuRCppZ8f, mcp__super-rex__rex_skill in toolu_01UnPRKmsiEnK8dmuRCppZ8f, mcp__super-rex__rex_skill in toolu_01UnPRKmsiEnK8dmuRCppZ8f, mcp__super-rex__rex_skill in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Bash in toolu_01UnPRKmsiEnK8dmuRCppZ8f, Write in toolu_01UnPRKmsiEnK8dmuRCppZ8f, ToolSearch, SendMessage, Read in toolu_01KHdXrE3Thrf5WB9RUXPneo, mcp__super-rex__rex_skill in toolu_01KHdXrE3Thrf5WB9RUXPneo, Bash in toolu_01KHdXrE3Thrf5WB9RUXPneo, Edit in toolu_01KHdXrE3Thrf5WB9RUXPneo, Bash in toolu_01KHdXrE3Thrf5WB9RUXPneo, Bash in toolu_01KHdXrE3Thrf5WB9RUXPneo, Read, mcp__super-rex__rex_job_plan
builder text: MERGE = no. Recall next, and read the decide step.
builder text: Same ratings as decision-maker, so same grid agent.
builder text: Waiting for the decision agent to return the corrected block.

(a) the prompt is the slash command and a small request, with no skill name and no tool argument: PASSED
    prompt, whole: /super-rex:orchestration-builder Fix ratio_percent in src/lib.rs of this Rust crate: part * 100 overflows u32 when part is large. Compute it in u64 so it cannot overflow, and add a unit test with a large part. A reviewer who did not write the fix must check it before the job ends. merge: no. Run tag 5ea115e3-e557-4515-87d9-27fde0bd8b14.
    grep -c rex-pr-review /private/tmp/wp10-live-5ea115e3-PBAxUL-logs/prompt.txt: 0
    grep -c -E 'rex_|mcp__|skill|\{' /private/tmp/wp10-live-5ea115e3-PBAxUL-logs/prompt.txt: 0
    session id of the nested session: c0498d78-f89a-4513-bbb1-b52a5d19bd3a
(b) the nested job reached status=planned: PASSED
    marker of the run: 5ea115e3-e557-4515-87d9-27fde0bd8b14
    the runner saw planned first at: 2026-11-30T15:10:35.521Z {"job_id":"0h5tzqrxvs","from_status":"created","to_status":"planned","event":"job plan","at":"2026-11-30T15:10:35.018Z"}
    job_transition: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT from_status, to_status, event, at FROM job_transition WHERE job_id = '0h5tzqrxvs' ORDER BY id"
      {"from_status":null,"to_status":"created","event":"job open","at":"2026-11-30T15:07:02.440Z"}
      {"from_status":"created","to_status":"planned","event":"job plan","at":"2026-11-30T15:10:35.018Z"}
    job: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT id, origin, status, work_type, size, consequence, languages, merge_agreed, merge_source, orchestrator_name, request FROM job"
      {"id":"0h5tzqrxvs","origin":"sdk","status":"planned","work_type":"fix","size":"small","consequence":"low","languages":"rust","merge_agreed":0,"merge_source":"sdk-prompt","orchestrator_name":"engineer-then-reviewer","request":"Fix ratio_percent in src/lib.rs of this Rust crate: part * 100 overflows u32 when part is large. Compute it in u64 so it cannot overflow, and add a unit test with a large part. A reviewer who did not write the fix must check it before the job ends. merge: no. Run tag 5ea115e3-e557-4515-87d9-27fde0bd8b14."}
    (cd /private/tmp/wp10-live-5ea115e3-PBAxUL && REX_STORE=/private/tmp/wp10-live-5ea115e3-PBAxUL/.rex /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h5q154drs/target/debug/rex job show 0h5tzqrxvs), exit 0:
      job=0h5tzqrxvs
      status=planned
      stored_status=planned
(c) rex_assign and rex_job_plan answer cap=3 and cap_from=default: PASSED
    expected: cap=3 cap_from=default
    rex_assign answer of toolu_01P2o3yCG2x3GMZnyogZtv94: cap=3 cap_from=default
    rex_assign answer of toolu_01CSzMUBDRwdTNMZYnsXcdUY: cap=3 cap_from=default
    rex_job_plan answer of toolu_01K7XjDkFuvG2LPoamBioTVQ: cap=3 status=planned
    REX_SKILL_CAP in the session environment: unset
    skill_cap in /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/config.json: absent
(d) a rex_skill_search answer holds rex-pr-review for the reviewer request: PASSED
    rex_skill_search calls: 4; answers that hold rex-pr-review: 2
    call toolu_015dLqU8M2KEFRLXSQWgnT6r by sub-agent of tool use toolu_01KHdXrE3Thrf5WB9RUXPneo (super-rex:model-high-effort-medium, description "Decide plan for ratio fix", brief line 1 "Task: decision-maker"), arguments: {"requests":[{"id":"T1","facts":{"writes_code":true,"languages":["rust"]},"activity":"fix","artefacts":["unit-test"],"needs":["integer overflow: widen to u64 and state the narrowing rule back to u32"],"evidence":[{"term":"fix","quote":"Fix ratio_percent in src/lib.rs of this Rust crate: part * 100 overflows u32"},{"term":"unit-test","quote":"add a unit test with a large part"}]},{"id":"reviewer","facts":{"writes_code":false,"languages":["rust"],"role":"reviewer"},"activity":"review","evidence":[{"term":"review","quote":"A reviewer who did not write the fix must check it before the job ends"}]}],"limit":10}
    items of its answer that name rex-pr-review:
      request reviewer: {"skill":"rex-pr-review","library":"super-rex","kind":"method","category":"review","slot":"method","tier":"B","why":"declared: activity review","card":"Optional review of one pull request or branch range by an agent that wrote none of it: proven findings, PASS or FIX, one comment, no changes.","placement":"full","words":1401}
    call toolu_019m4NScNtm5gMBjmNybTMLn by sub-agent of tool use toolu_01UnPRKmsiEnK8dmuRCppZ8f (super-rex:model-high-effort-medium, description "Challenge the job decision", brief line 1 "Task: decision-challenger"), arguments: {"requests":[{"id":"T1","activity":"fix","facts":{"writes_code":true,"languages":["rust"]},"artefacts":["unit-test"],"touches":["arithmetic-overflow"],"needs":["integer overflow safe widening u32 to u64","narrowing back to u32"],"evidence":[{"term":"fix","quote":"Fix ratio_percent in src/lib.rs"},{"term":"unit-test","quote":"add a unit test with a large part"},{"term":"arithmetic-overflow","quote":"part * 100 overflows u32 when part is large"}]},{"id":"reviewer","activity":"review","facts":{"writes_code":false,"languages":["rust"]},"needs":["check overflow fix and its test"],"evidence":[{"term":"review","quote":"A reviewer who did not write the fix must check it before the job ends"}]}],"limit":10}
    items of its answer that name rex-pr-review:
      request reviewer: {"skill":"rex-pr-review","library":"super-rex","kind":"method","category":"review","slot":"method","tier":"B","why":"declared: activity review","card":"Optional review of one pull request or branch range by an agent that wrote none of it: proven findings, PASS or FIX, one comment, no changes.","placement":"full","words":1401}
    search candidates of rex-pr-review: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT c.id AS candidate_id, c.skill, c.library, c.tier, c.slot, c.rank, q.request, q.form, sc.call, sc.agent_id FROM search_candidate c JOIN search_request q ON q.id = c.request_id JOIN search_call sc ON sc.id = q.call_id WHERE sc.job_id = '0h5tzqrxvs' AND c.skill = 'rex-pr-review' ORDER BY c.id"
      {"candidate_id":7,"skill":"rex-pr-review","library":"super-rex","tier":"B","slot":"method","rank":0,"request":"reviewer","form":"{\"id\":\"reviewer\",\"facts\":{\"writes_code\":false,\"languages\":[\"rust\"],\"role\":\"reviewer\",\"repo_has\":[\".gitignore\",\".pre-commit-config.yaml\",\"AGENTS.md\",\"Cargo.toml\",\"README.md\"],\"repo_dependencies\":[]},\"activity\":\"review\",\"evidence\":[{\"term\":\"review\",\"quote\":\"A reviewer who did not write the fix must check it before the job ends\"}]}","call":"search-1-19e42fa4","agent_id":"aa66544af0c2df661"}
      {"candidate_id":15,"skill":"rex-pr-review","library":"super-rex","tier":"B","slot":"method","rank":0,"request":"reviewer","form":"{\"id\":\"reviewer\",\"activity\":\"review\",\"facts\":{\"writes_code\":false,\"languages\":[\"rust\"],\"repo_has\":[\".gitignore\",\".pre-commit-config.yaml\",\"AGENTS.md\",\"Cargo.toml\",\"README.md\"],\"repo_dependencies\":[]},\"needs\":[\"check overflow fix and its test\"],\"evidence\":[{\"term\":\"review\",\"quote\":\"A reviewer who did not write the fix must check it before the job ends\"}]}","call":"search-2-22bb2871","agent_id":"a0c31aa6bbdd7a429"}
(e) the decision of the reviewer task places rex-pr-review from search, not from add or an override: PASSED
    decision rows of rex-pr-review: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT d.subject, d.item, d.value, d.source, d.reason, d.candidate_id, d.declared_by, d.at, c.skill AS candidate_skill, c.tier AS candidate_tier, q.request AS candidate_request FROM decision d LEFT JOIN search_candidate c ON c.id = d.candidate_id LEFT JOIN search_request q ON q.id = c.request_id WHERE d.job_id = '0h5tzqrxvs' AND (d.value = 'rex-pr-review' OR d.item LIKE '%rex-pr-review%') ORDER BY d.at"
      {"subject":"task:reviewer","item":"skill","value":"rex-pr-review","source":"declared","reason":"declared: activity review","candidate_id":7,"declared_by":null,"at":"2026-11-30T15:07:33.567Z","candidate_skill":"rex-pr-review","candidate_tier":"B","candidate_request":"reviewer"}
    rex_assign calls: 2; with rex-pr-review under add: 0; every add of every call: []
    rex_assign toolu_01P2o3yCG2x3GMZnyogZtv94 by sub-agent of tool use toolu_01KHdXrE3Thrf5WB9RUXPneo (super-rex:model-high-effort-medium, description "Decide plan for ratio fix", brief line 1 "Task: decision-maker"), tasks: [{"id":"T1","role":"engineer","writes_code":true,"langs":["rust"],"choices":[{"skill":"rex-mermaid-diagrams","place":"no","confirm":"no","reason":"The fix of one arithmetic line draws no diagram."},{"skill":"rex-gap-ts","place":"no","confirm":"no","reason":"The crate is Rust only; no TypeScript code."},{"skill":"find-docs","place":"no","confirm":"no","reason":"Uses only std integer conversions; no outside library docs needed."}]},{"id":"reviewer","role":"reviewer","writes_code":false,"langs":["rust"]}]
    rex_assign toolu_01CSzMUBDRwdTNMZYnsXcdUY by sub-agent of tool use toolu_01KHdXrE3Thrf5WB9RUXPneo (super-rex:model-high-effort-medium, description "Decide plan for ratio fix", brief line 1 "Task: decision-maker"), tasks: [{"id":"T1","role":"engineer","writes_code":true,"langs":["rust"],"choices":[{"skill":"rex-mermaid-diagrams","place":"no","confirm":"no","reason":"The fix of one arithmetic line draws no diagram."},{"skill":"rex-gap-ts","place":"no","confirm":"no","reason":"The crate is Rust only; no TypeScript code."},{"skill":"find-docs","place":"no","confirm":"no","reason":"Uses only std integer conversions; no outside library docs needed."}]},{"id":"reviewer","role":"reviewer","writes_code":false,"langs":["rust"]}]
    answer of rex_assign toolu_01P2o3yCG2x3GMZnyogZtv94, lines that hold rex-pr-review:
      task.reviewer.skills=rex-pr-review
      source.reviewer.rex-pr-review=declared
    answer of rex_assign toolu_01CSzMUBDRwdTNMZYnsXcdUY, lines that hold rex-pr-review:
      task.reviewer.skills=rex-pr-review
      source.reviewer.rex-pr-review=declared
    plan_file rows of rex-pr-review: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT task, skill, file, placement, origin FROM plan_file WHERE job_id = '0h5tzqrxvs' AND skill = 'rex-pr-review'"
      {"task":"reviewer","skill":"rex-pr-review","file":"SKILL.md","placement":"full","origin":null}
    manifest rows of rex-pr-review: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT skill, file, source, library, hash FROM manifest WHERE job_id = '0h5tzqrxvs' AND skill = 'rex-pr-review'"
      {"skill":"rex-pr-review","file":"SKILL.md","source":"plugin","library":"super-rex","hash":"sha256:2e3d651c5ea59286d4f990a2ccc8b61684b937b8ecc1d59c4c36e3f65e1626a8"}
(f) the spend and the time of the nested session are under the limits: PASSED
    spend: $1.62 (store at list prices, a lower bound: the session was stopped before its result record); limit $8, passed to the session as --max-budget-usd 8
    time: 3.8 min from 2026-11-30T15:06:47.379Z to 2026-11-30T15:10:35.935Z; limit 30 min, enforced by the runner
    runner ending: stopped at planned; exit status 143 signal null; result subtype none
    result record total_cost_usd: none
    session_tokens: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT cost_nanodollars, cost_unpriced_requests, tokens_provisional FROM session_tokens WHERE job_id = '0h5tzqrxvs'"
      {"cost_nanodollars":396040800,"cost_unpriced_requests":0,"tokens_provisional":1}
    sub_agent_run: sqlite3 -cmd 'PRAGMA query_only=ON' -json /private/tmp/wp10-live-5ea115e3-PBAxUL/.rex/rex.db "SELECT agent_id, role, agent_type, cost_nanodollars, cost_unpriced_requests FROM sub_agent_run WHERE job_id = '0h5tzqrxvs' ORDER BY id"
      {"agent_id":"aa66544af0c2df661","role":"decision-maker","agent_type":"super-rex:model-high-effort-medium","cost_nanodollars":748689200,"cost_unpriced_requests":0}
      {"agent_id":"a0c31aa6bbdd7a429","role":"decision-challenger","agent_type":"super-rex:model-high-effort-medium","cost_nanodollars":471096000,"cost_unpriced_requests":0}
(g) the home store change time and user_version are equal before and after: PASSED
    before: stat -f '%Sm %Sc' /Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db: Nov 14 23:03:00 2026 Nov 27 15:53:06 2026; sqlite3 -readonly /Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db 'PRAGMA user_version': 1
    after:  stat -f '%Sm %Sc' /Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db: Nov 14 23:03:00 2026 Nov 27 15:53:06 2026; sqlite3 -readonly /Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db 'PRAGMA user_version': 1
````
