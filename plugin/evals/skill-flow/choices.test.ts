// Proves that the decision agent's choice decides a keyword candidate of a second library: no answer is refused, and a yes places it as the choice says.
// The second library answers with the recorded answers of the real rex skills serve, so its keyword candidate is the one the server really gives.
import { expect, test } from 'claude-code/testing'

import { ASSIGN, assignFiles, linesOf } from '../../hooks/assign/assign-kit'
import { LIBRARY_SERVER, ROOT, world } from '../../hooks/book/kit'
import { exchange, stdioAnswer } from '../../hooks/search/library-kit'
import { answerOf, at, bookWithAgent, lsFiles, pagedLibrary, repoFiles, servers, serving } from '../../hooks/search/search-kit'
import { files, scripted } from '../../hooks/tools/act-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const SEARCH = 'mcp__super-rex__rex_skill_search'
const SERVE = ['rex', 'skills', 'serve', '--name', 'second', '--library', '/home/person/second-library']
const CONFIG = JSON.stringify({ version: 1, storage: 'off', depth: 4, jobs_from_sdk: true, min_claude_code: '2.1.323', libraries: [{ name: 'second', command: SERVE, follow: true }] })
const REVIEW_REQUEST = { id: 'T1', facts: { writes_code: false }, activity: 'review', evidence: [{ term: 'review', quote: 'A reviewer reads the diff of another agent.' }] }
const NOTES_WHEN = 'the review finds a change that the release notes must name'

function reviewTask(choices: readonly unknown[]): { readonly tasks: readonly unknown[]; readonly roles: readonly unknown[] } {
  return { tasks: [{ id: 'T1', role: 'reviewer', writes_code: false, langs: [], choices }], roles: [] }
}

test('a keyword candidate of a second library is refused with no answer, and placed open-when with a yes', async ($, on) => {
  repoFiles(on)
  assignFiles(on, { overlay: null, cap: null })
  files(on, {})
  world(on, {
    config: CONFIG,
    seed: bookWithAgent('d1', 'decision-maker', 'off'),
    processAnswer: serving(stdioAnswer([exchange('second')]), scripted([lsFiles()])),
    mcpAnswer: servers({ [LIBRARY_SERVER]: pagedLibrary('super-rex', []) }),
  })
  await $.session.start(START)

  const searched = answerOf(await $.tool.call({ tool: SEARCH, agentId: 'd1', requests: [REVIEW_REQUEST], limit: 10 }))
  const unanswered = await $.tool.call({ tool: ASSIGN, agentId: 'd1', ...reviewTask([]) })
  const yes = await $.tool.call({
    tool: ASSIGN,
    agentId: 'd1',
    ...reviewTask([{ skill: 'release-notes', place: 'open-when', confirm: 'yes', when: NOTES_WHEN, reason: 'the reviewer checks the notes of each change' }]),
  })

  const items = at(searched, 'results', 0, 'items')
  expect(Array.isArray(items) ? items.map(item => [at(item, 'skill'), at(item, 'tier')]) : items).toEqual([
    ['team-review', 'B'],
    ['release-notes', 'C'],
  ])
  expect(unanswered.deny).toBe('rex_assign: task T1 leaves keyword candidates unanswered, got release-notes; give each one a choice with confirm yes or no and a reason')
  expect(linesOf(yes)).toEqual(['cap=3', 'cap_from=default', 'task.T1.skills=team-review', `task.T1.open_when.release-notes=${NOTES_WHEN}`, 'source.T1.team-review=declared', 'source.T1.release-notes=keyword'])
})
