// Test support for rex_assign: the world of the shared record-2 fixture (its cards in the book as one search of task T2, its overlay, the cap setting) and the decision events of the shared batch.
import type { On } from 'claude-code'

import type { RexBook, RexCandidate, RexDecision, RexSearchedRequest } from '../../types'
import { ROOT } from '../book/kit'
import type { World } from '../book/kit'
import { sharedJson } from '../book/shared'
import { seededBook } from '../tools/act-kit'
import { jsonField } from '../tools/binary'
import { events } from '../search/search-kit'
import { candidateOf } from './cards'
import { TABLE_TEXT } from './table.fixture'

export const RECORD_2: unknown = sharedJson('fixtures/shared/assign/record-2.json')
export const BATCH_2: unknown = sharedJson('fixtures/shared/ingest/batch-record-2.json')
export const ASSIGN = 'mcp__super-rex__rex_assign'
export const STATUS = 'mcp__super-rex__rex_status'
export const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
export const OVERLAY_PATH = `${ROOT}/.rex/assign.json`

function field(value: unknown, ...path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((inner, key) => (typeof key === 'number' ? (Array.isArray(inner) ? inner[key] : undefined) : jsonField(inner, key)), value)
}

function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function cardFields(value: unknown): { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {}
}

/** The world's cards as the mod's own card reader keeps them, ranked as the search page gave them. */
export function worldCards(): readonly RexCandidate[] {
  return list(field(RECORD_2, 'cards')).map((card, rank) => candidateOf(cardFields(card), text(field(card, 'library')), rank))
}

/** A card of the house library at a rank, for a candidate the world does not hold. */
export function houseCard(skill: string, tier: 'A' | 'B' | 'C', rank: number, extra: { readonly [key: string]: unknown } = {}): RexCandidate {
  return candidateOf({ skill, library: 'super-rex', tier, slot: 'rule', why: `declared: ${skill}`, placement: 'full', sha256: '0'.repeat(64), ...extra }, 'super-rex', rank)
}

/** The world's one search: call c2 of the decision-maker for request T2. */
export function worldSearch(candidates: readonly RexCandidate[] = worldCards()): RexSearchedRequest {
  return { call: text(field(RECORD_2, 'call')), request: text(field(RECORD_2, 'request')), candidates, continues: false, by: 'decision-maker' }
}

/** The seeded book of job 0gaq820001 with the world's search, or the searches given. */
export function worldBook(searched: readonly RexSearchedRequest[] = [worldSearch()], storage: 'on' | 'off' = 'off'): RexBook {
  const seed = seededBook({ storage })
  return { ...seed, jobs: seed.jobs.map(job => ({ ...job, searched })) }
}

/** The world's assign call, with its task's fields changed or extended where `task` says. */
export function assignCall(task: { readonly [key: string]: unknown } = {}, roles: readonly unknown[] = []): { readonly tasks: readonly unknown[]; readonly roles: readonly unknown[] } {
  const own = cardFields(field(RECORD_2, 'assign', 'tasks', 0))
  return { tasks: [{ ...own, ...task }], roles }
}

/** The world's choices, then the given ones in place of a choice of the same skill. */
export function withChoices(...choices: readonly { readonly skill: string; readonly [key: string]: unknown }[]): readonly unknown[] {
  const own = list(field(RECORD_2, 'assign', 'tasks', 0, 'choices')).filter(choice => !choices.some(each => each.skill === field(choice, 'skill')))
  return [...own, ...choices]
}

export const WORLD_OVERLAY = text(field(RECORD_2, 'overlay'))
export const ASSIGN_LINES: readonly string[] = list(field(RECORD_2, 'assign_lines')).map(text)

export type AssignFiles = { setCap: (cap: string | null) => void }

/**
 * The plugin's table at its place, the repo's overlay (the world's unless
 * given; null for none), and `REX_SKILL_CAP` (the world's 3 unless given; null
 * for unset). Register it before `files` and `world`.
 */
export function assignFiles(on: On, options: { readonly overlay?: string | null; readonly cap?: string | null } = {}): AssignFiles {
  const overlay = options.overlay === undefined ? WORLD_OVERLAY : options.overlay
  let cap = options.cap === undefined ? text(field(RECORD_2, 'cap')) : options.cap
  on('fs.read', { path: /\/assign\/table\.json$/ }, () => ({ value: TABLE_TEXT }))
  on('fs.exists', { path: OVERLAY_PATH }, () => ({ value: overlay !== null }))
  on('fs.read', { path: OVERLAY_PATH }, () => (overlay === null ? { deny: `ENOENT: no file at ${OVERLAY_PATH}` } : { value: overlay }))
  on('env.get', { name: 'REX_SKILL_CAP' }, () => ({ value: cap ?? undefined }))
  return {
    setCap: next => {
      cap = next
    },
  }
}

/** The `data` of the decision events of the shared record 2 batch, seq 9 to 17. */
export function batchDecisions(): readonly unknown[] {
  return list(field(BATCH_2, 'events'))
    .filter(event => field(event, 'kind') === 'decision' && Number(field(event, 'seq')) >= 9 && Number(field(event, 'seq')) <= 17)
    .map(event => field(event, 'data'))
}

/** A decision of the book in the form of the `data` of its event. */
export function asEventData(decision: RexDecision): unknown {
  return {
    assignment_id: decision.assignmentId,
    subject: decision.subject,
    item: decision.item,
    value: decision.value,
    source: decision.source,
    reason: decision.reason,
    table_version: decision.tableVersion,
    overlay_version: decision.overlayVersion,
    candidate: decision.candidate ?? null,
    declared_by: decision.declaredBy ?? null,
  }
}

/** The `data` of each decision event the mod queued or sent. */
export function decisionEvents(session: World): readonly unknown[] {
  return events(session, 'decision').map(event => event.data)
}

/** The value of each line of a tool's text result, by its key. */
export function linesOf(result: unknown): readonly string[] {
  const value = typeof result === 'object' && result !== null ? Reflect.get(result, 'result') : undefined
  return typeof value === 'string' ? value.split('\n').filter(line => line !== '') : []
}
