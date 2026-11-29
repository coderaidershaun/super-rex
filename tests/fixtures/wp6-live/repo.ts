// Makes the temp Git repo and store of one run, set up as a person sets a repo up, and reads that store back without writing to it.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncResult } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BASE_REX, MANIFESTS, MARKER_ENV, REX_BIN, REX_DIR, STORE_WAIT_MS, isRecord, jsonOf, listOf } from './proof.ts'
import type { Json, Mode, Repo } from './proof.ts'

/** The environment of a nested session: this build first on PATH, the run's marker, and none of the variables that tie a process to the session that runs this runner or name a store. */
function sessionEnv(marker: string): Readonly<Record<string, string | undefined>> {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('CLAUDE') && !key.startsWith('REX_'))
  return { ...Object.fromEntries(kept), PATH: `${REX_DIR}:${process.env['PATH'] ?? ''}`, [MARKER_ENV]: marker }
}

export function runText(command: string, args: readonly string[], cwd: string, env: Readonly<Record<string, string | undefined>>): SpawnSyncResult {
  return spawnSync(command, args, { encoding: 'utf8', timeout: 120_000, cwd, env })
}

function cargoToml(marker: string): string {
  return ['[package]', 'name = "matching-engine"', 'version = "0.1.0"', 'edition = "2021"', '', '[dependencies]', 'crossbeam-channel = "0.5"', `wp6-dep-${marker} = "0.1"`, ''].join('\n')
}

const LIB_RS = '// The order book of a small matching engine.\npub fn match_orders() {}\n'
const README = ['# Matching engine', '', '```mermaid', 'flowchart LR', '  Order --> Book --> Trade', '```', ''].join('\n')

/** The two repo facts as section 9.10 of the spec says the mod reads them: tracked files at the root plus each tracked manifest, and the dependency names of each Cargo.toml. */
function expectedFacts(dir: string, env: Readonly<Record<string, string | undefined>>): { readonly has: readonly string[]; readonly dependencies: readonly string[] } {
  const tracked = runText('git', ['-C', dir, 'ls-files', '-z'], dir, env).stdout.split('\0').filter(path => path !== '')
  const has = [...new Set(tracked.filter(path => !path.includes('/') || MANIFESTS.has(path.slice(path.lastIndexOf('/') + 1))))].sort()
  const dependencies: string[] = []
  let isInDependencies = false
  for (const raw of readFileSync(join(dir, 'Cargo.toml'), 'utf8').split('\n')) {
    const line = raw.trim()
    if (line.startsWith('[')) {
      isInDependencies = line === '[dependencies]'
      continue
    }
    const name = /^([A-Za-z0-9_-]+)\s*=/.exec(line)?.[1]
    if (isInDependencies && name !== undefined) {
      dependencies.push(name)
    }
  }
  return { has, dependencies: [...new Set(dependencies)].sort() }
}

/**
 * A new temp Git repo, set up with `rex init --with-storage` as a person sets
 * one up. The project settings turn the plugin on only while `rex init` runs,
 * so it starts no `claude plugin` command; they are removed before the session,
 * so the session loads no installed super-rex beside this checkout's plugin.
 */
export function newRepo(mode: Mode): Repo {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `wp6-live-${mode}-`)))
  const logs = `${dir}-logs`
  mkdirSync(logs, { recursive: true })
  const marker = randomUUID()
  const env = sessionEnv(marker)
  const setup: string[] = []
  writeFileSync(join(dir, 'Cargo.toml'), cargoToml(marker))
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src', 'lib.rs'), LIB_RS)
  writeFileSync(join(dir, 'README.md'), README)
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'wp6 live'], ['config', 'user.email', 'wp6-live@example.invalid']]) {
    runText('git', ['-C', dir, ...args], dir, env)
  }
  const projectSettings = join(dir, '.claude', 'settings.json')
  mkdirSync(join(dir, '.claude'), { recursive: true })
  writeFileSync(projectSettings, '{ "enabledPlugins": { "super-rex@super-rex": true } }\n')
  const storeMaker = existsSync(BASE_REX) ? BASE_REX : REX_BIN
  const version = runText(storeMaker, ['--version'], dir, env).stdout.trim()
  const init = runText(storeMaker, ['init', '--with-storage'], dir, env)
  setup.push(`store made by: ${storeMaker} (${version}) init --with-storage, exit ${String(init.status)}`, ...init.stdout.trim().split('\n').map(line => `  ${line}`))
  if (init.stderr.trim() !== '') {
    setup.push(...init.stderr.trim().split('\n').map(line => `  stderr: ${line}`))
  }
  unlinkSync(projectSettings)
  runText('git', ['-C', dir, 'add', '-A'], dir, env)
  // The repo's own pre-commit hooks, which rex init installed, would only slow this set-up commit down.
  const commit = runText('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'chore: set up the wp6 live repo'], dir, env)
  setup.push(`set-up commit: exit ${String(commit.status)}${commit.stderr.trim() === '' ? '' : ` ${commit.stderr.trim()}`}`)
  setup.push(`.rex/config.json: ${readFileSync(join(dir, '.rex', 'config.json'), 'utf8').replace(/\s+/g, ' ').trim()}`)
  const facts = expectedFacts(dir, env)
  return { dir, db: join(dir, '.rex', 'rex.db'), logs, marker, env, storeMaker: `${storeMaker} (${version})`, setup, expectedHas: facts.has, expectedDependencies: facts.dependencies }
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

export function storeText(db: string, command: string): string {
  const run = spawnSync('sqlite3', ['-readonly', `file:${db}?immutable=1`, command], { encoding: 'utf8', timeout: 10_000 })
  return run.status === 0 ? run.stdout.trim() : `sqlite3 exit ${String(run.status)}: ${run.stderr.trim()}`
}

export function rowsOrNone(rows: readonly Json[] | string): readonly Json[] {
  return typeof rows === 'string' ? [] : rows
}

export function tableNames(db: string): readonly string[] {
  return rowsOrNone(storeRows(db, "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name")).map(row => String(row['name']))
}

export function rowLines(label: string, rows: readonly Json[] | string): readonly string[] {
  if (typeof rows === 'string') {
    return [`${label}: ${rows}`]
  }
  return rows.length === 0 ? [`${label}: no rows`] : rows.map(row => `${label}: ${JSON.stringify(row)}`)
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

export function count(db: string, table: string): number | string {
  const rows = storeRows(db, `SELECT count(*) AS n FROM ${table}`)
  return typeof rows === 'string' ? rows : Number(rows[0]?.['n'] ?? 0)
}

export function storeEvidence(repo: Repo): readonly string[] {
  return [
    ...rowLines('job', storeRows(repo.db, 'SELECT id, status, origin, merge_agreed, merge_source, work_type, size, consequence, languages, repo, outcome FROM job')),
    ...rowLines('job_library', storeRows(repo.db, 'SELECT * FROM job_library')),
    ...rowLines('sub_agent_run', storeRows(repo.db, 'SELECT agent_id, parent_agent_id, depth, role, agent_type, assembled, lint, output_file FROM sub_agent_run ORDER BY id')),
    ...rowLines('search_call', storeRows(repo.db, 'SELECT * FROM search_call')),
    ...rowLines('search_library', storeRows(repo.db, 'SELECT * FROM search_library')),
    ...rowLines('search_request', storeRows(repo.db, 'SELECT * FROM search_request')),
    ...rowLines('search_evidence', storeRows(repo.db, 'SELECT * FROM search_evidence ORDER BY request_id, n')),
    ...rowLines('search_candidate', storeRows(repo.db, 'SELECT * FROM search_candidate ORDER BY request_id, rank')),
    ...rowLines('search_dropped', storeRows(repo.db, 'SELECT * FROM search_dropped')),
    ...rowLines('ingest_event kinds', storeRows(repo.db, 'SELECT kind, count(*) AS n FROM ingest_event GROUP BY kind ORDER BY kind')),
    ...rowLines('meta', storeRows(repo.db, 'SELECT key, value FROM meta ORDER BY key')),
  ]
}
