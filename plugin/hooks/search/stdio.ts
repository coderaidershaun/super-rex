// One run of `rex skills serve` for a library the mod reaches by a command and not through Claude Code: the calls of one tool use go in on stdin as JSON-RPC lines, and the server answers each by its id and exits.
// A local folder changes with each job and a missing one stops the server, so no server of it can start with the session; one short run for each tool use reads the folder as it is now.
import type { EngineInterface } from 'claude-code'

export type StdioCall = { readonly tool: string; readonly args: Record<string, unknown> }

/**
 * What the server answered to one call: the text of its tool result, or why
 * there is none. `own` is the mod's words for the failure, and `text` the
 * server's, which an agent must not read as instructions.
 */
export type StdioAnswer = { readonly kind: 'result'; readonly text: string; readonly isError: boolean } | { readonly kind: 'failed'; readonly own: string; readonly text: string | null }

const INITIALIZE = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'super-rex', version: '1' } } }
const INITIALIZED = { jsonrpc: '2.0', method: 'notifications/initialized' }
/** The id of the first tool call: 1 is the id of `initialize`. */
const FIRST_CALL_ID = 2

function stdinOf(calls: readonly StdioCall[]): string {
  const lines = [INITIALIZE, INITIALIZED, ...calls.map((call, index) => ({ jsonrpc: '2.0', id: FIRST_CALL_ID + index, method: 'tools/call', params: { name: call.tool, arguments: call.args } }))]
  return lines.map(line => `${JSON.stringify(line)}\n`).join('')
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Reflect.get(value, key) : undefined
}

/** The lines of stdout that are JSON-RPC answers, by their id; any other line is left out. */
function answersById(stdout: string): ReadonlyMap<number, unknown> {
  const answers = new Map<number, unknown>()
  for (const line of stdout.split('\n')) {
    let value: unknown
    try {
      value = line.trim() === '' ? undefined : JSON.parse(line)
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error
      }
      continue
    }
    const id = field(value, 'id')
    if (typeof id === 'number') {
      answers.set(id, value)
    }
  }
  return answers
}

/** The text blocks of an MCP tool result joined, as the engine gives the text of a server's result. */
function resultText(result: unknown): string {
  const content = field(result, 'content')
  const blocks: readonly unknown[] = Array.isArray(content) ? content : []
  return blocks
    .map(block => {
      const text = field(block, 'text')
      return field(block, 'type') === 'text' && typeof text === 'string' ? text : ''
    })
    .join('')
}

function answerOf(line: unknown, tool: string): StdioAnswer {
  if (line === undefined) {
    return { kind: 'failed', own: `the library command gave no answer to ${tool}`, text: null }
  }
  const error = field(line, 'error')
  if (error !== undefined) {
    const message = field(error, 'message')
    return { kind: 'failed', own: `the library command refused ${tool}`, text: typeof message === 'string' ? message : null }
  }
  const result = field(line, 'result')
  return { kind: 'result', text: resultText(result), isError: field(result, 'isError') === true }
}

/**
 * Runs `argv` once in `cwd` with every call on stdin and answers each call in
 * order. A run that exits with another code than 0 fails every call with its
 * first stderr line; a run that cannot start or outlives `timeoutMs` rejects.
 */
export async function runServe($: EngineInterface, argv: readonly string[], cwd: string, calls: readonly StdioCall[], timeoutMs: number): Promise<readonly StdioAnswer[]> {
  const ran = await $.process.run(argv, { cwd, stdin: stdinOf(calls), timeoutMs })
  if (ran.exitCode !== 0) {
    const line = ran.stderr.split('\n')[0]?.trim() ?? ''
    return calls.map(() => ({ kind: 'failed', own: `the library command exited ${String(ran.exitCode)}`, text: line === '' ? null : line }))
  }
  const answers = answersById(ran.stdout)
  return calls.map((call, index) => answerOf(answers.get(FIRST_CALL_ID + index), call.tool))
}
