// Proves rex_assign through the engine in the world of the record 2 seam: the cap at the default 3, at 3 and at 6 from the session or the repo, a language file of a chosen skill, the record and the rex_status lines, the decision events against the shared batch, the role lines, the callers, and the seam to rex_job_plan.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, CONFIG_ON, ROOT, START_MS, world } from '../book/kit'
import { startRunIn } from '../book/runs'
import { sharedJson } from '../book/shared'
import { files, lineOf, ok, scripted } from '../tools/act-kit'
import { jsonField } from '../tools/binary'
import { omsArgv } from '../tools/plan'
import { ASSIGN, ASSIGN_LINES, asEventData, assignCall, assignFiles, batchDecisions, decisionEvents, linesOf, RECORD_2, START, STATUS, withChoices, worldBook } from './assign-kit'
import { cache, FOLDER_TREE, library } from '../skills/use-kit'

const FOUR_IN_FULL = withChoices(
  { skill: 'rex-code-failure-policy', place: 'full', reason: 'every step reads outside input' },
  { skill: 'rex-code-tests-unit-testing', place: 'full', confirm: 'yes', reason: 'the parser gets unit tests' },
)
const FOURTH_OPEN_WHEN = withChoices(
  { skill: 'rex-code-failure-policy', place: 'full', reason: 'every step reads outside input' },
  { skill: 'rex-code-tests-unit-testing', place: 'open-when', confirm: 'yes', when: 'you add a pure helper', reason: 'the parser gets unit tests' },
)
const OVER_THE_CAP =
  'rex_assign: task T2 has 4 skills in full, got rex-code-essentials, rex-code-tdd, rex-code-failure-policy, rex-code-tests-unit-testing; the cap is 3 (REX_SKILL_CAP of this session): move 1 of them to open-when with its case, or split the task into passes that run in sequence'
const ERGONOMICS = 'task.T2.open_when.rex-code-ergonomics=you design a public API, names, types or signatures, and this page is not enough'
const MOCKING = 'task.T2.open_when.rex-code-tdd/mocking.md=a test crosses to an outside API or database, depends on time or randomness, or crosses the file system'
const REVIEW = 'task.T2.open_when.rex-pr-review=you review your own diff before the report'
const SPIKE = 'task.T2.open_when.rex-code-spike=you rest on an approach that is not proven'
const ROLE = { role: 'engineer', intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' } as const
const OMS_STDOUT = String(jsonField(RECORD_2, 'oms_stdout'))

function capLines(cap: '3' | '6'): readonly string[] {
  return ['cap=' + cap, 'cap_from=session']
}

test('rex_assign refuses four skills in full for one task at a cap of 3', async ($, on) => {
  const env = assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })

  expect(refused.deny).toBe(OVER_THE_CAP)
  expect(session.book().jobs[0]?.decisions).toEqual([])
  expect(session.calls.filter(call => call.argv[1] === 'oms')).toEqual([])
  env.setCap('6')
  const taken = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })
  expect([lineOf(taken, 'cap'), lineOf(taken, 'cap_from'), lineOf(taken, 'task.T2.skills')]).toEqual(['6', 'session', 'rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md,rex-code-failure-policy,rex-code-tests-unit-testing'])
})

test('rex_assign takes three skills in full and the fourth as open-when at a cap of 3', async ($, on) => {
  const env = assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)
  const tail = [
    'task.T2.skills=rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md,rex-code-failure-policy',
    'task.T2.open_when.rex-code-tests-unit-testing=you add a pure helper',
    ERGONOMICS,
    MOCKING,
    REVIEW,
    SPIKE,
    'source.T2.rex-code-essentials=rule',
    'source.T2.rex-code-tdd=declared',
    'source.T2.rex-code-tdd/rust.md=declared',
    'source.T2.rex-code-failure-policy=declared',
    'source.T2.rex-code-tests-unit-testing=keyword',
    'source.T2.rex-code-ergonomics=rule',
    'source.T2.rex-code-tdd/mocking.md=declared',
    'source.T2.rex-pr-review=override',
    'source.T2.rex-code-spike=override',
  ]

  const atThree = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOURTH_OPEN_WHEN }) })
  const recorded = session.book().jobs[0]?.decisions.length
  env.setCap('6')
  const atSix = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOURTH_OPEN_WHEN }) })

  expect(linesOf(atThree)).toEqual([...capLines('3'), ...tail])
  expect(linesOf(atSix)).toEqual([...capLines('6'), ...tail])
  expect([recorded, session.book().jobs[0]?.decisions.length]).toEqual([9, 9])
})

test('rex_assign refuses four skills in full with no cap setting, at the default cap of 3, and takes them with REX_SKILL_CAP=6', async ($, on) => {
  const env = assignFiles(on, { cap: null })
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })
  env.setCap('6')
  const taken = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })

  expect(linesOf(taken).slice(0, 3)).toEqual([...capLines('6'), 'task.T2.skills=rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md,rex-code-failure-policy,rex-code-tests-unit-testing'])
  const decisions = session.book().jobs[0]?.decisions ?? []
  expect(decisions.filter(decision => decision.item === 'skill').map(decision => decision.value)).toEqual(['rex-code-essentials', 'rex-code-tdd', 'rex-code-failure-policy', 'rex-code-tests-unit-testing'])
  expect(decisions.filter(decision => decision.item.startsWith('language.')).map(decision => decision.item)).toEqual(['language.rex-code-tdd/rust.md'])
  expect(refused.deny).toBe(OVER_THE_CAP.replace('(REX_SKILL_CAP of this session)', '(the default)'))
})

test('a language file of a chosen skill is placed in full on a language match, is absent on no match, and is not counted', async ($, on) => {
  const env = assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)
  const both = { tasks: [...assignCall().tasks, ...assignCall({ id: 'T3', request: 'T2', langs: ['ts'] }).tasks], roles: [] }

  const atThree = await $.tool.call({ tool: ASSIGN, ...both })
  env.setCap('6')
  const atSix = await $.tool.call({ tool: ASSIGN, ...both })

  for (const [result, cap] of [
    [atThree, '3'],
    [atSix, '6'],
  ] as const) {
    expect(linesOf(result).slice(0, 2)).toEqual(capLines(cap))
    expect(lineOf(result, 'task.T2.skills')).toBe('rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md')
    expect(lineOf(result, 'task.T3.skills')).toBe('rex-gap-ts,rex-code-essentials,rex-code-tdd')
  }
  const decisions = session.book().jobs[0]?.decisions ?? []
  const own = (task: string) => decisions.filter(decision => decision.subject === `task:${task}`)
  const language = own('T2').find(decision => decision.item === 'language.rex-code-tdd/rust.md')
  expect(language === undefined ? null : asEventData(language)).toEqual(batchDecisions()[5])
  expect(own('T2').map(decision => decision.item).indexOf('language.rex-code-tdd/rust.md')).toBe(own('T2').map(decision => decision.item).indexOf('open_when.rex-code-ergonomics') + 1)
  expect(own('T2').filter(decision => decision.item === 'skill').length).toBe(2)
  expect(own('T3').some(decision => decision.item.startsWith('language.'))).toBe(false)
  const withoutGap = own('T3').filter(decision => decision.value !== 'rex-gap-ts')
  expect(withoutGap.map(decision => [decision.item, decision.value, decision.source])).toEqual(
    own('T2')
      .filter(decision => !decision.item.startsWith('language.'))
      .map(decision => [decision.item, decision.value, decision.source]),
  )
})

test('each placement is recorded with its source and rex_status prints it', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)

  const assigned = await $.tool.call({ tool: ASSIGN, ...assignCall() })
  const status = await $.tool.call({ tool: STATUS })

  expect(linesOf(assigned)).toEqual(ASSIGN_LINES)
  expect(session.book().jobs[0]?.decisions.map(asEventData)).toEqual(batchDecisions())
  expect(linesOf(status).filter(line => line.startsWith('decision.'))).toEqual([
    'decision.T2.rex-code-essentials=rule: read first; rule: writes_code=true',
    'decision.T2.rex-code-tdd=declared: read first; declared: activity build',
    'decision.T2.rex-code-failure-policy=declared: open when you handle a library answer that failed; only the fetch step reads outside input',
    'decision.T2.rex-code-tests-unit-testing=keyword: left out; the task writes no unit test',
    'decision.T2.rex-code-ergonomics=rule: open when you design a public API, names, types or signatures, and this page is not enough; declared by rex-code-essentials',
    'decision.T2.rex-code-tdd/rust.md=declared: read first (language rust); declared by rex-code-tdd: language rust',
    'decision.T2.rex-code-tdd/mocking.md=declared: open when a test crosses to an outside API or database, depends on time or randomness, or crosses the file system; declared by rex-code-tdd',
    'decision.T2.rex-pr-review=override: open when you review your own diff before the report; a listed skill that no search returns',
    'decision.T2.rex-code-spike=override: open when you rest on an approach that is not proven; overlay: this repo spikes every unproven crate',
  ])
  expect(linesOf(assigned).filter(line => line.startsWith('role.'))).toEqual([])
})

test('the decision events of rex_assign equal the decisions of the shared record 2 batch', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_ON, seed: worldBook(undefined, 'on') })
  await $.session.start(START)

  await $.tool.call({ tool: ASSIGN, ...assignCall() })

  expect(decisionEvents(session).map(data => JSON.stringify(data))).toEqual(batchDecisions().map(data => JSON.stringify(data)))
})

test('rex_assign still needs tasks and roles, and its last call answers the role lines', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const argv = omsArgv({ prefs: { duration: null, budget: null, autonomy: null }, ratings: { intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' } })
  const session = world(on, { config: CONFIG_OFF, seed: worldBook(), processAnswer: scripted([{ argv, answer: ok(OMS_STDOUT) }]) })
  await $.session.start(START)
  await $.tool.call({ tool: ASSIGN, ...assignCall() })
  const { tasks } = assignCall()

  const noRoles = await $.tool.call({ tool: ASSIGN, tasks })
  const noTasks = await $.tool.call({ tool: ASSIGN, roles: [] })
  const last = await $.tool.call({ tool: ASSIGN, tasks, roles: [ROLE] })

  expect(noRoles.deny).toBe('rex_assign: roles must be a list, got none; give the roles of the role table with their ratings')
  expect(noTasks.deny).toBe('rex_assign: tasks must be a list, got none; give the tasks of the work breakdown')
  expect(linesOf(last)).toEqual([...ASSIGN_LINES, 'role.engineer=super-rex:model-high-effort-high'])
  expect(session.calls.filter(call => call.argv[1] === 'oms').map(call => call.argv)).toEqual([argv])
  const decisions = session.book().jobs[0]?.decisions ?? []
  expect(decisions.filter(decision => decision.item === 'grid_agent').map(decision => [decision.subject, decision.value, decision.source])).toEqual([['role:engineer', 'super-rex:model-high-effort-high', 'decision-agent']])
  expect(decisions.length).toBe(10)
})

test('rex_assign answers a builder and the decision agent of its job, before a plan by its Task line, and no one else', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const spawn = { toolUseId: null, parentAgentId: null, agentType: 'super-rex:model-high-effort-high', isOwnSpawn: false } as const
  const withDecider = startRunIn(worldBook(), { ...spawn, agentId: 'd1', description: 'decide', task: 'decision-maker' }, START_MS + 1000)
  const withOther = startRunIn(withDecider, { ...spawn, agentId: 'w1', description: 'work', task: 'T2' }, START_MS + 1000)
  const session = world(on, { config: CONFIG_OFF, seed: withOther })
  await $.session.start(START)

  const decider = await $.tool.call({ tool: ASSIGN, agentId: 'd1', ...assignCall() })
  const other = await $.tool.call({ tool: ASSIGN, agentId: 'w1', ...assignCall() })
  const stranger = await $.tool.call({ tool: ASSIGN, agentId: 'x9', ...assignCall() })
  const builder = await $.tool.call({ tool: ASSIGN, ...assignCall() })

  expect([linesOf(decider), linesOf(builder)]).toEqual([ASSIGN_LINES, ASSIGN_LINES])
  expect(other.deny).toBe('rex_assign: only a builder or the decision-maker agent of its job may call it, got agent')
  expect(stranger.deny).toBe('rex_assign: only a builder or the decision-maker agent of its job may call it, got agent')
  expect(session.book().jobs[0]?.decisions.length).toBe(9)
})

test('rex_job_plan takes the skills rex_assign recorded, with their sources, and rex_status gives each decision', async ($, on) => {
  assignFiles(on)
  cache(on)
  files(on, FOLDER_TREE)
  const plan = jsonField(RECORD_2, 'plan')
  const argv = omsArgv({ prefs: { duration: null, budget: null, autonomy: null }, ratings: { intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' } })
  const session = world(on, { config: CONFIG_OFF, seed: worldBook(), processAnswer: scripted([{ argv, answer: ok(OMS_STDOUT) }]), mcpAnswer: library().answer })
  await $.session.start(START)
  await $.tool.call({ tool: ASSIGN, ...assignCall() })

  const planned = await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...(typeof plan === 'object' && plan !== null ? plan : {}) })
  const status = await $.tool.call({ tool: STATUS })

  expect(lineOf(planned, 'manifest_files')).toBe('8')
  expect(session.book().jobs[0]?.plan?.tasks).toEqual([
    {
      id: 'T2',
      role: 'engineer',
      skills: ['rex-code-essentials', 'rex-code-tdd', 'rex-code-tdd/rust.md'],
      openWhen: [
        { skill: 'rex-code-failure-policy', file: null, when: 'you handle a library answer that failed', origin: 'added' },
        { skill: 'rex-code-ergonomics', file: null, when: 'you design a public API, names, types or signatures, and this page is not enough', origin: 'declared' },
        { skill: 'rex-code-tdd', file: 'mocking.md', when: 'a test crosses to an outside API or database, depends on time or randomness, or crosses the file system', origin: 'declared' },
        { skill: 'rex-pr-review', file: null, when: 'you review your own diff before the report', origin: 'added' },
        { skill: 'rex-code-spike', file: null, when: 'you rest on an approach that is not proven', origin: 'added' },
      ],
    },
  ])
  const sources = linesOf(status)
    .filter(line => line.startsWith('decision.T2.'))
    .map(line => line.slice(line.indexOf('=') + 1, line.indexOf(':')))
  expect([...new Set(sources)].sort()).toEqual(['declared', 'keyword', 'override', 'rule'])
})

/** The key of each `key=value` line of a result. */
function keysOf(result: unknown): readonly string[] {
  return linesOf(result)
    .filter(line => line.includes('='))
    .map(line => line.slice(0, line.indexOf('=')))
}

test('rex_assign answers each key of the shared tools table', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const argv = omsArgv({ prefs: { duration: null, budget: null, autonomy: null }, ratings: { intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' } })
  world(on, { config: CONFIG_OFF, seed: worldBook(), processAnswer: scripted([{ argv, answer: ok(OMS_STDOUT) }]) })
  await $.session.start(START)

  const result = await $.tool.call({ tool: ASSIGN, ...assignCall({}, [ROLE]) })

  const listed = jsonField(jsonField(jsonField(sharedJson('fixtures/shared/tables/tools.json'), 'tools'), 'rex_assign'), 'keys')
  const seen = keysOf(result)
  const matches = (key: string) => new RegExp(`^${key.split(/<[^>]+>/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+')}$`)
  expect((Array.isArray(listed) ? listed.map(String) : []).filter(key => !seen.some(one => matches(key).test(one)))).toEqual([])
  expect(seen.filter(one => !(Array.isArray(listed) ? listed.map(String) : []).some(key => matches(key).test(one)))).toEqual([])
})

const PANE = {
  plugin: 'super-rex',
  component: 'Pane',
  requestId: 'rex',
  props: { title: 'SuperRex', isFocused: true, bodyColumns: 120, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {}, id: 'rex', plugin: 'super-rex' },
} as const

test('the Decisions view shows each recorded placement with its source and reason', async ($, on) => {
  assignFiles(on)
  files(on, {})
  world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)
  await $.tool.call({ tool: ASSIGN, ...assignCall() })

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: 'view-decisions' })
  const rows = (await ui.findAll({ type: 'Text' })).map(found => found.text)
  await ui.unmount()

  expect(rows).toContain('0gaq820001 task:T2 skill=rex-code-essentials · rule: rule: writes_code=true')
  expect(rows).toContain('0gaq820001 task:T2 no.rex-code-tests-unit-testing=no · keyword: the task writes no unit test')
  expect(rows).toContain(`0gaq820001 task:T2 language.rex-code-tdd/rust.md=rust · declared: declared by rex-code-tdd: language rust`)
})

test('the cap comes from REX_SKILL_CAP, which wins over skill_cap of the repo, else skill_cap, else 3, and a bad value of either is refused', async ($, on) => {
  const env = assignFiles(on, { cap: 'three' })
  files(on, {})
  const config = '{ "version": 1, "storage": "off", "depth": 4, "jobs_from_sdk": true, "min_claude_code": "2.1.323", "skill_cap": 6 }'
  const session = world(on, { config, seed: worldBook() })
  await $.session.start(START)

  const badSession = await $.tool.call({ tool: ASSIGN, ...assignCall() })
  env.setCap('3')
  const sessionWins = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })
  env.setCap(null)
  const repoTaken = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })

  expect(badSession.deny).toBe('rex_assign: REX_SKILL_CAP must be a whole number from 1 to 99, got "three"; set it to 3, or unset it')
  expect(sessionWins.deny).toBe(OVER_THE_CAP)
  expect(linesOf(repoTaken).slice(0, 2)).toEqual(['cap=6', 'cap_from=repo'])
  expect(session.book().jobs[0]?.decisions.filter(decision => decision.item === 'skill').map(decision => decision.value)).toEqual(['rex-code-essentials', 'rex-code-tdd', 'rex-code-failure-policy', 'rex-code-tests-unit-testing'])
})

test('a plan of four skills in full with skill_cap 3 in the repo config is refused with the repo named', async ($, on) => {
  assignFiles(on, { cap: null })
  files(on, {})
  world(on, { config: '{ "version": 1, "storage": "off", "skill_cap": 3 }', seed: worldBook() })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: FOUR_IN_FULL }) })

  expect(refused.deny).toBe(OVER_THE_CAP.replace('(REX_SKILL_CAP of this session)', `(skill_cap of ${ROOT}/.rex/config.json)`))
})

test('a skill_cap of the repo that is not a whole number from 1 to 99 is refused', async ($, on) => {
  assignFiles(on, { cap: null })
  files(on, {})
  world(on, { config: '{ "version": 1, "storage": "off", "skill_cap": "x" }', seed: worldBook() })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: ASSIGN, ...assignCall() })

  expect(refused.deny).toBe(`rex_assign: skill_cap of ${ROOT}/.rex/config.json must be a whole number from 1 to 99, got "x"; set it to 3, or remove the key`)
})
