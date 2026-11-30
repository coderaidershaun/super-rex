// Refuses the raw tools of the plugin's skill library server, and of each library server the config names, to every agent of an open job, so that agents of a job reach a library only through the mod's tools, which record, frame and gate each use.
// A person or another MCP client outside a job still calls the raw tools, because a library must work as an MCP server by itself.
import type { EngineInterface, On, Origin } from 'claude-code'

import type { RexBook, RexJob, RexJobLibrary, RexLibrary } from '../types'

import { errorText, isOpen, readBook } from './book/index'
import { jobOfLoop } from './gate/index'
import type { GateCheck, Parts } from './parts'
import { libraryOrder } from './search/libraries'
import { skillPlaces } from './skills/index'
import { failureName } from './tools/index'

/** The raw tools of the library server, as an agent sees and calls them. */
export const LIBRARY_TOOLS = ['mcp__plugin_super-rex_library__head', 'mcp__plugin_super-rex_library__search', 'mcp__plugin_super-rex_library__get'] as const

export const LIBRARY_GUARD_CHECKS: readonly GateCheck[] = LIBRARY_TOOLS.map(tool => ({
  name: `library-guard-${tool.slice(tool.lastIndexOf('__') + 2)}`,
  site: { kind: 'tool', tool },
  failure: 'closed',
}))

/** The check of the library servers a repo's config names: their tool names are known only once the config is read. */
export const CONFIGURED_GUARD_CHECK: GateCheck = { name: 'library-guard-configured', site: { kind: 'tool', tool: 'mcp__<configured library server>__head|search|get' }, failure: 'closed' }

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

/** The job whose agent makes the call when the call must be refused, else undefined: see `isRefusedCall`. */
function refusedJob(book: RexBook, agentId: string | undefined, origin: Origin, ownPlugin: string): RexJob | undefined {
  if (origin.plugin === ownPlugin || book.inert !== null) {
    return undefined
  }
  const job = jobOfLoop(book, agentId)
  return job !== undefined && isOpen(job) ? job : undefined
}

/**
 * True when the call must be refused: the loop that makes it is the builder or
 * a sub-agent of a job that is still open, and the call is not the mod's own.
 * The engine runs the mod's `$.mcp.call` of a library as a `tool.call` of the
 * raw tool, with the mod as its origin; the host alone sets the origin, so a
 * model's call, which the engine raises, can never carry it. An inert mod refuses nothing.
 */
export function isRefusedCall(book: RexBook, agentId: string | undefined, origin: Origin, ownPlugin: string): boolean {
  return refusedJob(book, agentId, origin, ownPlugin) !== undefined
}

const RAW_TOOLS = ['head', 'search', 'get'] as const
/** Every tool that could be a raw tool of a library server: only the config says which servers are libraries. */
const RAW_TOOL = new RegExp(`^mcp__.+__(?:${RAW_TOOLS.join('|')})$`)

/** The raw tools of an MCP server as an agent calls them: Claude Code spells the server's name with `_` for each character outside letters, digits, `_` and `-`. */
function rawToolsOf(server: string): readonly string[] {
  const spelled = server.replace(/[^A-Za-z0-9_-]/g, '_')
  return RAW_TOOLS.map(tool => `mcp__${spelled}__${tool}`)
}

function serverOf(library: RexLibrary): string | null {
  return library.reach?.kind === 'server' ? library.reach.server : null
}

/** The MCP server of a library as a job recorded it when it opened; null for a library that the mod runs itself, whose record names its command or its folder. */
function recordedServer(recorded: RexJobLibrary): string | null {
  return recorded.server.startsWith('command: ') || recorded.server.startsWith('folder: ') ? null : recorded.server
}

type Verdict = { readonly kind: 'pass' } | { readonly kind: 'refuse' } | { readonly kind: 'failed'; readonly reason: string }

/**
 * Whether a call of a tool named like a raw library tool is refused. A call
 * outside an open job passes with no read of the config. Inside one, a
 * server that the job recorded when it opened stays refused, so an agent of
 * the job cannot open it by taking the config or its entry away. The config
 * as it is now then decides; a libraries list the mod cannot read names no
 * server, so the call is refused.
 */
async function verdictOf($: EngineInterface, tool: string, agentId: string | undefined, origin: Origin): Promise<Verdict> {
  const job = refusedJob(await readBook($), agentId, origin, $.plugin.name)
  if (job === undefined) {
    return { kind: 'pass' }
  }
  if (LIBRARY_TOOLS.some(raw => raw === tool)) {
    return { kind: 'refuse' }
  }
  const isRecorded = (job.libraries ?? []).some(recorded => {
    const server = recordedServer(recorded)
    return server !== null && rawToolsOf(server).includes(tool)
  })
  if (isRecorded) {
    return { kind: 'refuse' }
  }
  const order = await libraryOrder($, await skillPlaces($, job))
  if (!order.ok) {
    return { kind: 'failed', reason: order.problem }
  }
  const isLibraryTool = order.libraries.some(library => {
    const server = serverOf(library)
    return server !== null && rawToolsOf(server).includes(tool)
  })
  return { kind: isLibraryTool ? 'refuse' : 'pass' }
}

export function register(on: On, parts: Parts): void {
  for (const check of [...LIBRARY_GUARD_CHECKS, CONFIGURED_GUARD_CHECK]) {
    parts.gateChecks.add(check)
  }

  // The mod's own `$.mcp.call` of a library server reaches this hook too: the engine runs it as a `tool.call` of the raw tool, so the origin decides.
  on('tool.call', { tool: RAW_TOOL }, async ($, e, next) => {
    let verdict: Verdict
    try {
      verdict = await verdictOf($, e.tool, e.agentId, next.origin)
    } catch (error) {
      return { deny: failedRefusal(e.tool, errorText(error)) }
    }
    if (verdict.kind === 'failed') {
      return { deny: failedRefusal(e.tool, verdict.reason) }
    }
    return verdict.kind === 'refuse' ? { deny: libraryRefusal() } : next(e)
  }).catch((_$, e, next) => (next.called ? next(e) : { deny: failedRefusal(e.tool, failureName(next.error)) }))
}
