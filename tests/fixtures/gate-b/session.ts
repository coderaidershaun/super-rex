// Runs one nested headless Claude Code session to its end, or stops it at the time limit or, for a smoke run, at the first planned job, and keeps its transcript in the run's logs.
// The session runs in its own process group, so a stop also reaches the agents and servers it started once the session itself has had its grace.
import { spawn } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ALLOWED_TOOLS, RAW_LIBRARY_TOOLS } from './arms.ts'
import { BUDGET_USD, CLAUDE, MAX_TURNS, POLL_MS, RUN_TIME_LIMIT_MS, STOP_GRACE_MS } from './common.ts'
import type { Env } from './common.ts'
import { rowsOrNone, storeRows } from './repo.ts'

export type Ending = 'ended by itself' | 'time limit' | 'stopped at planned'

export type Stop = 'at-end' | 'at-planned'

export type Run = {
  readonly exit: string
  readonly ending: Ending
  readonly plannedSeen: string | null
  readonly startedAt: string
  /** When the session process itself exited; `endedAt` is when its output closed. */
  readonly exitedAt: string | null
  readonly endedAt: string
  readonly stragglers: string
}

const PLANNED_SQL = "SELECT job_id, at FROM job_transition WHERE to_status = 'planned' ORDER BY id LIMIT 1"

export function sessionArgs(prompt: string, plugin: string, debugLog: string): readonly string[] {
  return [
    '-p', prompt,
    '--model', 'opus',
    '--max-turns', MAX_TURNS,
    '--max-budget-usd', BUDGET_USD,
    '--plugin-dir', plugin,
    '--output-format', 'stream-json',
    '--verbose',
    '--debug-file', debugLog,
    '--permission-mode', 'acceptEdits',
    '--allowedTools', ...ALLOWED_TOOLS,
    '--disallowedTools', ...RAW_LIBRARY_TOOLS,
  ]
}

/** Sends a signal to one process, or to a whole process group by its negative ID; `gone` when no such process is left, the one failure that is expected here. */
function signal(target: number, kind: 'SIGTERM' | 'SIGKILL'): 'sent' | 'gone' {
  try {
    process.kill(target, kind)
    return 'sent'
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ESRCH') {
      return 'gone'
    }
    throw error
  }
}

export type SessionPlan = { readonly args: readonly string[]; readonly cwd: string; readonly env: Env; readonly db: string; readonly logs: string; readonly stop: Stop }

/**
 * Runs the session and writes its stdout to `transcript.jsonl` and its stderr
 * to `stderr.txt` as they come, so a runner that dies still leaves them. A
 * smoke run polls the temp store and stops the session at the first planned
 * job; every run stops at the time limit.
 */
export function runSession(plan: SessionPlan): Promise<Run> {
  const transcript = join(plan.logs, 'transcript.jsonl')
  const stderrFile = join(plan.logs, 'stderr.txt')
  writeFileSync(transcript, '')
  writeFileSync(stderrFile, '')
  const startedAt = new Date().toISOString()
  return new Promise(settle => {
    const child = spawn(CLAUDE, plan.args, { cwd: plan.cwd, env: plan.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
    let ending: Ending = 'ended by itself'
    let plannedSeen: string | null = null
    let isDone = false
    let killer: unknown = null
    let exitedAt: string | null = null
    let groupKilled = false
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      appendFileSync(transcript, chunk)
    })
    child.stderr.on('data', chunk => {
      appendFileSync(stderrFile, chunk)
    })
    // The session alone gets SIGTERM, so its end hooks can still write the store; the rest of its group goes once it has closed, or with it after the grace.
    const stop = (why: Ending): void => {
      if (ending !== 'ended by itself' || child.pid === undefined) {
        return
      }
      ending = why
      const pid = child.pid
      signal(pid, 'SIGTERM')
      killer = setTimeout(() => {
        groupKilled = signal(-pid, 'SIGKILL') === 'sent'
      }, STOP_GRACE_MS)
    }
    const poll = (): void => {
      const row = rowsOrNone(storeRows(plan.db, PLANNED_SQL))[0]
      if (row !== undefined && plannedSeen === null) {
        plannedSeen = `${new Date().toISOString()} ${JSON.stringify(row)}`
        if (plan.stop === 'at-planned') {
          stop('stopped at planned')
        }
      }
    }
    const timer = setInterval(poll, POLL_MS)
    const limit = setTimeout(() => {
      stop('time limit')
    }, RUN_TIME_LIMIT_MS)
    const finish = (exit: string): void => {
      if (isDone) {
        return
      }
      isDone = true
      clearInterval(timer)
      clearTimeout(limit)
      if (killer !== null) {
        clearTimeout(killer)
      }
      poll()
      // A process the session started and left behind would go on spending; none should be left.
      const left = child.pid === undefined ? 'no pid' : signal(-child.pid, 'SIGTERM') === 'gone' ? 'none' : 'SIGTERM sent to the processes left in the group'
      const stragglers = groupKilled ? `SIGKILL sent to the group ${String(STOP_GRACE_MS / 1000)} s after the session exited or was stopped; then ${left}` : left
      settle({ exit, ending, plannedSeen, startedAt, exitedAt, endedAt: new Date().toISOString(), stragglers })
    }
    child.on('error', error => {
      finish(`spawn error ${error.message}`)
    })
    // A process left behind that holds the session's output open would keep `close` from ever coming, so the group goes after the grace once the session has exited.
    child.on('exit', () => {
      exitedAt = new Date().toISOString()
      if (child.pid !== undefined && killer === null) {
        const pid = child.pid
        killer = setTimeout(() => {
          groupKilled = signal(-pid, 'SIGKILL') === 'sent'
        }, STOP_GRACE_MS)
      }
    })
    child.on('close', (code, killedBy) => {
      finish(`status ${String(code)} signal ${String(killedBy)}`)
    })
  })
}
