// Makes the temp Git repo and store of one run, set up as a person sets a repo up, and reads that store back without writing to it.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncResult } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { REX_BIN, REX_DIR, TEMP_ROOT, WORKTREE, isRecord, jsonOf, listOf } from './proof.ts'
import type { CapMode, Json } from './proof.ts'

export type Repo = {
  readonly mode: CapMode
  readonly dir: string
  readonly db: string
  /** The runner's own files of the run, beside the repo, so they are not changes in the repo that the job sees. */
  readonly logs: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly setup: readonly string[]
}

/** Kept because it is a setting of the person's own sessions, and names no job, tree, agent or session. */
const KEPT_CLAUDE_KEYS = new Set(['CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS'])

/**
 * The environment of a nested session: this build first on PATH, and none of
 * the variables that tie a process to the session that runs this runner or
 * name a store. Run 2 alone sets the cap of the session.
 */
export function sessionEnv(mode: CapMode): Readonly<Record<string, string | undefined>> {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('REX_') && (!key.startsWith('CLAUDE') || KEPT_CLAUDE_KEYS.has(key)))
  const cap = mode === 'session' ? { REX_SKILL_CAP: '3' } : {}
  return { ...Object.fromEntries(kept), PATH: `${REX_DIR}:${process.env['PATH'] ?? ''}`, ...cap }
}

export function runText(command: string, args: readonly string[], cwd: string, env: Readonly<Record<string, string | undefined>>): SpawnSyncResult {
  return spawnSync(command, args, { encoding: 'utf8', timeout: 120_000, cwd, env })
}

const CARGO_TOML = ['[package]', 'name = "percent"', 'version = "0.1.0"', 'edition = "2021"', '', '[dependencies]', ''].join('\n')
const LIB_RS = '// Small helpers for percentages shown to a person.\npub fn ratio_percent(part: u32, whole: u32) -> u32 {\n    if whole == 0 {\n        return 0;\n    }\n    part * 100 / whole\n}\n'
const README = '# Percent\n\nA small crate of percentage helpers.\n'

/** The variables of the session environment that start with `REX_` or `CLAUDE`, so a reader sees what ties it to this job: nothing. */
export function tiedVariables(repo: Repo): string {
  const names = Object.keys(repo.env).filter(key => key.startsWith('REX_') || key.startsWith('CLAUDE')).sort()
  return names.length === 0 ? 'none' : names.map(key => `${key}=${String(repo.env[key])}`).join(' ')
}

/**
 * A new temp Git repo below the temp root, set up with `rex init` of this
 * build as a person sets one up. A project setting that turns the plugin on
 * lives only while `rex init` runs, so init installs no released plugin, and
 * the session loads only this checkout's plugin.
 */
export function newRepo(mode: CapMode): Repo {
  const dir = realpathSync(mkdtempSync(join(TEMP_ROOT, `wp8-live-${mode}-`)))
  const logs = `${dir}-logs`
  mkdirSync(logs, { recursive: true })
  const env = sessionEnv(mode)
  const setup: string[] = []
  writeFileSync(join(dir, 'Cargo.toml'), CARGO_TOML)
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'lib.rs'), LIB_RS)
  writeFileSync(join(dir, 'README.md'), README)
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'wp8 live'], ['config', 'user.email', 'wp8-live@example.invalid']]) {
    runText('git', ['-C', dir, ...args], dir, env)
  }
  const projectSettings = join(dir, '.claude', 'settings.json')
  mkdirSync(join(dir, '.claude'), { recursive: true })
  writeFileSync(projectSettings, '{ "enabledPlugins": { "super-rex@super-rex": true } }\n')
  const version = runText(REX_BIN, ['--version'], dir, env).stdout.trim()
  const init = runText(REX_BIN, ['init', '--with-storage'], dir, env)
  setup.push(`store made by: (cd ${dir} && ${REX_BIN} init --with-storage), ${version}, exit ${String(init.status)}`, ...init.stdout.trim().split('\n').map(line => `  ${line}`))
  if (init.stderr.trim() !== '') {
    setup.push(...init.stderr.trim().split('\n').map(line => `  stderr: ${line}`))
  }
  unlinkSync(projectSettings)
  runText('git', ['-C', dir, 'add', '-A'], dir, env)
  // The pre-commit hooks that rex init installed would only slow this set-up commit down.
  const commit = runText('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'chore: set up the wp8 live repo'], dir, env)
  setup.push(`set-up commit: exit ${String(commit.status)}${commit.stderr.trim() === '' ? '' : ` ${commit.stderr.trim()}`}`)
  setup.push(`.rex/config.json: ${readFileSync(join(dir, '.rex', 'config.json'), 'utf8').replace(/\s+/g, ' ').trim()}`)
  return { mode, dir, db: join(dir, '.rex', 'rex.db'), logs, env, setup }
}

/** The command line of one read of the store, as the report quotes it. */
export function readCommand(db: string, sql: string): string {
  return `sqlite3 -cmd 'PRAGMA query_only=ON' -json ${db} "${sql}"`
}

/**
 * Rows of the store as JSON. The store is in WAL mode and the session may
 * still write it, so the read opens it normally to see the WAL, with
 * query_only on so the read cannot write.
 */
export function storeRows(db: string, sql: string): readonly Json[] | string {
  const run = spawnSync('sqlite3', ['-cmd', 'PRAGMA query_only=ON', '-cmd', '.timeout 5000', '-json', db, sql], { encoding: 'utf8', timeout: 15_000 })
  if (run.status !== 0) {
    return `sqlite3 exit ${String(run.status)}: ${run.stderr.trim()}`
  }
  if (run.stdout.trim() === '') {
    return []
  }
  return listOf(jsonOf(run.stdout)).filter(isRecord)
}

export function rowsOrNone(rows: readonly Json[] | string): readonly Json[] {
  return typeof rows === 'string' ? [] : rows
}

/** The rows of one query with the command that read them, ready to quote. */
export function quotedRows(db: string, label: string, sql: string): readonly string[] {
  const rows = storeRows(db, sql)
  const head = `${label}: ${readCommand(db, sql)}`
  if (typeof rows === 'string') {
    return [head, `  ${rows}`]
  }
  return rows.length === 0 ? [head, '  no rows'] : [head, ...rows.map(row => `  ${JSON.stringify(row)}`)]
}

/** `rex job show` of this build against the temp store, with its command, ready to quote. */
export function jobShow(repo: Repo, jobId: string): readonly string[] {
  const store = join(repo.dir, '.rex')
  const run = runText(REX_BIN, ['job', 'show', jobId], repo.dir, { ...repo.env, REX_STORE: store })
  return [`(cd ${repo.dir} && REX_STORE=${store} ${REX_BIN} job show ${jobId}), exit ${String(run.status)}:`, ...`${run.stdout}${run.stderr}`.trim().split('\n').map(line => `  ${line}`)]
}

/** The store of the main checkout of this repo, which the runs must not write. */
export function homeStore(): string {
  const common = runText('git', ['-C', WORKTREE, 'rev-parse', '--path-format=absolute', '--git-common-dir'], WORKTREE, process.env).stdout.trim()
  return join(common, '..', '.rex', 'rex.db')
}

export function mtimeLine(path: string): string {
  return `stat -f '%Sm %m %z' ${path}: ${spawnSync('stat', ['-f', '%Sm %m %z', path], { encoding: 'utf8', timeout: 5_000 }).stdout.trim()}`
}
