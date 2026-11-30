<p align="center">
  <img src="https://raw.githubusercontent.com/coderaidershaun/rex-skills/main/static/logo.png" alt="SuperRex logo" width="200">
</p>

# SuperRex

SuperRex plans and runs a job in your repo with Claude Code's own sub-agents, and keeps a record of how it went. You give it a request; it picks the skills, splits the work into tasks, picks a model and effort for each role, runs the tasks in a worktree on a job branch, and merges or opens a pull request. When you later say a job missed, it finds the cause and stores a lesson that later jobs recall.

It ships as three parts of one version:

- **The `super-rex` plugin**: the skills you start (`/super-rex:orchestration-builder`, `/super-rex:orchestration-master`), the skill library agents read, and the 20 grid agents, one for each pair of model and effort.
- **The mod**, inside the plugin: code Claude Code runs in every session of the repo. It keeps the live record of the job, gives each agent its skills, enforces the spend limit, and is the only way to merge.
- **The `rex` binary**: sets a repo up, picks models for roles, checks skills, and keeps the job record in a local store.

## Install and set up

```sh
cargo install super-rex
cd ~/code/your-repo
rex init --with-storage
```

Run `rex init` yourself, in the root of the main checkout; it installs the plugin there. The plugin and the binary must have the same version (`rex doctor` checks). Needs Rust 1.89+, Claude Code 2.1.323+, macOS or Linux, and `gh` signed in for pull requests. Upgrading from 0.14: see [the 0.15 upgrade note](docs/upgrade-0.15.md).

## How a job runs

Start Claude Code and type `/super-rex:orchestration-builder <request>`. The builder checks the mod, classifies the request, opens a job, agrees on the merge, recalls past lessons, has a decision agent choose skills, tasks and orchestrator (checked by a fresh challenger), records the plan, runs the workers, delivers and closes.

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant B as Builder (main session)
    participant M as Mod
    participant D as Decision agent
    participant C as Challenger
    participant L as Skill libraries
    participant R as rex and the store
    participant W as Leads and workers
    participant G as Git and origin

    You->>B: /super-rex:orchestration-builder request
    Note over B,M: Steps 1 to 3: check the mod, classify, open the job
    B->>M: rex_job_open (type, size, consequence, languages)
    M->>G: fetch the base
    M->>R: record the job as created
    M->>G: make the job branch and its worktree
    M->>L: head of each library
    L-->>M: version
    M-->>B: job ID, places, spend limit, library lines

    Note over You,M: Step 4: agree on the merge
    opt the request does not say
        B->>You: Merge this job to main when its checks pass?
        You-->>B: Yes, merge or No, keep the branch
        Note over M: the mod records the answer from the dialog
    end

    Note over B,R: Step 5: recall
    B->>M: rex_recall
    M->>R: rex recall
    R-->>M: lessons and orchestrators of similar jobs
    M-->>B: the same lines

    Note over B,L: Step 6: the decision, stage 1 to stage 3
    B->>D: start on the grid agent that rex oms picks
    D->>M: rex_skill_search (one request form for each task)
    M->>L: search (forms, plus the repo's files and dependencies)
    L-->>M: up to 10 skills for each form, each with tier A, B or C
    M->>R: record the forms and the candidates
    M-->>D: candidates with tier, reason and search card
    D->>M: rex_assign (choices: in full, open-when or out, and add)
    M-->>D: skills of each task, cap and where the cap comes from
    D-->>B: decision: skills, tasks, orchestrator, role table

    Note over B,C: Step 7: challenge the decision
    B->>C: start a fresh agent that made no part of it
    C->>M: rex_skill_search (its own forms, also for each role with no task)
    M-->>C: candidates
    C-->>B: findings
    B->>D: path of the findings file
    D-->>B: corrected decision

    Note over B,R: Step 8: record the plan
    B->>M: rex_job_plan (tasks, orchestrator, roles)
    M->>R: rex oms for each role
    R-->>M: grid agent of each role
    M->>L: get each skill file in full and each open-when item
    L-->>M: files
    M->>M: check each SHA-256 against its search card, keep in .rex/cache/skills/
    M->>R: record the plan and the skill manifest of each task
    M-->>B: status=planned

    Note over B,W: Step 9: run the orchestrator in the job's worktree
    loop each task, in parallel where the plan allows
        B->>W: Agent tool, with a brief of five sections
        Note over M,W: the mod's hook adds the task's skills in full from the cache
        opt the work reaches an open-when case
            W->>M: rex_skill
            M-->>W: the file, from the cache
        end
        W-->>B: report
    end

    Note over B,G: Step 10: deliver
    alt a merge was agreed
        B->>G: one squash commit on the job branch
        B->>M: rex_merge
        M->>G: push to origin, or fast-forward the local base
    else no merge
        B->>G: push the branch and open a pull request, or keep the branch
    end

    Note over B,G: Step 11: close
    B->>M: rex_job_close
    M->>R: record the close and its deliveries
    M->>G: remove the worktrees and the merged branches, here and on origin
    M-->>B: status, spend, what was kept
    B-->>You: the result in a few lines
```

## CLI shortcuts

### In Claude Code

| Command | What it does |
| --- | --- |
| `/super-rex:orchestration-builder <request>` | Run one job. Ask for a plan ("plan how we add CSV export") to get a plan job, then `... Execute plan <path of plan.md>`. |
| `/super-rex:orchestration-master <goal>` | Run a master tree: split a longer goal into jobs, each with its own builder. `@<file>` gives a charter file; `resume` brings back the last open tree. |
| `/rex watch` | Open the live pane of the run. |
| `/rex status [job]` | Where a job or tree stands, and what waits on you. |
| `/rex tree` | Outline of the session's trees, jobs and agents. |
| `/rex jobs` | One line per job. |
| `/rex doctor` | Check the binary, plugin, store and library server. |
| `/rex limit <job> [usd]` | Show or set a job's spend limit. |
| `/rex budget [amount]` | Show or set the master tree's budget (`low`, `medium`, `high`, `xhigh` or dollars). |
| `/rex time [span]` | Show or set how long the tree may run (`short`, `medium`, `long`, `unlimited`, or `90m`, `36h`, `2d`). |
| `/rex policy [show\|confirm\|set <key> <value>]` | What a master may decide as you in this repo. |
| `/rex answer [question id] <option>` | Answer a parked question. |
| `/rex prompts <off\|observe\|improve>` | Set the prompt mode. |

### At a shell

| Command | What it does |
| --- | --- |
| `rex init [--with-storage] [--auto-merge] [--depth <n>]` | Set SuperRex up in a repo. |
| `rex doctor [--plugin <dir>]` | Check that the binary, store, config, plugin and Claude Code fit. |
| `rex watch` | Live dashboard beside a session. |
| `rex status [<job>]` | Where a job stands. |
| `rex jobs [--search <text>] [--since <date>]` | List jobs, newest first. |
| `rex job show [<job>] [--json]` | One job's full record. |
| `rex tree show [<tree>]` | A master tree with its jobs and questions. |
| `rex limit <job> [--set <dollars>]` | Show or set a job's spend limit. |
| `rex feedback <job> --verdict accepted\|rejected --said <text>` | Record what you said about a finished job. |
| `rex recall <job>` | Lessons and orchestrators from similar jobs. |
| `rex oms --consequence high ...` | The grid agent for a set of inputs. |
| `rex skills list\|check\|search` | List, check or search skills. |
| `rex codebase --only code --with-context` | Tree of the source files and what each is for. |
| `rex smells` | Every `SMELL` flag comment in the Rust files. |
| `cargo test 2>&1 \| rex test-filter` | Cut a test run to its summary and failures. |
| `rex commands` | List every command. |

## Development

`cargo build` and `cargo test` for the binary; the mod is TypeScript below `plugin/hooks/` (`tsc -p plugin`, `claude plugin test plugin`). Run a session on the working copy with `claude --plugin-dir plugin`. Checks run as git hooks from `.pre-commit-config.yaml`; run `pre-commit install` once.

**Licence:** MIT. See [LICENSE](LICENSE).
