// rex_skill_search: the decision agents of a job and its builder search every skill library of the one order through the mod, which adds the repo facts, merges the libraries and records each call.
// A worker of a job does not search: it reports the skill it lacks. A session with no open job may search, and nothing is recorded.
import type { EngineInterface, On, ToolCallResult } from 'claude-code'

import type { RexBook, RexJob, RexJson, RexLibrary, RexSearchedRequest } from '../../types'
import { candidateOf } from '../assign/cards'
import { fail, isOpen, libraryConfigFailure, readBook, recordSearch } from '../book/index'
import type { SearchRequest } from '../book/index'
import type { Parts } from '../parts'
import { PRE_PLAN_ROLES } from '../pipeline/manifests'
import { callerIn } from '../tools/caller'
import { isRefused } from '../tools/args'
import { toolFailed } from '../tools/index'
import { skillPlaces } from '../skills/index'
import { callLibrary, shownReason } from './call'
import { decodeCursor, encodeCursor, keysSeen, shortHash } from './cursor'
import type { SearchCursor } from './cursor'
import { readRepoFacts } from './facts'
import type { Fetch } from './fetch'
import { fetchPages, heldText } from './fetch'
import { agentFacts, evidenceOf, searchArgs, sentForm, TOOL } from './form'
import type { JsonObject, SearchArgs } from './form'
import { framedResult, outsideNote, shownIndexVersion, withoutHashes } from './frame'
import { isOwnLibrary, libraryOrder, searchedLibraries } from './libraries'
import { mergePage, pageKeys } from './merge'
import { holdersOf } from './shadow'
import type { MergedPage } from './merge'
import { SEARCH_TOOL } from './entry'

export { SEARCH_TOOL }

/** The roles of a job's sub-agents that choose its skills; every other sub-agent works with the skills its brief names. */
const SEARCH_ROLES = ['decision-maker', 'decision-challenger'] as const

type Searcher = NonNullable<RexSearchedRequest['by']>

type Access = { readonly kind: 'record'; readonly job: RexJob; readonly agentId: string; readonly by: Searcher } | { readonly kind: 'answer' } | { readonly kind: 'refuse'; readonly text: string }

function workerRefusal(job: RexJob, role: string | null): string {
  return [
    `${TOOL}: only the builder of a job and its ${SEARCH_ROLES.join(' and ')} agents may search, got an agent of job ${job.id} with role ${role ?? 'none'}.`,
    'Do not search for skills during your task. Do your task with the skills that your brief names.',
    'If you lack a skill, name it in your output, with the case that needed it, so that the builder can add it.',
  ].join(' ')
}

/** Who may search and whether the call is recorded: the builder and the decision agents of an open job are recorded, a worker is refused, a caller with no open job is answered. */
function accessOf(book: RexBook, agentId: string | undefined): Access {
  const caller = callerIn(book, agentId)
  const job = caller.job
  if (job === null || !isOpen(job)) {
    return { kind: 'answer' }
  }
  if (caller.kind === 'builder') {
    return { kind: 'record', job, agentId: agentId ?? 'main', by: 'builder' }
  }
  const run = book.runs.find(each => each.agentId === agentId)
  const role = run?.role ?? (job.plan === null ? (PRE_PLAN_ROLES.find(each => each === run?.task) ?? null) : null)
  const searcher = SEARCH_ROLES.find(each => each === role)
  return searcher === undefined ? { kind: 'refuse', text: workerRefusal(job, role) } : { kind: 'record', job, agentId: agentId ?? 'main', by: searcher }
}

/** The vocabulary of the plugin library and of each outside library, from `head` with the terms; a local folder has none of its own. An outside library's terms are its text, so they are marked as data, and a pinned library whose head answers another version than its pin is held and gives none. */
async function serveVocabulary($: EngineInterface, searched: readonly RexLibrary[]): Promise<ToolCallResult> {
  const libraries = searched.filter(library => library.reach?.kind !== 'folder')
  const answers = await Promise.all(libraries.map(library => callLibrary($, library, 'head', { include: ['vocabulary'] })))
  const listed = libraries.map((library, index) => {
    const head = answers[index]
    if (head === undefined || !head.ok) {
      return { library: library.name, answered: false, reason: head === undefined ? 'not asked' : shownReason(library.name, head), vocabulary: null, terms: null, ...messagePart(library.name, head?.ok === false ? head.text : null) }
    }
    const field = (key: string): unknown => (typeof head.value === 'object' && head.value !== null ? Reflect.get(head.value, key) : undefined)
    const answered = field('version')
    const held = heldText(library, typeof answered === 'string' ? answered : null)
    if (held !== null) {
      // The terms of a version that nobody reviewed are not used, as its skills are not.
      return { library: library.name, answered: false, reason: held, vocabulary: null, terms: null }
    }
    const vocabulary = field('vocabulary')
    const terms = withoutHashes(field('terms') ?? null)
    const version = typeof vocabulary === 'string' ? shownIndexVersion(library.name, vocabulary) : null
    const base = { library: library.name, answered: true, reason: null, vocabulary: version }
    return isOwnLibrary(library.name) ? { ...base, terms } : { ...base, data: { note: outsideNote(library.name), terms, ...(version === vocabulary ? {} : { vocabulary: withoutHashes(vocabulary) }) } }
  })
  return { result: JSON.stringify({ libraries: listed }) }
}

/** The words an outside library wrote into its error, in a data part beside the reason; nothing for one of the plugin's own libraries, whose reason holds them. */
function messagePart(library: string, text: string | null): { readonly data?: RexJson } {
  return isOwnLibrary(library) || text === null ? {} : { data: { note: outsideNote(library), message: text } }
}

/** Each library as the record keeps it: the reason whole, as the library gave it. */
function recordedLibraries(fetch: Fetch): readonly { readonly library: string; readonly server: string; readonly answered: boolean; readonly reason: string | null; readonly index_version: string | null }[] {
  return fetch.libraries.map(state => ({ library: state.library.name, server: state.library.server, answered: state.answered, reason: state.reason, index_version: state.indexVersion }))
}

/** Each library as the agent reads it: an outside library's own words only in a data part, and the folders it left out when its head named some. */
function shownLibraries(fetch: Fetch): readonly RexJson[] {
  return fetch.libraries.map(state => {
    const name = state.library.name
    const reason = state.failure === null ? state.reason : shownReason(name, state.failure)
    const skipped = state.skipped.length === 0 ? {} : { skipped: [...state.skipped] }
    return { library: name, answered: state.answered, reason, index_version: shownIndexVersion(name, state.indexVersion), ...skipped, ...messagePart(name, state.failure?.text ?? null) }
  })
}

function cursorProblem(args: SearchArgs, cursor: SearchCursor): string | null {
  const named = Object.keys(cursor).sort()
  const given = args.requests.map(request => request.id).sort()
  const isSame = named.length === given.length && named.every((id, index) => id === given[index])
  return isSame ? null : `${TOOL}: the cursor goes on with request ${named.join(', ')}, got requests ${given.join(', ')}; call it again with requests that hold only ${named.join(', ')}, as you sent them first`
}

function recordedRequest(id: string, form: JsonObject, args: SearchArgs, page: MergedPage, isCapped: boolean): SearchRequest {
  const request = args.requests.find(each => each.id === id) ?? { id, form: {} }
  return {
    id,
    form,
    agent_facts: agentFacts(request),
    evidence: evidenceOf(request),
    candidates: page.shown.map((one, rank) => {
      const slot = one.item['slot']
      const sha256 = one.item['sha256']
      return { skill: one.skill, library: one.library, tier: one.tier, slot: typeof slot === 'string' ? slot : '', sha256: typeof sha256 === 'string' ? sha256 : null, rank }
    }),
    dropped: page.dropped.map(one => ({ skill: one.skill, library: one.library, reason: one.reason })),
    more: page.more,
    ...(isCapped ? { facts_capped: true } : {}),
  }
}

async function serveSearch($: EngineInterface, event: { readonly agentId?: string }): Promise<ToolCallResult> {
  const book = await readBook($)
  const access = accessOf(book, event.agentId)
  if (access.kind === 'refuse') {
    await fail($, { kind: 'caller-not-allowed', tool: TOOL, caller: event.agentId ?? 'main' })
    return { deny: access.text }
  }
  const args = searchArgs(event)
  if (isRefused(args)) {
    await fail($, { kind: 'bad-argument', tool: TOOL, argument: 'arguments', value: args.refused })
    return { deny: args.refused }
  }
  const places = await skillPlaces($, access.kind === 'record' ? access.job : null)
  const order = await libraryOrder($, places)
  if (!order.ok) {
    await fail($, libraryConfigFailure(TOOL, order.problem))
    return { deny: `${TOOL}: ${order.problem}` }
  }
  const libraries = await searchedLibraries($, order.libraries)
  if (args.isVocabulary) {
    return serveVocabulary($, libraries)
  }
  const cursor = args.cursor === null ? null : decodeCursor(args.cursor)
  if (args.cursor !== null && cursor === null) {
    return { deny: `${TOOL}: bad_cursor: the cursor cannot be read, got ${args.cursor.slice(0, 80)}; search again without it` }
  }
  const problem = cursor === null ? null : cursorProblem(args, cursor)
  if (problem !== null) {
    return { deny: problem }
  }
  const repo = access.kind === 'record' ? access.job.repo : await $.session.root()
  const facts = await readRepoFacts($, repo)
  const forms = new Map(args.requests.map(request => [request.id, sentForm(request, facts)]))
  const fetched = await fetchPages($, libraries, forms, args.limit, cursor)
  if (fetched.passedOn !== null) {
    return { deny: `${TOOL}: ${fetched.passedOn}; IF the code is bad_cursor or stale_cursor, THEN search again without the cursor, ELSE correct the request form` }
  }
  // The listed skills are never searched, and their names still shadow a later library's skill.
  const holders = await holdersOf(
    $,
    order.libraries.filter(library => library.place === 'listed' || libraries.includes(library)),
    fetched,
    places.pluginRoot,
  )
  const results: RexJson[] = []
  const merged: { readonly id: string; readonly page: MergedPage }[] = []
  for (const request of args.requests) {
    const pages = fetched.pages.get(request.id) ?? []
    const seen = cursor?.[request.id]?.seen ?? []
    const page = mergePage(pages, args.limit, await keysSeen(pageKeys(pages), seen), holders)
    const nextSeen = [...seen, ...(await Promise.all(page.shownKeys.map(shortHash)))]
    merged.push({ id: request.id, page })
    results.push(framedResult(request.id, page, Object.keys(page.places).length === 0 ? null : encodeCursor(request.id, page.places, nextSeen)))
  }
  if (access.kind === 'record') {
    const requests = merged.map(one => recordedRequest(one.id, forms.get(one.id) ?? {}, args, one.page, facts.isCapped))
    const cards = merged.map(one => ({ request: one.id, candidates: one.page.shown.map((shown, rank) => candidateOf(shown.item, shown.library, rank)) }))
    await recordSearch($, access.job.id, access.agentId, { limit: args.limit, cursor: args.cursor, libraries: recordedLibraries(fetched), requests, by: access.by, cards })
  }
  return { result: JSON.stringify({ results, libraries: shownLibraries(fetched) }) }
}

export function register(on: On, parts: Parts): void {
  parts.tools.add(SEARCH_TOOL)
  on('tool.call', { tool: 'mcp__super-rex__rex_skill_search' }, ($, e) => serveSearch($, e)).catch(($, _e, next) => toolFailed($, TOOL, next.error))
}
