// The fixed facts that every part of the gate B harness shares: where this checkout and the temp root are, the limits of one run, and the small readers of unchecked JSON and of commands.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncResult } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const GATE_DIR = import.meta.dirname
export const WORKTREE = resolve(GATE_DIR, '../../..')
/** Every temp folder of the gate lives below this one, outside the repo and outside each worktree. */
export const TEMP_ROOT = '/private/tmp/gate-b-0h5a266dgg'
export const REQUEST_DIR = join(GATE_DIR, 'requests')
export const RESULTS_DIR = join(GATE_DIR, 'results')

export const CLAUDE = 'claude'
export const BUDGET_USD = '11'
/** Other projects load this machine, so the limit leaves room for a slow run: a run cut by the clock would measure the machine, not the skills. */
export const RUN_TIME_LIMIT_MS = 90 * 60_000
export const MAX_TURNS = '400'
export const POLL_MS = 5_000
/** After SIGTERM the session gets this long to run its end hooks and flush the store before SIGKILL. */
export const STOP_GRACE_MS = 30_000

export const REQUEST_IDS = ['R1', 'R2'] as const
export type RequestId = (typeof REQUEST_IDS)[number]

export function isRequestId(value: string): value is RequestId {
  return value === 'R1' || value === 'R2'
}

export type Json = Record<string, unknown>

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

/** A store column as text, or null when the column holds NULL. */
export function textOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : textOf(value)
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

export type Env = Readonly<Record<string, string | undefined>>

/** Runs a command to its end; a missing program or a time limit shows in `status` null and `error`. */
export function runText(command: string, args: readonly string[], cwd: string, env: Env, timeout = 120_000): SpawnSyncResult {
  return spawnSync(command, args, { encoding: 'utf8', timeout, maxBuffer: 256 * 1024 * 1024, cwd, env })
}

/** The trimmed stdout of a command that must succeed; its failure names the command and what it printed. */
export function mustRun(command: string, args: readonly string[], cwd: string, env: Env, timeout = 120_000): string {
  const ran = runText(command, args, cwd, env, timeout)
  if (ran.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} in ${cwd} exited ${String(ran.status)}: ${ran.stderr.trim() || ran.error?.message || 'no output'}`)
  }
  return ran.stdout.trim()
}

export function sha256OfFile(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(word => word !== '').length
}
