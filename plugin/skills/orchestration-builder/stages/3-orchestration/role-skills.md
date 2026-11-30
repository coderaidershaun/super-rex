# Skills of each role

Step 3 of `orchestration-builder/stages/3-orchestration/stage.md`. Uses its words.

Each skill that agent reads enters its context. Cache gives it again on each later call of that agent. So agent reads few skills first, and opens each other skill only when its work reaches that case.

- Read first: `Skills` column. Skill or sibling file that agent uses in each step of its task.
- Open when: `Open when` column. Skill or sibling file, with case that sends agent there. Form: `<skill or skill/file.md> (<case>)`. Comma between items. OR `—`.
- Cap: most skills in full for one task row. Mod gives it in `cap=` line of `rex_assign` and `rex_job_plan`. Language files + `Open when` items do not count.

## Rules

- [ ] Skills of role that does tasks: union of `Skills` of its tasks.
- [ ] Open when of role that does tasks: union of `Open when` of its tasks. Leave out each skill that its `Skills` give.
- [ ] Lead, and role with `—`: it gets a request form + a search too. `id` = role name. Fill form for its own job (`## Request form` of `orchestration-builder/stages/1-skills/assign.md`), call `rex_skill_search`, and choose. Gap skill of each language that role writes comes by rule.
- [ ] Role that reviews work that it did not write: its request form has `activity` `review`. Search returns `rex-pr-review` for it. Do not `add` it.
- [ ] Skills that orchestrator skill gives a role: choose them for each task of that role, OR give them under `add` IF no search returned them. Add them to skill list with their `Path` (`path=` line of `rex skills list`, OR `plugin` for a skill of skill library).
- [ ] Reuse: roles come from reused file. Give tasks + skills same way.
- [ ] Each task row, lead row, and role row with `—`: max the cap of skills in full in `Skills`. Cap counts for each row, not for union of a role.
- [ ] Last `rex_assign` call: same tasks + choices, + one row for each lead and each role with `—`, + all roles. Copy `Skills` + `Open when` of each row from its result.
- [ ] Plan records `Skills` + `Open when` of each task. Builder adds one task row for each lead and each role with `—`. `rex_job_close` names each skill in full that no run of a role had in its brief (`missed.`), each `Open when` item with its origin and whether a run opened it (`open_when.`), and each skill that a run opened beyond them (`extra.`).

## How agent reads

Skills are files. Mod puts full text of each item in `Skills` of agent's task in `<skills>` block of its brief, at spawn (lead, or role with `—`: `Skills` of its role). Same block lists `Open when` items with their cases. Agent opens an `Open when` item with `rex_skill` only IF its work reaches that case. It also reads a sibling file when a `SKILL.md` sends it there.

- [ ] Skill name in a `SKILL.md` (example: list of sister skills) = map, not read order. Agent opens that skill only IF its brief lists it.
- [ ] Grid agent has no Skill tool: only skills of its `<skills>` block, and skill files that it opens with `rex_skill`, reach it. `Task:` line of brief selects its task, so it selects its skills.
- [ ] Worker does not search: mod refuses `rex_skill_search` to it. Worker that lacks a skill names it in its output, with the case.
