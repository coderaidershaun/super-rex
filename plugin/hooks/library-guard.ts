// Refuses the raw tools of the plugin's skill library server to every agent of an open job, so that agents of a job reach the library only through the mod's tools, which record and gate each use.
// A person or another MCP client outside a job still calls the raw tools, because the library must work as an MCP server by itself.
import type { On, Origin } from 'claude-code'

import type { RexBook } from '../types'

import { errorText, isOpen, readBook } from './book/index'
import { jobOfLoop } from './gate/index'
import type { GateCheck, Parts } from './parts'
import { failureName } from './tools/index'

/** The raw tools of the library server, as an agent sees and calls them. */
export const LIBRARY_TOOLS = ['mcp__plugin_super-rex_library__head', 'mcp__plugin_super-rex_library__search', 'mcp__plugin_super-rex_library__get'] as const

export const LIBRARY_GUARD_CHECKS: readonly GateCheck[] = LIBRARY_TOOLS.map(tool => ({
  name: `library-guard-${tool.slice(tool.lastIndexOf('__') + 2)}`,
  site: { kind: 'tool', tool },
  failure: 'closed',
}))

const INSTRUCTION = [
  'Use the tools of the mod, so that the mod records each use of the library.',
  'To read a skill file, call rex_skill with the name of the skill.',
  'Add the name of the file when it is not SKILL.md.',
  'To search the library, call rex_skill_search, which the builder and the decision agents of a job may call.',
  'Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.',
].join(' ')

/** The refusal that an agent of a job reads in place of the raw tool's answer. */
export function libraryRefusal(): string {
  return `rex library guard: an agent of a job must not call the raw tools of the skill library. ${INSTRUCTION}`
}

/** The refusal when the guard cannot tell whether the caller is an agent of an open job: it fails closed. */
function failedRefusal(tool: string, reason: string): string {
  return `rex library guard: the check of ${tool} failed (${reason}), so the call is refused. An agent of a job must not call the raw tools of the skill library. ${INSTRUCTION}`
}

/**
 * True when the call must be refused: the loop that makes it is the builder or
 * a sub-agent of a job that is still open, and the call is not the mod's own.
 * The engine runs the mod's `$.mcp.call` of the library as a `tool.call` of the
 * raw tool, with the mod as its origin; the host alone sets the origin, so a
 * model's call, which the engine raises, can never carry it. An inert mod refuses nothing.
 */
export function isRefusedCall(book: RexBook, agentId: string | undefined, origin: Origin, ownPlugin: string): boolean {
  if (origin.plugin === ownPlugin || book.inert !== null) {
    return false
  }
  const job = jobOfLoop(book, agentId)
  return job !== undefined && isOpen(job)
}

const RAW_TOOL = new RegExp(`^(?:${LIBRARY_TOOLS.join('|')})$`)

export function register(on: On, parts: Parts): void {
  for (const check of LIBRARY_GUARD_CHECKS) {
    parts.gateChecks.add(check)
  }

  // The mod's own `$.mcp.call` of the library server reaches this hook too: the engine runs it as a `tool.call` of the raw tool, so the origin decides.
  on('tool.call', { tool: RAW_TOOL }, async ($, e, next) => {
    let isRefused: boolean
    try {
      isRefused = isRefusedCall(await readBook($), e.agentId, next.origin, $.plugin.name)
    } catch (error) {
      return { deny: failedRefusal(e.tool, errorText(error)) }
    }
    return isRefused ? { deny: libraryRefusal() } : next(e)
  }).catch((_$, e, next) => (next.called ? next(e) : { deny: failedRefusal(e.tool, failureName(next.error)) }))
}
