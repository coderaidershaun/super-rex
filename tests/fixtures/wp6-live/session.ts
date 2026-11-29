// Runs one nested headless Claude Code session, watches which library server it starts, and reads its transcript.
// It also asks this build for `head` directly, so that a live answer can be compared with an answer that no Claude Code touched.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { BUDGET_USD, CLAUDE, LIBRARY_DIR, LIBRARY_SERVER, MARKER_ENV, PLUGIN_DIR, POLL_MS, PS_BUFFER_BYTES, RAW_LIBRARY_TOOLS, REX_BIN, REX_DIR, RUN_TIME_LIMIT_MS, SEARCH_TOOL, SERVER_COMMAND, cut, isRecord, jsonOf, listOf, passed, textOf } from './proof.ts'
import type { DirectHead, Json, Line, ProcessRow, Repo, Run, ServerProcess, ToolResult, ToolUse, Transcript } from './proof.ts'
import { runText } from './repo.ts'

/** The `head` answers of this build for this checkout's library, asked directly, with no Claude Code in between. */
export function directHead(): DirectHead {
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'wp6-live-runner', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'head', arguments: {} } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'head', arguments: { include: ['vocabulary'] } } },
  ]
  const input = `${messages.map(message => JSON.stringify(message)).join('\n')}\n`
  const run = spawnSync(REX_BIN, ['skills', 'serve', '--name', 'super-rex', '--library', LIBRARY_DIR], { encoding: 'utf8', timeout: 30_000, input })
  if (run.error !== undefined) {
    return { why: `cannot start ${REX_BIN}: ${run.error.message}` }
  }
  const answers = new Map<unknown, Json>()
  for (const line of run.stdout.split('\n').filter(each => each.startsWith('{'))) {
    const message = jsonOf(line)
    if (!isRecord(message)) {
      continue
    }
    const result = message['result']
    const text = listOf(isRecord(result) ? result['content'] : undefined)
      .map(block => (isRecord(block) && typeof block['text'] === 'string' ? block['text'] : ''))
      .join('')
    const value = jsonOf(text)
    if (isRecord(value)) {
      answers.set(message['id'], value)
    }
  }
  const head = answers.get(2)
  const withTerms = answers.get(3)
  const terms = withTerms?.['terms']
  if (head === undefined || typeof head['version'] !== 'string' || typeof head['vocabulary'] !== 'string' || !isRecord(terms)) {
    return { why: `${REX_BIN} gave no usable head answers; stdout ${cut(run.stdout, 400)}; stderr ${cut(run.stderr, 400)}` }
  }
  return { version: head['version'], vocabulary: head['vocabulary'], groups: Object.keys(terms).sort() }
}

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

function environmentHasMarker(pid: number, marker: string): boolean {
  const run = spawnSync('ps', ['-wwE', '-o', 'command=', '-p', String(pid)], { encoding: 'utf8', timeout: 5_000, maxBuffer: PS_BUFFER_BYTES })
  return run.stdout.includes(`${MARKER_ENV}=${marker}`)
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
          servers.set(row.pid, { ...row, binary: binaryOf(row.pid), hasMarker: environmentHasMarker(row.pid, repo.marker), isOfSession: descendsFrom(row.pid, child.pid, rows) })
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
      finish(`status ${String(code)} signal ${String(signal)}${isTimedOut ? ' after the time limit of 15 minutes' : ''}`)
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

export function touchesOf(use: ToolUse): readonly unknown[] {
  const request = isRecord(use.input) ? listOf(use.input['requests'])[0] : undefined
  return listOf(isRecord(request) ? request['touches'] : undefined)
}

/** The search call of the run whose touches carry this tag; the tag is the run's marker plus the layer that made the call. */
export function searchCallTagged(transcript: Transcript, tag: string): ToolUse | undefined {
  return transcript.uses.find(use => use.name === SEARCH_TOOL && touchesOf(use).includes(tag))
}

export function agentUseWith(transcript: Transcript, firstLine: string): ToolUse | undefined {
  return transcript.uses.find(use => use.name === 'Agent' && isRecord(use.input) && typeof use.input['prompt'] === 'string' && use.input['prompt'].trimStart().startsWith(firstLine))
}

export function agentIdIn(result: ToolResult | null): string | null {
  return result === null ? null : (/agentId:\s*([A-Za-z0-9_-]+)/.exec(result.text)?.[1] ?? null)
}

export function sessionLines(run: Run, transcript: Transcript, repo: Repo, args: readonly string[]): readonly string[] {
  const init = transcript.init
  const servers = listOf(init?.['mcp_servers']).filter(isRecord)
  const library = servers.find(server => server['name'] === LIBRARY_SERVER)
  const plugins = listOf(init?.['plugins']).filter(isRecord).filter(plugin => plugin['name'] === 'super-rex')
  const offered = listOf(init?.['tools']).filter((tool): tool is string => typeof tool === 'string' && tool.startsWith('mcp__plugin_super-rex_library'))
  const denials = listOf(transcript.result?.['permission_denials']).map(denial => (isRecord(denial) ? String(denial['tool_name']) : String(denial)))
  const ofSession = run.servers.filter(server => server.isOfSession)
  return [
    `command: (cd ${repo.dir} && PATH=${REX_DIR}:$PATH ${MARKER_ENV}=${repo.marker} ${CLAUDE} ${args.map(arg => JSON.stringify(cut(arg, 120))).join(' ')})`,
    `marker: ${repo.marker}`,
    `temp repo: ${repo.dir}`,
    `temp store: ${repo.db}`,
    `runner files: ${repo.logs}`,
    `rex on the session PATH: ${runText('/bin/sh', ['-c', 'command -v rex'], repo.dir, repo.env).stdout.trim()}`,
    `exit: ${run.exit}; cost usd ${textOf(transcript.result?.['total_cost_usd'] ?? 'unknown')}; turns ${textOf(transcript.result?.['num_turns'] ?? 'unknown')}`,
    `claude ${textOf(init?.['claude_code_version'] ?? 'unknown')}, model ${textOf(init?.['model'] ?? 'unknown')}, permission mode ${textOf(init?.['permissionMode'] ?? 'unknown')}`,
    `library server at init: ${library === undefined ? 'none' : JSON.stringify(library)}`,
    `super-rex plugins at init: ${JSON.stringify(plugins)}`,
    `raw library tools offered to the model: ${offered.length === 0 ? 'none' : offered.join(', ')}`,
    `permission denials: ${denials.length === 0 ? 'none' : denials.join(', ')}`,
    `tool calls: ${transcript.uses.map(use => `${use.name} ${use.parent === null ? 'in main' : `in ${use.parent}`}`).join(', ')}`,
    ...ofSession.map(server => `server of the session: pid ${String(server.pid)} ppid ${String(server.ppid)} binary ${server.binary} marker in its environment ${String(server.hasMarker)} command ${server.command}`),
    `rex skills serve processes seen that the session did not start: ${String(run.servers.length - ofSession.length)}`,
    `final answer: ${cut(textOf(transcript.result?.['result'] ?? 'none'), 600)}`,
    `transcript: ${join(repo.logs, 'transcript.jsonl')}`,
  ]
}

/** True when the library server of the session runs this build on this checkout's library, so its answer is this checkout's. */
export function serverLine(run: Run, transcript: Transcript, debugLog: string): Line {
  const ofSession = run.servers.filter(server => server.isOfSession)
  const library = listOf(transcript.init?.['mcp_servers']).filter(isRecord).find(server => server['name'] === LIBRARY_SERVER)
  const isOurs = ofSession.length > 0 && ofSession.every(server => server.binary === realpathSync(REX_BIN) && server.command.includes(`--library ${LIBRARY_DIR}`) && server.hasMarker)
  const debug = existsSync(debugLog)
    ? readFileSync(debugLog, 'utf8')
        .split('\n')
        .filter(line => line.includes(LIBRARY_SERVER) && /Calling MCP tool|completed successfully|Successfully connected/.test(line))
        .slice(0, 12)
    : [`no debug log at ${debugLog}`]
  const problems = [library?.['status'] === 'connected' ? null : `${LIBRARY_SERVER} is ${textOf(library?.['status'] ?? 'absent')} at init`, isOurs ? null : 'no server process of the session runs this build on this library with the marker'].filter(problem => problem !== null)
  return passed(problems, debug.map(line => `debug: ${cut(line, 300)}`))
}

export function baseArgs(prompt: string, model: string, maxTurns: string, debugLog: string, allowed: readonly string[], disallowed: readonly string[] = RAW_LIBRARY_TOOLS): readonly string[] {
  return ['-p', prompt, '--model', model, '--max-turns', maxTurns, '--max-budget-usd', BUDGET_USD, '--plugin-dir', PLUGIN_DIR, '--output-format', 'stream-json', '--verbose', '--debug-file', debugLog, '--allowedTools', ...allowed, '--disallowedTools', ...disallowed]
}
