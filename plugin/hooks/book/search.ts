// Pure changes of what a job learned from its skill libraries: each library's version when the job opened, and the record of each rex_skill_search call, each with its event for the binary.
import type { RexBook, RexJobLibrary, RexJson } from '../../types'
import { findJob, queued, replaceJob } from './events'

/** One library as one search call reached it. */
export type SearchLibrary = {
  readonly library: string
  readonly server: string
  readonly answered: boolean
  readonly reason: string | null
  readonly index_version: string | null
}

export type SearchCandidate = {
  readonly skill: string
  readonly library: string
  readonly tier: 'A' | 'B' | 'C'
  readonly slot: string
  readonly sha256: string | null
  readonly rank: number
}

/** One request of a call: the form as the libraries got it, the two repo facts as the agent wrote them, its quotes, and what it was answered. */
export type SearchRequest = {
  readonly id: string
  readonly form: { readonly [key: string]: RexJson }
  readonly agent_facts: { readonly [key: string]: RexJson } | null
  readonly evidence: readonly { readonly term: string; readonly quote: string }[]
  readonly candidates: readonly SearchCandidate[]
  readonly dropped: readonly { readonly skill: string; readonly library: string; readonly reason: string }[]
  readonly more: number
  /** True when a repo fact held more than 200 entries and the form carried the first 200; absent otherwise. */
  readonly facts_capped?: boolean
}

export type SearchRecord = {
  readonly limit: number
  readonly cursor: string | null
  readonly libraries: readonly SearchLibrary[]
  readonly requests: readonly SearchRequest[]
}

/** Keeps the versions on the job, so a second open answers them again, and queues one `job.library` event for each library. */
export function jobLibrariesIn(book: RexBook, jobId: string, libraries: readonly RexJobLibrary[], at: number): RexBook {
  const job = findJob(book, jobId)
  if (job === undefined) {
    return book
  }
  const kept = replaceJob(book, jobId, old => ({ ...old, libraries, updatedAt: at }))
  return libraries.reduce(
    (changed, one) => queued(changed, at, 'job.library', job.owner.builder, jobId, { library: one.library, server: one.server, version: one.version, stale: one.stale, reason: one.reason }),
    kept,
  )
}

/**
 * Names the call `search-<n>-<random>`, the n-th of the job in this book, and
 * queues its `search.record` event. The random part keeps the name unique in
 * the job when a resume in a new session puts the job back with no count.
 */
export function searchRecordIn(book: RexBook, jobId: string, agentId: string, record: SearchRecord, at: number, random: string): { readonly book: RexBook; readonly call: string } {
  const job = findJob(book, jobId)
  if (job === undefined) {
    return { book, call: '' }
  }
  const count = (job.searchCalls ?? 0) + 1
  const call = `search-${String(count)}-${random}`
  const counted = replaceJob(book, jobId, old => ({ ...old, searchCalls: count, updatedAt: at }))
  const data = { agent_id: agentId, call, limit: record.limit, cursor: record.cursor, libraries: record.libraries, requests: record.requests }
  return { book: queued(counted, at, 'search.record', agentId, jobId, data), call }
}
