# Stage 4 — Cause

Words + rules: `rex-feedback/SKILL.md`. Evidence comes from Stage 3 there.

1. Find earliest point where work went wrong: request, brief, plan, role, run, or commit.
2. Find cause at that point. Use table. More than one cause can apply.
3. For each cause, write its evidence: run, field, or line from Stage 3.

| Cause | When |
| --- | --- |
| `human-error` | Request asked for wrong thing. Agents did what it said. |
| `missing-context` | Request did not give a fact. No agent can find that fact in repo. No agent asked for it. |
| `agent-skill` | Wrong skill, no skill, skill not opened at right time, brief did not name sibling file that holds rule, or a skill rule gave wrong action. |
| `agent-model-effort` | Model or effort too weak for role. Do sub-section below. |
| `agent-orchestration` | Shape of orchestrator wrong: roles, order, parallel split, checks, brief contents. |

Causes of mod. Record of job can prove or rule out each one. Each is a finer form of one cause above: give that value to `rex feedback --cause`, and its name first in `--evidence`.

| Cause of mod | `--cause` | When | Evidence |
| --- | --- | --- | --- |
| `assignment-rule-miss` | `agent-skill` | A rule gave wrong skill: tier A skill of search, or rule row of mod (gap skill). | `decisions` with source `rule` + its reason. |
| `assignment-claim-miss` | `agent-skill` | Header of a skill claimed wrong terms, or no skill claimed what task needed, so search gave wrong skill or none. | `decisions` with source `declared` + its reason, and `metadata` of that skill. |
| `assignment-judgement-miss` | `agent-skill` | Decision agent filled request form wrong, or chose wrong: left out a skill, wrong place, wrong yes or no. | `decisions` with source `keyword`, `declared`, or `override` + its reason. |
| `rating-miss` | `agent-model-effort` | Rating of role was wrong. Check 3 of `## Model or effort`. | `roles[].inputs`. |
| `brief-assembly` | `agent-orchestration` | Mod built brief wrong: part missing, or wrong tier text. | `brief` of run. |
| `skill-not-attached` | `agent-skill` | Plan gave skill to task, and brief of run had no `<skills>` block with it. | `skills` of role, `brief` + `skills_opened` of run. |
| `skill-version-drift` | `agent-skill` | Skill changed between plan and run, and run got other text. | Hash of skill in `brief` of run against skill file now. |
| `hook-degraded` | `agent-orchestration` | A part of mod failed, so record, gate, or brief missed something. | `job.degraded`. |
| `agent-master` | `agent-orchestration` | Master split, ordered, or decided wrong. | `job.tree` + report of master `.rex/plans/<tree ID>/final-report.md`. |

- IF an agent can find that fact in repo, THEN cause = agent cause, not `missing-context`.
- Sibling file not named: evidence = `brief` of run. `skills_opened` shows that a skill was opened, not which of its files.

## Model or effort

Do checks in this order. Stop at first check that is true. Only check 4 points at mapping.

1. Chosen agent = `agent` of role. Grid agent `super-rex:<agent>` has `model` (for example `sonnet`) and `effort`: tier + level of its name, by `## Tiers` of `rex-agent-prompting/SKILL.md`. IF `agent_type` of a run ≠ `agent`, OR `model_ran` does not contain `model`, OR `effort_ran` ≠ `effort`, THEN environment overrode choice. Mapping not at fault.
   - IF `model_ran` or `effort_ran` is `null`, THEN write it under EMPTY FIELDS. Go to check 2.
2. IF `rules` has `C1`, `C2` or `C3`, THEN user's budget or duration capped choice. Lesson is about that preference.
3. IF `inputs` were wrong (for example, hard role rated low intelligence), THEN lesson belongs to builder rating. Home = `orchestration-builder/stages/3-orchestration/stage.md`.
4. ELSE mapping is suspect. List missed jobs (below). DO read `roles[].rules` of next one, newest first, UNTIL all read OR 20 read. One job is not enough. IF same `rules` set fails on several jobs, THEN propose a mapping change in report. Only a `rex` release makes one.

```sh
rex jobs --json | jq -r '.jobs[] | select(.stored_status == "rejected" or .stored_status == "analyzed" or .stored_status == "failed") | .id'
rex job show "$ID" --json | jq -c '.roles[] | {role, rules}'
```
