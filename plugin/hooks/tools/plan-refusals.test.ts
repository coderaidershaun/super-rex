// Proves the refusals of rex_job_plan that guard its files and its settings: a file in skills that is no language file of a skill in full, a bad cap setting, a broken or silent library, and a cache that cannot be written; each one records nothing.
import { expect, test } from 'claude-code/testing'

import { CONFIG_OFF, ROOT, world } from '../book/kit'
import { assignFiles, cache, decidedBook, FOLDER_TREE, hexOf, LIBRARY_TEXTS, library, PLAN, PLAN_CALL, processes } from '../skills/use-kit'
import { houseCard, worldSearch } from '../assign/assign-kit'
import { files } from './act-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const

function withSkills(skills: readonly string[]) {
  return { ...PLAN_CALL, tasks: [{ id: 'T9', role: 'engineer', skills, open_when: [] }] }
}

test('rex_job_plan refuses a file in skills that is no language file of a skill the task has in full, and a cap setting that is not a whole number', async ($, on) => {
  const env = assignFiles(on, { cap: null })
  cache(on)
  files(on, FOLDER_TREE)
  const latency = houseCard('rex-code-latency', 'B', 0, { files: [{ path: 'measure.md', role: 'topic', when: 'you measure a hot loop' }] })
  const seed = decidedBook('off', [worldSearch(), { call: 'c3', request: 'T9', candidates: [latency], continues: false, by: 'decision-maker' }])
  const session = world(on, { config: CONFIG_OFF, seed, processAnswer: processes(5), mcpAnswer: library().answer })
  await $.session.start(START)

  const topicFile = await $.tool.call({ tool: PLAN, ...withSkills(['rex-code-latency', 'rex-code-latency/measure.md']) })
  const noSkill = await $.tool.call({ tool: PLAN, ...withSkills(['rex-code-essentials', 'rex-code-tdd/rust.md']) })
  const topic = await $.tool.call({ tool: PLAN, ...withSkills(['rex-code-tdd', 'rex-code-tdd/mocking.md']) })
  const noCard = await $.tool.call({ tool: PLAN, ...withSkills(['rex-code-spike', 'rex-code-spike/rust.md']) })
  env.setCap('three')
  const badCap = await $.tool.call({ tool: PLAN, ...withSkills(['rex-code-tdd']) })

  expect([topicFile.deny, noSkill.deny, topic.deny, noCard.deny, badCap.deny]).toEqual([
    'rex_job_plan: task T9 names rex-code-latency/measure.md in skills, got a topic file; give it in open_when with its case',
    'rex_job_plan: task T9 names rex-code-tdd/rust.md in skills, got no rex-code-tdd in full in task T9; a file in skills must be a language file of a skill that the task has in full',
    'rex_job_plan: task T9 names rex-code-tdd/mocking.md in skills, got no card of job 0gaq820001 that lists it as a language file; give it in open_when with its case',
    'rex_job_plan: task T9 names rex-code-spike/rust.md in skills, got no card of job 0gaq820001 that lists it as a language file; give it in open_when with its case',
    'rex_job_plan: REX_SKILL_CAP must be a whole number from 1 to 99, got "three"; set it to 3, or unset it',
  ])
  expect(session.book().jobs[0]?.plan).toBeNull()
})

test('rex_job_plan refuses a library that answers a sha256 its text does not have or does not answer, and a cache it cannot write, and records nothing', async ($, on) => {
  assignFiles(on)
  const held = cache(on)
  files(on, FOLDER_TREE)
  const house = library()
  const session = world(on, { config: CONFIG_OFF, seed: decidedBook(), processAnswer: processes(3), mcpAnswer: house.answer })
  await $.session.start(START)

  house.misstate('rex-code-essentials/SKILL.md')
  const broken = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  house.refuseAll(true)
  const silent = await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  house.refuseAll(false)
  held.breakWrites()
  const unwritten = await $.tool.call({ tool: PLAN, ...withSkills(['rex-code-tdd']) })

  const own = await hexOf(LIBRARY_TEXTS['rex-code-essentials/SKILL.md'] ?? '')
  expect(broken.deny).toBe(`rex_job_plan: library super-rex answered rex-code-essentials/SKILL.md with sha256 ${'0'.repeat(64)}, got text whose sha256 is ${own}; the library is broken: tell the person`)
  expect(silent.deny).toMatch(/^rex_job_plan: library super-rex did not answer get for rex-code-essentials\/SKILL\.md, got .+; call rex_job_plan again: nothing is recorded$/)
  expect(unwritten.deny).toMatch(/^rex_job_plan: the skill cache \/home\/person\/repo\/\.rex\/cache\/skills could not be written, got .*EACCES.*; make the folder writable and call rex_job_plan again: nothing is recorded$/)
  expect([session.book().jobs[0]?.plan, held.writes]).toEqual([null, []])
})
