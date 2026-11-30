// One call of a skill library, by the way the library is reached: the engine's own connection for an MCP server, one run of `rex skills serve` for a command or a folder.
// Each call waits at most 10 seconds, and a library that is dead, slow or fails is named with its reason, never thrown.
import type { EngineInterface, McpToolResult } from 'claude-code'

import { errorText } from '../book/index'
import type { RexLibrary } from '../../types'
import { isOwnLibrary } from './libraries'
import { runServe } from './stdio'
import type { StdioAnswer, StdioCall } from './stdio'

/** As long as `rex doctor` waits for a library's `head`. */
export const LIBRARY_WAIT_MS = 10_000

/** An error code as the library servers spell one; any other text in that place is the library's own words. */
const ERROR_CODE = /^[a-z_]{1,40}$/

/**
 * A library's answer as parsed JSON, or why there is none. `code` is the
 * library's own error code when it answered one, and `text` the part of
 * `reason` that the library wrote, which an outside library's agent must not
 * read as instructions. `own` is the mod's words for a failure that has such
 * text and no code.
 */
export type LibraryFailure = { readonly ok: false; readonly reason: string; readonly code: string | null; readonly text: string | null; readonly own?: string }
export type LibraryAnswer = { readonly ok: true; readonly value: unknown } | LibraryFailure

/** One call of a batch: the tool and its arguments. */
export type LibraryCall = StdioCall

/** The reason an agent reads: the whole reason for one of the plugin's own libraries, and for an outside one only the words of the mod and the library's error code. */
export function shownReason(library: string, failure: LibraryFailure): string {
  if (isOwnLibrary(library) || failure.text === null) {
    return failure.reason
  }
  if (failure.code !== null) {
    return `the library answered the error ${failure.code}`
  }
  return failure.own ?? 'the library answered text that the mod cannot read'
}

function textOf(result: McpToolResult): string {
  return result.content.map(block => (block.type === 'text' ? (block.text ?? '') : '')).join('')
}

function parsed(text: string): unknown {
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

/** The library's error text is `{"code": "...", "message": "..."}`; any other text is its own reason. */
function failedAnswer(text: string): LibraryAnswer {
  const value = parsed(text)
  const code: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'code') : undefined
  const message: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'message') : undefined
  if (typeof code === 'string' && ERROR_CODE.test(code)) {
    return { ok: false, reason: typeof message === 'string' ? `${code}: ${message}` : code, code, text: typeof message === 'string' ? message : null }
  }
  const trimmed = text.trim()
  return trimmed === '' ? { ok: false, reason: 'the library answered an error with no text', code: null, text: null } : { ok: false, reason: trimmed, code: null, text: trimmed }
}

/** Why a call to a server failed: the engine's one word when the server is not connected, else the error itself. */
async function deadReason($: EngineInterface, server: string, error: unknown): Promise<string> {
  try {
    const connected = await $.mcp.connect(server)
    return connected.isConnected ? errorText(error) : connected.reason
  } catch (connectError) {
    if (connectError instanceof Error) {
      return errorText(error)
    }
    throw connectError
  }
}

/** The answer that a tool result's text gives: an error by its code, else its JSON. */
function answerOfText(text: string, isError: boolean): LibraryAnswer {
  if (isError) {
    return failedAnswer(text)
  }
  const value = parsed(text)
  return value === undefined ? { ok: false, reason: `the library answered text that is not JSON: ${text.slice(0, 80)}`, code: null, text: text.slice(0, 80) } : { ok: true, value }
}

type Settled<T> = { readonly kind: 'answered'; readonly result: T } | { readonly kind: 'failed'; readonly error: unknown } | { readonly kind: 'timeout' }

/**
 * Waits for `call` at most 10 seconds. The wait is a timer and not a sleep,
 * because the hook's own budget stands still while the call is in flight.
 */
async function settledInTime<T>($: EngineInterface, call: Promise<T>): Promise<Settled<T>> {
  let timer: { readonly cancel: () => void } | undefined
  const late = new Promise<Settled<T>>(resolve => {
    timer = $.clock.after(LIBRARY_WAIT_MS, () => resolve({ kind: 'timeout' }))
  })
  const settled = await Promise.race([
    call.then(
      (result): Settled<T> => ({ kind: 'answered', result }),
      (error: unknown): Settled<T> => ({ kind: 'failed', error }),
    ),
    late,
  ])
  timer?.cancel()
  return settled
}

const TIMEOUT: LibraryFailure = { ok: false, reason: 'timeout', code: null, text: null }

async function callServer($: EngineInterface, server: string, tool: string, args: Record<string, unknown>): Promise<LibraryAnswer> {
  const settled = await settledInTime($, $.mcp.call(server, tool, args))
  if (settled.kind === 'timeout') {
    return TIMEOUT
  }
  if (settled.kind === 'failed') {
    return { ok: false, reason: await deadReason($, server, settled.error), code: null, text: null }
  }
  return answerOfText(textOf(settled.result), settled.result.isError)
}

function answerOfStdio(answer: StdioAnswer): LibraryAnswer {
  if (answer.kind === 'result') {
    return answerOfText(answer.text, answer.isError)
  }
  return { ok: false, reason: answer.text === null ? answer.own : `${answer.own}: ${answer.text}`, code: null, text: answer.text, own: answer.own }
}

/** The argv that serves a library the mod runs itself: the config's command as given, or the server over a local folder under the library's name. */
function serveArgv(library: RexLibrary): readonly string[] | null {
  if (library.reach?.kind === 'command') {
    return library.reach.argv
  }
  return library.reach?.kind === 'folder' ? ['rex', 'skills', 'serve', '--name', library.name, '--library', library.reach.dir] : null
}

/**
 * Calls several tools of one library and answers each in order: at once for
 * an MCP server, and in one run of the command for a library the mod runs
 * itself, so a search and the head that goes with it cost one process.
 */
export async function callLibraryBatch($: EngineInterface, library: RexLibrary, calls: readonly LibraryCall[]): Promise<readonly LibraryAnswer[]> {
  const argv = serveArgv(library)
  if (argv === null) {
    const server = library.reach?.kind === 'server' ? library.reach.server : library.server
    return Promise.all(calls.map(call => callServer($, server, call.tool, call.args)))
  }
  // A command of a config runs in the repo of that config, which is not the session root for a job that a master opened in another repo.
  const cwd = (library.reach?.kind === 'command' ? library.reach.cwd : undefined) ?? (await $.session.root())
  const settled = await settledInTime($, runServe($, argv, cwd, calls, LIBRARY_WAIT_MS))
  if (settled.kind === 'timeout') {
    return calls.map(() => TIMEOUT)
  }
  if (settled.kind === 'failed') {
    const reason = errorText(settled.error)
    return calls.map(() => ({ ok: false, reason, code: null, text: null }))
  }
  return settled.result.map(answerOfStdio)
}

/** Calls `tool` of the library. */
export async function callLibrary($: EngineInterface, library: RexLibrary, tool: string, args: Record<string, unknown>): Promise<LibraryAnswer> {
  const [answer] = await callLibraryBatch($, library, [{ tool, args }])
  return answer ?? { ok: false, reason: `the library gave no answer to ${tool}`, code: null, text: null }
}
