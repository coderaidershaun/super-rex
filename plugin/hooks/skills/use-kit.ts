// Test support for the use side of skills: the world of the shared record-2 fixture with its nine placements recorded, a library that answers get from memory, a skill cache held in memory, and the events of the shared batch.
import type { On } from 'claude-code'

import type { RexBook, RexDecision, RexPlan, RexSearchedRequest, RexSkillFile, RexTask } from '../../types'
import { assignFiles, BATCH_2, RECORD_2, worldBook, worldSearch } from '../assign/assign-kit'
import { openJobIn, planJobIn } from '../book/jobs'
import { LIBRARY_HEAD, LIBRARY_SERVER, mcpText, ROOT, START_MS } from '../book/kit'
import type { McpAnswer, McpCall } from '../book/kit'
import { omsArgv } from '../tools/plan'
import { jsonField } from '../tools/binary'
import { ok, scripted } from '../tools/act-kit'
import type { Scripted } from '../tools/act-kit'
import { hashText } from './resolve'

export const PLAN = 'mcp__super-rex__rex_job_plan'
export const SKILL = 'mcp__super-rex__rex_skill'
export const CLOSE = 'mcp__super-rex__rex_job_close'
export const CACHE = `${ROOT}/.rex/cache/skills`
export const IGNORE = `${ROOT}/.rex/cache/.gitignore`

function field(value: unknown, ...path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((inner, key) => (typeof key === 'number' ? (Array.isArray(inner) ? inner[key] : undefined) : jsonField(inner, key)), value)
}

function textMap(value: unknown): { readonly [key: string]: string } {
  return typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, text]) => [key, String(text)])) : {}
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function listOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

const SOURCES: readonly RexDecision['source'][] = ['rule', 'declared', 'keyword', 'decision-agent', 'override', 'plan']
const FOLDER_SOURCES: readonly RexSkillFile['source'][] = ['main', 'worktree', 'plugin', 'project', 'user']

function fieldsOf(value: unknown): { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {}
}

/** The text each library file of the world holds, by `<skill>/<file>`. */
export const LIBRARY_TEXTS = textMap(field(RECORD_2, 'texts'))
/** The texts the library answers after a change, by `<skill>/<file>`. */
export const CHANGED_TEXTS = textMap(field(RECORD_2, 'changed'))
/** The world's folders as a tree of the act kit: the plugin's listed skills and the repo's `.claude/skills`. */
export const FOLDER_TREE: { readonly [path: string]: string } = Object.fromEntries(
  Object.entries(textMap(field(RECORD_2, 'folders'))).map(([path, text]) => [path.startsWith('plugin/') ? `plugin:${path.slice('plugin/'.length)}` : `${ROOT}/${path}`, text]),
)

export const PLAN_CALL = fieldsOf(field(RECORD_2, 'plan'))
export const AMEND_CALL = fieldsOf(field(RECORD_2, 'amend'))
export const PLAN_LINES: readonly string[] = listOf(field(RECORD_2, 'plan_lines')).map(String)
export const AMEND_LINES: readonly string[] = listOf(field(RECORD_2, 'amend_lines')).map(String)
export const OMS_STDOUT = String(field(RECORD_2, 'oms_stdout'))
export const OMS_ARGV = omsArgv({ prefs: { duration: null, budget: null, autonomy: null }, ratings: { intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' } })

/** The answers of `rex oms` for `count` roles of the world, each in turn. */
export function omsCalls(count = 1): readonly Scripted[] {
  return Array.from({ length: count }, () => ({ argv: OMS_ARGV, answer: ok(OMS_STDOUT) }))
}

export function processes(count = 1): ReturnType<typeof scripted> {
  return scripted(omsCalls(count))
}

export async function hexOf(text: string): Promise<string> {
  return (await hashText(text)).slice('sha256:'.length)
}

/** The `data` of one event of the shared record 2 batch, by its seq. */
export function batchData(seq: number): unknown {
  return field(listOf(field(BATCH_2, 'events')).find(event => Number(field(event, 'seq')) === seq), 'data')
}

/** A decision of the shared batch as the book keeps it. */
function decisionOf(data: unknown): RexDecision {
  const candidate = field(data, 'candidate')
  return {
    assignmentId: String(field(data, 'assignment_id')),
    subject: String(field(data, 'subject')),
    item: String(field(data, 'item')),
    value: String(field(data, 'value')),
    source: SOURCES.find(each => each === field(data, 'source')) ?? 'plan',
    reason: String(field(data, 'reason')),
    tableVersion: textOrNull(field(data, 'table_version')),
    overlayVersion: textOrNull(field(data, 'overlay_version')),
    candidate: candidate === null ? null : { call: String(field(candidate, 'call')), request: String(field(candidate, 'request')), rank: Number(field(candidate, 'rank')) },
    declaredBy: textOrNull(field(data, 'declared_by')),
  }
}

/** The nine placements rex_assign recorded in the world, seq 9 to 17 of the batch. */
export function worldDecisions(): readonly RexDecision[] {
  return Array.from({ length: 9 }, (_, index) => decisionOf(batchData(9 + index)))
}

/** The world's book with its nine placements recorded and the searches given. */
export function decidedBook(storage: 'on' | 'off' = 'off', searched: readonly RexSearchedRequest[] = [worldSearch()]): RexBook {
  const book = worldBook(searched, storage)
  return { ...book, jobs: book.jobs.map(job => ({ ...job, decisions: worldDecisions() })) }
}

/** A plan as the book keeps it, read from the `data` of the batch's job.plan (seq 18) or job.amend (seq 20). */
export function batchPlan(seq: 18 | 20): RexPlan {
  const plan = batchData(18)
  const data = batchData(seq)
  const tasksOf = (value: unknown): readonly RexTask[] =>
    listOf(value).map(task => ({
      id: String(field(task, 'id')),
      role: String(field(task, 'role')),
      skills: listOf(field(task, 'skills')).map(String),
      openWhen: listOf(field(task, 'open_when')).map(open => ({
        skill: String(field(open, 'skill')),
        file: textOrNull(field(open, 'file')),
        when: String(field(open, 'when')),
        origin: field(open, 'origin') === 'declared' ? ('declared' as const) : ('added' as const),
      })),
    }))
  const manifest: readonly RexSkillFile[] = listOf(field(data, 'manifest')).map(entry => ({
    skill: String(field(entry, 'skill')),
    file: String(field(entry, 'file')),
    hash: String(field(entry, 'hash')),
    source: FOLDER_SOURCES.find(each => each === field(entry, 'source')) ?? 'plugin',
    library: textOrNull(field(entry, 'library')),
  }))
  const role = field(plan, 'roles', 0)
  return {
    orchestrator: String(field(plan, 'orchestrator')),
    breakdown: String(field(plan, 'breakdown')),
    tasks: tasksOf(field(data, 'tasks')),
    roles: [
      {
        role: String(field(role, 'role')),
        ratings: { intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' },
        gridAgent: String(field(role, 'grid_agent')),
        conflict: null,
        omsVersion: Number(field(role, 'oms_version')),
      },
    ],
    manifest,
  }
}

/** The world's book after the plan of the batch (seq 18), with the searches given. */
export function plannedWorld(storage: 'on' | 'off' = 'off', searched: readonly RexSearchedRequest[] = [worldSearch()]): RexBook {
  return planJobIn(decidedBook(storage, searched), String(field(RECORD_2, 'job')), batchPlan(18), START_MS)
}

/** A second job of the same repo, planned as the first, whose builder is `builder`. */
export function withSecondJob(book: RexBook, id: string, builder: string, searched: readonly RexSearchedRequest[]): RexBook {
  const first = book.jobs[0]
  if (first === undefined) {
    throw new Error('the book holds no job to copy')
  }
  const input = { builder, tree: null, origin: first.origin, request: first.request, repo: first.repo, base: first.base, type: first.type, size: first.size, consequence: first.consequence, langs: first.langs, prefs: first.prefs, limit: first.limit, dependsOn: [], mergeAfter: [] }
  const opened = openJobIn(book, input, id, START_MS).book
  const decided = { ...opened, jobs: opened.jobs.map(job => (job.id === id ? { ...job, searched, decisions: worldDecisions() } : job)) }
  return planJobIn(decided, id, batchPlan(18), START_MS)
}

export type Library = {
  /** Makes the library answer `get` of `<skill>/<file>` with this text from now on. */
  readonly change: (path: string, text: string) => void
  /** Makes every call of the library fail from now on, as a dead server does; false makes it answer again. */
  readonly refuseAll: (isRefused: boolean) => void
  /** Makes the library answer `get` of `<skill>/<file>` with a sha256 that its text does not have, as a broken library would. */
  readonly misstate: (path: string) => void
  readonly answer: (call: McpCall) => Promise<McpAnswer>
}

/** The server a library of a test answers on, and what it answers `head`. */
export type Served = { readonly server: string; readonly head: unknown }

/** A library that answers `head`, and `get` of each text given with its sha256, and `not_found` for every other file; the house library unless `served` names another server. */
export function library(texts: { readonly [path: string]: string } = LIBRARY_TEXTS, served: Served = { server: LIBRARY_SERVER, head: LIBRARY_HEAD }): Library {
  const held = new Map(Object.entries(texts))
  const misstated = new Set<string>()
  let isDead = false
  return {
    change: (path, text) => held.set(path, text),
    refuseAll: isRefused => {
      isDead = isRefused
    },
    misstate: path => {
      misstated.add(path)
    },
    answer: async call => {
      if (isDead) {
        return { reject: `the network is off: ${call.server} ${call.tool}` }
      }
      if (call.server === served.server && call.tool === 'head') {
        return mcpText(JSON.stringify(served.head))
      }
      if (call.server !== served.server || call.tool !== 'get') {
        return { reject: `no answer for ${call.server} ${call.tool} in this test` }
      }
      const skill = String(call.args['skill'])
      const file = String(call.args['file'])
      const text = held.get(`${skill}/${file}`)
      if (text === undefined) {
        return mcpText(JSON.stringify({ code: 'not_found', message: `no file "${file}" in skill "${skill}"` }), true)
      }
      const sha256 = misstated.has(`${skill}/${file}`) ? '0'.repeat(64) : await hexOf(text)
      return mcpText(JSON.stringify({ skill, file, sha256, text }))
    },
  }
}

/** Each `get` the mod asked the library, as `<skill>/<file>`. */
export function getsOf(calls: readonly McpCall[]): readonly string[] {
  return calls.filter(call => call.tool === 'get').map(call => `${String(call.args['skill'])}/${String(call.args['file'])}`)
}

/** Each read of a skill folder's file the mod makes, by path, in order; reads of the cache are not here. Register it before `cache`, `files` and `world`. */
export function folderReads(on: On): string[] {
  const reads: string[] = []
  on('fs.read', { path: /\/(skills|library)\// }, (_$, e, next) => {
    if (!e.path.includes('/.rex/cache/')) {
      reads.push(e.path)
    }
    return next(e)
  })
  return reads
}

export type Cache = {
  /** Each write below `.rex/cache/`, in order. */
  readonly writes: string[]
  readonly has: (hex: string) => boolean
  readonly drop: (hex: string) => void
  /** Makes each write below `.rex/cache/` fail from now on, as a folder that cannot be written would. */
  readonly breakWrites: () => void
}

function base64Of(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

/** The folder `.rex/cache/` of the repo held in memory, starting with the texts given by name. Register it before `files` and `world`. */
export function cache(on: On, start: { readonly [hex: string]: string } = {}): Cache {
  const held = new Map<string, string>(Object.entries(start).map(([hex, text]) => [`${CACHE}/${hex}`, text]))
  const writes: string[] = []
  let isBroken = false
  const matcher = { path: /\/\.rex\/cache\// }
  on('fs.exists', matcher, (_$, e) => ({ value: held.has(e.path) }))
  on('fs.read', matcher, (_$, e) => {
    const text = held.get(e.path)
    if (text === undefined) {
      return { deny: `ENOENT: no file at ${e.path}` }
    }
    return { value: e.as === 'bytes' ? { base64: base64Of(text) } : text }
  })
  on('fs.write', matcher, (_$, e) => {
    if (isBroken) {
      return { deny: `EACCES: permission denied, open ${e.path}` }
    }
    writes.push(e.path)
    held.set(e.path, e.text)
    return { value: undefined }
  })
  return {
    writes,
    has: hex => held.has(`${CACHE}/${hex}`),
    drop: hex => {
      held.delete(`${CACHE}/${hex}`)
    },
    breakWrites: () => {
      isBroken = true
    },
  }
}

/** The world's library texts by fingerprint, as a full cache after the plan holds them, with the world's folder files. */
export async function fullCache(): Promise<{ readonly [hex: string]: string }> {
  const texts = [...Object.values(LIBRARY_TEXTS), ...Object.values(FOLDER_TREE)]
  return Object.fromEntries(await Promise.all(texts.map(async text => [await hexOf(text), text] as const)))
}

/** The cap at 3 (the world's), the plugin's table and the repo's overlay, as rex_assign and rex_job_plan read them. */
export { assignFiles }
