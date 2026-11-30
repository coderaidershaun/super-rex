// Runs one nested headless Claude Code session, watches which library server it starts and what that server's environment holds, and reads its transcript.
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { BUDGET_USD, CLAUDE, LIBRARY_SERVER, MARKER_ENV, PLUGIN_DIR, POLL_MS, PS_BUFFER_BYTES, RAW_LIBRARY_TOOLS, REX_BIN, REX_DIR, RUN_TIME_LIMIT_MS, SERVER_COMMAND, SKILL_CAP, cut, isRecord, jsonOf, listOf, textOf } from './proof.ts'
import type { Json, ProcessRow, Repo, Run, ServerProcess, Started, ToolResult, ToolUse, Transcript } from './proof.ts'
import { rexVariables, runText } from './repo.ts'

function processTable(): readonly ProcessRow[] {
  // The table of a busy machine is larger than the 1 MB that spawnSync keeps by default, and a larger one fails with ENOBUFS and no rows.
  const run = spawnSync('ps', ['-axww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', timeout: 5_000, maxBuffer: PS_BUFFER_BYTES })
  const rows: ProcessRow[] = []
  for (const line of run.stdout.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
    if (match?.[1] !== undefined && match[2] !== undefined && match[3] !== undefined) {
      rows.push({ pid: Number(match[1]), ppid: Number(match[2]), command: match[3] })
    }
  }
  return rows
}

/** The file the process runs, as the kernel has it open, so a PATH lookup cannot hide which rex this is. */
function binaryOf(pid: number): string {
  const run = spawnSync('lsof', ['-a', '-p', String(pid), '-d', 'txt', '-Fn'], { encoding: 'utf8', timeout: 5_000 })
  const name = run.stdout.split('\n').find(line => line.startsWith('n'))
  return name === undefined ? `unknown (lsof exit ${String(run.status)}: ${run.stderr.trim()})` : name.slice(1)
}

function environmentOf(pid: number): string {
  return spawnSync('ps', ['-wwE', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8', timeout: 5_000, maxBuffer: PS_BUFFER_BYTES }).stdout
}

function descendsFrom(pid: number, ancestor: number | undefined, rows: readonly ProcessRow[]): boolean {
  let current: number | undefined = pid
  for (let step = 0; step < 16 && current !== undefined && current > 1; step += 1) {
    if (current === ancestor) {
      return true
    }
    const at: number = current
    current = rows.find(row => row.pid === at)?.ppid
  }
  return false
}

/** Runs the nested session and watches the process table meanwhile, because the library server lives only as long as the session. */
export function runSession(args: readonly string[], repo: Repo): Promise<Run> {
  return new Promise(settle => {
    const child = spawn(CLAUDE, args, { cwd: repo.dir, env: repo.env, stdio: ['ignore', 'pipe', 'pipe'] })
    const servers = new Map<number, ServerProcess>()
    let stdout = ''
    let stderr = ''
    let isTimedOut = false
    let isDone = false
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      stdout += chunk
    })
    child.stderr.on('data', chunk => {
      stderr += chunk
    })
    const poll = (): void => {
      const rows = processTable()
      for (const row of rows) {
        if (SERVER_COMMAND.test(row.command) && !servers.has(row.pid)) {
          const env = environmentOf(row.pid)
          servers.set(row.pid, {
            ...row,
            binary: binaryOf(row.pid),
            hasMarker: env.includes(`${MARKER_ENV}=${repo.marker}`),
            hasCap: env.includes(`REX_SKILL_CAP=${SKILL_CAP}`),
            hasStore: env.includes('REX_STORE='),
            isOfSession: descendsFrom(row.pid, child.pid, rows),
          })
        }
      }
    }
    const timer = setInterval(poll, POLL_MS)
    const limit = setTimeout(() => {
      isTimedOut = true
      child.kill('SIGTERM')
    }, RUN_TIME_LIMIT_MS)
    const finish = (exit: string): void => {
      if (isDone) {
        return
      }
      isDone = true
      clearInterval(timer)
      clearTimeout(limit)
      settle({ stdout, stderr, exit, claudePid: child.pid ?? null, servers: [...servers.values()] })
    }
    child.on('error', error => {
      finish(`spawn error ${error.message}`)
    })
    child.on('close', (code, signal) => {
      finish(`status ${String(code)} signal ${String(signal)}${isTimedOut ? ' after the time limit of 20 minutes' : ''}`)
    })
  })
}

function contentOf(record: Json): readonly unknown[] {
  const message = record['message']
  return listOf(isRecord(message) ? message['content'] : undefined)
}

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
        uses.push({ id: String(block['id']), name: String(block['name']), parent, input: block['input'] })
      }
    }
  }
  const started: readonly Started[] = records
    .filter(record => record['type'] === 'system' && record['subtype'] === 'task_started')
    .map(record => ({ agentId: textOf(record['task_id']), toolUseId: textOf(record['tool_use_id']), subagentType: textOf(record['subagent_type']), prompt: typeof record['prompt'] === 'string' ? record['prompt'] : '' }))
  const init = records.find(record => record['type'] === 'system' && record['subtype'] === 'init')
  const result = records.findLast(record => record['type'] === 'result')
  return { records, uses, started, init, result }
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

/** The Agent call whose prompt, as the builder wrote it, starts with this line. */
export function agentUseWith(transcript: Transcript, firstLine: string): ToolUse | undefined {
  return transcript.uses.find(use => use.name === 'Agent' && isRecord(use.input) && typeof use.input['prompt'] === 'string' && use.input['prompt'].trimStart().startsWith(firstLine))
}

export function callsOf(transcript: Transcript, tool: string, parent: string | null | undefined): readonly ToolUse[] {
  return transcript.uses.filter(use => use.name === tool && (parent === undefined || use.parent === parent))
}

export function sessionLines(run: Run, transcript: Transcript, repo: Repo, args: readonly string[]): readonly string[] {
  const init = transcript.init
  const library = listOf(init?.['mcp_servers']).filter(isRecord).find(server => server['name'] === LIBRARY_SERVER)
  const plugins = listOf(init?.['plugins']).filter(isRecord).filter(plugin => plugin['name'] === 'super-rex')
  const offered = listOf(init?.['tools']).filter((tool): tool is string => typeof tool === 'string' && tool.startsWith('mcp__plugin_super-rex_library'))
  const denials = listOf(transcript.result?.['permission_denials']).map(denial => (isRecord(denial) ? String(denial['tool_name']) : String(denial)))
  const ofSession = run.servers.filter(server => server.isOfSession)
  const usage = transcript.result?.['modelUsage']
  return [
    `command: (cd ${repo.dir} && PATH=${REX_DIR}:$PATH ${MARKER_ENV}=${repo.marker} REX_SKILL_CAP=3 ${CLAUDE} ${args.map(arg => JSON.stringify(cut(arg, 120))).join(' ')})`,
    `marker: ${repo.marker}`,
    `temp repo: ${repo.dir}`,
    `temp store: ${repo.db}`,
    `runner files: ${repo.logs}`,
    `REX_ variables of the session: ${rexVariables(repo)}`,
    `rex on the session PATH: ${runText('/bin/sh', ['-c', 'command -v rex'], repo.dir, repo.env).stdout.trim()} (${REX_BIN})`,
    `exit: ${run.exit}; cost usd ${textOf(transcript.result?.['total_cost_usd'] ?? 'unknown')}; turns ${textOf(transcript.result?.['num_turns'] ?? 'unknown')}; duration ms ${textOf(transcript.result?.['duration_ms'] ?? 'unknown')}`,
    `cost by model: ${isRecord(usage) ? Object.entries(usage).map(([model, each]) => `${model} ${textOf(isRecord(each) ? each['costUSD'] : 'unknown')}`).join(', ') : 'unknown'}`,
    `claude ${textOf(init?.['claude_code_version'] ?? 'unknown')}, model ${textOf(init?.['model'] ?? 'unknown')}, permission mode ${textOf(init?.['permissionMode'] ?? 'unknown')}`,
    `library server at init: ${library === undefined ? 'none' : JSON.stringify(library)}`,
    `super-rex plugins at init: ${JSON.stringify(plugins)}`,
    `raw library tools offered to the model: ${offered.length === 0 ? 'none' : offered.join(', ')}`,
    `permission denials: ${denials.length === 0 ? 'none' : denials.join(', ')}`,
    `tool calls: ${transcript.uses.map(use => `${use.name} ${use.parent === null ? 'in main' : `in ${use.parent}`}`).join(', ')}`,
    ...transcript.started.map(each => `sub-agent started: agent ${each.agentId}, tool use ${each.toolUseId}, ${each.subagentType}, brief of ${String(each.prompt.length)} characters`),
    ...ofSession.map(server => `server of the session: pid ${String(server.pid)} ppid ${String(server.ppid)} binary ${server.binary}; in its environment: marker ${String(server.hasMarker)}, REX_SKILL_CAP=3 ${String(server.hasCap)}, REX_STORE ${server.hasStore ? 'set' : 'unset'}; command ${server.command}`),
    `rex skills serve processes seen that the session did not start: ${String(run.servers.length - ofSession.length)}`,
    `final answer: ${cut(textOf(transcript.result?.['result'] ?? 'none'), 1500)}`,
    `transcript: ${join(repo.logs, 'transcript.jsonl')}`,
  ]
}

export function sessionArgs(prompt: string, debugLog: string, allowed: readonly string[]): readonly string[] {
  return [
    '-p', prompt,
    '--model', 'sonnet',
    '--max-turns', '60',
    '--max-budget-usd', BUDGET_USD,
    '--plugin-dir', PLUGIN_DIR,
    '--output-format', 'stream-json',
    '--verbose',
    '--debug-file', debugLog,
    '--permission-mode', 'acceptEdits',
    '--allowedTools', ...allowed,
    '--disallowedTools', ...RAW_LIBRARY_TOOLS,
  ]
}
