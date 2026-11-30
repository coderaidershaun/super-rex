// Reads a file of a job's plan from the skill cache by the fingerprint its manifest recorded, and builds a lost copy again from its source.
// A brief must hold the file the plan checked, so a copy whose source now gives other text is never served as the planned one.
import type { EngineInterface } from 'claude-code'

import type { RexJob, RexSkillFile } from '../../types'
import { bareHex, cachedText, cacheText } from './cache'
import { readSource } from './sources'
import type { Asked, SourceFile, SourceRead, Walk } from './sources'

export type Planned =
  | { readonly kind: 'cached'; readonly entry: RexSkillFile; readonly text: string }
  /** The cache had lost the file; its source gave the same text again, which is now cached. */
  | { readonly kind: 'rebuilt'; readonly entry: RexSkillFile; readonly text: string }
  /** The cache had lost the file and its source now gives other text. */
  | { readonly kind: 'changed'; readonly entry: RexSkillFile; readonly found: SourceFile }
  | { readonly kind: 'failed'; readonly entry: RexSkillFile | null; readonly reason: string }

/** Why a source gave no file, in words that follow "got". */
export function sourceProblem(read: Exclude<SourceRead, { readonly kind: 'found' }>): string {
  switch (read.kind) {
    case 'missing':
    case 'shadowed':
      return 'no place that holds it'
    case 'outside':
      return `a path that leads outside its skill folder (${read.landed ?? 'nowhere'})`
    case 'not-text':
      return `${read.path}, which is not plain UTF-8 text`
    case 'broken':
      return `library ${read.library} answered a sha256 that its text does not have`
    case 'no-answer':
      return `library ${read.library} did not answer get: ${read.reason}`
    case 'pinned':
      return `library ${read.library} is pinned to ${read.pin}, head answers ${read.seen}`
    case 'bad-list':
      return read.problem
    default:
      return assertNever(read)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled source read: ${JSON.stringify(value)}`)
}

export function manifestEntry(job: RexJob, skill: string, file: string): RexSkillFile | undefined {
  return job.plan?.manifest.find(entry => entry.skill === skill && entry.file === file)
}

/** Which library gave a planned file, by its manifest entry: the one it names, none for a folder's file, and, for a manifest from before the record of version 2, which has no library key, the one the job's searches name. */
function askedOf(job: RexJob, entry: RexSkillFile): Asked {
  return entry.library === undefined ? { searchedBy: job } : { library: entry.library }
}

/** The planned file: from the cache, else read again from its source, which must give the text of the manifest's fingerprint for the copy to be cached. */
export async function plannedText($: EngineInterface, job: RexJob, walk: Walk, skill: string, file: string): Promise<Planned> {
  const entry = manifestEntry(job, skill, file)
  if (entry === undefined) {
    return { kind: 'failed', entry: null, reason: 'no entry of the plan manifest for it' }
  }
  const hex = bareHex(entry.hash)
  const cached = await cachedText($, job.repo, hex)
  if (cached !== null) {
    return { kind: 'cached', entry, text: cached }
  }
  // A manifest with no library key does not say which of its files a folder gave, so a library that does not answer passes the file on to the later folders; the check below still takes only the text the plan recorded.
  const read = await readSource($, walk, askedOf(job, entry), skill, file, entry.library === undefined ? 'ask-later-folders' : 'refuse')
  if (read.kind !== 'found') {
    return { kind: 'failed', entry, reason: sourceProblem(read) }
  }
  if (read.file.hex !== hex) {
    return { kind: 'changed', entry, found: read.file }
  }
  const written = await cacheText($, job.repo, hex, read.file.text)
  return written.ok ? { kind: 'rebuilt', entry, text: read.file.text } : { kind: 'failed', entry, reason: `a cache that could not be written: ${written.reason}` }
}
