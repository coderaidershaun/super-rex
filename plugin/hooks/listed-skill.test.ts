// Proves a listed skill that the plugin's library server indexes from end to end: search returns it for a review task with no add, the plan fetches, checks and caches it, and rex_skill reads it, while a listed skill with no metadata stays out of search and is still read from its folder.
// The library server answers from the shared exchange `listed` of the real server, and, for the other cases, from a stub with a hand card of that form.
import { expect, test } from 'claude-code/testing'

import { ASSIGN, assignFiles, linesOf } from './assign/assign-kit'
import { LIBRARY_SERVER, mcpText, ROOT, world } from './book/kit'
import type { McpAnswer, McpCall } from './book/kit'
import { exchange, exchangeServer } from './search/library-kit'
import { answerOf, at, bookWithAgent, lsFiles } from './search/search-kit'
import { cache, folderReads, getsOf, hexOf, library, omsCalls, PLAN, SKILL } from './skills/use-kit'
import { files, lineOf, resultText, scripted } from './tools/act-kit'
import { jsonField, parsedJson } from './tools/binary'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'
const REVIEW_TEXT = '---\nname: rex-pr-review\ndescription: Review of a branch by an agent that wrote none of it.\nmetadata:\n  kind: method\n  category: review\n---\n\n# Pull Request Review\n'
const RULES_TEXT = '---\nname: rex-rules\ndescription: The rules of the repo.\n---\n\n# Rules\n'
const REVIEW_REQUEST = { id: 'T1', facts: { writes_code: false }, activity: 'review', evidence: [{ term: 'review', quote: 'A reviewer reads the diff of another agent.' }] }
const PLAN_CALL = {
  orchestrator: 'contract-first-units',
  breakdown: '| T1 | reviewer |',
  tasks: [{ id: 'T1', role: 'reviewer', skills: [], open_when: [] }],
  roles: [{ role: 'reviewer', intelligence: 'high', reliability: 'high', consequence: 'medium', verification: 'medium' }],
}

/** The card the library server gives a listed skill that declares metadata: the fields of a card of the plugin library, with library super-rex. */
function reviewCard(sha256: string): { readonly [key: string]: unknown } {
  return {
    skill: 'rex-pr-review',
    library: 'super-rex',
    kind: 'method',
    category: 'review',
    slot: 'method',
    tier: 'B',
    why: 'declared: activity review',
    card: 'Optional review of one pull request or branch range by an agent that wrote none of it.',
    placement: 'full',
    sha256,
    words: 15,
  }
}

/** The plugin's library server: `search` answers the review card for each request, and `head` and `get` answer as the library holds the listed skill. */
function houseServer(sha256: string): (call: McpCall) => McpAnswer | Promise<McpAnswer> {
  const held = library({ 'rex-pr-review/SKILL.md': REVIEW_TEXT })
  return call => {
    if (call.tool !== 'search') {
      return held.answer(call)
    }
    const requests = Array.isArray(call.args['requests']) ? call.args['requests'] : []
    const results = requests.map((request: unknown) => ({ request: at(request, 'id'), items: [reviewCard(sha256)], more: 0, cursor: null, gaps: [], unrecognised: [], dropped: [] }))
    return mcpText(JSON.stringify({ index_version: 'sha256:house', results }))
  }
}

test('search returns a listed skill with metadata to a review task with no add, the plan fetches and caches it from the library, rex_skill reads it, and an agent of the job is still refused the raw get', async ($, on) => {
  const hex = await hexOf(REVIEW_TEXT)
  const reads = folderReads(on)
  assignFiles(on, { overlay: null, cap: null })
  const held = cache(on)
  files(on, { 'plugin:skills/rex-pr-review/SKILL.md': REVIEW_TEXT, 'plugin:skills/rex-rules/SKILL.md': RULES_TEXT })
  const session = world(on, {
    seed: bookWithAgent('d1', 'decision-maker', 'off'),
    processAnswer: scripted([lsFiles(), ...omsCalls(1)]),
    mcpAnswer: call => (call.server === LIBRARY_SERVER ? houseServer(hex)(call) : { reject: `MCP server ${call.server} is not connected` }),
  })
  await $.session.start(START)

  const searched = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REVIEW_REQUEST], limit: 10 }))
  const assigned = await $.tool.call({ tool: ASSIGN, agentId: 'd1', tasks: [{ id: 'T1', role: 'reviewer', writes_code: false, langs: [], choices: [] }], roles: [] })
  const planned = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  const read = await $.tool.call({ tool: SKILL, name: 'rex-pr-review' })
  const raw = await $.tool.call({ tool: 'mcp__plugin_super-rex_library__get', agentId: 'd1', skill: 'rex-pr-review', file: 'SKILL.md' })

  const items = at(searched, 'results', 0, 'items')
  expect(Array.isArray(items) ? items.map(item => [at(item, 'skill'), at(item, 'library'), at(item, 'tier')]) : items).toEqual([['rex-pr-review', 'super-rex', 'B']])
  expect(linesOf(assigned)).toEqual(['cap=3', 'cap_from=default', 'task.T1.skills=rex-pr-review', 'source.T1.rex-pr-review=declared'])
  expect([lineOf(planned, 'status'), lineOf(planned, 'manifest_files'), lineOf(planned, 'fetched'), lineOf(planned, 'from_folder')]).toEqual(['planned', '1', '1', '0'])
  expect(session.book().jobs[0]?.plan?.manifest).toEqual([{ skill: 'rex-pr-review', file: 'SKILL.md', hash: `sha256:${hex}`, source: 'plugin', library: 'super-rex' }])
  expect(held.has(hex)).toBe(true)
  expect([lineOf(read, 'source'), lineOf(read, 'library'), lineOf(read, 'hash'), resultText(read).split('\n\n').slice(1).join('\n\n')]).toEqual(['plugin', 'super-rex', `sha256:${hex}`, REVIEW_TEXT])
  expect(getsOf(session.mcpCalls)).toEqual(['rex-pr-review/SKILL.md'])
  expect(raw.deny).toMatch(/^rex library guard: an agent of a job must not call the raw tools of the skill library\./)
  expect(reads.filter(path => path.includes('/skills/rex-pr-review/'))).toEqual([])
})

test('a listed skill with no metadata is in no search answer and is still read from its folder by rex_skill', async ($, on) => {
  const hex = await hexOf(REVIEW_TEXT)
  assignFiles(on, { overlay: null, cap: null })
  cache(on)
  files(on, { 'plugin:skills/rex-pr-review/SKILL.md': REVIEW_TEXT, 'plugin:skills/rex-rules/SKILL.md': RULES_TEXT })
  const session = world(on, {
    seed: bookWithAgent('d1', 'decision-maker', 'off'),
    processAnswer: scripted([lsFiles()]),
    mcpAnswer: call => (call.server === LIBRARY_SERVER ? houseServer(hex)(call) : { reject: `MCP server ${call.server} is not connected` }),
  })
  await $.session.start(START)

  const searched = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [{ ...REVIEW_REQUEST, needs: ['the rules of the repo'] }], limit: 10 }))
  const read = await $.tool.call({ tool: SKILL, name: 'rex-rules' })

  const items = at(searched, 'results', 0, 'items')
  expect(Array.isArray(items) ? items.map(item => at(item, 'skill')) : items).toEqual(['rex-pr-review'])
  expect(JSON.stringify(searched)).not.toContain('rex-rules')
  expect([lineOf(read, 'skill'), lineOf(read, 'source'), lineOf(read, 'library'), resultText(read).split('\n\n').slice(1).join('\n\n')]).toEqual(['rex-rules', 'plugin', undefined, RULES_TEXT])
  expect((session.book().jobs[0]?.searched ?? []).flatMap(entry => entry.candidates.map(card => card.skill))).toEqual(['rex-pr-review'])
})

const LISTED = exchange('listed')
const CHECKLIST_TEXT = '---\nname: review-checklist\ndescription: The steps to review a pull request before it merges.\n---\n\n# Review checklist\n'

/** The text of rex-pr-review as the real server gave it to `get` in the exchange `listed`. */
function listedReviewText(): string {
  const answer = exchangeServer(LISTED)({ server: LIBRARY_SERVER, tool: 'get', args: { skill: 'rex-pr-review', file: 'SKILL.md' } })
  const text = 'content' in answer ? (answer.content[0]?.text ?? '') : ''
  return String(jsonField(parsedJson(text), 'text'))
}

test('with the answers of the real server in the shared exchange listed, search returns rex-pr-review to a review task with no add, the plan fetches and caches it, rex_skill reads it, and review-checklist, a listed skill with no metadata, is in no answer and is read from its folder', async ($, on) => {
  const text = listedReviewText()
  const hex = await hexOf(text)
  const reads = folderReads(on)
  assignFiles(on, { overlay: null, cap: null })
  const held = cache(on)
  files(on, { 'plugin:skills/rex-pr-review/SKILL.md': text, 'plugin:skills/review-checklist/SKILL.md': CHECKLIST_TEXT })
  const session = world(on, {
    seed: bookWithAgent('d1', 'decision-maker', 'off'),
    processAnswer: scripted([lsFiles(), ...omsCalls(1)]),
    mcpAnswer: call => (call.server === LIBRARY_SERVER ? exchangeServer(LISTED)(call) : { reject: `MCP server ${call.server} is not connected` }),
  })
  await $.session.start(START)
  const request = { id: 'T1', facts: { writes_code: false }, activity: 'review', needs: ['review a pull request before it merges'], evidence: [{ term: 'review', quote: 'A reviewer reads the diff of another agent.' }] }

  const searched = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [request], limit: 10 }))
  const assigned = await $.tool.call({ tool: ASSIGN, agentId: 'd1', tasks: [{ id: 'T1', role: 'reviewer', writes_code: false, langs: [], choices: [] }], roles: [] })
  const planned = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  const read = await $.tool.call({ tool: SKILL, name: 'rex-pr-review' })
  const checklist = await $.tool.call({ tool: SKILL, name: 'review-checklist' })

  const items = at(searched, 'results', 0, 'items')
  expect(Array.isArray(items) ? items.map(item => [at(item, 'skill'), at(item, 'library'), at(item, 'tier')]) : items).toEqual([['rex-pr-review', 'super-rex', 'B']])
  expect(JSON.stringify(searched)).not.toContain('review-checklist')
  expect(linesOf(assigned)).toEqual(['cap=3', 'cap_from=default', 'task.T1.skills=rex-pr-review', 'source.T1.rex-pr-review=declared'])
  expect([lineOf(planned, 'status'), lineOf(planned, 'manifest_files'), lineOf(planned, 'fetched'), lineOf(planned, 'from_folder')]).toEqual(['planned', '1', '1', '0'])
  expect(session.book().jobs[0]?.plan?.manifest).toEqual([{ skill: 'rex-pr-review', file: 'SKILL.md', hash: `sha256:${hex}`, source: 'plugin', library: 'super-rex' }])
  expect(held.has(hex)).toBe(true)
  expect([lineOf(read, 'source'), lineOf(read, 'library'), lineOf(read, 'hash'), resultText(read).split('\n\n').slice(1).join('\n\n')]).toEqual(['plugin', 'super-rex', `sha256:${hex}`, text])
  expect([lineOf(checklist, 'source'), lineOf(checklist, 'library'), resultText(checklist).split('\n\n').slice(1).join('\n\n')]).toEqual(['plugin', undefined, CHECKLIST_TEXT])
  expect(getsOf(session.mcpCalls)).toEqual(['rex-pr-review/SKILL.md', 'review-checklist/SKILL.md'])
  expect(reads.filter(path => path.includes('/skills/rex-pr-review/'))).toEqual([])
})
