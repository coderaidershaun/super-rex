# Stage 1 — Skills

Settle which skills this job uses. Search finds them: you fill one request form for each task, call `rex_skill_search`, choose, and call `rex_assign`. Ask for new skill only IF test of step 3 passes. Default result: no new skill.

```
1. Run `rex skills list`. Find needs of job.
2. After work breakdown of stage 2: fill one request form for each task. Call `rex_skill_search`.
3. Test each `gaps` entry + each need that no skill covers. IF test fails, THEN write no skill.
4. IF test passes, THEN put need under NEW SKILLS. Builder has grid agent of role `skill-writer` write it.
5. Builder does skill check on each new skill.
6. Choose. Call `rex_assign` with `roles` = `[]`. Finish SKILL LIST from its result.
7. Give SKILL LIST + NEW SKILLS + OVERRIDES to builder.
```

| File | Read when |
| --- | --- |
| `orchestration-builder/stages/1-skills/assign.md` | Steps 2 + 6. Request form, `rex_skill_search`, choices, cap, `rex_assign`. Also stages 2 + 3 and challenger. |
| `orchestration-builder/stages/1-skills/write-skill.md` | Builder: decision block lists NEW SKILLS. Steps 4 + 5. |

## Words

- Skill: Folder with one `SKILL.md`. Its header gives `name`, `description`, and `when_to_use`.
- Builder: Agent that obeys `orchestration-builder`.
- Decision agent: Sub-agent of builder that does stages 1 to 3. Its brief gives input of each stage.
- Classification: Four fields of job: work type, size, consequence, languages.
- Skill list: Skills this job uses. Output of stage 1.
- Gap skill: Skill for one language. It covers what Rust gives by default and that language does not. Name: `rex-gap-<language>` (`## Output`).
- Skill assignment: `orchestration-builder/stages/1-skills/assign.md`. How each task gets its skills. Its words: request form, candidate, tier, choice, add, cap, placement, source.
- Override: change of a placement that `rex_assign` recorded, OR skill given after it, with reason. Row of `OVERRIDES`.
- Skill library: 25 skills of plugin `super-rex`. Claude Code does not list them. `rex_skill_search` finds them + `rex-pr-review`, listed skill with `metadata`: 26 skills. Agents read them with `rex_skill`.
- Repo skill: skill in `.rex/skills/<name>/` of `HOME_DIR`: job-written, gap skill, or fork that feedback made. `rex_skill` finds it before a skill of same name in plugin.
- Skill file: file of a skill. Text names it `<skill>/<file>.md`, or `<skill>` for its `SKILL.md`. Read it with `rex_skill`: `name` = `<skill>`, `file` = `<file>.md`.
- `HOME_DIR`: Absolute path of main checkout root of home repo: repo that holds store (`.rex/`) and repo skills of job. IF your shell is in Git worktree of home repo, THEN `HOME_DIR` = parent folder of `git rev-parse --path-format=absolute --git-common-dir`.
- Paths: each path that is not a skill file starts at `HOME_DIR`.

## Input

From builder: request, classification, recall output, job ID. Output of `rex skills list`: step 1.

## Step 1 — List skills

Run `rex skills list` in `HOME_DIR`. Git worktree can lack `.rex/skills/`: Git ignores it in some repos.
It prints one block of six lines for each skill, in three folders: `.claude/skills/` of repo, repo skills (`.rex/skills/`, `source=library`), and user skill folder of Claude Code (`~/.claude/skills/`). It does not list skill library of plugin: `rex_skill_search` finds each skill of it. Search finds them too. Skill with no `metadata`: only by keyword match of a need. Not returned: `add` it.

```
name=<name>
description=<what skill is for>
when_to_use=<when to load skill>
source=<repo, library, or user>
shadowed=<yes or no>
path=<absolute path of SKILL.md>
```

- [ ] Decide from these lines. Open skill file only IF its lines are not sufficient.
- [ ] Never list skills with `ls`: it gives no `when_to_use` line and no skill of user skill folder.
- [ ] Skill of skill library: read its header with `rex_skill` (`name` only) only IF its card in search result is not sufficient.

## Step 2 — Find needs + search

From request, classification, lessons of recall output, and look at repo: find what this job needs that changes what agents do. Keep each need for the forms.

- [ ] Read `orchestration-builder/stages/1-skills/assign.md` IN FULL. Never place a skill by hand.
- [ ] After work breakdown of stage 2: fill one request form for each task (`## Request form` of `orchestration-builder/stages/1-skills/assign.md`). Put each need in a tick, OR in `needs`.
- [ ] Call `rex_skill_search` with all forms (`## Call rex_skill_search` of `orchestration-builder/stages/1-skills/assign.md`).
- [ ] For each `gaps` entry, and each need that no candidate covers: find skill in list of step 1 that covers it.
- [ ] IF skill in list covers need, THEN give it under `add` to each task that needs it. Write nothing new.
- [ ] IF no skill covers need, THEN do step 3 for it.
- [ ] For each language in classification that is not `rust`: do `## Gap skill`.

Example of need: repo is very large, and architecture must get attention after work. Tick `touches: architecture` covers it. Then add nothing new.

Work can be code, research, or other work. Pre-installed rulebooks are for code. For other work, user supplies skills of that field.

## Step 3 — Test

Test starts from each `gaps` entry of search result, and each need that no candidate covers. New skill only IF all three are true:

- [ ] It changes what agents do.
- [ ] No skill in search result or in list covers it.
- [ ] It is important after this job also.

IF one is false, THEN write no skill. Content that only this job needs goes in brief.
IF in doubt, THEN write no skill. Add skill only IF it is necessary.
Never add rule to skill that exists. Only `rex-feedback` does that.

IF all three are true, THEN put need under NEW SKILLS (`## Output`). Do not write skill yourself. Builder does steps 4 + 5 (`orchestration-builder/stages/1-skills/write-skill.md`), and gives you path + check result of each new skill.

## Step 6 — Choose + assign

Obey `## Choose` and `## Call rex_assign` of `orchestration-builder/stages/1-skills/assign.md`. First call: `roles` = `[]`. Last call, in stage 3: same tasks + choices, with every role.

- [ ] Apply cap when you choose: skills in full for each task = max the cap (word `Cap` of skill assignment says where to read it). More: `Open when`, OR passes (stage 2).
- [ ] Skill list = each skill of `task.<id>.skills` + each skill of `task.<id>.open_when.` lines, once, + each skill of `OVERRIDES`.
- [ ] Skill of skill list: `Why` = its source + reason of its placement.
- [ ] Tier A skill + rule skill: you do not leave one out. IF task must not get skill, THEN reason under `REPORT`.

## Gap skill

IF job writes code in language that is not `rust`, THEN find skill `rex-gap-<language>` of that language in search result or in list. Rule row of mod gives it in full to each task that writes that language. A `gaps` entry for a language = no skill claims it.

- [ ] IF search result or list has it, THEN add it to skill list.
- [ ] ELSE gap skill = need. It must pass test of step 3 also.
- [ ] Content: each protection that Rust gives by default and that language does not give, as rule that gives same protection.
- [ ] Code examples: Rust (reference) beside that language.
- [ ] Go: error handling. C++: `const` correctness and memory safety, no chance of segmentation fault.

## Output

SKILL LIST: one table. Columns, in this sequence: `Skill / Path / Why this job needs it`.

- [ ] Mark each new skill in `Skill` column: `<name>` (`new`).
- [ ] `Path` column: `path=` line of that skill in output of `rex skills list`. Skill of skill library: `plugin`. New skill: path of its `SKILL.md`, OR `pending` until builder gives it.
- [ ] Default: no row is `new`.
- [ ] Builder records skill list with plan.

OVERRIDES: one table, OR `none`. Columns, in this sequence: `Subject / Item / Value / Reason`. Form: `## Overrides` of `orchestration-builder/stages/1-skills/assign.md`.

- [ ] Default: `none`. Each skill that search gives goes through `rex_assign`, not through `OVERRIDES`.

NEW SKILLS: one table, OR `none`. One row for each need that passes test of step 3. Columns, in this sequence: `Name / Need / Reason / Gap language`.

- [ ] Name: short lower-case words with hyphens. Name = folder name. No skill in list of step 1 has that name.
- [ ] Need: what skill must make agents do. Reason: why this job needs it, and why later jobs need it also.
- [ ] Gap language: language of gap skill, OR `—`.
- [ ] Gap skill name: `rex-gap-<language>`. `<language>` = `--only` name of that language in `rex codebase` (`rex codebase --help` lists them: `ts`, not `typescript`). Examples: `rex-gap-go`, `rex-gap-cpp`. IF it has no `--only` name, THEN `<language>` = its classification value.
- [ ] Default: `none`.
