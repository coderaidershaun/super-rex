// Proves that the pages of one search show each skill and each open_when target once, that a skill shown on an earlier page or held by an earlier library with no more pages is dropped as shadowed on a later one, and that the book keeps every card whole.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, LIBRARY_SERVER, mcpText, ROOT, world } from '../book/kit'
import type { McpAnswer, McpCall } from '../book/kit'
import { scripted } from '../tools/act-kit'
import { answerOf, at, bookWithAgent, lsFiles, pagedLibrary, repoFiles, servers, useLibraries } from './search-kit'
import type { FakeItem } from './search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'
const OTHER_SERVER = 'plugin:other:skills'
const MOCKING = 'a test crosses the file system'
const UNIT = 'you test a pure function'

/** Part A: the house library alone, whose three items name the same targets. */
const PART_A: readonly FakeItem[] = [
  { skill: 'rex-code-tests-unit-testing', tier: 'B', open_when: [{ skill: 'rex-code-tdd', file: 'mocking.md', when: MOCKING }] },
  {
    skill: 'rex-code-tests-contract-seams',
    tier: 'B',
    open_when: [
      { skill: 'rex-code-tdd', file: 'mocking.md', when: MOCKING },
      { skill: 'rex-code-tests-unit-testing', when: UNIT },
    ],
  },
  { skill: 'rex-code-tdd', tier: 'B', open_when: [{ file: 'mocking.md', when: MOCKING }] },
]

/** Part B: the house library answers rex-code-tdd, and a later library answers a skill of its own and rex-code-tdd again. */
const PART_B_HOUSE: readonly FakeItem[] = [{ skill: 'rex-code-tdd', tier: 'B' }]
const PART_B_OTHER: readonly FakeItem[] = [
  { skill: 'rex-code-spike', tier: 'B' },
  { skill: 'rex-code-tdd', tier: 'C' },
]

/** Each library answers request A from the items of part A and request B from those of part B. */
function byRequest(a: (call: McpCall) => McpAnswer, b: (call: McpCall) => McpAnswer): (call: McpCall) => McpAnswer {
  return call => (at(call.args, 'requests', 0, 'id') === 'A' ? a(call) : b(call))
}

type Page = { readonly items: readonly unknown[]; readonly dropped: unknown; readonly cursor: unknown }

/** Calls the search with limit 1, then with each cursor it gives, and answers each page. */
async function allPages(call: (args: object) => Promise<{ readonly result?: unknown; readonly deny?: unknown }>, id: string): Promise<readonly Page[]> {
  const request = { id, facts: { writes_code: true, languages: ['rust'] }, activity: 'build' }
  const pages: Page[] = []
  let cursor: unknown = null
  for (let round = 0; round < 5; round += 1) {
    const answer = answerOf(await call({ agentId: 'd1', requests: [request], limit: 1, ...(cursor === null ? {} : { cursor }) }))
    const items = at(answer, 'results', 0, 'items')
    cursor = at(answer, 'results', 0, 'cursor')
    pages.push({ items: Array.isArray(items) ? items : [], dropped: at(answer, 'results', 0, 'dropped'), cursor })
    if (typeof cursor !== 'string') {
      break
    }
  }
  return pages
}

function decoded(cursor: unknown): unknown {
  return typeof cursor === 'string' ? JSON.parse(atob(cursor)) : null
}

/** Every open_when target of the pages as `<skill>/<file>`, the card's own skill when an entry names only a file. */
function targetsOf(pages: readonly Page[]): readonly string[] {
  return pages.flatMap(page =>
    page.items.flatMap(item => {
      const entries = at(item, 'open_when')
      return Array.isArray(entries) ? entries.map(entry => `${String(at(entry, 'skill') ?? at(item, 'skill'))}/${String(at(entry, 'file') ?? 'SKILL.md')}`) : []
    }),
  )
}

test('two pages of one search show no skill and no open_when item twice, and a later page shows no shadowed skill', async ($, on) => {
  repoFiles(on)
  useLibraries(on, [
    { name: 'super-rex', server: LIBRARY_SERVER },
    { name: 'other', server: OTHER_SERVER },
  ])
  const mcpAnswer = servers({
    [LIBRARY_SERVER]: byRequest(pagedLibrary('super-rex', PART_A), pagedLibrary('super-rex', PART_B_HOUSE)),
    [OTHER_SERVER]: byRequest(pagedLibrary('other', []), pagedLibrary('other', PART_B_OTHER)),
  })
  const session = world(on, { config: CONFIG_OFF, seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted(Array.from({ length: 6 }, () => lsFiles())), mcpAnswer })
  await $.session.start(START)

  const partA = await allPages(args => $.tool.call({ tool: SEARCH, ...args }), 'A')

  expect(partA.map(page => page.items.map(item => [at(item, 'skill'), at(item, 'open_when')]))).toEqual([
    [['rex-code-tests-unit-testing', [{ skill: 'rex-code-tdd', file: 'mocking.md', when: MOCKING }]]],
    [['rex-code-tests-contract-seams', []]],
    [['rex-code-tdd', []]],
  ])
  const first = decoded(partA[0]?.cursor)
  expect(at(first, 'v')).toBe(2)
  const seen = at(first, 'requests', 'A', 'seen')
  expect(Array.isArray(seen) ? seen.map(key => /^[0-9a-f]{12}$/.test(String(key))) : seen).toEqual([true, true])
  expect(session.book().jobs[0]?.searched?.map(entry => [entry.request, entry.continues, entry.by, entry.candidates.map(card => [card.skill, card.rank, card.openWhen])])).toEqual([
    ['A', false, 'decision-maker', [['rex-code-tests-unit-testing', 0, [{ skill: 'rex-code-tdd', file: 'mocking.md', when: MOCKING }]]]],
    [
      'A',
      true,
      'decision-maker',
      [
        [
          'rex-code-tests-contract-seams',
          0,
          [
            { skill: 'rex-code-tdd', file: 'mocking.md', when: MOCKING },
            { skill: 'rex-code-tests-unit-testing', file: null, when: UNIT },
          ],
        ],
      ],
    ],
    ['A', true, 'decision-maker', [['rex-code-tdd', 0, [{ skill: 'rex-code-tdd', file: 'mocking.md', when: MOCKING }]]]],
  ])

  const partB = await allPages(args => $.tool.call({ tool: SEARCH, ...args }), 'B')

  expect(partB.map(page => page.items.map(item => [at(item, 'skill'), at(item, 'library')]))).toEqual([[['rex-code-tdd', 'super-rex']], [['rex-code-spike', 'other']], []])
  expect(partB[2]?.dropped).toEqual([{ skill: 'rex-code-tdd', library: 'other', reason: 'shadowed: rex-code-tdd was shown on an earlier page' }])
  for (const pages of [partA, partB]) {
    const names = pages.flatMap(page => page.items.map(item => at(item, 'skill')))
    const targets = targetsOf(pages)
    expect([new Set(names).size, new Set(targets).size]).toEqual([names.length, targets.length])
  }
})

type Brief = { readonly items: readonly string[]; readonly dropped: unknown; readonly libraries: unknown; readonly cursor: unknown }

function briefOf(answer: unknown): Brief {
  const items = at(answer, 'results', 0, 'items')
  const libraries = at(answer, 'libraries')
  return {
    items: Array.isArray(items) ? items.map(item => `${String(at(item, 'skill'))}@${String(at(item, 'library'))}`) : [],
    dropped: at(answer, 'results', 0, 'dropped'),
    libraries: Array.isArray(libraries) ? libraries.map(one => `${String(at(one, 'library'))}:${String(at(one, 'answered'))}`) : [],
    cursor: at(answer, 'results', 0, 'cursor'),
  }
}

/** Every page of the request with limit 1, from the first to the one with no cursor. */
async function pagesOfOne(call: (args: object) => Promise<{ readonly result?: unknown; readonly deny?: unknown }>): Promise<readonly Brief[]> {
  const pages: Brief[] = []
  let cursor: unknown = null
  for (let round = 0; round < 5 && (round === 0 || typeof cursor === 'string'); round += 1) {
    const page = briefOf(answerOf(await call({ agentId: 'd1', requests: [{ id: 'T1', activity: 'build' }], limit: 1, ...(typeof cursor === 'string' ? { cursor } : {}) })))
    pages.push(page)
    cursor = page.cursor
  }
  return pages
}

test('on a later page, a skill that an earlier outside library holds by the names of its head is still dropped, though that library has no more pages', async ($, on) => {
  repoFiles(on)
  useLibraries(on, [
    { name: 'aaa', server: 'a-skills' },
    { name: 'bbb', server: 'b-skills' },
  ])
  const aaa = (call: McpCall): McpAnswer => (call.tool === 'head' ? mcpText(JSON.stringify({ version: 'sha256:aaa', names: ['a-one', 'x-skill'] })) : pagedLibrary('aaa', [{ skill: 'a-one', tier: 'B' }])(call))
  const bbb = (call: McpCall): McpAnswer =>
    call.tool === 'head'
      ? mcpText(JSON.stringify({ version: 'sha256:bbb', names: ['b-one', 'x-skill'] }))
      : pagedLibrary('bbb', [
          { skill: 'b-one', tier: 'B' },
          { skill: 'x-skill', tier: 'B' },
        ])(call)
  const session = world(on, { config: CONFIG_OFF, seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted(Array.from({ length: 4 }, () => lsFiles())), mcpAnswer: servers({ 'a-skills': aaa, 'b-skills': bbb }) })
  await $.session.start(START)
  const shadowed = [{ skill: 'x-skill', library: 'bbb', reason: 'shadowed by x-skill of library aaa, which comes first' }]

  const whole = briefOf(answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [{ id: 'T1', activity: 'build' }] })))
  const callsOfWhole = session.mcpCalls.length
  const pages = await pagesOfOne(args => $.tool.call({ tool: SEARCH, ...args }))

  expect([whole.items, whole.dropped]).toEqual([['a-one@aaa', 'b-one@bbb'], shadowed])
  expect(pages.map(page => [page.items, page.dropped, page.libraries])).toEqual([
    [['a-one@aaa'], [], ['aaa:true', 'bbb:true']],
    [['b-one@bbb'], [], ['bbb:true']],
    [[], shadowed, ['bbb:true']],
  ])
  expect(session.mcpCalls.slice(callsOfWhole + 4).map(call => `${call.server} ${call.tool}`).sort()).toEqual(['a-skills head', 'a-skills head', 'b-skills head', 'b-skills head', 'b-skills search', 'b-skills search'])
  const cards = (session.book().jobs[0]?.searched ?? []).flatMap(one => one.candidates.map(card => `${card.skill}@${card.library}`))
  expect(cards.filter(card => card.startsWith('x-skill'))).toEqual([])
})

test('on a later page, a held pinned library still shadows a later library by the names of its head', async ($, on) => {
  repoFiles(on)
  const pin = `sha256:${'6'.repeat(64)}`
  const moved = `sha256:${'9'.repeat(64)}`
  useLibraries(on, [
    { name: 'reviewed', server: 'r-skills', pin },
    { name: 'later', server: 'l-skills' },
  ])
  const reviewed = (call: McpCall): McpAnswer =>
    call.tool === 'head'
      ? mcpText(JSON.stringify({ version: moved, names: ['release-checklist'] }))
      : mcpText(JSON.stringify({ index_version: moved, results: [{ request: 'T1', items: [{ skill: 'release-checklist', tier: 'B', slot: 'method' }], more: 0, cursor: null }] }))
  const laterItems = [
    { skill: 'l-one', tier: 'B' },
    { skill: 'release-checklist', tier: 'B' },
  ] as const
  const later = (call: McpCall): McpAnswer => (call.tool === 'head' ? mcpText(JSON.stringify({ version: 'sha256:later', names: ['l-one', 'release-checklist'] })) : pagedLibrary('later', laterItems)(call))
  world(on, { config: CONFIG_OFF, seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted(Array.from({ length: 3 }, () => lsFiles())), mcpAnswer: servers({ 'r-skills': reviewed, 'l-skills': later }) })
  await $.session.start(START)

  const pages = await pagesOfOne(args => $.tool.call({ tool: SEARCH, ...args }))

  expect(pages.map(page => [page.items, page.dropped, page.libraries])).toEqual([
    [['l-one@later'], [], ['reviewed:false', 'later:true']],
    [[], [{ skill: 'release-checklist', library: 'later', reason: 'shadowed by release-checklist of library reviewed, which comes first' }], ['later:true']],
  ])
})
