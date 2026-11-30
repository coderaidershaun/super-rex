// Serves skill files by name through rex_skill, so no agent reads a skill by a path that changes with each plugin version.
// A file of the job's plan comes from the cache; any other comes from its source in the one order of libraries, and a file whose hash differs from its card is served marked changed, or refused when its library is pinned.
import type { EngineInterface, On, ToolCallResult } from 'claude-code'

import type { RexBook, RexJob, RexSkillSource } from '../../types'
import { cardHash } from '../assign/cards'
import { fail, isOpen, readBook, recordSkillOpen } from '../book/index'
import type { Parts, ToolEntry } from '../parts'
import { bareHex, cacheText } from './cache'
import { manifestEntry, plannedText } from './planned'
import { nameProblem } from './resolve'
import type { SkillPlaces } from './resolve'
import { newestCard, pinnedText, readSource, shownHex, startWalk, walkOrder } from './sources'
import type { Asked, SourceFile, SourceRead, Walk } from './sources'

export { hashText, resolveSkill } from './resolve'

export const SKILL_TOOL: ToolEntry = {
  name: 'rex_skill',
  description:
    'Reads one file of a skill by its name: SKILL.md, or another .md file inside the skill. Answers skill, file, source, library_unanswered (when the library did not answer and a folder gave the file), library (for a file a library gave) and hash, and changed=yes when the file differs from the one your job searched, then a blank line and the text. With no name: the skills block, tier text and Return block your brief is missing.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'The skill name, such as rex-code-tdd.' },
      file: { type: 'string', description: 'A .md file inside the skill; default SKILL.md.' },
      library: { type: 'string', description: 'The library that rex_skill_search named for the skill; left out, the library of the skill in the searches of your job, else each library in order.' },
    },
  },
  isDeferred: false,
  callers: ['main', 'builder', 'master', 'agent'],
}

/** The job whose worktree a caller works in: its run's job, or the job it owns. */
function jobOfCaller(book: RexBook, agentId: string | undefined): RexJob | undefined {
  const builder = agentId ?? 'main'
  const owned = book.jobs.find(job => isOpen(job) && job.owner.session === book.session && job.owner.builder === builder)
  const runJob = agentId === undefined ? undefined : book.runs.find(run => run.agentId === agentId)?.job
  return owned ?? book.jobs.find(job => job.id === runJob)
}

/** The person's home folder; a session whose environment cannot be read has no personal skills folder, and the other folders still serve. */
async function homeOf($: EngineInterface): Promise<string | null> {
  try {
    return (await $.env.get('HOME')) ?? null
  } catch (error) {
    if (error instanceof Error) {
      return null
    }
    throw error
  }
}

/** The folders a caller's skills come from: the session root, its job's worktree, the plugin, and the person's home. */
export async function skillPlaces($: EngineInterface, job: RexJob | null | undefined): Promise<SkillPlaces> {
  const root = await $.session.root()
  return { repo: job?.repo ?? root, worktree: job?.worktree ?? null, pluginRoot: $.plugin.root, home: await homeOf($) }
}

function textOf(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

/** The file as the skill holds it: skill text names a file `<skill>/<file>.md`, so a file that starts with the skill's own name and a slash is that file of the skill. */
function fileInSkill(name: string, file: string): string {
  return name !== '' && file.startsWith(`${name}/`) ? file.slice(name.length + 1) : file
}

const TAIL = 'name a skill of plugin/skills, plugin/library, .rex/skills or .claude/skills'

/** The refusal for a file the skill does not hold: the files it does hold, so the next call names one. */
function missingText(name: string, asked: string, file: string, holds: readonly string[]): string {
  const head = `rex_skill: no skill ${name} holds ${file}, got ${name}/${asked}`
  return holds.length === 0 ? `${head}; ${TAIL}` : `${head}; call it again with a file of ${name}: ${holds.join(', ')}`
}

/**
 * The refusal for a skill that an earlier place holds than the named library:
 * the fix names the place whose copy is served. The mod never asks the named
 * library, so the text says that library holds the skill only when a search of
 * the job returned it from there.
 */
function shadowedText(job: RexJob | undefined, name: string, file: string, read: Extract<SourceRead, { readonly kind: 'shadowed' }>): string {
  const isHeldByNamed = newestCard(job, name, read.library) !== undefined
  const head = isHeldByNamed
    ? `rex_skill: ${name} of library ${read.library} is shadowed by ${name} of library ${read.by}, which comes first in the order of libraries, got library ${read.library}`
    : `rex_skill: ${name} is held by library ${read.by}, which comes first in the order of libraries, got library ${read.library}`
  if (read.holds === null) {
    return `${head}; call it again with library ${read.by}`
  }
  const files = read.holds.length === 0 ? 'SKILL.md' : read.holds.join(', ')
  return `${head}; ${name} of ${read.by} holds no ${file}: call it again with library ${read.by} and a file of ${name}: ${files}`
}

/** `unanswered` names a library that did not answer, which the lookup passed by to serve the file from a later folder. */
type Served = {
  readonly skill: string
  readonly file: string
  readonly source: RexSkillSource
  readonly library: string | null
  readonly hash: string
  readonly text: string
  readonly isChanged: boolean
  readonly unanswered: string | null
}

function servedOf(found: SourceFile, isChanged: boolean): Served {
  return { skill: found.skill, file: found.file, source: found.source, library: found.library, hash: `sha256:${found.hex}`, text: found.text, isChanged, unanswered: null }
}

/** A library's text that was read again or on demand goes to the cache under its own fingerprint; the answer stands even when the cache cannot be written. */
async function cacheServed($: EngineInterface, repo: string, found: SourceFile): Promise<void> {
  if (found.library === null) {
    return
  }
  const written = await cacheText($, repo, found.hex, found.text)
  if (!written.ok) {
    await fail($, { kind: 'cache-failed', tool: 'rex_skill', skill: found.skill, file: found.file, reason: written.reason })
  }
}

type Lookup = { readonly ok: true; readonly served: Served } | { readonly ok: false; readonly deny: string }

/** What a call asks for: `asked` is the file as the caller spelled it, `file` the file inside the skill. */
type Wanted = { readonly name: string; readonly asked: string; readonly file: string; readonly library: string | null }

/** A changed file of a pinned library is refused, never served: `where` says which fingerprint it differs from. */
async function pinnedChange($: EngineInterface, found: SourceFile, pin: string, where: string): Promise<Lookup> {
  const library = found.library ?? found.from
  await fail($, { kind: 'library-pinned', tool: 'rex_skill', library, pin, seen: `sha256:${found.hex}` })
  return { ok: false, deny: `rex_skill: ${found.skill}/${found.file} of library ${library} changed after the ${where}; ${library} is pinned, so a changed file is not served: tell the person` }
}

/** A file of the plan: the cached copy, else its source again; a followed source that now gives other text is served marked changed, and the plan stays as it is. */
async function fromPlan($: EngineInterface, job: RexJob, walk: Walk, wanted: Wanted): Promise<Lookup | null> {
  if (manifestEntry(job, wanted.name, wanted.file) === undefined) {
    return null
  }
  const planned = await plannedText($, job, walk, wanted.name, wanted.file)
  switch (planned.kind) {
    case 'cached':
    case 'rebuilt': {
      const { entry } = planned
      return { ok: true, served: { skill: entry.skill, file: entry.file, source: entry.source, library: entry.library ?? null, hash: entry.hash, text: planned.text, isChanged: false, unanswered: null } }
    }
    case 'changed': {
      const { found, entry } = planned
      if (found.pin !== null) {
        return pinnedChange($, found, found.pin, `plan, got sha256 ${found.hex} where the plan recorded ${bareHex(entry.hash)}`)
      }
      await cacheServed($, job.repo, found)
      return { ok: true, served: servedOf(found, true) }
    }
    case 'failed':
      return null
    default:
      return assertNever(planned)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled planned file: ${JSON.stringify(value)}`)
}

async function badList($: EngineInterface, problem: string): Promise<Lookup> {
  await fail($, { kind: 'library-config-bad', tool: 'rex_skill', key: 'libraries', value: problem })
  return { ok: false, deny: `rex_skill: ${problem}` }
}

/** A file from its source in the one order; it is compared with the newest card of the library that held it. */
async function fromSource($: EngineInterface, job: RexJob | undefined, walk: Walk, wanted: Wanted): Promise<Lookup> {
  const { name, asked, file } = wanted
  const order = await walkOrder($, walk)
  if (!order.ok) {
    return badList($, order.problem)
  }
  if (wanted.library !== null && !order.libraries.some(library => library.name === wanted.library)) {
    await fail($, { kind: 'bad-argument', tool: 'rex_skill', argument: 'library', value: wanted.library })
    return { ok: false, deny: `rex_skill: no library ${wanted.library}, got library ${wanted.library}; leave library out, or name super-rex` }
  }
  const from: Asked = wanted.library === null ? { searchedBy: job } : { library: wanted.library }
  // A listed skill has no library copy, so while the library does not answer it is still read from its folder; a file the job holds a fingerprint for is not.
  const known = newestCard(job, name, wanted.library)
  const isExpected = (job !== undefined && manifestEntry(job, name, file) !== undefined) || (known !== undefined && cardHash(known.card, file) !== null)
  const read = await readSource($, walk, from, name, file, isExpected ? 'refuse' : 'ask-later-folders')
  const path = `${name}/${file}`
  switch (read.kind) {
    case 'found': {
      const card = newestCard(job, name, read.file.from)
      const expected = card === undefined ? null : cardHash(card.card, file)
      const isChanged = expected !== null && expected !== read.file.hex
      if (card !== undefined && expected !== null && isChanged && read.file.pin !== null) {
        return pinnedChange($, read.file, read.file.pin, `search, got sha256 ${read.file.hex} where search ${card.call} gave ${shownHex(read.file.from, expected)}`)
      }
      await cacheServed($, walk.places.repo, read.file)
      if (read.unanswered !== null) {
        await fail($, { kind: 'library-get-failed', tool: 'rex_skill', library: read.unanswered.library, skill: name, file, reason: read.unanswered.reason })
      }
      return { ok: true, served: { ...servedOf(read.file, isChanged), unanswered: read.unanswered?.library ?? null } }
    }
    case 'missing':
      return { ok: false, deny: missingText(name, asked, file, read.holds) }
    case 'shadowed':
      await fail($, { kind: 'bad-argument', tool: 'rex_skill', argument: 'library', value: read.library })
      return { ok: false, deny: shadowedText(job, name, file, read) }
    case 'outside':
      await fail($, { kind: 'bad-argument', tool: 'rex_skill', argument: 'name', value: path })
      return { ok: false, deny: `rex_skill: ${path} leads outside its skill folder, got ${read.landed ?? 'a path that leads nowhere'}; ${TAIL}` }
    case 'not-text':
      await fail($, { kind: 'bad-argument', tool: 'rex_skill', argument: 'name', value: path })
      return { ok: false, deny: `rex_skill: ${read.path} is not plain UTF-8 text, got a byte order mark or a broken byte; save it as UTF-8 with no byte order mark` }
    case 'broken':
      await fail($, { kind: 'library-broken', tool: 'rex_skill', library: read.library, skill: name, file })
      return { ok: false, deny: `rex_skill: library ${read.library} answered ${path} with sha256 ${read.said}, got text whose sha256 is ${read.own}; the library is broken: tell the person` }
    case 'no-answer':
      await fail($, { kind: 'library-get-failed', tool: 'rex_skill', library: read.library, skill: name, file, reason: read.reason })
      return { ok: false, deny: `rex_skill: library ${read.library} did not answer get for ${path}, got ${read.reason}; call rex_skill again` }
    case 'pinned':
      await fail($, { kind: 'library-pinned', tool: 'rex_skill', library: read.library, pin: read.pin, seen: read.seen })
      return { ok: false, deny: `rex_skill: ${pinnedText(read, walk.places.repo)}` }
    case 'bad-list':
      return badList($, read.problem)
    default:
      return assertNever(read)
  }
}

async function serveSkill($: EngineInterface, event: { readonly agentId?: string; readonly [key: string]: unknown }): Promise<ToolCallResult> {
  const name = textOf(event['name'], '')
  const asked = textOf(event['file'] ?? 'SKILL.md', String(event['file']))
  const file = fileInSkill(name, asked)
  const problem = nameProblem(name, file)
  if (problem !== null) {
    await fail($, { kind: 'bad-argument', tool: 'rex_skill', argument: 'name', value: `${name}/${asked}` })
    return { deny: `rex_skill: ${problem}, got ${name}/${asked}; call it with a skill name such as rex-code-tdd and a file such as SKILL.md` }
  }
  const library = event['library'] === undefined ? null : textOf(event['library'], String(event['library']))
  const book = await readBook($)
  const job = jobOfCaller(book, event.agentId)
  const walk = startWalk(await skillPlaces($, job))
  const wanted: Wanted = { name, asked, file, library }
  const looked = (job === undefined ? null : await fromPlan($, job, walk, wanted)) ?? (await fromSource($, job, walk, wanted))
  if (!looked.ok) {
    return { deny: looked.deny }
  }
  const found = looked.served
  await recordSkillOpen($, event.agentId ?? 'main', { skill: found.skill, file: found.file, hash: found.hash, how: 'rex_skill', library: found.library, changed: found.isChanged })
  const lines = [
    `skill=${found.skill}`,
    `file=${found.file}`,
    `source=${found.source}`,
    ...(found.unanswered === null ? [] : [`library_unanswered=${found.unanswered}`]),
    ...(found.library === null ? [] : [`library=${found.library}`]),
    `hash=${found.hash}`,
    ...(found.isChanged ? ['changed=yes'] : []),
  ]
  return { result: `${lines.join('\n')}\n\n${found.text}` }
}

export function register(on: On, parts: Parts): void {
  parts.tools.add(SKILL_TOOL)
  on('tool.call', { tool: 'mcp__super-rex__rex_skill' }, ($, e) => serveSkill($, e)).catch(async ($, _e, next) => {
    await fail($, { kind: 'authority-check-failed', check: 'rex_skill', error: next.error.message ?? next.error.kind })
    return { deny: `rex: rex_skill failed (${next.error.kind}); refused` }
  })
}
