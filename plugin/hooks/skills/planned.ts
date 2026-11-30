// Reads a file of a job's plan from the skill cache by the fingerprint its manifest recorded, and builds a lost copy again from its source.
// A brief must hold the file the plan checked, so a copy whose source now gives other text is never served as the planned one.
import type { EngineInterface } from 'claude-code'

import type { RexJob, RexSkillFile } from '../../types'
import { bareHex, cachedText, cacheText } from './cache'
import type { SkillPlaces } from './resolve'
import { libraryFor, readSource } from './sources'
import type { SourceFile, SourceRead } from './sources'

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
      return 'no place that holds it'
    case 'outside':
      return `a path that leads outside its skill folder (${read.landed ?? 'nowhere'})`
    case 'not-text':
      return `${read.path}, which is not plain UTF-8 text`
    case 'broken':
      return `library ${read.library} answered a sha256 that its text does not have`
    case 'no-answer':
      return `library ${read.library} did not answer get: ${read.reason}`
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

/** The planned file: from the cache, else read again from its source, which must give the text of the manifest's fingerprint for the copy to be cached. */
export async function plannedText($: EngineInterface, job: RexJob, places: SkillPlaces, skill: string, file: string): Promise<Planned> {
  const entry = manifestEntry(job, skill, file)
  if (entry === undefined) {
    return { kind: 'failed', entry: null, reason: 'no entry of the plan manifest for it' }
  }
  const hex = bareHex(entry.hash)
  const cached = await cachedText($, job.repo, hex)
  if (cached !== null) {
    return { kind: 'cached', entry, text: cached }
  }
  // A manifest written before the record of version 2 has no library key: its library files came from the house library, which is asked again. Only `library: null`, a folder's file, skips it.
  const library = entry.library === null ? null : await libraryFor($, job, skill, entry.library ?? null)
  const read = await readSource($, places, library, skill, file)
  if (read.kind !== 'found') {
    return { kind: 'failed', entry, reason: sourceProblem(read) }
  }
  if (read.file.hex !== hex) {
    return { kind: 'changed', entry, found: read.file }
  }
  const written = await cacheText($, job.repo, hex, read.file.text)
  return written.ok ? { kind: 'rebuilt', entry, text: read.file.text } : { kind: 'failed', entry, reason: `a cache that could not be written: ${written.reason}` }
}
