// The fixed facts of the WP9 live proof that every part of the runner shares: where this checkout, its build and its plugin are, the libraries of the run, the limits of a run, and the shapes of what a run reads.
// It also holds the small readers of unchecked JSON, because transcripts, tool answers and store rows all arrive as JSON.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const WORKTREE = resolve(import.meta.dirname, '../../..')
export const FIXTURE_DIR = resolve(import.meta.dirname)
/** This checkout's plugin, or another copy of it for a diagnostic run; a run of another copy proves nothing about this checkout. */
export const PLUGIN_DIR = process.env['WP9_PLUGIN_DIR'] ?? join(WORKTREE, 'plugin')
export const REX_DIR = join(WORKTREE, 'target', 'debug')
export const REX_BIN = join(REX_DIR, 'rex')
/** The rex that makes each temp store, as a person's installed rex makes one; this build's `rex ingest` then adds the record of version 2. */
export const BASE_REX = process.env['REX_BASE_BIN'] ?? join(homedir(), '.cargo', 'bin', 'rex')
export const CLAUDE = process.env['CLAUDE_BIN'] ?? 'claude'
/** The brief of this job lets temp folders live only below the scratchpad or /private/tmp, so the runner does not use the default temp folder of macOS. */
export const TEMP_ROOT = process.env['WP9_TEMP_ROOT'] ?? '/private/tmp'
export const LIBRARY_SERVER = 'plugin:super-rex:library'
export const MARKER_ENV = 'WP9_LIVE_MARKER'
export const MODEL = 'haiku'
export const BUDGET_USD = '5'
export const RUN_TIME_LIMIT_MS = 20 * 60_000
export const POLL_MS = 500
export const PS_BUFFER_BYTES = 64 * 1024 * 1024
export const STORE_WAIT_MS = 30_000
export const SERVER_COMMAND = /^(?:\S*\/)?rex skills serve /

/** The pin of the reviewed library in config.json: the version of the committed folder reviewed-library (contract 7.1, U12). */
export const PIN = 'sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e'
/** The file the runner adds to the temp copy of the reviewed library, so that its head answers another version than the pin. */
export const ADDED_FILE = { path: 'release-checklist/notes.md', text: '# Notes\n\nAdded after the review.\n' }
/** The version of the reviewed library with that file added (contract 7.2). */
export const MOVED = 'sha256:93cd3f59dfb9f70dd85704cc176ce42aaf26bfa0b5c9a8e42067e325ec11124a'
export const TEAM_REVIEW_HEX = '8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915'

export const TOOL = {
  status: 'mcp__super-rex__rex_status',
  skill: 'mcp__super-rex__rex_skill',
  open: 'mcp__super-rex__rex_job_open',
  search: 'mcp__super-rex__rex_skill_search',
  assign: 'mcp__super-rex__rex_assign',
  plan: 'mcp__super-rex__rex_job_plan',
  close: 'mcp__super-rex__rex_job_close',
} as const
/** The model may not call the raw tools of the plugin library, so each library answer of the run came through the mod. */
export const RAW_LIBRARY_TOOLS = ['mcp__plugin_super-rex_library', 'mcp__plugin_super-rex_library__*']
export const WORKER_FIRST_LINE = 'Task: reviewer'

export type Json = Record<string, unknown>

export type ProcessRow = { readonly pid: number; readonly ppid: number; readonly command: string }

export type ServerProcess = ProcessRow & { readonly binary: string; readonly hasMarker: boolean; readonly isOfSession: boolean }

export type Run = { readonly stdout: string; readonly stderr: string; readonly exit: string; readonly claudePid: number | null; readonly servers: readonly ServerProcess[] }

/** The folders of one run: the job's repo, and beside it the two libraries that its config names by a relative path. */
export type Layout = {
  readonly root: string
  readonly repo: string
  readonly second: string
  readonly reviewed: string
  readonly db: string
  /** The runner's own files of the run, beside the repo, so they are not changes in the repo that the job sees. */
  readonly logs: string
  readonly marker: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly setup: readonly string[]
}

export type ToolUse = { readonly id: string; readonly name: string; readonly parent: string | null; readonly input: unknown }

export type ToolResult = { readonly text: string; readonly isError: boolean }

/** One `task_started` record of the stream: the brief as the mod assembled it, which is what the sub-agent got. */
export type Started = { readonly agentId: string; readonly toolUseId: string; readonly subagentType: string; readonly prompt: string }

export type Line = { readonly verdict: string; readonly evidence: readonly string[] }

export type Transcript = {
  readonly records: readonly Json[]
  readonly uses: readonly ToolUse[]
  readonly started: readonly Started[]
  readonly init: Json | undefined
  readonly result: Json | undefined
}

export function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

export function jsonOf(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text)
    return value
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined
    }
    throw error
  }
}

export function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

export function textOf(value: unknown): string {
  return typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value))
}

/** One field of a parsed JSON value, by a path of keys and indexes. */
export function at(value: unknown, ...path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((inner, key) => (typeof inner === 'object' && inner !== null ? Reflect.get(inner, key) : undefined), value)
}

export function cut(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length)}…` : text
}

export function passed(problems: readonly (string | null)[], evidence: readonly string[]): Line {
  const found = problems.filter(problem => problem !== null)
  return { verdict: found.length === 0 ? 'PASSED' : `FAILED: ${found.join('; ')}`, evidence }
}

/** The lines of a `key=value` answer, in order. */
export function answerLines(text: string): readonly (readonly [string, string])[] {
  const lines: (readonly [string, string])[] = []
  for (const line of text.split('\n')) {
    const atSign = line.indexOf('=')
    if (atSign > 0) {
      lines.push([line.slice(0, atSign).trim(), line.slice(atSign + 1).trim()])
    }
  }
  return lines
}

export function valueOf(text: string, key: string): string | undefined {
  return answerLines(text).find(([name]) => name === key)?.[1]
}
