// The version of each skill library when a job opens: `head` answers it, else the job goes on with the last known version and says that the library is stale.
// A pinned library whose head answers another version than its pin is held, and a library names the folders it left out for want of a SKILL.md.
import type { EngineInterface } from 'claude-code'

import type { RexBook, RexJobLibrary, RexLibrary } from '../../types'
import { readBinary } from '../tools/binary'
import { callLibrary, shownReason } from './call'
import { shownIndexVersion } from './frame'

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

/** A folder name as a library's head lists one it left out: the form of a skill name, so no other text reaches a line of the job. */
const FOLDER_NAME = /^[a-z0-9][a-z0-9-]{0,99}$/

/** The names a head lists under `key`, each once and sorted; any other value in that place is left out. */
export function namesIn(head: unknown, key: string): readonly string[] {
  const list: unknown = typeof head === 'object' && head !== null ? Reflect.get(head, key) : undefined
  const names = Array.isArray(list) ? list.filter((name: unknown): name is string => typeof name === 'string' && FOLDER_NAME.test(name)) : []
  return [...new Set(names)].sort()
}

/** True for a library the mod runs itself, whose head it asks in the same run for the folders it left out. */
function isRunByMod(library: RexLibrary): boolean {
  return library.reach?.kind === 'folder' || library.reach?.kind === 'command'
}

async function versionOf($: EngineInterface, book: RexBook, library: RexLibrary): Promise<RexJobLibrary> {
  const head = await callLibrary($, library, 'head', isRunByMod(library) ? { include: ['skipped'] } : {})
  const answered: unknown = head.ok && typeof head.value === 'object' && head.value !== null ? Reflect.get(head.value, 'version') : undefined
  // The builder reads the version in its lines, so an outside library's version counts only in the form of one.
  const version = typeof answered === 'string' && answered !== '' ? shownIndexVersion(library.name, answered) : null
  const pin = library.pin ?? null
  const skipped = head.ok ? namesIn(head.value, 'skipped') : []
  const kept = { ...(pin === null ? {} : { pin }), ...(skipped.length === 0 ? {} : { skipped }) }
  if (version !== null) {
    const isHeld = pin !== null && version !== pin
    return { library: library.name, server: library.server, version, stale: false, reason: isHeld ? `held: pinned ${pin}` : null, ...kept }
  }
  // The builder reads this reason in its lines, so an outside library's own words stay out of it.
  const reason = head.ok ? 'the library answered head with no version' : shownReason(library.name, head)
  return { library: library.name, server: library.server, version: await lastKnown($, book, library.name), stale: true, reason, ...kept }
}

/** Asks every library at once, so a dead or slow one costs at most one wait. `libraries` are the searched libraries of the caller's order. */
export async function libraryVersions($: EngineInterface, book: RexBook, libraries: readonly RexLibrary[]): Promise<readonly RexJobLibrary[]> {
  return Promise.all(libraries.map(library => versionOf($, book, library)))
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** True for a pinned library whose head answered another version than its pin: the job does not use it. */
function isHeld(one: RexJobLibrary): boolean {
  return !one.stale && one.pin !== undefined && one.pin !== null && one.version !== one.pin
}

/** The lines of rex_job_open: a version line for each library, then the stale lines when one did not answer, a line for each pinned library that moved, and one for each library that left folders out. */
export function libraryLines(libraries: readonly RexJobLibrary[]): readonly string[] {
  const stale = libraries.filter(one => one.stale)
  return [
    ...libraries.map(one => `library.${one.library}=${one.version ?? 'none'}`),
    ...(stale.length === 0 ? [] : ['library_stale=yes', ...stale.map(one => `library_stale.${one.library}=${oneLine(one.reason ?? 'unknown')}`)]),
    ...libraries.filter(isHeld).map(one => `library_held.${one.library}=pinned ${one.pin ?? ''}, head answers ${one.version ?? 'none'}`),
    ...libraries.filter(one => (one.skipped ?? []).length > 0).map(one => `library_skipped.${one.library}=${(one.skipped ?? []).join(',')}`),
  ]
}
