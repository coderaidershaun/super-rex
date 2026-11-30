// The gate B runner: setup-only mode prints each arm's plugin, binary, overlay, cap, denied tools and child environment; run mode runs one headless builder job of one arm on one request to its end and keeps its raw results.
// Usage: node tests/fixtures/gate-b/run.ts setup [A|B|C ...] | run <A|B|C> <R1|R2> --label <label> [--stop-at-planned] [--limit-usd <usd>] | collect <label|logs dir> | collect-store <repo> <logs> <start commit> [rex binary] | accept-stored [label ...] | budget
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { accept, acceptanceText } from './acceptance/hidden.ts'
import { ARMS, ARM_NAMES, BRANCH_COMMIT, RAW_LIBRARY_TOOLS, binaryFacts, binaryPath, childEnv, isArmName, pluginDir, pluginVersion, prepareCommit } from './arms.ts'
import type { Arm } from './arms.ts'
import { collect } from './collect.ts'
import { BUDGET_USD, REQUEST_DIR, RESULTS_DIR, RUN_TIME_LIMIT_MS, TEMP_ROOT, WORKTREE, errorText, isRecord, isRequestId, jsonOf, mustRun, runText, textOf } from './common.ts'
import { writeFixture } from './fixture.ts'
import type { Json, RequestId } from './common.ts'
import { overlayProof, serverProof, storeProof } from './proofs.ts'
import { homeStore, mtimeLine, newRepo, storeRows } from './repo.ts'
import { runSession, sessionArgs } from './session.ts'
import type { Stop } from './session.ts'

const LEDGER = join(TEMP_ROOT, 'ledger.jsonl')
const DEFAULT_LIMIT_USD = 120

function requestText(request: RequestId): string {
  return readFileSync(join(REQUEST_DIR, `${request}.txt`), 'utf8').trim()
}

function promptOf(request: RequestId): string {
  return `/super-rex:orchestration-builder ${requestText(request)}`
}

/** The commit of the harness that runs; the results folders of earlier runs are output, not harness, so they do not make it dirty. */
function runnerCommit(): string {
  const head = runText('git', ['-C', WORKTREE, 'rev-parse', 'HEAD'], WORKTREE, process.env).stdout.trim()
  const dirty = runText('git', ['-C', WORKTREE, 'status', '--porcelain', '--', 'tests/fixtures/gate-b', ':(exclude)tests/fixtures/gate-b/results'], WORKTREE, process.env).stdout.trim()
  return dirty === '' ? head : `${head} with uncommitted changes under tests/fixtures/gate-b`
}

/** Setup-only mode: everything a run of the arm would get, and the proofs that cost nothing. */
async function setupLines(arm: Arm): Promise<readonly string[]> {
  const prepared = [...prepareCommit(arm.pluginCommit), ...(arm.binaryCommit === arm.pluginCommit ? [] : prepareCommit(arm.binaryCommit))]
  const binary = binaryFacts(arm.binaryCommit)
  const child = childEnv(arm)
  const plugin = pluginDir(arm.pluginCommit)
  const args = sessionArgs('<the prompt below>', plugin, join(TEMP_ROOT, 'logs', '<run>', 'debug.log'))
  return [
    `== arm ${arm.name}: ${arm.about}`,
    ...prepared,
    `plugin folder: ${plugin}`,
    `  archived from commit ${arm.pluginCommit} (git archive of plugin/), plugin.json version ${pluginVersion(arm.pluginCommit)}`,
    `binary: ${binary.path}`,
    `  built from commit ${binary.commit}, ${binary.version}, sha256 ${binary.sha256}`,
    `overlay .rex/assign.json: ${arm.overlay === null ? 'none' : `\n${arm.overlay.trimEnd()}`}`,
    `REX_SKILL_CAP: ${arm.cap ?? 'unset (the mod default)'}`,
    `--disallowedTools: ${RAW_LIBRARY_TOOLS.join(' ')}`,
    `child env keys (${String(Object.keys(child.env).length)}): ${Object.keys(child.env).sort().join(' ')}`,
    `child env set by the runner: ${Object.entries(child.set).map(([key, value]) => (key === 'PATH' ? `PATH=${value.split(':')[0] ?? ''}:<the PATH of this shell>` : `${key}=${value}`)).join(' ')}`,
    `child env removed (tied to this session): ${child.removed.join(' ') || 'none'}`,
    `REX_ keys in the child: ${Object.keys(child.env).filter(key => key.startsWith('REX_')).join(' ') || 'none'}`,
    `claude arguments: ${args.map(arg => JSON.stringify(arg)).join(' ')}`,
    `budget ${BUDGET_USD} USD and time limit ${String(RUN_TIME_LIMIT_MS / 60_000)} minutes per run; the run goes to its end (stop-at-planned only for a smoke run)`,
    ...(await overlayProof(arm)),
    ...serverProof(arm),
    ...storeProof(arm),
  ]
}

type LedgerEntry = { readonly label: string; readonly arm: string; readonly request: string; readonly usd: number; readonly at: string; readonly kind: string }

function ledger(): readonly LedgerEntry[] {
  if (!existsSync(LEDGER)) return []
  return readFileSync(LEDGER, 'utf8')
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(jsonOf)
    .filter(isRecord)
    .map(entry => ({ label: textOf(entry['label']), arm: textOf(entry['arm']), request: textOf(entry['request']), usd: Number(entry['usd']), at: textOf(entry['at']), kind: textOf(entry['kind']) }))
}

/** The last ledger entry of each run, so a run collected again with a better spend replaces its earlier entry. */
function lastPerRun(): readonly LedgerEntry[] {
  return [...new Map(ledger().map(entry => [entry.label, entry])).values()]
}

function spentSoFar(): number {
  return lastPerRun().reduce((sum, entry) => sum + (Number.isFinite(entry.usd) ? entry.usd : 0), 0)
}

function spendOf(fields: Json): number {
  const spend = fields['spend']
  if (!isRecord(spend)) return 0
  const fromResult = typeof spend['result_total_cost_usd'] === 'number' ? spend['result_total_cost_usd'] : 0
  const fromStore = typeof spend['store_usd'] === 'number' ? spend['store_usd'] : 0
  const fromJobShow = typeof spend['rex_job_show_cost_usd'] === 'number' ? spend['rex_job_show_cost_usd'] : 0
  return Math.max(fromResult, fromStore, fromJobShow)
}

type RunOptions = { readonly label: string; readonly stop: Stop; readonly limitUsd: number }

function homeJobCount(home: string, job: string): string {
  if (job === '') return 'no nested job id to look for'
  const rows = storeRows(home, `SELECT count(*) AS n FROM job WHERE id = '${job.replace(/'/g, "''")}'`)
  return typeof rows === 'string' ? `read failed: ${rows}` : `${textOf(rows[0]?.['n'] ?? 'none')} rows of job ${job} in ${home}`
}

async function runOne(arm: Arm, request: RequestId, options: RunOptions): Promise<number> {
  const results = join(RESULTS_DIR, options.label)
  const isSmoke = options.stop === 'at-planned'
  if (!isSmoke && existsSync(results)) {
    throw new Error(`results of ${options.label} exist already at ${results}; choose another label`)
  }
  const before = spentSoFar()
  if (before + Number(BUDGET_USD) > options.limitUsd) {
    throw new Error(`the ledger ${LEDGER} holds ${before.toFixed(2)} USD; one more run of up to ${BUDGET_USD} USD would pass the limit of ${String(options.limitUsd)} USD, so no run starts`)
  }
  prepareCommit(arm.pluginCommit)
  prepareCommit(arm.binaryCommit)
  const home = homeStore()
  const homeBefore = `${mtimeLine(home)}; ${mtimeLine(`${home}-wal`)}`
  const repo = newRepo(arm)
  const prompt = promptOf(request)
  const args = sessionArgs(prompt, pluginDir(arm.pluginCommit), join(repo.logs, 'debug.log'))
  const child = childEnv(arm)
  const facts: Json = {
    label: options.label,
    arm: arm.name,
    request,
    kind: isSmoke ? 'smoke, stopped at planned' : 'matrix run to its end',
    plugin: { dir: pluginDir(arm.pluginCommit), commit: arm.pluginCommit, version: pluginVersion(arm.pluginCommit) },
    binary: binaryFacts(arm.binaryCommit),
    runner_commit: runnerCommit(),
    overlay: arm.overlay,
    rex_skill_cap: arm.cap,
    budget_usd: BUDGET_USD,
    time_limit_minutes: RUN_TIME_LIMIT_MS / 60_000,
    repo: repo.dir,
    logs: repo.logs,
    start_commit: repo.startCommit,
    start_tree: repo.startTree,
    setup: repo.setup,
    prompt,
    claude_args: args.map(arg => (arg === prompt ? '<prompt>' : arg)),
    child_env_keys: Object.keys(child.env).sort(),
    child_env_removed: child.removed,
    home_store_before: homeBefore,
    spent_before_usd: Number(before.toFixed(4)),
  }
  writeFileSync(join(repo.logs, 'run.json'), `${JSON.stringify(facts, null, 2)}\n`)
  process.stdout.write(`run ${options.label}: arm ${arm.name}, ${request}, repo ${repo.dir}, logs ${repo.logs}\n`)
  // A run holds its whole budget in the ledger while it runs, so runs started side by side cannot pass the limit together; its end replaces this entry.
  appendFileSync(LEDGER, `${JSON.stringify({ label: options.label, arm: arm.name, request, usd: Number(BUDGET_USD), at: new Date().toISOString(), kind: 'reserved while the run runs' })}\n`)
  const run = await runSession({ args, cwd: repo.dir, env: child.env, db: repo.db, logs: repo.logs, stop: options.stop })
  const saved: Json = { ...facts, run, home_store_after: `${mtimeLine(home)}; ${mtimeLine(`${home}-wal`)}` }
  writeFileSync(join(repo.logs, 'run.json'), `${JSON.stringify(saved, null, 2)}\n`)
  return finish(saved, isSmoke ? null : results)
}

/** Collects a finished run, runs its acceptance script, writes the ledger and, for a matrix run, its results folder. */
function finish(saved: Json, results: string | null): number {
  const run = isRecord(saved['run']) ? saved['run'] : {}
  const repo = textOf(saved['repo'])
  const logs = textOf(saved['logs'])
  const request = textOf(saved['request'])
  const rex = textOf(isRecord(saved['binary']) ? saved['binary']['path'] : '')
  const collected = collect({ repo, logs, rex, startCommit: textOf(saved['start_commit']), startedAt: typeof run['startedAt'] === 'string' ? run['startedAt'] : null, endedAt: typeof run['endedAt'] === 'string' ? run['endedAt'] : null })
  const job = isRecord(collected.fields['job']) ? textOf(collected.fields['job']['id']) : ''
  const diff = isRecord(collected.fields['diff']) ? collected.fields['diff'] : {}
  const head = typeof diff['head'] === 'string' && diff['head'] !== 'absent' ? diff['head'] : null
  const usd = spendOf(collected.fields)
  const homeCheck = homeJobCount(homeStore(), job)
  writeFileSync(join(logs, 'collect.json'), `${JSON.stringify(collected.fields, null, 2)}\n`)
  writeFileSync(join(logs, 'diff.patch'), collected.patch)
  const isSmoke = results === null
  const acceptance = !isSmoke && isRequestId(request) && head !== null ? accept(request, { kind: 'git', repo, ref: head }) : null
  const acceptanceLines = acceptance === null ? [`acceptance: not run (${isSmoke ? 'smoke run' : 'no job branch in the temp repo'})`] : acceptanceText(acceptance).split('\n')
  const label = textOf(saved['label'])
  if (lastPerRun().find(entry => entry.label === label)?.usd !== Number(usd.toFixed(4))) {
    appendFileSync(LEDGER, `${JSON.stringify({ label, arm: saved['arm'], request, usd: Number(usd.toFixed(4)), at: new Date().toISOString(), kind: saved['kind'] })}\n`)
  }
  const lines = [
    `run ${label}: ending ${textOf(run['ending'])}, exit ${textOf(run['exit'])}, job ${job || 'none'}`,
    `reached planned: ${textOf(collected.fields['reached_planned'])}; closed delivered: ${textOf(collected.fields['closed_delivered'])}`,
    `spend of this run: ${usd.toFixed(2)} USD (max of the result record and the store); ledger total now ${spentSoFar().toFixed(2)} USD`,
    `home store: before ${textOf(saved['home_store_before'])}; after ${textOf(saved['home_store_after'])}; ${homeCheck}`,
    `raw library calls in the transcript: ${textOf(collected.fields['raw_library_calls'])}`,
    ...acceptanceLines,
  ]
  if (results !== null) {
    mkdirSync(results, { recursive: true })
    writeFileSync(join(results, 'run.json'), `${JSON.stringify({ ...saved, home_check: homeCheck, spend_usd: Number(usd.toFixed(4)) }, null, 2)}\n`)
    writeFileSync(join(results, 'collect.json'), `${JSON.stringify(collected.fields, null, 2)}\n`)
    writeFileSync(join(results, 'diff.patch'), collected.patch)
    writeFileSync(join(results, 'acceptance.txt'), `${acceptanceLines.join('\n')}\n`)
    writeFileSync(join(results, 'acceptance.json'), `${JSON.stringify(acceptance ?? { not_run: acceptanceLines[0] }, null, 2)}\n`)
    lines.push(`results: ${results}`)
  }
  process.stdout.write(`${lines.join('\n')}\n`)
  return acceptance === null || acceptance.failed > 0 ? 1 : 0
}

/** Collects a finished run again from its saved run.json, by its results label or its logs folder. */
function collectAgain(target: string): number {
  const logs = existsSync(join(RESULTS_DIR, target, 'run.json')) ? textOf(jsonRecord(join(RESULTS_DIR, target, 'run.json'))['logs']) : target
  const saved = jsonRecord(join(logs, 'run.json'))
  return finish(saved, saved['kind'] === 'smoke, stopped at planned' ? null : join(RESULTS_DIR, textOf(saved['label'])))
}

function jsonRecord(file: string): Json {
  const parsed = jsonOf(readFileSync(file, 'utf8'))
  if (!isRecord(parsed)) throw new Error(`${file} holds no JSON object`)
  return parsed
}

function budgetLines(): readonly string[] {
  const results = existsSync(RESULTS_DIR) ? readdirSync(RESULTS_DIR).filter(name => existsSync(join(RESULTS_DIR, name, 'run.json'))) : []
  return [`ledger ${LEDGER}:`, ...lastPerRun().map(entry => `  ${entry.label} arm ${entry.arm} ${entry.request} ${entry.kind}: ${entry.usd.toFixed(2)} USD at ${entry.at}`), `total ${spentSoFar().toFixed(2)} USD of ${String(DEFAULT_LIMIT_USD)}; results folders: ${results.join(', ') || 'none'}`]
}

/** Files of the start commit that `rex init` wrote, not the fixture: a stored diff of them cannot apply to the fixture alone, and none of them takes part in the build. */
const SET_UP_FILES = ['AGENTS.md', '.gitignore', '.pre-commit-config.yaml', '.rex/*', '.claude/*']

/**
 * The gate repeat over stored results: rebuilds each result from the fixture
 * and its stored diff outside every repo, runs the frozen acceptance of its
 * request on it, and compares the counts with the stored ones.
 */
function acceptStored(labels: readonly string[]): number {
  let differ = 0
  for (const label of labels) {
    const saved = jsonRecord(join(RESULTS_DIR, label, 'run.json'))
    const request = textOf(saved['request'])
    const stored = jsonRecord(join(RESULTS_DIR, label, 'acceptance.json'))
    if (!isRequestId(request)) throw new Error(`${label} has request ${request}, expected R1 or R2`)
    mkdirSync(join(TEMP_ROOT, 'restore'), { recursive: true })
    const dir = mkdtempSync(join(TEMP_ROOT, 'restore', `${label}-`))
    writeFixture(dir)
    const patch = join(RESULTS_DIR, label, 'diff.patch')
    if (readFileSync(patch, 'utf8').trim() !== '') {
      mustRun('git', ['apply', '--whitespace=nowarn', ...SET_UP_FILES.map(path => `--exclude=${path}`), patch], dir, process.env)
    }
    const again = accept(request, { kind: 'dir', dir })
    const storedText = stored['total'] === undefined ? `not run (${textOf(stored['not_run'])})` : `${textOf(stored['passed'])}/${textOf(stored['total'])}`
    const isSame = stored['passed'] === again.passed && stored['total'] === again.total
    differ += isSame ? 0 : 1
    process.stdout.write(`${label} (${request}): stored ${storedText}; again on ${dir}: ${String(again.passed)}/${String(again.total)}; ${isSame ? 'same' : 'DIFFERENT'}\n`)
  }
  return differ === 0 ? 0 : 1
}

function optionValue(args: readonly string[], name: string): string | undefined {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}

async function main(args: readonly string[]): Promise<number> {
  const [command, ...rest] = args
  if (command === 'setup') {
    const names = rest.length === 0 ? [...ARM_NAMES] : rest.filter(isArmName)
    for (const name of names) {
      process.stdout.write(`${(await setupLines(ARMS[name])).join('\n')}\n\n`)
    }
    return 0
  }
  if (command === 'run') {
    const [armName, request] = rest
    const label = optionValue(rest, '--label')
    const limit = Number(optionValue(rest, '--limit-usd') ?? DEFAULT_LIMIT_USD)
    if (armName === undefined || !isArmName(armName) || request === undefined || !isRequestId(request) || label === undefined || !/^[A-Za-z0-9-]+$/.test(label) || !Number.isFinite(limit)) {
      process.stdout.write(`usage: node run.ts run <A|B|C> <R1|R2> --label <letters, digits, dashes> [--stop-at-planned] [--limit-usd <usd>], got ${args.join(' ')}\n`)
      return 2
    }
    return runOne(ARMS[armName], request, { label, stop: rest.includes('--stop-at-planned') ? 'at-planned' : 'at-end', limitUsd: limit })
  }
  if (command === 'collect' && rest[0] !== undefined) {
    return collectAgain(rest[0])
  }
  if (command === 'collect-store' && (rest.length === 3 || rest.length === 4)) {
    const [repo, logs, startCommit, rex] = rest
    if (repo === undefined || logs === undefined || startCommit === undefined) return 2
    const collected = collect({ repo, logs, startCommit, startedAt: null, endedAt: null, rex: rex ?? binaryPath(BRANCH_COMMIT) })
    process.stdout.write(`${JSON.stringify(collected.fields, null, 2)}\ndiff.patch: ${String(collected.patch.length)} bytes\n`)
    return 0
  }
  if (command === 'accept-stored') {
    const labels = rest.length > 0 ? rest : existsSync(RESULTS_DIR) ? readdirSync(RESULTS_DIR).filter(name => existsSync(join(RESULTS_DIR, name, 'acceptance.json'))).sort() : []
    return acceptStored(labels)
  }
  if (command === 'budget') {
    process.stdout.write(`${budgetLines().join('\n')}\n`)
    return 0
  }
  process.stdout.write(`usage: node run.ts setup [A|B|C ...] | run <A|B|C> <R1|R2> --label <label> [--stop-at-planned] [--limit-usd <usd>] | collect <label|logs dir> | collect-store <repo> <logs> <start commit> [rex binary] | accept-stored [label ...] | budget; got ${args.join(' ') || 'nothing'}\n`)
  return 2
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  process.stdout.write(`the runner failed: ${errorText(error)}\n`)
  process.exitCode = 2
}
