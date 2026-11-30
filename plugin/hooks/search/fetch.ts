// Asks each library for the pages of a search: the first page of every request in one call per library, or the next page of each request where its cursor says, and with it the library's head for the names it holds and the folders it left out.
// A library that is dead, slow or answers in a form the mod cannot read is named and left out, as is a pinned library that answers another version than its pin; a library's cursor or form error is passed on to the agent.
import type { EngineInterface } from 'claude-code'

import type { RexLibrary } from '../../types'
import { callLibrary, callLibraryBatch } from './call'
import type { LibraryAnswer, LibraryCall, LibraryFailure } from './call'
import { shownIndexVersion } from './frame'
import { namesIn } from './heads'
import { isOwnLibrary } from './libraries'
import type { LibraryPlace, SearchCursor } from './cursor'
import type { JsonObject } from './form'
import type { Fetched, Item, LibraryResult } from './merge'

/** The library codes that the agent must act on, so the whole call is refused with them. */
const PASSED_ON = new Set(['bad_cursor', 'stale_cursor', 'bad_arguments'])

/**
 * One library as a search reached it. `failure` is its first failed search,
 * kept whole: its text is the library's own, and only the record holds it
 * unframed. `names` holds the skills the library is known to hold beyond its
 * shown pages, from its head and, for a held library, from its answer.
 */
export type LibraryState = {
  readonly library: RexLibrary
  readonly answered: boolean
  readonly reason: string | null
  readonly failure: LibraryFailure | null
  readonly indexVersion: string | null
  readonly names: readonly string[]
  readonly skipped: readonly string[]
}

export type Fetch = {
  /** The pages of each request, in library priority order. */
  readonly pages: ReadonlyMap<string, readonly Fetched[]>
  readonly libraries: readonly LibraryState[]
  /** The library error the agent reads in place of an answer, when one library answered such an error. */
  readonly passedOn: string | null
  /**
   * The names that an outside library holds by its head, for each one that a
   * cursor gave no search on this call and that comes before a searched
   * library: it has no more pages, and its skills still shadow a later library's.
   */
  readonly earlierNames: ReadonlyMap<string, readonly string[]>
}

function isObject(value: unknown): value is { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function objects(value: unknown): readonly Item[] {
  return Array.isArray(value) ? value.filter(isObject) : []
}

/** One result of a library's answer, or null when it does not have the form of a result. */
function resultOf(value: unknown): { readonly request: string; readonly result: LibraryResult } | null {
  if (!isObject(value) || typeof value['request'] !== 'string' || !Array.isArray(value['items'])) {
    return null
  }
  const more = value['more']
  const cursor = value['cursor']
  return {
    request: value['request'],
    result: {
      items: objects(value['items']),
      more: typeof more === 'number' && Number.isSafeInteger(more) && more >= 0 ? more : 0,
      cursor: typeof cursor === 'string' ? cursor : null,
      gaps: objects(value['gaps']),
      unrecognised: Array.isArray(value['unrecognised']) ? value['unrecognised'] : [],
      dropped: objects(value['dropped']),
      isOverBudget: value['over_budget'] === true,
    },
  }
}

type Search = { readonly requests: readonly string[]; readonly place: LibraryPlace }
type Asked = Search & { readonly library: RexLibrary; readonly answer: LibraryAnswer }
/** What one library answered: each search, and its head when the search asked one. */
type AskedLibrary = { readonly library: RexLibrary; readonly searches: readonly Asked[]; readonly head: LibraryAnswer | null }

function searchArgs(forms: readonly JsonObject[], limit: number, cursor: string | null): Record<string, unknown> {
  return { requests: forms, limit, keep_hashes: true, ...(cursor === null ? {} : { cursor }) }
}

/**
 * The head that goes with a library's search: the folders it left out, and for
 * an outside library the names it holds, so that it shadows a later library's
 * skill that its page does not show. The plugin library is asked no head: the
 * mod reads the folder it serves.
 */
function headCall(library: RexLibrary): LibraryCall | null {
  if (library.reach?.kind === 'folder') {
    return { tool: 'head', args: { include: ['skipped'] } }
  }
  return isOwnLibrary(library.name) ? null : { tool: 'head', args: { include: ['names', 'skipped'] } }
}

/** The searches of one library: one with every request, or, with a cursor, one for each request that has more of this library. */
function searchesOf(library: RexLibrary, ids: readonly string[], cursor: SearchCursor | null): readonly Search[] {
  if (cursor === null) {
    return [{ requests: ids, place: { cursor: null, skip: 0 } }]
  }
  return ids.flatMap(id => {
    const place = cursor[id]?.places[library.name]
    return place === undefined ? [] : [{ requests: [id], place }]
  })
}

/** Asks only the head of a library that has no search on this call: an outside library answers the names it holds; any other library is asked nothing, because the mod reads its folder. */
async function askNames($: EngineInterface, library: RexLibrary): Promise<AskedLibrary> {
  const head = library.reach?.kind === 'folder' ? null : headCall(library)
  return { library, searches: [], head: head === null ? null : await callLibrary($, library, head.tool, head.args) }
}

/** Asks one library its head and its searches in one batch, the head first. */
async function askLibrary($: EngineInterface, library: RexLibrary, searches: readonly Search[], forms: ReadonlyMap<string, JsonObject>, limit: number): Promise<AskedLibrary> {
  const head = headCall(library)
  const calls = searches.map(one => ({ tool: 'search', args: searchArgs(one.requests.map(id => forms.get(id) ?? {}), limit, one.place.cursor) }))
  const answers = await callLibraryBatch($, library, head === null ? calls : [head, ...calls])
  const searchAnswers = head === null ? answers : answers.slice(1)
  return {
    library,
    head: head === null ? null : (answers[0] ?? null),
    searches: searches.map((one, index) => ({ ...one, library, answer: searchAnswers[index] ?? { ok: false, reason: 'the library gave no answer to search', code: null, text: null } })),
  }
}

/** Every skill name in the results of a library's answers. */
function skillsAnswered(searches: readonly Asked[]): readonly string[] {
  return searches.flatMap(one => {
    const value = one.answer.ok ? one.answer.value : undefined
    const results: readonly unknown[] = isObject(value) && Array.isArray(value['results']) ? value['results'] : []
    return results.flatMap(result => (isObject(result) ? objects(result['items']) : [])).flatMap(item => (typeof item['skill'] === 'string' ? [item['skill']] : []))
  })
}

function versionOf(answer: LibraryAnswer): string | null {
  const version: unknown = answer.ok && isObject(answer.value) ? answer.value['index_version'] : undefined
  return typeof version === 'string' ? version : null
}

/** Why a pinned library that answers `version` is not used, or null when that is its pin or it has none. An outside version reaches the agent only in the form of one. */
export function heldText(library: RexLibrary, version: string | null): string | null {
  const pin = library.pin ?? null
  if (pin === null || version === pin) {
    return null
  }
  const shown = version === null ? null : shownIndexVersion(library.name, version)
  return `held: pinned ${pin}, the library answers ${shown ?? 'no version in the form of one'}`
}

/**
 * Why a pinned library is not used, or null: one of its answers gives another
 * version than its pin. Each answer is checked, so a version that moves while
 * a job runs is caught.
 */
function heldReason(library: RexLibrary, answered: readonly Asked[]): string | null {
  return answered.map(one => heldText(library, versionOf(one.answer))).find(reason => reason !== null) ?? null
}

type Reached = LibraryState & { readonly isHeld: boolean }

function stateOf(asked: AskedLibrary): Reached {
  const failed = asked.searches.find(one => !one.answer.ok)
  const answered = asked.searches.filter(one => one.answer.ok)
  const held = heldReason(asked.library, answered)
  const head = asked.head?.ok === true ? asked.head.value : undefined
  const state = { library: asked.library, indexVersion: answered.map(one => versionOf(one.answer)).find(version => version !== null) ?? null, names: namesIn(head, 'names'), skipped: namesIn(head, 'skipped') }
  if (held !== null) {
    // A held library still holds the skills it answered, so a later library cannot bring one of the same name in its place.
    return { ...state, answered: false, reason: held, failure: null, names: [...new Set([...state.names, ...skillsAnswered(answered)])], isHeld: true }
  }
  if (failed !== undefined && !failed.answer.ok) {
    return { ...state, answered: false, reason: failed.answer.reason, failure: failed.answer, isHeld: false }
  }
  return { ...state, answered: true, reason: null, failure: null, isHeld: false }
}

/**
 * `libraries` are the searched libraries of the caller's order, in that order.
 * Each is asked at once, so a dead or slow one costs at most one wait. With a
 * cursor, a library before the last searched one that has no search of its
 * own is asked its head alone: a later page must drop the same skills as the first.
 */
export async function fetchPages($: EngineInterface, libraries: readonly RexLibrary[], forms: ReadonlyMap<string, JsonObject>, limit: number, cursor: SearchCursor | null): Promise<Fetch> {
  const ids = [...forms.keys()]
  const planned = libraries.map(library => ({ library, searches: searchesOf(library, ids, cursor) }))
  const lastSearched = planned.findLastIndex(one => one.searches.length > 0)
  const all = await Promise.all(
    planned.map((one, index): Promise<AskedLibrary> => {
      if (one.searches.length > 0) {
        return askLibrary($, one.library, one.searches, forms, limit)
      }
      return index < lastSearched ? askNames($, one.library) : Promise.resolve({ library: one.library, searches: [], head: null })
    }),
  )
  const asked = all.filter(one => one.searches.length > 0)
  const earlierNames = new Map(all.filter(one => one.searches.length === 0 && one.head !== null).map(one => [one.library.name, namesIn(one.head?.ok === true ? one.head.value : undefined, 'names')]))
  const refusal = asked.flatMap(one => one.searches).find(one => !one.answer.ok && one.answer.code !== null && PASSED_ON.has(one.answer.code))
  // An outside library's message is its own text, so the agent reads only its code.
  const passedOn =
    refusal !== undefined && !refusal.answer.ok ? `library ${refusal.library.name} answered ${isOwnLibrary(refusal.library.name) ? refusal.answer.reason : (refusal.answer.code ?? 'an error')}` : null
  const pages = new Map<string, Fetched[]>([...forms.keys()].map(id => [id, []]))
  const states: LibraryState[] = []
  for (const library of asked) {
    const { isHeld, ...state } = stateOf(library)
    let isUnreadable = false
    for (const one of isHeld ? [] : library.searches) {
      const value = one.answer.ok ? one.answer.value : undefined
      const results = isObject(value) && Array.isArray(value['results']) ? value['results'].map(resultOf) : []
      for (const id of one.answer.ok ? one.requests : []) {
        const found = results.find(result => result?.request === id)
        if (found === undefined || found === null) {
          isUnreadable = true
          continue
        }
        pages.get(id)?.push({ library: library.library.name, place: one.place, result: found.result })
      }
    }
    states.push(state.answered && isUnreadable ? { ...state, answered: false, reason: 'the library answered a result in a form the mod cannot read', failure: null } : state)
  }
  return { pages, libraries: states, passedOn, earlierNames }
}
