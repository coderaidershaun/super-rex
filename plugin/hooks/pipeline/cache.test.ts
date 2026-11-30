// Proves that each brief after the plan is built from the skill cache: with every library call failing, with a language file on a language match, and with a lost cache file built again or the spawn denied.
// A plan from before the record of version 2 is built again too, for a listed skill even while the library does not answer.
import { expect, test } from 'claude-code/testing'

import type { RexBook } from '../../types'
import { planJobIn } from '../book/jobs'
import { CONFIG_ON, ROOT, spawnInput, START_MS, world } from '../book/kit'
import { events } from '../search/search-kit'
import { AMEND_CALL, assignFiles, batchData, batchPlan, cache, decidedBook, FOLDER_TREE, folderReads, fullCache, getsOf, hexOf, LIBRARY_TEXTS, library, PLAN, PLAN_CALL, processes } from '../skills/use-kit'
import { files, JOB } from '../tools/act-kit'
import { AUTHOR, SKILL_FILES, spawnsKept } from './assembly.fixture'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const GRID = 'super-rex:model-high-effort-high'
const TDD_HEX = 'f7e424ec7fb6519e10855d98195e8f4a44e43e417504610e2137872833af5854'

function skillTag(skill: string, file: string, hex: string): string {
  const text = LIBRARY_TEXTS[`${skill}/${file}`] ?? ''
  return `<skill name="${skill}"${file === 'SKILL.md' ? '' : ` file="${file}"`} source="plugin" hash="sha256:${hex}">\n${text}\n</skill>`
}

/** The skills block of task T2 after the amend of the world: three files in full and six open-when lines. */
const SKILLS_BLOCK = [
  '<skills>',
  skillTag('rex-code-essentials', 'SKILL.md', '3f38987cb8f96c76cefa6a8b70fe667ce5f2b47753406ea6f0da0d8c116bcc7b'),
  skillTag('rex-code-tdd', 'SKILL.md', TDD_HEX),
  skillTag('rex-code-tdd', 'rust.md', '3b9593cf8c114c136db7f70231a08341bc7daa6dde69ccd3e147e60d8613a12e'),
  'Open when (call rex_skill with the name and file):',
  '- rex-code-failure-policy: you handle a library answer that failed',
  '- rex-code-ergonomics: you design a public API, names, types or signatures, and this page is not enough',
  '- rex-code-tdd/mocking.md: a test crosses to an outside API or database, depends on time or randomness, or crosses the file system',
  '- rex-pr-review: you review your own diff before the report',
  '- rex-code-spike: you rest on an approach that is not proven',
  '- house-style: you name a public type',
  '</skills>',
].join('\n')

function withoutReturn(prompt: string | undefined): string {
  return (prompt ?? '').replace(/\n\nReturn: [^\n]*$/, '')
}

function skillsBlockOf(prompt: string | undefined): string {
  const text = prompt ?? ''
  return text.slice(text.indexOf('<skills>'), text.indexOf('</skills>') + '</skills>'.length)
}

test('every brief of a planned job is built with every library call failing and holds the same text', async ($, on) => {
  assignFiles(on)
  const held = cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  const started = spawnsKept(on)
  const house = library()
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: house.answer })
  await $.session.start(START)
  await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  await $.tool.call({ tool: PLAN, ...AMEND_CALL })
  const callsBefore = session.mcpCalls.length
  const writesBefore = held.writes.length
  house.refuseAll(true)

  await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: GRID, prompt: AUTHOR, tool_use_id: 'toolu_1' }))
  const callsWhileDown = session.mcpCalls.length
  house.refuseAll(false)
  await $.agent.spawn(spawnInput({ description: 'twin', subagentType: GRID, prompt: AUTHOR, tool_use_id: 'toolu_2' }))

  expect(skillsBlockOf(started[0]?.prompt)).toBe(SKILLS_BLOCK)
  expect(callsWhileDown).toBe(callsBefore)
  expect(getsOf(session.mcpCalls.slice(callsBefore))).toEqual([])
  expect(held.writes.length).toBe(writesBefore)
  expect(withoutReturn(started[0]?.prompt)).toBe(withoutReturn(started[1]?.prompt))
  const opens = events(session, 'skill.open').filter(event => event.agent === 'a1' && event.data !== null && typeof event.data === 'object' && Reflect.get(event.data, 'skill') !== 'rex-agent-prompting')
  expect(opens.map(event => event.data)).toEqual([batchData(21), batchData(22), batchData(23)])
})

/** Job 0gaq820001 planned with T2 (rust, with the language file of rex-code-tdd) and T3 (ts, with the gap skill), each with the world's open-when items. */
async function twoLanguages(): Promise<{ readonly book: RexBook; readonly cached: { readonly [hex: string]: string } }> {
  const plan = batchPlan(18)
  const gapText = '# rex-gap-ts\n'
  const gapHash = `sha256:${await hexOf(gapText)}`
  const t2 = plan.tasks[0]
  if (t2 === undefined) {
    throw new Error('the batch plan holds no task')
  }
  const t3 = { ...t2, id: 'T3', skills: ['rex-gap-ts', 'rex-code-essentials', 'rex-code-tdd'] }
  const manifest = [...plan.manifest, { skill: 'rex-gap-ts', file: 'SKILL.md', hash: gapHash, source: 'plugin' as const, library: 'super-rex' }]
  const book = planJobIn(decidedBook(), JOB, { ...plan, tasks: [t2, t3], manifest }, START_MS)
  return { book, cached: { ...(await fullCache()), [gapHash.slice('sha256:'.length)]: gapText } }
}

test('a language file of a chosen skill is in the brief on a language match and absent on no match', async ($, on) => {
  const { book, cached } = await twoLanguages()
  cache(on, cached)
  files(on, SKILL_FILES)
  const started = spawnsKept(on)
  world(on, { seed: book, mcpAnswer: library().answer })
  await $.session.start(START)

  await $.agent.spawn(spawnInput({ description: 'rust engineer', subagentType: GRID, prompt: AUTHOR, tool_use_id: 'toolu_1' }))
  await $.agent.spawn(spawnInput({ description: 'ts engineer', subagentType: GRID, prompt: AUTHOR.replace('Task: T2', 'Task: T3'), tool_use_id: 'toolu_2' }))

  const rust = skillsBlockOf(started[0]?.prompt)
  const ts = skillsBlockOf(started[1]?.prompt)
  const languageFile = `${skillTag('rex-code-tdd', 'rust.md', '3b9593cf8c114c136db7f70231a08341bc7daa6dde69ccd3e147e60d8613a12e')}\n`
  const gapSkill = `<skill name="rex-gap-ts" source="plugin" hash="sha256:${await hexOf('# rex-gap-ts\n')}">\n# rex-gap-ts\n\n</skill>\n`
  expect(rust).toContain('<skill name="rex-code-tdd" file="rust.md"')
  expect(ts).not.toContain('file="rust.md"')
  expect(ts.startsWith(`<skills>\n${gapSkill}`)).toBe(true)
  expect(rust.replace(languageFile, '')).toBe(ts.replace(gapSkill, ''))
})

test('a brief whose cache file is missing gets it again from its source, and a spawn is denied when that fails', async ($, on) => {
  assignFiles(on)
  const held = cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  const started = spawnsKept(on)
  const house = library()
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: house.answer })
  await $.session.start(START)
  await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  await $.tool.call({ tool: PLAN, ...AMEND_CALL })
  held.drop(TDD_HEX)
  const callsBefore = session.mcpCalls.length

  await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: GRID, prompt: AUTHOR, tool_use_id: 'toolu_1' }))
  const gets = getsOf(session.mcpCalls.slice(callsBefore))
  const rebuilt = held.has(TDD_HEX)
  held.drop(TDD_HEX)
  house.refuseAll(true)
  const runsBefore = session.book().runs.length
  const denied = await $.agent.spawn(spawnInput({ description: 'engineer again', subagentType: GRID, prompt: AUTHOR, tool_use_id: 'toolu_2' }))

  expect([gets, rebuilt]).toEqual([['rex-code-tdd/SKILL.md'], true])
  expect(skillsBlockOf(started[0]?.prompt)).toBe(SKILLS_BLOCK)
  expect(denied.deny).toMatch(
    new RegExp(
      `^rex: the brief of task T2 needs rex-code-tdd/SKILL\\.md sha256:${TDD_HEX} from the cache, got library super-rex did not answer get: .+; call rex_job_plan with amend: true for task T2, then start the agent again$`,
    ),
  )
  expect([started.length, session.book().runs.length, session.book().jobs[0]?.degraded]).toEqual([1, runsBefore, []])
})

test('a brief of a plan recorded before record 2 is built from the library and cached', async ($, on) => {
  const plan = batchPlan(18)
  const old = { ...plan, manifest: plan.manifest.map(({ library: _library, ...entry }) => entry) }
  const held = cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  const started = spawnsKept(on)
  const session = world(on, { seed: planJobIn(decidedBook(), JOB, old, START_MS), mcpAnswer: library().answer })
  await $.session.start(START)

  const spawned = await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: GRID, prompt: AUTHOR }))

  expect(spawned.deny).toBeUndefined()
  expect(getsOf(session.mcpCalls)).toEqual(['rex-code-essentials/SKILL.md', 'rex-code-tdd/SKILL.md', 'rex-code-tdd/rust.md'])
  expect(skillsBlockOf(started[0]?.prompt)).toBe(SKILLS_BLOCK.replace('\n- house-style: you name a public type', ''))
  expect([held.has('3f38987cb8f96c76cefa6a8b70fe667ce5f2b47753406ea6f0da0d8c116bcc7b'), held.has(TDD_HEX), held.has('3b9593cf8c114c136db7f70231a08341bc7daa6dde69ccd3e147e60d8613a12e')]).toEqual([true, true, true])
})

test('a brief of a plan recorded before record 2 is built for a listed skill in full while the library does not answer', async ($, on) => {
  const text = FOLDER_TREE['plugin:skills/rex-pr-review/SKILL.md'] ?? ''
  const hex = await hexOf(text)
  const plan = batchPlan(18)
  const old = { ...plan, tasks: plan.tasks.map(task => ({ ...task, skills: ['rex-pr-review'], openWhen: [] })), manifest: [{ skill: 'rex-pr-review', file: 'SKILL.md', hash: `sha256:${hex}`, source: 'plugin' as const }] }
  const reads = folderReads(on)
  const held = cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  const started = spawnsKept(on)
  const house = library()
  house.refuseAll(true)
  const session = world(on, { seed: planJobIn(decidedBook(), JOB, old, START_MS), mcpAnswer: house.answer })
  await $.session.start(START)

  const spawned = await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: GRID, prompt: AUTHOR }))

  expect(spawned.deny).toBeUndefined()
  expect(session.mcpCalls.map(call => `${call.server} ${call.tool} ${String(call.args['skill'])}/${String(call.args['file'])}`)).toEqual(['plugin:super-rex:library get rex-pr-review/SKILL.md'])
  expect(reads.filter(path => path.includes('rex-pr-review')).map(path => path.slice(path.lastIndexOf('/skills/')))).toEqual(['/skills/rex-pr-review/SKILL.md'])
  expect(skillsBlockOf(started[0]?.prompt)).toBe(`<skills>\n<skill name="rex-pr-review" source="plugin" hash="sha256:${hex}">\n${text}\n</skill>\n</skills>`)
  expect(held.has(hex)).toBe(true)
})
