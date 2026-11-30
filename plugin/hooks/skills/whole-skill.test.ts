// Proves that rex_skill and rex_job_plan shadow a skill as a whole across libraries: a file that the skill's own place lacks never comes from an outside library's skill of the same name, and rex_skill names the place that shadows a library the caller named.
import { expect, test } from 'claude-code/testing'

import type { RexLibrary } from '../../types'
import { assignFiles } from '../assign/assign-kit'
import { candidateOf } from '../assign/cards'
import { ROOT, world } from '../book/kit'
import type { McpAnswer, McpCall } from '../book/kit'
import { useLibraries } from '../search/search-kit'
import { files, lineOf, resultText, seededBook } from '../tools/act-kit'
import { cache, hexOf, library, PLAN, processes, SKILL } from './use-kit'
import type { Library } from './use-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const HOUSE: RexLibrary = { name: 'super-rex', server: 'plugin:super-rex:library' }
const SECOND: RexLibrary = { name: 'second', server: 'second-skills' }
const THIRD: RexLibrary = { name: 'third', server: 'third-skills' }
const TAIL = 'name a skill of plugin/skills, plugin/library, .rex/skills or .claude/skills'
const HELD = 'rex_skill: rex-code-tdd is held by library super-rex, which comes first in the order of libraries, got library second'

/** Answers each call by the library on its server; the house library answers every other server name. */
function servers(house: Library, others: { readonly [server: string]: Library }): (call: McpCall) => McpAnswer | Promise<McpAnswer> {
  return call => (others[call.server] ?? house).answer(call)
}

function callsOf(calls: readonly McpCall[]): readonly string[] {
  return calls.map(call => `${call.server} ${call.tool} ${String(call.args['skill'])}/${String(call.args['file'])}`)
}

/** What a rex_skill answer says of where its text came from: source, library and the text. */
function servedBy(result: unknown): readonly (string | undefined)[] {
  return [lineOf(result, 'source'), lineOf(result, 'library'), resultText(result).split('\n\n')[1]]
}

test('a file that a plugin skill or a fork lacks is never served from an outside library, in rex_skill and in the plan, and a fork still gets it from the plugin library', async ($, on) => {
  const house = library({ 'rex-code-tdd/SKILL.md': 'house tdd\n', 'rex-code-spike/SKILL.md': 'house spike\n', 'rex-code-spike/rust.md': 'house spike, rust\n' })
  const second = library(
    { 'rex-code-tdd/SKILL.md': 'OUTSIDE TDD\n', 'rex-code-tdd/extra.md': 'OUTSIDE EXTRA\n', 'my-fork/SKILL.md': 'OUTSIDE FORK\n', 'my-fork/extra.md': 'OUTSIDE EXTRA\n', 'rex-code-spike/rust.md': 'OUTSIDE RUST\n' },
    { server: SECOND.server, head: {} },
  )
  assignFiles(on, { overlay: null, cap: null })
  cache(on)
  files(on, {
    'plugin:library/rex-code-tdd/SKILL.md': 'house tdd\n',
    'plugin:library/rex-code-spike/SKILL.md': 'house spike\n',
    [`${ROOT}/.rex/skills/my-fork/SKILL.md`]: 'the fork\n',
    [`${ROOT}/.rex/skills/rex-code-spike/SKILL.md`]: 'a fork of spike\n',
  })
  useLibraries(on, [HOUSE, SECOND])
  const session = world(on, { seed: seededBook(), processAnswer: processes(), mcpAnswer: servers(house, { [SECOND.server]: second }) })
  await $.session.start(START)
  const read = async (name: string, file: string, from?: string) => {
    const before = session.mcpCalls.length
    const result = await $.tool.call({ tool: SKILL, name, file, ...(from === undefined ? {} : { library: from }) })
    return { result, calls: callsOf(session.mcpCalls.slice(before)) }
  }

  const pluginSkill = await read('rex-code-tdd', 'extra.md')
  const named = await read('rex-code-tdd', 'extra.md', 'second')
  const fork = await read('my-fork', 'extra.md')
  const forkFromPlugin = await read('rex-code-spike', 'rust.md')
  const planned = await $.tool.call({
    tool: PLAN,
    orchestrator: 'contract-first-units',
    breakdown: '| T1 | engineer |',
    tasks: [{ id: 'T1', role: 'engineer', skills: ['rex-code-tdd'], open_when: [{ skill: 'rex-code-tdd', file: 'extra.md', when: 'you add a fixture' }] }],
    roles: [{ role: 'engineer', intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' }],
  })

  expect([pluginSkill.result.deny, pluginSkill.calls]).toEqual([`rex_skill: no skill rex-code-tdd holds extra.md, got rex-code-tdd/extra.md; ${TAIL}`, ['plugin:super-rex:library get rex-code-tdd/extra.md']])
  expect([named.result.deny, named.calls]).toEqual([`${HELD}; rex-code-tdd of super-rex holds no extra.md: call it again with library super-rex and a file of rex-code-tdd: SKILL.md`, []])
  expect([fork.result.deny, fork.calls]).toEqual(['rex_skill: no skill my-fork holds extra.md, got my-fork/extra.md; call it again with a file of my-fork: SKILL.md', ['plugin:super-rex:library get my-fork/extra.md']])
  expect([servedBy(forkFromPlugin.result), forkFromPlugin.calls]).toEqual([['plugin', 'super-rex', 'house spike, rust\n'], ['plugin:super-rex:library get rex-code-spike/rust.md']])
  expect(planned.deny).toBe('rex_job_plan: no skill rex-code-tdd holds extra.md, got rex-code-tdd/extra.md; name a skill that rex_skill_search returned, or one of .rex/skills, plugin/skills or .claude/skills')
  expect(session.book().jobs[0]?.plan).toBeNull()
  expect(callsOf(session.mcpCalls).filter(call => call.startsWith(SECOND.server))).toEqual([])
})

test('rex_skill that names an outside library for a skill the plugin library or a fork holds is refused with the library that shadows it, and the fix it gives serves the file', async ($, on) => {
  const house = library({ 'rex-code-tdd/SKILL.md': 'house tdd\n' })
  const second = library({ 'rex-code-tdd/SKILL.md': 'OUTSIDE TDD\n', 'my-fork/SKILL.md': 'OUTSIDE FORK\n', 'my-fork/extra.md': 'OUTSIDE EXTRA\n' }, { server: SECOND.server, head: {} })
  cache(on)
  files(on, { 'plugin:library/rex-code-tdd/SKILL.md': 'house tdd\n', [`${ROOT}/.rex/skills/my-fork/SKILL.md`]: 'the fork\n' })
  useLibraries(on, [HOUSE, SECOND])
  const session = world(on, { seed: seededBook(), processAnswer: processes(), mcpAnswer: servers(house, { [SECOND.server]: second }) })
  await $.session.start(START)

  const shadowed = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd', library: 'second' })
  const fixed = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd', library: 'super-rex' })
  const forked = await $.tool.call({ tool: SKILL, name: 'my-fork', file: 'extra.md', library: 'second' })
  const forkFixed = await $.tool.call({ tool: SKILL, name: 'my-fork', library: 'local-main' })

  expect(shadowed.deny).toBe(`${HELD}; call it again with library super-rex`)
  expect(servedBy(fixed)).toEqual(['plugin', 'super-rex', 'house tdd\n'])
  expect(forked.deny).toBe('rex_skill: my-fork is held by library local-main, which comes first in the order of libraries, got library second; my-fork of local-main holds no extra.md: call it again with library local-main and a file of my-fork: SKILL.md')
  expect(servedBy(forkFixed)).toEqual(['main', undefined, 'the fork\n'])
  expect(callsOf(session.mcpCalls).filter(call => call.startsWith(SECOND.server))).toEqual([])
})

test('rex_skill says the named library holds a shadowed skill only when a search of the job returned it from there, and else names only the place that holds it', async ($, on) => {
  const house = library({ 'rex-code-tdd/SKILL.md': 'house tdd\n', 'rex-code-spike/SKILL.md': 'house spike\n' })
  const second = library({ 'team-review/SKILL.md': 'second review\n', 'rex-code-spike/SKILL.md': 'OUTSIDE SPIKE\n' }, { server: SECOND.server, head: {} })
  const card = candidateOf({ skill: 'rex-code-spike', tier: 'B', slot: 'method', placement: 'full', sha256: 'c'.repeat(64) }, 'second', 0)
  const seed = seededBook()
  const searched = [{ call: 'c9', request: 'T1', candidates: [card], continues: false, by: 'decision-maker' }] as const
  cache(on)
  files(on, { 'plugin:library/rex-code-tdd/SKILL.md': 'house tdd\n', 'plugin:library/rex-code-spike/SKILL.md': 'house spike\n' })
  useLibraries(on, [HOUSE, SECOND])
  const session = world(on, { seed: { ...seed, jobs: seed.jobs.map(job => ({ ...job, searched })) }, processAnswer: processes(), mcpAnswer: servers(house, { [SECOND.server]: second }) })
  await $.session.start(START)

  const notHeld = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd', library: 'second' })
  const searchedThere = await $.tool.call({ tool: SKILL, name: 'rex-code-spike', library: 'second' })

  expect(notHeld.deny).toBe(`${HELD}; call it again with library super-rex`)
  expect(searchedThere.deny).toBe('rex_skill: rex-code-spike of library second is shadowed by rex-code-spike of library super-rex, which comes first in the order of libraries, got library second; call it again with library super-rex')
  expect(callsOf(session.mcpCalls).filter(call => call.startsWith(SECOND.server))).toEqual([])
})

test('a file that the first outside library to hold a skill lacks is not served from a later library or folder, and a library that does not hold the skill passes it on', async ($, on) => {
  const second = library({ 'team-review/SKILL.md': 'second review\n' }, { server: SECOND.server, head: {} })
  const third = library({ 'team-review/SKILL.md': 'THIRD REVIEW\n', 'team-review/extra.md': 'THIRD EXTRA\n', 'only-third/SKILL.md': 'third only\n', 'only-third/extra.md': 'third extra\n' }, { server: THIRD.server, head: {} })
  cache(on)
  files(on, { [`${ROOT}/.claude/skills/team-review/SKILL.md`]: 'PROJECT REVIEW\n', [`${ROOT}/.claude/skills/team-review/extra.md`]: 'PROJECT EXTRA\n' })
  useLibraries(on, [HOUSE, SECOND, THIRD])
  const session = world(on, { seed: seededBook(), mcpAnswer: servers(library({}), { [SECOND.server]: second, [THIRD.server]: third }) })
  await $.session.start(START)

  const lacking = await $.tool.call({ tool: SKILL, name: 'team-review', file: 'extra.md' })
  const callsOfLacking = callsOf(session.mcpCalls)
  const passedOn = await $.tool.call({ tool: SKILL, name: 'only-third', file: 'extra.md' })

  expect(lacking.deny).toBe(`rex_skill: no skill team-review holds extra.md, got team-review/extra.md; ${TAIL}`)
  expect(callsOfLacking).toEqual(['plugin:super-rex:library get team-review/extra.md', 'second-skills get team-review/extra.md', 'second-skills get team-review/SKILL.md'])
  expect(servedBy(passedOn)).toEqual(['plugin', 'third', 'third extra\n'])
  expect(callsOf(session.mcpCalls).slice(callsOfLacking.length)).toEqual([
    'plugin:super-rex:library get only-third/extra.md',
    'second-skills get only-third/extra.md',
    'second-skills get only-third/SKILL.md',
    'third-skills get only-third/extra.md',
  ])
})

test("a cached file of an outside library's card is not used once a fork holds the skill, also when the fork lacks that file", async ($, on) => {
  const extraHex = await hexOf('OUTSIDE EXTRA\n')
  const card = candidateOf({ skill: 'team-review', tier: 'B', slot: 'method', placement: 'full', sha256: 'c'.repeat(64), files: [{ path: 'extra.md', role: 'topic', when: 'you add a fixture', sha256: extraHex }] }, 'second', 0)
  const seed = seededBook()
  const searched = [{ call: 'c9', request: 'T1', candidates: [card], continues: false, by: 'decision-maker' }] as const
  assignFiles(on, { overlay: null, cap: null })
  cache(on, { [extraHex]: 'OUTSIDE EXTRA\n' })
  files(on, { [`${ROOT}/.rex/skills/team-review/SKILL.md`]: 'the fork\n' })
  useLibraries(on, [HOUSE, SECOND])
  const second = library({ 'team-review/SKILL.md': 'OUTSIDE REVIEW\n', 'team-review/extra.md': 'OUTSIDE EXTRA\n' }, { server: SECOND.server, head: {} })
  const session = world(on, { seed: { ...seed, jobs: seed.jobs.map(job => ({ ...job, searched })) }, processAnswer: processes(), mcpAnswer: servers(library({}), { [SECOND.server]: second }) })
  await $.session.start(START)

  const planned = await $.tool.call({
    tool: PLAN,
    orchestrator: 'contract-first-units',
    breakdown: '| T1 | reviewer |',
    tasks: [{ id: 'T1', role: 'reviewer', skills: ['team-review'], open_when: [{ skill: 'team-review', file: 'extra.md', when: 'you add a fixture' }] }],
    roles: [{ role: 'reviewer', intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' }],
  })

  expect(planned.deny).toBe('rex_job_plan: no skill team-review holds extra.md, got team-review/extra.md; name a skill that rex_skill_search returned, or one of .rex/skills, plugin/skills or .claude/skills')
  expect(session.book().jobs[0]?.plan).toBeNull()
  expect(callsOf(session.mcpCalls)).toEqual([])
})
