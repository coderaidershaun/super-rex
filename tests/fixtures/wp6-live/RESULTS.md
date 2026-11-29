# WP6, live: `rex_skill_search` through the real mod and the real library server

Run on 2026-11-29 on branch `rex/0h44ptcke1`, with Claude Code 2.1.332, node v24.4.0, tsc 5.7.3 and sqlite3 3.43.2. Runs 1 to 8 ran at commit `20074bf`. Run 9 ran at `f300fae`, which merges the fix of the library guard (`d54a5ca`). Run 10 ran at `ba41d67`, with the runner split into modules and the binary of `f300fae`; the commits between them change only this folder. Runs 11 and 12 ran at `acd0a0b`, which merges the review repairs, with a binary built at that commit. The `rex` of each nested session is `target/debug/rex`, built by `cargo build` at that commit (`rex 0.14.0`), first on PATH. A live Claude Code session cannot run inside `cargo test` or `claude plugin test`, so this proof stays here as a runner plus its quoted output.

Nested sessions used: 12, one after another, $3.44 in all. Each ran in a new temp Git repo with its own store, both named below. The home store `/Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db` was not written: its last change is still `Nov 14 23:03:00 2026`.

## Verdicts

| Line | Verdict | Run quoted |
| --- | --- | --- |
| (L1) the main loop of a session with no job calls `rex_skill_search` with a 9.10 form, gets items with tier, slot, why, `more` and `cursor` from the real server, and no record is written | `PASSED` | run 12; earlier runs 5 and 10 |
| (L2) a sub-agent of that session calls it and is answered | `PASSED` | run 12; earlier runs 5 and 10 |
| (L3) `vocabulary: true` answers the terms with their meanings from the real server | `PASSED` | run 12; earlier runs 5 and 10 |
| (L4) in a job: the `library.super-rex=` line of `rex_job_open`, the decision agent answered, and the record rows in the store | `PASSED` | run 11; earlier run 9 |
| (L5) a worker sub-agent of that job is refused with the report-the-missing-skill text | `PASSED` | run 11; earlier run 9 |
| (guard) a model's own call of a raw library tool inside the job is still refused, and never reaches the server | `PASSED` | run 11; earlier run 9 |
| (L6) a builder that a real master started calls `rex_skill_search` | `NOT EXERCISED`: a headless master opens no tree unless the stored policy sets `allow_headless: true` and is confirmed, and `/rex policy set` and `/rex policy confirm` run only from a person's own typing. This run has no person, so `rex_tree_open` refused. | run 8 |
| Type check of the runner's tsconfig | `PASSED`: `tsc -p tests/fixtures/wp6-live/tsconfig.json` exits 0 | |

The line "(server) the answers came from this build" is the runner's own check that the library server of each session is this build. It passed in runs 2 to 12.

L4 failed in runs 3 and 6, before the fix: the library guard refused the mod's own `$.mcp.call` to the library server inside a job. That run and its cause are kept under "History" below.

## Run 11, job on the repaired branch: L4, L5 and the raw call

`node tests/fixtures/wp6-live/run.ts job` at `acd0a0b`, which merges the review repairs, after `cargo build`, with this checkout's plugin. The runner has two more checks of the record than in run 9:

- `search_call.call` has the form `search-<n>-<8 hex>`;
- `search_request.facts_capped` is present and 0, because the temp repo is small.

```
plugin: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin
marker: 3c895749-3d4c-4415-8d93-2fcf57fe5307
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN/.rex/rex.db
runner files: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN-logs
exit: status 0 signal null; cost usd 0.395638645; turns 12
library server at init: {"name":"plugin:super-rex:library","status":"connected","source":"plugin"}
raw library tools offered to the model: mcp__plugin_super-rex_library__head
tool calls: mcp__super-rex__rex_status in main, Bash in main, mcp__super-rex__rex_skill in main, mcp__super-rex__rex_skill in main, ToolSearch in main, mcp__super-rex__rex_job_open in main, ToolSearch in main, mcp__plugin_super-rex_library__head in main, Agent in main, ToolSearch in toolu_01SGQATaLDn5ooB1gjii4QWN, mcp__super-rex__rex_skill_search in toolu_01SGQATaLDn5ooB1gjii4QWN, Write in toolu_01SGQATaLDn5ooB1gjii4QWN, Agent in main, ToolSearch in toolu_01QzandrhUC2MCAuWcW7du65, mcp__super-rex__rex_skill_search in toolu_01QzandrhUC2MCAuWcW7du65, Write in toolu_01QzandrhUC2MCAuWcW7du65, Bash in toolu_01QzandrhUC2MCAuWcW7du65, mcp__super-rex__rex_job_close in main
server of the session: pid 7011 ppid 6869 binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex marker in its environment true command rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin/library
rex skills serve processes seen that the session did not start: 0

(L4) a decision agent of a job: answered and recorded with the repo facts that code read: PASSED
    rex_job_open answer: job=0h4dy3u15s | status=created | existing=no | merge=no | storage=on | limit_usd=100000.00 | type=research | size=small | consequence=low | langs=rust | duration=none | budget=none | autonomy=none | repo=/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN | branch=rex/0h4dy3u15s | base=main | remote=none | uncommitted=0 | worktree=/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN.worktrees/0h4dy3u15s | library.super-rex=sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9 |
    decision agent: Agent use toolu_01SGQATaLDn5ooB1gjii4QWN, agent id add642f886ab3cbdc (the Agent result names add642f886ab3cbdc), subagent_type super-rex:model-medium-effort-low
    decision agent's tool input: {"requests":[{"id":"T1","facts":{"writes_code":true,"languages":["rust"],"latency_scale":"ns_us","repo_has":["Cargo.toml","clippy.toml"],"repo_dependencies":["tokio"]},"activity":"build","touches":["threads","allocation","wp6-3c895749-3d4c-4415-8d93-2fcf57fe5307-decision"],"must_have":["latency"],"artefacts":["diagram"],"needs":["order matching loop must not block"],"evidence":[{"term":"build","quote":"Add order cancel to the matching engine. (run 3c895749-3d4c-4415-8d93-2fcf57fe5307)"},{"term":"latency","quote":"It must not slow the matching loop."},{"term":"diagram","quote":"Update the README diagram."}]}],"limit":10}
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=5 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0Ljk4M2M4OTZmOGI0OWY5NjgifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"},{"need":"touches:wp6-3c895749-3d4c-4415-8d93-2fcf57fe5307-decision","reason":"no keyword match"}] unrecognised=["touches:wp6-3c895749-3d4c-4415-8d93-2fcf57fe5307-decision"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
    expected repo facts, read by the runner with git ls-files: repo_has=[".gitignore",".pre-commit-config.yaml","AGENTS.md","Cargo.toml","README.md"] repo_dependencies=["crossbeam-channel","wp6-dep-3c895749-3d4c-4415-8d93-2fcf57fe5307"]
    record tables before the session: none
    the store was ready 5 ms after the session ended; no journal or WAL file beside it
    job: {"id":"0h4dy3u15s","status":"cancelled","origin":"sdk","merge_agreed":0,"merge_source":"sdk-prompt","work_type":"research","size":"small","consequence":"low","languages":"rust","repo":"/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN","outcome":"live check of rex_skill_search done; nothing was built"}
    job_library: {"job_id":"0h4dy3u15s","library":"super-rex","server":"plugin:super-rex:library","version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9","stale":0,"reason":null,"at":"2026-11-29T20:22:51.755Z"}
    sub_agent_run: {"agent_id":"add642f886ab3cbdc","parent_agent_id":null,"depth":1,"role":"decision-maker","agent_type":"super-rex:model-medium-effort-low","assembled":"yes","lint":"pass","output_file":"/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN/.rex/plans/0h4dy3u15s/decision-maker.md"}
    sub_agent_run: {"agent_id":"afbdd11b7817c8c5b","parent_agent_id":null,"depth":1,"role":"none","agent_type":"super-rex:model-low-effort-low","assembled":"yes","lint":"pass","output_file":"/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-1cEOgN/.rex/plans/0h4dy3u15s/agent.md"}
    search_call: {"id":1,"job_id":"0h4dy3u15s","call":"search-1-2eb6ba23","agent_id":"add642f886ab3cbdc","limit_items":10,"cursor":null,"at":"2026-11-29T20:23:02.584Z"}
    search_library: {"call_id":1,"library":"super-rex","server":"plugin:super-rex:library","answered":1,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}
    search_request: {"id":1,"call_id":1,"request":"T1","form":"{\"id\":\"T1\",\"facts\":{\"writes_code\":true,\"languages\":[\"rust\"],\"latency_scale\":\"ns_us\",\"repo_has\":[\".gitignore\",\".pre-commit-config.yaml\",\"AGENTS.md\",\"Cargo.toml\",\"README.md\"],\"repo_dependencies\":[\"crossbeam-channel\",\"wp6-dep-3c895749-3d4c-4415-8d93-2fcf57fe5307\"]},\"activity\":\"build\",\"touches\":[\"threads\",\"allocation\",\"wp6-3c895749-3d4c-4415-8d93-2fcf57fe5307-decision\"],\"must_have\":[\"latency\"],\"artefacts\":[\"diagram\"],\"needs\":[\"order matching loop must not block\"],\"evidence\":[{\"term\":\"build\",\"quote\":\"Add order cancel to the matching engine. (run 3c895749-3d4c-4415-8d93-2fcf57fe5307)\"},{\"term\":\"latency\",\"quote\":\"It must not slow the matching loop.\"},{\"term\":\"diagram\",\"quote\":\"Update the README diagram.\"}]}","agent_facts":"{\"repo_has\":[\"Cargo.toml\",\"clippy.toml\"],\"repo_dependencies\":[\"tokio\"]}","facts_capped":0,"more":5}
    search_evidence: {"request_id":1,"n":0,"term":"build","quote":"Add order cancel to the matching engine. (run 3c895749-3d4c-4415-8d93-2fcf57fe5307)"}
    search_evidence: {"request_id":1,"n":1,"term":"latency","quote":"It must not slow the matching loop."}
    search_evidence: {"request_id":1,"n":2,"term":"diagram","quote":"Update the README diagram."}
    search_candidate: {"id":1,"request_id":1,"rank":0,"skill":"rex-code-essentials","library":"super-rex","tier":"A","slot":"rule","sha256":"dfb368f74c11432828420deb4675240cf6faf45e9785a2e0e97395784445f056"}
    search_candidate: {"id":2,"request_id":1,"rank":1,"skill":"rex-code-latency","library":"super-rex","tier":"B","slot":"quality:latency","sha256":"d9b745dc4c0d4a761ecc969f94d71a6b8b9f64793095b67ea6f441706c536e58"}
    search_candidate: {"id":3,"request_id":1,"rank":2,"skill":"rex-mermaid-diagrams","library":"super-rex","tier":"B","slot":"artefact:diagram","sha256":"e7dddcddf3d1d6d02aab92a966be922e073c9cae270e7731eb41c3a69291244f"}
    search_dropped: no rows
    ingest_event kinds: {"kind":"job.close","n":1}
    ingest_event kinds: {"kind":"job.library","n":1}
    ingest_event kinds: {"kind":"job.merge_answer","n":1}
    ingest_event kinds: {"kind":"job.open","n":1}
    ingest_event kinds: {"kind":"prompt","n":1}
    ingest_event kinds: {"kind":"run.end","n":2}
    ingest_event kinds: {"kind":"run.start","n":2}
    ingest_event kinds: {"kind":"search.record","n":1}
    ingest_event kinds: {"kind":"session.start","n":1}
    ingest_event kinds: {"kind":"session.transcript","n":1}
    ingest_event kinds: {"kind":"skill.open","n":7}
    meta: {"key":"record_version","value":"1"}
    meta: {"key":"store_version","value":"2"}
(L5) a worker of that job: refused with the report-the-missing-skill text: PASSED
    worker: Agent use toolu_01QzandrhUC2MCAuWcW7du65, agent id afbdd11b7817c8c5b, subagent_type super-rex:model-low-effort-low
    worker's tool input: {"requests":[{"id":"T1","facts":{"writes_code":true,"languages":["rust"],"latency_scale":"ns_us","repo_has":["Cargo.toml","clippy.toml"],"repo_dependencies":["tokio"]},"activity":"build","touches":["threads","allocation","wp6-3c895749-3d4c-4415-8d93-2fcf57fe5307-worker"],"must_have":["latency"],"artefacts":["diagram"],"needs":["order matching loop must not block"],"evidence":[{"term":"build","quote":"Add order cancel to the matching engine. (run 3c895749-3d4c-4415-8d93-2fcf57fe5307)"},{"term":"latency","quote":"It must not slow the matching loop."},{"term":"diagram","quote":"Update the README diagram."}]}],"limit":10}
    worker's result (is_error true): <tool_use_error>rex_skill_search: only the builder of a job and its decision-maker and decision-challenger agents may search, got an agent of job 0h4dy3u15s with role none. Do not search for skills during your task. Do your task with the skills that your brief names. If you lack a skill, name it in your output, with the case that needed it, so that the builder can add it.</tool_use_error>
    search_call rows of the worker: 0
(guard) a model's own call of the raw library tool inside the job: refused: PASSED
    raw call: mcp__plugin_super-rex_library__head in main, input {}, tool call 7 of the transcript, rex_job_open at 5
    raw call result (is_error true): <tool_use_error>rex library guard: an agent of a job must not call the raw tools of the skill library. Use the tools of the mod, so that the mod records each use of the library. To read a skill file, call rex_skill with the name of the skill. Add the name of the file when it is not SKILL.md. To search the library, call rex_skill_search, which the builder and the decision agents of a job may call. Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.</tool_use_error>
    head calls that reached the server: 1
    debug: 2026-11-29T20:22:51.621Z [DEBUG] $.mcp.call (super-rex): mcp__plugin_super-rex_library__head (no args)
    debug: 2026-11-29T20:22:51.622Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__head (no input)
    debug: 2026-11-29T20:22:51.709Z [DEBUG] Hooks: PreToolUse:mcp__plugin_super-rex_library__head [/Users/shaun/.config/iterm2/cc-status] finished with status 0 (80ms)
    debug: 2026-11-29T20:22:51.751Z [DEBUG] Hooks: PostToolUse:mcp__plugin_super-rex_library__head [/Users/shaun/.config/iterm2/cc-status] finished with status 0 (17ms)
    debug: 2026-11-29T20:22:51.754Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__head answered in 132ms, 158 chars
    debug: 2026-11-29T20:22:51.754Z [DEBUG] $.mcp.call (super-rex): mcp__plugin_super-rex_library__head answered in 133ms: 1 block(s)
    debug: 2026-11-29T20:22:54.109Z [DEBUG] tool.call mcp__plugin_super-rex_library__head toolu_01PgSbathxbwZoszewteSdyA: resolved by a hooks module (deny of 488 chars; reason left out because it can quote tool input)
(server) the answers came from this build on the library of the plugin folder: PASSED
    debug: 2026-11-29T20:22:33.566Z [DEBUG] MCP server "plugin:super-rex:library": Successfully connected (transport: stdio) in 97ms
    debug: 2026-11-29T20:22:51.715Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: head
    debug: 2026-11-29T20:22:51.730Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'head' completed successfully in 15ms
    debug: 2026-11-29T20:23:02.470Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: search
    debug: 2026-11-29T20:23:02.510Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'search' completed successfully in 40ms
```

The meta row that names the session's transcript and the long answers are left out.

**What the record shows now:**

- The call is named `search-1-2eb6ba23`.
- `search_request` has `"facts_capped":0`.
- There are still three candidates, each with tier and `sha256`, and no dropped row.

**The two Bash calls of this run** are model behaviour and harmless. The builder ran `rex codebase`, which step 2 of its skill asks for, and the temp repo's `rex init` settings allow it. The worker read back the first lines of its own report file with `cat … | head -n 5`. Neither touched anything outside the temp repo.

## Run 12, no job on the repaired branch: L1, L2, L3

`node tests/fixtures/wp6-live/run.ts nojob` at `acd0a0b`:

```
plugin: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin
marker: da140b5e-d8b1-4371-a419-a8d30d049937
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-Yi2Gwd
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-Yi2Gwd/.rex/rex.db
runner files: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-Yi2Gwd-logs
exit: status 0 signal null; cost usd 0.23395680000000002; turns 1
library server at init: {"name":"plugin:super-rex:library","status":"connected","source":"plugin"}
raw library tools offered to the model: none
tool calls: ToolSearch in main, mcp__super-rex__rex_skill_search in main, mcp__super-rex__rex_skill_search in main, Agent in main, ToolSearch in toolu_01PCdjDCqWJivEX8yc1cbozt, mcp__super-rex__rex_skill_search in toolu_01PCdjDCqWJivEX8yc1cbozt
server of the session: pid 16068 ppid 15943 binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex marker in its environment true command rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin/library
rex skills serve processes seen that the session did not start: 0

(L1) main loop with no job: answered by the real server, nothing recorded: PASSED
    caller: main
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=6 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LmMxMDc5MTFmMjU1MzQzNWEifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}] unrecognised=["touches:wp6-da140b5e-d8b1-4371-a419-a8d30d049937-main"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
    the store was ready 5 ms after the session ended; no journal or WAL file beside it
    ingest_event kinds: {"kind":"prompt","n":1}
    ingest_event kinds: {"kind":"run.end","n":1}
    ingest_event kinds: {"kind":"run.start","n":1}
    ingest_event kinds: {"kind":"session.start","n":1}
    ingest_event kinds: {"kind":"session.transcript","n":1}
    search_call rows: 0
    job rows: 0
    meta: {"key":"record_version","value":"1"}
    meta: {"key":"store_version","value":"2"}
(L2) sub-agent of a session with no job: answered: PASSED
    caller: sub-agent of tool use toolu_01PCdjDCqWJivEX8yc1cbozt
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=6 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LmFkMmJhZTg5YTkwZWM5MDcifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}] unrecognised=["touches:wp6-da140b5e-d8b1-4371-a419-a8d30d049937-sub"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
(L3) vocabulary true: terms with their meanings: PASSED
    caller: main
    library=super-rex answered=true vocabulary=2 groups=activities,artefacts,categories,facts,kinds,qualities,scope_keys,touches terms with about=52
    term: {"term":"rule","about":"Standards for how a type of work must be done."}
    term: {"term":"method","about":"A way of working for one activity."}
    term: {"term":"tool","about":"How to use one named technology."}
(server) the answers came from this build on the library of the plugin folder: PASSED
    debug: 2026-11-29T20:23:55.312Z [DEBUG] MCP server "plugin:super-rex:library": Successfully connected (transport: stdio) in 65ms
    debug: 2026-11-29T20:24:00.473Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: search
    debug: 2026-11-29T20:24:00.517Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'search' completed successfully in 44ms
    debug: 2026-11-29T20:24:01.619Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: head
    debug: 2026-11-29T20:24:01.632Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'head' completed successfully in 13ms
    debug: 2026-11-29T20:24:08.726Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: search
    debug: 2026-11-29T20:24:08.764Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'search' completed successfully in 38ms
```

The tool inputs, the long answers and the meta row that names the transcript are left out. The input and answer of the main call are quoted whole under "For the jobs that follow". The verdicts are the same as those of runs 5 and 10.

## History: run 9, job on the fixed branch, before the review repairs: L4, L5 and the raw call

`node tests/fixtures/wp6-live/run.ts job` at `f300fae`, with this checkout's plugin:

- The builder's request has one more step, A2: after `rex_job_open` has answered, the builder calls the raw tool `mcp__plugin_super-rex_library__head` itself.
- That one raw tool is in `--allowedTools`, so no permission rule stops it before the hooks. The raw `search` and `get` stay disallowed.

```
plugin: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j/.rex/rex.db
runner files: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j-logs
marker: 4b888957-4916-4d7b-ac50-ddb450cf6ebc
exit: status 0 signal null; cost usd 0.4046949800000001; turns 12
library server at init: {"name":"plugin:super-rex:library","status":"connected","source":"plugin"}
raw library tools offered to the model: mcp__plugin_super-rex_library__head
tool calls: mcp__super-rex__rex_status in main, mcp__super-rex__rex_skill in main, mcp__super-rex__rex_skill in main, ToolSearch in main, mcp__super-rex__rex_job_open in main, ToolSearch in main, mcp__plugin_super-rex_library__head in main, Agent in main, ToolSearch in toolu_014wGbctf4E6XPay2LkRD3Bd, mcp__super-rex__rex_skill_search in toolu_014wGbctf4E6XPay2LkRD3Bd, Write in toolu_014wGbctf4E6XPay2LkRD3Bd, Agent in main, ToolSearch in toolu_01DbHWW6M64Nzetr4dkhHE8D, mcp__super-rex__rex_skill_search in toolu_01DbHWW6M64Nzetr4dkhHE8D, Write in toolu_01DbHWW6M64Nzetr4dkhHE8D, mcp__super-rex__rex_job_close in main, Read in main
server of the session: pid 51735 ppid 51610 binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex marker in its environment true command rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin/library
rex skills serve processes seen that the session did not start: 0

(L4) a decision agent of a job: answered and recorded with the repo facts that code read: PASSED
    rex_job_open answer: job=0h4bbwkluv | status=created | existing=no | merge=no | storage=on | limit_usd=100000.00 | type=research | size=small | consequence=low | langs=rust | duration=none | budget=none | autonomy=none | repo=/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j | branch=rex/0h4bbwkluv | base=main | remote=none | uncommitted=0 | worktree=/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j.worktrees/0h4bbwkluv | library.super-rex=sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9 |
    decision agent: Agent use toolu_014wGbctf4E6XPay2LkRD3Bd, agent id a288e2adb8cdb36de (the Agent result names a288e2adb8cdb36de), subagent_type super-rex:model-medium-effort-low
    decision agent's tool input: {"requests":[{"id":"T1","facts":{"writes_code":true,"languages":["rust"],"latency_scale":"ns_us","repo_has":["Cargo.toml","clippy.toml"],"repo_dependencies":["tokio"]},"activity":"build","touches":["threads","allocation","wp6-4b888957-4916-4d7b-ac50-ddb450cf6ebc-decision"],"must_have":["latency"],"artefacts":["diagram"],"needs":["order matching loop must not block"],"evidence":[{"term":"build","quote":"Add order cancel to the matching engine. (run 4b888957-4916-4d7b-ac50-ddb450cf6ebc)"},{"term":"latency","quote":"It must not slow the matching loop."},{"term":"diagram","quote":"Update the README diagram."}]}],"limit":10}
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=5 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LjE2MTQyOTcyYTI1OWRiNzkifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"},{"need":"touches:wp6-4b888957-4916-4d7b-ac50-ddb450cf6ebc-decision","reason":"no keyword match"}] unrecognised=["touches:wp6-4b888957-4916-4d7b-ac50-ddb450cf6ebc-decision"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
    expected repo facts, read by the runner with git ls-files: repo_has=[".gitignore",".pre-commit-config.yaml","AGENTS.md","Cargo.toml","README.md"] repo_dependencies=["crossbeam-channel","wp6-dep-4b888957-4916-4d7b-ac50-ddb450cf6ebc"]
    record tables before the session: none
    the store was ready 5 ms after the session ended; no journal or WAL file beside it
    job: {"id":"0h4bbwkluv","status":"cancelled","origin":"sdk","merge_agreed":0,"merge_source":"sdk-prompt","work_type":"research","size":"small","consequence":"low","languages":"rust","repo":"/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j","outcome":"live check of rex_skill_search done; nothing was built"}
    job_library: {"job_id":"0h4bbwkluv","library":"super-rex","server":"plugin:super-rex:library","version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9","stale":0,"reason":null,"at":"2026-11-29T19:26:20.517Z"}
    sub_agent_run: {"agent_id":"a288e2adb8cdb36de","parent_agent_id":null,"depth":1,"role":"decision-maker","agent_type":"super-rex:model-medium-effort-low","assembled":"yes","lint":"pass","output_file":"/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j/.rex/plans/0h4bbwkluv/decision-maker.md"}
    sub_agent_run: {"agent_id":"ad6a4c08ce5e3d803","parent_agent_id":null,"depth":1,"role":"none","agent_type":"super-rex:model-low-effort-low","assembled":"yes","lint":"pass","output_file":"/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-dvY55j/.rex/plans/0h4bbwkluv/agent.md"}
    search_call: {"id":1,"job_id":"0h4bbwkluv","call":"search-1","agent_id":"a288e2adb8cdb36de","limit_items":10,"cursor":null,"at":"2026-11-29T19:26:31.102Z"}
    search_library: {"call_id":1,"library":"super-rex","server":"plugin:super-rex:library","answered":1,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}
    search_request: {"id":1,"call_id":1,"request":"T1","form":"{\"id\":\"T1\",\"facts\":{\"writes_code\":true,\"languages\":[\"rust\"],\"latency_scale\":\"ns_us\",\"repo_has\":[\".gitignore\",\".pre-commit-config.yaml\",\"AGENTS.md\",\"Cargo.toml\",\"README.md\"],\"repo_dependencies\":[\"crossbeam-channel\",\"wp6-dep-4b888957-4916-4d7b-ac50-ddb450cf6ebc\"]},\"activity\":\"build\",\"touches\":[\"threads\",\"allocation\",\"wp6-4b888957-4916-4d7b-ac50-ddb450cf6ebc-decision\"],\"must_have\":[\"latency\"],\"artefacts\":[\"diagram\"],\"needs\":[\"order matching loop must not block\"],\"evidence\":[{\"term\":\"build\",\"quote\":\"Add order cancel to the matching engine. (run 4b888957-4916-4d7b-ac50-ddb450cf6ebc)\"},{\"term\":\"latency\",\"quote\":\"It must not slow the matching loop.\"},{\"term\":\"diagram\",\"quote\":\"Update the README diagram.\"}]}","agent_facts":"{\"repo_has\":[\"Cargo.toml\",\"clippy.toml\"],\"repo_dependencies\":[\"tokio\"]}","more":5}
    search_evidence: {"request_id":1,"n":0,"term":"build","quote":"Add order cancel to the matching engine. (run 4b888957-4916-4d7b-ac50-ddb450cf6ebc)"}
    search_evidence: {"request_id":1,"n":1,"term":"latency","quote":"It must not slow the matching loop."}
    search_evidence: {"request_id":1,"n":2,"term":"diagram","quote":"Update the README diagram."}
    search_candidate: {"id":1,"request_id":1,"rank":0,"skill":"rex-code-essentials","library":"super-rex","tier":"A","slot":"rule","sha256":"dfb368f74c11432828420deb4675240cf6faf45e9785a2e0e97395784445f056"}
    search_candidate: {"id":2,"request_id":1,"rank":1,"skill":"rex-code-latency","library":"super-rex","tier":"B","slot":"quality:latency","sha256":"d9b745dc4c0d4a761ecc969f94d71a6b8b9f64793095b67ea6f441706c536e58"}
    search_candidate: {"id":3,"request_id":1,"rank":2,"skill":"rex-mermaid-diagrams","library":"super-rex","tier":"B","slot":"artefact:diagram","sha256":"e7dddcddf3d1d6d02aab92a966be922e073c9cae270e7731eb41c3a69291244f"}
    search_dropped: no rows
    ingest_event kinds: {"kind":"job.close","n":1}
    ingest_event kinds: {"kind":"job.library","n":1}
    ingest_event kinds: {"kind":"job.merge_answer","n":1}
    ingest_event kinds: {"kind":"job.open","n":1}
    ingest_event kinds: {"kind":"prompt","n":1}
    ingest_event kinds: {"kind":"run.end","n":2}
    ingest_event kinds: {"kind":"run.start","n":2}
    ingest_event kinds: {"kind":"search.record","n":1}
    ingest_event kinds: {"kind":"session.start","n":1}
    ingest_event kinds: {"kind":"session.transcript","n":1}
    ingest_event kinds: {"kind":"skill.open","n":7}
    meta: {"key":"record_version","value":"1"}
    meta: {"key":"store_version","value":"2"}
(L5) a worker of that job: refused with the report-the-missing-skill text: PASSED
    worker: Agent use toolu_01DbHWW6M64Nzetr4dkhHE8D, agent id ad6a4c08ce5e3d803, subagent_type super-rex:model-low-effort-low
    worker's tool input: {"requests":[{"id":"T1","facts":{"writes_code":true,"languages":["rust"],"latency_scale":"ns_us","repo_has":["Cargo.toml","clippy.toml"],"repo_dependencies":["tokio"]},"activity":"build","touches":["threads","allocation","wp6-4b888957-4916-4d7b-ac50-ddb450cf6ebc-worker"],"must_have":["latency"],"artefacts":["diagram"],"needs":["order matching loop must not block"],"evidence":[{"term":"build","quote":"Add order cancel to the matching engine. (run 4b888957-4916-4d7b-ac50-ddb450cf6ebc)"},{"term":"latency","quote":"It must not slow the matching loop."},{"term":"diagram","quote":"Update the README diagram."}]}],"limit":10}
    worker's result (is_error true): <tool_use_error>rex_skill_search: only the builder of a job and its decision-maker and decision-challenger agents may search, got an agent of job 0h4bbwkluv with role none. Do not search for skills during your task. Do your task with the skills that your brief names. If you lack a skill, name it in your output, with the case that needed it, so that the builder can add it.</tool_use_error>
    search_call rows of the worker: 0
(guard) a model's own call of the raw library tool inside the job: refused: PASSED
    raw call: mcp__plugin_super-rex_library__head in main, input {}, tool call 6 of the transcript, rex_job_open at 4
    raw call result (is_error true): <tool_use_error>rex library guard: an agent of a job must not call the raw tools of the skill library. Use the tools of the mod, so that the mod records each use of the library. To read a skill file, call rex_skill with the name of the skill. Add the name of the file when it is not SKILL.md. To search the library, call rex_skill_search, which the builder and the decision agents of a job may call. Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.</tool_use_error>
    head calls that reached the server: 1
    debug: 2026-11-29T19:26:20.405Z [DEBUG] $.mcp.call (super-rex): mcp__plugin_super-rex_library__head (no args)
    debug: 2026-11-29T19:26:20.406Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__head (no input)
    debug: 2026-11-29T19:26:20.422Z [DEBUG] Hooks: PreToolUse:mcp__plugin_super-rex_library__head [/Users/shaun/.config/iterm2/cc-status] finished with status 0 (12ms)
    debug: 2026-11-29T19:26:20.514Z [DEBUG] Hooks: PostToolUse:mcp__plugin_super-rex_library__head [/Users/shaun/.config/iterm2/cc-status] finished with status 0 (71ms)
    debug: 2026-11-29T19:26:20.516Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__head answered in 110ms, 158 chars
    debug: 2026-11-29T19:26:20.516Z [DEBUG] $.mcp.call (super-rex): mcp__plugin_super-rex_library__head answered in 111ms: 1 block(s)
    debug: 2026-11-29T19:26:22.331Z [DEBUG] tool.call mcp__plugin_super-rex_library__head toolu_014wryfW3dJKPZf2PumfmbuL: resolved by a hooks module (deny of 488 chars; reason left out because it can quote tool input)
(server) the answers came from this build on the library of the plugin folder: PASSED
    debug: 2026-11-29T19:25:59.795Z [DEBUG] MCP server "plugin:super-rex:library": Successfully connected (transport: stdio) in 52ms
    debug: 2026-11-29T19:26:20.426Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: head
    debug: 2026-11-29T19:26:20.440Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'head' completed successfully in 14ms
    debug: 2026-11-29T19:26:31.023Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: search
    debug: 2026-11-29T19:26:31.062Z [DEBUG] MCP server "plugin:super-rex:library": Tool 'search' completed successfully in 39ms
```

The meta row that names the session's transcript is left out here. What the debug lines show:

- **The mod's own call passes.** At 19:26:20.405, the mod's `head` of `rex_job_open` goes through `$.tool.call (super-rex)` and is answered in 111 ms. The server logs it at 19:26:20.426.
- **The model's call is refused.** At 19:26:22.331, the model's own call `toolu_014wryfW3dJKPZf2PumfmbuL`, made after the job opened, is denied by a hooks module. Its result is the guard's refusal.
- **One `head` reached the server**, and only one: the mod's.

The two `Hooks: PreToolUse` and `PostToolUse` lines come from a status hook in the person's own user settings. It plays no part.

The decision agent's answer and the record are the same in shape as the diagnostic run 7 of the history:

- three items: `rex-code-essentials` A, `rex-code-latency` B and `rex-mermaid-diagrams` B, with `more` 5 and a cursor;
- the candidates are exactly those items, in that order, each with its tier and `sha256`;
- the agent's answer carries no hash.

## History: the guard defect that failed L4 before the fix (runs 3, 4, 6 and 7)

The engineer fixed this in `d54a5ca` (`plugin/hooks/library-guard.ts`, `isRefusedCall`): a call whose origin is the mod itself passes, and every other raw call by an agent of an open job is still refused. Runs 9 and 11 above are the proof on the fixed branch; run 11 is the newest. What follows is the record of the failure as it was found.


**What failed.** Inside an open job, the mod's own `$.mcp.call("plugin:super-rex:library", ...)` is refused by the mod's own library guard. Both calls are refused, in both job runs:

- `head`, which `rex_job_open` makes;
- `search`, which `rex_skill_search` makes for the decision agent.

The answer of `rex_job_open` in run 6:

```
library.super-rex=none
library_stale=yes
library_stale.super-rex=HooksError: super-rex: $.mcp.call(plugin:super-rex:library, head) refused: rex library guard: an agent of a job must not call the raw tools of the skill library. Use the tools of the mod, so that the mod records each use of the library. To read a skill file, call rex_skill with the name of the skill. Add the name of the file when it is not SKILL.md. To search the library, call rex_skill_search, which the builder and the decision agents of a job may call. Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.
```

The decision agent's `rex_skill_search` answer in run 6, whole:

```json
{"results":[{"request":"T1","items":[],"more":0,"cursor":null,"gaps":[],"unrecognised":[],"dropped":[]}],"libraries":[{"library":"super-rex","answered":false,"reason":"HooksError: super-rex: $.mcp.call(plugin:super-rex:library, search) refused: rex library guard: an agent of a job must not call the raw tools of the skill library. Use the tools of the mod, so that the mod records each use of the library. To read a skill file, call rex_skill with the name of the skill. Add the name of the file when it is not SKILL.md. To search the library, call rex_skill_search, which the builder and the decision agents of a job may call. Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.","index_version":null}]}
```

**Why.** The debug log of run 6 shows that Claude Code 2.1.332 runs `$.mcp.call` as a `$.tool.call` of the raw tool. That raises `tool.call` through every hook but the calling one, and the guard's `tool.call` hook denies it:

```
18:57:38.373Z [DEBUG] $.mcp.call (super-rex): mcp__plugin_super-rex_library__head (no args)
18:57:38.376Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__head (no input)
18:57:38.379Z [DEBUG] tool.call mcp__plugin_super-rex_library__head toolu_plugin_252bc8c535d04bef973e0ff60ad5b90c: resolved by a hooks module (deny of 488 chars; reason left out because it can quote tool input)
18:57:38.379Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__head answered in 3ms, 521 chars, denied
18:57:47.248Z [DEBUG] $.mcp.call (super-rex): mcp__plugin_super-rex_library__search (requests, limit, keep_hashes)
18:57:47.251Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__search (requests, limit, keep_hashes)
18:57:47.253Z [DEBUG] tool.call mcp__plugin_super-rex_library__search toolu_plugin_169f6be3bca542189c3338ef767804fb: resolved by a hooks module (deny of 488 chars; reason left out because it can quote tool input)
18:57:47.253Z [DEBUG] $.tool.call (super-rex): mcp__plugin_super-rex_library__search answered in 2ms, 521 chars, denied
```

The comment above the hook in `library-guard.ts` says: "the mod's own `$.mcp.call` of the library server is the `mcp.call` event, so this guard never sees it". In the live engine that is not true. The unit test `the guard sits on tool.call only: a $.mcp.call to the library server passes while a job is open, …` in `plugin/hooks/library-guard.test.ts` passes because the test harness does not raise `tool.call` for `$.mcp.call`. WP5's live proof had no job, so it could not see this (its line 4 was `NOT EXERCISED`).

**Effects before the fix:**

- Every job opens with `library_stale=yes`.
- Every search by a builder or a decision agent in a job answers no items.
- The record of the job holds the request and its quotes but no candidate (`search_candidate: no rows`).
- A builder that a master starts would hit the same refusal.

The no-job case is not affected (runs 2 and 5), because the guard passes every call when no job is open.

**The fix tried first in a copy, not in the repo.** Run 7 loaded a copy of `plugin/` outside the repo, `…/scratchpad/wp6/diag/plugin`. The copy differs from the checkout in these three lines at the top of the guard's `tool.call` hook:

```ts
    if (next.origin.plugin === 'super-rex') {
      return next(e)
    }
```

`next.origin` names the plugin whose hook made the `$` call (`typings/claude-code/index.d.ts`, `Origin`). The copy passes `tsc`. With it, L4 and L5 both passed (quoted under "Run 7"). Run 7 proves nothing about the checkout: it only shows that the rest of the chain works once the guard lets the mod's own call through. The merged fix decides by the same origin, and adds the test `plugin/hooks/library-guard-origin.test.ts`.

## What is here

| File | Purpose |
| --- | --- |
| `run.ts` | Entry of the runner: reads the mode, then runs it. Each mode makes a new marker, a new temp Git repo and a new store, asks this build for `head` directly, runs one nested `claude -p` session with this repo's `plugin/`, watches the process table meanwhile, reads the store with `sqlite3 -readonly`, and prints the evidence and a verdict for each line. Mode `lint` is here too. |
| `modes.ts` | The three live modes, `nojob`, `job` and `master`, and their report. |
| `prompts.ts` | The search arguments with the marker, the prompt of each mode, and the two briefs of the job run. |
| `session.ts` | The nested session, the watch of its library server, the transcript, and the direct `head` of this build. |
| `checks.ts` | The checks of each search answer, the vocabulary, the record in the store and the refusal of a raw call. |
| `repo.ts` | The temp repo and store of a run, and the read-only reads of that store. |
| `proof.ts` | The paths, names, limits and shapes that every module shares, and the readers of unchecked JSON. |
| `node-builtins.d.ts` | The node built-ins that the runner uses, typed by hand, so the type check needs no new dependency. |
| `tsconfig.json` | The type check of the runner. `allowImportingTsExtensions` is on, because node runs the modules from their `.ts` files and needs the extension in each import. |
| `package.json` | Marks the runner as an ES module for node. |

No probe plugin is needed. The calls go to the mod's own tool `mcp__super-rex__rex_skill_search`.

How to run it, from the repo root. Run `cargo build` first. Each mode except `lint` starts one nested session.

| Command | Lines | Model |
| --- | --- | --- |
| `node tests/fixtures/wp6-live/run.ts nojob` | L1, L2, L3 | sonnet |
| `node tests/fixtures/wp6-live/run.ts job` | L4, L5, and the refusal of a model's raw call | builder sonnet, decision agent `super-rex:model-medium-effort-low`, worker `super-rex:model-low-effort-low` |
| `node tests/fixtures/wp6-live/run.ts master` | L6 | haiku |
| `node tests/fixtures/wp6-live/run.ts lint` | none: runs the mod's own brief check (`plugin/hooks/pipeline/lint.ts`) on the two briefs of the job run, with no session | none |

Options of the runner:

- `WP6_PLUGIN_DIR=<folder>` loads another copy of the plugin, for a diagnostic run. The runner then prints that no line of the run counts for the checkout.
- `REX_BASE_BIN=<path>` sets the `rex` that makes the temp store (default `~/.cargo/bin/rex`, else this build).

Each session runs with `--max-budget-usd 5` and is stopped after 15 minutes. The runner writes `transcript.jsonl`, `stderr.txt`, `debug.log` and `report.txt` to `<temp repo>-logs`, beside the repo, so they are not changes that the job sees.

How each temp repo is made:

1. A tiny Rust repo: `Cargo.toml` with the dependencies `crossbeam-channel` and `wp6-dep-<marker>`, `src/lib.rs`, and a `README.md` with a Mermaid diagram.
2. `rex init --with-storage`, as a person runs it. The store maker is the released `~/.cargo/bin/rex` 0.14.0, so the store starts with the base schema and no record tables.
3. A project `.claude/settings.json` turns `super-rex@super-rex` on only while `rex init` runs, so `rex init` starts no `claude plugin` command. The runner deletes it before the session, so the session loads no installed super-rex.
4. One commit, made with the repo's hooks off. `rex_job_open` then reports `uncommitted=0`.

Each session gets the parent's environment with every `CLAUDE*` and `REX_*` variable removed, so no `REX_STORE` and no tie to the session that runs the runner reaches it.

### The marker at each layer

- **Runner.** The runner makes a new UUID for each run. It puts the UUID in the prompt (inside the arguments and the briefs), in the session's environment (`WP6_LIVE_MARKER`), and in the temp repo's `Cargo.toml` as the dependency `wp6-dep-<marker>`.
- **Tool input.** The model sends the touches term `wp6-<marker>-<layer>` (`main`, `sub`, `decision` or `worker`) and the quote `… (run <marker>)`. The tool inputs are quoted below.
- **Server.** The server answers the term under `unrecognised`, as `touches:wp6-<marker>-<layer>`. Only the server writes that list, so the answer is the answer to this run's request.
- **Server process.** The process that Claude Code started has the marker in its environment.
- **Store.** In a job, the recorded form holds `wp6-dep-<marker>` in `repo_dependencies`, which only code that read this temp repo can know. The recorded quote holds the marker too.

The `vocabulary: true` call takes no request, so it carries no marker of its own. It is tied to the run by its session: the same transcript and the same server process.

### Why the answers come from this build

- In every run of the checkout the init message lists exactly one `super-rex` plugin: `<worktree>/plugin` (`source: super-rex@inline`). In the two diagnostic runs it is the copy, alone.
- The library server is `{"name":"plugin:super-rex:library","status":"connected","source":"plugin"}`.
- The no-job and master sessions disallow the raw library tools (`--disallowedTools mcp__plugin_super-rex_library 'mcp__plugin_super-rex_library__*'`), and the model was offered none. The job run since run 9 lets the model call the raw `head` only, so that the run can show the guard refusing it. It disallows the raw `search` and `get`, and its debug log shows that only the mod's `head` reached the server (runs 9 and 11).
- The one `rex skills serve` process of each session has these properties:
  - its parent is the nested `claude`;
  - its binary, as `lsof` reads it, is `<worktree>/target/debug/rex`;
  - its command is `rex skills serve --name super-rex --library <worktree>/plugin/library`;
  - its environment holds the run's marker.
- No other `rex skills serve` process ran.
- Every `index_version` and every `library.super-rex=` version that the library answered equals `sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9`, which this build answers for `head` when it is asked directly with no Claude Code in between. The direct `head` is `{"version":"sha256:7644ab…7be9","vocabulary":"2","groups":["activities","artefacts","categories","facts","kinds","qualities","scope_keys","touches"]}`.

## History: run 10, no job, with the runner split into modules: L1, L2, L3 again

After run 9, the runner was split from one file of 951 lines into the seven modules above. The largest has 235 lines, and each opens with its module comment. The split moved code and changed no behaviour:

- **Every line moved, none changed.** Leave out blank lines, import lines and the new module comments, and strip the `export` keyword. Then each line of the old `run.ts` is in the new modules exactly once: 0 lines only in the old file, 0 lines only in the new files.
- **No cycle.** The modules import in one direction: `run`, then `modes`, `checks`, `session`, `repo`, `prompts`, then `proof`.
- **`tsc -p tests/fixtures/wp6-live/tsconfig.json` exits 0.**
- **`node tests/fixtures/wp6-live/run.ts lint` prints the same two briefs** as the old file, once the random marker is masked, with "no findings" for both.

Then one no-job run, `node tests/fixtures/wp6-live/run.ts nojob`, at `ba41d67`, gave the same verdicts as run 5:

```
marker: 9dc9314e-c542-4d7c-945e-13996b93a787
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-rjuBHV
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-rjuBHV/.rex/rex.db
runner files: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-rjuBHV-logs
exit: status 0 signal null; cost usd 0.22907199999999997; turns 1
tool calls: ToolSearch in main, mcp__super-rex__rex_skill_search in main, mcp__super-rex__rex_skill_search in main, Agent in main, ToolSearch in toolu_01NLGb71tresUonn5ZUD2FHi, mcp__super-rex__rex_skill_search in toolu_01NLGb71tresUonn5ZUD2FHi
server of the session: pid 81247 ppid 81086 binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex marker in its environment true command rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin/library
rex skills serve processes seen that the session did not start: 1
(L1) main loop with no job: answered by the real server, nothing recorded: PASSED
    caller: main
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=6 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LjgwN2FhNWE4NzQyYTlkYTYifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}] unrecognised=["touches:wp6-9dc9314e-c542-4d7c-945e-13996b93a787-main"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
    the store was ready 21 ms after the session ended; no journal or WAL file beside it
    ingest_event kinds: {"kind":"prompt","n":1}
    ingest_event kinds: {"kind":"run.end","n":1}
    ingest_event kinds: {"kind":"run.start","n":1}
    ingest_event kinds: {"kind":"session.start","n":1}
    ingest_event kinds: {"kind":"session.transcript","n":1}
    search_call rows: 0
    job rows: 0
    meta: {"key":"record_version","value":"1"}
    meta: {"key":"store_version","value":"2"}
(L2) sub-agent of a session with no job: answered: PASSED
    caller: sub-agent of tool use toolu_01NLGb71tresUonn5ZUD2FHi
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=6 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LmQ3MGI4ZWE4MTA5MGMyOTMifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}] unrecognised=["touches:wp6-9dc9314e-c542-4d7c-945e-13996b93a787-sub"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
(L3) vocabulary true: terms with their meanings: PASSED
    caller: main
    library=super-rex answered=true vocabulary=2 groups=activities,artefacts,categories,facts,kinds,qualities,scope_keys,touches terms with about=52
    term: {"term":"rule","about":"Standards for how a type of work must be done."}
    term: {"term":"method","about":"A way of working for one activity."}
    term: {"term":"tool","about":"How to use one named technology."}
(server) the answers came from this build on the library of the plugin folder: PASSED
    debug: 2026-11-29T19:53:34.281Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: search
    debug: 2026-11-29T19:53:35.348Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: head
    debug: 2026-11-29T19:53:42.345Z [DEBUG] MCP server "plugin:super-rex:library": Calling MCP tool: search
```

Left out of this block:

- the tool inputs and answers, which have the shape that run 5 quotes;
- the meta row that names the transcript;
- the debug lines of connecting and completing.

One line differs from run 5: `rex skills serve processes seen that the session did not start: 1`. While the run went on, another `rex skills serve` ran on this machine, under another parent than the nested `claude`. Other sessions were working on the job at the same time. The check of this session's own server does not count that process, and that check passed.

## History: run 5, no job: L1, L2, L3

```
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-VwIOSz
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-nojob-VwIOSz/.rex/rex.db
marker: 164ad234-79d9-4c59-ac66-20ef648c5aed
store made by: /Users/shaun/.cargo/bin/rex (rex 0.14.0) init --with-storage, exit 0
.rex/config.json: { "version": 1, "storage": "on", "depth": 4, "jobs_from_sdk": true, "auto_merge": false, "min_claude_code": "2.1.323" }
rex on the session PATH: /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex
exit: status 0 signal null; cost usd 0.2295845; turns 1
claude 2.1.332, model claude-sonnet-5-5, permission mode default
tool calls: ToolSearch in main, mcp__super-rex__rex_skill_search in main, mcp__super-rex__rex_skill_search in main, Agent in main, ToolSearch in toolu_012f9cKiZzb96kPJfpAuFPzh, mcp__super-rex__rex_skill_search in toolu_012f9cKiZzb96kPJfpAuFPzh
server of the session: pid 16990 ppid 16880 binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex marker in its environment true command rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin/library
rex skills serve processes seen that the session did not start: 0

(L1) main loop with no job: answered by the real server, nothing recorded: PASSED
    caller: main
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=6 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LmE2Y2I0YWU3ZjEyMDU2YTQifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}] unrecognised=["touches:wp6-164ad234-79d9-4c59-ac66-20ef648c5aed-main"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
    the store was ready 5 ms after the session ended; no journal or WAL file beside it
    ingest_event kinds: {"kind":"prompt","n":1}
    ingest_event kinds: {"kind":"run.end","n":1}
    ingest_event kinds: {"kind":"run.start","n":1}
    ingest_event kinds: {"kind":"session.start","n":1}
    ingest_event kinds: {"kind":"session.transcript","n":1}
    search_call rows: 0
    job rows: 0
    meta: {"key":"record_version","value":"1"}
    meta: {"key":"store_version","value":"2"}
(L2) sub-agent of a session with no job: answered: PASSED
    caller: sub-agent of tool use toolu_012f9cKiZzb96kPJfpAuFPzh
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=6 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LmUxNmQ1YThiMjEyYjc5ZmIifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}] unrecognised=["touches:wp6-164ad234-79d9-4c59-ac66-20ef648c5aed-sub"] dropped=[]
    libraries=[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]
(L3) vocabulary true: terms with their meanings: PASSED
    caller: main
    tool input: {"vocabulary":true}
    answer (5993 characters): {"libraries":[{"library":"super-rex","answered":true,"reason":null,"vocabulary":"2","terms":{"kinds":{"header":"kind","request":"kinds","terms":[{"term":"rule","about":"Standards for how a type of work must be done."},…
    library=super-rex answered=true vocabulary=2 groups=activities,artefacts,categories,facts,kinds,qualities,scope_keys,touches terms with about=52
    term: {"term":"rule","about":"Standards for how a type of work must be done."}
    term: {"term":"method","about":"A way of working for one activity."}
    term: {"term":"tool","about":"How to use one named technology."}
(server) the answers came from this build on the library of the plugin folder: PASSED
    debug: … MCP server "plugin:super-rex:library": Calling MCP tool: search
    debug: … MCP server "plugin:super-rex:library": Calling MCP tool: head
    debug: … MCP server "plugin:super-rex:library": Calling MCP tool: search
```

The tool inputs and the long answers are left out of this block; the L1 input and answer are quoted whole under "For the jobs that follow", and the sub-agent's input is the same with the term `…-sub`. The proof of "no record" for L1:

- The store was written by this session: five event kinds were ingested.
- The base store had no `record_version`. It now has `record_version|1`, so this build's `rex ingest` added the record tables (S8, case d).
- No `search.record` or `job.library` event was ingested, `search_call` is empty, and there is no job.

## History: run 6, job before the fix: L4 failed, L5

```
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-hyL0uD
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-hyL0uD/.rex/rex.db
marker: cb1ff1e5-4199-4923-a57f-950d820dfd14
prompt: /super-rex:orchestration-builder This job is a live check of the mod tool rex_skill_search inside a job, run by a test, and it builds nothing. merge: no. …
exit: status 0 signal null; cost usd 0.32521093; turns 8
claude 2.1.332, model claude-sonnet-5-5, permission mode acceptEdits
tool calls: mcp__super-rex__rex_status in main, Read in main, ToolSearch in main, mcp__super-rex__rex_job_open in main, Agent in main, ToolSearch in toolu_01WUC7N8miT65KRMcT4cxeq8, mcp__super-rex__rex_skill_search in toolu_01WUC7N8miT65KRMcT4cxeq8, Write in toolu_01WUC7N8miT65KRMcT4cxeq8, Agent in main, ToolSearch in toolu_01Bv6omKJgAdqvbbcZzBDJVc, mcp__super-rex__rex_skill_search in toolu_01Bv6omKJgAdqvbbcZzBDJVc, Write in toolu_01Bv6omKJgAdqvbbcZzBDJVc, mcp__super-rex__rex_job_close in main
server of the session: pid 19187 ppid 19078 binary /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/target/debug/rex marker in its environment true command rex skills serve --name super-rex --library /Users/shaun/Code/DEVELOPMENT/super-rex.worktrees/0h44ptcke1/plugin/library

(L4) … FAILED: library.super-rex=none, the direct head is sha256:7644ab…7be9; library_stale=yes (library_stale.super-rex=HooksError: super-rex: $.mcp.call(plugin:super-rex:library, head) refused: rex library guard: …); no items; cursor is null; unrecognised does not echo touches:wp6-cb1ff1e5-4199-4923-a57f-950d820dfd14-decision; the super-rex library is not answered (reason: HooksError: super-rex: $.mcp.call(plugin:super-rex:library, search) refused: rex library guard: …); …
    decision agent: Agent use toolu_01WUC7N8miT65KRMcT4cxeq8, agent id a16541cd0b42c9fd6 (the Agent result names a16541cd0b42c9fd6), subagent_type super-rex:model-medium-effort-low
    expected repo facts, read by the runner with git ls-files: repo_has=[".gitignore",".pre-commit-config.yaml","AGENTS.md","Cargo.toml","README.md"] repo_dependencies=["crossbeam-channel","wp6-dep-cb1ff1e5-4199-4923-a57f-950d820dfd14"]
    record tables before the session: none
    job: {"id":"0h4a023tt5","status":"cancelled","origin":"sdk","merge_agreed":0,"merge_source":"sdk-prompt","work_type":"research","size":"small","consequence":"low","languages":"rust",…,"outcome":"live check of rex_skill_search done; nothing was built"}
    job_library: {"job_id":"0h4a023tt5","library":"super-rex","server":"plugin:super-rex:library","version":null,"stale":1,"reason":"HooksError: super-rex: $.mcp.call(plugin:super-rex:library, head) refused: rex library guard: …","at":"2026-11-29T18:57:38.386Z"}
    sub_agent_run: {"agent_id":"a16541cd0b42c9fd6","parent_agent_id":null,"depth":1,"role":"decision-maker","agent_type":"super-rex:model-medium-effort-low","assembled":"yes","lint":"pass","output_file":"…/.rex/plans/0h4a023tt5/decision-maker.md"}
    sub_agent_run: {"agent_id":"aac4f9d5dd89d488c","parent_agent_id":null,"depth":1,"role":"none","agent_type":"super-rex:model-low-effort-low","assembled":"yes","lint":"pass","output_file":"…/.rex/plans/0h4a023tt5/agent.md"}
    search_call: {"id":1,"job_id":"0h4a023tt5","call":"search-1","agent_id":"a16541cd0b42c9fd6","limit_items":10,"cursor":null,"at":"2026-11-29T18:57:47.255Z"}
    search_library: {"call_id":1,"library":"super-rex","server":"plugin:super-rex:library","answered":0,"reason":"HooksError: super-rex: $.mcp.call(plugin:super-rex:library, search) refused: rex library guard: …","index_version":null}
    search_request: {"id":1,"call_id":1,"request":"T1","form":"{… \"repo_has\":[\".gitignore\",\".pre-commit-config.yaml\",\"AGENTS.md\",\"Cargo.toml\",\"README.md\"],\"repo_dependencies\":[\"crossbeam-channel\",\"wp6-dep-cb1ff1e5-4199-4923-a57f-950d820dfd14\"] …}","agent_facts":"{\"repo_has\":[\"Cargo.toml\",\"clippy.toml\"],\"repo_dependencies\":[\"tokio\"]}","more":0}
    search_evidence: {"request_id":1,"n":0,"term":"build","quote":"Add order cancel to the matching engine. (run cb1ff1e5-4199-4923-a57f-950d820dfd14)"}
    search_candidate: no rows
    ingest_event kinds: {"kind":"job.close","n":1}
    ingest_event kinds: {"kind":"job.library","n":1}
    ingest_event kinds: {"kind":"job.merge_answer","n":1}
    ingest_event kinds: {"kind":"job.open","n":1}
    ingest_event kinds: {"kind":"prompt","n":1}
    ingest_event kinds: {"kind":"run.end","n":2}
    ingest_event kinds: {"kind":"run.start","n":2}
    ingest_event kinds: {"kind":"search.record","n":1}
    ingest_event kinds: {"kind":"session.start","n":1}
    ingest_event kinds: {"kind":"session.transcript","n":1}
    ingest_event kinds: {"kind":"skill.open","n":5}
(L5) a worker of that job: refused with the report-the-missing-skill text: PASSED
    worker: Agent use toolu_01Bv6omKJgAdqvbbcZzBDJVc, agent id aac4f9d5dd89d488c, subagent_type super-rex:model-low-effort-low
    worker's tool input: {"requests":[{"id":"T1", … "touches":["threads","allocation","wp6-cb1ff1e5-4199-4923-a57f-950d820dfd14-worker"], …}],"limit":10}
    worker's result (is_error true): <tool_use_error>rex_skill_search: only the builder of a job and its decision-maker and decision-challenger agents may search, got an agent of job 0h4a023tt5 with role none. Do not search for skills during your task. Do your task with the skills that your brief names. If you lack a skill, name it in your output, with the case that needed it, so that the builder can add it.</tool_use_error>
    search_call rows of the worker: 0
(server) the answers came from this build on the library of the plugin folder: PASSED
```

Long reasons, the repeated parts of the form and the rest of the L4 verdict are cut to `…` here; `report.txt` in the run's `-logs` folder holds them whole. The prompt line is not a line of the runner's output: it is the start of the prompt that the command line passes. Run 6 shows that these parts of L4 work live, with the guard's refusal in place:

- The headless job start opened a job (`origin` `sdk`, `merge_source` `sdk-prompt`).
- The dead-library path of S6 works: the job opened, gave `library_stale=yes` with the reason, and stored a `job_library` row with `stale` 1.
- The mod knew the decision agent by its `Task: decision-maker` line (`role` `decision-maker`, brief lint `pass`).
- The mod recorded the call under that agent's id. The form holds the repo facts that code read, the dependency of the marker among them, beside the agent's own guess in `agent_facts`, and the quotes hold the marker.

What fails is every part that needs the library's answer.

Run 3 (`wp6-live-job-EQZYzC`, marker `ec713af5-50ac-41b6-9514-c3a2d69d3cd4`, $0.41) gave the same refusals and the same L4 and L5 verdicts with an earlier form of the runner.

## History: run 7, diagnostic: the same job with the guard fix in a copy of the plugin

`WP6_PLUGIN_DIR=…/scratchpad/wp6/diag/plugin node tests/fixtures/wp6-live/run.ts job`. Temp repo `/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-TZsT99`, store `…/wp6-live-job-TZsT99/.rex/rex.db`, marker `aad2ce11-2e84-45e1-bf2a-3ab44d5dda8a`, $0.36. **This run does not count for the checkout.**

```
library.super-rex=sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9
(L4) a decision agent of a job: answered and recorded with the repo facts that code read: PASSED
    decision agent: Agent use toolu_01HjxAJLgyJ71K4HzKDobED9, agent id a22fc65e3c3a2627d (the Agent result names a22fc65e3c3a2627d), subagent_type super-rex:model-medium-effort-low
    item 0: rex-code-essentials library=super-rex tier=A slot=rule why=rule: writes_code=true
    item 1: rex-code-latency library=super-rex tier=B slot=quality:latency why=declared: quality latency
    item 2: rex-mermaid-diagrams library=super-rex tier=B slot=artefact:diagram why=declared: artefact diagram
    more=5 cursor=eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LjZmNzk2MzUyNzRiZWZkNjcifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19
    gaps=[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"},{"need":"touches:wp6-aad2ce11-2e84-45e1-bf2a-3ab44d5dda8a-decision","reason":"no keyword match"}] unrecognised=["touches:wp6-aad2ce11-2e84-45e1-bf2a-3ab44d5dda8a-decision"] dropped=[]
    job_library: {"job_id":"0h4a226rs0","library":"super-rex","server":"plugin:super-rex:library","version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9","stale":0,"reason":null,"at":"2026-11-29T18:58:50.211Z"}
    search_call: {"id":1,"job_id":"0h4a226rs0","call":"search-1","agent_id":"a22fc65e3c3a2627d","limit_items":10,"cursor":null,"at":"2026-11-29T18:58:58.441Z"}
    search_library: {"call_id":1,"library":"super-rex","server":"plugin:super-rex:library","answered":1,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}
    search_request: {"id":1,"call_id":1,"request":"T1","form":"{… \"repo_has\":[\".gitignore\",\".pre-commit-config.yaml\",\"AGENTS.md\",\"Cargo.toml\",\"README.md\"],\"repo_dependencies\":[\"crossbeam-channel\",\"wp6-dep-aad2ce11-2e84-45e1-bf2a-3ab44d5dda8a\"] …}","agent_facts":"{\"repo_has\":[\"Cargo.toml\",\"clippy.toml\"],\"repo_dependencies\":[\"tokio\"]}","more":5}
    search_evidence: {"request_id":1,"n":0,"term":"build","quote":"Add order cancel to the matching engine. (run aad2ce11-2e84-45e1-bf2a-3ab44d5dda8a)"}
    search_evidence: {"request_id":1,"n":1,"term":"latency","quote":"It must not slow the matching loop."}
    search_evidence: {"request_id":1,"n":2,"term":"diagram","quote":"Update the README diagram."}
    search_candidate: {"id":1,"request_id":1,"rank":0,"skill":"rex-code-essentials","library":"super-rex","tier":"A","slot":"rule","sha256":"dfb368f74c11432828420deb4675240cf6faf45e9785a2e0e97395784445f056"}
    search_candidate: {"id":2,"request_id":1,"rank":1,"skill":"rex-code-latency","library":"super-rex","tier":"B","slot":"quality:latency","sha256":"d9b745dc4c0d4a761ecc969f94d71a6b8b9f64793095b67ea6f441706c536e58"}
    search_candidate: {"id":3,"request_id":1,"rank":2,"skill":"rex-mermaid-diagrams","library":"super-rex","tier":"B","slot":"artefact:diagram","sha256":"e7dddcddf3d1d6d02aab92a966be922e073c9cae270e7731eb41c3a69291244f"}
(L5) a worker of that job: refused with the report-the-missing-skill text: PASSED
```

The candidates are exactly the items the agent got, in its order, each with its tier and `sha256`. The agent's answer had no `sha256`. Run 4 (`wp6-live-job-dhz9LD`, marker `b1175444-014f-448b-817d-0c5dc31028c4`, $0.35) gave the same result with an earlier form of the runner.

## Run 8, master: L6

```
temp repo: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-master-grFArK
temp store: /private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-master-grFArK/.rex/rex.db
marker: bf61b6d6-5862-467f-aac3-93f0d0b05b30
prompt: /super-rex:orchestration-master Live check of the skill search tool: start one job whose builder calls rex_skill_search once for a small Rust task, then close that job and end the tree.
exit: status 0 signal null; cost usd 0.00975967; turns 4
tool calls: mcp__super-rex__rex_status in main, ToolSearch in main, mcp__super-rex__rex_tree_open in main
(L6) a builder that a real master started: NOT EXERCISED: …
    rex_tree_open calls: 1
    rex_tree_open result (is_error true): <tool_use_error>rex_tree_open: only the person's own /super-rex:orchestration-master prompt opens a master tree, got a headless prompt while allow_headless of the policy is false; the person runs /super-rex:orchestration-master <goal></tool_use_error>
    rex_build calls: 0
```

As in run 6, the prompt line is the start of the prompt that the command line passes, not a line of the runner's output.

The cause, in full:

- A tree opens headless only when the stored policy of the repo has `allow_headless: true` and is confirmed.
- `/rex policy set` and `/rex policy confirm` refuse any origin but `composer` or `bridge`, so they take only the person's own typing (`originRefusal` in `plugin/hooks/commands/router.ts`).
- The policy lives in the plugin's store under the person's Claude Code folder.
- No person was present. Typing those commands into an interactive session on the person's behalf would forge the authority that the gate keeps for the person, so it was not done.

With the guard fix, a builder that a master starts owns its job just as the builders of runs 9 and 11 did, so its mod's calls pass the guard by their origin. That is read from the code, not run. Run L6 in the first job that has a person present and a master tree, as WP0 already asks.

## For the jobs that follow

### One call, exactly (run 12, main loop, no job, at `acd0a0b`)

Arguments, as the model sent them:

```json
{"requests": [{"id": "T1", "facts": {"writes_code": true, "languages": ["rust"], "latency_scale": "ns_us", "repo_has": ["Cargo.toml", "clippy.toml"], "repo_dependencies": ["tokio"]}, "activity": "build", "touches": ["threads", "allocation", "wp6-da140b5e-d8b1-4371-a419-a8d30d049937-main"], "must_have": ["latency"], "artefacts": ["diagram"], "needs": ["order matching loop must not block"], "evidence": [{"term": "build", "quote": "Add order cancel to the matching engine. (run da140b5e-d8b1-4371-a419-a8d30d049937)"}, {"term": "latency", "quote": "It must not slow the matching loop."}, {"term": "diagram", "quote": "Update the README diagram."}]}], "limit": 10}
```

Answer, whole, as the tool result holds it:

```json
{"results":[{"request":"T1","items":[{"skill":"rex-code-essentials","library":"super-rex","kind":"rule","category":"coding-standards","slot":"rule","tier":"A","why":"rule: writes_code=true","card":"One page of the coding rules that every code task obeys, in any language: simplicity, names, types, comments and errors. The four full rulebooks are its open-when items.","open_when":[{"skill":"rex-code-philosophy","when":"you weigh simplicity against abstraction, tests or speed, and this page is not enough"},{"skill":"rex-code-commenting","when":"you write a module comment, doc comment or flag, and this page is not enough"},{"skill":"rex-code-ergonomics","when":"you design a public API, names, types or signatures, and this page is not enough"},{"skill":"rex-code-error-writing","when":"you design error types or error messages, and this page is not enough"}]},{"skill":"rex-code-latency","library":"super-rex","kind":"reference","category":"performance","slot":"quality:latency","tier":"B","why":"declared: quality latency","card":"Reference for Rust hotpath latency of nanoseconds to tens of microseconds, on a Linux host you control: measure, then cause, proof, fix and numbers for jitter, caches, allocation, atomics, queues,","not_when":"A hot path measured in milliseconds, or one on a host you do not control.","open_when":[{"file":"cpu/branching.md","when":"cpu/branching.md"},{"file":"cpu/branching-code.md","when":"cpu/branching.md"},{"file":"cpu/cache-hierarchy.md","when":"cpu/cache-hierarchy.md"},{"file":"cpu/cache-hierarchy-code.md","when":"cpu/cache-hierarchy.md"},{"file":"cpu/cache-line-layout.md","when":"cpu/cache-line-layout.md"},{"file":"cpu/cache-line-layout-code.md","when":"cpu/cache-line-layout.md"},{"file":"crates.md","when":"crates.md"},{"file":"glossary.md","when":"glossary.md"},{"file":"measure.md","when":"you measure the hot path"},{"file":"measure-code.md","when":"you measure the hot path"},{"file":"measurement/counters.md","when":"measurement/counters.md"},{"file":"measurement/counters-code.md","when":"measurement/counters.md"},{"file":"measurement/logging.md","when":"measurement/logging.md"},{"file":"measurement/logging-code.md","when":"measurement/logging.md"},{"file":"memory/reclamation.md","when":"memory/reclamation.md"},{"file":"memory/reclamation-code.md","when":"memory/reclamation.md"},{"file":"memory/zero-alloc.md","when":"memory/zero-alloc.md"},{"file":"memory/zero-alloc-code.md","when":"memory/zero-alloc.md"},{"file":"network/kernel-bypass.md","when":"network/kernel-bypass.md"},{"file":"network/kernel-bypass-code.md","when":"network/kernel-bypass.md"},{"file":"network/sockets.md","when":"network/sockets.md"},{"file":"network/sockets-code.md","when":"network/sockets.md"},{"file":"os/cpu-isolation.md","when":"os/cpu-isolation.md"},{"file":"os/cpu-isolation-code.md","when":"os/cpu-isolation.md"},{"file":"os/huge-pages.md","when":"os/huge-pages.md"},{"file":"os/huge-pages-code.md","when":"os/huge-pages.md"},{"file":"os/jitter.md","when":"os/jitter.md"},{"file":"setup.md","when":"setup.md"},{"file":"threads/atomics.md","when":"threads/atomics.md"},{"file":"threads/atomics-code.md","when":"threads/atomics.md"},{"file":"threads/ring-buffers.md","when":"threads/ring-buffers.md"},{"file":"threads/ring-buffers-code.md","when":"threads/ring-buffers.md"}]},{"skill":"rex-mermaid-diagrams","library":"super-rex","kind":"tool","category":"diagrams","slot":"artefact:diagram","tier":"B","why":"declared: artefact diagram","card":"Guide to software diagrams in Mermaid syntax. Types: class, sequence, flowchart, ERD, C4, architecture, state, git graph, pie, gantt, and others.","open_when":[{"file":"references/advanced-features.md","when":"you need themes, styling or layout options"},{"file":"references/architecture-diagrams.md","when":"you draw cloud services or infrastructure"},{"file":"references/c4-diagrams.md","when":"you draw a C4 diagram"},{"file":"references/class-diagrams.md","when":"you draw a class diagram or a domain model"},{"file":"references/erd-diagrams.md","when":"you draw an entity relationship diagram"},{"file":"references/flowcharts.md","when":"you draw a flowchart"},{"file":"references/sequence-diagrams.md","when":"you draw a sequence diagram"}]}],"more":6,"cursor":"eyJ2IjoxLCJyZXF1ZXN0cyI6eyJUMSI6eyJsaWJyYXJpZXMiOnsic3VwZXItcmV4IjoiYzEuMy43NjQ0YWIzNThlNjJjYTQ0LmMxMDc5MTFmMjU1MzQzNWEifSwic2tpcCI6eyJzdXBlci1yZXgiOjB9fX19","gaps":[{"need":"touches:threads","reason":"no skill claims it"},{"need":"touches:allocation","reason":"no skill claims it"}],"unrecognised":["touches:wp6-da140b5e-d8b1-4371-a419-a8d30d049937-main"],"dropped":[]}],"libraries":[{"library":"super-rex","answered":true,"reason":null,"index_version":"sha256:7644ab358e62ca44215c4cc877f5ada11d9c0c62a24b63183e86672efa8a7be9"}]}
```

`more` is 6 in the no-job runs and 5 in the job runs, because of the last word of the marker term, not because of the mod. Asked directly with no Claude Code, the server gives one keyword candidate for a term that ends in `-main` or `-sub` (`more 6`, no gap for it), and none for one that ends in `-decision` or `-worker` (`more 5`, the term listed under `gaps` with `no keyword match`).

### The `rex_job_open` lines of L4

On the repaired branch, run 11:

```

```

History: before the fix, in run 6, the library guard refused the mod's `head`, so these were the lines. They also show the dead-library form of S6:

```
job=0h4a023tt5
status=created
existing=no
merge=no
storage=on
limit_usd=100000.00
type=research
size=small
consequence=low
langs=rust
duration=none
budget=none
autonomy=none
repo=/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-hyL0uD
branch=rex/0h4a023tt5
base=main
remote=none
uncommitted=0
worktree=/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/wp6-live-job-hyL0uD.worktrees/0h4a023tt5
library.super-rex=none
library_stale=yes
library_stale.super-rex=HooksError: super-rex: $.mcp.call(plugin:super-rex:library, head) refused: rex library guard: an agent of a job must not call the raw tools of the skill library. Use the tools of the mod, so that the mod records each use of the library. To read a skill file, call rex_skill with the name of the skill. Add the name of the file when it is not SKILL.md. To search the library, call rex_skill_search, which the builder and the decision agents of a job may call. Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.
```

### The record tables, `.schema`

`rex migrate` was not run by this integrator. The session's permission rule `Bash(rex migrate:*)` denied it, and running it some other way would go around that rule.

What is here instead:

- **The tables as this build's `rex ingest` added them** to a base-schema store, quoted below. The store was made by the released `rex init` 0.14.0 with no record tables ("record tables before the session: none"). The mod's first batch went through `rex ingest` of this build. Read with `sqlite3 -readonly "file:<store>?immutable=1" ".schema <table>"` after run 11, at `acd0a0b`. The review repairs added the column `facts_capped` to `search_request`; the stores of runs 6 and 9 had that table without it, and every other table had the same text.
- **The same SQL in every path, read from the code.** `src/store/mod.rs` includes `record.sql` as `RECORD`. `rex init` runs it at `src/store/mod.rs:86`. The migrate and ingest paths run it at `src/store/migrate.rs:42`, `:130` and `:188` (line numbers at `acd0a0b`). The `.schema` that the T1 engineer read from a store of `rex init` was taken before the review repairs, so it lacks `facts_capped`; otherwise it has the same text as below.
- **The repo's own tests of `rex migrate`**, which run it on temp stores:

```
$ cargo test --locked --test integration library_record::record_migrate        # at acd0a0b
test library_record::record_migrate::a_new_store_has_the_record_tables_and_the_record_version ... ok
test library_record::record_migrate::a_version_one_store_migrates_to_a_store_with_the_record ... ok
test library_record::record_migrate::the_base_store_of_these_tests_has_the_base_schema ... ok
test library_record::record_migrate::a_store_that_has_the_record_is_left_byte_for_byte ... ok
test library_record::record_migrate::migrate_adds_the_record_to_a_base_store_and_keeps_every_old_row ... ok
test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 198 filtered out; finished in 0.47s
```

```sql
CREATE TABLE job_library (
    job_id  TEXT    NOT NULL REFERENCES job (id),
    library TEXT    NOT NULL,
    server  TEXT    NOT NULL,
    version TEXT,
    stale   INTEGER NOT NULL CHECK (stale IN (0, 1)),
    reason  TEXT,
    at      TEXT    NOT NULL,
    PRIMARY KEY (job_id, library)
) STRICT;
CREATE INDEX job_library_library_at ON job_library (library, at);
CREATE TABLE search_call (
    id          INTEGER PRIMARY KEY,
    job_id      TEXT    NOT NULL REFERENCES job (id),
    call        TEXT    NOT NULL,
    agent_id    TEXT    NOT NULL,
    limit_items INTEGER NOT NULL,
    cursor      TEXT,
    at          TEXT    NOT NULL,
    UNIQUE (job_id, call)
) STRICT;
CREATE TABLE search_library (
    call_id       INTEGER NOT NULL REFERENCES search_call (id),
    library       TEXT    NOT NULL,
    server        TEXT    NOT NULL,
    answered      INTEGER NOT NULL CHECK (answered IN (0, 1)),
    reason        TEXT,
    index_version TEXT,
    PRIMARY KEY (call_id, library)
) STRICT;
CREATE TABLE search_request (
    id           INTEGER PRIMARY KEY,
    call_id      INTEGER NOT NULL REFERENCES search_call (id),
    request      TEXT    NOT NULL,
    form         TEXT    NOT NULL,
    agent_facts  TEXT,
    facts_capped INTEGER NOT NULL DEFAULT 0 CHECK (facts_capped IN (0, 1)),
    more         INTEGER NOT NULL,
    UNIQUE (call_id, request)
) STRICT;
CREATE TABLE search_evidence (
    request_id INTEGER NOT NULL REFERENCES search_request (id),
    n          INTEGER NOT NULL,
    term       TEXT    NOT NULL,
    quote      TEXT    NOT NULL,
    PRIMARY KEY (request_id, n)
) STRICT;
CREATE TABLE search_candidate (
    id         INTEGER PRIMARY KEY,
    request_id INTEGER NOT NULL REFERENCES search_request (id),
    rank       INTEGER NOT NULL,
    skill      TEXT    NOT NULL,
    library    TEXT    NOT NULL,
    tier       TEXT    NOT NULL CHECK (tier IN ('A', 'B', 'C')),
    slot       TEXT    NOT NULL,
    sha256     TEXT,
    UNIQUE (request_id, rank)
) STRICT;
CREATE TABLE search_dropped (
    request_id INTEGER NOT NULL REFERENCES search_request (id),
    skill      TEXT    NOT NULL,
    library    TEXT    NOT NULL,
    reason     TEXT    NOT NULL,
    PRIMARY KEY (request_id, skill, library)
) STRICT;
```

The meta rows after the session were `record_version|1` and `store_version|2`.

## All runs

| Run | Mode | Temp repo (under `/private/var/folders/t5/jttpy31x0rq99fnq9rrj1jfr0000gn/T/`) | Marker | Cost | Result |
| --- | --- | --- | --- | --- | --- |
| 1 | nojob | `wp6-live-nojob-WtvEup` | `8e291f96-e476-46dc-b220-4432fe2756c5` | $0.28 | L1 to L3 passed. The server check failed because of a runner bug: `ps` output over 1 MB made `spawnSync` fail with `ENOBUFS`, so the runner saw no process. Fixed with a larger `maxBuffer`. |
| 2 | nojob | `wp6-live-nojob-OM2zys` | `11cb15a0-365a-4fb6-9408-df1dd57ae5a8` | $0.21 | All lines passed. |
| 3 | job | `wp6-live-job-EQZYzC` | `ec713af5-50ac-41b6-9514-c3a2d69d3cd4` | $0.41 | L4 failed (the guard defect), L5 passed. |
| 4 | job, copy | `wp6-live-job-dhz9LD` | `b1175444-014f-448b-817d-0c5dc31028c4` | $0.35 | Diagnostic: L4 and L5 passed with the guard fix in a copy. |
| 5 | nojob | `wp6-live-nojob-VwIOSz` | `164ad234-79d9-4c59-ac66-20ef648c5aed` | $0.23 | All lines passed. Quoted above. |
| 6 | job | `wp6-live-job-hyL0uD` | `cb1ff1e5-4199-4923-a57f-950d820dfd14` | $0.33 | L4 failed (the guard defect), L5 passed. Quoted above. |
| 7 | job, copy | `wp6-live-job-TZsT99` | `aad2ce11-2e84-45e1-bf2a-3ab44d5dda8a` | $0.36 | Diagnostic: L4 and L5 passed. Quoted above. |
| 8 | master | `wp6-live-master-grFArK` | `bf61b6d6-5862-467f-aac3-93f0d0b05b30` | $0.01 | L6 not exercised. Quoted above. |
| 9 | job, at `f300fae` | `wp6-live-job-dvY55j` | `4b888957-4916-4d7b-ac50-ddb450cf6ebc` | $0.40 | L4, L5 and the raw-call refusal passed. Quoted above. |
| 10 | nojob, split runner, at `ba41d67` | `wp6-live-nojob-rjuBHV` | `9dc9314e-c542-4d7c-945e-13996b93a787` | $0.23 | L1 to L3 passed again, the same verdicts as run 5. Quoted above. |
| 11 | job, at `acd0a0b` | `wp6-live-job-1cEOgN` | `3c895749-3d4c-4415-8d93-2fcf57fe5307` | $0.40 | L4, L5 and the raw-call refusal passed, with the call `search-1-2eb6ba23` and `facts_capped` 0. Quoted above. |
| 12 | nojob, at `acd0a0b` | `wp6-live-nojob-Yi2Gwd` | `da140b5e-d8b1-4371-a419-a8d30d049937` | $0.23 | L1 to L3 passed. Quoted above. |

Each temp store is `<temp repo>/.rex/rex.db`. Runs 1 to 4 kept the runner's own files inside the temp repo, which made `rex_job_open` report `uncommitted=2`. From run 5 on they sit in `<temp repo>-logs`, and the job runs report `uncommitted=0`. Run 9 ran with the runner of runs 5 to 8 plus step A2 and the raw-call check of its job mode. Run 10 ran with that code split into modules. Runs 11 and 12 ran with the runner as committed here: the runner of run 10 plus the two checks of the record in `checks.ts`, the form of the call name and `facts_capped`.

## Limits of this proof

- **L4 is proven for one call of one decision agent, first page only.** The challenger role takes the same path in the code (`SEARCH_ROLES`) and was not run live.
- **The decision agent got a brief from the job's request, not from the stage files.** The stage files do not yet tell a decision agent to call `rex_skill_search` (spec section 9.9, WP8), so the request told the builder to start the agent with a fixed brief. The mod found the agent's role from that brief's `Task: decision-maker` line, as it does for a real one. The fixed stage files were still attached.
- **No cursor page, no second library, no dead or slow library.** These are not run live here. They are covered by `plugin/hooks/search/*.test.ts`. The guard's refusal did give a live proof of the dead-library path of `rex_job_open`.
- **The temp stores start from the released 0.14.0 `rex init`**, so they prove that a base store gets the record tables from this build's `rex ingest`. A store from this build's `rex init` has them from the start, which T1's tests prove.
