// Proves what rex_assign takes and refuses of the decision agent's choices, adds and the repo's overlay: a skill no search returned, a keyword candidate, the overlay of each format, a later search chain, a declared rulebook in full, and a rule row beside its candidate.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, ROOT, world } from '../book/kit'
import { hashText } from '../skills/index'
import { files, lineOf } from '../tools/act-kit'
import { ASSIGN, assignCall, assignFiles, houseCard, linesOf, START, STATUS, withChoices, worldBook, worldCards, worldSearch } from './assign-kit'
import { TABLE_TEXT } from './table.fixture'

const OVERLAY_2 = JSON.stringify({
  format: 2,
  add: [{ skill: 'rex-code-spike', placement: 'open-when', when: 'you rest on an approach that is not proven', for: 'writes-code', reason: 'this repo spikes every unproven crate' }],
  remove: [{ skill: 'rex-mermaid-diagrams', reason: 'this repo draws no diagrams' }],
})

test('a choice of a skill that no search of the job returned is refused', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: withChoices({ skill: 'rex-code-latency', place: 'full', reason: 'the loop must stay fast' }) }) })

  expect(refused.deny).toBe(
    'rex_assign: task T2 chooses rex-code-latency, got no search of job 0gaq820001 that returned it or named it as an open-when item; search for it with rex_skill_search, or give it under add with a reason',
  )
  expect(session.book().jobs[0]?.decisions).toEqual([])
})

test('a keyword candidate placed with no yes is refused, and one left unanswered is refused', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)

  const noYes = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: withChoices({ skill: 'rex-code-tests-unit-testing', place: 'full', reason: 'the parser gets unit tests' }) }) })
  const unanswered = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: [{ skill: 'rex-code-failure-policy', place: 'open-when', when: 'you handle a library answer that failed', reason: 'only the fetch step reads outside input' }] }) })

  expect(noYes.deny).toBe(
    'rex_assign: task T2 places keyword candidate rex-code-tests-unit-testing with no yes, got confirm none; answer its question with confirm yes and a reason, or give it place no with confirm no',
  )
  expect(unanswered.deny).toBe('rex_assign: task T2 leaves keyword candidates unanswered, got rex-code-tests-unit-testing; give each one a choice with confirm yes or no and a reason')
  expect(session.book().jobs[0]?.decisions).toEqual([])
})

test('the overlay adds and removes a skill, recorded as override', async ($, on) => {
  assignFiles(on, { overlay: OVERLAY_2 })
  files(on, {})
  const mermaid = houseCard('rex-mermaid-diagrams', 'B', 4)
  const session = world(on, { config: CONFIG_OFF, seed: worldBook([worldSearch([...worldCards(), mermaid])]) })
  await $.session.start(START)

  const assigned = await $.tool.call({ tool: ASSIGN, ...assignCall() })
  const status = await $.tool.call({ tool: STATUS })

  expect(lineOf(assigned, 'task.T2.skills')).toBe('rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md')
  expect(lineOf(assigned, 'task.T2.left_out')).toBe('rex-code-tests-unit-testing,rex-mermaid-diagrams')
  const version = await hashText(OVERLAY_2)
  const overrides = (session.book().jobs[0]?.decisions ?? []).filter(decision => decision.overlayVersion !== null)
  expect(overrides.map(decision => [decision.item, decision.value, decision.source, decision.reason, decision.overlayVersion])).toEqual([
    ['open_when.rex-code-spike', 'you rest on an approach that is not proven', 'override', 'overlay: this repo spikes every unproven crate', version],
    ['no.rex-mermaid-diagrams', 'no', 'override', 'overlay: this repo draws no diagrams', version],
  ])
  expect(linesOf(status)).toContain('decision.T2.rex-mermaid-diagrams=override: left out; overlay: this repo draws no diagrams')
  expect(linesOf(status).some(line => line.startsWith('decision.T2.rex-mermaid-diagrams=declared'))).toBe(false)
})

test('an overlay of format 1 is refused with the form of format 2', async ($, on) => {
  let overlay = '{"format": 1, "remove": ["code-rulebooks"]}'
  on('fs.read', { path: `${ROOT}/.rex/assign.json` }, () => ({ value: overlay }))
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)
  const text = `rex_assign: ${ROOT}/.rex/assign.json is in the form of the old assignment table, got format 1; it needs format 2: {"format": 2, "add": [{"skill", "placement", "for", "reason"}], "remove": [{"skill", "reason"}]}, or no file; tell the person: until then no job of this repo can assign skills`

  const removed = await $.tool.call({ tool: ASSIGN, ...assignCall() })
  overlay = '{"format": 1, "rows": [{"id": "tdd", "skills": ["rex-house-tdd"]}]}'
  const rows = await $.tool.call({ tool: ASSIGN, ...assignCall() })

  expect([removed.deny, rows.deny]).toEqual([text, text])
  expect(session.book().jobs[0]?.decisions).toEqual([])
})

test('a second search of a request id replaces the candidates of the first, and a search of the challenger places nothing', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const [essentials, tdd] = worldCards()
  const later = { call: 'c3', request: 'T2', continues: false, by: 'decision-maker', candidates: [essentials, tdd].flatMap(card => (card === undefined ? [] : [card])) } as const
  const challenger = { call: 'c4', request: 'T2', continues: false, by: 'decision-challenger', candidates: [houseCard('rex-mermaid-diagrams', 'B', 0)] } as const
  const session = world(on, { config: CONFIG_OFF, seed: worldBook([worldSearch(), later, challenger]) })
  await $.session.start(START)

  const assigned = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: [] }) })
  const older = await $.tool.call({
    tool: ASSIGN,
    ...assignCall({ id: 'T3', request: 'T2', choices: [{ skill: 'rex-code-failure-policy', place: 'open-when', when: 'you handle a library answer that failed', reason: 'only the fetch step reads outside input' }] }),
  })

  expect(lineOf(assigned, 'task.T2.skills')).toBe('rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md')
  const decisions = session.book().jobs[0]?.decisions ?? []
  const own = (task: string) => decisions.filter(decision => decision.subject === `task:${task}`)
  expect(own('T2').map(decision => [decision.item, decision.candidate ?? null])).toEqual([
    ['skill', { call: 'c3', request: 'T2', rank: 0 }],
    ['skill', { call: 'c3', request: 'T2', rank: 1 }],
    ['open_when.rex-code-ergonomics', null],
    ['language.rex-code-tdd/rust.md', null],
    ['file.rex-code-tdd/mocking.md', null],
    ['open_when.rex-pr-review', null],
    ['open_when.rex-code-spike', null],
  ])
  expect(lineOf(older, 'source.T3.rex-code-failure-policy')).toBe('declared')
  expect(own('T3').find(decision => decision.item === 'open_when.rex-code-failure-policy')?.candidate).toEqual({ call: 'c2', request: 'T2', rank: 2 })
})

test('a choice puts a rulebook that the digest declares in full, and it counts for the cap', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)
  const ergonomics = { skill: 'rex-code-ergonomics', place: 'full', reason: 'the task designs a public API' }

  const taken = await $.tool.call({ tool: ASSIGN, ...assignCall({ choices: withChoices(ergonomics) }) })
  const four = await $.tool.call({ tool: ASSIGN, ...assignCall({ id: 'T3', request: 'T2', choices: withChoices(ergonomics, { skill: 'rex-code-failure-policy', place: 'full', reason: 'every step reads outside input' }) }) })

  expect(lineOf(taken, 'task.T2.skills')).toBe('rex-code-essentials,rex-code-tdd,rex-code-tdd/rust.md,rex-code-ergonomics')
  expect(lineOf(taken, 'task.T2.open_when.rex-code-ergonomics')).toBeUndefined()
  const decision = session.book().jobs[0]?.decisions.find(each => each.value === 'rex-code-ergonomics')
  expect([decision?.item, decision?.source, decision?.declaredBy, decision?.reason]).toEqual(['skill', 'rule', 'rex-code-essentials', 'the task designs a public API'])
  expect(four.deny).toBe(
    'rex_assign: task T3 has 4 skills in full, got rex-code-essentials, rex-code-tdd, rex-code-failure-policy, rex-code-ergonomics; the cap is 3 (REX_SKILL_CAP of this session): move 1 of them to open-when with its case, or split the task into passes that run in sequence',
  )
})

test('a skill that a rule row and a tier A candidate both place is recorded once, by the rule row, with the candidate\'s reference', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const gap = houseCard('rex-gap-ts', 'A', 4)
  const session = world(on, { config: CONFIG_OFF, seed: worldBook([worldSearch([...worldCards(), gap])]) })
  await $.session.start(START)
  const ts = { langs: ['ts'] }
  const openWhen = { skill: 'rex-gap-ts', place: 'open-when', when: 'you write TypeScript', reason: 'only the fixture is TypeScript' }

  const assigned = await $.tool.call({ tool: ASSIGN, ...assignCall(ts) })
  const moved = await $.tool.call({ tool: ASSIGN, ...assignCall({ ...ts, id: 'T3', request: 'T2', choices: withChoices(openWhen) }) })
  const dropped = await $.tool.call({ tool: ASSIGN, ...assignCall({ ...ts, id: 'T4', request: 'T2', choices: withChoices({ ...openWhen, place: 'no' }) }) })

  expect(lineOf(assigned, 'task.T2.skills')).toBe('rex-gap-ts,rex-code-essentials,rex-code-tdd')
  const decisions = session.book().jobs[0]?.decisions ?? []
  const gaps = decisions.filter(decision => decision.subject === 'task:T2' && decision.value === 'rex-gap-ts')
  expect(gaps.map(decision => [decision.item, decision.source, decision.reason, decision.tableVersion, decision.candidate])).toEqual([
    ['skill', 'rule', 'gap-skill/language-not-rust: writes code in a language that is not rust', await hashText(TABLE_TEXT), { call: 'c2', request: 'T2', rank: 4 }],
  ])
  expect(decisions.some(decision => decision.item.startsWith('language.') && decision.subject === 'task:T2')).toBe(false)
  expect(lineOf(moved, 'task.T3.open_when.rex-gap-ts')).toBe('you write TypeScript')
  expect(dropped.deny).toBe('rex_assign: task T4 leaves out rule skill rex-gap-ts, got place no; a rule skill stays: give it place open-when with its case if the cap is full')
})

test('the old answers, a request never searched, an open-when with no case, an add placed already or of a candidate, and a changed placement are refused', async ($, on) => {
  assignFiles(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: worldBook() })
  await $.session.start(START)
  const call = (task: { readonly [key: string]: unknown }) => $.tool.call({ tool: ASSIGN, ...assignCall(task) })

  const answers = await $.tool.call({ tool: ASSIGN, ...assignCall(), answers: [] })
  const unsearched = await call({ request: 'T9' })
  const noCase = await call({ choices: withChoices({ skill: 'rex-code-failure-policy', place: 'open-when', reason: 'one step' }) })
  const placedAlready = await call({ add: [{ skill: 'rex-code-ergonomics', place: 'full', reason: 'it designs an API' }] })
  const candidate = await call({ add: [{ skill: 'rex-code-tdd', place: 'full', reason: 'tests first' }] })
  const badPlace = await call({ choices: withChoices({ skill: 'rex-code-tdd', place: 'first', reason: 'tests first' }) })
  await call({})
  const changed = await call({ choices: withChoices({ skill: 'rex-code-failure-policy', place: 'full', reason: 'every step reads outside input' }) })

  expect(answers.deny).toBe('rex_assign: answers are gone, got answers; give each task choices over its candidates: place full, open-when or no, with a reason')
  expect(unsearched.deny).toBe('rex_assign: task T2 has no search in job 0gaq820001, got request T9; call rex_skill_search with a request of id T9 first, or name its request in request')
  expect(noCase.deny).toBe('rex_assign: task T2 places rex-code-failure-policy open-when with no case, got when none; give when: the case in which the agent opens it')
  expect(placedAlready.deny).toBe('rex_assign: task T2 adds rex-code-ergonomics, got it placed already (open-when, declared by rex-code-essentials); leave the add out, or change it with a choice')
  expect(candidate.deny).toBe('rex_assign: task T2 adds rex-code-tdd, got a candidate of request T2; place it with a choice')
  expect(badPlace.deny).toBe('rex_assign: task T2 choice rex-code-tdd place must be full, open-when or no, got "first"; give each choice a skill, place full, open-when or no, and a reason')
  expect(changed.deny).toBe('rex_assign: task T2 has rex-code-failure-policy open-when from an earlier call, got place full; repeat the earlier choice, or give the change as an override of rex_job_plan')
  expect(session.book().jobs[0]?.decisions.length).toBe(9)
})
