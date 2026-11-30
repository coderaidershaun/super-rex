// Test support for skill libraries: the shared exchanges of the real `rex skills serve`, answered by tool to the mod's one run of the command or to its MCP call.
// The answers are the server's own, recorded from a real run, so a test of the mod reads what the server really sends.
import type { McpContentBlock, McpToolResult } from 'claude-code'

import type { McpAnswer, McpCall, ProcessAnswer, ProcessCall } from '../book/kit'
import { mcpText } from '../book/kit'
import { sharedJson } from '../book/shared'
import { jsonField, parsedJson } from '../tools/binary'

const FIXTURE = 'fixtures/shared/libraries/exchange.json'

/** One exchange: the lines a client sends on stdin, and the server's answer to each tool call, in id order. */
export type Exchange = {
  readonly name: string
  readonly folder: string
  readonly argv: readonly string[]
  readonly stdin: readonly string[]
  readonly stdout: readonly string[]
}

export class MissingExchangeError extends Error {
  readonly exchange: string

  constructor(exchange: string) {
    super(`no exchange ${exchange} in ${FIXTURE}; give the name of one of its exchanges`)
    this.name = 'MissingExchangeError'
    this.exchange = exchange
  }
}

function texts(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((one): one is string => typeof one === 'string') : []
}

function exchangeOf(value: unknown): Exchange | null {
  const name = jsonField(value, 'name')
  const folder = jsonField(value, 'folder')
  if (typeof name !== 'string' || typeof folder !== 'string') {
    return null
  }
  return { name, folder, argv: texts(jsonField(value, 'argv')), stdin: texts(jsonField(value, 'stdin')), stdout: texts(jsonField(value, 'stdout')) }
}

/** The exchange of the shared fixture that serves the library of this name. */
export function exchange(name: string): Exchange {
  const all = jsonField(sharedJson(FIXTURE), 'exchanges')
  const found = (Array.isArray(all) ? all : []).map(exchangeOf).find(one => one?.name === name)
  if (found === undefined || found === null) {
    throw new MissingExchangeError(name)
  }
  return found
}

/** A tool call as a line of stdin names it. */
type Request = { readonly id: unknown; readonly method: string; readonly tool: string | null; readonly args: unknown }

function requestOf(text: string): Request | null {
  const value = parsedJson(text)
  const method = jsonField(value, 'method')
  if (typeof method !== 'string') {
    return null
  }
  const params = jsonField(value, 'params')
  const tool = jsonField(params, 'name')
  return { id: jsonField(value, 'id'), method, tool: typeof tool === 'string' ? tool : null, args: jsonField(params, 'arguments') }
}

function isSameFile(asked: unknown, recorded: unknown): boolean {
  return jsonField(asked, 'skill') === jsonField(recorded, 'skill') && jsonField(asked, 'file') === jsonField(recorded, 'file')
}

/** The server's recorded result for a tool call: by its tool, and for `get` also by its skill and file; a `get` the exchange does not hold answers `not_found`, as the server does. */
function resultFor(recorded: Exchange, tool: string, args: unknown): unknown {
  const answers = recorded.stdout.map(parsedJson)
  for (const request of recorded.stdin.map(requestOf)) {
    if (request === null || request.tool !== tool || (tool === 'get' && !isSameFile(args, request.args))) {
      continue
    }
    const answer = answers.find(one => jsonField(one, 'id') === request.id)
    if (answer !== undefined) {
      return jsonField(answer, 'result')
    }
  }
  if (tool === 'get') {
    return mcpText(JSON.stringify({ code: 'not_found', message: `no file ${JSON.stringify(jsonField(args, 'file'))} in skill ${JSON.stringify(jsonField(args, 'skill'))}` }), true)
  }
  return mcpText(JSON.stringify({ code: 'bad_arguments', message: `the exchange ${recorded.name} holds no ${tool} call` }), true)
}

/** The `--name` of a `rex skills serve` argv, or null for any other command. */
function servedName(argv: readonly string[]): string | null {
  const isServe = argv[0] === 'rex' && argv[1] === 'skills' && argv[2] === 'serve'
  const at = argv.indexOf('--name')
  const name = at < 0 ? undefined : argv[at + 1]
  return isServe && name !== undefined ? name : null
}

/** Answers each run of `rex skills serve` whose `--name` names one of `exchanges`: one stdout line for each line of its stdin that has an id, as the server answers it. */
export function stdioAnswer(exchanges: readonly Exchange[]): (call: ProcessCall) => ProcessAnswer {
  return call => {
    const name = servedName(call.argv)
    const recorded = exchanges.find(one => one.name === name)
    if (recorded === undefined) {
      return { reject: `no rex skills serve exchange answers ${call.argv.join(' ')} in this test` }
    }
    const lines = (call.stdin ?? '').split('\n').flatMap(text => {
      const request = requestOf(text)
      if (request === null || request.id === undefined) {
        return []
      }
      const result = request.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'super-rex-skills', version: 'test' } } : resultFor(recorded, request.tool ?? '', request.args)
      return [JSON.stringify({ jsonrpc: '2.0', id: request.id, result })]
    })
    return { exitCode: 0, stdout: lines.map(line => `${line}\n`).join(''), stderr: '' }
  }
}

function blockOf(value: unknown): McpContentBlock | null {
  const type = jsonField(value, 'type')
  const text = jsonField(value, 'text')
  return typeof type === 'string' ? { type, ...(typeof text === 'string' ? { text } : {}) } : null
}

function toolResultOf(value: unknown): McpToolResult {
  const content = jsonField(value, 'content')
  const blocks = (Array.isArray(content) ? content : []).map(blockOf).filter((one): one is McpContentBlock => one !== null)
  return { content: blocks, isError: jsonField(value, 'isError') === true }
}

/** Answers `head`, `search` and `get` of an MCP server from an exchange, as that server would; for the world's `mcpAnswer` of one server name. */
export function exchangeServer(recorded: Exchange): (call: McpCall) => McpAnswer {
  return call => toolResultOf(resultFor(recorded, call.tool, call.args))
}
