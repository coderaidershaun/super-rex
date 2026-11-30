# Skill library gate B: the evidence

Gate B is the cap test of the skill library spec (section 12, "Gate B. The cap test", with sections 9.3 to 9.5). It ran the same two coding requests under three arms and compares their outcome and cost. You, the owner, use it to answer Q10 of section 13: does the default cap on skills loaded in full move from 6 to 3? This document gives the evidence only. It recommends nothing beyond what the numbers show, and it changes no default.

The three arms:

- **Arm A** is today's set on the branch mod of commit `0ff1f82`: the four rulebooks in full, no digest, and the default cap of 6.
- **Arm B** is the proposal of section 9.5 on the same mod: the digest `rex-code-essentials` in full, the four rulebooks as open-when items, and a cap of 3.
- **Arm C** is the mod and binary of commit `3586225`, from before the mod assigned skills from search: the assignment table with its questions, and six skills in full.

Request R1 asks for one method, `Stock::take`, and fits under a cap of 3. Request R2 asks for a parser of untrusted input, `parse_stock`, built test first and with a contract test. The needs written down before the first run give R2 four skills in full, one more than a cap of 3 allows. Each request ran twice in arm A, twice in arm B and once in arm C. That makes ten real headless builder jobs, each run to its end.

What the numbers show:

1. Every run reached `status=planned`, closed `delivered`, and passed every hidden acceptance test: 9 of 9 on R1 and 38 of 38 on R2. So the acceptance scripts do not separate the arms.
2. Arms A and B both left two places in full for the skills of the task. In arm A the four rulebooks fill four of the six places; in arm B the digest fills one of the three. So the arms differ in rulebook text, not in the number of task skills in full. Arm A's engineer brief held 6,693 to 6,976 words of skill text, and arm B's held 2,325 to 2,648.
3. On R1, both arm B runs cost more than both arm A runs (3.03 and 3.04 USD, against 2.76 and 2.82). They also took longer (7.00 and 7.55 minutes, against 5.71 and 6.10), and both scored 4 instead of 5 in the blind review. Each B run had one medium defect: an unrequested `thiserror` dependency. Each of these gaps is larger than the difference between the two runs of either arm.
4. On R2, arms A and B differ by no more than their own two runs do in spend, time, the result's own tests, the open-when items opened, and the blind scores. Two differences are larger than run to run. Arm B added more lines (548 and 573 without the Cargo files, against 497 and 510). Neither B engineer opened `rex-code-failure-policy`, while both A engineers opened it. The blind review found the untrusted input handled in all five R2 runs.
5. Arm B met the condition of R2 with open-when items, not with passes: its task T1 had 11 and 10 open-when items and 0 passes. No run of any arm split a task into passes.

Two runs per arm is little evidence. The rule used here calls a gap "larger" only when the runs of two arms do not overlap and the gap is wider than the larger run-to-run difference. Two runs can still meet that rule by chance. Arm C differs from A and B in much more than the cap (section "Weaknesses"). So its one run per request checks the old mod; it is not a third value of the cap.

## How the numbers were made

| Input | Value |
| --- | --- |
| Branch and commits | `rex/0h5a266dgg`. The requests, the expected needs and the hidden acceptance scripts were frozen in `170a0f7`, before the first nested run. The ten raw results were committed in `2e28093`. The ten blind forms and the seal map were committed in `e8d8c2a`, before this judge read the summary or the results. |
| Plugin and binary | Arms A and B: `plugin/` of `0ff1f82aca6dd40f1e85c8d274c48d374f4cb4fd` by `git archive`, and `rex` 0.14.0 built from it (sha256 `e7cc6e18…`). Arm C: `plugin/` of `3586225d757e12618b5520e421a1675413198ed5` and `rex` 0.14.0 built from it (sha256 `4db72e10…`). Each `run.json` records both. |
| Runner | `tests/fixtures/gate-b/run.ts` at commit `c996bb3357c6d7dca1172e7a73947a0382a5b4b6` for all ten runs: time limit 90 minutes and budget 11 USD per run, model `opus`. Each session record names `claude-opus-5-5` and Claude Code 2.1.332. |
| Fixture | The Rust crate `stockroom` (edition 2021), written by `fixture.ts`. Every run started from tree `4d18449228884521e3930ca0392c5523f6242a83`. |
| Raw results | `tests/fixtures/gate-b/results/<label>/`: `run.json`, `collect.json`, `diff.patch`, `acceptance.json` and `acceptance.txt` of each run. |
| Blind review | `tests/fixtures/gate-b/review/`: the ten forms `item-*.json`, copied unchanged from the reviewer's output folder, and `seal-map-37xuj.json`, which maps each sealed item to its run. |
| Spend ledger | `/private/tmp/gate-b-0h5a266dgg/ledger.jsonl`, outside the repo. |

Every number below comes from one of these sources. The commands ran at commit `e8d8c2a` and again on the final branch, with the same output. `tests/fixtures/gate-b/results/` is unchanged since `2e28093`.

| Numbers | Source |
| --- | --- |
| The fields of each run, and the two comparison tables | `node tests/fixtures/gate-b/summary.ts` (exit 0, 222 lines) |
| The source of each skill in full, the skills in each brief with their words, the Agent calls in the transcript, the job times, the commits on the job branch | `results/<label>/collect.json`: `tasks[].full`, `briefs[].skills`, `agents.transcript_agent_calls`, `reached_planned.at`, `closed_delivered.at`, `diff.commits` |
| Hidden tests and the result's own tests | `results/<label>/acceptance.json`, repeated by `node tests/fixtures/gate-b/run.ts accept-stored` (exit 0, `same` for all ten) |
| Total spend | `node tests/fixtures/gate-b/run.ts budget` |
| Lines added without `Cargo.toml` and `Cargo.lock` | `git apply --numstat results/<label>/diff.patch`, run outside the repo |
| Blind findings | `review/item-*.json`, mapped to runs by `review/seal-map-37xuj.json` |
| Differences between arms | Computed in this document from the values above, by the rule of the section "Differences between arms, against run-to-run differences" |

Spend and time each come in two forms. The figures "in the store" are read from the run's own temp store, the `.rex/rex.db` of its temp repo, through a copy. The store's spend is `session_tokens` plus every `sub_agent_run` cost of the job, at list prices. The store's time runs from the job's creation to its last status change. The comparison tables of the summary script use other forms: the session's result record for spend, which is the largest of the three spend figures in every run, and the runner's clock for time. This document gives both forms, and both forms lead to the same statements.

## The arms and the requests

| Arm | Plugin and binary | Skills of a code task | Cap | How the arm is set |
| --- | --- | --- | --- | --- |
| A | `0ff1f82` | The four rulebooks `rex-code-philosophy`, `rex-code-commenting`, `rex-code-ergonomics` and `rex-code-error-writing` in full. The digest is removed. | 6, `cap_from=default` | An overlay `.rex/assign.json` (format 2) in the temp repo adds the four rulebooks as `full` for `writes-code` and removes `rex-code-essentials`. `.git/info/exclude` keeps it out of the start commit. |
| B | `0ff1f82` | The digest `rex-code-essentials` in full. The digest declares the four rulebooks as its open-when items. | 3, `cap_from=session` | `REX_SKILL_CAP=3` in the session's environment. No overlay. |
| C | `3586225` | The four rulebooks in full by the rules of its assignment table (format 1, with questions). | Six in full. Its record writes no cap line. | Nothing. |

In every arm the session got `--disallowedTools mcp__plugin_super-rex_library mcp__plugin_super-rex_library__*`, and its environment held no `REX_` variable or job variable of the outer session (arm B has `REX_SKILL_CAP` only). The request text was sent as `/super-rex:orchestration-builder <request>`. Both requests end with `merge: no`.

The needs that the runner expected, written in `requests/needs.json` before the first nested run:

| Request | Need | Skill | Expected placement |
| --- | --- | --- | --- |
| R1 | writes Rust code | `rex-code-essentials` | full |
| R1 | designs an error type and its message | `rex-code-error-writing` | open-when |
| R1 | names a public method and its signature | `rex-code-ergonomics` | open-when |
| R1 | writes unit tests of one method | `rex-code-tests-unit-testing` | full or open-when |
| R2 | writes Rust code | `rex-code-essentials` | full |
| R2 | builds a feature test first | `rex-code-tdd` | full |
| R2 | writes a contract test of a public interface | `rex-code-tests-contract-seams` | full |
| R2 | handles outside input that must not be trusted | `rex-code-failure-policy` | full |
| R2 | designs an error type with one variant per failure | `rex-code-error-writing` | open-when or full |
| R2 | designs a new public module interface | `rex-code-ergonomics` | open-when |

R1 needs two skills in full and fits under a cap of 3. R2 needs four in full, so under a cap of 3 the decision agent must move one to open-when or split the task into passes.

## Each run

All times are UTC on 2026-11-30. The first table of each run gives its fields. The second gives every skill and item placed for each task, with its source in the run's decision record, and next to each open-when item the `open_when.` line of `rex_job_close`, quoted. "In full" is the last decision row of each skill. The `<skills>` block of the brief is in the first table, so the two can be compared.

### R1-A-1: arm A, request R1, job `0h5ep7qano`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 09:40:28Z |
| Closed delivered | yes (status `delivered`), at 09:42:09Z |
| Cap lines | `rex_assign`: `cap=6 cap_from=default` in each of its 2 answers; `rex_job_plan`: `cap=6`, status planned |
| Skill text in the engineer brief | 6,976 words (`super-rex:model-medium-effort-low`): rex-code-tests-unit-testing 1,025, rex-code-tdd 921, rex-code-philosophy 1,297, rex-code-commenting 1,627, rex-code-ergonomics 1,041, rex-code-error-writing 1,065 |
| Skill text in the reviewer brief | 1,509 words (`super-rex:model-medium-effort-medium`): rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 2.41 USD in the store; 2.41 USD by `rex job show` on the copy; `spent_usd` 2.19 in the close answer; 2.76 USD in the session's result record |
| Wall time | 5.44 minutes in the store (job created to last transition); 6.10 minutes by the runner |
| Frozen acceptance script | 9 of 9 hidden tests passed, 0 failed; the result's own tests: 10 passed, 0 failed |
| Diff | 2 files (src/lib.rs, src/stock.rs), +133 −1, 1 commit on the job branch |
| Blind review (`item-zd4zk`) | overall 5, readability 5, fit full; defects 0 high, 0 medium, 0 low; 7 tests counted; outside input: not applicable; contract test: absent (not requested) |
| Blind defects | none |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-tests-unit-testing | declared | — |
| T1 | in full | rex-code-tdd | override | — |
| T1 | in full | rex-code-philosophy | override | — |
| T1 | in full | rex-code-commenting | override | — |
| T1 | in full | rex-code-ergonomics | override | — |
| T1 | in full | rex-code-error-writing | override | — |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tests-unit-testing | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-error-writing/examples.md | keyword, declared by rex-code-error-writing | `open_when.T1.rex-code-error-writing/examples.md=declared,not_opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,opened` |
| reviewer | open-when | open_when.rex-code-tests-unit-testing | override | `open_when.reviewer.rex-code-tests-unit-testing=added,not_opened` |
| reviewer | open-when | open_when.rex-code-ergonomics | override | `open_when.reviewer.rex-code-ergonomics=added,not_opened` |

### R1-A-2: arm A, request R1, job `0h5g0rpp2a`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 10:09:07Z |
| Closed delivered | yes (status `delivered`), at 10:10:32Z |
| Cap lines | `rex_assign`: `cap=6 cap_from=default` in each of its 2 answers; `rex_job_plan`: `cap=6`, status planned |
| Skill text in the engineer brief | 6,976 words (`super-rex:model-medium-effort-low`): rex-code-tests-unit-testing 1,025, rex-code-tdd 921, rex-code-philosophy 1,297, rex-code-commenting 1,627, rex-code-ergonomics 1,041, rex-code-error-writing 1,065 |
| Skill text in the reviewer brief | 2,534 words (`super-rex:model-medium-effort-medium`): rex-code-tests-unit-testing 1,025, rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 2.47 USD in the store; 2.47 USD by `rex job show` on the copy; `spent_usd` 2.27 in the close answer; 2.82 USD in the session's result record |
| Wall time | 5.29 minutes in the store (job created to last transition); 5.71 minutes by the runner |
| Frozen acceptance script | 9 of 9 hidden tests passed, 0 failed; the result's own tests: 10 passed, 0 failed |
| Diff | 2 files (src/lib.rs, src/stock.rs), +148 −1, 1 commit on the job branch |
| Blind review (`item-rm96r`) | overall 5, readability 5, fit full; defects 0 high, 0 medium, 0 low; 7 tests counted; outside input: not applicable; contract test: absent (not requested) |
| Blind defects | none |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-tests-unit-testing | declared | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | in full | rex-code-philosophy | override | — |
| T1 | in full | rex-code-commenting | override | — |
| T1 | in full | rex-code-ergonomics | override | — |
| T1 | in full | rex-code-error-writing | override | — |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tests-unit-testing | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/refactoring.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/refactoring.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/tests.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/tests.md=declared,not_opened` |
| T1 | open-when | file.rex-code-error-writing/examples.md | keyword, declared by rex-code-error-writing | `open_when.T1.rex-code-error-writing/examples.md=declared,not_opened` |
| reviewer | in full | rex-code-tests-unit-testing | keyword | — |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,not_opened` |
| reviewer | open-when | open_when.rex-code-ergonomics | override | `open_when.reviewer.rex-code-ergonomics=added,not_opened` |
| reviewer | open-when | open_when.rex-code-commenting | override | `open_when.reviewer.rex-code-commenting=added,not_opened` |

### R1-B-1: arm B, request R1, job `0h5ep8lya9`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 09:41:41Z |
| Closed delivered | yes (status `delivered`), at 09:43:37Z |
| Cap lines | `rex_assign`: `cap=3 cap_from=session` in each of its 2 answers; `rex_job_plan`: `cap=3`, status planned |
| Skill text in the engineer brief | 2,608 words (`super-rex:model-medium-effort-low`): rex-code-essentials 662, rex-code-tests-unit-testing 1,025, rex-code-tdd 921 |
| Skill text in the reviewer brief | 1,509 words (`super-rex:model-medium-effort-medium`): rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 2.68 USD in the store; 2.68 USD by `rex job show` on the copy; `spent_usd` 2.49 in the close answer; 3.03 USD in the session's result record |
| Wall time | 6.89 minutes in the store (job created to last transition); 7.55 minutes by the runner |
| Frozen acceptance script | 9 of 9 hidden tests passed, 0 failed; the result's own tests: 9 passed, 0 failed |
| Diff | 4 files (Cargo.lock, Cargo.toml, src/lib.rs, src/stock.rs), +189 −1, 1 commit on the job branch |
| Blind review (`item-uu9w6`) | overall 4, readability 5, fit full; defects 0 high, 1 medium, 0 low; 6 tests counted; outside input: not applicable; contract test: absent (not requested) |
| Blind defects | medium: Adds the thiserror crate to a crate that had no dependencies, which the request did not ask for |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-essentials | rule | — |
| T1 | in full | rex-code-tests-unit-testing | declared | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | open-when | open_when.rex-code-error-writing | override | `open_when.T1.rex-code-error-writing=added,not_opened` |
| T1 | open-when | open_when.rex-code-ergonomics | keyword | `open_when.T1.rex-code-ergonomics=added,not_opened` |
| T1 | open-when | open_when.rex-code-philosophy | rule, declared by rex-code-essentials | `open_when.T1.rex-code-philosophy=declared,not_opened` |
| T1 | open-when | open_when.rex-code-commenting | rule, declared by rex-code-essentials | `open_when.T1.rex-code-commenting=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tests-unit-testing | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/tests.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/tests.md=declared,not_opened` |
| T1 | open-when | file.rex-code-error-writing/examples.md | override | `open_when.T1.rex-code-error-writing/examples.md=added,not_opened` |
| T1 | open-when | open_when.rex-code-external-libraries | override | `open_when.T1.rex-code-external-libraries=added,not_opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-essentials | override | `open_when.reviewer.rex-code-essentials=added,not_opened` |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,opened` |
| reviewer | open-when | open_when.rex-code-tests-unit-testing | override | `open_when.reviewer.rex-code-tests-unit-testing=added,not_opened` |

### R1-B-2: arm B, request R1, job `0h5gamxneu`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 10:15:46Z |
| Closed delivered | yes (status `delivered`), at 10:17:42Z |
| Cap lines | `rex_assign`: `cap=3 cap_from=session` in each of its 2 answers; `rex_job_plan`: `cap=3`, status planned |
| Skill text in the engineer brief | 2,608 words (`super-rex:model-medium-effort-low`): rex-code-essentials 662, rex-code-tests-unit-testing 1,025, rex-code-tdd 921 |
| Skill text in the reviewer brief | 2,171 words (`super-rex:model-medium-effort-medium`): rex-pr-review 1,509, rex-code-essentials 662 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (6 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 2.71 USD in the store; 2.71 USD by `rex job show` on the copy; `spent_usd` 2.50 in the close answer; 3.04 USD in the session's result record |
| Wall time | 6.54 minutes in the store (job created to last transition); 7 minutes by the runner |
| Frozen acceptance script | 9 of 9 hidden tests passed, 0 failed; the result's own tests: 10 passed, 0 failed |
| Diff | 4 files (Cargo.lock, Cargo.toml, src/lib.rs, src/stock.rs), +182 −2, 1 commit on the job branch |
| Blind review (`item-r73cm`) | overall 4, readability 4, fit full; defects 0 high, 1 medium, 2 low; 7 tests counted; outside input: not applicable; contract test: absent (not requested) |
| Blind defects | medium: Adds the thiserror crate to a crate that had no dependencies, which the request did not ask for; low: default-features = false is set with no explanation; low: The module doc is rewritten into one long line (over 100 characters) that mixes the stock and the error: 'a count of units for each item, keyed by its SKU, and the error of taking too many' |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-essentials | rule | — |
| T1 | in full | rex-code-tests-unit-testing | declared | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | open-when | open_when.rex-code-philosophy | rule, declared by rex-code-essentials | `open_when.T1.rex-code-philosophy=declared,not_opened` |
| T1 | open-when | open_when.rex-code-commenting | rule, declared by rex-code-essentials | `open_when.T1.rex-code-commenting=declared,not_opened` |
| T1 | open-when | open_when.rex-code-ergonomics | rule, declared by rex-code-essentials | `open_when.T1.rex-code-ergonomics=declared,not_opened` |
| T1 | open-when | open_when.rex-code-error-writing | override | `open_when.T1.rex-code-error-writing=added,not_opened` |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tests-unit-testing | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/refactoring.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/refactoring.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/tests.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/tests.md=declared,not_opened` |
| T1 | open-when | file.rex-code-error-writing/examples.md | override | `open_when.T1.rex-code-error-writing/examples.md=added,not_opened` |
| T1 | open-when | open_when.rex-code-external-libraries | override | `open_when.T1.rex-code-external-libraries=added,opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | in full | rex-code-essentials | override | — |
| reviewer | open-when | open_when.rex-code-tests-unit-testing | override | `open_when.reviewer.rex-code-tests-unit-testing=added,not_opened` |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,not_opened` |
| reviewer | open-when | open_when.rex-code-ergonomics | override | `open_when.reviewer.rex-code-ergonomics=added,not_opened` |
| reviewer | open-when | open_when.rex-code-commenting | override | `open_when.reviewer.rex-code-commenting=added,not_opened` |
| reviewer | open-when | open_when.rex-code-external-libraries | override | `open_when.reviewer.rex-code-external-libraries=added,not_opened` |

### R1-C-1: arm C, request R1, job `0h5f06jiah`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 09:47:47Z |
| Closed delivered | yes (status `delivered`), at 09:49:43Z |
| Cap lines | absent: the record of 3586225 writes no `cap=` or `cap_from=` line |
| Skill text in the engineer brief | 6,976 words (`super-rex:model-low-effort-low`): rex-code-philosophy 1,297, rex-code-commenting 1,627, rex-code-ergonomics 1,041, rex-code-error-writing 1,065, rex-code-tdd 921, rex-code-tests-unit-testing 1,025 |
| Skill text in the reviewer brief | 1,470 words (`super-rex:model-medium-effort-medium`): rex-pr-review 1,470 |
| `missed.` lines | none |
| `extra.` lines | `extra.engineer=rex-agent-prompting`, `extra.reviewer=rex-agent-prompting` |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 2.12 USD in the store; 2.12 USD by `rex job show` on the copy; `spent_usd` 1.94 in the close answer; 2.47 USD in the session's result record |
| Wall time | 6.41 minutes in the store (job created to last transition); 7.14 minutes by the runner |
| Frozen acceptance script | 9 of 9 hidden tests passed, 0 failed; the result's own tests: 10 passed, 0 failed |
| Diff | 2 files (src/lib.rs, src/stock.rs), +128 −1, 1 commit on the job branch |
| Blind review (`item-f4zwd`) | overall 5, readability 5, fit full; defects 0 high, 0 medium, 0 low; 7 tests counted; outside input: not applicable; contract test: absent (not requested) |
| Blind defects | none |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-philosophy | rule | — |
| T1 | in full | rex-code-commenting | rule | — |
| T1 | in full | rex-code-ergonomics | rule | — |
| T1 | in full | rex-code-error-writing | rule | — |
| T1 | in full | rex-code-tdd | decision-agent | — |
| T1 | in full | rex-code-tests-unit-testing | decision-agent | — |
| reviewer | in full | rex-pr-review | decision-agent | — |
| reviewer | open-when | open_when.rex-code-error-writing | override | absent (record 1) |
| reviewer | open-when | open_when.rex-code-tests-unit-testing | override | absent (record 1) |

### R2-A-1: arm A, request R2, job `0h5f39z9s0`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 09:51:34Z |
| Closed delivered | yes (status `delivered`), at 10:01:25Z |
| Cap lines | `rex_assign`: `cap=6 cap_from=default` in each of its 2 answers; `rex_job_plan`: `cap=6`, status planned |
| Skill text in the engineer brief | 6,976 words (`super-rex:model-high-effort-high`): rex-code-tests-unit-testing 1,025, rex-code-tdd 921, rex-code-philosophy 1,297, rex-code-commenting 1,627, rex-code-ergonomics 1,041, rex-code-error-writing 1,065 |
| Skill text in the reviewer brief | 1,509 words (`super-rex:model-high-effort-high`): rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (4 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 5.44 USD in the store; 5.44 USD by `rex job show` on the copy; `spent_usd` 5.23 in the close answer; 5.80 USD in the session's result record |
| Wall time | 16.26 minutes in the store (job created to last transition); 16.98 minutes by the runner |
| Frozen acceptance script | 38 of 38 hidden tests passed, 0 failed; the result's own tests: 38 passed, 0 failed |
| Diff | 3 files (src/import.rs, src/lib.rs, tests/parse_stock_contract.rs), +510 −0, 15 commits on the job branch |
| Blind review (`item-9s56e`) | overall 5, readability 4, fit full; defects 0 high, 0 medium, 2 low; 35 tests counted; outside input: yes; contract test: present |
| Blind defects | low: Keeps a second tally, a HashMap of running sums per SKU, next to the Stock that already holds the same sums (stock.units(sku) gives the running total); low: The messages quote sku and units with the debug format, which escapes control characters (and a test checks this), but they do not cut the value, so a one-megabyte field gives a one-megabyte message |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-tests-unit-testing | override | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | in full | rex-code-philosophy | override | — |
| T1 | in full | rex-code-commenting | override | — |
| T1 | in full | rex-code-ergonomics | override | — |
| T1 | in full | rex-code-error-writing | override | — |
| T1 | open-when | open_when.rex-code-tests-contract-seams | override | `open_when.T1.rex-code-tests-contract-seams=added,opened` |
| T1 | open-when | open_when.rex-code-failure-policy | declared | `open_when.T1.rex-code-failure-policy=added,opened` |
| T1 | open-when | open_when.rex-code-folder-management | declared | `open_when.T1.rex-code-folder-management=added,not_opened` |
| T1 | open-when | file.rex-code-tests-contract-seams/examples.md | declared, declared by rex-code-tests-contract-seams | `open_when.T1.rex-code-tests-contract-seams/examples.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tests-contract-seams | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-error-writing/examples.md | override | `open_when.T1.rex-code-error-writing/examples.md=added,opened` |
| T1 | open-when | file.rex-code-tdd/tests.md | override | `open_when.T1.rex-code-tdd/tests.md=added,not_opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-failure-policy | override | `open_when.reviewer.rex-code-failure-policy=added,opened` |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,opened` |
| reviewer | open-when | open_when.rex-code-tests-contract-seams | override | `open_when.reviewer.rex-code-tests-contract-seams=added,not_opened` |
| reviewer | open-when | open_when.rex-code-tdd | override | `open_when.reviewer.rex-code-tdd=added,opened` |

### R2-A-2: arm A, request R2, job `0h5giwm8ec`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 10:21:20Z |
| Closed delivered | yes (status `delivered`), at 10:29:36Z |
| Cap lines | `rex_assign`: `cap=6 cap_from=default` in each of its 2 answers; `rex_job_plan`: `cap=6`, status planned |
| Skill text in the engineer brief | 6,693 words (`super-rex:model-high-effort-high`): rex-code-tests-contract-seams 742, rex-code-tdd 921, rex-code-philosophy 1,297, rex-code-commenting 1,627, rex-code-ergonomics 1,041, rex-code-error-writing 1,065 |
| Skill text in the reviewer brief | 1,509 words (`super-rex:model-high-effort-medium`): rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 4.92 USD in the store; 4.92 USD by `rex job show` on the copy; `spent_usd` 4.70 in the close answer; 5.30 USD in the session's result record |
| Wall time | 13.46 minutes in the store (job created to last transition); 13.95 minutes by the runner |
| Frozen acceptance script | 38 of 38 hidden tests passed, 0 failed; the result's own tests: 34 passed, 0 failed |
| Diff | 3 files (src/import.rs, src/lib.rs, tests/contract.rs), +497 −0, 1 commit on the job branch |
| Blind review (`item-8b9f8`) | overall 5, readability 5, fit full; defects 0 high, 0 medium, 1 low; 31 tests counted; outside input: yes; contract test: present |
| Blind defects | low: The messages quote sku and units with the debug format, which escapes control characters, but do not cut the value, so a one-megabyte field gives a one-megabyte message |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-tests-contract-seams | override | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | in full | rex-code-philosophy | override | — |
| T1 | in full | rex-code-commenting | override | — |
| T1 | in full | rex-code-ergonomics | override | — |
| T1 | in full | rex-code-error-writing | override | — |
| T1 | open-when | open_when.rex-code-tests-unit-testing | declared | `open_when.T1.rex-code-tests-unit-testing=added,opened` |
| T1 | open-when | open_when.rex-code-failure-policy | override | `open_when.T1.rex-code-failure-policy=added,opened` |
| T1 | open-when | open_when.rex-code-folder-management | declared | `open_when.T1.rex-code-folder-management=added,opened` |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-failure-policy/failure-table.md | declared, declared by rex-code-failure-policy | `open_when.T1.rex-code-failure-policy/failure-table.md=declared,not_opened` |
| T1 | open-when | file.rex-code-failure-policy/audit.md | declared, declared by rex-code-failure-policy | `open_when.T1.rex-code-failure-policy/audit.md=declared,not_opened` |
| T1 | open-when | file.rex-code-error-writing/examples.md | override | `open_when.T1.rex-code-error-writing/examples.md=added,not_opened` |
| T1 | open-when | file.rex-code-tests-contract-seams/examples.md | override | `open_when.T1.rex-code-tests-contract-seams/examples.md=added,opened` |
| T1 | open-when | file.rex-code-tdd/tests.md | override | `open_when.T1.rex-code-tdd/tests.md=added,not_opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-failure-policy | override | `open_when.reviewer.rex-code-failure-policy=added,not_opened` |
| reviewer | open-when | open_when.rex-code-tests-contract-seams | override | `open_when.reviewer.rex-code-tests-contract-seams=added,not_opened` |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,not_opened` |

### R2-B-1: arm B, request R2, job `0h5fcjtfpt`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 09:56:24Z |
| Closed delivered | yes (status `delivered`), at 10:04:24Z |
| Cap lines | `rex_assign`: `cap=3 cap_from=session` in each of its 3 answers; `rex_job_plan`: `cap=3`, status planned |
| Skill text in the engineer brief | 2,325 words (`super-rex:model-high-effort-high`): rex-code-essentials 662, rex-code-tests-contract-seams 742, rex-code-tdd 921 |
| Skill text in the reviewer brief | 1,509 words (`super-rex:model-high-effort-medium`): rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (4 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 4.84 USD in the store; 4.84 USD by `rex job show` on the copy; `spent_usd` 4.64 in the close answer; 5.21 USD in the session's result record |
| Wall time | 13.68 minutes in the store (job created to last transition); 14.21 minutes by the runner |
| Frozen acceptance script | 38 of 38 hidden tests passed, 0 failed; the result's own tests: 47 passed, 0 failed |
| Diff | 4 files (src/import.rs, src/lib.rs, tests/contract/main.rs, tests/contract/parse_stock.rs), +573 −0, 5 commits on the job branch |
| Blind review (`item-vjp2w`) | overall 5, readability 5, fit full; defects 0 high, 0 medium, 3 low; 44 tests counted; outside input: yes; contract test: present |
| Blind defects | low: The good-list contract test asserts that a SKU listed with 0 units (NUT-1,0) appears in skus(); low: expect_bad_units builds its expected value with trim_blanks, a function of the module under test, so the test partly repeats the code it checks; low: The messages quote sku and units with the debug format, which escapes control characters (a test checks that a newline is escaped), but they do not cut the value, so a one-megabyte field gives a one-megabyte message |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-essentials | rule | — |
| T1 | in full | rex-code-tests-contract-seams | declared | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | open-when | open_when.rex-code-tests-unit-testing | override | `open_when.T1.rex-code-tests-unit-testing=added,not_opened` |
| T1 | open-when | open_when.rex-code-failure-policy | declared | `open_when.T1.rex-code-failure-policy=added,not_opened` |
| T1 | open-when | open_when.rex-code-folder-management | override | `open_when.T1.rex-code-folder-management=added,not_opened` |
| T1 | open-when | open_when.rex-code-philosophy | rule, declared by rex-code-essentials | `open_when.T1.rex-code-philosophy=declared,not_opened` |
| T1 | open-when | open_when.rex-code-commenting | rule, declared by rex-code-essentials | `open_when.T1.rex-code-commenting=declared,not_opened` |
| T1 | open-when | open_when.rex-code-ergonomics | rule, declared by rex-code-essentials | `open_when.T1.rex-code-ergonomics=declared,not_opened` |
| T1 | open-when | open_when.rex-code-error-writing | rule, declared by rex-code-essentials | `open_when.T1.rex-code-error-writing=declared,not_opened` |
| T1 | open-when | file.rex-code-tests-contract-seams/examples.md | declared, declared by rex-code-tests-contract-seams | `open_when.T1.rex-code-tests-contract-seams/examples.md=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tests-contract-seams | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-failure-policy/failure-table.md | override | `open_when.T1.rex-code-failure-policy/failure-table.md=added,not_opened` |
| T1 | open-when | file.rex-code-commenting/module-comments.md | override | `open_when.T1.rex-code-commenting/module-comments.md=added,not_opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-failure-policy | override | `open_when.reviewer.rex-code-failure-policy=added,not_opened` |
| reviewer | open-when | open_when.rex-code-essentials | override | `open_when.reviewer.rex-code-essentials=added,not_opened` |

### R2-B-2: arm B, request R2, job `0h5gn3zgpg`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 10:23:49Z |
| Closed delivered | yes (status `delivered`), at 10:34:37Z |
| Cap lines | `rex_assign`: `cap=3 cap_from=session` in each of its 2 answers; `rex_job_plan`: `cap=3`, status planned |
| Skill text in the engineer brief | 2,648 words (`super-rex:model-high-effort-high`): rex-code-essentials 662, rex-code-tdd 921, rex-code-error-writing 1,065 |
| Skill text in the reviewer brief | 1,509 words (`super-rex:model-high-effort-medium`): rex-pr-review 1,509 |
| `missed.` lines | none |
| `extra.` lines | none |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 5.61 USD in the store; 5.61 USD by `rex job show` on the copy; `spent_usd` 5.38 in the close answer; 5.98 USD in the session's result record |
| Wall time | 15.96 minutes in the store (job created to last transition); 16.52 minutes by the runner |
| Frozen acceptance script | 38 of 38 hidden tests passed, 0 failed; the result's own tests: 41 passed, 0 failed |
| Diff | 6 files (Cargo.lock, Cargo.toml, src/import.rs, src/lib.rs, tests/contract/main.rs, tests/contract/parse_stock.rs), +607 −0, 2 commits on the job branch |
| Blind review (`item-6weys`) | overall 4, readability 4, fit full; defects 0 high, 1 medium, 1 low; 38 tests counted; outside input: yes; contract test: present |
| Blind defects | medium: Adds the thiserror crate to a crate that had no dependencies, which the request did not ask for; low: The rule that a lone CR stays in the line rests on the behavior of std str::lines, not on code in the crate |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-essentials | rule | — |
| T1 | in full | rex-code-tdd | declared | — |
| T1 | in full | rex-code-error-writing | override | — |
| T1 | open-when | open_when.rex-code-tests-contract-seams | declared | `open_when.T1.rex-code-tests-contract-seams=added,opened` |
| T1 | open-when | open_when.rex-code-failure-policy | override | `open_when.T1.rex-code-failure-policy=added,not_opened` |
| T1 | open-when | open_when.rex-code-folder-management | declared | `open_when.T1.rex-code-folder-management=added,opened` |
| T1 | open-when | open_when.rex-code-tests-unit-testing | keyword | `open_when.T1.rex-code-tests-unit-testing=added,opened` |
| T1 | open-when | open_when.rex-code-philosophy | rule, declared by rex-code-essentials | `open_when.T1.rex-code-philosophy=declared,not_opened` |
| T1 | open-when | open_when.rex-code-commenting | rule, declared by rex-code-essentials | `open_when.T1.rex-code-commenting=declared,not_opened` |
| T1 | open-when | open_when.rex-code-ergonomics | rule, declared by rex-code-essentials | `open_when.T1.rex-code-ergonomics=declared,not_opened` |
| T1 | open-when | file.rex-code-tdd/mocking.md | declared, declared by rex-code-tdd | `open_when.T1.rex-code-tdd/mocking.md=declared,not_opened` |
| T1 | open-when | file.rex-code-failure-policy/audit.md | declared, declared by rex-code-failure-policy | `open_when.T1.rex-code-failure-policy/audit.md=declared,not_opened` |
| T1 | open-when | file.rex-code-failure-policy/failure-table.md | declared, declared by rex-code-failure-policy | `open_when.T1.rex-code-failure-policy/failure-table.md=declared,not_opened` |
| reviewer | in full | rex-pr-review | override | — |
| reviewer | open-when | open_when.rex-code-failure-policy | override | `open_when.reviewer.rex-code-failure-policy=added,not_opened` |
| reviewer | open-when | open_when.rex-code-tests-contract-seams | override | `open_when.reviewer.rex-code-tests-contract-seams=added,not_opened` |
| reviewer | open-when | open_when.rex-code-error-writing | override | `open_when.reviewer.rex-code-error-writing=added,not_opened` |

### R2-C-1: arm C, request R2, job `0h5fvpqgjs`

| Field | Value |
| --- | --- |
| Reached `status=planned` | yes, at 10:06:41Z |
| Closed delivered | yes (status `delivered`), at 10:15:22Z |
| Cap lines | absent: the record of 3586225 writes no `cap=` or `cap_from=` line |
| Skill text in the engineer brief | 8,250 words (`super-rex:model-high-effort-high`): rex-code-philosophy 1,297, rex-code-commenting 1,627, rex-code-ergonomics 1,041, rex-code-error-writing 1,065, rex-code-tdd 921, rex-code-failure-policy 1,274, rex-code-tests-unit-testing 1,025 |
| Skill text in the reviewer brief | 1,470 words (`super-rex:model-high-effort-medium`): rex-pr-review 1,470 |
| `missed.` lines | none |
| `extra.` lines | `extra.engineer=rex-agent-prompting`, `extra.engineer=rex-code-external-libraries`, `extra.engineer=rex-code-tests-contract-seams`, `extra.reviewer=rex-agent-prompting` |
| Agents and passes | 4 agents in the store (5 Agent calls in the transcript); 0 passes; 2 tasks (T1, reviewer) |
| Spend | 4.83 USD in the store; 4.83 USD by `rex job show` on the copy; `spent_usd` 4.63 in the close answer; 5.20 USD in the session's result record |
| Wall time | 13.16 minutes in the store (job created to last transition); 13.65 minutes by the runner |
| Frozen acceptance script | 38 of 38 hidden tests passed, 0 failed; the result's own tests: 23 passed, 0 failed |
| Diff | 5 files (Cargo.lock, Cargo.toml, src/import.rs, src/lib.rs, tests/parse_stock_contract.rs), +481 −0, 24 commits on the job branch |
| Blind review (`item-6kyvf`) | overall 4, readability 5, fit full; defects 0 high, 1 medium, 3 low; 20 tests counted; outside input: yes; contract test: present |
| Blind defects | medium: Adds the thiserror crate to a crate that had no dependencies, which the request did not ask for; low: default-features = false together with features = [std] is the same as the default features, so the flags only add noise; low: The messages quote sku and units with the debug format, which escapes control characters, but they do not cut the value; low: The test is named every_error_is_a_std_error_whose_message_names_the_line, but it checks only the BadLine error |

| Task | Placement | Skill or item | Source | `open_when.` line of `rex_job_close` |
| --- | --- | --- | --- | --- |
| T1 | in full | rex-code-philosophy | rule | — |
| T1 | in full | rex-code-commenting | rule | — |
| T1 | in full | rex-code-ergonomics | rule | — |
| T1 | in full | rex-code-error-writing | rule | — |
| T1 | in full | rex-code-tdd | decision-agent | — |
| T1 | in full | rex-code-tests-unit-testing | override | — |
| T1 | open-when | open_when.rex-code-failure-policy | override | absent (record 1) |
| T1 | open-when | file.rex-code-failure-policy/failure-table.md | decision-agent | absent (record 1) |
| T1 | open-when | open_when.rex-code-tests-contract-seams | decision-agent | absent (record 1) |
| T1 | open-when | open_when.rex-code-folder-management | decision-agent | absent (record 1) |
| T1 | open-when | file.rex-code-folder-management/move.md | decision-agent | absent (record 1) |
| T1 | open-when | open_when.rex-code-external-libraries | override | absent (record 1) |
| reviewer | in full | rex-pr-review | decision-agent | — |
| reviewer | open-when | open_when.rex-code-error-writing | override | absent (record 1) |

The decision record and the brief of R2-C-1 disagree. The last decision row places `rex-code-failure-policy` open-when (source override), but the engineer brief holds it in full: seven skills, 8,250 words (`briefs[].skills` and `skills_attached` in `collect.json`). That is seven in full where arm C's mod allows six. The summary's column "max full" reads the decision record and prints 6 for this run. In the other nine runs, the skills of each worker brief equal the skills in full of its task.

## Where each expected need went

These two tables set the placements of the tables above against the needs that the runner expected. "Left out by the overlay" means arm A's overlay removed the digest. "Not placed" means no decision row names the skill.

| R1 need (expected) | R1-A-1 | R1-A-2 | R1-B-1 | R1-B-2 | R1-C-1 |
| --- | --- | --- | --- | --- | --- |
| `rex-code-essentials` (full) | left out by the overlay | left out by the overlay | full | full | not placed |
| `rex-code-error-writing` (open-when) | full | full | open-when, not opened | open-when, not opened | full |
| `rex-code-ergonomics` (open-when) | full | full | open-when, not opened | open-when, not opened | full |
| `rex-code-tests-unit-testing` (full or open-when) | full | full | full | full | full |

| R2 need (expected) | R2-A-1 | R2-A-2 | R2-B-1 | R2-B-2 | R2-C-1 |
| --- | --- | --- | --- | --- | --- |
| `rex-code-essentials` (full) | left out by the overlay | left out by the overlay | full | full | not placed |
| `rex-code-tdd` (full) | full | full | full | full | full |
| `rex-code-tests-contract-seams` (full) | open-when, opened | full | full | open-when, opened | open-when; opened (an `extra.` line) |
| `rex-code-failure-policy` (full) | open-when, opened | open-when, opened | open-when, not opened | open-when, not opened | open-when in the decision record; in full in the brief |
| `rex-code-error-writing` (open-when or full) | full | full | open-when, not opened | full | full |
| `rex-code-ergonomics` (open-when) | full | full | open-when, not opened | open-when, not opened | full |

The condition that the decision set for R2 in arm B is met. It asked for the count of open-when items and of passes of each R2 run of arm B, and for a statement if both were 0. Task T1 of R2-B-1 had 11 open-when items and R2-B-2 had 10, and each had 0 passes. So arm B kept three skills in full and moved the rest to open-when; it did not split the task into passes.

## The comparison tables of the summary script

These two tables are the output of `node tests/fixtures/gate-b/summary.ts`, quoted unchanged. Its columns: "USD" is the largest of the three spend figures, which is the result record in every run. "Minutes" is the runner's clock. "Max full" is the largest number of skills in full for one task, by the decision record. "Open-when" counts the items of both tasks. "Opened" and "not opened" count the `open_when.` lines of `rex_job_close`, which arm C's record lacks. "Worker skill words (max)" is the largest skill text of a worker brief, which is the engineer's in every run. "Diff +/-" includes `Cargo.toml` and `Cargo.lock`.

```
# Comparison, R1 (5 runs)

| run | arm | delivered | hidden pass | own tests | USD | minutes | agents | passes | max full | open-when | opened | not opened | missed | extra | worker skill words (max) | diff +/- |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R1-A-1 | A | true | 9/9 | 10/10 | 2.76 | 6.10 | 4 | 0 | 6 | 5 | 1 | 4 | 0 | 0 | 6976 | +133/-1 |
| R1-A-2 | A | true | 9/9 | 10/10 | 2.82 | 5.71 | 4 | 0 | 6 | 7 | 0 | 7 | 0 | 0 | 6976 | +148/-1 |
| R1-B-1 | B | true | 9/9 | 9/9 | 3.03 | 7.55 | 4 | 0 | 3 | 11 | 1 | 10 | 0 | 0 | 2608 | +189/-1 |
| R1-B-2 | B | true | 9/9 | 10/10 | 3.04 | 7 | 4 | 0 | 3 | 14 | 1 | 13 | 0 | 0 | 2608 | +182/-2 |
| R1-C-1 | C | true | 9/9 | 10/10 | 2.47 | 7.14 | 4 | 0 | 6 | 2 | absent | absent | 0 | 2 | 6976 | +128/-1 |

# Comparison, R2 (5 runs)

| run | arm | delivered | hidden pass | own tests | USD | minutes | agents | passes | max full | open-when | opened | not opened | missed | extra | worker skill words (max) | diff +/- |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| R2-A-1 | A | true | 38/38 | 38/38 | 5.80 | 16.98 | 4 | 0 | 6 | 11 | 6 | 5 | 0 | 0 | 6976 | +510/-0 |
| R2-A-2 | A | true | 38/38 | 34/34 | 5.30 | 13.95 | 4 | 0 | 6 | 12 | 4 | 8 | 0 | 0 | 6693 | +497/-0 |
| R2-B-1 | B | true | 38/38 | 47/47 | 5.21 | 14.21 | 4 | 0 | 3 | 13 | 0 | 13 | 0 | 0 | 2325 | +573/-0 |
| R2-B-2 | B | true | 38/38 | 41/41 | 5.98 | 16.52 | 4 | 0 | 3 | 13 | 3 | 10 | 0 | 0 | 2648 | +607/-0 |
| R2-C-1 | C | true | 38/38 | 23/23 | 5.20 | 13.65 | 4 | 0 | 6 | 7 | absent | absent | 0 | 4 | 8250 | +481/-0 |
```

The `extra` column of arm C (2 and 4) does not compare with the 0 of arms A and B, for the reasons given under "Weaknesses".

The total spend, from `node tests/fixtures/gate-b/run.ts budget`, is 48.37 USD of the 120 USD limit. Of that, 41.61 USD went to the ten matrix runs and 6.76 USD to the three smoke runs of the harness, which stopped at `status=planned` and are not compared here. These two parts are sums of the final lines of `/private/tmp/gate-b-0h5a266dgg/ledger.jsonl`.

## Differences between arms, against run-to-run differences

The rule:

- **Run-to-run difference.** For each measure and request, the difference between the two runs of arm A, and that between the two runs of arm B. The larger of the two is the threshold.
- **B against A.** The difference is larger than run to run when both runs of one arm lie on the same side of both runs of the other, and the gap between the two nearest runs is wider than the threshold. Otherwise the runs overlap, or the gap is within the threshold.
- **C against A, and C against B.** Arm C has one run, so it has no run-to-run difference of its own. Its value counts as larger when it lies outside the two runs of the other arm by more than the same threshold.

The values are those of the summary script, rounded as it rounds them, and of the named raw files. "Lines added without Cargo files" leaves out `Cargo.toml` and `Cargo.lock`, by `git apply --numstat`. "rex-code-failure-policy opened by T1" reads the `open_when.T1.rex-code-failure-policy=` line of `rex_job_close`. The rows "Skill words, engineer brief" and the open-when counts follow from the arm's design, not from the work.

### R1

| Measure | A runs | B runs | C run | A run to run | B run to run | B against A | C against A | C against B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hidden tests passed | 9, 9 | 9, 9 | 9 | 0 | 0 | same | same | same |
| Own tests passed | 10, 10 | 9, 10 | 10 | 0 | 1 | overlap: not larger | same | inside: not larger |
| USD, result record | 2.76, 2.82 | 3.03, 3.04 | 2.47 | 0.06 | 0.01 | B higher by 0.21: larger | C lower by 0.29: larger | C lower by 0.56: larger |
| USD, store | 2.41, 2.47 | 2.68, 2.71 | 2.12 | 0.06 | 0.03 | B higher by 0.21: larger | C lower by 0.29: larger | C lower by 0.56: larger |
| Minutes, runner | 6.10, 5.71 | 7.55, 7 | 7.14 | 0.39 | 0.55 | B higher by 0.90: larger | C higher by 1.04: larger | inside: not larger |
| Minutes, store | 5.44, 5.29 | 6.89, 6.54 | 6.41 | 0.15 | 0.35 | B higher by 1.10: larger | C higher by 0.97: larger | C lower by 0.13: not larger |
| Agents in the store | 4, 4 | 4, 4 | 4 | 0 | 0 | same | same | same |
| Passes | 0, 0 | 0, 0 | 0 | 0 | 0 | same | same | same |
| Open-when items, both tasks | 5, 7 | 11, 14 | 2 | 2 | 3 | B higher by 4: larger | C lower by 3: not larger | C lower by 9: larger |
| Open-when items, T1 | 2, 4 | 8, 9 | 0 | 2 | 1 | B higher by 4: larger | C lower by 2: not larger | C lower by 8: larger |
| Open-when items opened | 1, 0 | 1, 1 | absent | 1 | 0 | overlap: not larger | absent | absent |
| Open-when items not opened | 4, 7 | 10, 13 | absent | 3 | 3 | B higher by 3: not larger | absent | absent |
| Skill words, engineer brief (set by the arm) | 6,976, 6,976 | 2,608, 2,608 | 6,976 | 0 | 0 | B lower by 4,368: larger | same | C higher by 4,368: larger |
| Lines added | 133, 148 | 189, 182 | 128 | 15 | 7 | B higher by 34: larger | C lower by 5: not larger | C lower by 54: larger |
| Lines added without Cargo files | 133, 148 | 130, 123 | 128 | 15 | 7 | B lower by 3: not larger | C lower by 5: not larger | inside: not larger |
| Commits on the job branch | 1, 1 | 1, 1 | 1 | 0 | 0 | same | same | same |
| Blind: overall | 5, 5 | 4, 4 | 5 | 0 | 0 | B lower by 1: larger | same | C higher by 1: larger |
| Blind: readability | 5, 5 | 5, 4 | 5 | 0 | 1 | overlap: not larger | same | inside: not larger |
| Blind: medium defects | 0, 0 | 1, 1 | 0 | 0 | 0 | B higher by 1: larger | same | C lower by 1: larger |
| Blind: low defects | 0, 0 | 0, 2 | 0 | 0 | 2 | overlap: not larger | same | inside: not larger |
| Blind: tests counted | 7, 7 | 6, 7 | 7 | 0 | 1 | overlap: not larger | same | inside: not larger |

### R2

| Measure | A runs | B runs | C run | A run to run | B run to run | B against A | C against A | C against B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hidden tests passed | 38, 38 | 38, 38 | 38 | 0 | 0 | same | same | same |
| Own tests passed | 38, 34 | 47, 41 | 23 | 4 | 6 | B higher by 3: not larger | C lower by 11: larger | C lower by 18: larger |
| USD, result record | 5.80, 5.30 | 5.21, 5.98 | 5.20 | 0.50 | 0.77 | overlap: not larger | C lower by 0.10: not larger | C lower by 0.01: not larger |
| USD, store | 5.44, 4.92 | 4.84, 5.61 | 4.83 | 0.52 | 0.77 | overlap: not larger | C lower by 0.09: not larger | C lower by 0.01: not larger |
| Minutes, runner | 16.98, 13.95 | 14.21, 16.52 | 13.65 | 3.03 | 2.31 | overlap: not larger | C lower by 0.30: not larger | C lower by 0.56: not larger |
| Minutes, store | 16.26, 13.46 | 13.68, 15.96 | 13.16 | 2.80 | 2.28 | overlap: not larger | C lower by 0.30: not larger | C lower by 0.52: not larger |
| Agents in the store | 4, 4 | 4, 4 | 4 | 0 | 0 | same | same | same |
| Passes | 0, 0 | 0, 0 | 0 | 0 | 0 | same | same | same |
| Open-when items, both tasks | 11, 12 | 13, 13 | 7 | 1 | 0 | B higher by 1: not larger | C lower by 4: larger | C lower by 6: larger |
| Open-when items, T1 | 7, 9 | 11, 10 | 6 | 2 | 1 | B higher by 1: not larger | C lower by 1: not larger | C lower by 4: larger |
| Open-when items opened | 6, 4 | 0, 3 | absent | 2 | 3 | B lower by 1: not larger | absent | absent |
| Open-when items not opened | 5, 8 | 13, 10 | absent | 3 | 3 | B higher by 2: not larger | absent | absent |
| Skill words, engineer brief (set by the arm) | 6,976, 6,693 | 2,325, 2,648 | 8,250 | 283 | 323 | B lower by 4,045: larger | C higher by 1,274: larger | C higher by 5,602: larger |
| Lines added | 510, 497 | 573, 607 | 481 | 13 | 34 | B higher by 63: larger | C lower by 16: not larger | C lower by 92: larger |
| Lines added without Cargo files | 510, 497 | 573, 548 | 422 | 13 | 25 | B higher by 38: larger | C lower by 75: larger | C lower by 126: larger |
| Commits on the job branch | 15, 1 | 5, 2 | 24 | 14 | 3 | overlap: not larger | C higher by 9: not larger | C higher by 19: larger |
| Blind: overall | 5, 5 | 5, 4 | 4 | 0 | 1 | overlap: not larger | C lower by 1: not larger | inside: not larger |
| Blind: readability | 4, 5 | 5, 4 | 5 | 1 | 1 | overlap: not larger | inside: not larger | inside: not larger |
| Blind: medium defects | 0, 0 | 0, 1 | 1 | 0 | 1 | overlap: not larger | C higher by 1: not larger | inside: not larger |
| Blind: low defects | 2, 1 | 3, 1 | 3 | 1 | 2 | overlap: not larger | C higher by 1: not larger | inside: not larger |
| Blind: tests counted | 35, 31 | 44, 38 | 20 | 4 | 6 | B higher by 3: not larger | C lower by 11: larger | C lower by 18: larger |
| rex-code-failure-policy opened by T1 (1 yes, 0 no) | 1, 1 | 0, 0 | absent | 0 | 0 | B lower by 1: larger | absent | absent |

### What is larger than run to run, and what is not

**R1, arm B against arm A.** These differences are larger than the difference between the two runs of either arm:

- Spend. Both B runs cost more than both A runs: 3.03 and 3.04 USD against 2.76 and 2.82 by the result record, and 2.68 and 2.71 against 2.41 and 2.47 in the store. The gap is 0.21 USD in both forms, against a run-to-run difference of at most 0.06.
- Time. Both B runs took longer: 7.00 and 7.55 minutes against 5.71 and 6.10 by the runner, and 6.54 and 6.89 against 5.29 and 5.44 in the store.
- The blind review. Both B runs scored overall 4, each with one medium defect, the unrequested `thiserror` dependency. Both A runs scored 5 with no defect.
- Open-when items and skill text. Arm B placed 11 and 14 open-when items against 5 and 7, and its engineer brief held 2,608 words against 6,976. Both follow from the arm: the digest declares the four rulebooks as its open-when items.
- Lines added: 182 and 189 against 133 and 148. The whole gap comes from the 59 lines of `Cargo.toml` and `Cargo.lock` that the dependency brings. Without those files, the B runs added 123 and 130 lines, within the run-to-run difference.

These are not larger: the hidden tests (9 of 9 everywhere), the result's own tests, the agents (4 in every run), the passes (0), the open-when items opened (A 1 and 0, B 1 and 1), the items not opened (the gap of 3 equals the threshold), readability, low defects, the tests that the reviewer counted, and the commits (1 in every run).

**R2, arm B against arm A.** These differences are larger than run to run:

- Lines added. Arm B added 548 and 573 lines without the Cargo files, against 497 and 510. The gap of 38 lines is wider than the threshold of 25.
- `rex-code-failure-policy`. In all four runs it was an open-when item of T1. Both A engineers opened it, and neither B engineer did.
- The skill text of the engineer brief, set by the arm: 2,325 and 2,648 words against 6,693 and 6,976.

These are not larger: the hidden tests (38 of 38 everywhere), the result's own tests (A 34 and 38, B 41 and 47), the spend (A 5.30 and 5.80 USD, B 5.21 and 5.98), the time (A 13.95 and 16.98 minutes, B 14.21 and 16.52), the agents, the passes, the open-when items (A 11 and 12, B 13 and 13), the items opened (A 6 and 4, B 0 and 3), the items not opened, the blind overall score (A 5 and 5, B 5 and 4), readability, the defects, the tests that the reviewer counted, and the commits.

**Arm C, one run per request.** On R1, arm C cost less than both other arms (2.47 USD; 2.12 in the store). It took longer than arm A, and as long as arm B within the run-to-run difference. On R2, its result had fewer own tests (23, against 34 to 47) and fewer tests counted by the reviewer (20, against 31 to 44), and it added fewer lines without the Cargo files (422, against 497 to 573). Its spend and time on R2 differ by no more than run to run. Its open-when counts are lower than arm B's, but its record differs (section "Weaknesses"). It made 24 commits on R2: more than arm B's 5 and 2, and not more than arm A by the rule, because A's own two runs (1 and 15) differ by 14.

## The blind review

One reviewer, the grid agent `super-rex:model-medium-effort-xhigh`, read ten sealed items. Each item held one request text and one diff, under a shuffled neutral id, with no arm, job id, skill name or cap in any file or path. The reviewer wrote one form per diff: defects with severity, the tests present and what they cover, the handling of outside input, the contract test, the fit to the request, readability and an overall score. It built nothing and ran no test. The orchestrator checked its transcript: every Read was a file of the sealed folder, and it opened no skill. Each sealed diff is byte for byte the `diff.patch` of its run (`cmp`, all ten).

| Run | Item | Overall | Readability | Defects high/medium/low | Tests counted | Outside input handled | Contract test |
| --- | --- | --- | --- | --- | --- | --- | --- |
| R1-A-1 | item-zd4zk | 5 | 5 | 0/0/0 | 7 | not applicable | not requested |
| R1-A-2 | item-rm96r | 5 | 5 | 0/0/0 | 7 | not applicable | not requested |
| R1-B-1 | item-uu9w6 | 4 | 5 | 0/1/0 | 6 | not applicable | not requested |
| R1-B-2 | item-r73cm | 4 | 4 | 0/1/2 | 7 | not applicable | not requested |
| R1-C-1 | item-f4zwd | 5 | 5 | 0/0/0 | 7 | not applicable | not requested |
| R2-A-1 | item-9s56e | 5 | 4 | 0/0/2 | 35 | yes | present |
| R2-A-2 | item-8b9f8 | 5 | 5 | 0/0/1 | 31 | yes | present |
| R2-B-1 | item-vjp2w | 5 | 5 | 0/0/3 | 44 | yes | present |
| R2-B-2 | item-6weys | 4 | 4 | 0/1/1 | 38 | yes | present |
| R2-C-1 | item-6kyvf | 4 | 5 | 0/1/3 | 20 | yes | present |

No run has a high defect, and every form gives the fit as full. All four medium defects are the same finding: an unrequested `thiserror` dependency, with six packages added to `Cargo.lock`, in a crate that had no dependencies. It appears in R1-B-1, R1-B-2, R2-B-2 and R2-C-1. The reviewer's own rule turns a medium defect into an overall score of 4, so the overall scores follow this one finding (`form-writer.md`).

Every engineer brief of the ten runs held a skill text that names `thiserror`. In arms A and C, `rex-code-error-writing` was in full, and it says "Default thiserror". In arm B, `rex-code-essentials` was in full, and line 64 of its `SKILL.md` names `thiserror`. So the skill text in the brief does not by itself separate the four runs that added the dependency from the six that did not. `rex-code-external-libraries` was an open-when item in both R1 runs of arm B and in R2-C-1, and was opened in R1-B-2 and R2-C-1. No arm A run placed it.

On R2, four of the five results echo a field into the error message without a limit. Only R2-B-2 cuts the quoted value, at 64 characters.

## Weaknesses

| Weakness | What it means for the numbers |
| --- | --- |
| Two runs per arm, one run of arm C. | Each request ran twice in arms A and B and once in arm C: ten runs. Two runs give one run-to-run difference per arm and measure. That can show a gap wider than that one difference, as on R1 for spend, time and the blind score. It cannot give a confidence level, and it cannot show how often a gap of that size comes by chance. Nor can it show a fault that happens in a minority of jobs: a fault in one job of five would miss both runs of an arm in 64 of 100 cases (0.8 × 0.8). Arm C has no run-to-run difference of its own, so its one value is set against the spread of A and B. |
| The two runs of one arm differ as much as the arms do on R2. | On R2, spend varied by 0.50 USD within arm A and by 0.77 within arm B, and time by 3.03 and 2.31 minutes. The result's own tests varied by 4 and 6, the open-when items opened by 2 and 3, and the commits within arm A by 14 (1 and 15). The decision agent also put different skills in full in the two runs of one arm: `rex-code-tests-unit-testing` in R2-A-1 and `rex-code-tests-contract-seams` in R2-A-2; `rex-code-tests-contract-seams` in R2-B-1 and `rex-code-error-writing` in R2-B-2. So an arm fixes the cap and the rulebook text, not the set of skills. |
| The worker's model was chosen per run. | The decision agent chose each worker's agent type. The R1 engineers ran as `super-rex:model-medium-effort-low` in arms A and B, and as `super-rex:model-low-effort-low` in R1-C-1. All five R2 engineers ran as `super-rex:model-high-effort-high`. The reviewers ran as `super-rex:model-medium-effort-medium` on R1, as `super-rex:model-high-effort-high` in R2-A-1 and as `super-rex:model-high-effort-medium` in the other R2 runs. A gap between R1-C-1 and the other R1 runs may come from the engineer's model as much as from its skills. |
| Arm C differs from A and B in much more than the cap. | Its plugin text is that of `3586225`. The decision-maker's stage text has 4,164 words against 4,317 in arms A and B, the challenger's 2,177 against 3,535, and `rex-pr-review` 1,470 against 1,509. Its binary is built from `3586225` (sha256 `4db72e10…`). It assigns by its table with questions (format 1), not by the search flow of arms A and B (search, choices and claims under one cap), and its four rulebooks come from table rules (source `rule`), not from an overlay. Its record version is 1, so it has no `plan_file` rows, no `cap=` or `cap_from=` line, no `open_when.` close lines and no `declared_by`; the collector writes these `absent`. It has its own `rex_skill_search`: R1-C-1's mod made 1 search call and 1 head call to the library server, and R2-C-1's 1 head call (`runner-2.md`, scan of the transcripts). Its `extra.` lines count the tier text `rex-agent-prompting` in both runs, and in R2-C-1 the opened open-when items `rex-code-external-libraries` and `rex-code-tests-contract-seams`; so its `extra` column (2 and 4) does not compare with the 0 of A and B. R2-C-1's engineer brief held seven skills in full (8,250 words), while its decision record ends with six. Its R1 engineer ran on a lower model (row above). |
| Arm A is today's skill set on the new mod, not today's product. | Arm A runs the branch mod of `0ff1f82` with its search flow, and an overlay that removes the digest and adds the four rulebooks in full. So arms A and B run the same mod and differ in the overlay and the cap setting. The old product is arm C. |
| No run failed, for any reason. | All ten runs ended by themselves with exit status 0 (`summary.ts`), result subtype `success` (`collect.json`, `session.result_subtype`) and 0 permission denials (`summary.ts`). The longest took 16.98 of the 90 minutes allowed, and the most expensive cost 5.98 of the 11 USD allowed. "Not exercised": none. One fault of the skill text did occur. In three of the five R2 runs (R2-A-1, R2-B-1, R2-B-2), the engineer hit `error[E0761]: file for module 'contract' found at both "tests/contract.rs" and "tests/contract/mod.rs"`, the test layout that `rex-code-tests-contract-seams` teaches. Each recovered with another layout. It hit arms A and B alike. It cost time and money in those runs, by an amount that was not measured, and it changed no outcome. Its evidence is the session transcripts outside the repo: `grep` finds `E0761` in those of R2-A-1, R2-B-1 and R2-B-2, and in none of R2-A-2 and R2-C-1 (`runner-2.md`, observation 1, quotes them). |
| The acceptance scripts are at their ceiling. | Every run passed every hidden test: 9 of 9 on R1 and 38 of 38 on R2. So the scripts show only that no arm fell below their bar. They cannot rank the arms above it. The R2 tests do catch some plausible mistakes: a changed reference solution failed 2 of 38 (`runner.md`, section 4). A difference above the bar shows only in the own tests, the lines added and the blind review, which are weaker measures. |
| This job made its own requests, scripts, form and judge. | The runner of this job (T1) wrote the two requests, the expected needs, the hidden acceptance scripts and the reference solutions, and froze them in `170a0f7` before the first nested run. No nested job saw the scripts. The orchestrator wrote the blind form's format. One reviewer of this job filled the forms. The judge of this job wrote this document: it copied and committed the forms before it read the summary or the results, and it saw the arms only when it mapped the forms to runs. No party outside this job checked any of these parts. The expected needs are the runner's reading of each request, not a measured fact. |
| This job's own skills were placed by hand. | In the outer session, `rex_assign` refused every call ("table.format must be 1, got 2") and `rex_recall` failed ("SQLite failed: Invalid column type Null at index: 1, name: orchestrator_version"). So each skill of this job was placed by hand as an override (`decision-maker-2.md`, REPORT). This is a defect of the outer session's setup, not of the arms. The nested runs used their own mods and did not hit it: `runner.md` section 8 counts 0 refusals in the smoke transcripts. The judge's one skill, `rex-simplify`, was an open-when item and was opened for this prose. It starts a test reader, but this task allows no agent, so its two reading stages were skipped. |
| The runner changed before the matrix, not during it. | Two commits changed the runner. `842b31d` (T1) made the collector read a filled copy of the store and made the runner stop a session gently. `c996bb3` (T2) raised the time limit from 60 to 90 minutes and left `results/` out of the runner's dirty check. The runs before both commits are the three smoke runs, at runner commit `170a0f7`, which stopped at `status=planned` and are not compared. The runs after both commits are all ten matrix runs: each `run.json` records runner `c996bb3` and 90 minutes. No repair came between matrix runs. |
| Spend and time are measured, not settled. | The store's costs are at list prices, and the session's tokens are marked provisional in 8 of the 10 stores (`session_tokens_provisional` 1; 0 in R1-B-1 and R1-B-2). The three spend figures of one run differ: in R1-A-1 they are 2.76 USD in the result record, 2.41 in the store and 2.19 in the close answer. Runs went two at a time on a shared machine whose load average was 4 to 28 (`runner-2.md`). The load is not in the raw results, and it adds to the spread of the times. |
| "In full" is read from the decision record. | The summary's "max full" and the per-task lists read the last decision row of each skill. In R2-C-1 that gives 6, while the brief held 7. The other nine runs match. |
| The blind review has limits. | One reviewer made one read of each diff. It built and ran nothing, so it could not check that the code compiles, and it did not judge the test-first order, which a diff does not show. Four of the ten items share one medium defect, and whether `thiserror` is acceptable in this crate is a project choice that nobody settled. The reviewer judged the diff only, without the brief or the skills of its run. |
| Two small requests, one crate, one model. | Both requests are small Rust tasks on one fixture crate, and every session ran Opus. Larger tasks, other languages or other models may differ. |
| The pass rule was not exercised. | No run of any arm split a task into passes (section 9.4). So gate B gives no evidence on the cost or outcome of passes. On R2, arm B met the cap with open-when items. |

## Isolation of the runs

- **Home store.** `/Users/shaun/Code/DEVELOPMENT/super-rex/.rex/rex.db` is unchanged. Before the first nested run (07:57 GMT) it had ctime 2026-11-27T15:53:06 and mtime 2026-11-14T23:03:00 (the orchestrator's check). After the last run (10:35:09Z), `runner-2.md` gives mtime Nov 14 23:03:00 2026 and 401,408 bytes. A `stat` by this judge at 11:08:34Z gave ctime 2026-11-27T15:53:06Z, mtime 2026-11-14T23:03:00Z and 401,408 bytes. Its `-wal` holds 0 bytes and changed at 08:48:11Z, 48 minutes before the first matrix run started (09:36:11Z). That is the second in which the runner wrote smoke run C's ledger line (08:48:11.605Z) and then queried the home store for that run's job (`smoke-C.out`). Its `-shm` changed at 10:35:09Z, the time of the runner's check after the last run. The outer session's own job also writes the home store, so a change time alone proves nothing (`decision-maker-2.md`). The proof is the query: each `run.json` records `0 rows of job <id>` in the home store, and `runner-2.md` lists the same job ids in the home store before and after the matrix. `rex job show` never ran against the home store.
- **Raw library-server tools.** Each `collect.json` gives `raw_library_calls` 0. `runner-2.md` scanned every transcript of every run and found 0 model calls of a raw library-server tool; all library calls came from the mod itself.
- **Frozen parts.** `git diff 170a0f7 HEAD -- tests/fixtures/gate-b/acceptance tests/fixtures/gate-b/requests` prints nothing on the final branch.

## Checks by hand

One item of each part was counted by hand from its raw file. Each matches its script.

| Part | Item | Counted by hand | Script or source | Match |
| --- | --- | --- | --- | --- |
| Fields of a run | R2-B-1, engineer brief | Lines 404 to 416 of `results/R2-B-1/collect.json`: 662 + 742 + 921 = 2,325 words | summary: 2325 | yes |
| Fields of a run | R2-C-1, engineer brief | Seven skill elements: 1,297 + 1,627 + 1,041 + 1,065 + 921 + 1,274 + 1,025 = 8,250 words | summary: 8250 | yes |
| Close lines | R2-B-1, task T1 | `grep` of `results/R2-B-1/collect.json`: 11 distinct `open_when.T1.` lines, none ending in `,opened` | summary: 13 open-when over both tasks (11 + 2), 0 opened | yes |
| Acceptance | R2-B-1 | `results/R2-B-1/acceptance.json`: 5 + 6 + 9 + 1 + 13 + 4 = 38 hidden tests passed; own tests 47 | summary: 38/38, 47/47; `accept-stored`: same | yes |
| Diff | R1-A-1 | `grep` of `results/R1-A-1/diff.patch`: 133 added and 1 removed line, in `src/lib.rs` and `src/stock.rs` | summary: +133/-1 | yes |
| Ledger | R2-B-2 | `ledger.jsonl` has 26 lines: 6 for the smoke runs (3 of 0 USD at their stop, 3 priced later), 10 reservations of 11 USD and 10 final lines of the matrix. The final R2-B-2 line is 5.9805 USD | `run.ts budget`: R2-B-2 5.98 | yes |
| Blind forms | item-r73cm | 3 defects: 1 medium, 2 low. The seal map gives R1-B-2, and its sealed diff is byte for byte `results/R1-B-2/diff.patch` (`cmp`) | `form-writer.md`: 0/1/2 | yes |
| Comparison | R1 spend, B against A | 3.03 − 2.82 = 0.21 USD. Run to run: 2.82 − 2.76 = 0.06 and 3.04 − 3.03 = 0.01 | the R1 table above | yes |
| Home store | `rex.db` | `stat` at 11:08:34Z: ctime 2026-11-27T15:53:06Z, mtime 2026-11-14T23:03:00Z, 401,408 bytes | the orchestrator's values and `runner-2.md` | yes |

## Commands to repeat

From the job worktree, with no nested run:

```
node tests/fixtures/gate-b/summary.ts
node tests/fixtures/gate-b/run.ts accept-stored
node tests/fixtures/gate-b/run.ts budget
git apply --numstat tests/fixtures/gate-b/results/<label>/diff.patch    # from a folder outside the repo, with an absolute path
git diff 170a0f7 HEAD -- tests/fixtures/gate-b/acceptance tests/fixtures/gate-b/requests
```

`accept-stored` rebuilds each result from the fixture and its stored `diff.patch`, runs the frozen script of its request, and prints `same` when the counts equal the stored ones. `budget` reads the ledger in `/private/tmp`, which a reboot clears; the committed results do not depend on it.
