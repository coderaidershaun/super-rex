// Proves the budget, the time and the builders at once a master tree opens with: a group then an exact value for budget and time, then a count of builders, each choice or typed value landing in the tree, its answer lines and its brief; a dismissed or unreadable answer opens nothing; headless takes the policy and no time; a live tree asks nothing; a resume asks all again.
import { expect, test } from 'claude-code/testing'

import { ROOT, SESSION } from '../book/kit'
import { BUDGET_PICK_QUESTION, BUDGET_QUESTION, BUILDERS_QUESTION, byRule, confirmedPolicy, HEADLESS_START, lineOf, masterWorld, openedTree, placesRules, POLICY_KEY, ran, resultText, START, TIME_PICK_QUESTION, TIME_QUESTION, TREE_OPEN } from './master-kit'
import type { MasterOptions } from './master-kit'
import { whenText } from './tree-limits'

const DOLLAR = 1_000_000_000
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const CEILING_ENV = { CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '4', CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' }
const BUDGET_LABELS = ['Low ($5 to $50)', 'Medium ($100 to $1,000)', 'High ($2,500 to $25,000)', 'Extra high ($50,000 to $500,000)']
const TIME_LABELS = ['Short term (1 to 4 hours)', 'Medium term (6 to 18 hours)', 'Long term (1 to 7 days)', 'Unlimited']
const BUILDER_LABELS = ['One at a time', 'Up to 2', 'Up to 3', 'Up to 5']

async function world(on: Parameters<typeof masterWorld>[0], options: MasterOptions = {}) {
  return masterWorld(on, { store: { [POLICY_KEY]: await confirmedPolicy() }, ...options })
}

function limitsBlock(result: unknown): string | undefined {
  return /\n<limits>\n([\s\S]*?)\n<\/limits>\n/.exec(resultText(result))?.[1]
}

test('a new tree asks a group of budgets, an amount of it, a group of times, a span of it, then the builders at once, each with its four options and its chip', async ($, on) => {
  const session = await world(on, { budget: 'Medium ($100 to $1,000)', time: 'Short term (1 to 4 hours)' })
  await $.session.start(START)

  await openedTree($, 'Ship the parser')

  expect(session.dialogs).toEqual([
    { question: BUDGET_QUESTION, header: 'Budget', labels: BUDGET_LABELS },
    { question: BUDGET_PICK_QUESTION, header: 'Medium', labels: ['$100', '$250', '$500', '$1,000'] },
    { question: TIME_QUESTION, header: 'Time', labels: TIME_LABELS },
    { question: TIME_PICK_QUESTION, header: 'Short term', labels: ['1 hour', '2 hours', '3 hours', '4 hours'] },
    { question: BUILDERS_QUESTION, header: 'Builders', labels: BUILDER_LABELS },
  ])
})

test('each group offers its own amounts or spans in the second dialog', async ($, on) => {
  const session = await world(on, { budget: 'xhigh', time: 'Medium term (6 to 18 hours)' })
  await $.session.start(START)
  await openedTree($, 'Ship the parser')

  const picks = session.dialogs.filter(each => each.question === BUDGET_PICK_QUESTION || each.question === TIME_PICK_QUESTION).map(each => [each.header, each.labels])
  expect(picks).toEqual([
    ['Extra high', ['$50,000', '$100,000', '$250,000', '$500,000']],
    ['Medium term', ['6 hours', '8 hours', '12 hours', '18 hours']],
  ])
})

const BUDGETS = [
  ['Low ($5 to $50)', '$25', 25],
  ['High ($2,500 to $25,000)', '$10,000', 10_000],
  ['Medium ($100 to $1,000)', '640', 640],
  ['$1,500', null, 1_500],
  ['750', null, 750],
] as const

for (const [answer, pick, usd] of BUDGETS) {
  test(`the budget answer ${answer}${pick === null ? '' : ` then ${pick}`} is the budget of the tree, in its answer lines and its limits block`, async ($, on) => {
    const session = await world(on, { budget: answer, ...(pick === null ? {} : { budgetPick: pick }) })
    await $.session.start(START)

    const opened = await openedTree($, 'Ship the parser')

    expect(session.book().trees[0]?.capNano).toBe(usd * DOLLAR)
    expect(session.dialogs.some(each => each.question === BUDGET_PICK_QUESTION)).toBe(pick !== null)
    expect(lineOf(opened, 'budget_usd')).toBe(`${String(usd)}.00`)
    expect(limitsBlock(opened)).toBe(`budget_usd=${String(usd)}.00\ntime=unlimited\nends_at=none\nmax_builders=5`)
  })
}

const TIMES = [
  ['Short term (1 to 4 hours)', '3 hours', 3 * HOUR, '3 hours'],
  ['Medium term (6 to 18 hours)', '12 hours', 12 * HOUR, '12 hours'],
  ['Long term (1 to 7 days)', '7 days', 7 * DAY, '7 days'],
  ['short', '90m', 90 * MINUTE, '90 minutes'],
  ['36h', null, 36 * HOUR, '36 hours'],
  ['2d', null, 2 * DAY, '2 days'],
] as const

for (const [answer, pick, timeMs, words] of TIMES) {
  test(`the time answer ${answer}${pick === null ? '' : ` then ${pick}`} is the time of the tree, counted from the answer, in its answer lines and its limits block`, async ($, on) => {
    const session = await world(on, { time: answer, ...(pick === null ? {} : { timePick: pick }) })
    await $.session.start(START)
    await session.clock.advance(5 * MINUTE)
    const now = session.clock.now()

    const opened = await openedTree($, 'Ship the parser')

    const tree = session.book().trees[0]
    expect([tree?.timeMs, tree?.deadlineAt]).toEqual([timeMs, now + timeMs])
    expect([lineOf(opened, 'time'), lineOf(opened, 'ends_at')]).toEqual([words, whenText(now + timeMs)])
    expect(limitsBlock(opened)).toBe(`budget_usd=100000.00\ntime=${words}\nends_at=${whenText(now + timeMs)}\nmax_builders=5`)
  })
}

const BUILDERS = [
  ['One at a time', 1],
  ['Up to 3', 3],
  ['8', 8],
  ['up to 12', 12],
] as const

for (const [answer, count] of BUILDERS) {
  test(`the builders answer ${answer} lets ${String(count)} builders run at once in the tree, in its answer lines`, async ($, on) => {
    const session = await world(on, { builders: answer })
    await $.session.start(START)

    const opened = await openedTree($, 'Ship the parser')

    expect(session.book().trees[0]?.maxBuilders).toBe(count)
    expect(lineOf(opened, 'max_builders')).toBe(String(count))
  })
}

test('the time answer Unlimited gives the tree no deadline', async ($, on) => {
  const session = await world(on, { time: 'Unlimited' })
  await $.session.start(START)

  const opened = await openedTree($, 'Ship the parser')

  expect([session.book().trees[0]?.timeMs, session.book().trees[0]?.deadlineAt]).toEqual([null, null])
  expect([lineOf(opened, 'time'), lineOf(opened, 'ends_at')]).toEqual(['unlimited', 'none'])
})

test('a dismissed budget dialog refuses, asks no time and opens nothing, and the next call asks again and opens the tree', async ($, on) => {
  const session = await world(on, { budget: null })
  await $.session.start(START)

  const dismissed = await openedTree($, 'Ship the parser')
  const asked = session.dialogs.map(each => each.question)
  const treesAfter = session.book().trees.length
  session.limitAnswers.budget = 'medium'
  const again = await $.tool.call({ tool: TREE_OPEN })

  expect(dismissed.deny).toBe('rex_tree_open: the person chose no budget for the tree, got a dismissed question; call rex_tree_open again, and the person chooses one of low, medium, high, xhigh, or an amount in dollars such as 750')
  expect(asked).toEqual([BUDGET_QUESTION])
  expect(treesAfter).toBe(0)
  expect(session.dialogs.map(each => each.question)).toEqual([BUDGET_QUESTION, BUDGET_QUESTION, BUDGET_PICK_QUESTION, TIME_QUESTION, BUILDERS_QUESTION])
  expect(lineOf(again, 'state')).toBe('running')
  expect(session.book().trees.map(tree => [tree.charter, tree.capNano])).toEqual([['Ship the parser', 100 * DOLLAR]])
})

test('a dismissed time dialog refuses and opens nothing, and the next call asks both again', async ($, on) => {
  const session = await world(on, { time: null })
  await $.session.start(START)

  const dismissed = await openedTree($, 'Ship the parser')
  const treesAfter = session.book().trees.length
  session.limitAnswers.time = '2d'
  const again = await $.tool.call({ tool: TREE_OPEN })

  expect(dismissed.deny).toBe('rex_tree_open: the person chose no time for the tree, got a dismissed question; call rex_tree_open again, and the person chooses one of short, medium, long, unlimited, or a span such as 90m, 36h or 2d')
  expect(treesAfter).toBe(0)
  expect(session.dialogs.map(each => each.question)).toEqual([BUDGET_QUESTION, TIME_QUESTION, BUDGET_QUESTION, TIME_QUESTION, BUILDERS_QUESTION])
  expect(session.book().trees.map(tree => tree.timeMs)).toEqual([2 * DAY])
  expect(lineOf(again, 'time')).toBe('2 days')
})

test('an unreadable budget or time answer refuses with what the person typed, and opens nothing', async ($, on) => {
  const session = await world(on, { budget: 'lots' })
  await $.session.start(START)

  const budget = await openedTree($, 'Ship the parser')
  session.limitAnswers.budget = '$20'
  session.limitAnswers.time = 'soon'
  const time = await $.tool.call({ tool: TREE_OPEN })
  session.limitAnswers.budget = '0'
  const zero = await $.tool.call({ tool: TREE_OPEN })
  session.limitAnswers.budget = '$20'
  session.limitAnswers.time = '2h'
  session.limitAnswers.builders = '0'
  const builders = await $.tool.call({ tool: TREE_OPEN })
  session.limitAnswers.builders = null
  const dismissed = await $.tool.call({ tool: TREE_OPEN })

  expect(budget.deny).toBe('rex_tree_open: the person chose no budget for the tree, got lots; call rex_tree_open again, and the person chooses one of low, medium, high, xhigh, or an amount in dollars such as 750')
  expect(time.deny).toBe('rex_tree_open: the person chose no time for the tree, got soon; call rex_tree_open again, and the person chooses one of short, medium, long, unlimited, or a span such as 90m, 36h or 2d')
  expect(zero.deny).toBe('rex_tree_open: the person chose no budget for the tree, got 0; call rex_tree_open again, and the person chooses one of low, medium, high, xhigh, or an amount in dollars such as 750')
  expect(builders.deny).toBe('rex_tree_open: the person chose no count of builders for the tree, got 0; call rex_tree_open again, and the person chooses a whole number from 1 to 20')
  expect(dismissed.deny).toBe('rex_tree_open: the person chose no count of builders for the tree, got a dismissed question; call rex_tree_open again, and the person chooses a whole number from 1 to 20')
  expect(session.book().trees).toEqual([])
})

test('a headless tree asks nothing, takes tree_usd of the policy as its budget, has no time limit, and leaves its builders at once to the policy', async ($, on) => {
  const session = masterWorld(on, { store: { [POLICY_KEY]: await confirmedPolicy({ allow_headless: true, tree_usd: 42 }) }, env: CEILING_ENV })
  await $.session.start(HEADLESS_START)

  const opened = await openedTree($, 'Ship the parser', { kind: 'sdk' })

  expect(session.dialogs).toEqual([])
  expect([session.book().trees[0]?.capNano, session.book().trees[0]?.timeMs, session.book().trees[0]?.deadlineAt, session.book().trees[0]?.maxBuilders]).toEqual([42 * DOLLAR, null, null, null])
  expect([lineOf(opened, 'budget_usd'), lineOf(opened, 'time'), lineOf(opened, 'ends_at'), lineOf(opened, 'max_builders'), lineOf(opened, 'person')]).toEqual(['42.00', 'unlimited', 'none', 'policy', 'no'])
})

test('rex_tree_open again on the live tree of the session asks nothing and answers the limits it holds', async ($, on) => {
  const session = await world(on, { budget: '$5,000', time: '36h' })
  await $.session.start(START)

  await openedTree($, 'Ship the parser')
  session.limitAnswers.budget = 'low'
  const again = await $.tool.call({ tool: TREE_OPEN })

  expect(session.dialogs).toHaveLength(3)
  expect([lineOf(again, 'existing'), lineOf(again, 'budget_usd'), lineOf(again, 'time')]).toEqual(['yes', '5000.00', '36 hours'])
  expect(limitsBlock(again)?.startsWith('budget_usd=5000.00\ntime=36 hours\nends_at=')).toBe(true)
})

test('resume from the store asks the budget, the time and the builders again, and the restored tree holds the answers, not the stored cap', async ($, on) => {
  const policy = await confirmedPolicy({ tree_usd: 400 })
  const shown = { tree: { id: 't1', session_id: 'old', master_agent_id: null, charter: 'Ship the parser.', charter_hash: 'sha256:c', policy_hash: policy.confirmed_hash, state: 'running', cap_usd: 150, report_file: null, started_at: '2026-11-13T19:00:00.000Z', closed_at: null }, jobs: [], questions: [] }
  const session = masterWorld(on, { store: { [POLICY_KEY]: policy }, budget: 'Medium ($100 to $1,000)', budgetPick: '$250', time: 'Long term (1 to 7 days)', timePick: '3 days', builders: 'Up to 2', processAnswer: byRule([{ starts: ['rex', 'tree', 'show'], answer: ran(`${JSON.stringify(shown)}\n`) }, ...placesRules('origin')]) })
  await $.session.start(START)
  const now = session.clock.now()

  const resumed = await openedTree($, 'resume')

  const tree = session.book().trees.find(each => each.id === 't1')
  expect(session.dialogs.map(each => each.question)).toEqual([BUDGET_QUESTION, BUDGET_PICK_QUESTION, TIME_QUESTION, TIME_PICK_QUESTION, BUILDERS_QUESTION])
  expect([tree?.session, tree?.capNano, tree?.timeMs, tree?.deadlineAt, tree?.maxBuilders]).toEqual([SESSION, 250 * DOLLAR, 3 * DAY, now + 3 * DAY, 2])
  expect([lineOf(resumed, 'resumed'), lineOf(resumed, 'budget_usd'), lineOf(resumed, 'time')]).toEqual(['yes', '250.00', '3 days'])
  expect(resultText(resumed)).toContain(`\n<repo>\nrepo=${ROOT}\n`)
})

test('a resume whose budget dialog is dismissed restores nothing', async ($, on) => {
  const policy = await confirmedPolicy()
  const shown = { tree: { id: 't1', session_id: 'old', master_agent_id: null, charter: 'Ship the parser.', charter_hash: 'sha256:c', policy_hash: policy.confirmed_hash, state: 'running', cap_usd: 150, report_file: null, started_at: '2026-11-13T19:00:00.000Z', closed_at: null }, jobs: [], questions: [] }
  const session = masterWorld(on, { store: { [POLICY_KEY]: policy }, budget: null, processAnswer: byRule([{ starts: ['rex', 'tree', 'show'], answer: ran(`${JSON.stringify(shown)}\n`) }, ...placesRules('origin')]) })
  await $.session.start(START)

  const resumed = await openedTree($, 'resume')

  expect(resumed.deny).toMatch(/^rex_tree_open: the person chose no budget for the tree, got a dismissed question;/)
  expect(session.book().trees).toEqual([])
})
