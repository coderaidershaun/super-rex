// Test support for rex_skill_search: a fixture repo, the recorded answers of the real library server, a small library that pages by its own cursor, local folders that exist, a made-up run of rex skills serve, and the events the mod queued.
import type { On } from 'claude-code'

import type { RexBook, RexLibrary } from '../../types'
import { startRunIn } from '../book/runs'
import { LIBRARY_SERVER, mcpText, ROOT, START_MS } from '../book/kit'
import type { McpAnswer, McpCall, ProcessAnswer, ProcessCall, World } from '../book/kit'
import { ok, seededBook } from '../tools/act-kit'
import type { Scripted } from '../tools/act-kit'
import type { Exchange } from './library-kit'
import { RECORDED_CALLS } from './server.fixture'

/** The tracked files of a Rust repo with a workspace crate and a web folder, as `git ls-files -z` lists them. */
export const REPO_FILES = ['.gitignore', 'Cargo.lock', 'Cargo.toml', 'README.md', 'crates/feed/Cargo.toml', 'crates/feed/src/lib.rs', 'src/engine/book.rs', 'src/main.rs', 'web/package.json', 'web/src/app.ts']

export const REPO_TEXTS: { readonly [path: string]: string } = {
  [`${ROOT}/Cargo.toml`]: [
    '[package]',
    'name = "matching-engine"',
    '',
    '[dependencies]',
    'crossbeam-channel = "0.5"',
    'serde = { version = "1", features = ["derive"] }',
    '',
    '[dev-dependencies]',
    'criterion = "0.5"',
    '',
    '[workspace]',
    'members = ["crates/feed"]',
    '',
    '[workspace.dependencies]',
    'bytes = "1"',
    '',
  ].join('\n'),
  [`${ROOT}/crates/feed/Cargo.toml`]: '[package]\nname = "feed"\n\n[dependencies]\nbytes.workspace = true\nserde = "1"\n\n[build-dependencies]\ncc = "1"\n',
  [`${ROOT}/web/package.json`]: '{ "name": "web", "dependencies": { "react": "18" }, "devDependencies": { "typescript": "5" }, "peerDependencies": { "react-dom": "18" } }\n',
}

/** The two repo facts that code reads from the fixture repo. */
export const REPO_HAS = ['.gitignore', 'Cargo.lock', 'Cargo.toml', 'README.md', 'crates/feed/Cargo.toml', 'web/package.json']
export const REPO_DEPENDENCIES = ['bytes', 'cc', 'criterion', 'crossbeam-channel', 'react', 'react-dom', 'serde', 'typescript']

export function lsFiles(paths: readonly string[] = REPO_FILES): Scripted {
  return { argv: ['git', '-C', ROOT, 'ls-files', '-z'], answer: ok(`${paths.join('\0')}\0`) }
}

/** Answers the reads of the fixture repo's manifests. Register it before `world`. */
export function repoFiles(on: On, texts: { readonly [path: string]: string } = REPO_TEXTS): void {
  on('fs.read', { path: /\/home\/person\/repo\/.*(Cargo\.toml|package\.json)$/ }, (_$, e) => {
    const text = texts[e.path]
    return text === undefined ? { deny: `ENOENT: no file at ${e.path}` } : { value: text }
  })
}

/** Gives the mod a list of libraries in place of the plugin's own. Register it before `world`. */
export function useLibraries(on: On, libraries: readonly RexLibrary[]): void {
  on('state.get', { plugin: 'super-rex', key: 'libraries' }, () => ({ value: { value: libraries, version: 1 } }))
}

/** JSON with each object's keys in order, so two values compare by content. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`
  }
  if (typeof value === 'object' && value !== null) {
    return `{${Object.keys(value)
      .sort()
      .map(key => `${JSON.stringify(key)}:${canonical(Reflect.get(value, key))}`)
      .join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** The real server as recorded: a call with the same tool and the same arguments gets the recorded text, any other is refused with what it sent. */
export function recordedServer(call: McpCall): McpAnswer {
  const found = RECORDED_CALLS.find(one => call.server === LIBRARY_SERVER && one.tool === call.tool && canonical(one.args) === canonical(call.args))
  return found === undefined ? { reject: `no recorded answer for ${call.server} ${call.tool} ${canonical(call.args)}` } : mcpText(found.text, found.isError)
}

/** The request of the matching-engine example as a decision agent fills it, with its own wrong guess of the repo facts. */
export const MATCHING_REQUEST = {
  id: 'T1',
  facts: { writes_code: true, languages: ['rust'], latency_scale: 'ns_us', repo_has: ['Cargo.toml', 'clippy.toml'], repo_dependencies: ['tokio'] },
  activity: 'build',
  touches: ['threads', 'allocation'],
  must_have: ['latency'],
  artefacts: ['diagram'],
  needs: ['order matching loop must not block'],
  evidence: [
    { term: 'build', quote: 'Add order cancel to the matching engine.' },
    { term: 'latency', quote: 'It must not slow the matching loop.' },
    { term: 'diagram', quote: 'Update the README diagram.' },
  ],
} as const

export type FakeOpenWhen = { readonly skill?: string; readonly file?: string; readonly when: string }

export type FakeItem = { readonly skill: string; readonly tier: 'A' | 'B' | 'C'; readonly card?: string; readonly open_when?: readonly FakeOpenWhen[] }

/** A library that answers `search` from a list, `limit` items a page, with the offset as its cursor, as the real server pages. */
export function pagedLibrary(name: string, items: readonly FakeItem[]): (call: McpCall) => McpAnswer {
  return call => {
    const limit = Number(call.args['limit'] ?? 10)
    const cursor = call.args['cursor']
    const start = typeof cursor === 'string' ? Number(cursor.slice(1)) : 0
    const requests = Array.isArray(call.args['requests']) ? call.args['requests'] : []
    const page = items.slice(start, start + limit).map(item => ({
      skill: item.skill,
      library: name,
      slot: 'rule',
      tier: item.tier,
      why: `rule: ${item.skill}`,
      card: item.card ?? `The card of ${item.skill}.`,
      sha256: `${item.skill}-hash`,
      ...(item.open_when === undefined ? {} : { open_when: item.open_when }),
    }))
    const next = start + limit < items.length ? `o${String(start + limit)}` : null
    const results = requests.map((request: unknown) => ({
      request: typeof request === 'object' && request !== null ? Reflect.get(request, 'id') : '',
      items: page,
      more: Math.max(0, items.length - start - limit),
      cursor: next,
      gaps: [],
      unrecognised: [],
      dropped: [],
    }))
    return mcpText(JSON.stringify({ index_version: `sha256:${name}`, results }))
  }
}

/** Answers each server from its own function, and refuses a server with none as a dead one. */
export function servers(byServer: { readonly [server: string]: (call: McpCall) => McpAnswer | Promise<McpAnswer> }): (call: McpCall) => McpAnswer | Promise<McpAnswer> {
  return call => byServer[call.server]?.(call) ?? { reject: `MCP server ${call.server} is not connected` }
}

/** A book with the shared job open and one sub-agent `agentId` of it, whose brief names `task`: a role name before the plan, as the decision agents' briefs do. */
export function bookWithAgent(agentId: string, task: string, storage: 'on' | 'off' = 'on'): RexBook {
  return startRunIn(seededBook({ storage }), { agentId, toolUseId: null, parentAgentId: null, agentType: 'super-rex:model-high-effort-high', description: agentId, isOwnSpawn: false, task }, START_MS)
}

type Seen = { readonly kind: unknown; readonly job: unknown; readonly agent: unknown; readonly data: unknown }

function seenOf(event: unknown): Seen {
  const get = (key: string): unknown => (typeof event === 'object' && event !== null ? Reflect.get(event, key) : undefined)
  return { kind: get('kind'), job: get('job'), agent: get('agent'), data: get('data') }
}

/** Each event of one kind the mod sent to rex ingest or still holds in its queue; an event leaves the queue once the binary acknowledged it. */
export function events(session: World, kind: string): readonly Seen[] {
  const sent = session.calls.filter(call => call.argv[1] === 'ingest').flatMap(call => {
    const batch: unknown = JSON.parse(call.stdin ?? '{}')
    const list: unknown = typeof batch === 'object' && batch !== null ? Reflect.get(batch, 'events') : undefined
    return Array.isArray(list) ? list.map(seenOf) : []
  })
  const waiting = (session.book().ingest?.queue ?? []).map(seenOf)
  return [...sent, ...waiting].filter(event => event.kind === kind)
}

/** The parsed JSON answer of a tool call, or the refusal when there is none. */
export function answerOf(result: { readonly result?: unknown; readonly deny?: unknown }): unknown {
  return typeof result.result === 'string' ? JSON.parse(result.result) : { refused: result.deny }
}

/** One field of a parsed JSON value, by a path of keys and indexes. */
export function at(value: unknown, ...path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((inner, key) => (typeof inner === 'object' && inner !== null ? Reflect.get(inner, key) : undefined), value)
}

/** Makes each of `dirs` a folder that exists, so the mod searches it as a local library. Register it before `files` and `world`. */
export function existingFolders(on: On, dirs: readonly string[]): void {
  const escaped = dirs.map(dir => dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  on('fs.exists', { path: new RegExp(`^(?:${escaped.join('|')})$`) }, () => ({ value: true }))
}

export type FakeHead = { readonly version?: string; readonly names?: readonly string[]; readonly skipped?: readonly string[] }

/** An exchange of a library that answers `head` and one `search` of request T1 with `items`, in the lines of the real server, for `stdioAnswer`. */
export function fakeExchange(name: string, items: readonly FakeItem[], head: FakeHead = {}): Exchange {
  const version = head.version ?? `sha256:${name}`
  const request = (id: number, tool: string): string => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: tool, arguments: {} } })
  const answer = (id: number, value: unknown): string => JSON.stringify({ jsonrpc: '2.0', id, result: mcpText(JSON.stringify(value)) })
  const cards = items.map(item => ({ skill: item.skill, library: name, slot: 'rule', tier: item.tier, why: `rule: ${item.skill}`, card: item.card ?? `The card of ${item.skill}.`, sha256: `${item.skill}-hash` }))
  const headAnswer = { protocol: 'skills/1', library: name, version, skills: items.length, vocabulary: null, ...(head.names === undefined ? {} : { names: head.names }), ...(head.skipped === undefined ? {} : { skipped: head.skipped }) }
  const searchAnswer = { index_version: version, results: [{ request: 'T1', items: cards, more: 0, cursor: null, gaps: [], unrecognised: [], dropped: [] }] }
  return { name, folder: '', argv: [], stdin: [request(2, 'head'), request(3, 'search')], stdout: [answer(2, headAnswer), answer(3, searchAnswer)] }
}

/** True for a run of `rex skills serve`, which the mod makes once for each use of a library it reaches by a command. */
export function isServe(call: ProcessCall): boolean {
  return call.argv[0] === 'rex' && call.argv[1] === 'skills' && call.argv[2] === 'serve'
}

/** Answers each run of `rex skills serve` from `serve`, and every other process call from `rest`. */
export function serving(serve: (call: ProcessCall) => ProcessAnswer, rest: (call: ProcessCall) => ProcessAnswer): (call: ProcessCall) => ProcessAnswer {
  return call => (isServe(call) ? serve(call) : rest(call))
}

/** The tool calls a run of `rex skills serve` got on stdin, as `[tool, arguments]`, in order. */
export function servedCalls(call: ProcessCall): readonly (readonly [unknown, unknown])[] {
  return (call.stdin ?? '')
    .split('\n')
    .filter(line => line !== '')
    .map((line): unknown => JSON.parse(line))
    .filter(line => at(line, 'method') === 'tools/call')
    .map(line => [at(line, 'params', 'name'), at(line, 'params', 'arguments')] as const)
}
