# Upgrade from 0.14 to 0.15

In 0.15, a job finds its skills by search. In 0.14, a fixed table gave every code task four rulebooks in full, and the decision agent answered the table's questions. Now the decision agent fills one request form for each task, the mod searches the skill libraries with it, the agent chooses from what comes back, and a task gets at most 3 skills in full. Any other skill of a task is an open-when item: its brief names the skill with a case, and the agent opens it only when its work reaches that case. This note says what changes for a repo that uses SuperRex 0.14, and what you do.

Do the steps in this order. The order matters for step 1.

## Before you start

- **Close or finish the jobs that a 0.14 session still runs, if you can.** Such a job was planned with the old table. A test shows that the briefs of such a plan are still built after the upgrade (test `a brief of a plan recorded before record 2 is built from the library and cached`, in `plugin/hooks/pipeline/cache.test.ts`), but no live run has carried a job across the upgrade.
- **If storage is on, copy the store.** Storage is on when `.rex/config.json` holds `"storage": "on"`, and the store is `.rex/rex.db`. The new mod moves the store to its new form by itself, at its first batch (step 2), and no step makes a copy, so copy it before step 1:

  ```sh
  cp .rex/rex.db .rex/rex.db.before-0.15
  ```

## 1. Install the new `rex` first, then the new plugin

The 0.15 plugin starts its skill library server with the command `rex skills serve`. The `rex` of 0.14.0 has no such command: its `rex skills` has only `list` and `check`. If the new plugin starts before the new `rex` is on your `PATH`, the server does not start, Claude Code shows only `status: failed` for it with no message, and a job's search has no plugin library.

The new `rex` can show this fault. `rex doctor --plugin <plugin folder>` starts the server as that plugin's manifest declares it, with the first `rex` on `PATH`, as Claude Code does. The plugin folder is the one Claude Code installed, such as `~/.claude/plugins/cache/super-rex/super-rex/0.15.0/`. When the first `rex` on `PATH` is 0.14.0, it prints:

```console
library=unreachable
problem=library server: it ended with no answer to head: error: unrecognized subcommand 'serve'
```

So, on your machine:

1. Install the new binary:

   ```sh
   cargo install super-rex
   ```

2. Check that the `rex` first on your `PATH` is the new one:

   ```console
   $ rex --version
   rex 0.15.0
   ```

Then, in each repo, update the plugin and start a new session. `rex init` installed it at project scope, so update it there:

```sh
claude plugin marketplace update super-rex
claude plugin update super-rex@super-rex --scope project
```

Claude Code applies a plugin update when a session starts (`claude plugin update --help`: "restart required to apply").

Between the two installs, the new `rex` works with the 0.14 mod. `rex doctor` reports the two versions as `problem=version skew: plugin 0.14.0, binary 0.15.0; install the same version of both`, and the store takes the events of the older mod, with nothing in the new columns (test `a_batch_of_the_older_form_is_stored_with_null_in_the_new_columns`, in `tests/integration/library_record/record_two_ingest.rs`).

## 2. Move the store with `rex migrate`

Skip this step if storage is off.

The store keeps more about each job: the library versions, each request form with its quotes, each search candidate, each choice and the files each task got. The record version names the form of those tables: a 0.14 store has none, and 0.15 needs version 2, inside store version 2. Run, in the main checkout:

```sh
rex migrate
```

It prints `store=v2 migrated=yes jobs=<n>`, and a second run prints `store=v2 migrated=no` and changes nothing (test `a_store_with_no_record_and_a_store_at_record_one_reach_record_two_in_one_run`, in `tests/integration/library_record/record_two_migrate.rs`). A store of 0.14 has no record version yet, and it reaches version 2 in one run. Every row of every table is kept (test `record_two_keeps_every_row_of_every_table`).

If you do not run it, the first batch that the new mod sends to `rex ingest` moves the store by itself (test `ingest_moves_a_record_one_store_and_stores_the_new_keys`), and so does `rex init` (test `making_the_store_again_moves_a_record_one_store_to_record_two`). Run it yourself to see the result, and to see a problem before a job meets it.

If a row of the store names a row that is not there, `rex migrate` changes nothing and exits 2 with one line (test `a_failed_record_step_leaves_record_one_byte_equal_and_prints_one_line`):

```console
migrate refused: 1 rows of /path/to/repo/.rex/rex.db name a row that is not there, so nothing was changed; restore the store from a backup or remove those rows
```

## 3. Code tasks get the digest, not the four rulebooks

In 0.14, every task that wrote code got `rex-code-philosophy`, `rex-code-commenting`, `rex-code-ergonomics` and `rex-code-error-writing` in full. In 0.15 it gets `rex-code-essentials` in full: one page of the rules of those four that every code task obeys. The four rulebooks are its open-when items, so an agent opens one only when the page does not settle its case.

- Search gives each skill a tier: A for a rule, which gives a skill to every task with one fact, such as every task that writes code; B for a skill whose header declares what the request form asks for; and C for a keyword match. It gives the digest to every task that writes code as a rule, in tier A. The eval case `plugin/evals/skill-search-plugin-library` shows it with the real library server. For its code request `C1`, it answers `C1 rex-code-essentials super-rex A` (request, skill, library, tier).
- The assignment table, `plugin/assign/table.json`, now holds one row, `gap-skill`: a task that writes a language other than Rust gets that language's gap skill, such as `rex-gap-ts`. Every other skill reaches a task through search.
- `rex-pr-review` is now found by search for a task or role that reviews: `R1 rex-pr-review super-rex B` for the review request `R1` of the same eval case. A decision agent no longer has to add it by hand.

To keep the four rulebooks in full for every code task of a repo, give the repo an overlay, `.rex/assign.json`, which adds and removes skills for every job of the repo, and a cap large enough to hold them. Write `.rex/assign.json`:

```json
{
  "format": 2,
  "add": [
    { "skill": "rex-code-philosophy", "placement": "full", "for": "writes-code", "reason": "this repo keeps the four rulebooks in full" },
    { "skill": "rex-code-commenting", "placement": "full", "for": "writes-code", "reason": "this repo keeps the four rulebooks in full" },
    { "skill": "rex-code-ergonomics", "placement": "full", "for": "writes-code", "reason": "this repo keeps the four rulebooks in full" },
    { "skill": "rex-code-error-writing", "placement": "full", "for": "writes-code", "reason": "this repo keeps the four rulebooks in full" }
  ],
  "remove": [
    { "skill": "rex-code-essentials", "reason": "the four rulebooks in full replace the digest" }
  ]
}
```

and add `"skill_cap": 6` to `.rex/config.json` (step 4). The four rulebooks then fill four of the six places. At the default cap of 3, every code task is refused, because the overlay alone puts four skills in full. With a task that also gets `rex-code-tdd`, the refusal is:

```console
rex_assign: task T2 has 5 skills in full, got rex-code-tdd, rex-code-philosophy, rex-code-commenting, rex-code-ergonomics, rex-code-error-writing; the cap is 3 (the default): move 2 of them to open-when with its case, or split the task into passes that run in sequence
```

The eval file `plugin/evals/upgrade-0.15/overlay.test.ts` proves both: this overlay is refused at the default cap with that text, and with `skill_cap` 6 the task gets the four rulebooks in full, each with source `override`, and leaves the digest out.

Gate B, the test run before this release, compared the two setups, the four rulebooks in full with a cap of 6 and the digest with a cap of 3, on ten real jobs. On the small request, the digest and a cap of 3 cost 7 to 10 percent more (3.03 and 3.04 USD, against 2.76 and 2.82) and scored 4 against 5 in a blind review, because their code added a `thiserror` dependency that the request did not ask for. On the larger request, spend, time, tests and blind scores differed by no more than from run to run. Two runs for each setup is little evidence. Read [docs/skill-library-gate-b.md](skill-library-gate-b.md) before you decide.

## 4. The cap is 3; set 6 if you need it

A task gets at most 3 skills in full. Open-when items do not count, and neither does a language file of a chosen skill, such as `rex-code-tdd/rust.md` beside `rex-code-tdd`. In 0.14 the limit was 6. `rex_assign` refuses a task over the cap, and `rex_job_plan` checks it again.

| To set the cap | Do this |
| --- | --- |
| For one session | Start Claude Code with `REX_SKILL_CAP`, such as `REX_SKILL_CAP=6 claude`. |
| For every job of a repo | Add `"skill_cap": 6` to `.rex/config.json`, and commit it. |

When both are set, the session's value wins. A value must be a whole number from 1 to 99. `rex_assign` says which cap holds in its first two lines, such as `cap=6` and `cap_from=repo` (`session`, `repo` or `default`).

Proof: `DEFAULT_SKILL_CAP = 3` in `plugin/hooks/assign/cap.ts`; the tests `the cap comes from REX_SKILL_CAP, which wins over skill_cap of the repo, else skill_cap, else 3, and a bad value of either is refused` (`plugin/hooks/assign/assign.test.ts`) and `rex_job_plan takes four skills in full for one task with skill_cap 6 in the repo config, and REX_SKILL_CAP=3 of the session wins over it` (`plugin/hooks/tools/plan.test.ts`); and the eval case `plugin/evals/builder-search-cap-3`, in which a real builder job with no setting answered `cap=3` and `cap_from=default`. `rex init` keeps `skill_cap` when it writes the config again (test `rex_init_keeps_the_libraries_list_skill_cap_and_every_other_key_of_the_config`, in `tests/integration/init/config_keys.rs`).

## 5. Rewrite an overlay of format 1

Skip this step if the repo has no `.rex/assign.json`.

The overlay of 0.14 changed rows of the assignment table (format 1). Those rows are gone, so 0.15 refuses an overlay of format 1, and no job of the repo can assign skills until you change it:

```console
rex_assign: /path/to/repo/.rex/assign.json is in the form of the old assignment table, got format 1; it needs format 2: {"format": 2, "add": [{"skill", "placement", "for", "reason"}], "remove": [{"skill", "reason"}]}, or no file; tell the person: until then no job of this repo can assign skills
```

Proof: test `an overlay of format 1 is refused with the form of format 2`, in `plugin/hooks/assign/choices.test.ts`.

Write it again in format 2, or delete it. Format 1 named rows of the old table. To keep what such a file did, look up the skills of each row that it named in `assign/table.json` of the 0.14 plugin (Claude Code keeps an installed plugin under `~/.claude/plugins/cache/`, such as `~/.claude/plugins/cache/super-rex/super-rex/0.14.0/`). Then put each skill of a removed row under `remove`, and each skill of an added or replaced row under `add`. In format 2:

- Each item of `add` names a `skill` (and a `file` only for an open-when item), its `placement` (`full` or `open-when`, with `when` for the case), `for` (`every-task`, `writes-code` or `role:<name>`) and a `reason`.
- Each item of `remove` names a `skill` and a `reason`. It also removes each open-when item that the skill's header declares.
- A skill that the overlay adds in full counts for the cap.

The overlay of step 3 is an example. The skill `rex-feedback` writes format 2 when it changes the overlay after a job that missed.

## 6. Name other skill libraries, if you have any

Skip this step if the repo uses only the plugin's skills and its own `.rex/skills/`.

A repo can now name more skill libraries in `libraries` of `.rex/config.json`. Jobs search them with the plugin's library, in the order of the list:

```json
"libraries": [
  { "name": "second", "command": ["rex", "skills", "serve", "--name", "second", "--library", "../second-library"], "follow": true },
  { "name": "reviewed", "command": ["rex", "skills", "serve", "--name", "reviewed", "--library", "../reviewed-library"], "pin": "sha256:<the version you reviewed>" }
]
```

- `command` runs `rex skills serve` over a folder; `server` names an MCP server that Claude Code runs instead.
- `"follow": true` uses whatever version the library answers. Use it for your own organization's libraries.
- `"pin"` uses only the version that someone reviewed. To read the version of a library, call its `head` ([docs/skill-library.md](skill-library.md), section 8.5); or write a pin of 64 zeros, open a job, and read the version from its `library_held.<name>=` line. When the library's version moves, the job holds the library and uses nothing of it, and `rex_job_open` answers `library_held.<name>=pinned <pin>, head answers <version>` until you change the pin.
- An entry must say `follow` or `pin`; an entry with neither is refused.

The repo's `.rex/skills/` and `.claude/skills/`, and your `~/.claude/skills/`, are searched as libraries too, with no entry. `rex init` keeps `libraries` when it writes the config again (the same test as in step 4).

Proof: the eval case `plugin/evals/skill-search-second-library`, in which a second folder named in `.rex/config.json` answered beside the plugin's library (`item team-review second B`); the tests of `plugin/hooks/search/pin.test.ts` and `plugin/hooks/search/config.test.ts`; and the live run `tests/fixtures/wp9-live/RESULTS.md`. [docs/skill-library.md](skill-library.md), section 8, gives every key, the order of the libraries, and each refusal of a bad entry.

## Check the upgrade

In a new session of the repo, run `/rex doctor`. Its answer starts with `doctor=ok`, has a line `library=super-rex sha256:<version>`, and ends with `mod=0.15.0`. A `problem=` line says what to fix, such as a `rex` with no `skills serve`.
