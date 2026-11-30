// Makes the temp Git repo and store of one run, set up as a person sets a repo up, and reads that store and the repo's skill cache back without writing to either.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncResult } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BASE_REX, MARKER_ENV, REX_BIN, REX_DIR, SKILL_CAP, STORE_WAIT_MS, TEMP_ROOT, isRecord, jsonOf, listOf } from './proof.ts'
import type { Json, Repo } from './proof.ts'

/** The environment of a nested session: this build first on PATH, the run's marker, the cap of the session, and none of the variables that tie a process to the session that runs this runner or name a store. */
function sessionEnv(marker: string): Readonly<Record<string, string | undefined>> {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('CLAUDE') && !key.startsWith('REX_'))
  return { ...Object.fromEntries(kept), PATH: `${REX_DIR}:${process.env['PATH'] ?? ''}`, [MARKER_ENV]: marker, REX_SKILL_CAP: SKILL_CAP }
}

export function runText(command: string, args: readonly string[], cwd: string, env: Readonly<Record<string, string | undefined>>): SpawnSyncResult {
  return spawnSync(command, args, { encoding: 'utf8', timeout: 120_000, cwd, env })
}

function cargoToml(marker: string): string {
  return ['[package]', 'name = "mid-price"', 'version = "0.1.0"', 'edition = "2021"', '', '[dependencies]', `wp7-dep-${marker} = "0.1"`, ''].join('\n')
}

const LIB_RS = '// Prices of a small order book, read from the text a person types.\npub fn best_bid() -> u64 {\n    0\n}\n'
const README = '# Mid price\n\nA small crate that reads a bid and an ask from text.\n'

/** The `REX_` variables that the nested session gets, so a reader sees that no store is named. */
export function rexVariables(repo: Repo): string {
  const names = Object.entries(repo.env).filter(([key]) => key.startsWith('REX_'))
  const store = repo.env['REX_STORE']
  return `${names.map(([key, value]) => `${key}=${String(value)}`).join(' ')}; REX_STORE ${store === undefined ? 'unset' : `= ${store}`}`
}

/**
 * A new temp Git repo below the allowed temp root, set up with
 * `rex init --with-storage` as a person sets one up. The project settings
 * turn the plugin on only while `rex init` runs, so it starts no
 * `claude plugin` command; they are removed before the session, so the
 * session loads no installed super-rex beside this checkout's plugin.
 */
export function newRepo(): Repo {
  const dir = realpathSync(mkdtempSync(join(TEMP_ROOT, 'wp7-live-job-')))
  const logs = `${dir}-logs`
  mkdirSync(logs, { recursive: true })
  const marker = randomUUID()
  const env = sessionEnv(marker)
  const setup: string[] = []
  writeFileSync(join(dir, 'Cargo.toml'), cargoToml(marker))
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'lib.rs'), LIB_RS)
  writeFileSync(join(dir, 'README.md'), README)
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'wp7 live'], ['config', 'user.email', 'wp7-live@example.invalid']]) {
    runText('git', ['-C', dir, ...args], dir, env)
  }
  const projectSettings = join(dir, '.claude', 'settings.json')
  mkdirSync(join(dir, '.claude'), { recursive: true })
  writeFileSync(projectSettings, '{ "enabledPlugins": { "super-rex@super-rex": true } }\n')
  const storeMaker = existsSync(BASE_REX) ? BASE_REX : REX_BIN
  const version = runText(storeMaker, ['--version'], dir, env).stdout.trim()
  const init = runText(storeMaker, ['init', '--with-storage'], dir, env)
  setup.push(`store made by: (cd ${dir} && ${storeMaker} init --with-storage), ${version}, REX_STORE unset, exit ${String(init.status)}`, ...init.stdout.trim().split('\n').map(line => `  ${line}`))
  if (init.stderr.trim() !== '') {
    setup.push(...init.stderr.trim().split('\n').map(line => `  stderr: ${line}`))
  }
  unlinkSync(projectSettings)
  runText('git', ['-C', dir, 'add', '-A'], dir, env)
  // The repo's own pre-commit hooks, which rex init installed, would only slow this set-up commit down.
  const commit = runText('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'chore: set up the wp7 live repo'], dir, env)
  setup.push(`set-up commit: exit ${String(commit.status)}${commit.stderr.trim() === '' ? '' : ` ${commit.stderr.trim()}`}`)
  setup.push(`.rex/config.json: ${readFileSync(join(dir, '.rex', 'config.json'), 'utf8').replace(/\s+/g, ' ').trim()}`)
  return { dir, db: join(dir, '.rex', 'rex.db'), logs, marker, env, setup }
}

/** The command line of one read of the store, as the report quotes it, so each quoted row names the store it came from. */
export function readCommand(db: string, sql: string): string {
  return `sqlite3 -readonly -json 'file:${db}?immutable=1' "${sql}"`
}

/** Rows of the store as JSON. The open is read-only and immutable, so the read cannot write the store; the runner reads only after every rex process of the session has ended. */
export function storeRows(db: string, sql: string): readonly Json[] | string {
  const run = spawnSync('sqlite3', ['-readonly', '-json', `file:${db}?immutable=1`, sql], { encoding: 'utf8', timeout: 10_000 })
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

export function tableNames(db: string): readonly string[] {
  return rowsOrNone(storeRows(db, "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")).map(row => String(row['name']))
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

export function count(db: string, table: string): number | string {
  const rows = storeRows(db, `SELECT count(*) AS n FROM ${table}`)
  return typeof rows === 'string' ? rows : Number(rows[0]?.['n'] ?? 0)
}

/** Waits until the store holds what the session's last batch should have brought, or the wait ends. */
export async function waitForStore(db: string, isReady: () => boolean): Promise<string> {
  const started = Date.now()
  while (Date.now() - started < STORE_WAIT_MS) {
    const isQuiet = !existsSync(`${db}-journal`) && !existsSync(`${db}-wal`)
    if (isQuiet && isReady()) {
      return `the store was ready ${String(Date.now() - started)} ms after the session ended; no journal or WAL file beside it`
    }
    await new Promise<void>(settle => {
      setTimeout(settle, 1_000)
    })
  }
  return `the store was not ready after ${String(STORE_WAIT_MS)} ms; journal ${String(existsSync(`${db}-journal`))}, WAL ${String(existsSync(`${db}-wal`))}`
}

export type CacheFile = { readonly name: string; readonly bytesHash: string }

/** Each file of `<repo>/.rex/cache/skills/` with the SHA-256 of its bytes, which must equal its name (contract S8). */
export function cacheFiles(repo: Repo): readonly CacheFile[] {
  const folder = join(repo.dir, '.rex', 'cache', 'skills')
  if (!existsSync(folder)) {
    return []
  }
  return readdirSync(folder)
    .sort()
    .map(name => ({ name, bytesHash: createHash('sha256').update(readFileSync(join(folder, name))).digest('hex') }))
}

export function cacheIgnore(repo: Repo): string {
  const path = join(repo.dir, '.rex', 'cache', '.gitignore')
  return existsSync(path) ? JSON.stringify(readFileSync(path, 'utf8')) : 'missing'
}

export function gitStatus(repo: Repo): string {
  const run = runText('git', ['-C', repo.dir, 'status', '--porcelain'], repo.dir, repo.env)
  return run.stdout.trim() === '' ? '(clean)' : run.stdout.trim().replace(/\n/g, ' | ')
}
