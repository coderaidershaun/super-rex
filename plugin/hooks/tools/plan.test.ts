// Proves rex_job_plan (once, then only with amend; grid agents from rex oms; the cap; each file fetched, checked and cached; the manifest), rex_recall and rex_job_close against their shared call files and the shared record 2 batch.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, CONFIG_ON, ROOT, world } from '../book/kit'
import type { ProcessCall } from '../book/kit'
import { sharedJson } from '../book/shared'
import { events } from '../search/search-kit'
import { hashText } from '../skills/resolve'
import {
  AMEND_CALL,
  AMEND_LINES,
  CHANGED_TEXTS,
  CLOSE,
  assignFiles,
  batchData,
  cache,
  CACHE,
  decidedBook,
  FOLDER_TREE,
  folderReads,
  fullCache,
  getsOf,
  hexOf,
  IGNORE,
  LIBRARY_TEXTS,
  library,
  PLAN,
  PLAN_CALL,
  PLAN_LINES,
  omsCalls,
  plannedWorld,
  processes,
  SKILL,
  withSecondJob,
} from '../skills/use-kit'
import { ASSIGN, assignCall, linesOf, withChoices, worldBook, worldSearch } from '../assign/assign-kit'
import { spawnInput } from '../book/kit'
import { AUTHOR, SKILL_FILES, spawnsKept } from '../pipeline/assembly.fixture'
import { jsonField } from './binary'
import { callFile, cleanCalls, exit, files, JOB, lineOf, ok, resultText, scripted, seededBook } from './act-kit'

test('rex_job_plan gets each file in full and each open-when item, checks it and caches it, and its plan event equals the shared batch', async ($, on) => {
  assignFiles(on)
  const reads = folderReads(on)
  const held = cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: library().answer })
  await $.session.start(START)

  const planned = await $.tool.call({ tool: PLAN, ...PLAN_CALL })

  expect(linesOf(planned)).toEqual(PLAN_LINES)
  expect(session.calls.filter(call => call.argv[1] === 'oms')).toHaveLength(1)
  expect(getsOf(session.mcpCalls)).toEqual([
    'rex-code-essentials/SKILL.md',
    'rex-code-tdd/SKILL.md',
    'rex-code-tdd/rust.md',
    'rex-code-failure-policy/SKILL.md',
    'rex-code-ergonomics/SKILL.md',
    'rex-code-tdd/mocking.md',
    'rex-pr-review/SKILL.md',
    'rex-code-spike/SKILL.md',
  ])
  const texts = [...['rex-code-essentials/SKILL.md', 'rex-code-tdd/SKILL.md', 'rex-code-tdd/rust.md', 'rex-code-failure-policy/SKILL.md', 'rex-code-ergonomics/SKILL.md', 'rex-code-tdd/mocking.md'].map(path => LIBRARY_TEXTS[path] ?? ''), FOLDER_TREE['plugin:skills/rex-pr-review/SKILL.md'] ?? '', LIBRARY_TEXTS['rex-code-spike/SKILL.md'] ?? '']
  expect(held.writes).toEqual([IGNORE, ...(await Promise.all(texts.map(async text => `${CACHE}/${await hexOf(text)}`)))])
  expect(reads.map(path => path.slice(path.lastIndexOf('/skills/')))).toEqual(['/skills/rex-pr-review/SKILL.md'])
  expect(reads[0]?.startsWith(ROOT)).toBe(false)
  expect(events(session, 'job.plan').map(event => event.data)).toEqual([batchData(18)])
  expect(events(session, 'decision')).toEqual([])
})

test('a file whose text changed after the search fails its fingerprint check at rex_job_plan', async ($, on) => {
  assignFiles(on)
  const held = cache(on)
  files(on, FOLDER_TREE)
  const changed = library()
  changed.change('rex-code-tdd/SKILL.md', '# rex-code-tdd, changed\n')
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: changed.answer })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: PLAN, ...PLAN_CALL })

  const got = await hexOf('# rex-code-tdd, changed\n')
  expect(refused.deny).toBe(
    `rex_job_plan: rex-code-tdd/SKILL.md of library super-rex changed after the search, got sha256 ${got} where search c2 gave f7e424ec7fb6519e10855d98195e8f4a44e43e417504610e2137872833af5854; search again for task T2, then call rex_assign and rex_job_plan again`,
  )
  expect(getsOf(session.mcpCalls)).toEqual(['rex-code-essentials/SKILL.md', 'rex-code-tdd/SKILL.md'])
  expect(held.writes).toEqual([IGNORE, `${CACHE}/3f38987cb8f96c76cefa6a8b70fe667ce5f2b47753406ea6f0da0d8c116bcc7b`])
  expect([session.book().jobs[0]?.plan, events(session, 'job.plan')]).toEqual([null, []])
})

test('an amend gets no file that the cache holds, and its events equal the shared batch', async ($, on) => {
  assignFiles(on)
  const reads = folderReads(on)
  const held = cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: library().answer })
  await $.session.start(START)
  await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  const getsBefore = getsOf(session.mcpCalls).length
  const readsBefore = reads.length

  const amended = await $.tool.call({ tool: PLAN, ...AMEND_CALL })

  expect(linesOf(amended)).toEqual(AMEND_LINES)
  expect(getsOf(session.mcpCalls).slice(getsBefore)).toEqual(['house-style/SKILL.md'])
  expect(reads.slice(readsBefore)).toEqual([`${ROOT}/.claude/skills/house-style/SKILL.md`])
  expect(events(session, 'decision').map(event => event.data)).toEqual([batchData(19)])
  expect(events(session, 'job.amend').map(event => event.data)).toEqual([batchData(20)])
  expect(held.writes.filter(path => path !== IGNORE)).toHaveLength(9)
})

test('an override of rex_job_plan changes the case of an item that rex_assign added, and the plan holds the new case', async ($, on) => {
  assignFiles(on)
  cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(2), mcpAnswer: library().answer })
  await $.session.start(START)
  const override = { subject: 'task:T2', item: 'open_when.rex-pr-review', value: 'you review the diff of another agent', reason: 'the challenger asks for the case of a reviewer' }

  await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides: [override] })
  await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides: [override], amend: true })

  const id = await hashText('0gaq820001|task:T2|open_when.rex-pr-review|you review the diff of another agent|override')
  expect(id).not.toBe(jsonField(batchData(16), 'assignment_id'))
  expect(events(session, 'decision').map(event => [jsonField(event.data, 'assignment_id'), jsonField(event.data, 'value')])).toEqual([[id, 'you review the diff of another agent']])
  expect(session.book().jobs[0]?.plan?.tasks[0]?.openWhen.map(open => [open.skill, open.when, open.origin])).toEqual([
    ['rex-code-failure-policy', 'you handle a library answer that failed', 'added'],
    ['rex-code-ergonomics', 'you design a public API, names, types or signatures, and this page is not enough', 'declared'],
    ['rex-code-tdd', 'a test crosses to an outside API or database, depends on time or randomness, or crosses the file system', 'declared'],
    ['rex-pr-review', 'you review the diff of another agent', 'added'],
    ['rex-code-spike', 'you rest on an approach that is not proven', 'added'],
  ])
})

test('a skill file of .rex/skills with a byte order mark is refused at rex_job_plan', async ($, on) => {
  assignFiles(on)
  const held = cache(on)
  const fork = `${ROOT}/.rex/skills/rex-code-tdd/SKILL.md`
  files(on, { ...FOLDER_TREE, [fork]: '\uFEFF# a fork\n' })
  const session = world(on, { config: CONFIG_OFF, seed: decidedBook(), processAnswer: processes(), mcpAnswer: library().answer })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: PLAN, ...PLAN_CALL })

  expect(refused.deny).toBe(`rex_job_plan: ${fork} is not plain UTF-8 text, got a byte order mark or a broken byte; save it as UTF-8 with no byte order mark`)
  expect(session.book().jobs[0]?.plan).toBeNull()
  expect(held.writes).toEqual([IGNORE, `${CACHE}/3f38987cb8f96c76cefa6a8b70fe667ce5f2b47753406ea6f0da0d8c116bcc7b`])
  expect(held.has(await hexOf('# a fork\n'))).toBe(false)
})

test('an amend gets a file that the cache lost again, checks it against the newest card, and replaces its manifest entry', async ($, on) => {
  assignFiles(on)
  const full = await fullCache()
  const changedHex = await hexOf('# rex-code-tdd, changed\n')
  const tddHex = 'f7e424ec7fb6519e10855d98195e8f4a44e43e417504610e2137872833af5854'
  const held = cache(on, Object.fromEntries(Object.entries(full).filter(([hex]) => hex !== tddHex)))
  files(on, FOLDER_TREE)
  const changed = library()
  changed.change('rex-code-tdd/SKILL.md', '# rex-code-tdd, changed\n')
  const newer = { ...worldSearch(), call: 'c5', candidates: worldSearch().candidates.map(card => (card.skill === 'rex-code-tdd' ? { ...card, sha256: changedHex } : card)) }
  const seed = withSecondJob(plannedWorld('off', [worldSearch(), newer]), OTHER_JOB, 'b1', [worldSearch()])
  const session = world(on, { config: CONFIG_OFF, seed, mcpAnswer: changed.answer })
  await $.session.start(START)

  const stale = await $.tool.call({ tool: PLAN, ...AMEND_CALL, agentId: 'b1' })
  const staleGets = getsOf(session.mcpCalls)
  const amended = await $.tool.call({ tool: PLAN, ...AMEND_CALL })

  expect(stale.deny).toBe(
    `rex_job_plan: rex-code-tdd/SKILL.md of library super-rex changed after the plan, got sha256 ${changedHex} where the plan recorded ${tddHex}; search again for task T2, then call rex_job_plan with amend: true for task T2`,
  )
  expect(session.book().jobs.find(job => job.id === OTHER_JOB)?.plan?.manifest.find(file => file.skill === 'rex-code-tdd' && file.file === 'SKILL.md')?.hash).toBe(`sha256:${tddHex}`)
  expect(staleGets).toEqual(['rex-code-tdd/SKILL.md'])
  expect(getsOf(session.mcpCalls).slice(staleGets.length)).toEqual(['rex-code-tdd/SKILL.md', 'house-style/SKILL.md'])
  expect([lineOf(amended, 'manifest_files'), lineOf(amended, 'fetched'), lineOf(amended, 'cached'), lineOf(amended, 'from_folder')]).toEqual(['9', '1', '7', '1'])
  expect(session.book().jobs[0]?.plan?.manifest.find(file => file.skill === 'rex-code-tdd' && file.file === 'SKILL.md')?.hash).toBe(`sha256:${changedHex}`)
  expect(held.has(changedHex)).toBe(true)
})

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const OTHER_JOB = '0gaq820002'
const OVER_THE_CAP =
  'rex_job_plan: task T2 has 4 skills in full, got rex-code-essentials, rex-code-tdd, rex-code-failure-policy, rex-code-tests-unit-testing; the cap is 3 (REX_SKILL_CAP of this session): move 1 of them to open-when with its case, or split the task into passes that run in sequence'
const OVER_THE_DEFAULT_CAP = OVER_THE_CAP.replace('(REX_SKILL_CAP of this session)', '(the default)')
const POLICY_IN_FULL = { subject: 'task:T2', item: 'skill', value: 'rex-code-failure-policy', reason: 'every step reads outside input' }
const UNIT_IN_FULL = { subject: 'task:T2', item: 'skill', value: 'rex-code-tests-unit-testing', reason: 'the parser gets unit tests' }
const UNIT_OPEN_WHEN = { subject: 'task:T2', item: 'open_when.rex-code-tests-unit-testing', value: 'you add a pure helper', reason: 'the parser gets unit tests' }

test('rex_job_plan refuses four skills in full for one task with no cap setting, at the default cap of 3, and takes them with REX_SKILL_CAP=6', async ($, on) => {
  const env = assignFiles(on, { cap: null })
  const held = cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(2), mcpAnswer: library().answer })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides: [POLICY_IN_FULL, UNIT_IN_FULL] })

  expect(refused.deny).toBe(OVER_THE_DEFAULT_CAP)
  expect(session.calls.filter(call => call.argv[1] === 'oms')).toHaveLength(1)
  expect([getsOf(session.mcpCalls), held.writes, session.book().jobs[0]?.plan, events(session, 'decision'), events(session, 'job.plan')]).toEqual([[], [], null, [], []])
  env.setCap('6')
  const taken = await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides: [POLICY_IN_FULL, UNIT_IN_FULL] })
  expect([lineOf(taken, 'status'), lineOf(taken, 'cap'), lineOf(taken, 'manifest_files')]).toEqual(['planned', '6', '9'])
  expect(session.book().jobs[0]?.plan?.tasks[0]?.skills).toEqual(['rex-code-essentials', 'rex-code-tdd', 'rex-code-tdd/rust.md', 'rex-code-failure-policy', 'rex-code-tests-unit-testing'])
  expect(events(session, 'decision').map(event => [jsonField(event.data, 'item'), jsonField(event.data, 'value')])).toEqual([
    ['skill', 'rex-code-failure-policy'],
    ['skill', 'rex-code-tests-unit-testing'],
  ])
})

test('rex_job_plan takes four skills in full for one task with skill_cap 6 in the repo config, and REX_SKILL_CAP=3 of the session wins over it', async ($, on) => {
  const env = assignFiles(on, { cap: null })
  cache(on)
  files(on, FOLDER_TREE)
  const config = '{ "version": 1, "storage": "off", "depth": 4, "jobs_from_sdk": true, "min_claude_code": "2.1.323", "skill_cap": 6 }'
  const session = world(on, { config, seed: decidedBook(), processAnswer: processes(2), mcpAnswer: library().answer })
  await $.session.start(START)

  env.setCap('3')
  const refused = await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides: [POLICY_IN_FULL, UNIT_IN_FULL] })
  env.setCap(null)
  const taken = await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides: [POLICY_IN_FULL, UNIT_IN_FULL] })

  expect(refused.deny).toBe(OVER_THE_CAP)
  expect([lineOf(taken, 'status'), lineOf(taken, 'cap'), lineOf(taken, 'manifest_files')]).toEqual(['planned', '6', '9'])
  expect(session.book().jobs[0]?.plan?.tasks[0]?.skills).toEqual(['rex-code-essentials', 'rex-code-tdd', 'rex-code-tdd/rust.md', 'rex-code-failure-policy', 'rex-code-tests-unit-testing'])
})

test('rex_job_plan takes three skills in full and the fourth as open-when at a cap of 3', async ($, on) => {
  const env = assignFiles(on)
  cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_OFF, seed: decidedBook(), processAnswer: processes(2), mcpAnswer: library().answer })
  await $.session.start(START)
  const overrides = [POLICY_IN_FULL, UNIT_OPEN_WHEN]

  const atThree = await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides })
  const atThreeTask = session.book().jobs[0]?.plan?.tasks[0]
  env.setCap('6')
  const atSix = await $.tool.call({ tool: PLAN, ...PLAN_CALL, overrides, amend: true })

  expect([lineOf(atThree, 'status'), lineOf(atThree, 'cap'), lineOf(atSix, 'status'), lineOf(atSix, 'cap')]).toEqual(['planned', '3', 'planned', '6'])
  for (const task of [atThreeTask, session.book().jobs[0]?.plan?.tasks[0]]) {
    expect(task?.skills).toEqual(['rex-code-essentials', 'rex-code-tdd', 'rex-code-tdd/rust.md', 'rex-code-failure-policy'])
    expect(task?.openWhen.map(open => [open.skill, open.file, open.when, open.origin])).toEqual([
      ['rex-code-tests-unit-testing', null, 'you add a pure helper', 'added'],
      ['rex-code-ergonomics', null, 'you design a public API, names, types or signatures, and this page is not enough', 'declared'],
      ['rex-code-tdd', 'mocking.md', 'a test crosses to an outside API or database, depends on time or randomness, or crosses the file system', 'declared'],
      ['rex-pr-review', null, 'you review your own diff before the report', 'added'],
      ['rex-code-spike', null, 'you rest on an approach that is not proven', 'added'],
    ])
  }
})

test('rex_job_plan refuses four skills in full of a task that rex_assign placed nothing for at a cap of 3, and takes them with REX_SKILL_CAP=6', async ($, on) => {
  const env = assignFiles(on)
  cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_OFF, seed: decidedBook(), processAnswer: processes(2), mcpAnswer: library().answer })
  await $.session.start(START)
  const four = ['rex-code-essentials', 'rex-code-tdd', 'rex-code-failure-policy', 'rex-code-tests-unit-testing']
  const call = { ...PLAN_CALL, tasks: [{ id: 'T9', role: 'engineer', skills: four, open_when: [] }] }

  const refused = await $.tool.call({ tool: PLAN, ...call })
  env.setCap('6')
  const taken = await $.tool.call({ tool: PLAN, ...call })

  expect(refused.deny).toBe(OVER_THE_CAP.replace('task T2', 'task T9'))
  expect([lineOf(taken, 'status'), lineOf(taken, 'cap'), lineOf(taken, 'manifest_files')]).toEqual(['planned', '6', '4'])
  expect(session.book().jobs[0]?.plan?.tasks).toEqual([{ id: 'T9', role: 'engineer', skills: four, openWhen: [] }])
})

test('rex_job_plan refuses four skills in full that rex_assign recorded at a cap of 6 once the cap is set to 3', async ($, on) => {
  const env = assignFiles(on, { cap: '6' })
  cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_OFF, seed: worldBook(), processAnswer: processes(2), mcpAnswer: library().answer })
  await $.session.start(START)
  const choices = withChoices(
    { skill: 'rex-code-failure-policy', place: 'full', reason: 'every step reads outside input' },
    { skill: 'rex-code-tests-unit-testing', place: 'full', confirm: 'yes', reason: 'the parser gets unit tests' },
  )
  const assigned = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices }) })

  env.setCap('3')
  const refused = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  env.setCap('6')
  const taken = await $.tool.call({ tool: PLAN, ...PLAN_CALL })

  expect(lineOf(assigned, 'cap')).toBe('6')
  expect(refused.deny).toBe(OVER_THE_CAP)
  expect([lineOf(taken, 'status'), lineOf(taken, 'cap')]).toEqual(['planned', '6'])
  expect(session.book().jobs[0]?.plan?.tasks[0]?.skills).toEqual(['rex-code-essentials', 'rex-code-tdd', 'rex-code-tdd/rust.md', 'rex-code-failure-policy', 'rex-code-tests-unit-testing'])
})

const OMS = callFile(sharedJson('fixtures/shared/calls/oms.json'))
const TDD_TEXTS = { 'rex-code-tdd/SKILL.md': '# TDD\n', 'rex-code-tdd/mocking.md': '# Mocking\n' }
const TDD_PLAN = {
  orchestrator: 'orchestration-builder 0.8.0',
  breakdown: 'T2 engineer',
  tasks: [{ id: 'T2', role: 'engineer', skills: ['rex-code-tdd'], open_when: [{ skill: 'rex-code-tdd', file: 'mocking.md', when: 'a test crosses a process' }] }],
  roles: [{ role: 'engineer', intelligence: 'high', reliability: 'high', consequence: 'high', verification: 'low' }],
}

test('rex_job_plan works once, takes the grid agent from rex oms and records the manifest', async ($, on) => {
  cache(on)
  files(on, {})
  const calls: ProcessCall[] = []
  const session = world(on, {
    config: CONFIG_OFF,
    seed: seededBook({ prefs: { duration: null, budget: 'high', autonomy: 'high' } }),
    processAnswer: scripted([{ argv: OMS.argv, answer: ok(OMS.stdout) }, { argv: OMS.argv, answer: ok(OMS.stdout) }], calls),
    mcpAnswer: library(TDD_TEXTS).answer,
  })
  await $.session.start(START)

  const planned = await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...TDD_PLAN })
  const second = await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...TDD_PLAN })
  const amended = await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...TDD_PLAN, amend: true })

  expect(resultText(planned)).toBe(`job=${JOB}\nstatus=planned\norchestrator=orchestration-builder 0.8.0\nrole.engineer=super-rex:model-xhigh-effort-max\ncap=3\nmanifest_files=2\nfetched=2\ncached=0\nfrom_folder=0\n`)
  expect(second.deny).toBe(`rex_job_plan: job ${JOB} has a plan already, got a second plan; call it with amend: true to replace the rows it names`)
  expect([lineOf(amended, 'role.engineer'), lineOf(amended, 'fetched'), lineOf(amended, 'cached')]).toEqual(['super-rex:model-xhigh-effort-max', '0', '2'])
  expect(calls.map(call => call.argv)).toEqual([OMS.argv, OMS.argv])
  const plan = session.book().jobs[0]?.plan
  expect(plan?.roles.map(role => [role.role, role.gridAgent, role.omsVersion])).toEqual([['engineer', 'model-xhigh-effort-max', 2]])
  expect(plan?.manifest.map(file => [file.skill, file.file, file.source, file.library, file.hash.slice(0, 7)])).toEqual([
    ['rex-code-tdd', 'SKILL.md', 'plugin', 'super-rex', 'sha256:'],
    ['rex-code-tdd', 'mocking.md', 'plugin', 'super-rex', 'sha256:'],
  ])
})

test('rex_job_plan takes the skills rex_assign recorded over the ones in its arguments', async ($, on) => {
  cache(on)
  files(on, {})
  const seed = seededBook({ prefs: { duration: null, budget: 'high', autonomy: 'high' } })
  const decision = { assignmentId: 'a1', subject: 'task:T2', item: 'skill', value: 'rex-gap-ts', source: 'rule', reason: 'TypeScript task', tableVersion: '1', overlayVersion: null } as const
  const withDecision = { ...seed, jobs: seed.jobs.map(job => ({ ...job, decisions: [decision] })) }
  const session = world(on, { config: CONFIG_OFF, seed: withDecision, processAnswer: scripted([{ argv: OMS.argv, answer: ok(OMS.stdout) }]), mcpAnswer: library({ ...TDD_TEXTS, 'rex-gap-ts/SKILL.md': '# Gap\n' }).answer })
  await $.session.start(START)

  await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...TDD_PLAN })

  expect(session.book().jobs[0]?.plan?.tasks).toEqual([{ id: 'T2', role: 'engineer', skills: ['rex-gap-ts'], openWhen: [] }])
})

test('rex_job_plan refuses a skill that no place holds and changes nothing', async ($, on) => {
  const held = cache(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: seededBook({ prefs: { duration: null, budget: 'high', autonomy: 'high' } }), processAnswer: scripted([{ argv: OMS.argv, answer: ok(OMS.stdout) }]), mcpAnswer: library({}).answer })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...TDD_PLAN })

  expect(refused.deny).toBe('rex_job_plan: no skill rex-code-tdd holds SKILL.md, got rex-code-tdd/SKILL.md; name a skill that rex_skill_search returned, or one of .rex/skills, plugin/skills or .claude/skills')
  expect(session.book().jobs[0]?.plan).toBeNull()
  expect(held.writes).toEqual([])
})

test('rex_job_close reports each open-when item as declared or added and as opened or not, and no extra line for the tier text of a brief', async ($, on) => {
  assignFiles(on)
  cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  spawnsKept(on)
  on('turn.complete', (_$, e) => ({ text: e.answer }))
  const house = library()
  house.change('rex-code-tests-unit-testing/SKILL.md', CHANGED_TEXTS['rex-code-tests-unit-testing/SKILL.md'] ?? '')
  world(on, { config: CONFIG_OFF, seed: decidedBook(), processAnswer: scripted([...omsCalls(), ...cleanCalls('origin')]), mcpAnswer: house.answer })
  await $.session.start(START)
  await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  await $.tool.call({ tool: PLAN, ...AMEND_CALL })
  await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: 'super-rex:model-high-effort-high', prompt: AUTHOR }))
  await $.tool.call({ tool: SKILL, name: 'rex-code-tdd', file: 'mocking.md', agentId: 'a1' })
  await $.tool.call({ tool: SKILL, name: 'rex-code-tests-unit-testing', agentId: 'a1' })
  await $.turn.complete({ agentId: 'a1', reason: 'answer', answer: 'done', durationMs: 1, isAborted: false, turnId: 't-a1' })

  const closed = await $.tool.call({ tool: CLOSE, status: 'delivered', outcome: 'done', deliveries: [] })

  expect(linesOf(closed)).toEqual([
    `job=${JOB}`,
    'status=delivered',
    'spent_usd=0.00',
    'runs=1',
    'open_when.T2.rex-code-failure-policy=added,not_opened',
    'open_when.T2.rex-code-ergonomics=declared,not_opened',
    'open_when.T2.rex-code-tdd/mocking.md=declared,opened',
    'open_when.T2.rex-pr-review=added,not_opened',
    'open_when.T2.rex-code-spike=added,not_opened',
    'open_when.T2.house-style=added,not_opened',
    'extra.engineer=rex-code-tests-unit-testing',
    'not_assembled=0',
    'degraded=none',
  ])
})

test('rex_recall answers the binary unchanged with storage on and off with storage off', async ($, on) => {
  const recall = callFile(sharedJson('fixtures/shared/calls/recall.json'))
  files(on, {})
  world(on, { config: CONFIG_ON, seed: seededBook({ storage: 'on' }), processAnswer: scripted([{ argv: recall.argv, answer: ok(recall.stdout) }]) })
  await $.session.start(START)

  const read = await $.tool.call({ tool: 'mcp__super-rex__rex_recall', job: JOB })
  const other = await $.tool.call({ tool: 'mcp__super-rex__rex_recall', job: '0gb0000000' })

  expect(resultText(read)).toBe('job=0gaq820001\nrecorded=yes\nlessons=0\norchestrators=0\nunused=0\n')
  expect(other.deny).toBe(`rex_recall: job 0gb0000000 is not your job, got 0gb0000000; call it for ${JOB}`)
})

test('tools answer with storage off', async ($, on) => {
  files(on, {})
  world(on, { config: CONFIG_OFF, seed: seededBook() })
  await $.session.start(START)

  const recall = await $.tool.call({ tool: 'mcp__super-rex__rex_recall', job: JOB })
  const status = await $.tool.call({ tool: 'mcp__super-rex__rex_status' })
  const close = await $.tool.call({ tool: 'mcp__super-rex__rex_job_close', status: 'blocked', outcome: 'stopped', deliveries: [] })

  expect(resultText(recall)).toBe('recall=off\nreason=storage is off; run rex init --with-storage\n')
  expect(resultText(status)).toBe(`job=${JOB}\nstatus=created\nphase=plan\norigin=composer\nagents_open=0\nagents_done=0\nspent_usd=0.00\nlimit_usd=10.00\ndegraded=none\n`)
  expect(lineOf(close, 'status')).toBe('blocked')
  expect(lineOf(close, 'cost_of_record_usd')).toBeUndefined()
})

test('rex_job_close is safe to repeat, refuses a merged delivery with no merge, and reads the cost of record', async ($, on) => {
  const show = callFile(sharedJson('fixtures/shared/calls/job-show.json'))
  const shown = show.stdout.replace(/\}\s*$/, ',"cost":{"usd":1.5,"unpriced_requests":0}}\n')
  files(on, {})
  const steps = [...cleanCalls('origin'), { argv: show.argv, answer: ok(shown) }, ...cleanCalls('origin'), { argv: show.argv, answer: exit(2, 'store is version 1; run rex migrate\n') }]
  const session = world(on, { config: CONFIG_ON, seed: seededBook({ storage: 'on' }), processAnswer: scripted(steps) })
  await $.session.start(START)

  const merged = await $.tool.call({ tool: 'mcp__super-rex__rex_job_close', status: 'delivered', outcome: 'done', deliveries: [{ repo: ROOT, outcome: 'merged' }] })
  const closed = await $.tool.call({ tool: 'mcp__super-rex__rex_job_close', status: 'delivered', outcome: 'done', deliveries: [{ repo: ROOT, branch: `rex/${JOB}`, outcome: 'kept-local' }] })
  const again = await $.tool.call({ tool: 'mcp__super-rex__rex_job_close', status: 'delivered', outcome: 'done', deliveries: [] })
  const changed = await $.tool.call({ tool: 'mcp__super-rex__rex_job_close', status: 'failed', outcome: 'done', deliveries: [] })

  expect(merged.deny).toBe(`rex_job_close: delivery to ${ROOT} is merged, got no merge by rex_merge for job ${JOB}; merge it with rex_merge, or close it kept-local`)
  expect(resultText(closed)).toBe(`job=${JOB}\nstatus=delivered\nspent_usd=0.00\nruns=0\nnot_assembled=0\ndegraded=none\ncost_of_record_usd=1.50\n`)
  expect(lineOf(again, 'status')).toBe('delivered')
  expect(lineOf(again, 'cost_of_record_usd')).toBe('unknown')
  expect(changed.deny).toBe(`rex_job_close: job ${JOB} is closed delivered, got failed; call it again with the same status and outcome, or open a new job`)
  expect(session.book().jobs[0]?.deliveries).toEqual([{ repo: ROOT, branch: `rex/${JOB}`, pr: null, outcome: 'kept-local', mergeCommit: null, note: null }])
})
