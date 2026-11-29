// One call of a skill library through the engine's own connection: at most 10 seconds, and a library that is dead, slow or fails is named with its reason, never thrown.
import type { EngineInterface, McpToolResult } from 'claude-code'

import { errorText } from '../book/index'
import type { RexLibrary } from '../../types'
import { HOUSE_LIBRARY } from './libraries'

/** As long as `rex doctor` waits for a library's `head`. */
export const LIBRARY_WAIT_MS = 10_000

/** An error code as the library servers spell one; any other text in that place is the library's own words. */
const ERROR_CODE = /^[a-z_]{1,40}$/

/**
 * A library's answer as parsed JSON, or why there is none. `code` is the
 * library's own error code when it answered one, and `text` the part of
 * `reason` that the library wrote, which an outside library's agent must not read as instructions.
 */
export type LibraryFailure = { readonly ok: false; readonly reason: string; readonly code: string | null; readonly text: string | null }
export type LibraryAnswer = { readonly ok: true; readonly value: unknown } | LibraryFailure

/** The reason an agent reads: the whole reason for the house library, and for an outside one only the words of the mod and the library's error code. */
export function shownReason(library: string, failure: LibraryFailure): string {
  if (library === HOUSE_LIBRARY || failure.text === null) {
    return failure.reason
  }
  return failure.code === null ? 'the library answered text that the mod cannot read' : `the library answered the error ${failure.code}`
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

type Settled = { readonly kind: 'answered'; readonly result: McpToolResult } | { readonly kind: 'failed'; readonly error: unknown } | { readonly kind: 'timeout' }

/**
 * Calls `tool` of the library. The wait is a timer and not a sleep, because
 * the hook's own budget stands still while the call is in flight.
 */
export async function callLibrary($: EngineInterface, library: RexLibrary, tool: string, args: Record<string, unknown>): Promise<LibraryAnswer> {
  let timer: { readonly cancel: () => void } | undefined
  const late = new Promise<Settled>(resolve => {
    timer = $.clock.after(LIBRARY_WAIT_MS, () => resolve({ kind: 'timeout' }))
  })
  const call = $.mcp.call(library.server, tool, args).then(
    (result): Settled => ({ kind: 'answered', result }),
    (error: unknown): Settled => ({ kind: 'failed', error }),
  )
  const settled = await Promise.race([call, late])
  timer?.cancel()
  if (settled.kind === 'timeout') {
    return { ok: false, reason: 'timeout', code: null, text: null }
  }
  if (settled.kind === 'failed') {
    return { ok: false, reason: await deadReason($, library.server, settled.error), code: null, text: null }
  }
  const text = textOf(settled.result)
  if (settled.result.isError) {
    return failedAnswer(text)
  }
  const value = parsed(text)
  return value === undefined ? { ok: false, reason: `the library answered text that is not JSON: ${text.slice(0, 80)}`, code: null, text: text.slice(0, 80) } : { ok: true, value }
}
