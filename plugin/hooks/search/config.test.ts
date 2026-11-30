// Proves the libraries list of .rex/config.json: each malformed list is refused with one line that names its key and its fix, the tools that read it refuse with that line, and the mod stays on.
import { expect, test } from 'claude-code/testing'

import { parseLibraries } from '../book/config'
import { ROOT, world } from '../book/kit'
import { promptsPass } from '../tools/act-kit'
import { bookWithAgent } from './search-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const FILE = `${ROOT}/.rex/config.json`
const PIN = `sha256:${'61b672d3'.repeat(8)}`
const TEAM = { name: 'team-skills', server: 'team-skills' }
const SERVE = ['rex', 'skills', 'serve', '--name', 'second', '--library', '../second-library']

function problemOf(libraries: unknown): string | null {
  const read = parseLibraries(JSON.stringify({ version: 1, storage: 'off', libraries }), ROOT)
  return read.ok ? null : read.problem
}

test('a config with no libraries key, or an empty list, has no outside library, and a good list gives each library in its order', () => {
  expect(parseLibraries('{ "version": 1, "storage": "off", "skill_cap": 4 }', ROOT)).toEqual({ ok: true, libraries: [] })
  expect(parseLibraries('{ "storage": "off", "libraries": [] }', ROOT)).toEqual({ ok: true, libraries: [] })
  expect(parseLibraries('not json', ROOT)).toEqual({ ok: true, libraries: [] })

  const good = [
    { ...TEAM, follow: true },
    { name: 'second', command: SERVE, follow: true },
    { name: 'reviewed', server: 'plugin:other:skills', pin: PIN },
  ]
  expect(parseLibraries(JSON.stringify({ storage: 'on', libraries: good }), ROOT)).toEqual({
    ok: true,
    libraries: [
      { name: 'team-skills', server: 'team-skills', reach: { kind: 'server', server: 'team-skills' }, place: 'outside', pin: null },
      { name: 'second', server: `command: ${SERVE.join(' ')}`, reach: { kind: 'command', argv: SERVE, cwd: ROOT }, place: 'outside', pin: null },
      { name: 'reviewed', server: 'plugin:other:skills', reach: { kind: 'server', server: 'plugin:other:skills' }, place: 'outside', pin: PIN },
    ],
  })
})

test('each problem of a libraries list is one line that names its key and its fix', () => {
  const followed = { ...TEAM, follow: true }
  expect({
    L2: problemOf('team-skills'),
    L2null: problemOf(null),
    L3: problemOf(['team-skills']),
    L4: problemOf([{ name: 'Team Skills', server: 'team-skills', follow: true }]),
    L4missing: problemOf([{ server: 'team-skills', follow: true }]),
    L5: problemOf([{ name: 'super-rex', server: 'team-skills', follow: true }]),
    L5local: problemOf([{ name: 'local-main', server: 'team-skills', follow: true }]),
    L6: problemOf([followed, followed]),
    L7neither: problemOf([{ name: 'team-skills', follow: true }]),
    L7both: problemOf([{ ...followed, command: SERVE }]),
    L8: problemOf([{ name: 'team-skills', server: 'team skills', follow: true }]),
    L9: problemOf([{ name: 'team-skills', command: ['node', 'server.js'], follow: true }]),
    L10neither: problemOf([TEAM]),
    L10both: problemOf([{ ...followed, pin: PIN }]),
    L11: problemOf([{ ...TEAM, follow: false }]),
    L12: problemOf([{ ...TEAM, pin: 'v2' }]),
    L13: problemOf([{ ...TEAM, pinned: PIN }]),
    L14: problemOf([{ name: 'team-skills', server: 'plugin:super-rex:library', follow: true }]),
  }).toEqual({
    L2: `libraries of ${FILE} must be a list of libraries, got "team-skills"; give a list such as [{"name": "team-skills", "server": "team-skills", "pin": "sha256:<64 hex>"}], or remove the key`,
    L2null: `libraries of ${FILE} must be a list of libraries, got null; give a list such as [{"name": "team-skills", "server": "team-skills", "pin": "sha256:<64 hex>"}], or remove the key`,
    L3: `libraries[0] of ${FILE} must be an object with name, server or command, and follow or pin, got "team-skills"; give each library as such an object`,
    L4: `libraries[0].name of ${FILE} must be a name of a-z, 0-9 and -, at most 40 characters, got "Team Skills"; give a name such as team-skills`,
    L4missing: `libraries[0].name of ${FILE} must be a name of a-z, 0-9 and -, at most 40 characters, got nothing; give a name such as team-skills`,
    L5: `libraries[0].name of ${FILE} names a library that is searched always, got "super-rex"; remove the entry: super-rex, super-rex-* and local-* are the plugin's own library and the local folders`,
    L5local: `libraries[0].name of ${FILE} names a library that is searched always, got "local-main"; remove the entry: super-rex, super-rex-* and local-* are the plugin's own library and the local folders`,
    L6: `libraries[1].name of ${FILE} repeats the name of libraries[0], got "team-skills"; give each library its own name`,
    L7neither: `libraries[0] of ${FILE} must have one of server and command, got neither; give server for an MCP server that Claude Code runs, or command for rex skills serve`,
    L7both: `libraries[0] of ${FILE} must have one of server and command, got both; give server for an MCP server that Claude Code runs, or command for rex skills serve`,
    L8: `libraries[0].server of ${FILE} must be a server name of letters, digits, _ and - as /mcp lists it, or plugin:<plugin>:<server>, got "team skills"; give the server's name as /mcp lists it`,
    L9: `libraries[0].command of ${FILE} must be a list of text that starts with "rex", "skills", "serve", got ["node","server.js"]; give the argv of rex skills serve --name <name> --library <folder>, or reach another server with server`,
    L10neither: `libraries[0] of ${FILE} must have one of follow and pin, got neither; give pin with the version that rex_job_open answers as library.team-skills=, or follow: true for a library you trust as your own`,
    L10both: `libraries[0] of ${FILE} must have one of follow and pin, got both; give pin with the version that rex_job_open answers as library.team-skills=, or follow: true for a library you trust as your own`,
    L11: `libraries[0].follow of ${FILE} must be true, got false; give pin with a version, or set follow to true`,
    L12: `libraries[0].pin of ${FILE} must be sha256: and 64 lower-case hex digits, got "v2"; set it to the version that rex_job_open answers as library.team-skills=`,
    L13: `libraries[0] of ${FILE} has a key that a library does not take, got "pinned"; a library takes name, server, command, follow and pin`,
    L14: `libraries[0].server of ${FILE} is the plugin's own library, got "plugin:super-rex:library"; remove the entry: super-rex is searched always`,
  })
})

test('only the first problem of a list is named, a value seen is cut to 80 characters, and an upper-case pin is refused', () => {
  const long = 'x'.repeat(200)
  expect(problemOf([{ ...TEAM, follow: true }, 'second', { name: 'Third' }])).toBe(`libraries[1] of ${FILE} must be an object with name, server or command, and follow or pin, got "second"; give each library as such an object`)
  expect(problemOf(long)).toBe(`libraries of ${FILE} must be a list of libraries, got ${JSON.stringify(long).slice(0, 80)}; give a list such as [{"name": "team-skills", "server": "team-skills", "pin": "sha256:<64 hex>"}], or remove the key`)
  expect(problemOf([{ ...TEAM, pin: PIN.toUpperCase() }])).toContain('libraries[0].pin of')
})

const BAD_LIST = '{"version": 1, "storage": "off", "jobs_from_sdk": true, "libraries": [{"name": "team-skills", "server": "team-skills"}]}'
const L10 = `libraries[0] of ${FILE} must have one of follow and pin, got neither; give pin with the version that rex_job_open answers as library.team-skills=, or follow: true for a library you trust as your own`
const JOB_START = { text: '/super-rex:orchestration-builder Fix the parser', command: { name: 'super-rex:orchestration-builder', args: 'Fix the parser' }, origin: { kind: 'composer' }, wait: false } as const
const RESTATED = { isAnswered: true, text: 'Goal: fix the parser.', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as const

test('a malformed libraries list refuses each library tool with one line that names the key and the fix, and leaves the mod on', async ($, on) => {
  const session = world(on, { config: BAD_LIST, seed: bookWithAgent('d1', 'decision-maker', 'off') })
  await $.session.start(START)

  const searched = await $.tool.call({ tool: 'mcp__super-rex__rex_skill_search', agentId: 'd1', requests: [{ id: 'T1', activity: 'build' }] })
  const terms = await $.tool.call({ tool: 'mcp__super-rex__rex_skill_search', agentId: 'd1', vocabulary: true })
  const status = await $.tool.call({ tool: 'mcp__super-rex__rex_status' })

  expect(searched.deny).toBe(`rex_skill_search: ${L10}`)
  expect(terms.deny).toBe(`rex_skill_search: ${L10}`)
  expect(session.book().inert).toBeNull()
  expect(status.deny).toBeUndefined()
  expect(session.mcpCalls).toEqual([])
  expect(session.calls).toEqual([])
})

test('with a malformed libraries list rex_job_open opens no job and makes no worktree, and the mod stays on', async ($, on) => {
  promptsPass(on)
  const session = world(on, { config: BAD_LIST, modelAnswer: () => RESTATED })
  await $.session.start(START)
  await $.prompt.submit(JOB_START)

  const opened = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })
  const status = await $.tool.call({ tool: 'mcp__super-rex__rex_status' })

  expect(opened.deny).toBe(`rex_job_open: ${L10}`)
  expect(session.book().inert).toBeNull()
  expect(session.book().jobs).toEqual([])
  expect(status.result).toBe('job=none\n')
  expect(session.mcpCalls).toEqual([])
  expect(session.calls).toEqual([])
})
