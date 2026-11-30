// Runs one nested headless Claude Code session, stops it when the temp store first shows a planned job or at the time limit, and reads its transcript.
import { spawn } from 'node:child_process'
import { ALLOWED_TOOLS, BUDGET_USD, CLAUDE, MAX_TURNS, PLUGIN_DIR, POLL_MS, RAW_LIBRARY_TOOLS, RUN_TIME_LIMIT_MS, STOP_GRACE_MS, isRecord, jsonOf, listOf, textOf } from './proof.ts'
import type { Json } from './proof.ts'
import { rowsOrNone, storeRows } from './repo.ts'
import type { Repo } from './repo.ts'

export type Ending = 'stopped at planned' | 'time limit' | 'ended by itself'

export type Run = {
  readonly stdout: string
  readonly stderr: string
  readonly exit: string
  readonly ending: Ending
  readonly plannedSeen: string | null
  readonly startedAt: string
  readonly endedAt: string
}

export type ToolUse = { readonly id: string; readonly name: string; readonly parent: string | null; readonly input: unknown }

export type ToolResult = { readonly text: string; readonly isError: boolean }

export type Transcript = { readonly records: readonly Json[]; readonly uses: readonly ToolUse[]; readonly init: Json | undefined; readonly result: Json | undefined }

export const PLANNED_SQL = "SELECT t.job_id, t.from_status, t.to_status, t.event, t.at FROM job_transition t WHERE t.to_status = 'planned' ORDER BY t.id LIMIT 1"

export function sessionArgs(prompt: string, debugLog: string): readonly string[] {
  return [
    '-p', prompt,
    '--model', 'opus',
    '--max-turns', MAX_TURNS,
    '--max-budget-usd', String(BUDGET_USD),
    '--plugin-dir', PLUGIN_DIR,
    '--output-format', 'stream-json',
    '--verbose',
    '--debug-file', debugLog,
    '--permission-mode', 'acceptEdits',
    '--allowedTools', ...ALLOWED_TOOLS,
    '--disallowedTools', ...RAW_LIBRARY_TOOLS,
  ]
}

/** Runs the session and polls the temp store meanwhile; the first planned job stops it, as does the time limit. */
export function runSession(args: readonly string[], repo: Repo): Promise<Run> {
  return new Promise(settle => {
    const startedAt = new Date().toISOString()
    const child = spawn(CLAUDE, args, { cwd: repo.dir, env: repo.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let ending: Ending = 'ended by itself'
    let plannedSeen: string | null = null
    let isDone = false
    let killer: unknown = null
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stdout += chunk
    })
    child.stderr.on('data', chunk => {
      stderr += chunk
    })
    const stop = (why: Ending): void => {
      if (ending !== 'ended by itself') {
        return
      }
      ending = why
      child.kill('SIGTERM')
      killer = setTimeout(() => child.kill('SIGKILL'), STOP_GRACE_MS)
    }
    const poll = (): void => {
      const row = rowsOrNone(storeRows(repo.db, PLANNED_SQL))[0]
      if (row !== undefined && plannedSeen === null) {
        plannedSeen = `${new Date().toISOString()} ${JSON.stringify(row)}`
        stop('stopped at planned')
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
      settle({ stdout, stderr, exit, ending, plannedSeen, startedAt, endedAt: new Date().toISOString() })
    }
    child.on('error', error => {
      finish(`spawn error ${error.message}`)
    })
    child.on('close', (code, signal) => {
      finish(`status ${String(code)} signal ${String(signal)}`)
    })
  })
}

function contentOf(record: Json): readonly unknown[] {
  const message = record['message']
  return listOf(isRecord(message) ? message['content'] : undefined)
}

/** The records of a stream-json transcript and every tool call in it, of the main loop and of each sub-agent. */
export function transcriptOf(stdout: string): Transcript {
  const records = stdout
    .split('\n')
    .filter(line => line.startsWith('{'))
    .map(jsonOf)
    .filter(isRecord)
  const uses: ToolUse[] = []
  for (const record of records.filter(each => each['type'] === 'assistant')) {
    const parent = typeof record['parent_tool_use_id'] === 'string' ? record['parent_tool_use_id'] : null
    for (const block of contentOf(record)) {
      if (isRecord(block) && block['type'] === 'tool_use') {
        uses.push({ id: textOf(block['id']), name: textOf(block['name']), parent, input: block['input'] })
      }
    }
  }
  const init = records.find(record => record['type'] === 'system' && record['subtype'] === 'init')
  const result = records.findLast(record => record['type'] === 'result')
  return { records, uses, init, result }
}

export function resultOf(transcript: Transcript, toolUseId: string): ToolResult | null {
  for (const record of transcript.records.filter(each => each['type'] === 'user')) {
    for (const block of contentOf(record)) {
      if (!isRecord(block) || block['type'] !== 'tool_result' || block['tool_use_id'] !== toolUseId) {
        continue
      }
      const content = block['content']
      const text = typeof content === 'string' ? content : listOf(content).map(part => (isRecord(part) && typeof part['text'] === 'string' ? part['text'] : '')).join('')
      return { text, isError: block['is_error'] === true }
    }
  }
  return null
}

export function callsOf(transcript: Transcript, tool: string): readonly ToolUse[] {
  return transcript.uses.filter(use => use.name === tool)
}

/** The Agent call that started the sub-agent whose tool calls carry this parent ID, so a call can be named by the agent that made it. */
export function agentOf(transcript: Transcript, parent: string | null): string {
  if (parent === null) {
    return 'the builder (main loop)'
  }
  const agent = transcript.uses.find(use => use.id === parent)
  const input = isRecord(agent?.input) ? agent.input : {}
  const prompt = typeof input['prompt'] === 'string' ? input['prompt'] : ''
  return `sub-agent of tool use ${parent} (${textOf(input['subagent_type'] ?? 'unknown')}, description ${JSON.stringify(textOf(input['description'] ?? ''))}, brief line 1 ${JSON.stringify(prompt.split('\n')[0] ?? '')})`
}

/** The text the assistant wrote in the main loop, in order, so a reader sees what the builder said it was doing. */
export function builderTexts(transcript: Transcript): readonly string[] {
  return transcript.records
    .filter(record => record['type'] === 'assistant' && record['parent_tool_use_id'] === null)
    .flatMap(record => contentOf(record).filter(isRecord).filter(block => block['type'] === 'text').map(block => textOf(block['text'])))
}
