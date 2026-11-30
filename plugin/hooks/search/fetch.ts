// Asks each library for the pages of a search: the first page of every request in one call per library, or the next page of each request where its cursor says.
// A library that is dead, slow or answers in a form the mod cannot read is named and left out; a library's cursor or form error is passed on to the agent.
import type { EngineInterface } from 'claude-code'

import type { RexLibrary } from '../../types'
import { callLibrary } from './call'
import type { LibraryAnswer, LibraryFailure } from './call'
import { HOUSE_LIBRARY } from './libraries'
import type { LibraryPlace, SearchCursor } from './cursor'
import type { JsonObject } from './form'
import type { Fetched, Item, LibraryResult } from './merge'

/** The library codes that the agent must act on, so the whole call is refused with them. */
const PASSED_ON = new Set(['bad_cursor', 'stale_cursor', 'bad_arguments'])

/** `failure` is the first failed call of the library, kept whole: its text is the library's own, and only the record holds it unframed. */
export type LibraryState = { readonly library: RexLibrary; readonly answered: boolean; readonly reason: string | null; readonly failure: LibraryFailure | null; readonly indexVersion: string | null }

export type Fetch = {
  /** The pages of each request, in library priority order. */
  readonly pages: ReadonlyMap<string, readonly Fetched[]>
  readonly libraries: readonly LibraryState[]
  /** The library error the agent reads in place of an answer, when one library answered such an error. */
  readonly passedOn: string | null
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

type Asked = { readonly library: RexLibrary; readonly priority: number; readonly requests: readonly string[]; readonly place: LibraryPlace; readonly answer: LibraryAnswer }

function searchArgs(forms: readonly JsonObject[], limit: number, cursor: string | null): Record<string, unknown> {
  return { requests: forms, limit, keep_hashes: true, ...(cursor === null ? {} : { cursor }) }
}

/** The calls of one search: one per library with every request, or, with a cursor, one per request and library that has more. */
async function ask($: EngineInterface, libraries: readonly RexLibrary[], forms: ReadonlyMap<string, JsonObject>, limit: number, cursor: SearchCursor | null): Promise<readonly Asked[]> {
  const ids = [...forms.keys()]
  const calls =
    cursor === null
      ? libraries.map((library, priority) => ({ library, priority, requests: ids, place: { cursor: null, skip: 0 } }))
      : ids.flatMap(id =>
          libraries.flatMap((library, priority) => {
            const place = cursor[id]?.places[library.name]
            return place === undefined ? [] : [{ library, priority, requests: [id], place }]
          }),
        )
  return Promise.all(
    calls.map(async one => {
      const sent = one.requests.map(id => forms.get(id) ?? {})
      return { ...one, answer: await callLibrary($, one.library, 'search', searchArgs(sent, limit, one.place.cursor)) }
    }),
  )
}

function stateOf(library: RexLibrary, asked: readonly Asked[]): LibraryState {
  const own = asked.filter(one => one.library.name === library.name)
  const failed = own.find(one => !one.answer.ok)
  const answered = own.find(one => one.answer.ok)
  const version: unknown = answered?.answer.ok === true && isObject(answered.answer.value) ? answered.answer.value['index_version'] : undefined
  return {
    library,
    answered: failed === undefined,
    reason: failed !== undefined && !failed.answer.ok ? failed.answer.reason : null,
    failure: failed !== undefined && !failed.answer.ok ? failed.answer : null,
    indexVersion: typeof version === 'string' ? version : null,
  }
}

export async function fetchPages($: EngineInterface, libraries: readonly RexLibrary[], forms: ReadonlyMap<string, JsonObject>, limit: number, cursor: SearchCursor | null): Promise<Fetch> {
  const asked = await ask($, libraries, forms, limit, cursor)
  const refusal = asked.find(one => !one.answer.ok && one.answer.code !== null && PASSED_ON.has(one.answer.code))
  // An outside library's message is its own text, so the agent reads only its code.
  const passedOn =
    refusal !== undefined && !refusal.answer.ok ? `library ${refusal.library.name} answered ${refusal.library.name === HOUSE_LIBRARY ? refusal.answer.reason : (refusal.answer.code ?? 'an error')}` : null
  const pages = new Map<string, Fetched[]>([...forms.keys()].map(id => [id, []]))
  const unreadable = new Set<string>()
  for (const one of [...asked].sort((a, b) => a.priority - b.priority)) {
    const value = one.answer.ok ? one.answer.value : undefined
    const results = isObject(value) && Array.isArray(value['results']) ? value['results'].map(resultOf) : []
    for (const id of one.answer.ok ? one.requests : []) {
      const found = results.find(result => result?.request === id)
      if (found === undefined || found === null) {
        unreadable.add(one.library.name)
        continue
      }
      pages.get(id)?.push({ library: one.library.name, place: one.place, result: found.result })
    }
  }
  const states = libraries
    .filter(library => asked.some(one => one.library.name === library.name))
    .map(library => stateOf(library, asked))
    .map(state => (state.answered && unreadable.has(state.library.name) ? { ...state, answered: false, reason: 'the library answered a result in a form the mod cannot read', failure: null } : state))
  return { pages, libraries: states, passedOn }
}
