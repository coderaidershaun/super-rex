// Proves one skill of a second library from end to end: a library that .rex/config.json names by a rex skills serve command is searched with the plugin library, and its skill is placed, fetched, checked, cached and in a brief.
// Search, assign, the plan and the brief are the mod's own code; only the engine is answered by the kit, and the second library by the recorded answers of the real server.
import { expect, test } from 'claude-code/testing'

import { ASSIGN, assignFiles, linesOf } from './assign/assign-kit'
import { LIBRARY_SERVER, ROOT, spawnInput, world } from './book/kit'
import { AUTHOR, SKILL_FILES, spawnsKept } from './pipeline/assembly.fixture'
import { exchange, exchangeServer, stdioAnswer } from './search/library-kit'
import { answerOf, at, bookWithAgent, isServe, lsFiles, pagedLibrary, repoFiles, servedCalls, servers, serving } from './search/search-kit'
import { cache, omsCalls, PLAN } from './skills/use-kit'
import { files, lineOf, scripted } from './tools/act-kit'
import { jsonField, parsedJson } from './tools/binary'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'
const GRID = 'super-rex:model-high-effort-high'
const SERVE = ['rex', 'skills', 'serve', '--name', 'second', '--library', '/home/person/second-library']
const CONFIG = JSON.stringify({ version: 1, storage: 'off', depth: 4, jobs_from_sdk: true, min_claude_code: '2.1.323', libraries: [{ name: 'second', command: SERVE, follow: true }] })
const TEAM_REVIEW_HEX = '8c729ddf73c77db9b503af399dc409d477af60d12a0da2a748560aaf31add915'
const REVIEW_REQUEST = { id: 'T1', facts: { writes_code: false }, activity: 'review', evidence: [{ term: 'review', quote: 'A reviewer reads the diff of another agent.' }] }
const PLAN_CALL = {
  orchestrator: 'contract-first-units',
  breakdown: '| T1 | reviewer |',
  tasks: [{ id: 'T1', role: 'reviewer', skills: [], open_when: [] }],
  roles: [{ role: 'reviewer', intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' }],
}

/** The text of team-review as the real server gave it to `get`, which the brief must hold unchanged. */
function teamReviewText(): string {
  const answer = exchangeServer(exchange('second'))({ server: 'second', tool: 'get', args: { skill: 'team-review', file: 'SKILL.md' } })
  const text = 'content' in answer ? (answer.content[0]?.text ?? '') : ''
  return String(jsonField(parsedJson(text), 'text'))
}

function skillsBlockOf(prompt: string | undefined): string {
  const text = prompt ?? ''
  return text.slice(text.indexOf('<skills>'), text.indexOf('</skills>') + '</skills>'.length)
}

test('a second library served by rex skills serve is searched with the plugin library, and its skill is placed, fetched, checked and in the brief', async ($, on) => {
  repoFiles(on)
  assignFiles(on, { overlay: null, cap: null })
  const held = cache(on)
  files(on, SKILL_FILES)
  const started = spawnsKept(on)
  const rest = scripted([lsFiles(), ...omsCalls(1)])
  const session = world(on, {
    config: CONFIG,
    seed: bookWithAgent('d1', 'decision-maker', 'off'),
    processAnswer: serving(stdioAnswer([exchange('second')]), rest),
    mcpAnswer: servers({ [LIBRARY_SERVER]: pagedLibrary('super-rex', []) }),
  })
  await $.session.start(START)

  const searched = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REVIEW_REQUEST], limit: 10 }))
  const assigned = await $.tool.call({
    tool: ASSIGN,
    agentId: 'd1',
    tasks: [{ id: 'T1', role: 'reviewer', writes_code: false, langs: [], choices: [{ skill: 'release-notes', place: 'no', confirm: 'no', reason: 'the reviewer writes no release notes' }] }],
    roles: [],
  })
  const planned = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  const spawned = await $.agent.spawn(spawnInput({ description: 'reviewer', subagentType: GRID, prompt: AUTHOR.replace('Task: T2', 'Task: T1') }))

  const items = at(searched, 'results', 0, 'items')
  const libraries = at(searched, 'libraries')
  expect(Array.isArray(items) ? items.map(item => [at(item, 'skill'), at(item, 'library'), at(item, 'tier')]) : items).toEqual([
    ['team-review', 'second', 'B'],
    ['release-notes', 'second', 'C'],
  ])
  expect(Array.isArray(libraries) ? libraries.map(entry => [at(entry, 'library'), at(entry, 'answered')]) : libraries).toEqual([
    ['super-rex', true],
    ['second', true],
  ])
  expect(linesOf(assigned)).toEqual(['cap=6', 'cap_from=default', 'task.T1.skills=team-review', 'task.T1.left_out=release-notes', 'source.T1.team-review=declared', 'source.T1.release-notes=keyword'])
  expect([lineOf(planned, 'status'), lineOf(planned, 'manifest_files'), lineOf(planned, 'fetched'), lineOf(planned, 'cached'), lineOf(planned, 'from_folder')]).toEqual(['planned', '1', '1', '0', '0'])
  expect(session.book().jobs[0]?.plan?.manifest).toEqual([{ skill: 'team-review', file: 'SKILL.md', hash: `sha256:${TEAM_REVIEW_HEX}`, source: 'plugin', library: 'second' }])
  expect(held.has(TEAM_REVIEW_HEX)).toBe(true)
  expect(spawned.deny).toBeUndefined()
  expect(skillsBlockOf(started[0]?.prompt)).toBe(`<skills>\n<skill name="team-review" source="plugin" hash="sha256:${TEAM_REVIEW_HEX}">\n${teamReviewText()}\n</skill>\n</skills>`)
  const runs = session.calls.filter(isServe)
  expect(runs.map(run => [run.argv, run.cwd])).toEqual([
    [SERVE, ROOT],
    [SERVE, ROOT],
  ])
  expect(runs.map(run => servedCalls(run).map(([tool]) => tool))).toEqual([['head', 'search'], ['get']])
  expect(session.mcpCalls.map(call => `${call.server} ${call.tool}`)).toEqual([`${LIBRARY_SERVER} search`])
})
