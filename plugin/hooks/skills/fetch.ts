// Gets each file that a plan names once by the one order of libraries, checks its fingerprint and writes it to the cache, so a plan records only files that every later brief can be built from.
import type { EngineInterface } from 'claude-code'

import type { RexJob, RexLibrary, RexSkillFile, RexTask } from '../../types'
import { cardHash } from '../assign/cards'
import type { RexFailure } from '../book/failure'
import { bareHex, cachedText, cacheFolder, cacheText } from './cache'
import type { SkillPlaces } from './resolve'
import { isFolderLibrary, isHeldBefore, newestCard, pinnedText, readSource, shownHex, startWalk, walkOrder } from './sources'
import type { SourceFile, Walk } from './sources'

const TOOL = 'rex_job_plan'

/** A file a plan names, with the first task that names it. */
export type NamedFile = { readonly skill: string; readonly file: string; readonly task: string }

/** A `skills` entry: a skill in full is its SKILL.md, and `<skill>/<file>` is that file of the skill. */
export function skillEntry(entry: string): { readonly skill: string; readonly file: string } {
  const slash = entry.indexOf('/')
  return slash < 0 ? { skill: entry, file: 'SKILL.md' } : { skill: entry.slice(0, slash), file: entry.slice(slash + 1) }
}

/** Every file a plan names, once each: each task's skills, then its open-when items. */
export function planFiles(tasks: readonly RexTask[]): readonly NamedFile[] {
  const named = tasks.flatMap(task => [
    ...task.skills.map(entry => ({ ...skillEntry(entry), task: task.id })),
    ...task.openWhen.map(open => ({ skill: open.skill, file: open.file ?? 'SKILL.md', task: task.id })),
  ])
  return named.filter((one, index) => named.findIndex(other => other.skill === one.skill && other.file === one.file) === index)
}

export type PlanFiles =
  | { readonly ok: true; readonly manifest: readonly RexSkillFile[]; readonly fetched: number; readonly cached: number; readonly fromFolder: number }
  | { readonly ok: false; readonly refused: string; readonly failure: RexFailure }

type Refused = { readonly ok: false; readonly refused: string; readonly failure: RexFailure }
type One = { readonly ok: true; readonly entry: RexSkillFile; readonly how: 'fetched' | 'cached' | 'from-folder' } | Refused

function refusal(text: string, failure: RexFailure): Refused {
  return { ok: false, refused: `${TOOL}: ${text}`, failure }
}

function entryOf(file: SourceFile): RexSkillFile {
  return { skill: file.skill, file: file.file, hash: `sha256:${file.hex}`, source: file.source, library: file.library }
}

/**
 * The expected fingerprint of a file: the one its card gives, from the newest
 * search of the library that held it. A card describes its own library's
 * file, so a fork in a folder is never checked against the card of the
 * library skill it replaces. A file that the plan holds already but the cache
 * lost is checked the same way, and the refusal then names the hash the plan
 * recorded.
 */
function fingerprintProblem(job: RexJob, named: NamedFile, found: SourceFile, recorded: RexSkillFile | undefined): One | null {
  const library = found.from
  const card = newestCard(job, named.skill, library)
  const expected = card === undefined ? null : cardHash(card.card, named.file)
  if (card === undefined || expected === null || expected === found.hex) {
    return null
  }
  const path = `${named.skill}/${named.file}`
  const failure: RexFailure = { kind: 'fingerprint-mismatch', tool: TOOL, skill: named.skill, file: named.file, expected, got: found.hex }
  if (recorded !== undefined) {
    return refusal(
      `${path} of library ${library} changed after the plan, got sha256 ${found.hex} where the plan recorded ${bareHex(recorded.hash)}; search again for task ${named.task}, then call rex_job_plan with amend: true for task ${named.task}`,
      failure,
    )
  }
  return refusal(
    `${path} of library ${library} changed after the search, got sha256 ${found.hex} where search ${card.call} gave ${shownHex(library, expected)}; search again for task ${named.task}, then call rex_assign and rex_job_plan again`,
    failure,
  )
}

/**
 * A file the cache holds under a fingerprint the job knows already: the
 * manifest's, else the card's when no earlier place shadows the card's
 * library for it. A card of a local folder is never served from the cache:
 * the folder is read, so the plan holds the file as it is now.
 */
async function fromCache($: EngineInterface, job: RexJob, walk: Walk, libraries: readonly RexLibrary[], named: NamedFile, recorded: RexSkillFile | undefined): Promise<RexSkillFile | null> {
  if (recorded !== undefined) {
    return (await cachedText($, job.repo, bareHex(recorded.hash))) === null ? null : { ...recorded, library: recorded.library ?? null }
  }
  const card = newestCard(job, named.skill)
  const hex = card === undefined ? null : cardHash(card.card, named.file)
  if (card === undefined || hex === null || isFolderLibrary(libraries, card.card.library)) {
    return null
  }
  if ((await isHeldBefore($, libraries, walk.places.pluginRoot, card.card.library, named.skill, named.file)) || (await cachedText($, job.repo, hex)) === null) {
    return null
  }
  return { skill: named.skill, file: named.file, hash: `sha256:${hex}`, source: 'plugin', library: card.card.library }
}

function badList(problem: string): Refused {
  return refusal(problem, { kind: 'library-config-bad', tool: TOOL, key: 'libraries', value: problem })
}

async function oneFile($: EngineInterface, job: RexJob, walk: Walk, libraries: readonly RexLibrary[], named: NamedFile): Promise<One> {
  const recorded = job.plan?.manifest.find(file => file.skill === named.skill && file.file === named.file)
  const cached = await fromCache($, job, walk, libraries, named, recorded)
  if (cached !== null) {
    return { ok: true, entry: cached, how: 'cached' }
  }
  const path = `${named.skill}/${named.file}`
  const read = await readSource($, walk, { searchedBy: job }, named.skill, named.file)
  switch (read.kind) {
    case 'bad-list':
      return badList(read.problem)
    case 'pinned':
      return refusal(pinnedText(read, job.repo), { kind: 'library-pinned', tool: TOOL, library: read.library, pin: read.pin, seen: read.seen })
    case 'missing':
    case 'shadowed':
    case 'outside':
      return refusal(`no skill ${named.skill} holds ${named.file}, got ${path}; name a skill that rex_skill_search returned, or one of .rex/skills, plugin/skills or .claude/skills`, {
        kind: 'bad-argument',
        tool: TOOL,
        argument: 'skills',
        value: path,
      })
    case 'not-text':
      return refusal(`${read.path} is not plain UTF-8 text, got a byte order mark or a broken byte; save it as UTF-8 with no byte order mark`, { kind: 'bad-argument', tool: TOOL, argument: 'skills', value: read.path })
    case 'broken':
      return refusal(`library ${read.library} answered ${path} with sha256 ${read.said}, got text whose sha256 is ${read.own}; the library is broken: tell the person`, {
        kind: 'library-broken',
        tool: TOOL,
        library: read.library,
        skill: named.skill,
        file: named.file,
      })
    case 'no-answer':
      return refusal(`library ${read.library} did not answer get for ${path}, got ${read.reason}; call rex_job_plan again: nothing is recorded`, {
        kind: 'library-get-failed',
        tool: TOOL,
        library: read.library,
        skill: named.skill,
        file: named.file,
        reason: read.reason,
      })
    case 'found': {
      const problem = fingerprintProblem(job, named, read.file, recorded)
      if (problem !== null) {
        return problem
      }
      const written = await cacheText($, job.repo, read.file.hex, read.file.text)
      if (!written.ok) {
        return refusal(`the skill cache ${cacheFolder(job.repo)} could not be written, got ${written.reason}; make the folder writable and call rex_job_plan again: nothing is recorded`, {
          kind: 'cache-failed',
          tool: TOOL,
          skill: named.skill,
          file: named.file,
          reason: written.reason,
        })
      }
      return { ok: true, entry: entryOf(read.file), how: read.file.library === null ? 'from-folder' : 'fetched' }
    }
    default:
      return assertNever(read)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled source read: ${JSON.stringify(value)}`)
}

/**
 * Each named file in order, from the cache when it holds a fingerprint the
 * job knows, else from its source, checked and written to the cache. The first
 * refusal ends the walk; files written before it stay, each under its checked
 * fingerprint.
 */
export async function fetchPlanFiles($: EngineInterface, job: RexJob, places: SkillPlaces, named: readonly NamedFile[]): Promise<PlanFiles> {
  const walk = startWalk(places)
  const order = await walkOrder($, walk)
  if (!order.ok) {
    return badList(order.problem)
  }
  const manifest: RexSkillFile[] = []
  const counts = { fetched: 0, cached: 0, 'from-folder': 0 }
  for (const one of named) {
    const got = await oneFile($, job, walk, order.libraries, one)
    if (!got.ok) {
      return got
    }
    manifest.push(got.entry)
    counts[got.how] += 1
  }
  return { ok: true, manifest, fetched: counts.fetched, cached: counts.cached, fromFolder: counts['from-folder'] }
}
