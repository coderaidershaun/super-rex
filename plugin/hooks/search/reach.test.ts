// Proves the two ways the mod reaches a library when one of them fails or pages: a head that is refused leaves the search in use, a run of rex skills serve that answers nothing, an error or does not start is named, a local library pages by the mod's cursor, and a command library runs in the repo whose config names it.
import { expect, test } from 'claude-code/testing'

import { LIBRARY_SERVER, mcpText, ROOT, world } from '../book/kit'
import type { McpAnswer, McpCall, ProcessAnswer, ProcessCall } from '../book/kit'
import { files, scripted } from '../tools/act-kit'
import { exchange, stdioAnswer } from './library-kit'
import { answerOf, at, bookWithAgent, existingFolders, fakeExchange, isServe, lsFiles, pagedLibrary, repoFiles, servedCalls, servers, serving } from './search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'
const MAIN_SKILLS = `${ROOT}/.rex/skills`
const REQUEST = { id: 'T1', facts: { writes_code: true }, activity: 'build' } as const
const HOUSE = pagedLibrary('super-rex', [{ skill: 'rex-code-essentials', tier: 'A' }])
const TEAM_CONFIG = JSON.stringify({ version: 1, storage: 'off', jobs_from_sdk: true, libraries: [{ name: 'team', server: 'team-skills', follow: true }] })

function skillsOf(answer: unknown): readonly unknown[] {
  const items = at(answer, 'results', 0, 'items')
  return Array.isArray(items) ? items.map(item => [at(item, 'skill'), at(item, 'library')]) : []
}

test('a hosted library that refuses the head for names and skipped folders is still searched, and its refusal is not passed on', async ($, on) => {
  files(on, {})
  repoFiles(on)
  const team = (call: McpCall): McpAnswer => (call.tool === 'head' ? mcpText(JSON.stringify({ code: 'bad_arguments', message: 'unknown include names' }), true) : pagedLibrary('team', [{ skill: 'team-review', tier: 'B' }])(call))
  world(on, { config: TEAM_CONFIG, seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted([lsFiles()]), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE, 'team-skills': team }) })
  await $.session.start(START)

  const searched = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] })
  const answer = answerOf(searched)

  expect(searched.deny).toBeUndefined()
  expect(skillsOf(answer)).toEqual([
    ['rex-code-essentials', 'super-rex'],
    ['team-review', 'team'],
  ])
  expect(at(answer, 'libraries', 1)).toEqual({ library: 'team', answered: true, reason: null, index_version: 'sha256:team' })
})

/** A run of rex skills serve that answers each tool call from `result`, or with no line where it gives undefined. */
function serve(result: (tool: unknown) => unknown): (call: ProcessCall) => ProcessAnswer {
  return call => {
    const lines = servedCalls(call).flatMap(([tool], index) => {
      const answer = result(tool)
      return answer === undefined ? [] : [JSON.stringify({ jsonrpc: '2.0', id: 2 + index, ...Object(answer) })]
    })
    return { exitCode: 0, stdout: lines.map(line => `${line}\n`).join(''), stderr: 'warning: a folder holds no SKILL.md\n' }
  }
}

const HEAD_RESULT = { result: mcpText(JSON.stringify({ protocol: 'skills/1', library: 'local-main', version: 'sha256:local', skills: 0, vocabulary: null, skipped: [] })) }

for (const [name, run, reason] of [
  ['answers no line to the search', serve(tool => (tool === 'head' ? HEAD_RESULT : undefined)), 'the library command gave no answer to search'],
  ['answers a JSON-RPC error', serve(tool => (tool === 'head' ? HEAD_RESULT : { error: { code: -32602, message: 'unknown tool' } })), 'the library command refused search: unknown tool'],
  ['does not start', (): ProcessAnswer => ({ reject: 'spawn rex ENOENT' }), 'HooksError: super-rex: $.process.run: spawn rex ENOENT'],
] as const) {
  test(`a run of rex skills serve over a local folder that ${name} is named with its reason, and the plugin library still answers`, async ($, on) => {
    existingFolders(on, [MAIN_SKILLS])
    files(on, {})
    repoFiles(on)
    world(on, { seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: serving(run, scripted([lsFiles()])), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE }) })
    await $.session.start(START)

    const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] }))

    expect(skillsOf(answer)).toEqual([['rex-code-essentials', 'super-rex']])
    expect(at(answer, 'libraries', 0)).toEqual({ library: 'local-main', answered: false, reason, index_version: null })
    expect(at(answer, 'libraries', 1, 'answered')).toBe(true)
  })
}

test('a run of rex skills serve that does not end in 10 seconds is named with timeout, and the plugin library still answers', async ($, on) => {
  existingFolders(on, [MAIN_SKILLS])
  files(on, {})
  repoFiles(on)
  on('process.run', { argv: /(?:)/ }, async (_$, e, next) => {
    if (e.argv[1] !== 'skills') {
      return next(e)
    }
    await session.clock.sleep(60_000)
    return { deny: 'too late' }
  })
  const session = world(on, { seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: scripted([lsFiles()]), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE }) })
  await $.session.start(START)

  const pending = $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] })
  await session.clock.advance(10_000)
  const answer = answerOf(await pending)

  expect(skillsOf(answer)).toEqual([['rex-code-essentials', 'super-rex']])
  expect(at(answer, 'libraries', 0)).toEqual({ library: 'local-main', answered: false, reason: 'timeout', index_version: null })
  await session.clock.advance(60_000)
})

test('a local library pages by the cursor of the mod: each page is one run with the head and the search, and no item is lost or shown twice', async ($, on) => {
  existingFolders(on, [MAIN_SKILLS])
  files(on, {})
  repoFiles(on)
  const session = world(on, { seed: bookWithAgent('d1', 'decision-maker', 'off'), processAnswer: serving(stdioAnswer([exchange('local-main')]), scripted([lsFiles(), lsFiles(), lsFiles()])), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE }) })
  await $.session.start(START)

  const pages: (readonly unknown[])[] = []
  let cursor: unknown = null
  for (let round = 0; round < 4 && (round === 0 || typeof cursor === 'string'); round += 1) {
    const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST], limit: 1, ...(typeof cursor === 'string' ? { cursor } : {}) }))
    pages.push(skillsOf(answer))
    cursor = at(answer, 'results', 0, 'cursor')
  }

  expect(pages).toEqual([[['rex-code-essentials', 'super-rex']], [['rex-code-tdd', 'local-main']], [['plain-notes', 'local-main']]])
  expect(session.calls.filter(isServe).map(call => servedCalls(call).map(([tool]) => tool))).toEqual([
    ['head', 'search'],
    ['head', 'search'],
    ['head', 'search'],
  ])
  expect(session.mcpCalls.length).toBe(1)
})

test('vocabulary true asks the plugin library and each outside library, and no local folder', async ($, on) => {
  existingFolders(on, [MAIN_SKILLS])
  files(on, {})
  const head = (library: string) => () => mcpText(JSON.stringify({ protocol: 'skills/1', library, version: `sha256:${library}`, skills: 1, vocabulary: '2', terms: {} }))
  const session = world(on, { config: TEAM_CONFIG, seed: bookWithAgent('d1', 'decision-maker', 'off'), mcpAnswer: servers({ [LIBRARY_SERVER]: head('super-rex'), 'team-skills': head('team') }) })
  await $.session.start(START)

  const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', vocabulary: true }))

  expect(Array.isArray(at(answer, 'libraries')) ? Object(at(answer, 'libraries')).map((one: unknown) => at(one, 'library')) : []).toEqual(['super-rex', 'team'])
  expect(session.mcpCalls.map(call => [call.server, call.tool, call.args])).toEqual([
    [LIBRARY_SERVER, 'head', { include: ['vocabulary'] }],
    ['team-skills', 'head', { include: ['vocabulary'] }],
  ])
  expect(session.calls).toEqual([])
})

const OTHER_REPO = '/home/person/other'
const SECOND_ARGV = ['rex', 'skills', 'serve', '--name', 'second', '--library', '../second-library']

test('a command library of a job in another repo than the session root runs in that repo, so its relative --library path is read from there', async ($, on) => {
  const config = JSON.stringify({ version: 1, storage: 'off', jobs_from_sdk: true, libraries: [{ name: 'second', command: SECOND_ARGV, follow: true }] })
  on('fs.exists', { path: `${OTHER_REPO}/.rex/config.json` }, () => ({ value: true }))
  on('fs.read', { path: `${OTHER_REPO}/.rex/config.json` }, () => ({ value: config }))
  files(on, {})
  const seed = bookWithAgent('d1', 'decision-maker', 'off')
  const inOtherRepo = { ...seed, jobs: seed.jobs.map(job => ({ ...job, repo: OTHER_REPO, worktree: `${OTHER_REPO}.worktrees/${job.id}` })) }
  const second = stdioAnswer([fakeExchange('second', [{ skill: 'team-review', tier: 'B' }], { names: ['team-review'], skipped: [] })])
  const session = world(on, { seed: inOtherRepo, processAnswer: serving(second, scripted([{ argv: ['git', '-C', OTHER_REPO, 'ls-files', '-z'], answer: { exitCode: 0, stdout: '', stderr: '' } }])), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE }) })
  await $.session.start(START)

  const answer = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] }))

  expect(session.calls.filter(isServe).map(call => [call.argv, call.cwd])).toEqual([[SECOND_ARGV, OTHER_REPO]])
  expect(skillsOf(answer)).toEqual([
    ['rex-code-essentials', 'super-rex'],
    ['team-review', 'second'],
  ])
})

test('a job in a repo that has no config file has no outside library, and its search is answered', async ($, on) => {
  files(on, {})
  const seed = bookWithAgent('d1', 'decision-maker', 'off')
  const inOtherRepo = { ...seed, jobs: seed.jobs.map(job => ({ ...job, repo: OTHER_REPO, worktree: `${OTHER_REPO}.worktrees/${job.id}` })) }
  const session = world(on, { seed: inOtherRepo, processAnswer: scripted([{ argv: ['git', '-C', OTHER_REPO, 'ls-files', '-z'], answer: { exitCode: 0, stdout: '', stderr: '' } }]), mcpAnswer: servers({ [LIBRARY_SERVER]: HOUSE }) })
  await $.session.start(START)

  const searched = await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REQUEST] })

  expect(searched.deny).toBeUndefined()
  expect(at(answerOf(searched), 'libraries')).toEqual([{ library: 'super-rex', answered: true, reason: null, index_version: 'sha256:super-rex' }])
  expect(session.calls.filter(isServe)).toEqual([])
})
