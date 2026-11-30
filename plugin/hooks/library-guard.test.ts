// Proves the library guard: an agent of an open job is refused the raw tools of the plugin's skill library and of each library server of the config, and told to use the mod's tools, while a session with no open job and the mod's own call of a library server pass.
import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { RexBook } from '../types'
import { emptyBook } from './book/events'
import { closeJobIn } from './book/jobs'
import { startRunIn } from './book/runs'
import { ROOT, SESSION, START_MS, world } from './book/kit'
import { files, JOB, scripted, seededBook } from './tools/act-kit'
import { CONFIGURED_GUARD_CHECK, isRefusedCall, LIBRARY_GUARD_CHECKS, LIBRARY_TOOLS, libraryRefusal } from './library-guard'
import { bookWithAgent, lsFiles, repoFiles } from './search/search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const

const REFUSAL = [
  'rex library guard: an agent of a job must not call the raw tools of the skill library.',
  'Use the tools of the mod, so that the mod records each use of the library.',
  'To read a skill file, call rex_skill with the name of the skill.',
  'Add the name of the file when it is not SKILL.md.',
  'To search the library, call rex_skill_search, which the builder and the decision agents of a job may call.',
  'Any other agent of a job uses the skills that its brief names, and names a skill it lacks in its output.',
].join(' ')

const RAW_TOOLS = ['mcp__plugin_super-rex_library__head', 'mcp__plugin_super-rex_library__search', 'mcp__plugin_super-rex_library__get'] as const

/** The engine below every plugin: it runs each tool call that reaches it and answers each call of an MCP server. */
function engine(on: On): { readonly ran: string[]; readonly served: string[] } {
  const ran: string[] = []
  const served: string[] = []
  on('mcp.call', (_$, e) => {
    served.push(`${e.server} ${e.tool}`)
    return { value: { content: [{ type: 'text', text: `served ${e.tool}` }], isError: false } }
  })
  on('tool.call', (_$, e) => {
    ran.push(e.tool)
    return { result: `ran ${e.tool}` }
  })
  return { ran, served }
}

function withRun(book: RexBook, agentId: string, parentAgentId: string | null): RexBook {
  return startRunIn(book, { agentId, toolUseId: null, parentAgentId, agentType: 'super-rex:model-high-effort-high', description: agentId, isOwnSpawn: false }, START_MS)
}

/** Each kind of agent of an open job: the builder as the main loop, a sub-agent of it, a builder that a master started, and a sub-agent of that builder. */
const JOB_AGENTS: readonly { readonly name: string; readonly seed: RexBook; readonly agentId: string | undefined }[] = [
  { name: 'the builder as the main loop', seed: seededBook(), agentId: undefined },
  { name: 'a sub-agent of the main loop builder', seed: withRun(seededBook(), 'w1', null), agentId: 'w1' },
  { name: 'a builder that runs as an agent', seed: seededBook({ builder: 'b1' }), agentId: 'b1' },
  { name: 'a sub-agent of a builder that runs as an agent', seed: withRun(withRun(seededBook({ builder: 'b1' }), 'b1', null), 'w2', 'b1'), agentId: 'w2' },
]

test('the guard names the three raw tools of the library server, each a check that fails closed', () => {
  expect([...LIBRARY_TOOLS]).toEqual([...RAW_TOOLS])
  expect(LIBRARY_GUARD_CHECKS).toEqual([
    { name: 'library-guard-head', site: { kind: 'tool', tool: 'mcp__plugin_super-rex_library__head' }, failure: 'closed' },
    { name: 'library-guard-search', site: { kind: 'tool', tool: 'mcp__plugin_super-rex_library__search' }, failure: 'closed' },
    { name: 'library-guard-get', site: { kind: 'tool', tool: 'mcp__plugin_super-rex_library__get' }, failure: 'closed' },
  ])
  expect(libraryRefusal()).toBe(REFUSAL)
})

for (const agent of JOB_AGENTS) {
  test(`each raw library tool is refused to ${agent.name} of an open job, with the refusal text`, async ($, on) => {
    files(on, {})
    const { ran } = engine(on)
    world(on, { seed: agent.seed })
    await $.session.start(START)

    const answers = []
    for (const tool of RAW_TOOLS) {
      answers.push(await $.tool.call({ tool, name: 'rex-code-tdd', ...(agent.agentId === undefined ? {} : { agentId: agent.agentId }) }))
    }

    expect(answers.map(answer => answer.deny)).toEqual([REFUSAL, REFUSAL, REFUSAL])
    expect(ran).toEqual([])
  })
}

test('in a session with no open job, each raw library tool reaches the server, from the main loop and from an agent', async ($, on) => {
  files(on, {})
  const { ran } = engine(on)
  const noJob: RexBook = withRun({ ...emptyBook(), session: SESSION }, 'w1', null)
  world(on, { seed: noJob })
  await $.session.start(START)

  const answers = []
  for (const tool of RAW_TOOLS) {
    answers.push(await $.tool.call({ tool }))
    answers.push(await $.tool.call({ tool, agentId: 'w1' }))
  }

  expect(answers.map(answer => answer.deny)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined])
  expect(ran).toEqual(RAW_TOOLS.flatMap(tool => [tool, tool]))
})

test('after the job closed, its builder and its sub-agent reach the raw library tools again', async ($, on) => {
  files(on, {})
  const { ran } = engine(on)
  const closed = closeJobIn(withRun(seededBook(), 'w1', null), JOB, { status: 'cancelled', outcome: 'cancelled by the person', deliveries: [] }, START_MS)
  world(on, { seed: closed })
  await $.session.start(START)

  const fromMain = await $.tool.call({ tool: 'mcp__plugin_super-rex_library__get', name: 'rex-code-tdd' })
  const fromAgent = await $.tool.call({ tool: 'mcp__plugin_super-rex_library__get', name: 'rex-code-tdd', agentId: 'w1' })

  expect([fromMain.deny, fromAgent.deny]).toEqual([undefined, undefined])
  expect(ran).toEqual(['mcp__plugin_super-rex_library__get', 'mcp__plugin_super-rex_library__get'])
})

/** A mod tool that reads the library through `$.mcp.call`, as the mod's own library tools do. The test kit lets only a plugin's hooks module make that call. */
const READER = {
  name: 'library-reader',
  register(on: On): void {
    on('tool.call', { tool: 'mcp__probe__read_library' }, async ($, e) => {
      const answers: string[] = []
      for (const tool of ['head', 'search', 'get']) {
        const answer = await $.mcp.call('plugin:super-rex:library', tool, { name: 'rex-code-tdd' })
        answers.push(answer.content.map(block => (block.type === 'text' ? block.text : '')).join(''))
      }
      return { result: `${e.agentId ?? 'main'}: ${answers.join(', ')}` }
    })
  },
}

test('the guard sits on tool.call only: a $.mcp.call to the library server passes while a job is open, made inside a tool call of an agent of that job', { plugins: [READER] }, async ($, on) => {
  files(on, {})
  const { served } = engine(on)
  world(on, { seed: withRun(seededBook(), 'w1', null) })
  await $.session.start(START)

  const refusedRaw = await $.tool.call({ tool: 'mcp__plugin_super-rex_library__get', agentId: 'w1' })
  const viaMod = await $.tool.call({ tool: 'mcp__probe__read_library', agentId: 'w1' })

  expect(refusedRaw.deny).toBe(REFUSAL)
  expect(viaMod.deny).toBeUndefined()
  expect(viaMod.result).toBe('w1: served head, served search, served get')
  expect(served).toEqual(['plugin:super-rex:library head', 'plugin:super-rex:library search', 'plugin:super-rex:library get'])
})

test('when the guard cannot read the book, it refuses the raw library tool and still names rex_skill', async ($, on) => {
  files(on, {})
  const { ran } = engine(on)
  const session = world(on, { seed: { ...emptyBook(), session: SESSION } })
  await $.session.start(START)

  session.failNextBookRead()
  const refused = await $.tool.call({ tool: 'mcp__plugin_super-rex_library__search', query: 'tests' })

  expect(refused.deny).toBe(`rex library guard: the check of mcp__plugin_super-rex_library__search failed (HooksError: super-rex: $.state.get: the book could not be read), so the call is refused. ${REFUSAL.replace('rex library guard: a', 'A')}`)
  expect(ran).toEqual([])
})

const TEAM = { name: 'team', server: 'team-skills', follow: true }
const OTHER_PLUGIN = { name: 'vendor', server: 'plugin:vendor-kit:skills', follow: true }
const BY_COMMAND = { name: 'second', command: ['rex', 'skills', 'serve', '--name', 'second', '--library', '../second'], follow: true }

function configWith(libraries: unknown): string {
  return JSON.stringify({ version: 1, storage: 'off', jobs_from_sdk: true, libraries })
}

/** Answers the read of the config from `text()`, so a test can change the file while its session runs. Register it before `world`. */
function configFile(on: On, text: () => string): void {
  on('fs.read', { path: `${ROOT}/.rex/config.json` }, () => ({ value: text() }))
}

test("a model's call of a configured library server's raw tool inside a job is refused, another server's tool passes, and the mod's own call passes", async ($, on) => {
  let config = configWith([TEAM, OTHER_PLUGIN, BY_COMMAND])
  configFile(on, () => config)
  files(on, {})
  repoFiles(on)
  const { ran, served } = engine(on)
  const book = bookWithAgent('d1', 'decision-maker', 'off')
  world(on, { config, seed: book, processAnswer: scripted([lsFiles()]) })
  await $.session.start(START)

  // A: the raw tools of each server of the list, as an agent would call them.
  const refused = []
  for (const tool of ['mcp__team-skills__head', 'mcp__team-skills__search', 'mcp__team-skills__get', 'mcp__plugin_vendor-kit_skills__get'] as const) {
    refused.push(await $.tool.call({ tool, agentId: 'd1' }))
  }
  const fromBuilder = await $.tool.call({ tool: 'mcp__team-skills__get' })
  // B: a server that is no library, and a name that only starts like a library's.
  const other = await $.tool.call({ tool: 'mcp__other__search', agentId: 'd1' })
  const longer = await $.tool.call({ tool: 'mcp__team-skills-two__head', agentId: 'd1' })
  const unnamed = await $.tool.call({ tool: 'mcp__second__head', agentId: 'd1' })
  // D: the mod's own call, which the engine raises with the mod as its origin, and the search an agent makes through the mod.
  const ownCall = isRefusedCall(book, 'd1', { plugin: 'super-rex', tier: 'append' }, 'super-rex')
  const searched = await $.tool.call({ tool: 'mcp__super-rex__rex_skill_search', agentId: 'd1', requests: [{ id: 'T1', activity: 'build' }] })
  // C: a list the mod cannot read names no server, so every such call is refused.
  config = configWith('x')
  const unknown = await $.tool.call({ tool: 'mcp__other__search', agentId: 'd1' })

  expect(refused.map(answer => answer.deny)).toEqual([REFUSAL, REFUSAL, REFUSAL, REFUSAL])
  expect(fromBuilder.deny).toBe(REFUSAL)
  expect([other.deny, longer.deny, unnamed.deny]).toEqual([undefined, undefined, undefined])
  expect(ownCall).toBe(false)
  expect(searched.deny).toBeUndefined()
  expect(served.filter(call => call.startsWith('team-skills ')).sort()).toEqual(['team-skills head', 'team-skills search'])
  expect(unknown.deny).toBe(
    `rex library guard: the check of mcp__other__search failed (libraries of ${ROOT}/.rex/config.json must be a list of libraries, got "x"; give a list such as [{"name": "team-skills", "server": "team-skills", "pin": "sha256:<64 hex>"}], or remove the key), so the call is refused. ${REFUSAL.replace('rex library guard: a', 'A')}`,
  )
  expect(ran).toEqual(['mcp__other__search', 'mcp__team-skills-two__head', 'mcp__second__head'])
})

test("with no open job, a configured library server's raw tool reaches the server, and the config is not read", async ($, on) => {
  let reads = 0
  configFile(on, () => {
    reads += 1
    return configWith([TEAM])
  })
  files(on, {})
  const { ran } = engine(on)
  world(on, { config: configWith([TEAM]), seed: withRun({ ...emptyBook(), session: SESSION }, 'w1', null) })
  await $.session.start(START)
  const readsAtStart = reads

  const fromMain = await $.tool.call({ tool: 'mcp__team-skills__head' })
  const fromAgent = await $.tool.call({ tool: 'mcp__team-skills__search', agentId: 'w1' })

  expect([fromMain.deny, fromAgent.deny]).toEqual([undefined, undefined])
  expect(ran).toEqual(['mcp__team-skills__head', 'mcp__team-skills__search'])
  expect(reads).toBe(readsAtStart)
})

test('the guard names one more check for the library servers of the config, which fails closed', () => {
  expect(CONFIGURED_GUARD_CHECK).toEqual({ name: 'library-guard-configured', site: { kind: 'tool', tool: 'mcp__<configured library server>__head|search|get' }, failure: 'closed' })
})

test('a config that stops parsing while the session runs refuses the raw tools of a library server and the library tools with one line, and leaves the mod on', async ($, on) => {
  let config = configWith([TEAM])
  configFile(on, () => config)
  files(on, {})
  const { ran } = engine(on)
  const session = world(on, { config, seed: bookWithAgent('d1', 'decision-maker', 'off') })
  await $.session.start(START)

  config = JSON.stringify({ version: 1, storage: 'maybe', libraries: [TEAM] })
  const problem = `${ROOT}/.rex/config.json cannot be read as a config, got storage must be "on" or "off", got "maybe"; correct it`
  const raw = await $.tool.call({ tool: 'mcp__team-skills__get', agentId: 'd1' })
  const searched = await $.tool.call({ tool: 'mcp__super-rex__rex_skill_search', agentId: 'd1', requests: [{ id: 'T1', activity: 'build' }] })
  config = '{ "version": 1, "storage": "off", "libraries": ['
  const cut = await $.tool.call({ tool: 'mcp__team-skills__get', agentId: 'd1' })
  const status = await $.tool.call({ tool: 'mcp__super-rex__rex_status' })

  expect(raw.deny).toBe(`rex library guard: the check of mcp__team-skills__get failed (${problem}), so the call is refused. ${REFUSAL.replace('rex library guard: a', 'A')}`)
  expect(searched.deny).toBe(`rex_skill_search: ${problem}`)
  expect(String(cut.deny)).toMatch(/^rex library guard: the check of mcp__team-skills__get failed \(\/home\/person\/repo\/\.rex\/config\.json cannot be read as a config, got .+; correct it\), so the call is refused\. /)
  expect(ran).toEqual([])
  expect(session.mcpCalls).toEqual([])
  expect(session.book().inert).toBeNull()
  expect(status.deny).toBeUndefined()
})

test('a library server that the job recorded when it opened stays refused when the config file goes missing or no longer names it, while the job is open', async ($, on) => {
  let config: string | null = configWith([TEAM])
  on('fs.exists', { path: `${ROOT}/.rex/config.json` }, () => ({ value: config !== null }))
  configFile(on, () => config ?? '')
  files(on, {})
  const { ran } = engine(on)
  const seed = bookWithAgent('d1', 'decision-maker', 'off')
  const recorded = [
    { library: 'super-rex', server: 'plugin:super-rex:library', version: 'sha256:house', stale: false, reason: null },
    { library: 'team', server: 'team-skills', version: 'sha256:team', stale: false, reason: null },
    { library: 'second', server: 'command: rex skills serve --name second --library ../second', version: 'sha256:second', stale: false, reason: null },
    { library: 'local-main', server: `folder: ${ROOT}/.rex/skills`, version: 'sha256:local', stale: false, reason: null },
  ]
  const session = world(on, { config: configWith([TEAM]), seed: { ...seed, jobs: seed.jobs.map(job => ({ ...job, libraries: recorded })) } })
  await $.session.start(START)

  const before = await $.tool.call({ tool: 'mcp__team-skills__get', agentId: 'd1' })
  config = null
  const missing = await $.tool.call({ tool: 'mcp__team-skills__get', agentId: 'd1' })
  const otherWhileMissing = await $.tool.call({ tool: 'mcp__other__get', agentId: 'd1' })
  config = configWith([])
  const dropped = await $.tool.call({ tool: 'mcp__team-skills__search', agentId: 'd1' })
  const notATool = await $.tool.call({ tool: 'mcp__command__rex_skills_serve_--name_second_--library_.._second__head', agentId: 'd1' })

  expect([before.deny, missing.deny, dropped.deny]).toEqual([REFUSAL, REFUSAL, REFUSAL])
  expect([otherWhileMissing.deny, notATool.deny]).toEqual([undefined, undefined])
  expect(ran).toEqual(['mcp__other__get', 'mcp__command__rex_skills_serve_--name_second_--library_.._second__head'])
  expect(session.book().inert).toBeNull()
})
