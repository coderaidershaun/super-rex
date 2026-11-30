// Proves rex_skill_search on the answers of the real library server: the decision agent of a job searches the matching-engine example, pages with the cursor, and the mod records what code read and what the library answered.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, CONFIG_ON, LIBRARY_HEAD, LIBRARY_SERVER, ROOT, START_MS, world } from '../book/kit'
import { emptyBook } from '../book/events'
import { JOB, scripted, seededBook } from '../tools/act-kit'
import { jobLibrariesIn } from '../book/search'
import { sharedJson } from '../book/shared'
import { answerOf, at, bookWithAgent, events, lsFiles, MATCHING_REQUEST, recordedServer, REPO_DEPENDENCIES, REPO_HAS, repoFiles } from './search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'

function itemsOf(answer: unknown): readonly unknown[] {
  const items = at(answer, 'results', 0, 'items')
  return Array.isArray(items) ? items : []
}

function brief(item: unknown): readonly unknown[] {
  return [at(item, 'skill'), at(item, 'library'), at(item, 'tier'), at(item, 'slot'), at(item, 'why')]
}

test('the decision agent gets rex-code-essentials at tier A, then rex-code-latency and rex-mermaid-diagrams at tier B, with more and a cursor, and no hash', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_ON, seed: bookWithAgent('d1', 'decision-maker'), processAnswer: scripted([lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)

  const searched = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST] })
  const answer = answerOf(searched)

  expect(itemsOf(answer).map(brief)).toEqual([
    ['rex-code-essentials', 'super-rex', 'A', 'rule', 'rule: writes_code=true'],
    ['rex-code-latency', 'super-rex', 'B', 'quality:latency', 'declared: quality latency'],
    ['rex-mermaid-diagrams', 'super-rex', 'B', 'artefact:diagram', 'declared: artefact diagram'],
  ])
  expect(at(answer, 'results', 0, 'more')).toBe(5)
  expect(typeof at(answer, 'results', 0, 'cursor')).toBe('string')
  expect(at(answer, 'libraries')).toEqual([{ library: 'super-rex', answered: true, reason: null, index_version: LIBRARY_HEAD.version }])
  expect(searched.result).not.toContain('sha256"')
  const sent = session.mcpCalls.map(call => [call.server, call.tool, at(call.args, 'keep_hashes'), at(call.args, 'requests', 0, 'facts', 'repo_has')])
  expect(sent).toEqual([[LIBRARY_SERVER, 'search', true, REPO_HAS]])
})

test('the record of the call holds the repo facts that code read, the agent own guess beside them, the quotes, and each candidate with its tier and sha256', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_ON, seed: bookWithAgent('d1', 'decision-maker'), processAnswer: scripted([lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)

  await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST] })

  const records = events(session, 'search.record')
  expect(records.map(event => [event.job, event.agent])).toEqual([[JOB, 'd1']])
  const data = records[0]?.data
  expect([at(data, 'agent_id'), at(data, 'limit'), at(data, 'cursor')]).toEqual(['d1', 10, null])
  expect(at(data, 'call')).toMatch(/^search-1-[0-9a-f]{8}$/)
  expect(at(data, 'libraries')).toEqual([{ library: 'super-rex', server: LIBRARY_SERVER, answered: true, reason: null, index_version: LIBRARY_HEAD.version }])
  expect(at(data, 'requests', 0, 'id')).toBe('T1')
  expect(at(data, 'requests', 0, 'form', 'facts')).toEqual({ writes_code: true, languages: ['rust'], latency_scale: 'ns_us', repo_has: REPO_HAS, repo_dependencies: REPO_DEPENDENCIES })
  expect(at(data, 'requests', 0, 'agent_facts')).toEqual({ repo_has: ['Cargo.toml', 'clippy.toml'], repo_dependencies: ['tokio'] })
  expect(at(data, 'requests', 0, 'evidence')).toEqual(MATCHING_REQUEST.evidence)
  expect(at(data, 'requests', 0, 'candidates')).toEqual([
    { skill: 'rex-code-essentials', library: 'super-rex', tier: 'A', slot: 'rule', sha256: 'dfb368f74c11432828420deb4675240cf6faf45e9785a2e0e97395784445f056', rank: 0 },
    { skill: 'rex-code-latency', library: 'super-rex', tier: 'B', slot: 'quality:latency', sha256: 'd9b745dc4c0d4a761ecc969f94d71a6b8b9f64793095b67ea6f441706c536e58', rank: 1 },
    { skill: 'rex-mermaid-diagrams', library: 'super-rex', tier: 'B', slot: 'artefact:diagram', sha256: 'e7dddcddf3d1d6d02aab92a966be922e073c9cae270e7731eb41c3a69291244f', rank: 2 },
  ])
  expect([at(data, 'requests', 0, 'dropped'), at(data, 'requests', 0, 'more')]).toEqual([[], 5])
})

test('a second call with the cursor returns the other five, then no cursor, and records the cursor it was given', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_ON, seed: bookWithAgent('c1', 'decision-challenger'), processAnswer: scripted([lsFiles(), lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)

  const first = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'c1', requests: [MATCHING_REQUEST] }))
  const cursor = at(first, 'results', 0, 'cursor')
  const second = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'c1', requests: [MATCHING_REQUEST], cursor }))

  expect(itemsOf(second).map(item => [at(item, 'skill'), at(item, 'tier')])).toEqual([
    ['rex-code-tdd', 'B'],
    ['rex-code-priorities', 'C'],
    ['rex-code-validation-plan', 'C'],
    ['rex-code-tests-fitness-functions', 'C'],
    ['rex-gap-ts', 'C'],
  ])
  expect([at(second, 'results', 0, 'more'), at(second, 'results', 0, 'cursor')]).toEqual([0, null])
  expect(events(session, 'search.record').map(event => [String(at(event.data, 'call')).replace(/-[0-9a-f]{8}$/, ''), at(event.data, 'cursor')])).toEqual([
    ['search-1', null],
    ['search-2', cursor],
  ])
})

test('a worker of the job is refused, told to name the skill it lacks in its output, and the library is not asked', async ($, on) => {
  const session = world(on, { config: CONFIG_OFF, seed: bookWithAgent('w1', 'T1', 'off'), mcpAnswer: recordedServer })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: SEARCH, agentId: 'w1', requests: [MATCHING_REQUEST] })

  expect(refused.deny).toBe(
    `rex_skill_search: only the builder of a job and its decision-maker and decision-challenger agents may search, got an agent of job ${JOB} with role none. Do not search for skills during your task. Do your task with the skills that your brief names. If you lack a skill, name it in your output, with the case that needed it, so that the builder can add it.`,
  )
  expect(session.mcpCalls).toEqual([])
})

test('the main loop of a session with no job is answered from the session root, and nothing is recorded', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_ON, seed: { ...emptyBook(), session: '00000000-0000-4000-8000-000000000001', storage: 'on' }, processAnswer: scripted([lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)

  const searched = answerOf(await $.tool.call({ tool: SEARCH, requests: [MATCHING_REQUEST] }))

  expect(itemsOf(searched).length).toBe(3)
  expect(events(session, 'search.record')).toEqual([])
})

test('a cursor the mod cannot read is refused with bad_cursor, and a library own bad_cursor is passed on', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_OFF, seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted([lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)

  const unread = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST], cursor: 'nonsense' })
  const older = btoa(JSON.stringify({ v: 1, requests: { T1: { libraries: { 'super-rex': 'nonsense' }, skip: { 'super-rex': 0 } } } }))
  const ofOlderMod = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST], cursor: older })
  const own = btoa(JSON.stringify({ v: 2, requests: { T1: { libraries: { 'super-rex': 'nonsense' }, skip: { 'super-rex': 0 }, seen: [] } } }))
  const passed = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST], cursor: own })

  expect(unread.deny).toBe('rex_skill_search: bad_cursor: the cursor cannot be read, got nonsense; search again without it')
  expect(ofOlderMod.deny).toBe(`rex_skill_search: bad_cursor: the cursor cannot be read, got ${older.slice(0, 80)}; search again without it`)
  expect(passed.deny).toBe(
    'rex_skill_search: library super-rex answered bad_cursor: the cursor cannot be read: it is not four parts joined by `.`; search again without it; IF the code is bad_cursor or stale_cursor, THEN search again without the cursor, ELSE correct the request form',
  )
  expect(session.mcpCalls.length).toBe(1)
})

test('the shared tools table lists each top-level and result key of the answer', async ($, on) => {
  repoFiles(on)
  world(on, { config: CONFIG_OFF, seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted([lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)

  const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST] }))
  const keysOf = (value: unknown): readonly string[] => (typeof value === 'object' && value !== null ? Object.keys(value) : [])
  const keys = [...keysOf(answer), ...keysOf(at(answer, 'results', 0)), ...keysOf(at(answer, 'libraries', 0))]
  const listed = at(sharedJson('fixtures/shared/tables/tools.json'), 'tools', 'rex_skill_search', 'keys')

  expect([...new Set(keys)].filter(key => !(Array.isArray(listed) && listed.includes(key)))).toEqual([])
})

/** Each key path of a JSON value, with `[]` for a list item, leaving out what a request form holds, which is the agent's own. */
function keyPaths(value: unknown, path = ''): readonly string[] {
  if (path.endsWith('.form')) {
    return [path]
  }
  if (Array.isArray(value)) {
    return value.flatMap(item => keyPaths(item, `${path}[]`))
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => [`${path}.${key}`, ...keyPaths(inner, `${path}.${key}`)])
  }
  return []
}

test('the queued job.library and search.record events use only the fields of the shared batch that rex ingest is tested with', async ($, on) => {
  repoFiles(on)
  const session = world(on, { config: CONFIG_ON, seed: bookWithAgent('d1', 'decision-maker'), processAnswer: scripted([lsFiles()]), mcpAnswer: recordedServer })
  await $.session.start(START)
  await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [MATCHING_REQUEST] })

  const shared = at(sharedJson('fixtures/shared/ingest/batch-search-record.json'), 'events')
  const sharedOf = (kind: string): readonly string[] => (Array.isArray(shared) ? shared.filter(event => at(event, 'kind') === kind).flatMap(event => keyPaths(at(event, 'data'))) : [])
  const ownOf = (kind: string): readonly string[] => events(session, kind).flatMap(event => keyPaths(event.data))

  expect(ownOf('search.record').length).toBeGreaterThan(0)
  expect(ownOf('search.record').filter(path => !sharedOf('search.record').includes(path))).toEqual([])
  const opened = jobLibrariesIn(seededBook({ storage: 'on' }), JOB, [{ library: 'super-rex', server: LIBRARY_SERVER, version: null, stale: true, reason: 'timeout' }], START_MS)
  const libraryEvents = (opened.ingest?.queue ?? []).filter(event => event.kind === 'job.library')
  expect(libraryEvents.length).toBe(1)
  expect([...new Set(libraryEvents.flatMap(event => keyPaths(event.data)))]).toEqual([...new Set(sharedOf('job.library'))])
})
