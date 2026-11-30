// The fixed facts of the WP8 live proof that every part of the runner shares: where this checkout, its build and its plugin are, the limits of a run, the request, and the small readers of unchecked JSON.
import { join, resolve } from 'node:path'

export const WORKTREE = resolve(import.meta.dirname, '../../..')
export const PLUGIN_DIR = join(WORKTREE, 'plugin')
export const REX_DIR = join(WORKTREE, 'target', 'debug')
export const REX_BIN = join(REX_DIR, 'rex')
export const CLAUDE = 'claude'
export const TEMP_ROOT = '/private/tmp'
export const RUN_TIME_LIMIT_MS = 45 * 60_000
export const BUDGET_USD = '25'
export const MAX_TURNS = '200'
export const POLL_MS = 3_000
/** After SIGTERM the session gets this long to run its end hooks and flush the store before SIGKILL. */
export const STOP_GRACE_MS = 30_000

/**
 * The whole prompt of the nested session: the slash command and a small
 * request. It says nothing of the skill flow, so whatever the builder does
 * comes from the skill text of the plugin.
 */
export const PROMPT = '/super-rex:orchestration-builder Add a function clamp_percent to src/lib.rs of this Rust crate. It takes an i64 and returns it clamped to the range 0 to 100. Add a unit test for it. merge: no'

export type CapMode = 'default' | 'session'

export const EXPECTED_CAP: Readonly<Record<CapMode, { readonly cap: string; readonly from: string }>> = {
  default: { cap: '6', from: 'default' },
  session: { cap: '3', from: 'session' },
}

export const TOOL = {
  open: 'mcp__super-rex__rex_job_open',
  search: 'mcp__super-rex__rex_skill_search',
  assign: 'mcp__super-rex__rex_assign',
  plan: 'mcp__super-rex__rex_job_plan',
} as const

const MOD_TOOLS = ['status', 'skill', 'job_open', 'recall', 'skill_search', 'assign', 'job_plan', 'job_close', 'note', 'report', 'raise', 'ask_owner', 'worktree', 'continue', 'cancel', 'merge', 'build']
export const ALLOWED_TOOLS = ['ToolSearch', 'Agent', 'SendMessage', 'Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash', ...MOD_TOOLS.map(name => `mcp__super-rex__rex_${name}`)]
/** The model may not call the raw library tools, so each library answer of the run came through the mod. */
export const RAW_LIBRARY_TOOLS = ['mcp__plugin_super-rex_library', 'mcp__plugin_super-rex_library__*']

export type Json = Record<string, unknown>

export type Line = { readonly verdict: string; readonly evidence: readonly string[] }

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

/** The value of the first `key=value` line of a mod answer with this key. */
export function valueOf(text: string, key: string): string | undefined {
  for (const line of text.split('\n')) {
    const at = line.indexOf('=')
    if (at > 0 && line.slice(0, at).trim() === key) {
      return line.slice(at + 1).trim()
    }
  }
  return undefined
}
