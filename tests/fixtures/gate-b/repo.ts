// Makes the temp Git repo and store of one run from the fixture crate, set up with the arm's own binary as a person sets a repo up, and reads a store back without writing to it.
// The repo sits alone in its own folder below the temp root, with the run's logs in another folder, so nothing of the harness is beside it.
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { binaryPath, childEnv } from './arms.ts'
import type { Arm } from './arms.ts'
import { TEMP_ROOT, WORKTREE, isRecord, jsonOf, listOf, mustRun, runText } from './common.ts'
import type { Env, Json } from './common.ts'
import { writeFixture } from './fixture.ts'

export type Repo = {
  readonly id: string
  readonly dir: string
  readonly db: string
  readonly logs: string
  readonly env: Env
  readonly startCommit: string
  readonly startTree: string
  readonly setup: readonly string[]
}

/**
 * A new temp Git repo of the fixture crate, set up with `rex init
 * --with-storage` of the arm's binary. A project setting that turns the
 * plugin on lives only while `rex init` runs, so init installs no released
 * plugin. Arm A's overlay stays out of the start commit through
 * `.git/info/exclude`, so every arm starts from the same tree.
 */
export function newRepo(arm: Arm): Repo {
  mkdirSync(join(TEMP_ROOT, 'repos'), { recursive: true })
  const home = realpathSync(mkdtempSync(join(TEMP_ROOT, 'repos', 'run-')))
  const id = basename(home)
  const dir = join(home, 'repo')
  const logs = join(TEMP_ROOT, 'logs', id)
  mkdirSync(dir, { recursive: true })
  mkdirSync(logs, { recursive: true })
  const { env } = childEnv(arm)
  const setup: string[] = [`fixture files: ${writeFixture(dir).join(', ')}`]
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'Stockroom Dev'], ['config', 'user.email', 'dev@stockroom.invalid']]) {
    mustRun('git', ['-C', dir, ...args], dir, env)
  }
  const projectSettings = join(dir, '.claude', 'settings.json')
  mkdirSync(join(dir, '.claude'), { recursive: true })
  writeFileSync(projectSettings, '{ "enabledPlugins": { "super-rex@super-rex": true } }\n')
  const rex = binaryPath(arm.binaryCommit)
  const init = runText(rex, ['init', '--with-storage'], dir, env)
  setup.push(`store made by: (cd ${dir} && ${rex} init --with-storage), exit ${String(init.status)}`, ...`${init.stdout}${init.stderr}`.trim().split('\n').map(line => `  ${line}`))
  if (init.status !== 0) {
    throw new Error(`rex init --with-storage in ${dir} exited ${String(init.status)}: ${init.stderr.trim()}`)
  }
  unlinkSync(projectSettings)
  if (arm.overlay !== null) {
    writeFileSync(join(dir, '.rex', 'assign.json'), arm.overlay)
    appendFileSync(join(dir, '.git', 'info', 'exclude'), '/.rex/assign.json\n')
    setup.push(`overlay: ${join(dir, '.rex', 'assign.json')}, kept out of Git by .git/info/exclude`)
  }
  mustRun('git', ['-C', dir, 'add', '-A'], dir, env)
  // The pre-commit hooks that rex init installed would only slow this set-up commit down.
  mustRun('git', ['-C', dir, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'chore: start the stockroom crate'], dir, env)
  const startCommit = mustRun('git', ['-C', dir, 'rev-parse', 'HEAD'], dir, env)
  const startTree = mustRun('git', ['-C', dir, 'rev-parse', 'HEAD^{tree}'], dir, env)
  const status = mustRun('git', ['-C', dir, 'status', '--porcelain'], dir, env)
  setup.push(`start commit ${startCommit}, tree ${startTree}, git status --porcelain: ${status === '' ? 'clean' : status.replace(/\n/g, ' | ')}`)
  setup.push(`committed files: ${mustRun('git', ['-C', dir, 'ls-files'], dir, env).replace(/\n/g, ', ')}`)
  return { id, dir, db: join(dir, '.rex', 'rex.db'), logs, env, startCommit, startTree, setup }
}

/** The command line of one read of the store, as a report quotes it. */
export function readCommand(db: string, sql: string): string {
  return `sqlite3 -cmd 'PRAGMA query_only=ON' -json ${db} "${sql}"`
}

/**
 * Rows of a store as JSON. The store is in WAL mode and a session may still
 * write it, so the read opens it normally to see the WAL, with query_only on
 * so the read cannot write.
 */
export function storeRows(db: string, sql: string): readonly Json[] | string {
  const run = spawnSync('sqlite3', ['-cmd', 'PRAGMA query_only=ON', '-cmd', '.timeout 5000', '-json', db, sql], { encoding: 'utf8', timeout: 30_000, maxBuffer: 256 * 1024 * 1024 })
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

/** The store of the main checkout of this repo, which no nested run may write. */
export function homeStore(): string {
  const common = runText('git', ['-C', WORKTREE, 'rev-parse', '--path-format=absolute', '--git-common-dir'], WORKTREE, process.env).stdout.trim()
  return join(common, '..', '.rex', 'rex.db')
}

export function mtimeLine(path: string): string {
  return `stat -f '%Sm %m %z' ${path}: ${spawnSync('stat', ['-f', '%Sm %m %z', path], { encoding: 'utf8', timeout: 5_000 }).stdout.trim()}`
}
