// Proves rex_skill: it refuses a path and a link that leads out of its skill folder, finds a skill in the one order of sources with the worktree rule, reads a planned file from the cache, marks a changed file, and answers its text with its hash.
import { expect, test } from 'claude-code/testing'

import { CONFIG_ON, ROOT, spawnInput, world } from '../book/kit'
import { sharedJson } from '../book/shared'
import { events } from '../search/search-kit'
import { AUTHOR, SKILL_FILES, spawnsKept } from '../pipeline/assembly.fixture'
import { files, HOME, JOB, lineOf, resultText, seededBook } from '../tools/act-kit'
import { jsonField } from '../tools/binary'
import { hashText } from './index'
import { AMEND_CALL, assignFiles, batchData, cache, CHANGED_TEXTS, decidedBook, FOLDER_TREE, getsOf, hexOf, library, PLAN, PLAN_CALL, processes, SKILL } from './use-kit'
import { RECORD_2 } from '../assign/assign-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const WORKTREE = `${ROOT}.worktrees/${JOB}`

test('rex_skill refuses a path', async ($, on) => {
  files(on, { 'plugin:library/rex-code-tdd/SKILL.md': 'TDD\n' })
  world(on)
  await $.session.start(START)

  const dots = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-code-tdd', file: '../../etc/passwd.md' })
  const slash = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: '/etc', file: 'SKILL.md' })
  const notMd = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-code-tdd', file: 'run.sh' })
  const absolute = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-code-tdd', file: '/etc/x.md' })

  expect(dots.deny).toBe('rex_skill: file must be a relative .md path inside the skill, with no .., got rex-code-tdd/../../etc/passwd.md; call it with a skill name such as rex-code-tdd and a file such as SKILL.md')
  expect(slash.deny).toBe('rex_skill: name must be a skill name of a-z, 0-9 and -, got /etc/SKILL.md; call it with a skill name such as rex-code-tdd and a file such as SKILL.md')
  expect(notMd.deny).toMatch(/^rex_skill: file must be a relative \.md path/)
  expect(absolute.deny).toMatch(/^rex_skill: file must be a relative \.md path/)
})

test('the order of sources and the worktree rule: main checkout, the job worktree for skills main lacks, the library, the plugin, the repo, the person', async ($, on) => {
  files(on, {
    [`${ROOT}/.rex/skills/shared/SKILL.md`]: 'main copy\n',
    [`${WORKTREE}/.rex/skills/shared/SKILL.md`]: 'older worktree copy\n',
    [`${WORKTREE}/.rex/skills/job-written/SKILL.md`]: 'written by the job\n',
    'plugin:skills/rex-deliver/SKILL.md': 'deliver\n',
    'plugin:skills/rex-deliver/stopped.md': 'stopped\n',
    [`${ROOT}/.claude/skills/rex-deliver/SKILL.md`]: 'repo copy\n',
    [`${ROOT}/.claude/skills/house-style/SKILL.md`]: 'house\n',
    [`${HOME}/.claude/skills/rex-code-tdd/SKILL.md`]: 'personal copy\n',
    [`${HOME}/.claude/skills/house-style/SKILL.md`]: 'personal house\n',
    [`${HOME}/.claude/skills/mine/SKILL.md`]: 'personal\n',
  })
  world(on, { seed: seededBook(), mcpAnswer: library({ 'job-written/SKILL.md': 'library copy\n', 'rex-code-tdd/SKILL.md': 'library\n' }).answer })
  await $.session.start(START)

  const read = async (name: string, file?: string) => $.tool.call({ tool: SKILL, name, ...(file === undefined ? {} : { file }) })
  const shared = await read('shared')
  const written = await read('job-written')
  const deliver = await read('rex-deliver', 'stopped.md')
  const tdd = await read('rex-code-tdd')
  const house = await read('house-style')
  const mine = await read('mine')
  const agent = await $.tool.call({ tool: SKILL, name: 'job-written', agentId: 'a9' })

  expect([lineOf(shared, 'source'), resultText(shared).split('\n\n')[1]]).toEqual(['main', 'main copy\n'])
  expect([lineOf(written, 'source'), resultText(written).split('\n\n')[1]]).toEqual(['worktree', 'written by the job\n'])
  expect([lineOf(deliver, 'source'), lineOf(deliver, 'file')]).toEqual(['plugin', 'stopped.md'])
  expect([lineOf(tdd, 'source'), lineOf(tdd, 'library'), resultText(tdd).split('\n\n')[1]]).toEqual(['plugin', 'super-rex', 'library\n'])
  expect([lineOf(house, 'source'), resultText(house).split('\n\n')[1]]).toEqual(['project', 'house\n'])
  expect(lineOf(mine, 'source')).toBe('user')
  expect([lineOf(agent, 'source'), resultText(agent).split('\n\n')[1]]).toEqual(['plugin', 'library copy\n'])
  expect(lineOf(shared, 'hash')).toBe(await hashText('main copy\n'))
})

test('a file named from the skill name on is that file of the skill, and a file the skill lacks is refused with the files it holds', async ($, on) => {
  files(on, {
    'plugin:skills/rex-deliver/SKILL.md': 'deliver\n',
    'plugin:skills/rex-deliver/parallel-writers.md': 'writers\n',
    'plugin:skills/orchestration-builder/SKILL.md': 'builder\n',
    'plugin:skills/orchestration-builder/run.md': 'run\n',
    'plugin:skills/orchestration-builder/stages/2-work-breakdown/stage.md': 'stage\n',
  })
  world(on, { mcpAnswer: library({}).answer })
  await $.session.start(START)

  const named = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-deliver', file: 'rex-deliver/parallel-writers.md' })
  const climbs = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-deliver', file: 'rex-deliver/../../etc/passwd.md' })
  const lacking = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'orchestration-builder', file: 'stages/2-work/stage.md' })

  expect([lineOf(named, 'file'), resultText(named).split('\n\n')[1]]).toEqual(['parallel-writers.md', 'writers\n'])
  expect(climbs.deny).toMatch(/^rex_skill: file must be a relative \.md path inside the skill, with no \.\., got rex-deliver\/rex-deliver\/\.\.\/\.\.\/etc\/passwd\.md;/)
  expect(lacking.deny).toBe('rex_skill: no skill orchestration-builder holds stages/2-work/stage.md, got orchestration-builder/stages/2-work/stage.md; call it again with a file of orchestration-builder: SKILL.md, run.md, stages/2-work-breakdown/stage.md')
})

test('a skill file hash is sha256 of its bytes, as the shared hash vectors write it', async ($, on) => {
  const vectors = jsonField(sharedJson('fixtures/shared/hashes/vectors.json'), 'files')
  const list: readonly unknown[] = Array.isArray(vectors) ? vectors : []
  const tree: { [path: string]: string } = {}
  list.forEach((vector, index) => {
    tree[`${ROOT}/.rex/skills/vector-${String(index)}/SKILL.md`] = String(jsonField(vector, 'text'))
  })
  files(on, tree)
  world(on)
  await $.session.start(START)

  expect(list).toHaveLength(6)
  for (const [index, vector] of list.entries()) {
    const read = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: `vector-${String(index)}` })
    expect(lineOf(read, 'hash')).toBe(String(jsonField(vector, 'hash')))
  }
})

test('rex_skill refuses a symbolic link that leads out of its skill folder, and follows one that stays inside', async ($, on) => {
  files(
    on,
    {
      [`${HOME}/.aws/credentials`]: 'secret\n',
      [`${HOME}/elsewhere/away/SKILL.md`]: 'not a skill of any root\n',
      [`${ROOT}/.rex/skills/inside/SKILL.md`]: 'inside\n',
      [`${HOME}/dotfiles/skills/mine/SKILL.md`]: 'personal\n',
    },
    {
      [`${ROOT}/.rex/skills/leak/SKILL.md`]: `${HOME}/.aws/credentials`,
      [`${ROOT}/.rex/skills/away`]: `${HOME}/elsewhere/away`,
      [`${ROOT}/.rex/skills/inside/again.md`]: `${ROOT}/.rex/skills/inside/SKILL.md`,
      [`${HOME}/.claude/skills`]: `${HOME}/dotfiles/skills`,
    },
  )
  world(on, { mcpAnswer: library({}).answer })
  await $.session.start(START)

  const leak = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'leak' })
  const away = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'away' })
  const again = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'inside', file: 'again.md' })
  const mine = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'mine' })

  expect(leak.deny).toBe(`rex_skill: leak/SKILL.md leads outside its skill folder, got ${HOME}/.aws/credentials; name a skill of plugin/skills, plugin/library, .rex/skills or .claude/skills`)
  expect(away.deny).toBe(`rex_skill: away/SKILL.md leads outside its skill folder, got ${HOME}/elsewhere/away/SKILL.md; name a skill of plugin/skills, plugin/library, .rex/skills or .claude/skills`)
  expect(resultText(again).split('\n\n')[1]).toBe('inside\n')
  expect([lineOf(mine, 'source'), resultText(mine).split('\n\n')[1]]).toEqual(['user', 'personal\n'])
})

const OPENS = jsonField(RECORD_2, 'opens')

function openLines(index: number): readonly string[] {
  const lines = jsonField(Array.isArray(OPENS) ? OPENS[index] : undefined, 'lines')
  return Array.isArray(lines) ? lines.map(String) : []
}

test('rex_skill reads a cached file with no library call, fetches a miss, and marks and records a changed file', async ($, on) => {
  assignFiles(on)
  const held = cache(on)
  files(on, { ...FOLDER_TREE, ...SKILL_FILES })
  spawnsKept(on)
  const house = library()
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: house.answer })
  await $.session.start(START)
  await $.tool.call({ tool: PLAN, ...PLAN_CALL })
  await $.tool.call({ tool: PLAN, ...AMEND_CALL })
  await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: 'super-rex:model-high-effort-high', prompt: AUTHOR }))
  const callsBefore = session.mcpCalls.length
  const changedText = CHANGED_TEXTS['rex-code-tests-unit-testing/SKILL.md'] ?? ''
  house.change('rex-code-tests-unit-testing/SKILL.md', changedText)

  const cached = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd', file: 'mocking.md', agentId: 'a1' })
  const callsAfterCached = session.mcpCalls.length
  const fetched = await $.tool.call({ tool: SKILL, name: 'rex-code-tests-unit-testing', agentId: 'a1' })

  expect(resultText(cached)).toBe(`${openLines(0).join('\n')}\n\n# rex-code-tdd, mocking\n`)
  expect(callsAfterCached).toBe(callsBefore)
  expect(resultText(fetched)).toBe(`${openLines(1).join('\n')}\n\n${changedText}`)
  expect(getsOf(session.mcpCalls.slice(callsBefore))).toEqual(['rex-code-tests-unit-testing/SKILL.md'])
  expect(held.has(await hexOf(changedText))).toBe(true)
  const opens = events(session, 'skill.open').filter(event => jsonField(event.data, 'how') === 'rex_skill')
  expect(opens.map(event => event.data)).toEqual([batchData(24), batchData(25)])
  expect(session.book().runs.find(run => run.agentId === 'a1')?.rexSkillOpens).toEqual(['rex-code-tdd/mocking.md', 'rex-code-tests-unit-testing/SKILL.md'])
})

test("rex_skill reads a skill of the repo's .claude/skills", async ($, on) => {
  cache(on)
  files(on, FOLDER_TREE)
  const session = world(on, { config: CONFIG_ON, seed: seededBook({ storage: 'on' }), mcpAnswer: library().answer })
  await $.session.start(START)

  const read = await $.tool.call({ tool: SKILL, name: 'house-style' })

  const hash = await hashText('# house-style\n')
  expect(resultText(read)).toBe(`skill=house-style\nfile=SKILL.md\nsource=project\nhash=${hash}\n\n# house-style\n`)
  expect(getsOf(session.mcpCalls)).toEqual(['house-style/SKILL.md'])
  expect(events(session, 'skill.open').map(event => event.data)).toEqual([
    { agent_id: 'main', skill: 'house-style', file: 'SKILL.md', hash, how: 'rex_skill', library: null, changed: false },
  ])
})

test('a skill of .rex/skills comes before the library skill of the same name, in rex_skill and in the plan', async ($, on) => {
  assignFiles(on)
  cache(on)
  files(on, { ...FOLDER_TREE, [`${ROOT}/.rex/skills/rex-code-tdd/SKILL.md`]: '# a fork\n' })
  const session = world(on, { config: CONFIG_ON, seed: decidedBook('on'), processAnswer: processes(), mcpAnswer: library().answer })
  await $.session.start(START)

  const read = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd' })
  const getsOfRead = getsOf(session.mcpCalls)
  const planned = await $.tool.call({ tool: PLAN, ...PLAN_CALL })

  expect([lineOf(read, 'source'), lineOf(read, 'library'), resultText(read).split('\n\n')[1], getsOfRead]).toEqual(['main', undefined, '# a fork\n', []])
  expect(lineOf(planned, 'status')).toBe('planned')
  expect(session.book().jobs[0]?.plan?.manifest.find(file => file.skill === 'rex-code-tdd' && file.file === 'SKILL.md')).toEqual({
    skill: 'rex-code-tdd',
    file: 'SKILL.md',
    hash: await hashText('# a fork\n'),
    source: 'main',
    library: null,
  })
  expect(getsOf(session.mcpCalls)).not.toContain('rex-code-tdd/SKILL.md')
})

test('rex_skill refuses a library it does not know, a library that answers a sha256 its text does not have, and a library that does not answer', async ($, on) => {
  cache(on)
  files(on, {})
  const house = library({ 'rex-code-tdd/SKILL.md': '# TDD\n' })
  world(on, { seed: seededBook(), mcpAnswer: house.answer })
  await $.session.start(START)

  const unknown = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd', library: 'elsewhere' })
  house.misstate('rex-code-tdd/SKILL.md')
  const broken = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd' })
  house.refuseAll(true)
  const silent = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd' })

  expect(unknown.deny).toBe('rex_skill: no library elsewhere, got library elsewhere; leave library out, or name super-rex')
  expect(broken.deny).toBe(`rex_skill: library super-rex answered rex-code-tdd/SKILL.md with sha256 ${'0'.repeat(64)}, got text whose sha256 is ${await hexOf('# TDD\n')}; the library is broken: tell the person`)
  expect(silent.deny).toMatch(/^rex_skill: library super-rex did not answer get for rex-code-tdd\/SKILL\.md, got .+; call rex_skill again$/)
})

test("rex_skill reads a listed skill from the plugin's folder while the library does not answer, and refuses a library skill with the library's failure", async ($, on) => {
  const held = cache(on)
  files(on, FOLDER_TREE)
  const house = library()
  house.refuseAll(true)
  const session = world(on, { config: CONFIG_ON, seed: seededBook({ storage: 'on' }), processAnswer: processes(), mcpAnswer: house.answer })
  await $.session.start(START)
  const refusal = /^rex_skill: library super-rex did not answer get for rex-code-tdd\/SKILL\.md, got .+; call rex_skill again$/

  const listed = await $.tool.call({ tool: SKILL, name: 'rex-pr-review' })
  const librarySkill = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd' })
  const getsWhileDown = getsOf(session.mcpCalls)
  const opensWhileDown = events(session, 'skill.open').map(event => event.data)
  const writesWhileDown = held.writes.length
  house.refuseAll(false)
  await $.tool.call({ tool: PLAN, ...PLAN_CALL, tasks: [{ id: 'T2', role: 'engineer', skills: ['rex-code-tdd'], open_when: [] }] })
  const writesAfterPlan = held.writes.length
  held.drop('f7e424ec7fb6519e10855d98195e8f4a44e43e417504610e2137872833af5854')
  house.refuseAll(true)
  const planned = await $.tool.call({ tool: SKILL, name: 'rex-code-tdd' })

  const hash = 'sha256:8fcd2295e6c1485d96698dbcfb05727ff0827a0308b2f5accbc7a559f2dedc5d'
  expect(resultText(listed)).toBe(`skill=rex-pr-review\nfile=SKILL.md\nsource=plugin\nlibrary_unanswered=super-rex\nhash=${hash}\n\n# rex-pr-review\n`)
  expect(getsWhileDown).toEqual(['rex-pr-review/SKILL.md', 'rex-code-tdd/SKILL.md'])
  expect(opensWhileDown).toEqual([{ agent_id: 'main', skill: 'rex-pr-review', file: 'SKILL.md', hash, how: 'rex_skill', library: null, changed: false }])
  expect(librarySkill.deny).toMatch(refusal)
  expect(planned.deny).toMatch(refusal)
  expect([writesWhileDown, held.writes.length]).toEqual([0, writesAfterPlan])
})
