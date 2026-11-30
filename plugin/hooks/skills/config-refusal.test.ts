// Proves that a libraries list of .rex/config.json that turns malformed while a session runs refuses rex_skill, rex_job_plan and a brief that must build a lost file again, each with one line that names the key and the fix.
// A file of the plan that the cache holds is still served, because only a lookup that needs a library reads the list, and the mod stays on.
import { expect, test } from 'claude-code/testing'

import { ROOT, spawnInput, world } from '../book/kit'
import { AUTHOR, SKILL_FILES, spawnsKept } from '../pipeline/assembly.fixture'
import { files, lineOf, resultText } from '../tools/act-kit'
import { AMEND_CALL, assignFiles, cache, decidedBook, FOLDER_TREE, library, PLAN, PLAN_CALL, processes, SKILL } from './use-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const GRID = 'super-rex:model-high-effort-high'
const CONFIG_PATH = `${ROOT}/.rex/config.json`
const TDD_HEX = 'f7e424ec7fb6519e10855d98195e8f4a44e43e417504610e2137872833af5854'
const GOOD = '{ "version": 1, "storage": "off", "depth": 4, "jobs_from_sdk": true, "min_claude_code": "2.1.323" }'
const BAD = '{ "version": 1, "storage": "off", "depth": 4, "jobs_from_sdk": true, "min_claude_code": "2.1.323", "libraries": [{ "name": "team-skills", "server": "team-skills" }] }'
const PROBLEM = `libraries[0] of ${CONFIG_PATH} must have one of follow and pin, got neither; give pin with the version that rex_job_open answers as library.team-skills=, or follow: true for a library you trust as your own`

test('a malformed libraries list refuses rex_skill, rex_job_plan and a brief that must build a lost file again, with one line each, and leaves the mod on', async ($, on) => {
  let config = GOOD
  on('fs.read', { path: CONFIG_PATH }, () => ({ value: config }))
  assignFiles(on)
  const held = cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  const started = spawnsKept(on)
  const session = world(on, { config: GOOD, seed: decidedBook('off'), processAnswer: processes(), mcpAnswer: library().answer })
  await $.session.start(START)
  const first = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  const planBefore = session.book().jobs[0]?.plan
  config = BAD
  const callsBefore = session.mcpCalls.length

  const skill = await $.tool.call({ tool: SKILL, name: 'house-style' })
  const amended = await $.tool.call({ tool: PLAN, ...AMEND_CALL })
  held.drop(TDD_HEX)
  const spawned = await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: GRID, prompt: AUTHOR }))
  const cached = await $.tool.call({ tool: SKILL, name: 'rex-code-essentials' })

  expect(lineOf(first, 'status')).toBe('planned')
  expect(skill.deny).toBe(`rex_skill: ${PROBLEM}`)
  expect(amended.deny).toBe(`rex_job_plan: ${PROBLEM}`)
  expect(session.book().jobs[0]?.plan).toEqual(planBefore)
  expect(spawned.deny).toBe(`rex: the brief of task T2 needs rex-code-tdd/SKILL.md sha256:${TDD_HEX} from the cache, got ${PROBLEM}; call rex_job_plan with amend: true for task T2, then start the agent again`)
  expect(started).toEqual([])
  expect([lineOf(cached, 'skill'), lineOf(cached, 'source'), resultText(cached).split('\n\n')[1]]).toEqual(['rex-code-essentials', 'plugin', '# rex-code-essentials\n'])
  expect(session.book().inert).toBe(null)
  expect(session.mcpCalls.slice(callsBefore)).toEqual([])
})
