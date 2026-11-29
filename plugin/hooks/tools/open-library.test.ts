// Proves the library lines of rex_job_open: the version that head answers, the last known version with library_stale when a library is dead or slow, the versions an existing job recorded, and one job.library event for each library.
import { expect, test } from 'claude-code/testing'

import type { RexBook } from '../../types'
import { closeJobIn } from '../book/jobs'
import { sharedJson } from '../book/shared'
import { CONFIG_OFF, CONFIG_ON, LIBRARY_HEAD, LIBRARY_SERVER, ROOT, world } from '../book/kit'
import type { McpCall } from '../book/kit'
import { events } from '../search/search-kit'
import { callFile, EXISTING_CALLS, files, JOB, ok, OPEN_CALLS, promptsPass, resultText, scripted, seededBook } from './act-kit'
import type { Scripted } from './act-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const RESTATED = { isAnswered: true, text: 'Goal: fix the parser.', usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } as const
const JOB_START = { text: '/super-rex:orchestration-builder Fix the parser', command: { name: 'super-rex:orchestration-builder', args: 'Fix the parser' }, origin: { kind: 'composer' }, wait: false } as const
const OLD_VERSION = 'sha256:1111111111111111111111111111111111111111111111111111111111111111'
/** The call and answer of `rex skills last-version`, from the call file that the Rust tests also pin. */
const LAST_VERSION_CALL = callFile(sharedJson('fixtures/shared/calls/skills-last-version.json'))
const STORE_VERSION = LAST_VERSION_CALL.stdout.split('\n').find(line => line.startsWith('version='))?.slice('version='.length) ?? ''
const LAST_VERSION: Scripted = { argv: LAST_VERSION_CALL.argv, answer: ok(LAST_VERSION_CALL.stdout) }

/** The library lines of an answer: every line from the first `library` line on. */
function libraryPart(result: unknown): readonly string[] {
  const lines = resultText(result).split('\n').filter(line => line !== '')
  const first = lines.findIndex(line => line.startsWith('library'))
  return first === -1 ? [] : lines.slice(first)
}

function dead(call: McpCall): { readonly reject: string } {
  return { reject: `MCP server ${call.server} is not connected` }
}

test('rex_job_open answers the version that head gives, with no stale line, and queues one job.library event', async ($, on) => {
  files(on, {})
  promptsPass(on)
  const session = world(on, { config: CONFIG_ON, processAnswer: scripted(OPEN_CALLS), modelAnswer: () => RESTATED })
  await $.session.start(START)
  await $.prompt.submit(JOB_START)

  const opened = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })

  expect(libraryPart(opened)).toEqual([`library.super-rex=${LIBRARY_HEAD.version}`])
  expect(session.mcpCalls).toEqual([{ server: LIBRARY_SERVER, tool: 'head', args: {} }])
  const job = session.book().jobs[0]?.id ?? ''
  expect(events(session, 'job.library').map(event => [event.job, event.agent, event.data])).toEqual([
    [job, 'main', { library: 'super-rex', server: LIBRARY_SERVER, version: LIBRARY_HEAD.version, stale: false, reason: null }],
  ])
})

test('with a dead library the job still opens, with the last version the store recorded and library_stale', async ($, on) => {
  files(on, {})
  promptsPass(on)
  const steps = [...OPEN_CALLS.slice(0, -1), LAST_VERSION, ...OPEN_CALLS.slice(-1)]
  const session = world(on, { config: CONFIG_ON, processAnswer: scripted(steps), modelAnswer: () => RESTATED, mcpAnswer: dead, connectAnswer: () => ({ isConnected: false, reason: 'failed', message: 'the server did not connect' }) })
  await $.session.start(START)
  await $.prompt.submit(JOB_START)

  const opened = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })

  expect(opened.deny).toBeUndefined()
  expect(STORE_VERSION).toMatch(/^sha256:[0-9a-f]{64}$/)
  expect(libraryPart(opened)).toEqual([`library.super-rex=${STORE_VERSION}`, 'library_stale=yes', 'library_stale.super-rex=failed'])
  expect(events(session, 'job.library').map(event => event.data)).toEqual([{ library: 'super-rex', server: LIBRARY_SERVER, version: STORE_VERSION, stale: true, reason: 'failed' }])
})

test('with a head that does not answer in 10 seconds, the library is stale for timeout, and with storage off no store is asked', async ($, on) => {
  files(on, {})
  promptsPass(on)
  const late = async (): Promise<{ readonly reject: string }> => {
    await session.clock.sleep(60_000)
    return { reject: 'too late' }
  }
  const session = world(on, { config: CONFIG_OFF, processAnswer: scripted(OPEN_CALLS), modelAnswer: () => RESTATED, mcpAnswer: late })
  await $.session.start(START)
  await $.prompt.submit(JOB_START)

  const pending = $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })
  await session.clock.advance(10_000)
  const opened = await pending

  expect(libraryPart(opened)).toEqual(['library.super-rex=none', 'library_stale=yes', 'library_stale.super-rex=timeout'])
  expect(session.calls.map(call => call.argv.slice(0, 3))).toEqual(OPEN_CALLS.map(call => call.argv.slice(0, 3)))
  await session.clock.advance(60_000)
})

test('a second open answers the versions recorded at the first, and asks no library again', async ($, on) => {
  files(on, {})
  promptsPass(on)
  const session = world(on, { config: CONFIG_OFF, processAnswer: scripted([...OPEN_CALLS, ...EXISTING_CALLS]), modelAnswer: () => RESTATED })
  await $.session.start(START)
  await $.prompt.submit(JOB_START)

  await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })
  const again = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })

  expect(resultText(again)).toContain('existing=yes\n')
  expect(libraryPart(again)).toEqual([`library.super-rex=${LIBRARY_HEAD.version}`])
  expect(session.mcpCalls.length).toBe(1)
})

/** A session whose earlier job, now closed, recorded the library at an old version. */
function bookWithClosedJob(): RexBook {
  const seed = seededBook({ storage: 'on' })
  const withVersion = { ...seed, jobs: seed.jobs.map(job => ({ ...job, libraries: [{ library: 'super-rex', server: LIBRARY_SERVER, version: OLD_VERSION, stale: false, reason: null }] })) }
  return closeJobIn(withVersion, JOB, { status: 'cancelled', outcome: 'stopped', deliveries: [] }, 1)
}

test('a dead library takes the version an earlier job of this session recorded, and the store is not asked', async ($, on) => {
  files(on, {})
  promptsPass(on)
  const session = world(on, { config: CONFIG_ON, seed: bookWithClosedJob(), processAnswer: scripted(OPEN_CALLS), modelAnswer: () => RESTATED, mcpAnswer: dead, connectAnswer: () => ({ isConnected: false, reason: 'disabled', message: 'turned off' }) })
  await $.session.start(START)
  await $.prompt.submit(JOB_START)
  const second = await $.tool.call({ tool: 'mcp__super-rex__rex_job_open', request: 'Fix the parser' })

  expect(libraryPart(second)).toEqual([`library.super-rex=${OLD_VERSION}`, 'library_stale=yes', 'library_stale.super-rex=disabled'])
  expect(session.calls.filter(call => call.argv[1] === 'skills')).toEqual([])
})
