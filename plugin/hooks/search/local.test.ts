// Proves that the local skill folders are searched as libraries in the one order: a fork in .rex/skills shadows the plugin skill of its name as a whole skill, the repo's and the person's .claude/skills come after the outside libraries, and a folder with no SKILL.md is named once.
import { expect, test } from 'claude-code/testing'

import { LIBRARY_HEAD, LIBRARY_SERVER, mcpText, ROOT, world } from '../book/kit'
import type { ProcessAnswer, ProcessCall } from '../book/kit'
import { files, HOME, OPEN_CALLS, promptsPass, resultText, scripted } from '../tools/act-kit'
import { outsideNote } from './frame'
import { exchange, stdioAnswer } from './library-kit'
import type { Exchange } from './library-kit'
import { answerOf, at, bookWithAgent, existingFolders, fakeExchange, isServe, lsFiles, pagedLibrary, repoFiles, servedCalls, servers, serving } from './search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'
const MAIN_SKILLS = `${ROOT}/.rex/skills`
const PROJECT_SKILLS = `${ROOT}/.claude/skills`
const USER_SKILLS = `${HOME}/.claude/skills`
const LOCAL = exchange('local-main')
const LOCAL_VERSION = 'sha256:098cf91bc3d35afc72868daf10b42d21007fc6264c3a4aca8f39a52706475c6e'
const REQUEST = { id: 'T1', facts: { writes_code: true, languages: ['rust'] }, activity: 'build', needs: ['write release notes for a version bump'] } as const
const FORK = { [`${MAIN_SKILLS}/rex-code-tdd/SKILL.md`]: '# Test first, this repo\n' }
const HOUSE = pagedLibrary('super-rex', [
  { skill: 'rex-code-essentials', tier: 'A' },
  { skill: 'rex-code-tdd', tier: 'B' },
])

function itemsOf(answer: unknown): readonly unknown[] {
  const items = at(answer, 'results', 0, 'items')
  return Array.isArray(items) ? items : []
}

function named(answer: unknown): readonly unknown[] {
  return itemsOf(answer).map(item => [at(item, 'skill'), at(item, 'library'), at(item, 'tier')])
}

/** The local exchange with its search answer cut to the skills of `keep`, as a search that matches only those returns. */
function answeringOnly(recorded: Exchange, keep: readonly string[]): Exchange {
  const stdout = recorded.stdout.map(line => {
    const answer: unknown = JSON.parse(line)
    const text = at(answer, 'result', 'content', 0, 'text')
    const value: unknown = typeof text === 'string' ? JSON.parse(text) : null
    const items = at(value, 'results', 0, 'items')
    if (!Array.isArray(items)) {
      return line
    }
    const cut = { ...Object(value), results: [{ ...Object(at(value, 'results', 0)), items: items.filter(item => keep.includes(String(at(item, 'skill')))) }] }
    return JSON.stringify({ jsonrpc: '2.0', id: at(answer, 'id'), result: mcpText(JSON.stringify(cut)) })
  })
  return { ...recorded, stdout }
}

function serves(session: { readonly calls: readonly ProcessCall[] }): readonly ProcessCall[] {
  return session.calls.filter(isServe)
}

test('a fork in .rex/skills shadows the plugin skill of the same name in rex_skill_search, whether or not its own search returns it', async ($, on) => {
  existingFolders(on, [MAIN_SKILLS])
  files(on, FORK)
  repoFiles(on)
  let local = stdioAnswer([LOCAL])
  const rest = scripted([lsFiles(), lsFiles()])
  const session = world(on, { seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: serving(call => local(call), rest), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE }) })
  await $.session.start(START)

  const searched = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] })
  const answer = answerOf(searched)

  const run = serves(session)[0]
  expect(serves(session).map(call => [call.argv, call.cwd, call.timeoutMs])).toEqual([[['rex', 'skills', 'serve', '--name', 'local-main', '--library', MAIN_SKILLS], ROOT, 10_000]])
  expect((run?.stdin ?? '').split('\n').slice(0, 3)).toEqual(LOCAL.stdin.slice(0, 3))
  expect(run === undefined ? [] : servedCalls(run).map(([tool, args]) => [tool, at(args, 'include') ?? at(args, 'requests', 0, 'needs')])).toEqual([
    ['head', ['skipped']],
    ['search', REQUEST.needs],
  ])
  expect(session.mcpCalls.map(call => [call.server, call.tool])).toEqual([[LIBRARY_SERVER, 'search']])
  expect(named(answer)).toEqual([
    ['rex-code-essentials', 'super-rex', 'A'],
    ['rex-code-tdd', 'local-main', 'B'],
    ['plain-notes', 'local-main', 'C'],
  ])
  expect(itemsOf(answer).slice(1)).toEqual([
    { skill: 'rex-code-tdd', library: 'local-main', kind: 'method', category: 'testing', slot: 'method', tier: 'B', why: 'declared: activity build', card: "This repo's fork of the test-first method, with its own rules for fixtures.", placement: 'full', words: 15 },
    { skill: 'plain-notes', library: 'local-main', slot: 'keyword', tier: 'C', why: 'keyword: need 1', card: 'How this team writes release notes for a library version bump.', confirm: 'Is plain-notes right for need 1?', words: 7 },
  ])
  expect(at(answer, 'results', 0, 'dropped')).toEqual([{ skill: 'rex-code-tdd', library: 'super-rex', reason: 'shadowed by rex-code-tdd of library local-main, which comes first' }])
  expect(at(answer, 'libraries')).toEqual([
    { library: 'local-main', answered: true, reason: null, index_version: LOCAL_VERSION, skipped: ['broken-folder'] },
    { library: 'super-rex', answered: true, reason: null, index_version: 'sha256:super-rex' },
  ])
  expect(searched.result).not.toContain('sha256"')
  const cards = session.book().jobs[0]?.searched?.[0]?.candidates ?? []
  expect(cards.map(card => [card.skill, card.library])).toEqual([
    ['rex-code-essentials', 'super-rex'],
    ['rex-code-tdd', 'local-main'],
    ['plain-notes', 'local-main'],
  ])

  // Part B: the fork's own search does not return it for this request, and its file still hides the plugin skill.
  local = stdioAnswer([answeringOnly(LOCAL, ['plain-notes'])])
  const partB = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] }))

  expect(named(partB)).toEqual([
    ['rex-code-essentials', 'super-rex', 'A'],
    ['plain-notes', 'local-main', 'C'],
  ])
  expect(at(partB, 'results', 0, 'dropped')).toEqual([{ skill: 'rex-code-tdd', library: 'super-rex', reason: 'shadowed by rex-code-tdd of library local-main, which comes first' }])
})

const JOB_START = { text: '/super-rex:orchestration-builder Fix the parser', command: { name: 'super-rex:orchestration-builder', args: 'Fix the parser' }, origin: { kind: 'composer' }, wait: false } as const
const RESTATED = { isAnswered: true, text: 'Goal: fix the parser.', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as const

test('a folder with no SKILL.md in a local library is named once, and the library and the job stay usable', async ($, on) => {
  existingFolders(on, [MAIN_SKILLS])
  files(on, {})
  repoFiles(on)
  promptsPass(on)
  const session = world(on, { processAnswer: serving(stdioAnswer([LOCAL]), scripted([lsFiles(), ...OPEN_CALLS])), modelAnswer: () => RESTATED, mcpAnswer: servers({ [LIBRARY_SERVER]: call => (call.tool === 'head' ? mcpText(JSON.stringify(LIBRARY_HEAD)) : HOUSE(call)) }) })
  await $.session.start(START)

  const searched = await $.tool.call({ tool: SEARCH, requests: [REQUEST] })
  const answer = answerOf(searched)
  await $.prompt.submit(JOB_START)
  const opened = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })

  expect(at(answer, 'libraries', 0)).toEqual({ library: 'local-main', answered: true, reason: null, index_version: LOCAL_VERSION, skipped: ['broken-folder'] })
  expect(String(searched.result).split('broken-folder').length - 1).toBe(1)
  expect(named(answer)).toEqual([
    ['rex-code-essentials', 'super-rex', 'A'],
    ['rex-code-tdd', 'local-main', 'B'],
    ['plain-notes', 'local-main', 'C'],
  ])
  const lines = resultText(opened).split('\n')
  expect(lines.filter(line => line.startsWith('library'))).toEqual([`library.local-main=${LOCAL_VERSION}`, `library.super-rex=${LIBRARY_HEAD.version}`, 'library_skipped.local-main=broken-folder'])
  expect(lines).toContain('status=created')
  const atOpen = serves(session)[1]
  expect(atOpen === undefined ? [] : servedCalls(atOpen)).toEqual([['head', { include: ['skipped'] }]])
  expect(session.book().jobs[0]?.libraries).toEqual([
    { library: 'local-main', server: `folder: ${MAIN_SKILLS}`, version: LOCAL_VERSION, stale: false, reason: null, skipped: ['broken-folder'] },
    { library: 'super-rex', server: LIBRARY_SERVER, version: LIBRARY_HEAD.version, stale: false, reason: null },
  ])
})

function folderAnswer(byName: { readonly [name: string]: Exchange }): (call: ProcessCall) => ProcessAnswer {
  return stdioAnswer(Object.values(byName))
}

test("the same skill name in the repo's .claude/skills and in ~/.claude/skills: search shows the repo's and drops the person's", async ($, on) => {
  existingFolders(on, [PROJECT_SKILLS, USER_SKILLS])
  files(on, { [`${PROJECT_SKILLS}/house-style/SKILL.md`]: 'project house\n', [`${USER_SKILLS}/house-style/SKILL.md`]: 'personal house\n' })
  repoFiles(on)
  const local = folderAnswer({ project: fakeExchange('local-project', [{ skill: 'house-style', tier: 'B' }]), user: fakeExchange('local-user', [{ skill: 'house-style', tier: 'B' }]) })
  const session = world(on, { seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: serving(local, scripted([lsFiles()])), mcpAnswer: servers({ [LIBRARY_SERVER]: pagedLibrary('super-rex', []) }) })
  await $.session.start(START)

  const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] }))

  expect(
    serves(session)
      .map(call => call.argv.join(' '))
      .sort(),
  ).toEqual([`rex skills serve --name local-project --library ${PROJECT_SKILLS}`, `rex skills serve --name local-user --library ${USER_SKILLS}`])
  expect(named(answer)).toEqual([['house-style', 'local-project', 'B']])
  expect(at(answer, 'results', 0, 'dropped')).toEqual([{ skill: 'house-style', library: 'local-user', reason: 'shadowed by house-style of library local-project, which comes first' }])
  expect(session.book().jobs[0]?.searched?.[0]?.candidates.map(card => [card.skill, card.library])).toEqual([['house-style', 'local-project']])
})

const TEAM_CONFIG = JSON.stringify({ version: 1, storage: 'off', jobs_from_sdk: true, libraries: [{ name: 'team', server: 'team-skills', follow: true }] })

test("a skill of the repo's .claude/skills and of ~/.claude/skills is found by search, after the outside libraries", async ($, on) => {
  existingFolders(on, [PROJECT_SKILLS, USER_SKILLS])
  files(on, {})
  repoFiles(on)
  const local = folderAnswer({ project: fakeExchange('local-project', [{ skill: 'house-style', tier: 'B' }]), user: fakeExchange('local-user', [{ skill: 'mine', tier: 'B' }]) })
  const team = pagedLibrary('team', [{ skill: 'team-review', tier: 'B' }])
  const teamHead = { protocol: 'skills/1', library: 'team', version: 'sha256:team', skills: 1, vocabulary: null, names: ['team-review'], skipped: [] }
  const session = world(on, {
    config: TEAM_CONFIG,
    seed: bookWithAgent('d1', 'decision-maker', 'off'),
    processAnswer: serving(local, scripted([lsFiles()])),
    mcpAnswer: servers({ [LIBRARY_SERVER]: pagedLibrary('super-rex', [{ skill: 'rex-code-tdd', tier: 'B' }]), 'team-skills': call => (call.tool === 'head' ? mcpText(JSON.stringify(teamHead)) : team(call)) }),
  })
  await $.session.start(START)

  const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [{ id: 'T1', facts: { writes_code: true }, activity: 'build' }] }))

  expect(
    session.mcpCalls
      .map(call => `${call.server} ${call.tool} ${JSON.stringify(at(call.args, 'include') ?? null)}`)
      .sort(),
  ).toEqual([`${LIBRARY_SERVER} search null`, 'team-skills head ["names","skipped"]', 'team-skills search null'])
  expect(
    serves(session)
      .map(call => call.argv[4])
      .sort(),
  ).toEqual(['local-project', 'local-user'])
  expect(named(answer)).toEqual([
    ['rex-code-tdd', 'super-rex', 'B'],
    ['team-review', 'team', 'B'],
    ['house-style', 'local-project', 'B'],
    ['mine', 'local-user', 'B'],
  ])
  expect(at(answer, 'results', 0, 'items', 1)).toEqual({ skill: 'team-review', library: 'team', slot: 'rule', tier: 'B', data: { note: outsideNote('team'), why: 'rule: team-review', card: 'The card of team-review.' } })
  expect(at(answer, 'results', 0, 'items', 2)).toEqual({ skill: 'house-style', library: 'local-project', slot: 'rule', tier: 'B', why: 'rule: house-style', card: 'The card of house-style.' })
  expect(at(answer, 'libraries')).toEqual([
    { library: 'super-rex', answered: true, reason: null, index_version: 'sha256:super-rex' },
    { library: 'team', answered: true, reason: null, index_version: 'sha256:team' },
    { library: 'local-project', answered: true, reason: null, index_version: 'sha256:local-project' },
    { library: 'local-user', answered: true, reason: null, index_version: 'sha256:local-user' },
  ])
  expect(at(answer, 'results', 0, 'dropped')).toEqual([])
})
