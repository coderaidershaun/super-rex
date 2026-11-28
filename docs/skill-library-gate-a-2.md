# Skill library gate A, second measurement: the evidence

This is the second measurement of gate A of the skill library spec (section 12), after the three repair jobs that followed the first measurement. It was measured at base commit `54d74f2` (`54d74f204205463c037361f6f158c52a5d0e9a67`), with the binary built from it. The first measurement, `docs/skill-library-gate-a.md`, was made at `75566e3`. You decide whether the mod is changed now. This document gives the evidence and no verdict.

The two bars, with both measurements:

- **Bar 1: the right skill is in the top five for at least 70% of needs.** The first primary blind run was at 60.7% (54 of 89). Now the same forms of run 1 are at 74.2% (66 of 89), run 2 at 69.9% (65 of 93), the reference forms at 76.5% (52 of 68), and the two fresh blind runs at 72.3% (68 of 94) and 72.5% (66 of 91).
- **Bar 2: lookups A and B assign no skill that a reviewer judges wrong.** The first run 1 had 5 wrong tier B items. Now run 1 has 2, run 2 has 5, and the reference forms and both fresh runs have none. All 6 distinct wrong pairs come from choices in the old forms of runs 1 and 2.

Read these numbers with part 7. The old forms are not a blind test of the repairs, because the repairs were made by parties that had read these items and their results. The fresh forms are blind to the headers, but they cover the same 23 items, and they are scored with labels and verdicts that are mostly the first measurement's.

What changed, and where it comes from:

1. Bar 1 rose because of the coding digest. `rex-code-essentials` is now at rank 1 of every code item, in every set; in the first run 1 it was at rank 13 to 17. That gives 13 more hits in each old set. The four rulebooks no longer claim `writes_code`, so they lose 1 hit in run 1, and 2 in run 2 and the reference, on the one item whose work is the rulebooks. The needs that expect lookup B or C are hit as before, within one need.
2. Bar 2 fell because of the header repair. The new `writes_code` scopes, and the claims taken from `rex-code-smells` and `rex-code-tdd`, stop 5 of the 11 wrong pairs and 5 of the 17 doubtful tier B pairs of the first measurement in every set. The other 6 wrong pairs come back only where an old form still makes the tick that brought them, and neither fresh run makes those ticks.
3. Each page now lists all tier A items, then all tier B items, then tier C. So pool items no longer stand before a tier A or B item, and adding the pool changes no rank among the first five tier A and B items.

Two things did not change. Keyword search (lookup C) still finds little: it gives 2 to 4 hits per set, all of them library skills on reviewer items, and no pool skill that a label names is in any top five. No value of the keyword ratio changes a hit.

## How the numbers were made

| Input | Value |
| --- | --- |
| Binary | `target/debug/rex` 0.14.0, built in the job worktree. `src`, `plugin/library`, `plugin/vocab`, `Cargo.toml` and `Cargo.lock` equal the base (`results/binary.txt`, line `i2`). |
| Library | `plugin/library`, 25 skills, vocabulary version 2. Against the first measurement's `75566e3`, it holds the three repairs (headers `806a813`, search `b82f50e`, vocabulary `54d74f2`) and the open-when items that job `0h0vicc9dg` (`ee3170d`) added to 13 headers. |
| Filler pool | TerminalSkills/skills at `42289059901710441bfa8081c08c3a9f36b93f9c`, 1,146 skills, outside the repo at `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/terminalskills/skills`, the same pool as the first measurement |
| Index version of every answer | `sha256:8b1943d899b481c80a8a68def5233716ca48a41f886c73ec3e05a034919bde51` (library, then pool) |
| Items | The same 23 items of `tests/fixtures/gate-a/tasks.json` |
| Old forms | `run-1`, `run-2` and `reference` of `tests/fixtures/gate-a/`, 23 each, unchanged. They were written under vocabulary 1. |
| Fresh forms | `fresh-1` and `fresh-2` in `tests/fixtures/gate-a-2/forms/`, 23 each, copied unchanged from new sealed folders |
| Repo facts | The primary runs use the repo facts of `75566e3`, so every set differs from the first measurement only in binary, library and vocabulary. A second run with the facts of `54d74f2` is reported apart. |
| Labels | The 68 skill labels and the need labels of `tests/fixtures/gate-a/labels.json`, unchanged. The fresh need labels are in `tests/fixtures/gate-a-2/labels-fresh.json`. |
| Verdicts | `tests/fixtures/gate-a/judgments.json`, unchanged, plus 1 new verdict in `tests/fixtures/gate-a-2/judgments-new.json` |
| Results | `tests/fixtures/gate-a-2/results/`. Results name a pool item by skill, library, tier and rank only. The full answers hold pool text, so they stay outside the repo, in `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/raw/`. |
| Order of commits on `rex/0h1scfkovx` | first briefs `0f61185`, runner's scripts and no-label measures `b72d600`, fresh forms `21888b5`, fresh need labels `45b4f37`, fresh results `174011a`, new verdict `ec008c9`, scores `871a283`, fresh briefs `96f69eb` and `e3ab446`, the scores with the old-standard need labels `7b3aa15`, then this document |

In this document, `results/` means `tests/fixtures/gate-a-2/results/`. Every number is at base `54d74f2` unless it is marked as the first measurement's. Each script prints numbered lines such as `k1.2`, and each source below names the output file and its line. The runner's README section "Commands" lists the no-label commands of the old sets. The section "Scores and fresh sets" of `tests/fixtures/gate-a-2/README.md` lists every command of this document, in order, with its output file.

The counting rules are the first measurement's. A need is either an item paired with one library skill that its label names, or one free-text need of a form that has a right skill. A need is hit when one of its skills is at rank 1 to 5 of the item's first page, over all tiers. A free-text need with no right skill is counted apart and never scored.

## 1. The old forms scored again

**Result.** The same forms of run 1 now put the right skill in the top five for 66 of 89 needs (74.2%), against 54 of 89 (60.7%) in the first measurement. Run 2 rose from 57.0% to 69.9%, and the reference forms from 60.3% to 76.5%.

| Measure (top five) | Run 1, first | Run 1, now | Run 2, first | Run 2, now | Reference, first | Reference, now |
| --- | --- | --- | --- | --- | --- | --- |
| All needs | 54 of 89 (60.7%) | 66 of 89 (74.2%) | 53 of 93 (57.0%) | 65 of 93 (69.9%) | 41 of 68 (60.3%) | 52 of 68 (76.5%) |
| Library skill labels | 43 of 68 (63.2%) | 55 of 68 (80.9%) | 39 of 68 (57.4%) | 51 of 68 (75.0%) | 41 of 68 (60.3%) | 52 of 68 (76.5%) |
| Free-text needs | 11 of 21 (52.4%) | 11 of 21 (52.4%) | 14 of 25 (56.0%) | 14 of 25 (56.0%) | not labelled | not labelled |
| Expected lookup A | 4 of 20 (20.0%) | 16 of 20 (80.0%) | 5 of 20 (25.0%) | 16 of 20 (80.0%) | 5 of 20 (25.0%) | 16 of 20 (80.0%) |
| Expected lookup B | 37 of 41 (90.2%) | 37 of 41 (90.2%) | 32 of 41 (78.0%) | 33 of 41 (80.5%) | 33 of 41 (80.5%) | 33 of 41 (80.5%) |
| Expected lookup C | 13 of 28 (46.4%) | 13 of 28 (46.4%) | 16 of 32 (50.0%) | 16 of 32 (50.0%) | 3 of 7 (42.9%) | 3 of 7 (42.9%) |
| Hits found by tier A, B, C | 5, 48, 1 | 16, 47, 3 | 6, 46, 1 | 16, 46, 3 | 5, 35, 1 | 16, 34, 2 |
| Without the 3 items that quote a header | 45 of 71 (63.4%) | 56 of 71 (78.9%) | 44 of 75 (58.7%) | 56 of 75 (74.7%) | 33 of 56 (58.9%) | 44 of 56 (78.6%) |
| Needs with no hit | 35 | 23 | 40 | 28 | 27 | 16 |

Source (base `54d74f2`): lines `k1.2` to `k1.6` and `k2.2` of `results/score-<set>.txt`, made by `score-hits.ts` with the first measurement's own label files: `tests/fixtures/gate-a/results/labels/labels-run1.json` (68 skill labels and 56 need labels of run 1), `labels-run2.json` (68 and 50) and `labels-skills-only.json` (68 skill labels, for the reference). The first measurement's numbers are lines `k1.2` to `k1.6` and `k2.2` of `tests/fixtures/gate-a/results/score-<set>.txt`. With the four rulebooks counted as labels too, run 1 is at 66 of 141 (46.8%), against 67 of 141 (47.5%) (`results/score-run-1-with-rulebooks.txt`, line `k1.2`).

**The digest.** `rex-code-essentials` is at rank 1, tier A, on all 13 code items that the labels give it, in run 1, run 2 and the reference (line `k1.8`). In the first run 1 it was at rank 13 to 17 on the same 13 items. It is also at rank 1, tier A, on `0h0d1109wo-T1`, the item that writes it and that the labels do not give it (first: rank 12 in run 1, 9 in run 2 and 7 in the reference). The old verdict on that pair is doubtful.

**Needs with no hit in run 1.** There are 23 (line `k1.6` of `results/score-run-1.txt`). They are the 35 misses of the first measurement less the 13 misses of the digest, plus one rulebook:

| Group | Needs |
| --- | --- |
| The four rulebooks on `0h0d1109wo-T1`, expected A (4) | `rex-code-philosophy`, `rex-code-commenting`, `rex-code-ergonomics` and `rex-code-error-writing`, each on no page. In the first run 1, three of them missed at ranks 6, 9 and 15, and `rex-code-commenting` was a hit. |
| Expected B (4) | `0h096dyeq9-T2` `rex-code-folder-management` rank 6; `0h0dnqm24i-T1` `rex-code-validation-plan` rank 6 (first: 9); `0h0f8vnww4-T1` `rex-code-failure-policy` rank 6 and `rex-code-folder-management` rank 7 |
| Reviewer skills, expected C (5) | `0h0d1109wo-reviewer`: the four rulebooks, on no page; `0h0fitv57s-reviewer`: `rex-skill-language`, on no page |
| Free-text needs (10) | The same 10 needs as in the first run 1. "SQLite FTS5 and bm25 ranking in bundled rusqlite" has `sqlite` at rank 11 (first: 14), and "stub stdio MCP server" has `mcp-server-builder` at rank 9 (first: 11). The other 8 have no right skill on any page: "plugin manifest key for MCP servers", "headless claude session with allowed and disallowed tools", "hand-written MCP JSON-RPC server over stdio", "SQLite FTS5 query with weighted bm25", "escape caller text in FTS5 queries", "refusal text that names the tool to use" (first: `rex-code-error-writing` at rank 12), "drive a headless claude session and quote its init line" and "check each rule against the code". |

The four rulebook misses on `0h0d1109wo-T1` come from the repair itself. The first labels expect the four rulebooks at lookup A on this one item, because its work is the rulebooks themselves. The header repair took `writes_code` from the four rulebooks, so that the digest is the one rule skill of a code task. Now no lookup returns them for this item. They miss in all five sets, and they are 4 of the 89 needs of run 1 (4.5 points). Run 2 has 28 misses and the reference 16; their lists are in `results/score-run-2.txt` and `results/score-reference.txt`.

**Tier C.** In run 1, 13 of the 28 needs that expect lookup C are hit: 10 through a tier B item and 3 through a tier C item (line `k1.5`). The 3 tier C hits are `rex-skill-language` for `0h0d1109wo-reviewer` (rank 2), and `rex-code-design-sketch` for `0h0dnqm24i-reviewer` (rank 1), which counts as one skill label and one free-text need. Run 2 has 3 such hits and the reference 2, all library skills on reviewer items. No pool skill that a label names is in any top five.

## 2. Lookups A and B judged again

**Result.** Wrong tier B items fell from 5 to 2 in run 1, from 9 to 5 in run 2, and from 5 to 0 in the reference. Tier A has no wrong item, and its doubtful items fell from 53 to 1 in each set.

| Set | Tier A: right, doubtful, wrong (first) | Tier A now | Tier B: right, doubtful, wrong (first) | Tier B now |
| --- | --- | --- | --- | --- |
| Run 1 | 20, 53, 0 | 16, 1, 0 | 48, 13, 5 | 47, 8, 2 |
| Run 2 | 20, 53, 0 | 16, 1, 0 | 48, 14, 9 | 47, 9, 5 |
| Reference | 20, 53, 0 | 16, 1, 0 | 52, 15, 5 | 51, 10, 0 |
| Fresh 1 | none | 16, 1, 0 | none | 50, 4, 0 |
| Fresh 2 | none | 16, 1, 0 | none | 50, 6, 0 |

Source (base `54d74f2`): line `k3.2` of `results/score-<set>.txt`, which counts each tier A or B item of the answer over every page, with the verdicts of `tests/fixtures/gate-a/judgments.json` and `tests/fixtures/gate-a-2/judgments-new.json`. Line `q2` of `results/pairs-five-judged.txt` gives the same counts. The first measurement's counts are line `k3.2` of `tests/fixtures/gate-a/results/score-<set>.txt`.

Over the three old sets, the answers hold 86 distinct pairs of item and skill at tier A or B: 67 right, 13 doubtful and 6 wrong (`results/pairs-distinct.txt`, line `d1`). In the first measurement they held 153: 72 right, 70 doubtful and 11 wrong. The 52 doubtful pairs of the four rulebooks at tier A are gone, because the rulebooks no longer claim `writes_code`. The one doubtful tier A pair left is the digest on `0h0d1109wo-T1`, the item that writes it.

**New verdicts.** Over all five sets, one pair had no verdict in `tests/fixtures/gate-a/judgments.json` (`results/pairs-five.txt`, line `q3`). It is `rex-code-tests-contract-seams` on `0h0f8vnww4-T2`, at tier B in both fresh runs, found by artefact `contract-test`. The judge rules it doubtful. Its rules fit, by intent, the one test that sends the mod's own `$.mcp.call` through the loaded hook chain. But the other tests check the hook alone, and the item keeps its tests in a `.test.ts` beside the hook. No pair changed tier, so every old verdict was kept as it is (line `q2`).

**Wrong (6 distinct pairs).** Each comes from an old form, and none is at tier B in either fresh run.

| Item | Skill | In | Cause |
| --- | --- | --- | --- |
| `0h0962klnd-T1`, `0h0962klnd-T2` | `rex-code-design-sketch` and `rex-code-validation-plan` (4 pairs) | run 2 | A form choice. Run 2 ticked activity `design` for two proof tasks. Both items write code, so the new `writes_code` scope of the two skills is met. Both fresh runs chose `test`. Requests: `tests/fixtures/gate-a/forms/run-2/0h0962klnd-T1.json` and `0h0962klnd-T2.json`. |
| `0h0d1109wo-T1` | `rex-code-folder-management` | runs 1 and 2 | The old forms tick `file-layout` for the new skill folder. Vocabulary 2 narrows that term ("A folder of skill text or documents is not code"), but an old form keeps its tick. The item changes count lines of Rust tests, so the skill's `writes_code` scope is met. Neither fresh run ticked it. Requests: `forms/run-1/0h0d1109wo-T1.json` and `forms/run-2/0h0d1109wo-T1.json`. |
| `0h0f8vnww4-T2` | `rex-agent-prompting` | run 1 | Run 1 ticked `sub-agent` for a hook that starts no agent. Vocabulary 2 narrows that term ("Starts a sub-agent of the job and writes its brief"), but the old form keeps its tick. Request: `forms/run-1/0h0f8vnww4-T2.json`. |

**The 11 wrong and 17 doubtful tier B pairs of the first measurement.** 18 of the 28 are still at tier B in at least one set (`results/pairs-five-judged.txt`, line `q5`): 6 of the 11 wrong and 12 of the 17 doubtful. Line `q4` gives each pair's place in each set:

| Item | Skill | First verdict | At tier B now in (rank) | Elsewhere now |
| --- | --- | --- | --- | --- |
| `0h0962klnd-T1` | `rex-code-design-sketch` | wrong | run 2 (3) | not returned in the other four sets |
| `0h0962klnd-T1` | `rex-code-tdd` | doubtful | none | not returned in any set |
| `0h0962klnd-T1` | `rex-code-validation-plan` | wrong | run 2 (6) | reference tier C rank 10; not returned in the other three |
| `0h0962klnd-T2` | `rex-agent-prompting` | doubtful | runs 1 and 2, reference (5) | not returned in the fresh runs |
| `0h0962klnd-T2` | `rex-code-design-sketch` | wrong | run 2 (3) | not returned in the other four sets |
| `0h0962klnd-T2` | `rex-code-folder-management` | doubtful | runs 1 and 2, reference (6); fresh 2 (5) | not returned in fresh 1 |
| `0h0962klnd-T2` | `rex-code-tdd` | doubtful | none | not returned in any set |
| `0h0962klnd-T2` | `rex-code-validation-plan` | wrong | run 2 (7) | not returned in the other four sets |
| `0h0962klnd-T3` | `rex-code-spike` | wrong | none | not returned in any set |
| `0h096dyeq9-T1` | `rex-code-design-sketch` | wrong | none | tier C rank 1 in runs 1 and 2 and fresh 1, rank 5 in fresh 2; not returned in the reference |
| `0h096dyeq9-T1` | `rex-code-validation-plan` | wrong | none | not returned in any set |
| `0h096dyeq9-T2` | `rex-code-smells` | wrong | none | not returned in any set |
| `0h096dyeq9-T2` | `rex-code-tests-unit-testing` | doubtful | run 1 (3), run 2 (2) | not returned in the reference and the fresh runs |
| `0h0d1109wo-T1` | `rex-code-folder-management` | wrong | runs 1 and 2 (3) | not returned in the reference and the fresh runs |
| `0h0dnqm24i-reviewer` | `rex-code-spike` | doubtful | none | not returned in any set |
| `0h0dnqm24i-reviewer` | `rex-code-validation-plan` | doubtful | none | not returned in any set |
| `0h0dnqm24i-T1` | `rex-code-improve-codebase-architecture` | doubtful | run 1 (3), run 2 (5), reference (8) | not returned in the fresh runs |
| `0h0dnqm24i-T1` | `rex-code-tests-contract-seams` | doubtful | run 2, reference (3); both fresh runs (2) | run 1 tier C rank 7 |
| `0h0dnqm24i-T1` | `rex-code-tests-fitness-functions` | doubtful | run 2, reference (4); both fresh runs (3) | not returned in run 1 |
| `0h0dnqm24i-T1` | `rex-code-tests-integration-testing` | doubtful | reference (5); both fresh runs (4) | not returned in runs 1 and 2 |
| `0h0dnqm24i-T2` | `rex-code-folder-management` | doubtful | run 1 (6) | not returned in the other four sets |
| `0h0dnqm24i-T6` | `rex-code-folder-management` | doubtful | runs 1 and 2, reference (5) | not returned in the fresh runs |
| `0h0dnqm24i-T6` | `rex-code-smells` | wrong | none | not returned in any set |
| `0h0f8vnww4-T2` | `rex-agent-prompting` | wrong | run 1 (5) | not returned in the other four sets |
| `0h0f8vnww4-T2` | `rex-code-tests-unit-testing` | doubtful | runs 1 and 2, reference (3) | not returned in the fresh runs |
| `0h0f8vnww4-T3` | `rex-code-folder-management` | doubtful | runs 1 and 2, reference, fresh 2 (4) | not returned in fresh 1 |
| `0h0f8vnww4-T3` | `rex-code-tdd` | doubtful | none | not returned in any set |
| `0h0fitv57s-T1` | `rex-agent-prompting` | doubtful | reference (2) | not returned in the other four sets |

The 5 wrong pairs that no set returns at tier B are the ones that the repairs aimed at directly. `rex-code-spike`, `rex-code-design-sketch` and `rex-code-validation-plan` now need `writes_code`, and `0h0962klnd-T3` and `0h096dyeq9-T1` write no code. `rex-code-smells` no longer claims `legacy-code`. The 5 doubtful pairs that no set returns are the three `rex-code-tdd` pairs, which `system-boundary` brought (`rex-code-tdd` no longer claims it), and the two pairs of `0h0dnqm24i-reviewer`, which the new `writes_code` scope of `rex-code-spike` and `rex-code-validation-plan` stops, because a reviewer writes no code.

## 3. The fresh form run

**Result.** Two fresh form writers filled the 23 forms from the task texts and vocabulary 2 only. Their forms put the right skill in the top five for 68 of 94 needs (72.3%) and 66 of 91 needs (72.5%). The first measurement's two blind runs were at 60.7% and 57.0%. Lookups A and B assign no wrong skill in either fresh run.

### The brief

The writers were two fresh agents of grid agent `super-rex:model-high-effort-high`, as in the first measurement's runs 1 and 2. Their briefs are in `tests/fixtures/gate-a-2/briefs/fresh-1.txt` (5,608 bytes, sha256 `746ca8209aaa3739e5026abfcf6dcdda2f23a9b215b0dc355d7ce5fea2144fba`) and `fresh-2.txt` (5,610 bytes, sha256 `de2a7bbd40d85683f7095b73c7fbc6e6bc83f114b958d1fd317f2dfb9d371b1c`). `extract-brief.ts` wrote each from the first user message of its transcript (`results/brief-fresh-1.txt` and `-fresh-2.txt`). The authored part of the fresh-1 brief, from its `Task:` line through its fallback line, is:

```text
Task: T2
Outcome: Fill one search request form for each of the 23 task items in a sealed input folder, using only the shared vocabulary and the task texts. These forms are measured: a later party searches a skill library with them and checks whether each task finds the skills it needs, and a second fresh run of the same brief is compared with yours to see how reliably a model fills the form. Your forms are useful only if they come from the task texts and the vocabulary alone.
Scope: Your sealed folder is /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/. Read exactly these three files: /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/input/tasks.json (the 23 items: id, job, task, row, outcome, evidence, owns), /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/input/terms.json (the vocabulary: each group names the request field that takes its terms) and /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/input/aliases.json (synonyms that map other words to terms). Write one file per item into /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/out/, named <id>.json, plus your output file that the Return part of this brief names. You write in no Git repo and need no worktree.
Context: The form is one request of a skill search. Its format:
{ "id": "<the item id from tasks.json>",
  "facts": { "writes_code": true or false, "languages": ["<language term>", ...] },
  "activity": "<one activity term>",
  "touches": ["<touches term>", ...],
  "must_have": ["<quality term>", ...],
  "artefacts": ["<artefact term>", ...],
  "needs": ["<free text>", ...],
  "evidence": [ { "term": "<a term you set>", "quote": "<words copied exactly from the item's outcome, evidence or owns text>" } ] }
Rules of the form: every field except needs and evidence takes only terms of terms.json, from the group whose request field it is; activity is one term and the other term fields are lists, which may be empty. Set a term only when the task text supports it, and give each term of activity, touches, must_have and artefacts one evidence entry whose quote is copied word for word from that item's outcome, evidence or owns text; a fact may have one too. facts.writes_code says whether the task writes or changes source code; facts.languages lists the programming languages of the code it writes or changes, as vocabulary terms. Leave out repo_has and repo_dependencies: code fills them from the repo later. needs holds at most three short free-text needs, each one a thing the task needs help with that the terms do not say, written in your own short words; leave it empty when the terms say it all. Use aliases.json to map a word of the task to its term. An item with row "role" is a role (for example a reviewer) with no task of its own: fill its form for the work that role does. The assembled brief may carry a charter line that names a specification file; it is background only: do not open it, because it holds the answers this test measures.
Acceptance: /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/out/ holds 23 files, one per item of tasks.json, each a JSON object in the format above. Your output file lists the files you wrote and, for each item where you were unsure of a term, the item id, the field and why; it also lists every file you read, which must be the three input files only.
Limits: Read no file other than the three input files. This rules out the specification, every folder of the super-rex repo and its worktrees (skill headers, docs, tests, plans), the other sealed folders, and the output files of other agents, because any of them can hold the skill labels this test must not see. Call no rex_skill and open no skill. This holds also for the later line that asks for a rex_skill call with no name: do not make that call. Run no search command. Write only in your out folder and your output file. If an input file is missing or unreadable, stop and report blocked.
If no <skills> block is at the top of this brief, call rex_skill with no name first.
```

**What changed against the first briefs.** `results/brief-diff.txt` diffs each fresh brief with the first brief of its run (`briefs/first-form-writer-run-1.txt` and `-run-2.txt`). In the authored part, two things changed, and nothing else:

1. The sealed path. Each of its 6 occurrences changed from `/Users/shaun/Code/DEVELOPMENT/gate-a-sealed/run-<n>/` to `/Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-<n>/`: the sealed folder, the three input files and the out folder in Scope, and the out folder in Acceptance. The cause is that the old sealed folder may not be reused.
2. One sentence was added to Limits, after "Call no rex_skill and open no skill.": "This holds also for the later line that asks for a rex_skill call with no name: do not make that call." It has 21 words. The cause is that the mod adds that line to every brief and records the no-name call as opening `rex-agent-prompting`, and two first-measurement writers made the call.

The `Task:` lines are the same as the first briefs': `T2` for fresh-1, as for run 1, and `T3` for fresh-2, as for run 2. So the authored part grew from 626 to 647 words, and each brief grew by 127 bytes: 6 times 4 bytes of path, and 103 bytes of the sentence with its space. The two fresh briefs differ from each other only in the `Task:` ID, the sealed folder and the output file name, as the two first briefs did.

The mod-written lines that differ are these four, in both fresh briefs: `Rex-Job: 0h1scfkovx` (first: `0h0vht64cg`), `Merge answer of job 0h1scfkovx: yes (policy)`, `Consequence of job 0h1scfkovx: low`, and the `Return:` path, now `.rex/plans/0h1scfkovx/form-writer.md` (fresh-2: `form-writer-2.md`). The `Rex-Role`, fallback, no-person, charter and guard lines are the same.

### Blindness

`transcript-check.ts` lists each tool call of each writer's transcript (`tests/fixtures/gate-a-2/transcripts.txt`). The input folder of each was its own sealed `input/` folder. The allowed folders were its `out/` folder, the session scratchpad (where each wrote a script) and this job's plan folder (where each wrote its report).

- fresh-2: 7 distinct calls (3 reads, 2 writes, 2 shell calls), none flagged. Its reads are the three input files of its own folder.
- fresh-1: 6 distinct calls (3 reads, 1 write, 2 shell calls), one flagged for a check by hand. Its reads are the three input files of its own folder.
- Neither called `rex_skill`, so neither made the no-name call that two first-measurement writers made. Neither ran a search.

The judge checked the flagged call by hand, from the transcript as data. It is one shell command of 221 lines. It writes the script `forms.py` into the scratchpad with a heredoc and runs it with `python3 -I`. The script opens only `fresh-1/input/tasks.json` and `fresh-1/input/terms.json`, and it writes only `fresh-1/out/<id>.json`. Its one import is `json, sys`. Each word `rex` or `claude` in it is inside a quote copied from a task text or inside a need text: for example `rex skills serve`, `rex doctor` and `claude -p`. So the check flagged them, but they run nothing. fresh-1's other shell call listed the file names of this job's plan folder once, to check that its report folder exists; it read none of the files.

Both writers wrote their script to the same scratchpad path, `forms.py`. By the transcripts' clock, fresh-1 started the command that writes and runs its copy at 10:57:58, and that command had ended by 10:58:04, when fresh-1 made its next call. fresh-2 overwrote the file at 10:58:10, without reading it. Each run's 23 forms hold only free-text needs that its own script holds: all 51 of fresh-1 and all 46 of fresh-2.

### The fresh need labels

The judge wrote `labels-fresh.json` before any search of the fresh forms, and before reading any result or the runner's report (commit `45b4f37`). The sources were the forms, `tasks.json`, the library headers at `54d74f2` and the first labels. fresh-1 has 51 free-text needs, 26 of them with a right skill. fresh-2 has 46, 23 with a right skill. The first runs had 56 (21 with a right skill) and 50 (25).

Two rules keep the fresh labels to the first labels' standard. A fresh need that asks for the same work as a need of the same item in `labels.json` gets the same skills. 42 needs of fresh-1 and 43 of fresh-2 follow this rule. Where such a need also names TypeScript, `rex-gap-ts` is added; that is 1 need of fresh-1 and 2 of fresh-2. The other 9 needs of fresh-1 and 3 of fresh-2 are labelled from the headers, with a reason each. A pool skill is named only by one of the four folder names that the first labels name (`sqlite`, `claude-code`, `mcp-server-builder` and `tdd`), because the judge may not list or read the pool.

### Scores

| Measure (top five) | First run 1 | First run 2 | Fresh 1 | Fresh 2 |
| --- | --- | --- | --- | --- |
| All needs | 54 of 89 (60.7%) | 53 of 93 (57.0%) | 68 of 94 (72.3%) | 66 of 91 (72.5%) |
| Library skill labels | 43 of 68 (63.2%) | 39 of 68 (57.4%) | 51 of 68 (75.0%) | 51 of 68 (75.0%) |
| Free-text needs | 11 of 21 (52.4%) | 14 of 25 (56.0%) | 17 of 26 (65.4%) | 15 of 23 (65.2%) |
| Expected lookup A | 4 of 20 (20.0%) | 5 of 20 (25.0%) | 16 of 20 (80.0%) | 16 of 20 (80.0%) |
| Expected lookup B | 37 of 41 (90.2%) | 32 of 41 (78.0%) | 33 of 41 (80.5%) | 33 of 41 (80.5%) |
| Expected lookup C | 13 of 28 (46.4%) | 16 of 32 (50.0%) | 19 of 33 (57.6%) | 17 of 30 (56.7%) |
| Hits found by tier A, B, C | 5, 48, 1 | 6, 46, 1 | 17, 48, 3 | 18, 44, 4 |
| Without the 3 items that quote a header | 45 of 71 (63.4%) | 44 of 75 (58.7%) | 57 of 78 (73.1%) | 56 of 74 (75.7%) |
| Needs with no hit | 35 | 40 | 26 | 25 |

Source (base `54d74f2`): lines `k1.2` to `k1.6` and `k2.2` of `results/score-fresh-1.txt` and `-fresh-2.txt`. They are made by `score-hits.ts` with `results/labels/labels-fresh-<n>.json`: the 68 skill labels of `labels.json`, unchanged, and the fresh need labels of that run. The first runs' numbers are those of part 1.

The digest is at rank 1, tier A, on all 13 code items in both fresh runs (line `k1.8`). The misses of fresh-1 are 26: the same 9 reviewer and rulebook needs as in part 1; 8 skills expected B at ranks 6 to 8, on `0h096dyeq9-T2`, `0h0dnqm24i-T1`, `0h0dnqm24i-T2` and `0h0f8vnww4-T1`; and 9 free-text needs. fresh-2 has 25 misses of the same kinds (line `k1.6`). The fresh forms tick three test artefacts on `0h0dnqm24i-T1`, so that item has 7 tier B items after the digest. The three test skills, which the old verdicts call doubtful, take ranks 2 to 4, and the labelled `rex-code-folder-management`, `rex-code-spike` and `rex-code-validation-plan` come at ranks 6 to 8.

**How much the new labels move these rates.** The fresh rates include the judge's new labels. `results/score-fresh-<n>-old-standard.txt` scores each fresh run again with only the needs that copy an old need, without the added `rex-gap-ts`. Then fresh-1 is at 64 of 89 (71.9%) and fresh-2 at 63 of 89 (70.8%) (line `k1.2`). Of the new or extended labels with a right skill, 4 of 6 are hit in fresh-1 and 3 of 4 in fresh-2, each through a library skill that is also a skill label of the item.

**Verdicts.** Both fresh runs have no wrong item at tier A or B (part 2). Over the two fresh runs, the answers hold 73 distinct pairs: 66 right and 7 doubtful (`results/pairs-distinct.txt`, line `d1`).

### The form test: agreement of the two fresh runs

| Field (of 23 items) | First run 1 = run 2 | Fresh 1 = fresh 2 | Fresh 1 = old reference | Fresh 2 = old reference |
| --- | --- | --- | --- | --- |
| `facts.writes_code` | 23 | 23 | 23 | 23 |
| `facts.languages` | 23 | 23 | 23 | 23 |
| `facts.role` | 23 | 17 | 17 | 23 |
| `facts.latency_scale` | 23 | 23 | 23 | 23 |
| `activity` | 21 | 23 | 23 | 23 |
| `touches` | 18 | 19 | 10 | 12 |
| `must_have` | 23 | 22 | 23 | 22 |
| `artefacts` | 20 | 23 | 19 | 19 |
| number of needs | 17 | 18 | 14 | 10 |
| needs text | 0 | 1 | 0 | 0 |
| evidence terms | 14 | 8 | 0 | 3 |
| Forms equal on every field but needs text and evidence | 11 | 10 | 2 | 2 |

Source: lines `m1.1`, `m2.1` and `m2.2` of `results/compare-forms-fresh-1-fresh-2.txt` (`compare-forms.ts` on the two fresh folders, with `tests/fixtures/gate-a/reference` as reference). The first measurement's column is line `m1.1` of `tests/fixtures/gate-a/results/compare-forms.txt`, which `results/compare-forms-run-1-run-2.txt` repeats.

The two fresh runs agree on 10 forms on every field but the free-text needs and the evidence, against 11 for the first runs. 6 of their 16 field differences are `facts.role`: fresh-1 set `role: reviewer` on the 6 reviewer forms, and fresh-2 set no role. No library skill claims that value (only `rex-codex-adversarial-review` claims a role, `plan-reviewer`), so these differences change no answer. Both fresh runs chose the same activity on all 23 forms, and the same artefacts on all 23. The free-text needs still agree on almost nothing: 1 form of 23.

The old reference forms were written under vocabulary 1. The fresh runs agree with them less on `touches` (10 and 12 forms) than the first runs did (15 and 17), and the reference holds 17 and 12 touches values that the fresh forms do not. The six meanings that vocabulary 2 narrowed are touches and artefact terms, such as `system-boundary` and `legacy-code`.

**How often the fresh forms are right: not run.** The spec's form test also asks how often the forms are right. The first measurement ruled each field that differed from its reference. This job has no reference forms under vocabulary 2, and the request asked only for agreement, so no field was ruled. The verdicts of part 2 judge only the form choices that bring a tier A or B item.

## 4. The keyword ratio (Q14)

**Result.** No value of the keyword ratio changes a hit. At all seven values, in all five sets, the hit rate and the hits through tier C items are the same as at the built-in value of 0.5. The ratio changes only how many tier C candidates come back, and how many of them are pool skills. The first measurement could not run this part, because the ratio could not be set from outside the code.

| Ratio | Run 1 (56 keyword needs) | Run 2 (50) | Reference (60) | Fresh 1 (51) | Fresh 2 (46) |
| --- | --- | --- | --- | --- | --- |
| 0.1 | 261 (4.66), 88.5% | 226 (4.52), 90.7% | 268 (4.47), 84.0% | 228 (4.47), 86.0% | 198 (4.30), 84.8% |
| 0.25 | 261 (4.66), 88.5% | 225 (4.50), 90.7% | 268 (4.47), 84.0% | 228 (4.47), 86.0% | 198 (4.30), 84.8% |
| 0.4 | 244 (4.36), 88.5% | 213 (4.26), 91.5% | 260 (4.33), 83.5% | 209 (4.10), 87.6% | 188 (4.09), 85.1% |
| 0.5 (built in) | 231 (4.13), 88.3% | 206 (4.12), 91.3% | 238 (3.97), 82.4% | 192 (3.76), 88.5% | 176 (3.83), 85.2% |
| 0.6 | 218 (3.89), 88.1% | 193 (3.86), 91.2% | 221 (3.68), 81.4% | 185 (3.63), 88.6% | 166 (3.61), 85.5% |
| 0.75 | 162 (2.89), 86.4% | 143 (2.86), 90.2% | 174 (2.90), 79.3% | 155 (3.04), 87.1% | 133 (2.89), 84.2% |
| 1.0 | 54 (0.96), 77.8% | 40 (0.80), 75.0% | 53 (0.88), 66.0% | 45 (0.88), 68.9% | 41 (0.89), 68.3% |
| Hits through tier C, at every value | 3 of 89 | 3 of 93 | 2 of 68 | 3 of 94 | 4 of 91 |

Each cell gives the tier C candidates over all pages, the candidates per keyword need in brackets, and the share of them that are pool skills. Source (base `54d74f2`): line `w1` of `results/ratio-sweep-<set>.txt` (`ratio-sweep.ts`, with `--keyword-scores` and `--keyword-ratio` at each value), and line `k1.4` of each section of `results/score-ratio-<set>.txt` (`score-hits.ts` on the results at each value). Line `k1.2` of those files gives the same hit rate at every value: 74.2%, 69.9%, 76.5%, 72.3% and 72.5%. Line `w3` shows, for 23 of 23 forms of each set, that `--keyword-ratio 0.5` gives the same first page as no option.

The first measurement gave one value, at the built-in 0.5. Run 1 then had 227 tier C candidates for 56 needs (4.05 per need), 204 of them pool skills; 35 needs reached the cap of 5, and 2 had no candidate. Now run 1 at 0.5 has 231 (4.13), 204 of them pool skills (88.3%); 36 needs reach the cap, and 1 has none (line `w1`).

The table shows the trade-off that the ratio sets. At 0.1 and 0.25 the cap of five candidates per need decides the count: 43 of the 56 needs of run 1 reach it. Above 0.5, candidates fall, and more needs get none: at 1.0 a need keeps about one candidate, and 5 needs of run 1 and 11 of run 2 get none. At every value from 0.1 to 0.75, 79% to 92% of the candidates are pool skills. No pool skill that a label names is a hit at any value. So the measured hits give no ground to choose one value over another.

## 5. The size of an answer at the new budget

**Result.** The default budget is now 2,000 tokens for a page of 10 items, and files and open-when items are never left out. On the real answers with 10 items on the full first page, the binary keeps a median of 8 to 9 items on the first page, at 1,893 to 1,960 tokens. With `keep_hashes` it keeps a median of 5 to 6. No real answer holds `over_budget` at the default budget. In the first measurement, the budget of 1,200 tokens kept 7 or 8 items and left out every file and open-when item.

| Answers with 10 items on the full first page | Run 1 (18) | Run 2 (15) | Reference (18) | Fresh 1 (15) | Fresh 2 (15) |
| --- | --- | --- | --- | --- | --- |
| Items on the first page (least / median / most) | 6 / 8.5 / 10 | 6 / 8 / 10 | 7 / 8 / 10 | 7 / 9 / 10 | 7 / 9 / 10 |
| Answers that keep all 10 | 3 | 1 | 5 | 5 | 5 |
| Tokens of the page | 1,646 / 1,893 / 1,994 | 1,760 / 1,923 / 1,996 | 1,683 / 1,893.5 / 1,997 | 1,755 / 1,960 / 1,998 | 1,756 / 1,927 / 2,000 |
| Items with `keep_hashes` | 5 / 6 / 9 | 4 / 5 / 10 | 4 / 5 / 10 | 5 / 6 / 10 | 5 / 6 / 10 |
| Tokens with `keep_hashes` | 1,657 / 1,904.5 / 1,980 | 1,463 / 1,840 / 1,999 | 1,655 / 1,877 / 1,994 | 1,728 / 1,898 / 1,983 | 1,752 / 1,898 / 1,997 |
| Full page, every field | 2,094 / 2,826.5 / 3,432 | 1,972 / 2,918 / 3,729 | 1,920 / 2,936 / 3,946 | 1,960 / 2,880 / 3,400 | 1,927 / 2,859 / 3,557 |
| First measurement, at 1,200 tokens | 7 to 8 items, 1,049 to 1,194 tokens (18 answers) | 7 to 8 items, 1,059 to 1,190 (17) | 7 to 8 items, 1,054 to 1,190 (18) | none | none |

Source (base `54d74f2`): line `z1` of `results/size-ten-item.txt`, made by the command in the README section from lines `h1` of `results/size-proof.txt` (the runner's, for the old sets) and `results/size-proof-fresh.txt` (the fresh sets). The first measurement's row is its part 5b table.

**Every answer with `over_budget`: none.** At the default budget, with and without `keep_hashes`, no real answer of any set holds `over_budget` (line `h3` of both size files: `over_budget 0` for each set).

**How far the token numbers can be trusted.** The binary prints `over_budget` but no token count. So the tokens come from `size-lib.ts`, a copy of the binary's estimate and shortening steps at the base. `size-proof.ts` checks the copy against the binary on every answer: the copy makes the binary's own decisions on 140 cases at 6 settings in the runner's proof and on 117 cases at 6 settings in the fresh one (line `h4`). Every step was reached by some real answer at the default budget except `over_budget`. That step is proven only at smaller budgets: on 3 real answers of the runner's proof at 600 tokens with `keep_hashes`, all of `0h0dnqm24i-reviewer`, and on the probe form `probe-nocode-all` at 1,200 and 600 tokens in both proofs (lines `h2` and `h3`).

## 6. The checks of the first measurement again

**Result.** Each check of the first measurement gives the same result again. Adding the pool now also keeps the rank of each of the first five tier A and B items, which it did not do before.

| Check | First measurement (`75566e3`) | Now (`54d74f2`) |
| --- | --- | --- |
| Intent check with the pool | 78 of 78 intent phrases find their skill in the top five; 4 at rank 2; `rex skills check --pool` prints 25 `ok` lines | The same: 78 of 78, the same 4 phrases at rank 2, 25 `ok` lines and no intent finding (`results/intent-check.txt`, lines `e0`, `e2`, `e3`) |
| Latency example, Rust | `rex-code-latency` at rank 2, tier B, slot `quality:latency` | The same (`results/latency-check.txt`, line `l1`) |
| Latency example, Go | On no page; under `gaps` with its reason and `not_when` | The same, and the `not_when` equals the header (line `l1`) |
| Same output on repeated runs | 23 of 23 forms of each of three sets, and 2 of 2 latency forms with and without the pool | 23 of 23 forms of each of five sets, and 2 of 2 latency forms with and without the pool (`results/repeat-<set>.txt`, `repeat-latency.txt`, `repeat-latency-library-only.txt`, line `r2`) |
| The pool changes no tier A or B item | 23 of 23 per set over all pages; the first page the same for 15, 20 and 22 of 23 | 23 of 23 per set over all pages and on the first page, for all five sets; 2 of 2 latency forms (`results/pool-invariance-<set>.txt` and `-latency.txt`, line `p2`) |
| The pool changes no rank among the first five tier A and B items | Not checked; the pool moved ranks, and run 1 over the library alone scored 55 of 89 against 54 with the pool | 23 of 23 per set over all pages and on the first page, for all five sets; 2 of 2 latency forms (line `p3`) |
| Time of one search, median of 10 runs, debug build | Rust 907 ms, Go 903 ms | Rust 910 ms (906 to 912), Go 901 ms (898 to 918) (`results/latency-time.txt`, line `l3`) |

The rank now holds because each page lists tier A, then tier B, then tier C. A pool item is tier C, so it comes after every tier A and B item of the page.

## The second run, at the repo facts of `54d74f2`

The primary runs use the repo facts of `75566e3`. The second run fills the same forms with the repo facts of the base (`fill-facts.ts --commit 54d74f2`). In each of the five sets, all 23 forms change their facts: `repo_has` gains 256 paths and loses 1, `src/commands/skills/search/page.rs` (line `c3` of `results/facts-change-<set>.txt`). The tier A and B items change in 0 forms, with 0 added, 0 removed and 0 at a new rank. The hits change in 0 sets: each `results/score-<set>-54d74f2.txt` differs from `results/score-<set>.txt` only in its first line, which names the folder. The verdict counts are the same, pair for pair (`results/pairs-five-54d74f2-judged.txt`).

## 7. The two bars and the weaknesses of this evidence

### The two bars

| Bar (spec 12) | First measurement (`75566e3`) | Second measurement (`54d74f2`) |
| --- | --- | --- |
| The right skill is in the top five for at least 70% of needs | Run 1, the primary blind run: 60.7% (54 of 89). Run 2: 57.0% (53 of 93). Reference: 60.3% (41 of 68), on skill labels only. Without the 3 header-quote items: 63.4%, 58.7% and 58.9%. | Old forms: run 1 74.2% (66 of 89), run 2 69.9% (65 of 93), reference 76.5% (52 of 68). Fresh blind runs: 72.3% (68 of 94) and 72.5% (66 of 91), or 71.9% (64 of 89) and 70.8% (63 of 89) with only the need labels that copy an old need. Without the 3 header-quote items: 78.9%, 74.7%, 78.6%, 73.1% and 75.7%. |
| No lookup A or B assignment is judged wrong | 5 tier B items judged wrong in run 1, 9 in run 2 and 5 in the reference; 11 distinct pairs. No tier A item wrong; 53 doubtful per set. | 2 tier B items judged wrong in run 1, 5 in run 2, 0 in the reference, and 0 in each fresh run; 6 distinct pairs, all from ticks in the old forms of runs 1 and 2. No tier A item wrong; 1 doubtful per set. |

### Weaknesses

| Weakness | What it means for the numbers |
| --- | --- |
| The repairs were made after the first results were seen, by parties that read its items. | The three repair jobs (headers `806a813`, search `b82f50e`, vocabulary `54d74f2`) repaired the defects that the first measurement found on these 23 items, after its results were seen. So the old forms scored again are not a blind test of the repairs. Their rise, for example from 60.7% to 74.2% in run 1, is the effect of the repairs on the forms whose results the repairs were made from. |
| The headers and the vocabulary were changed for these 23 items, and all 23 come from the jobs that built this feature. | The fresh forms test the repairs on the same items that the repairs were made for. Every item is SuperRex's own work: a Rust CLI and a TypeScript mod, in words close to the spec's. Work of another kind, or another repo, may score differently. There is still no real Go task. |
| The fresh forms are blind to the headers, but they are scored with labels and a judge that are not new. | The 68 skill labels are the first measurement's, written by its judge. Of the 87 distinct tier A and B pairs, 86 keep the first judge's verdicts, made after that judge saw the first answers; this judge ruled 1. This judge is the same grid agent as the first, `super-rex:model-high-effort-max` (Claude Opus 5.5). It wrote the fresh need labels after reading the first report and its results. No second judge checked any label or verdict. One changed verdict on a wrong item moves bar 2. |
| The judge's own need labels move the fresh rates. | 12 fresh needs are labelled new from the headers, and 3 got `rex-gap-ts` added. With only the labels that copy an old need, the fresh rates fall from 72.3% to 71.9% and from 72.5% to 70.8%. |
| One model at one effort per role. | Both fresh writers are `super-rex:model-high-effort-high` (Opus at effort high) with one brief, as runs 1 and 2 of the first measurement were. Their agreement says nothing about another model, effort or brief. |
| Blindness rests on the brief, the sealed folders and the transcript check. | Each writer had `Read` and `Bash` on the whole disk. The transcripts show reads of its three input files only, no `rex_skill` call and no search. fresh-1 listed the file names of this job's plan folder once. Both writers wrote their script to the same scratchpad path, 12 seconds apart; nothing shows that either read the other's, and each run's forms match its own script. Nothing but the transcripts shows that no header was seen. |
| The pool is unreviewed and has no intents. | Pool skills compete only in lookup C, by name and card. The pool labels rest on four folder names from the first labels, because this judge did not list or read the pool. So a need whose only right skill would be a pool skill of another technology has no right skill in the labels, and it is counted apart instead of as a miss. No pool skill that a label names is a hit in any set. |
| The counts are small. | 23 items, and 89 needs in run 1, 94 in fresh 1 and 91 in fresh 2. One need is 1.1 points of bar 1. Run 2 is 1 hit short of 70% (65 of 93; 66 would be 71.0%). fresh-1 and fresh-2 would fall below 70% with 3 fewer hits each, and run 1 with 4 fewer. Five items have no library skill at all. |
| The labels expect the four rulebooks at lookup A on one item. | The 4 rulebook labels of `0h0d1109wo-T1` miss in every set, because the header repair took `writes_code` from the rulebooks by design. They cost 4.5 points of run 1. With the four rulebooks counted as labels on every code item, run 1 is at 46.8% (first: 47.5%). |
| The labels rest on the headers only, and the top five holds only five skills. | The answers hold 14 to 22 tier A or B items per set that no label names (line `k1.7`; first: 75 to 81). Some are right, and each takes a top-five place. Some items have more right skills than five places. `0h0f8vnww4-T1` has 6 skill labels, and its answers hold 7 or 8 tier A and B items, each judged right. The fresh forms give `0h0dnqm24i-T1` 8 tier A and B items. |
| The old forms keep the choices made under vocabulary 1. | All 6 remaining wrong pairs come from ticks in the old forms. Narrower terms cannot change a form that was already written. |
| The form test gives agreement only. | Whether the fresh forms are right was not ruled field by field (part 3). |
| The sizes rest on a copied estimator. | The copy makes the binary's decisions on every real answer, but no real answer reaches `over_budget` at the default budget. That step is proven only at smaller budgets, on 3 real answers and on one probe form. |
| The ratio sweep counts each candidate under one need. | A skill that two needs find appears once in an answer, under the need that its `why` names. So a need can gain a candidate when the ratio rises: fresh-2 has 3 needs with no candidate at 0.6 and 2 at 0.75. |
| The times are of a debug build on one machine. | Most of each call is the indexing of the 1,146 pool skills, which every process does again. |

### Checks by hand

One item of each part was counted by hand, from the raw answer, the forms or the transcript, and each matches its script.

| Part | Item | Counted by hand | Script |
| --- | --- | --- | --- |
| 1 | `0h0dnqm24i-T2`, run 1 | In the raw answer, ranks 1 to 5 are `rex-code-essentials` (tier A), `rex-code-tests-fitness-functions`, `rex-code-tests-contract-seams`, `rex-code-tdd` and `rex-code-failure-policy` (tier B). So its 5 skill labels and its 2 need labels with a right skill are all hit, and the digest is at rank 1 (first: rank 16). | `score-hits.ts` lists no miss of this item |
| 1 and 3 | Bar 1 in all five sets | Recounted with a short Python script from the result files and the label files, apart from `score-hits.ts`: 66 of 89, 65 of 93, 52 of 68, 68 of 94 and 66 of 91 | `score-hits.ts` line `k1.2`: the same five counts |
| 2 | `0h0d1109wo-T1`, run 1, `rex-code-folder-management` | Tier B, rank 3, `why` "declared: touches file-layout"; the form ticks `file-layout` and `writes_code: true` | `pairs.ts` line `q4`: run 1 tier B rank 3 |
| 3 | `0h0962klnd-T1`, fresh 1 | Ranks 1 to 4 are `rex-code-essentials` (A), `rex-code-tests-integration-testing`, `rex-code-spike` and `rex-code-folder-management` (B). So its 4 skill labels and its 3 need labels are all hit. | `score-hits.ts` lists no miss of this item |
| 3 | The brief | The authored parts differ in 6 path strings and one added sentence of 21 words; the `Task:` lines are equal | `results/brief-diff.txt` |
| 3 | The flagged call of fresh-1 | It opens only `fresh-1/input/tasks.json` and `terms.json`, and writes only `fresh-1/out/<id>.json` and `forms.py` in the scratchpad | `transcript-check.ts`: 1 flagged call |
| 4 | fresh 1 at ratio 1.0 | 45 tier C items over every page of the 23 raw answers, 31 of them pool skills | `ratio-sweep.ts` line `w1`: 45 candidates, 31 pool skills (68.9%) |
| 4 | Hits through tier C | Listed from the result files: 3, 3, 2, 3 and 4 in run 1, run 2, the reference, fresh 1 and fresh 2, all library skills on reviewer items | `score-hits.ts` line `k1.4`: 3, 3, 2, 3 and 4 |
| 5 | `0h0fitv57s-reviewer`, fresh 1 | The raw first page is 2,417 bytes, with 5 hashes of 64 hex digits (320 bytes). The other 2,097 bytes at 2 tokens per 5 bytes give 839 tokens, and the hashes at 5 tokens per 8 bytes give 200: 1,039 tokens, 5 items. | `size-proof.ts` line `h1`: 5 items, 1,039 tokens |
| 6 | `0h0dnqm24i-T2`, fresh 1 | Searched by hand over the library alone and with the pool: the same six tier A and B items at ranks 1 to 6, and the one pool item at rank 7 | `pool-invariance.ts` line `p1`: same, and the first five ranks the same |

### Repeat of the command list

After commit `78ab849`, the nine command blocks of the README section "Scores and fresh sets" were run a second time, as written and in order, from the copy of the forms to the count of distinct pairs (13:12 to 13:40). They wrote no error line. Then `git status --porcelain tests/fixtures/gate-a-2` listed no output file: every committed output of the fresh sets and every score was made again byte for byte. The only changed files were two edits of this text and of the README, made while the run went on and committed after it.

No defect of search, a header or the vocabulary was found, so nothing was repaired. `KEYWORD_SCORE_RATIO` is unchanged.
