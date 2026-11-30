// Makes the temp folders of one run: the job's Git repo with its store, the config of contract 7.1 and a fork in .rex/skills, and beside it a second skill library in a repo of its own and a pinned library whose version moved.
// It also reads that store and the repo's skill cache back, without writing to either.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncResult } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ADDED_FILE, BASE_REX, FIXTURE_DIR, MARKER_ENV, REX_BIN, REX_DIR, STORE_WAIT_MS, TEMP_ROOT, WORKTREE, at, isRecord, jsonOf, listOf } from './proof.ts'
import type { Json, Layout } from './proof.ts'

/** The environment of a nested session: this build first on PATH and the run's marker, with none of the variables that tie a process to the session that runs this runner or name a store. */
function sessionEnv(marker: string): Readonly<Record<string, string | undefined>> {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('CLAUDE') && !key.startsWith('REX_'))
  return { ...Object.fromEntries(kept), PATH: `${REX_DIR}:${process.env['PATH'] ?? ''}`, [MARKER_ENV]: marker }
}

export function runText(command: string, args: readonly string[], cwd: string, env: Readonly<Record<string, string | undefined>>, input?: string): SpawnSyncResult {
  return spawnSync(command, args, { encoding: 'utf8', timeout: 120_000, cwd, env, ...(input === undefined ? {} : { input }) })
}

const CARGO_TOML = ['[package]', 'name = "mid-price"', 'version = "0.1.0"', 'edition = "2021"', '', '[dependencies]', ''].join('\n')
const LIB_RS = '// Prices of a small order book, read from the text a person types.\npub fn best_bid() -> u64 {\n    0\n}\n'
const README = '# Mid price\n\nA small crate that reads a bid and an ask from text.\n'

function commitAll(dir: string, message: string, env: Readonly<Record<string, string | undefined>>): string {
  runText('git', ['-C', dir, 'add', '-A'], dir, env)
  // The repo's own pre-commit hooks, which rex init installed, would only slow a set-up commit down.
  const commit = runText('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', message], dir, env)
  return `exit ${String(commit.status)}${commit.stderr.trim() === '' ? '' : ` ${commit.stderr.trim()}`}`
}

function gitInit(dir: string, env: Readonly<Record<string, string | undefined>>): void {
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'wp9 live'], ['config', 'user.email', 'wp9-live@example.invalid']]) {
    runText('git', ['-C', dir, ...args], dir, env)
  }
}

/** The version that `head` of `rex skills serve` answers for a folder, as the mod will see it, so the report shows each library's version before the session. */
function headVersion(folder: string, env: Readonly<Record<string, string | undefined>>): string {
  const lines = ['{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"wp9-live","version":"1"}}}', '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"head","arguments":{}}}']
  const run = runText(REX_BIN, ['skills', 'serve', '--library', folder], folder, env, `${lines.join('\n')}\n`)
  const answer = run.stdout.split('\n').map(jsonOf).find(line => at(line, 'id') === 2)
  const text = at(answer, 'result', 'content', 0, 'text')
  return typeof text === 'string' ? String(at(jsonOf(text), 'version')) : `no head answer (exit ${String(run.status)}: ${run.stderr.trim()})`
}

/** The job's repo, set up with `rex init --with-storage` as a person sets one up, then given the config of contract 7.1 and a fork of rex-code-tdd. */
function makeRepo(repo: string, env: Readonly<Record<string, string | undefined>>, setup: string[]): void {
  mkdirSync(join(repo, 'src'), { recursive: true })
  writeFileSync(join(repo, 'Cargo.toml'), CARGO_TOML)
  writeFileSync(join(repo, 'src', 'lib.rs'), LIB_RS)
  writeFileSync(join(repo, 'README.md'), README)
  gitInit(repo, env)
  // The project settings turn the plugin on only while rex init runs, so it starts no claude plugin command; they go before the session, so the session loads no installed super-rex beside this checkout's plugin.
  const projectSettings = join(repo, '.claude', 'settings.json')
  mkdirSync(join(repo, '.claude'), { recursive: true })
  writeFileSync(projectSettings, '{ "enabledPlugins": { "super-rex@super-rex": true } }\n')
  const storeMaker = existsSync(BASE_REX) ? BASE_REX : REX_BIN
  const version = runText(storeMaker, ['--version'], repo, env).stdout.trim()
  const init = runText(storeMaker, ['init', '--with-storage'], repo, env)
  setup.push(`store made by: (cd ${repo} && ${storeMaker} init --with-storage), ${version}, REX_STORE unset, exit ${String(init.status)}`, ...init.stdout.trim().split('\n').map(line => `  ${line}`))
  if (init.stderr.trim() !== '') {
    setup.push(...init.stderr.trim().split('\n').map(line => `  stderr: ${line}`))
  }
  unlinkSync(projectSettings)
  cpSync(join(FIXTURE_DIR, 'config.json'), join(repo, '.rex', 'config.json'), { recursive: true })
  const fork = join(repo, '.rex', 'skills', 'rex-code-tdd')
  mkdirSync(fork, { recursive: true })
  cpSync(join(WORKTREE, 'tests', 'fixtures', 'skills-local', 'rex-code-tdd', 'SKILL.md'), join(fork, 'SKILL.md'), { recursive: true })
  setup.push(`set-up commit of the repo: ${commitAll(repo, 'chore: set up the wp9 live repo', env)}`)
  const config = readFileSync(join(repo, '.rex', 'config.json'))
  setup.push(`.rex/config.json: tests/fixtures/wp9-live/config.json byte for byte, sha256 ${createHash('sha256').update(config).digest('hex')}, ${String(config.length)} bytes`)
  setup.push(`fork: .rex/skills/rex-code-tdd/SKILL.md, a copy of tests/fixtures/skills-local/rex-code-tdd/SKILL.md, sha256 ${createHash('sha256').update(readFileSync(join(fork, 'SKILL.md'))).digest('hex')}`)
}

/** The folders of one run below the allowed temp root: repo, second-library and reviewed-library side by side, so the config's `../second-library` and `../reviewed-library` find them. */
export function newLayout(): Layout {
  const root = realpathSync(mkdtempSync(join(TEMP_ROOT, 'wp9-live-')))
  const repo = join(root, 'repo')
  const second = join(root, 'second-library')
  const reviewed = join(root, 'reviewed-library')
  const logs = join(root, 'logs')
  mkdirSync(repo, { recursive: true })
  mkdirSync(logs, { recursive: true })
  const marker = randomUUID()
  const env = sessionEnv(marker)
  const setup: string[] = []
  makeRepo(repo, env, setup)
  cpSync(join(WORKTREE, 'tests', 'fixtures', 'skills-second'), second, { recursive: true })
  gitInit(second, env)
  setup.push(`second library: ${second}, a copy of tests/fixtures/skills-second in a Git repo of its own (commit ${commitAll(second, 'chore: the second library of the wp9 live run', env)}); head answers ${headVersion(second, env)}`)
  cpSync(join(FIXTURE_DIR, 'reviewed-library'), reviewed, { recursive: true })
  const pinned = headVersion(reviewed, env)
  writeFileSync(join(reviewed, ADDED_FILE.path), ADDED_FILE.text)
  setup.push(`reviewed library: ${reviewed}, a copy of tests/fixtures/wp9-live/reviewed-library, whose head answered ${pinned} before the runner added ${ADDED_FILE.path} and ${headVersion(reviewed, env)} after it`)
  setup.push(`a vocab folder beside the libraries: ${String(existsSync(join(root, 'vocab')))}`)
  return { root, repo, second, reviewed, db: join(repo, '.rex', 'rex.db'), logs, marker, env, setup }
}

/** The command line of one read of the store, as the report quotes it, so each quoted row names the store it came from. */
export function readCommand(db: string, sql: string): string {
  return `sqlite3 -readonly -json 'file:${db}?immutable=1' "${sql}"`
}

/** Rows of the store as JSON. The open is read-only and immutable, so the read cannot write the store; the runner reads only after the session has ended. */
export function storeRows(db: string, sql: string): readonly Json[] | string {
  const run = spawnSync('sqlite3', ['-readonly', '-json', `file:${db}?immutable=1`, sql], { encoding: 'utf8', timeout: 10_000 })
  if (run.status !== 0) {
    return `sqlite3 exit ${String(run.status)}: ${run.stderr.trim()}`
  }
  return run.stdout.trim() === '' ? [] : listOf(jsonOf(run.stdout)).filter(isRecord)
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

/** The SHA-256 of the bytes of one cache file of the repo, which must equal its name (contract S8 of WP7); null when the file is not there. */
export function cacheFileHash(layout: Layout, hex: string): string | null {
  const path = join(layout.repo, '.rex', 'cache', 'skills', hex)
  return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null
}
