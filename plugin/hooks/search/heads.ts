// The version of each skill library when a job opens: `head` answers it, else the job goes on with the last known version and says that the library is stale.
import type { EngineInterface } from 'claude-code'

import type { RexBook, RexJobLibrary, RexLibrary } from '../../types'
import { readBinary } from '../tools/binary'
import { callLibrary, shownReason } from './call'
import { librariesOf } from './libraries'

/** The newest version of the library that a job of this session recorded, or null. */
function versionInBook(book: RexBook, library: string): string | null {
  const known = book.jobs
    .filter(job => job.owner.session === book.session)
    .flatMap(job => (job.libraries ?? []).filter(one => one.library === library && one.version !== null).map(one => ({ version: one.version, at: job.createdAt })))
    .sort((a, b) => b.at - a.at)
  return known[0]?.version ?? null
}

/** The newest version the store recorded in any job; a store that cannot answer leaves it unknown. */
async function versionInStore($: EngineInterface, library: string): Promise<string | null> {
  const read = await readBinary($, ['rex', 'skills', 'last-version', '--library', library])
  if (!read.ok) {
    return null
  }
  const version = read.stdout.split('\n').find(line => line.startsWith('version='))?.slice('version='.length).trim()
  return version === undefined || version === '' || version === 'none' ? null : version
}

async function lastKnown($: EngineInterface, book: RexBook, library: string): Promise<string | null> {
  const inBook = versionInBook(book, library)
  if (inBook !== null || book.storage === 'off') {
    return inBook
  }
  return versionInStore($, library)
}

async function versionOf($: EngineInterface, book: RexBook, library: RexLibrary): Promise<RexJobLibrary> {
  const head = await callLibrary($, library, 'head', {})
  const version: unknown = head.ok && typeof head.value === 'object' && head.value !== null ? Reflect.get(head.value, 'version') : undefined
  if (typeof version === 'string' && version !== '') {
    return { library: library.name, server: library.server, version, stale: false, reason: null }
  }
  // The builder reads this reason in its lines, so an outside library's own words stay out of it.
  const reason = head.ok ? 'the library answered head with no version' : shownReason(library.name, head)
  return { library: library.name, server: library.server, version: await lastKnown($, book, library.name), stale: true, reason }
}

/** Asks every library at once, so a dead or slow one costs at most one wait. */
export async function libraryVersions($: EngineInterface, book: RexBook): Promise<readonly RexJobLibrary[]> {
  const libraries = await librariesOf($)
  return Promise.all(libraries.map(library => versionOf($, book, library)))
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** The lines of rex_job_open: a version line for each library, then the stale lines when one did not answer. */
export function libraryLines(libraries: readonly RexJobLibrary[]): readonly string[] {
  const stale = libraries.filter(one => one.stale)
  return [
    ...libraries.map(one => `library.${one.library}=${one.version ?? 'none'}`),
    ...(stale.length === 0 ? [] : ['library_stale=yes', ...stale.map(one => `library_stale.${one.library}=${oneLine(one.reason ?? 'unknown')}`)]),
  ]
}
