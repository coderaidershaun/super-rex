// Proves the shared tools table that a Rust test checks the skill text against: each tool the plugin registers with each argument, and each result key a tool answers.
import { expect, test } from 'claude-code/testing'
import type { PromptOrigin, ToolSpec } from 'claude-code'

import type { RexBook } from '../../types'
import { CONFIG_OFF, CONFIG_ON, ROOT, spawnInput, START_MS, world } from '../book/kit'
import type { ProcessAnswer } from '../book/kit'
import { sharedJson } from '../book/shared'
import { AUTHOR, plannedBook, SKILL_FILES, spawnsKept, TDD_HASH, TDD_TEXT } from '../pipeline/assembly.fixture'
import { callFile, exit, files, FIRST_COMMIT, JOB, ok, ORIGIN_PLACES, plannedAll, promptsPass, resultText, scripted, seededBook, START_HASH, statusCall, WORKTREE_ADD, worktreeList } from './act-kit'
import type { Scripted } from './act-kit'
import { jsonField } from './binary'
import { mergeDoneIn, openJobIn, planJobIn } from '../book/jobs'
import { houseCard } from '../assign/assign-kit'
import { cache, library } from '../skills/use-kit'
import { stdioAnswer } from '../search/library-kit'
import { fakeExchange, serving } from '../search/search-kit'

function gitCall(args: readonly string[], answer: ProcessAnswer = ok()): Scripted {
  return { argv: ['git', '-C', ROOT, ...args], answer }
}

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const TABLE = sharedJson('fixtures/shared/tables/tools.json')
const TOOLS = jsonField(TABLE, 'tools')
const LATER = jsonField(TABLE, 'later')

function namesOf(value: unknown): readonly string[] {
  return typeof value === 'object' && value !== null ? Object.keys(value).sort() : []
}

function listOf(tool: string, field: 'arguments' | 'keys'): readonly string[] {
  const list = jsonField(jsonField(TOOLS, tool), field)
  return Array.isArray(list) ? list.map(String) : []
}

/** Every property name of a JSON schema, at any depth, sorted once each. */
function propertyNames(schema: unknown): readonly string[] {
  const names = new Set<string>()
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(visit)
      return
    }
    if (typeof node !== 'object' || node === null) {
      return
    }
    const properties: unknown = Reflect.get(node, 'properties')
    if (typeof properties === 'object' && properties !== null) {
      Object.keys(properties).forEach(name => names.add(name))
    }
    Object.values(node).forEach(visit)
  }
  visit(schema)
  return [...names].sort()
}

/** The key of each `key=value` line before the blank line that starts a skill file's text. */
function keysOf(result: unknown): readonly string[] {
  const head = resultText(result).split('\n\n')[0] ?? ''
  return head
    .split('\n')
    .filter(line => line.includes('='))
    .map(line => line.slice(0, line.indexOf('=')))
}

/** True when `listed` names `seen`: the same text, where each `<placeholder>` of `listed` stands for any text. */
function names(listed: string, seen: string): boolean {
  const parts = listed.split(/<[^>]+>/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`^${parts.join('.+')}$`).test(seen)
}

/** The keys the table lists for `tool` that no answer here gave; empty when each one is real. */
function unseen(tool: string, results: readonly unknown[]): readonly string[] {
  const seen = results.flatMap(keysOf)
  return listOf(tool, 'keys').filter(listed => !seen.some(key => names(listed, key)))
}

test('the shared tools table names each tool the plugin registers, each of its arguments, and no later tool', async ($, on) => {
  const specs: ToolSpec[] = []
  on('tool.register', { name: /(?:)/ }, (_$, e) => {
    specs.push(e)
    return { value: { tool: `mcp__super-rex__${e.name}` } }
  })
  world(on)
  await $.session.start(START)

  const registered = specs.map(spec => spec.name).sort()
  expect(registered).toEqual(namesOf(TOOLS))
  expect(specs.map(spec => [spec.name, propertyNames(spec.inputSchema)])).toEqual(specs.map(spec => [spec.name, listOf(spec.name, 'arguments')]))
  expect(namesOf(LATER).filter(name => registered.includes(name))).toEqual([])
})

const RESTATED = { isAnswered: true, text: 'Goal: fix the parser. Missing: merge answer.', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as const

function jobStart(origin: PromptOrigin) {
  return { text: '/super-rex:orchestration-builder Fix the parser', command: { name: 'super-rex:orchestration-builder', args: 'Fix the parser' }, origin, wait: false } as const
}

test('rex_job_open answers each key of the shared tools table', async ($, on) => {
  files(on, {})
  promptsPass(on)
  // A repo with no commit and an origin that cannot be fetched, so rex_job_open answers base_commit and base_stale too.
  const unreachable = exit(128, "fatal: '/home/person/origin.git' does not appear to be a git repository\n")
  const steps = [...FIRST_COMMIT, ...ORIGIN_PLACES, gitCall(['fetch', 'origin', 'main'], unreachable), gitCall(['rev-parse', 'origin/main'], ok(`${START_HASH}\n`)), WORKTREE_ADD, statusCall()]
  // A pinned library whose version moved and that left a folder out, so rex_job_open answers library_held and library_skipped too.
  const pinned = { name: 'reviewed', command: ['rex', 'skills', 'serve', '--name', 'reviewed', '--library', '../reviewed-library'], pin: `sha256:${'6'.repeat(64)}` }
  const moved = stdioAnswer([fakeExchange('reviewed', [], { version: `sha256:${'9'.repeat(64)}`, skipped: ['broken-folder'] })])
  world(on, {
    config: JSON.stringify({ version: 1, storage: 'off', jobs_from_sdk: true, libraries: [pinned] }),
    processAnswer: serving(moved, scripted(steps)),
    modelAnswer: () => RESTATED,
    mcpAnswer: () => ({ reject: 'the library server is not connected' }),
  })
  await $.session.start(START)

  await $.prompt.submit(jobStart({ kind: 'composer' }))
  const opened = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })

  expect(unseen('rex_job_open', [opened])).toEqual([])
})

const MERGE = '3f2a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39'
const WORK_TIP = '77aa88bb99cc00dd11ee22ff33aa44bb55cc66dd'

/** A clean-up in mode origin that removes and keeps one of each: worktree, local branch, branch on origin. */
function cleanUpOfEachKind(): readonly Scripted[] {
  const branch = `rex/${JOB}`
  const unit = `${branch}--parser`
  const dirs = [`${ROOT}.worktrees/${JOB}`, `${ROOT}.worktrees/${JOB}--parser`]
  return [
    ...ORIGIN_PLACES,
    gitCall(['fetch', '--prune', 'origin']),
    gitCall(['rev-parse', `refs/heads/${branch}--work`, `refs/heads/${branch}--work^{tree}`, `${MERGE}^{tree}`], ok(`${WORK_TIP}\nt1\nt1\n`)),
    gitCall(['merge-base', '--is-ancestor', MERGE, 'origin/main']),
    gitCall(['worktree', 'list', '--porcelain'], worktreeList([{ path: dirs[0] ?? '', branch }, { path: dirs[1] ?? '', branch: unit }])),
    { argv: ['rex', 'worktree', 'remove', ROOT, dirs[0] ?? ''], answer: ok() },
    { argv: ['rex', 'worktree', 'remove', ROOT, dirs[1] ?? ''], answer: exit(1, 'error: "git worktree remove" failed: fatal: contains modified or untracked files, use --force to delete it\n') },
    gitCall(['for-each-ref', '--format=%(refname:short)', `refs/heads/${branch}`, `refs/heads/${branch}--*`], ok(`${branch}\n${unit}\n`)),
    gitCall(['merge-base', '--is-ancestor', branch, 'origin/main']),
    gitCall(['branch', '-D', branch]),
    gitCall(['merge-base', '--is-ancestor', unit, 'origin/main'], exit(1, '')),
    gitCall(['merge-base', '--is-ancestor', unit, WORK_TIP], exit(1, '')),
    gitCall(['reflog', 'show', '--format=%gs', `refs/heads/${unit}`, '--'], ok('commit: lexer\n')),
    gitCall(['for-each-ref', '--format=%(refname:lstrip=3)', `refs/remotes/origin/${branch}`, `refs/remotes/origin/${branch}--*`], ok(`${branch}\n${unit}\n`)),
    gitCall(['merge-base', '--is-ancestor', `refs/remotes/origin/${branch}`, 'origin/main']),
    gitCall(['merge-base', '--is-ancestor', `refs/remotes/origin/${unit}`, 'origin/main'], exit(1, '')),
    gitCall(['merge-base', '--is-ancestor', `refs/remotes/origin/${unit}`, WORK_TIP], exit(1, '')),
    gitCall(['push', 'origin', '--delete', branch]),
  ]
}

test('rex_status and rex_job_close answer each key of the shared tools table', async ($, on) => {
  const show = callFile(sharedJson('fixtures/shared/calls/job-show.json'))
  files(on, {})
  const merged = mergeDoneIn(seededBook({ storage: 'on' }), JOB, { repo: ROOT, base: 'main', branch: `rex/${JOB}`, mergeCommit: MERGE }, START_MS)
  const plan = {
    orchestrator: 'single-owner-edit',
    breakdown: 'T1 engineer',
    tasks: [{ id: 'T1', role: 'engineer', skills: [], openWhen: [{ skill: 'rex-code-tdd', file: 'mocking.md', when: 'a test crosses a process', origin: 'declared' }] }],
    roles: [{ role: 'engineer', ratings: { intelligence: 'high', reliability: 'high', consequence: 'high', verification: 'low' }, gridAgent: 'model-high-effort-high', conflict: null, omsVersion: 2 }],
    manifest: [],
  } as const
  const seed = planJobIn(merged, JOB, plan, START_MS)
  world(on, { config: CONFIG_ON, seed, processAnswer: scripted([...cleanUpOfEachKind(), { argv: show.argv, answer: ok(show.stdout) }]) })
  await $.session.start(START)

  const status = await $.tool.call({ tool: 'mcp__super-rex__rex_status' })
  const closed = await $.tool.call({ tool: 'mcp__super-rex__rex_job_close', status: 'delivered', outcome: 'merged', deliveries: [{ repo: ROOT, outcome: 'merged' }] })

  expect(unseen('rex_status', [status])).toEqual([])
  expect(unseen('rex_job_close', [closed])).toEqual([])
})

test('rex_worktree answers each key of the shared tools table', async ($, on) => {
  files(on, {})
  const steps = [
    gitCall(['worktree', 'list', '--porcelain'], worktreeList()),
    gitCall(['rev-parse', `refs/heads/rex/${JOB}`], ok(`${START_HASH}\n`)),
    { argv: ['rex', 'worktree', 'add', ROOT, `${ROOT}.worktrees/${JOB}--parser`, START_HASH, '--branch', `rex/${JOB}--parser`], answer: ok() },
  ]
  world(on, { seed: seededBook(), processAnswer: scripted(steps) })
  await $.session.start(START)

  const made = await $.tool.call({ tool: 'mcp__super-rex__rex_worktree', unit: 'parser' })

  expect(unseen('rex_worktree', [made])).toEqual([])
})

// With storage on, rex_recall answers the lines of `rex recall` unchanged; the shared call file pins those.
test('rex_recall answers each key of the shared tools table with storage off', async ($, on) => {
  files(on, {})
  world(on, { config: CONFIG_OFF, seed: seededBook() })
  await $.session.start(START)

  const recall = await $.tool.call({ tool: 'mcp__super-rex__rex_recall', job: JOB })

  expect(unseen('rex_recall', [recall])).toEqual([])
})

/** The keys an answer gave that the table lists for no key of `tool`; empty when the table names each one. */
function unlisted(tool: string, results: readonly unknown[]): readonly string[] {
  return results.flatMap(keysOf).filter(key => !listOf(tool, 'keys').some(listed => names(listed, key)))
}

/** The case of the shared rex oms cases whose budget floor overrode the agent, so the plan answers a conflict line. */
function omsCaseWithConflict(): { readonly argv: readonly string[]; readonly stdout: string } {
  const cases = jsonField(sharedJson('fixtures/shared/oms/cases.json'), 'cases')
  const found = (Array.isArray(cases) ? cases : []).find(one => jsonField(one, 'inputs') === '-LHHHHL')
  const argv = jsonField(found, 'argv')
  return { argv: Array.isArray(argv) ? argv.map(String) : [], stdout: JSON.stringify(jsonField(jsonField(found, 'expect'), 'stdout_json')) }
}

test('rex_job_plan answers each key of the shared tools table, and the table lists each key it answers, its conflict line among them', async ($, on) => {
  const oms = omsCaseWithConflict()
  cache(on)
  files(on, {})
  world(on, {
    config: CONFIG_OFF,
    seed: seededBook({ prefs: { duration: null, budget: 'low', autonomy: 'high' } }),
    processAnswer: scripted([{ argv: oms.argv, answer: ok(oms.stdout) }]),
    mcpAnswer: library({ 'rex-code-tdd/SKILL.md': '# TDD\n' }).answer,
  })
  await $.session.start(START)

  const planned = await $.tool.call({
    tool: 'mcp__super-rex__rex_job_plan',
    orchestrator: 'orchestration-builder 0.8.0',
    breakdown: 'T2 engineer',
    tasks: [{ id: 'T2', role: 'engineer', skills: ['rex-code-tdd'], open_when: [] }],
    roles: [{ role: 'engineer', intelligence: 'high', reliability: 'high', consequence: 'high', verification: 'low' }],
  })

  expect(resultText(planned)).toContain('\nconflict.engineer=budget\n')
  expect(unseen('rex_job_plan', [planned])).toEqual([])
  expect(unlisted('rex_job_plan', [planned])).toEqual([])
})

const TREE_JOB = '0gaq820002'
const TREE_BUILDER = 'b1'

function gitCalls(branch: string): readonly Scripted[] {
  const git = (args: readonly string[], answer: ProcessAnswer = ok()): Scripted => ({ argv: ['git', '-C', ROOT, ...args], answer })
  return [
    ...ORIGIN_PLACES,
    git(['fetch', 'origin', 'main']),
    git(['rev-list', '--count', `origin/main..${branch}`], ok('1\n')),
    git(['merge-base', '--is-ancestor', 'origin/main', branch]),
    git(['diff', '--name-only', `origin/main...${branch}`], ok('src/a.rs\n')),
  ]
}

/** The seeded job with the person's merge answer of yes, and a job of tree t1 whose builder b1 has no merge answer yet. */
function mergeBook(): RexBook {
  const seed = seededBook()
  const own = { ...seed, jobs: seed.jobs.map(job => ({ ...job, merge: { answer: 'yes', source: 'dialog', question: null, policyHash: null, at: START_MS } as const })) }
  const input = {
    builder: TREE_BUILDER,
    tree: 't1',
    origin: 'master',
    request: 'Fix the lexer',
    repo: ROOT,
    base: 'main',
    type: 'fix',
    size: 'small',
    consequence: 'low',
    langs: ['rust'],
    prefs: { duration: null, budget: null, autonomy: null },
    limit: { nano: 10_000_000_000, source: 'default' },
    dependsOn: [],
    mergeAfter: [],
  } as const
  return openJobIn(own, input, TREE_JOB, START_MS).book
}

test('rex_merge answers each key of the shared tools table, merged or waiting on a question', async ($, on) => {
  files(on, {})
  const branch = `rex/${JOB}`
  const push: readonly Scripted[] = [
    { argv: ['git', '-C', ROOT, 'push', 'origin', `${branch}:refs/heads/main`], answer: ok() },
    { argv: ['git', '-C', ROOT, 'rev-parse', branch], answer: ok('c1\n') },
  ]
  world(on, { seed: plannedAll(mergeBook()), processAnswer: scripted([...gitCalls(branch), ...push, ...gitCalls(`rex/${TREE_JOB}`)]) })
  await $.session.start(START)

  const merged = await $.tool.call({ tool: 'mcp__super-rex__rex_merge' })
  const waiting = await $.tool.call({ tool: 'mcp__super-rex__rex_merge', agentId: TREE_BUILDER })

  expect([resultText(merged).split('\n')[0], resultText(waiting).split('\n')[0]]).toEqual(['merged=yes', 'merged=no'])
  expect(unseen('rex_merge', [merged, waiting])).toEqual([])
})

test('rex_skill answers each key of the shared tools table, with a name and with none', async ($, on) => {
  cache(on, { [TDD_HASH.slice('sha256:'.length)]: TDD_TEXT })
  files(on, { ...SKILL_FILES, 'plugin:skills/rex-deliver/SKILL.md': '# Deliver\n' })
  spawnsKept(on)
  const planned = plannedBook('model-high-effort-high')
  const searched = [{ call: 'c1', request: 'T2', candidates: [houseCard('rex-code-spike', 'B', 0)], continues: false, by: 'decision-maker' as const }]
  const house = library({ 'rex-code-spike/SKILL.md': '# Spike\n' })
  world(on, { seed: { ...planned, jobs: planned.jobs.map(job => ({ ...job, searched })) }, mcpAnswer: house.answer })
  await $.session.start(START)
  await $.agent.spawn(spawnInput({ description: 'engineer', subagentType: 'super-rex:model-high-effort-high', prompt: AUTHOR }))

  const named = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-code-tdd' })
  const changed = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-code-spike', library: 'super-rex' })
  const late = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', agentId: 'a1' })
  house.refuseAll(true)
  const passedBy = await $.tool.call({ tool: 'mcp__super-rex__rex_skill', name: 'rex-deliver' })

  expect(unseen('rex_skill', [named, changed, late, passedBy])).toEqual([])
})
