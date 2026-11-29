// Proves that the library guard tells the mod's own call of the library from a model's: the engine runs the mod's `$.mcp.call` as a `tool.call` of the raw tool with the mod as its origin, and only that call passes inside a job.
// The test kit cannot raise that `tool.call` itself: a test hook may not call `$.tool.call`, and a test plugin's calls carry its own name. So the decision is proved here on its inputs, and the hooks on a model's real call.
import { expect, test } from 'claude-code/testing'

import type { RexBook } from '../types'
import { emptyBook } from './book/events'
import { startRunIn } from './book/runs'
import { ROOT, SESSION, START_MS, world } from './book/kit'
import { files, seededBook } from './tools/act-kit'
import { isRefusedCall, libraryRefusal } from './library-guard'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const ENGINE = { plugin: 'engine', tier: 'core' } as const
const MOD = { plugin: 'super-rex', tier: 'append' } as const
const OTHER = { plugin: 'another-plugin', tier: 'append' } as const

function withDecisionAgent(book: RexBook): RexBook {
  return startRunIn(book, { agentId: 'd1', toolUseId: null, parentAgentId: null, agentType: 'super-rex:model-high-effort-high', description: 'd1', isOwnSpawn: false, task: 'decision-maker' }, START_MS)
}

test('inside an open job, the raw tool call that the engine raises for the mod own $.mcp.call passes, for the builder and for a decision agent', () => {
  const book = withDecisionAgent(seededBook())
  expect([isRefusedCall(book, undefined, MOD, 'super-rex'), isRefusedCall(book, 'd1', MOD, 'super-rex')]).toEqual([false, false])
})

test('inside an open job, a raw tool call of a model, which the engine raises, and one of another plugin are refused', () => {
  const book = withDecisionAgent(seededBook())
  expect([isRefusedCall(book, undefined, ENGINE, 'super-rex'), isRefusedCall(book, 'd1', ENGINE, 'super-rex'), isRefusedCall(book, 'd1', OTHER, 'super-rex')]).toEqual([true, true, true])
})

test('outside a job, and with an inert mod, nothing is refused', () => {
  const noJob: RexBook = { ...emptyBook(), session: SESSION }
  const inert: RexBook = { ...seededBook(), inert: 'no .rex/config.json in the session root' }
  expect([isRefusedCall(noJob, undefined, ENGINE, 'super-rex'), isRefusedCall(inert, undefined, ENGINE, 'super-rex')]).toEqual([false, false])
})

test('a model of a decision agent that calls the raw search tool inside a job is still refused through the hooks', async ($, on) => {
  files(on, {})
  world(on, { seed: withDecisionAgent(seededBook()) })
  await $.session.start(START)

  const refused = await $.tool.call({ tool: 'mcp__plugin_super-rex_library__search', agentId: 'd1', requests: [] })

  expect(refused.deny).toBe(libraryRefusal())
})
