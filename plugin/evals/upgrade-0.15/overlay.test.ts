// Proves the overlay that the 0.15 upgrade note gives a repo that wants the four code rulebooks in full in place of the digest rex-code-essentials.
// The default cap of 3 refuses it with a fix, and skill_cap 6 in the repo config takes it, in the world of the shared record 2 seam.
import { expect, test } from 'claude-code/testing'

import { ASSIGN, assignCall, assignFiles, linesOf, START, worldBook } from '../../hooks/assign/assign-kit'
import { world } from '../../hooks/book/kit'
import { files } from '../../hooks/tools/act-kit'

const RULEBOOKS = ['rex-code-philosophy', 'rex-code-commenting', 'rex-code-ergonomics', 'rex-code-error-writing'] as const

/** The `.rex/assign.json` of the upgrade note, word for word. */
const KEEP_RULEBOOKS = JSON.stringify({
  format: 2,
  add: RULEBOOKS.map(skill => ({ skill, placement: 'full', for: 'writes-code', reason: 'this repo keeps the four rulebooks in full' })),
  remove: [{ skill: 'rex-code-essentials', reason: 'the four rulebooks in full replace the digest' }],
})

const CONFIG = (extra: string): string => `{ "version": 1, "storage": "off", "depth": 4, "jobs_from_sdk": true, "min_claude_code": "2.1.323"${extra} }`

test('the overlay of the upgrade note is refused at the default cap of 3, with the skills it puts in full and the fix', async ($, on) => {
  assignFiles(on, { overlay: KEEP_RULEBOOKS, cap: null })
  files(on, {})
  const session = world(on, { config: CONFIG(''), seed: worldBook() })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: ASSIGN, ...assignCall() })

  expect(refused.deny).toBe(
    'rex_assign: task T2 has 5 skills in full, got rex-code-tdd, rex-code-philosophy, rex-code-commenting, rex-code-ergonomics, rex-code-error-writing; the cap is 3 (the default): move 2 of them to open-when with its case, or split the task into passes that run in sequence',
  )
  expect(session.book().jobs[0]?.decisions).toEqual([])
})

test('the overlay of the upgrade note is taken with skill_cap 6 in the repo config: the four rulebooks go in full and the digest is left out', async ($, on) => {
  assignFiles(on, { overlay: KEEP_RULEBOOKS, cap: null })
  files(on, {})
  world(on, { config: CONFIG(', "skill_cap": 6'), seed: worldBook() })
  await $.session.start(START)

  const assigned = await $.tool.call({ tool: ASSIGN, ...assignCall() })

  const lines = linesOf(assigned)
  expect(assigned.deny).toBeUndefined()
  expect(lines.slice(0, 2)).toEqual(['cap=6', 'cap_from=repo'])
  expect(lines.find(line => line.startsWith('task.T2.skills='))).toBe(
    'task.T2.skills=rex-code-tdd,rex-code-tdd/rust.md,rex-code-philosophy,rex-code-commenting,rex-code-ergonomics,rex-code-error-writing',
  )
  expect(lines.filter(line => RULEBOOKS.some(skill => line.startsWith(`source.T2.${skill}=`)))).toEqual(RULEBOOKS.map(skill => `source.T2.${skill}=override`))
  expect(lines.filter(line => line.startsWith('task.T2.') && line.includes('rex-code-essentials'))).toEqual(['task.T2.left_out=rex-code-tests-unit-testing,rex-code-essentials'])
})
