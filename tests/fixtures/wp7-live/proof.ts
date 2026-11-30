// The fixed facts of the WP7 live proof that every part of the runner shares: where this checkout, its build and its plugin are, the tool names, the limits of a run, and the shapes of what a run reads.
// It also holds the small readers of unchecked JSON, because transcripts, tool answers and store rows all arrive as JSON.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const WORKTREE = resolve(import.meta.dirname, '../../..')
/** This checkout's plugin, or another copy of it for a diagnostic run; a run of another copy proves nothing about this checkout. */
export const PLUGIN_DIR = process.env['WP7_PLUGIN_DIR'] ?? join(WORKTREE, 'plugin')
export const REX_DIR = join(WORKTREE, 'target', 'debug')
export const REX_BIN = join(REX_DIR, 'rex')
/** The rex that makes each temp store. A released rex makes a store with no record 2, so record 2 must then come from this build's `rex ingest`. */
export const BASE_REX = process.env['REX_BASE_BIN'] ?? join(homedir(), '.cargo', 'bin', 'rex')
export const CLAUDE = process.env['CLAUDE_BIN'] ?? 'claude'
/** The brief of this job allows temp repos only below the scratchpad or /private/tmp, so the runner does not use the default temp folder of macOS. */
export const TEMP_ROOT = process.env['WP7_TEMP_ROOT'] ?? '/private/tmp'
export const LIBRARY_SERVER = 'plugin:super-rex:library'
export const MARKER_ENV = 'WP7_LIVE_MARKER'
/** The session setting of the cap that the run proves (contract S2, U6). */
export const SKILL_CAP = '3'
export const RUN_TIME_LIMIT_MS = 20 * 60_000
export const BUDGET_USD = '7'
export const POLL_MS = 500
export const PS_BUFFER_BYTES = 64 * 1024 * 1024
export const STORE_WAIT_MS = 30_000
export const SERVER_COMMAND = /^(?:\S*\/)?rex skills serve /

export const TOOL = {
  status: 'mcp__super-rex__rex_status',
  skill: 'mcp__super-rex__rex_skill',
  open: 'mcp__super-rex__rex_job_open',
  search: 'mcp__super-rex__rex_skill_search',
  assign: 'mcp__super-rex__rex_assign',
  plan: 'mcp__super-rex__rex_job_plan',
  close: 'mcp__super-rex__rex_job_close',
  recall: 'mcp__super-rex__rex_recall',
} as const
/** The model may not call the raw library tools, so each library answer of the run came through the mod. */
export const RAW_LIBRARY_TOOLS = ['mcp__plugin_super-rex_library', 'mcp__plugin_super-rex_library__*']
export const DECISION_FIRST_LINE = 'Task: decision-maker'
export const WORKER_FIRST_LINE = 'Task: T1'
/** The four sources of a placement that record 2 adds or keeps (contract S1.2). */
export const PLACEMENT_SOURCES = ['rule', 'declared', 'keyword', 'override'] as const

export type Json = Record<string, unknown>

export type ProcessRow = { readonly pid: number; readonly ppid: number; readonly command: string }

export type ServerProcess = {
  readonly pid: number
  readonly ppid: number
  readonly command: string
  readonly binary: string
  readonly hasMarker: boolean
  readonly hasCap: boolean
  readonly hasStore: boolean
  readonly isOfSession: boolean
}

export type Run = { readonly stdout: string; readonly stderr: string; readonly exit: string; readonly claudePid: number | null; readonly servers: readonly ServerProcess[] }

export type Repo = {
  readonly dir: string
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
  return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value)
}

export function cut(text: string, length: number): string {
  return text.length > length ? `${text.slice(0, length)}…` : text
}

export function passed(problems: readonly (string | null)[], evidence: readonly string[]): Line {
  const found = problems.filter(problem => problem !== null)
  return { verdict: found.length === 0 ? 'PASSED' : `FAILED: ${found.join('; ')}`, evidence }
}

/** The lines of a `key=value` answer, in order; a key seen twice keeps each value. */
export function answerLines(text: string): readonly (readonly [string, string])[] {
  const lines: (readonly [string, string])[] = []
  for (const line of text.split('\n')) {
    const at = line.indexOf('=')
    if (at > 0) {
      lines.push([line.slice(0, at).trim(), line.slice(at + 1).trim()])
    }
  }
  return lines
}

export function valueOf(text: string, key: string): string | undefined {
  return answerLines(text).find(([name]) => name === key)?.[1]
}
