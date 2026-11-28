# Second gate A measurement: scripts and raw measures

This folder holds the scripts and the measures that need no labels for the second measurement of gate A of the skill library spec (sections 8.2 to 8.4 and 12). The first measurement is in `tests/fixtures/gate-a/` and `docs/skill-library-gate-a.md`; nothing there is changed. Its forms, tasks, latency forms, labels and judgments are read from that folder.

The scripts call only the binary built in this worktree, `target/debug/rex`, from base commit `54d74f204205463c037361f6f158c52a5d0e9a67` (vocabulary version 2). Run `cargo build` first. The `rex` on `PATH` is an older build and is never used.

Every script is TypeScript with node built-ins only. Node 24 runs it directly: `node tests/fixtures/gate-a-2/<script>.ts`. Run each command from the repo root. Each script prints numbered lines, so a result can be quoted by its number, and each line gives the count that it rests on.

Type check: `tsc -p tests/fixtures/gate-a-2/tsconfig.json`. It prints nothing when it passes.

## Outside text and outside folders

The filler pool, `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/terminalskills/skills` (TerminalSkills/skills at `42289059901710441bfa8081c08c3a9f36b93f9c`, 1,146 skills), is outside text that nobody reviewed. Only `rex skills search` and `rex skills check --pool` read it. The scripts parse answers that hold its text as JSON data only, and stop on the first error.

Full answers hold pool text, so they go outside the repo, to `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/raw/<label>/`. Results in the repo name a pool item by skill, library, tier and rank only. The library name of a folder is its base name: `library` for `plugin/library`, `skills` for the pool.

| Outside folder | What it holds |
| --- | --- |
| `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/filled/<set>/` | The first measurement's filled forms of `run-1`, `run-2` and `reference`, with the repo facts of `75566e3`. Read, never changed. The primary runs use them. |
| `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/filled/<set>/` | Filled forms of the fresh sets, made by the judge with `fill-facts.ts --commit 75566e3`. |
| `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/filled-54d74f2/<set>/` | The second run: the same forms with the repo facts of the base commit. |
| `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/raw/<label>/` | Full answers of `run-search.ts` and `ratio-sweep.ts`. |
| `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/tmp/` | The briefs that `repeat-all.ts` extracts to compare with `briefs/`. |

## Files

| File | What it is for |
| --- | --- |
| `lib.ts` | Paths, flag reading, JSON reading and calls of the binary that every script shares. |
| `search-lib.ts` | The search flags (`--limit`, `--keep-hashes`, `--token-budget`, `--keyword-ratio`, `--keyword-scores`) and the name-only copy of a result. |
| `judgments-lib.ts` | Reads verdicts from one or more judgments files. A later file may add a verdict, never change one. |
| `transcript-lib.ts` | Reads a sub-agent transcript: its first user message and its tool calls. |
| `size-lib.ts` | A copy of the binary's token estimate and fit from `src/commands/skills/search/page/size.rs` at the base, and the rebuild of a full page from one-item pages. |
| `run-search.ts`, `repeat-check.ts`, `pool-invariance.ts`, `validate-form.ts`, `fill-facts.ts`, `compare-forms.ts`, `intent-check.ts`, `latency-check.ts`, `score-hits.ts` | Copies of the first measurement's scripts, changed as the next section says. |
| `pairs.ts`, `ratio-sweep.ts`, `size-proof.ts`, `facts-change.ts`, `extract-brief.ts`, `transcript-check.ts`, `binary-info.ts`, `repeat-all.ts` | New scripts. |
| `briefs/first-form-writer-run-1.txt`, `-run-2.txt` | The first user message of the two blind form writers of the first measurement, byte for byte. They end with no newline, as the briefs did. |
| `results/` | Every output of `repeat-all.ts`, and `latency-time.txt`. |

## What changed in the copies

- `run-search.ts`, `repeat-check.ts`: take `--keep-hashes yes`, `--token-budget <n>`, `--keyword-ratio <share>` and `--keyword-scores yes`. A request field is sent only when its flag is given, so a plain run sends what the first measurement sent. Results also record `over_budget`.
- `pool-invariance.ts`: also checks that each of the first five tier A and B items keeps its rank (its place over all tiers) with and without the pool, over all pages and on the first page (line `p3`).
- `score-hits.ts`: the counting rules are those of the first measurement. A need is an item with one labelled library skill, or one labelled free-text need; it is hit when one of its skills is at rank 1 to 5 of the first page, over all tiers; a need labelled with no right skill is counted apart; `rex-code-essentials` is the one coding-rule label. Line `k1.8` adds the rank of `rex-code-essentials` on each item that a label gives it or whose answer holds it. `--judgments <old>` and `--judgments-new <new>` may both be given.
- `compare-forms.ts`: unchanged apart from paths; with two `--run` folders and no `--reference` it gives agreement per field of the two runs.
- `validate-form.ts`: reads vocabulary version 2 and its alias table. A word that the aliases map onto a term or an allowed value, such as `typescript` for the language `ts`, is a note, because search reads it as that term or value. The request fields `token_budget` and `keep_hashes` are allowed.
- `fill-facts.ts`: `--commit` is required.
- `size-lib.ts`: follows `page/size.rs` at the base: the budget is `token_budget`, by default 200 tokens for each item of `limit`; the steps are cut reasons (each `why` and each gap reason), leave out hashes unless `keep_hashes`, leave out words, leave out placement; then items move to the next page down to one; a page still over is marked `over_budget`. `files` and `open_when` always stay. One-item pages are asked with a budget that no page reaches, so they are never shortened.

## Commands

`<set>` is `run-1`, `run-2` or `reference`; `<forms>` is `tests/fixtures/gate-a/forms/run-1`, `forms/run-2` or `tests/fixtures/gate-a/reference`; `<filled>` is `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/filled/<set>`; `<filled-new>` is `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/filled-54d74f2/<set>`. `--pool` defaults to the pool and `--raw` to `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/raw`. Each output file is under `tests/fixtures/gate-a-2/results/`.

| Measure | Command | Output |
| --- | --- | --- |
| Binary and base | `node tests/fixtures/gate-a-2/binary-info.ts` | `binary.txt` |
| First briefs | `node tests/fixtures/gate-a-2/extract-brief.ts --transcript /Users/shaun/.claude/projects/-Users-shaun-Code-scratch-skilled/90965a73-8bf5-4eb6-aef9-e8b37390eb29/subagents/agent-a0a8b4c997abef5ee.jsonl --out /Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/tmp/first-form-writer-run-1.txt --compare tests/fixtures/gate-a-2/briefs/first-form-writer-run-1.txt` (run 2: `agent-acd4eceb203625040.jsonl`) | `brief-check-run-1.txt`, `brief-check-run-2.txt` |
| Transcript check, proven on the first runs | `node tests/fixtures/gate-a-2/transcript-check.ts --transcript <that transcript> --input /Users/shaun/Code/DEVELOPMENT/gate-a-sealed/run-1/input --allow /Users/shaun/Code/DEVELOPMENT/gate-a-sealed/run-1/out --allow /private/tmp/claude-501/-Users-shaun-Code-scratch-skilled/90965a73-8bf5-4eb6-aef9-e8b37390eb29/scratchpad --allow /Users/shaun/Code/DEVELOPMENT/super-rex/.rex/plans/0h0vht64cg --expect tests/fixtures/gate-a/transcripts.txt --section run-1` (and `run-2`) | `transcript-check-first-run-1.txt`, `-run-2.txt` |
| Check forms | `node tests/fixtures/gate-a-2/validate-form.ts <forms>` | `validate-<set>.txt` |
| Search, part 1 raw | `node tests/fixtures/gate-a-2/run-search.ts --forms <filled> --out tests/fixtures/gate-a-2/results/<set> --label <set> --all-pages yes` | `run-search-<set>.txt`, `<set>/` |
| Repeat | `node tests/fixtures/gate-a-2/repeat-check.ts --forms <filled>` | `repeat-<set>.txt` |
| Pool invariance | `node tests/fixtures/gate-a-2/pool-invariance.ts --forms <filled>` | `pool-invariance-<set>.txt` |
| Pairs and verdicts | `node tests/fixtures/gate-a-2/pairs.ts --results tests/fixtures/gate-a-2/results/run-1 --results .../run-2 --results .../reference` | `pairs.txt` |
| Ratio sweep | `node tests/fixtures/gate-a-2/ratio-sweep.ts --forms <filled> --out tests/fixtures/gate-a-2/results/ratio-<set> --label <set>` | `ratio-sweep-<set>.txt`, `ratio-<set>/<ratio>/` |
| Answer size and size proof, part 5 | `node tests/fixtures/gate-a-2/size-proof.ts --set run-1=<filled of run-1> --set run-2=... --set reference=...` | `size-proof.txt` |
| Second run, facts at the base | `node tests/fixtures/gate-a-2/fill-facts.ts --forms <forms> --out <filled-new> --commit 54d74f204205463c037361f6f158c52a5d0e9a67`, then `run-search.ts --forms <filled-new> --out tests/fixtures/gate-a-2/results/<set>-54d74f2 --label <set>-54d74f2 --all-pages yes`, then `facts-change.ts --old-forms <filled> --new-forms <filled-new> --old-results tests/fixtures/gate-a-2/results/<set> --new-results tests/fixtures/gate-a-2/results/<set>-54d74f2`, then `pairs.ts` on the three `-54d74f2` folders | `fill-54d74f2-<set>.txt`, `run-search-<set>-54d74f2.txt`, `<set>-54d74f2/`, `facts-change-<set>.txt`, `pairs-54d74f2.txt` |
| Forms of the two first runs | `node tests/fixtures/gate-a-2/compare-forms.ts --run tests/fixtures/gate-a/forms/run-1 --run tests/fixtures/gate-a/forms/run-2` | `compare-forms-run-1-run-2.txt` |
| Part 6: intent check | `node tests/fixtures/gate-a-2/intent-check.ts` (runs `target/debug/rex skills check --pool <pool> plugin/library`, then each intent phrase as one need) | `intent-check.txt` |
| Part 6: latency example | `node tests/fixtures/gate-a-2/latency-check.ts` | `latency-check.txt` |
| Part 6: repeat and pool invariance of the latency forms | `repeat-check.ts --forms tests/fixtures/gate-a/latency` (and with `--library-only yes`), `pool-invariance.ts --forms tests/fixtures/gate-a/latency` | `repeat-latency.txt`, `repeat-latency-library-only.txt`, `pool-invariance-latency.txt` |
| Part 6: wall time | `node tests/fixtures/gate-a-2/latency-check.ts --time 10 > tests/fixtures/gate-a-2/results/latency-time.txt` | `latency-time.txt` |

## The repeat command

`node tests/fixtures/gate-a-2/repeat-all.ts` runs every command of the table above but the wall time, up to six at a time in the order that each needs, and writes each output to its file under `results/`, with trailing white space removed from each line as the repo's commit hook would. It ends with `results/repeat-all.txt`: the exit code and sha256 of each output. Then `git status --porcelain tests/fixtures/gate-a-2` and `git diff --exit-code tests/fixtures/gate-a-2` print nothing when every output is byte for byte the committed one. `--only <output file>` reruns only that output.

`results/latency-time.txt` is the one output that the repeat command leaves out, because wall time changes from run to run.

An exit code other than 0 in `repeat-all.txt` is a finding of that measure, not a failure of the repeat: `pool-invariance.ts` exits 1 when a form's tier A or B items or their ranks change with the pool, and `ratio-sweep.ts` exits 1 when `--keyword-ratio 0.5` differs from no option.

## Running the scripts on other form sets

Every script takes any folder of filled forms, so the same commands run on the fresh sets. For a fresh set `<fresh>` with forms in `tests/fixtures/gate-a-2/forms/<fresh>/`:

1. `node tests/fixtures/gate-a-2/validate-form.ts tests/fixtures/gate-a-2/forms/<fresh>`
2. `node tests/fixtures/gate-a-2/fill-facts.ts --forms tests/fixtures/gate-a-2/forms/<fresh> --out /Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/filled/<fresh> --commit 75566e35d9aa83c2ae166ae1906a83a3b33b8dae`, and with `--commit 54d74f204205463c037361f6f158c52a5d0e9a67` into `filled-54d74f2/<fresh>` for the second run.
3. `run-search.ts`, `repeat-check.ts`, `pool-invariance.ts`, `ratio-sweep.ts`, `size-proof.ts --set <fresh>=<filled folder>`, `facts-change.ts` and `pairs.ts` as in the table.
4. Scores: `node tests/fixtures/gate-a-2/score-hits.ts --labels <labels file> --results tests/fixtures/gate-a-2/results/<fresh> --judgments tests/fixtures/gate-a/judgments.json --judgments-new tests/fixtures/gate-a-2/judgments-new.json`; `pairs.ts` takes the same two files as repeated `--judgments`.
5. Form agreement of two fresh runs: `compare-forms.ts --run tests/fixtures/gate-a-2/forms/fresh-1 --run tests/fixtures/gate-a-2/forms/fresh-2`.
6. Blindness: `transcript-check.ts --transcript <fresh transcript> --input /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/<fresh>/input --allow /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/<fresh>/out --allow <the writer's scratch folder> --allow <the writer's output folder>`, and `extract-brief.ts --transcript <fresh transcript> --out tests/fixtures/gate-a-2/briefs/<fresh>.txt`.

## Scores and fresh sets

The judge of this job (task T4) wrote this section. It lists every command that the judge ran to make a committed file of the two fresh form runs, a score, or a number of `docs/skill-library-gate-a-2.md`, in the order the judge ran them, with its output. Run the blocks in bash from the repo root, after `cargo build`, and in this order: a later block reads what an earlier one writes. Each block gives the same bytes on a second run; then `git status --porcelain tests/fixtures/gate-a-2` prints nothing. Paths that start with `/` are outside the repo. `git log` shows the order of the work: forms, need labels, fresh results, new verdicts, scores, briefs and transcript check.

Two inputs are written by the judge, and no command makes them: `labels-fresh.json` (the need labels of the fresh forms, commit `45b4f37`, before any search of them) and `judgments-new.json` (the verdict on each tier A or B pair that `tests/fixtures/gate-a/judgments.json` does not judge, commit `ec008c9`, before any score).

### Fresh forms and their no-label measures

1. The forms, copied unchanged from the sealed folders. Output: `forms/fresh-1/`, `forms/fresh-2/` (23 files each; `diff -r` with each sealed `out/` folder prints nothing).

```sh
for f in fresh-1 fresh-2; do cp /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/$f/out/*.json tests/fixtures/gate-a-2/forms/$f/; done
```

2. Form check, and the repo facts at `75566e3` (primary run) and at `54d74f2` (second run). Output: `results/validate-<fresh>.txt`, `results/fill-75566e3-<fresh>.txt`, `results/fill-54d74f2-<fresh>.txt`, and the filled forms in `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/filled/<fresh>/` and `.../filled-54d74f2/<fresh>/`.

```sh
S=tests/fixtures/gate-a-2; R=$S/results; P=/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2
for f in fresh-1 fresh-2; do
  node $S/validate-form.ts $S/forms/$f > $R/validate-$f.txt
  node $S/fill-facts.ts --forms $S/forms/$f --out $P/filled/$f --commit 75566e35d9aa83c2ae166ae1906a83a3b33b8dae > $R/fill-75566e3-$f.txt
  node $S/fill-facts.ts --forms $S/forms/$f --out $P/filled-54d74f2/$f --commit 54d74f204205463c037361f6f158c52a5d0e9a67 > $R/fill-54d74f2-$f.txt
done
```

3. Search, repeat, pool invariance, ratio sweep, the second-run search, the size proof, the facts change of the second run, and the pairs of all five sets with the old verdicts. Output: `results/run-search-<fresh>.txt` and `results/<fresh>/`, `results/repeat-<fresh>.txt`, `results/pool-invariance-<fresh>.txt`, `results/ratio-sweep-<fresh>.txt` and `results/ratio-<fresh>/<ratio>/`, `results/run-search-<fresh>-54d74f2.txt` and `results/<fresh>-54d74f2/`, `results/size-proof-fresh.txt`, `results/facts-change-<fresh>.txt`, `results/pairs-five.txt`, `results/pairs-five-54d74f2.txt`. Full answers go to `/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2/raw/<label>/`. The first time, the judge started the six commands of the first loop at the same time, and then the four commands of the second loop together with the size proof. No output of one such group depends on another output of the same group, so the order within a group does not change a byte.

```sh
S=tests/fixtures/gate-a-2; R=$S/results; P=/Users/shaun/Code/DEVELOPMENT/gate-a-pool/gate-a-2
for f in fresh-1 fresh-2; do
  node $S/run-search.ts --forms $P/filled/$f --out $R/$f --label $f --all-pages yes > $R/run-search-$f.txt
  node $S/repeat-check.ts --forms $P/filled/$f > $R/repeat-$f.txt
  node $S/pool-invariance.ts --forms $P/filled/$f > $R/pool-invariance-$f.txt
done
for f in fresh-1 fresh-2; do
  node $S/ratio-sweep.ts --forms $P/filled/$f --out $R/ratio-$f --label $f > $R/ratio-sweep-$f.txt
  node $S/run-search.ts --forms $P/filled-54d74f2/$f --out $R/$f-54d74f2 --label $f-54d74f2 --all-pages yes > $R/run-search-$f-54d74f2.txt
done
node $S/size-proof.ts --set fresh-1=$P/filled/fresh-1 --set fresh-2=$P/filled/fresh-2 > $R/size-proof-fresh.txt
for f in fresh-1 fresh-2; do
  node $S/facts-change.ts --old-forms $P/filled/$f --new-forms $P/filled-54d74f2/$f --old-results $R/$f --new-results $R/$f-54d74f2 > $R/facts-change-$f.txt
done
node $S/pairs.ts --results $R/run-1 --results $R/run-2 --results $R/reference --results $R/fresh-1 --results $R/fresh-2 > $R/pairs-five.txt
node $S/pairs.ts --results $R/run-1-54d74f2 --results $R/run-2-54d74f2 --results $R/reference-54d74f2 --results $R/fresh-1-54d74f2 --results $R/fresh-2-54d74f2 > $R/pairs-five-54d74f2.txt
```

4. The briefs of the fresh writers, the transcript check, and the diff of each fresh brief with the first brief of its run. Output: `briefs/fresh-1.txt`, `briefs/fresh-2.txt` (each ends with no newline, as the brief did, so their commit skips the `end-of-file-fixer` hook), `results/brief-fresh-<n>.txt`, `transcripts.txt` and `results/brief-diff.txt` (`diff` exits 1, because the briefs differ).

```sh
S=tests/fixtures/gate-a-2; T=/Users/shaun/.claude/projects/-Users-shaun-Code-scratch-skilled/90965a73-8bf5-4eb6-aef9-e8b37390eb29/subagents
SC=/private/tmp/claude-501/-Users-shaun-Code-scratch-skilled/90965a73-8bf5-4eb6-aef9-e8b37390eb29/scratchpad; PL=/Users/shaun/Code/DEVELOPMENT/super-rex/.rex/plans/0h1scfkovx
node $S/extract-brief.ts --transcript $T/agent-a9ca7ff1794b13775.jsonl --out $S/briefs/fresh-1.txt > $S/results/brief-fresh-1.txt
node $S/extract-brief.ts --transcript $T/agent-a59512231accbee31.jsonl --out $S/briefs/fresh-2.txt > $S/results/brief-fresh-2.txt
{ echo "== fresh-1"; node $S/transcript-check.ts --transcript $T/agent-a9ca7ff1794b13775.jsonl --input /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/input --allow /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-1/out --allow $SC --allow $PL; echo; echo "== fresh-2"; node $S/transcript-check.ts --transcript $T/agent-a59512231accbee31.jsonl --input /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-2/input --allow /Users/shaun/Code/DEVELOPMENT/gate-a-2-sealed/fresh-2/out --allow $SC --allow $PL; } > $S/transcripts.txt
B=tests/fixtures/gate-a-2/briefs
{ for r in 1 2; do echo "== diff $B/first-form-writer-run-$r.txt $B/fresh-$r.txt"; diff $B/first-form-writer-run-$r.txt $B/fresh-$r.txt; done; } > tests/fixtures/gate-a-2/results/brief-diff.txt
```

### Scores

5. The label files of the fresh runs: the 68 skill labels of `tests/fixtures/gate-a/labels.json`, unchanged, and the need labels of one fresh run. The old sets use the first measurement's own label files, unchanged: `tests/fixtures/gate-a/results/labels/labels-run1.json`, `labels-run2.json` and `labels-skills-only.json`. Output: `results/labels/labels-fresh-1.json`, `labels-fresh-2.json`.

```sh
for r in 1 2; do jq -s --arg r fresh$r '{labeller: ("skill labels of tests/fixtures/gate-a/labels.json, unchanged, and the need labels of run " + $r + " in tests/fixtures/gate-a-2/labels-fresh.json"), items: [.[1].items as $fresh | .[0].items[] | . as $old | {id: $old.id, skills: $old.skills, needs: [$fresh[] | select(.id == $old.id) | .needs[] | select(.run == $r)]}]}' tests/fixtures/gate-a/labels.json tests/fixtures/gate-a-2/labels-fresh.json > tests/fixtures/gate-a-2/results/labels/labels-fresh-$r.json; done
```

6. The scores: hit rates and verdict counts of each set, run 1 with the four rulebooks as labels, the second run, the hits at each keyword ratio, the form agreement of the fresh runs, and the pairs of all five sets with the old and new verdicts. Output: `results/score-<set>.txt`, `results/score-run-1-with-rulebooks.txt`, `results/score-<set>-54d74f2.txt`, `results/score-ratio-<set>.txt` (one section per ratio), `results/compare-forms-fresh-1-fresh-2.txt`, `results/pairs-five-judged.txt` and `results/pairs-five-54d74f2-judged.txt`.

```sh
S=tests/fixtures/gate-a-2; R=$S/results; L=tests/fixtures/gate-a/results/labels
OLDJ=tests/fixtures/gate-a/judgments.json; NEWJ=$S/judgments-new.json
SETS="run-1:$L/labels-run1.json run-2:$L/labels-run2.json reference:$L/labels-skills-only.json fresh-1:$R/labels/labels-fresh-1.json fresh-2:$R/labels/labels-fresh-2.json"
for pair in $SETS; do s=${pair%%:*}; labels=${pair#*:}
  node $S/score-hits.ts --labels $labels --results $R/$s --judgments $OLDJ --judgments-new $NEWJ > $R/score-$s.txt
done
node $S/score-hits.ts --labels $L/labels-run1-with-rulebooks.json --results $R/run-1 > $R/score-run-1-with-rulebooks.txt
for pair in $SETS; do s=${pair%%:*}; labels=${pair#*:}
  node $S/score-hits.ts --labels $labels --results $R/$s-54d74f2 --judgments $OLDJ --judgments-new $NEWJ > $R/score-$s-54d74f2.txt
done
for pair in $SETS; do s=${pair%%:*}; labels=${pair#*:}
  for r in 0.1 0.25 0.4 0.5 0.6 0.75 1.0; do echo "== ratio $r"; node $S/score-hits.ts --labels $labels --results $R/ratio-$s/$r; done > $R/score-ratio-$s.txt
done
node $S/compare-forms.ts --run $S/forms/fresh-1 --run $S/forms/fresh-2 --reference tests/fixtures/gate-a/reference > $R/compare-forms-fresh-1-fresh-2.txt
node $S/pairs.ts --results $R/run-1 --results $R/run-2 --results $R/reference --results $R/fresh-1 --results $R/fresh-2 --judgments $OLDJ --judgments $NEWJ > $R/pairs-five-judged.txt
node $S/pairs.ts --results $R/run-1-54d74f2 --results $R/run-2-54d74f2 --results $R/reference-54d74f2 --results $R/fresh-1-54d74f2 --results $R/fresh-2-54d74f2 --judgments $OLDJ --judgments $NEWJ > $R/pairs-five-54d74f2-judged.txt
```

7. Part 5: the answers with 10 items on the full first page, from the `h1` lines of both size proofs. Output: `results/size-ten-item.txt`.

```sh
python3 -I - tests/fixtures/gate-a-2/results/size-proof.txt tests/fixtures/gate-a-2/results/size-proof-fresh.txt > tests/fixtures/gate-a-2/results/size-ten-item.txt <<'EOF'
import re, sys
rows = {}
pattern = re.compile(r'^\[h1\] (\S+) (\S+) \[library\+skills\] (default budget(?:, keep_hashes)?): full page (\d+) of (\d+) items, (\d+) tokens, budget (\d+); binary: (\d+) items, (\d+) tokens, more (\d+)(, over_budget)?;')
for path in sys.argv[1:]:
    for line in open(path):
        m = pattern.match(line)
        if m is None or m.group(1) == 'latency':
            continue
        group, item, setting, shown, total, full, budget, items, tokens, more, over = m.groups()
        if int(shown) != 10:
            continue
        rows.setdefault((group, setting), []).append((int(items), int(tokens), int(full), item, bool(over)))
def spread(values):
    s = sorted(values)
    n = len(s)
    mid = s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2
    return f'{s[0]} / {mid:g} / {s[-1]}'
for (group, setting), entries in rows.items():
    over = [e[3] for e in entries if e[4]]
    print(f'[z1] {group} | {setting}: {len(entries)} answers with 10 items on the full first page; items the binary keeps on the first page (least / median / most) {spread([e[0] for e in entries])}, all 10 kept in {sum(1 for e in entries if e[0] == 10)}; tokens of the binary page {spread([e[1] for e in entries])}; tokens of the full page {spread([e[2] for e in entries])}; over_budget {len(over)}' + (f' ({", ".join(over)})' if over else ''))
EOF
```

8. The fresh runs scored with only the need labels that copy an old need, without the added `rex-gap-ts`: how much the judge's own need labels move the fresh rates. Output: `results/labels/labels-fresh-<n>-old-standard.json` and `results/score-fresh-<n>-old-standard.txt`.

```sh
for r in 1 2; do jq -s --arg r fresh$r '{labeller: ("skill labels of tests/fixtures/gate-a/labels.json, unchanged, and only the need labels of run " + $r + " in tests/fixtures/gate-a-2/labels-fresh.json that copy an old need, without the added rex-gap-ts"), items: [.[1].items as $fresh | .[0].items[] | . as $old | {id: $old.id, skills: $old.skills, needs: [$fresh[] | select(.id == $old.id) | .needs[] | select(.run == $r and (.follows | startswith("same work"))) | .skills |= map(select(.skill != "rex-gap-ts"))]}]}' tests/fixtures/gate-a/labels.json tests/fixtures/gate-a-2/labels-fresh.json > tests/fixtures/gate-a-2/results/labels/labels-fresh-$r-old-standard.json && node tests/fixtures/gate-a-2/score-hits.ts --labels tests/fixtures/gate-a-2/results/labels/labels-fresh-$r-old-standard.json --results tests/fixtures/gate-a-2/results/fresh-$r > tests/fixtures/gate-a-2/results/score-fresh-$r-old-standard.txt; done
```

9. The distinct pairs of item and skill at tier A or B, with their verdicts, over the old sets, the fresh sets and all five. Output: `results/pairs-distinct.txt`.

```sh
python3 -I - tests/fixtures/gate-a-2/results/pairs-five-judged.txt > tests/fixtures/gate-a-2/results/pairs-distinct.txt <<'EOF'
import re, sys
from collections import Counter
pattern = re.compile(r'^\[q1\] (\S+): (\S+) (\S+) tier ([AB]) rank \d+: (\S+)')
rows = [m.groups() for m in map(pattern.match, open(sys.argv[1])) if m]
groups = [('the three old sets', ('run-1', 'run-2', 'reference')), ('the two fresh sets', ('fresh-1', 'fresh-2')), ('all five sets', ('run-1', 'run-2', 'reference', 'fresh-1', 'fresh-2'))]
for name, sets in groups:
    pairs = {}
    for s, item, skill, tier, verdict in rows:
        if s in sets:
            pairs.setdefault((item, skill), set()).add((tier, verdict))
    verdicts = Counter(verdict for found in pairs.values() for _, verdict in found)
    tiers = Counter(f'{tier} {verdict}' for found in pairs.values() for tier, verdict in found)
    print(f'[d1] {name}: {len(pairs)} distinct pairs of item and skill at tier A or B; ' + ', '.join(f'{v} {verdicts[v]}' for v in ('right', 'doubtful', 'wrong')) + '; by tier: ' + ', '.join(f'{k} {tiers[k]}' for k in sorted(tiers)))
EOF
```

### Checks with no output file

The judge also ran these checks. Their results are in the part "Checks by hand" of `docs/skill-library-gate-a-2.md`, and no file of the repo holds them.

- Before the fresh runs: `fill-facts.ts --commit 75566e3` on `tests/fixtures/gate-a/forms/run-1` into a check folder gives the first measurement's `gate-a-pool/filled/run-1/` byte for byte, and `run-search.ts` on that folder, with `--raw` and `--out` in a check folder, gives the committed `results/run-1/` byte for byte with the binary as built for this job.
- The authored parts of the briefs were diffed word by word with `git diff --no-index --word-diff=plain`.
- The flagged shell call of fresh-1 was read from its transcript as data, and each file that it opens or writes was listed.
- One item of each part was counted by hand from the raw answers with `jq`.
- The hit rate of all five sets was recounted with a short Python script from the result files and the label files, apart from `score-hits.ts`.
