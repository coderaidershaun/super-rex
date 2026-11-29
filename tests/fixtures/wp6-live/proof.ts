// The fixed facts of the WP6 live proof that every part of the runner shares: where this checkout, its build and its plugin are, the names of tools and servers, the limits of a run, and the shapes of what a run reads.
// It also holds the small readers of unchecked JSON, because transcripts, server answers and store rows all arrive as JSON.
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const WORKTREE = resolve(import.meta.dirname, '../../..')
/** This checkout's plugin, or another copy of it for a diagnostic run; a run of another copy proves nothing about this checkout. */
export const PLUGIN_DIR = process.env['WP6_PLUGIN_DIR'] ?? join(WORKTREE, 'plugin')
export const LIBRARY_DIR = join(PLUGIN_DIR, 'library')
export const REX_DIR = join(WORKTREE, 'target', 'debug')
export const REX_BIN = join(REX_DIR, 'rex')
/** The rex that makes each temp store. A released rex makes a store of the base schema, so the record tables must then come from this build's `rex ingest`. */
export const BASE_REX = process.env['REX_BASE_BIN'] ?? join(homedir(), '.cargo', 'bin', 'rex')
export const CLAUDE = process.env['CLAUDE_BIN'] ?? 'claude'
export const LIBRARY_SERVER = 'plugin:super-rex:library'
export const SEARCH_TOOL = 'mcp__super-rex__rex_skill_search'
export const JOB_OPEN_TOOL = 'mcp__super-rex__rex_job_open'
export const TREE_OPEN_TOOL = 'mcp__super-rex__rex_tree_open'
/** The model may not call the raw library tools, so an answer of the library can only have come through the mod. */
export const RAW_LIBRARY_TOOLS = ['mcp__plugin_super-rex_library', 'mcp__plugin_super-rex_library__*']
/** The one raw tool that the job run lets the model call, so that the run shows the guard still refuses a model's raw call inside a job. */
export const RAW_HEAD_TOOL = 'mcp__plugin_super-rex_library__head'
export const RAW_OTHER_TOOLS = ['mcp__plugin_super-rex_library__search', 'mcp__plugin_super-rex_library__get']
export const GUARD_REFUSAL = 'rex library guard: an agent of a job must not call the raw tools of the skill library'
export const MARKER_ENV = 'WP6_LIVE_MARKER'
export const RUN_TIME_LIMIT_MS = 15 * 60_000
export const BUDGET_USD = '5'
export const POLL_MS = 150
export const PS_BUFFER_BYTES = 64 * 1024 * 1024
export const STORE_WAIT_MS = 30_000
export const SERVER_COMMAND = /^(?:\S*\/)?rex skills serve /
export const RECORD_TABLES = ['job_library', 'search_call', 'search_library', 'search_request', 'search_evidence', 'search_candidate', 'search_dropped'] as const
export const RECORD_INDEX = 'job_library_library_at'
/** What the agent writes for the two facts that the mod overwrites, as section 9.10 has it. */
export const AGENT_FACTS = { repo_has: ['Cargo.toml', 'clippy.toml'], repo_dependencies: ['tokio'] }
export const MANIFESTS = new Set(['Cargo.toml', 'package.json', 'go.mod', 'pyproject.toml', 'requirements.txt', 'Gemfile', 'pom.xml', 'build.gradle', 'build.gradle.kts'])
export const WORKER_REFUSAL = ['only the builder of a job and its decision-maker and decision-challenger agents may search', 'If you lack a skill, name it in your output']
export const HEADLESS_REFUSAL = 'got a headless prompt while allow_headless of the policy is false'

export type Mode = 'nojob' | 'job' | 'master'

export type Json = Record<string, unknown>

export type ProcessRow = { readonly pid: number; readonly ppid: number; readonly command: string }

export type ServerProcess = { readonly pid: number; readonly ppid: number; readonly command: string; readonly binary: string; readonly hasMarker: boolean; readonly isOfSession: boolean }

export type Run = { readonly stdout: string; readonly stderr: string; readonly exit: string; readonly claudePid: number | null; readonly servers: readonly ServerProcess[] }

export type Repo = {
  readonly dir: string
  readonly db: string
  /** The runner's own files of the run, beside the repo, so they are not changes in the repo that the job sees. */
  readonly logs: string
  readonly marker: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly storeMaker: string
  readonly setup: readonly string[]
  readonly expectedHas: readonly string[]
  readonly expectedDependencies: readonly string[]
}

export type ToolUse = { readonly id: string; readonly name: string; readonly parent: string | null; readonly input: unknown }

export type ToolResult = { readonly text: string; readonly isError: boolean }

export type Line = { readonly verdict: string; readonly evidence: readonly string[] }

export type DirectHead = { readonly version: string; readonly vocabulary: string; readonly groups: readonly string[] } | { readonly why: string }

export type Transcript = { readonly records: readonly Json[]; readonly uses: readonly ToolUse[]; readonly init: Json | undefined; readonly result: Json | undefined }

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

export function isSameList(left: readonly unknown[], right: readonly unknown[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function passed(problems: readonly string[], evidence: readonly string[]): Line {
  return { verdict: problems.length === 0 ? 'PASSED' : `FAILED: ${problems.join('; ')}`, evidence }
}
