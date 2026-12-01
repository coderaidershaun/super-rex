// Reads the arguments of rex_skill_search, which come from the model as unchecked JSON, and builds the form each library gets: the agent's request with the repo facts that code read.
// The libraries check each term of a form themselves, so the mod checks only what it needs: the ids, the limit, the cursor, and the facts it overwrites.
import type { RexJson } from '../../types'
import { argsOf, field, isRefused, refused } from '../tools/args'
import type { Args, Refused } from '../tools/args'
import type { RepoFacts } from './facts'

export const TOOL = 'rex_skill_search'
export const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100
const MAX_REQUESTS = 50
const ARGUMENTS = new Set(['requests', 'limit', 'cursor', 'vocabulary'])
const REPO_FACTS = ['repo_has', 'repo_dependencies'] as const

export type JsonObject = { readonly [key: string]: RexJson }

export type RequestForm = { readonly id: string; readonly form: JsonObject }

export type SearchArgs = {
  readonly requests: readonly RequestForm[]
  readonly limit: number
  readonly cursor: string | null
  readonly isVocabulary: boolean
}

export function isObject(value: unknown): value is { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The value as JSON data; a value that is not JSON data, which no tool call can carry, reads as null. */
function json(value: unknown): RexJson {
  if (Array.isArray(value)) {
    return value.map(json)
  }
  if (isObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, json(inner)]))
  }
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : null
}

function requestOf(item: unknown, seen: Set<string>): RequestForm | Refused {
  const todo = 'give each request an id: the task id, or the role name of a role with no task'
  if (!isObject(item)) {
    return refused(TOOL, 'each item of requests must be an object', item, todo)
  }
  const id = item['id']
  if (typeof id !== 'string' || id.trim() === '' || id.length > 64) {
    return refused(TOOL, 'each request needs an id of 1 to 64 characters', id, todo)
  }
  if (seen.has(id)) {
    return refused(TOOL, `two requests have the id ${id}`, id, 'give each request its own id')
  }
  seen.add(id)
  const facts = item['facts']
  if (facts !== undefined && !isObject(facts)) {
    return refused(TOOL, `facts of request ${id} must be an object`, facts, 'call it again with facts such as {"writes_code": true, "languages": ["rust"]}')
  }
  const form = json(item)
  return { id, form: isObject(form) ? form : {} }
}

function requestsOf(args: Args, isVocabulary: boolean): readonly RequestForm[] | Refused {
  const value = field(args, 'requests')
  if (isVocabulary && (value === undefined || value === null)) {
    return []
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_REQUESTS) {
    return refused(TOOL, `requests must be a list of 1 to ${String(MAX_REQUESTS)} request forms`, value, 'call it again with one request form for each task, and one for each role with no task')
  }
  const seen = new Set<string>()
  const requests: RequestForm[] = []
  for (const item of value) {
    const one = requestOf(item, seen)
    if (isRefused(one)) {
      return one
    }
    requests.push(one)
  }
  return requests
}

export function searchArgs(event: object): SearchArgs | Refused {
  const args = argsOf(event)
  const unknown = Object.keys(args).find(key => !ARGUMENTS.has(key))
  if (unknown !== undefined) {
    return refused(TOOL, `it takes no argument ${unknown}`, unknown, 'call it again with only requests, limit, cursor and vocabulary')
  }
  const vocabulary = field(args, 'vocabulary') ?? false
  if (typeof vocabulary !== 'boolean') {
    return refused(TOOL, 'vocabulary must be true or false', vocabulary, 'call it again with vocabulary true to read the terms, or leave it out to search')
  }
  const limit = field(args, 'limit') ?? DEFAULT_LIMIT
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return refused(TOOL, `limit must be a whole number from 1 to ${String(MAX_LIMIT)}`, limit, `call it again with a limit such as ${String(DEFAULT_LIMIT)}`)
  }
  const cursor = field(args, 'cursor') ?? null
  if (cursor !== null && typeof cursor !== 'string') {
    return refused(TOOL, 'cursor must be the text of an earlier result or null', cursor, 'call it again with the cursor of the result, as it was given')
  }
  const requests = requestsOf(args, vocabulary)
  if (isRefused(requests)) {
    return requests
  }
  return { requests, limit, cursor, isVocabulary: vocabulary }
}

/** The form the libraries get: the agent's request, with the two repo facts that code read in place of what the agent wrote. */
export function sentForm(request: RequestForm, repo: RepoFacts): JsonObject {
  const given = request.form['facts']
  const facts = isObject(given) ? Object.fromEntries(Object.entries(given).filter(([key]) => !REPO_FACTS.some(fact => fact === key))) : {}
  return { ...request.form, facts: { ...facts, repo_has: [...repo.repoHas], repo_dependencies: [...repo.repoDependencies] } }
}

/** The two repo facts as the agent wrote them, kept so the record shows what code replaced; null when it wrote neither. */
export function agentFacts(request: RequestForm): JsonObject | null {
  const given = request.form['facts']
  if (!isObject(given)) {
    return null
  }
  const written: JsonObject = Object.fromEntries(Object.entries(given).flatMap(([key, value]) => (REPO_FACTS.some(fact => fact === key) ? [[key, json(value)]] : [])))
  return Object.keys(written).length === 0 ? null : written
}

/** The quotes of a form that hold a term and a quote as text. */
export function evidenceOf(request: RequestForm): readonly { readonly term: string; readonly quote: string }[] {
  const given = request.form['evidence']
  if (!Array.isArray(given)) {
    return []
  }
  return given.flatMap(one => (isObject(one) && typeof one['term'] === 'string' && typeof one['quote'] === 'string' ? [{ term: one['term'], quote: one['quote'] }] : []))
}
