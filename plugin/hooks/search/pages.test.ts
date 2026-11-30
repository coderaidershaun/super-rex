// Proves that the pages of one search show each skill and each open_when target once, that a skill shown on an earlier page is dropped as shadowed on a later one, and that the book keeps every card whole.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, LIBRARY_SERVER, ROOT, world } from '../book/kit'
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
