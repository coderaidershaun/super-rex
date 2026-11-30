// Proves that rex_job_plan reads the item forms that rex_assign and overrides record: a language file and a declared file reach the plan and its manifest, a left-out skill does not, and an override reaches the plan of the call that carries it.
import { expect, test } from 'claude-code/testing'

import type { RexDecision } from '../../types'
import { CONFIG_OFF, ROOT, world } from '../book/kit'
import { sharedJson } from '../book/shared'
import { cache, library, LIBRARY_TEXTS } from '../skills/use-kit'
import { callFile, files, ok, scripted } from '../tools/act-kit'
import { worldBook } from './assign-kit'

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const
const OMS = callFile(sharedJson('fixtures/shared/calls/oms.json'))
const PREFS = { duration: null, budget: 'high', autonomy: 'high' } as const
const TEXTS = { ...LIBRARY_TEXTS, 'rex-gap-ts/SKILL.md': '# Gap\n' }
const PLAN = {
  orchestrator: 'lead',
  breakdown: 'T2 engineer',
  tasks: [{ id: 'T2', role: 'engineer', skills: ['rex-code-tdd'], open_when: [] }],
  roles: [{ role: 'engineer', intelligence: 'high', reliability: 'high', consequence: 'high', verification: 'low' }],
}

function recorded(item: string, value: string, source: RexDecision['source'], declaredBy: string | null): RexDecision {
  return { assignmentId: `id-${item}`, subject: 'task:T2', item, value, source, reason: 'placed', tableVersion: null, overlayVersion: null, candidate: null, declaredBy }
}

function seedWith(decisions: readonly RexDecision[]) {
  const book = worldBook()
  return { ...book, jobs: book.jobs.map(job => ({ ...job, prefs: PREFS, decisions })) }
}

test('a sibling file in Open when reaches the plan and its manifest with its file', async ($, on) => {
  cache(on)
  files(on, {})
  const decisions = [
    recorded('skill', 'rex-code-tdd', 'declared', null),
    recorded('language.rex-code-tdd/rust.md', 'rust', 'declared', 'rex-code-tdd'),
    recorded('file.rex-code-tdd/mocking.md', 'a test crosses the file system', 'declared', 'rex-code-tdd'),
    recorded('no.rex-code-spike', 'no', 'override', null),
  ]
  const session = world(on, { config: CONFIG_OFF, seed: seedWith(decisions), processAnswer: scripted([{ argv: OMS.argv, answer: ok(OMS.stdout) }]), mcpAnswer: library(TEXTS).answer })
  await $.session.start(START)

  await $.tool.call({ tool: 'mcp__super-rex__rex_job_plan', ...PLAN })

  const plan = session.book().jobs[0]?.plan
  expect(plan?.tasks).toEqual([
    { id: 'T2', role: 'engineer', skills: ['rex-code-tdd', 'rex-code-tdd/rust.md'], openWhen: [{ skill: 'rex-code-tdd', file: 'mocking.md', when: 'a test crosses the file system', origin: 'declared' }] },
  ])
  expect(plan?.manifest.map(file => `${file.skill}/${file.file}`)).toEqual(['rex-code-tdd/SKILL.md', 'rex-code-tdd/rust.md', 'rex-code-tdd/mocking.md'])
})

test('an override reaches the plan of the call that carries it', async ($, on) => {
  cache(on)
  files(on, {})
  const session = world(on, { config: CONFIG_OFF, seed: seedWith([]), processAnswer: scripted([{ argv: OMS.argv, answer: ok(OMS.stdout) }]), mcpAnswer: library(TEXTS).answer })
  await $.session.start(START)

  await $.tool.call({
    tool: 'mcp__super-rex__rex_job_plan',
    ...PLAN,
    overrides: [
      { subject: 'task:T2', item: 'skill', value: 'rex-code-tdd', reason: 'Not in table: kept from the plan' },
      { subject: 'task:T2', item: 'skill', value: 'rex-gap-ts', reason: 'Not in table: a TypeScript fixture' },
    ],
  })

  expect(session.book().jobs[0]?.plan?.tasks).toEqual([{ id: 'T2', role: 'engineer', skills: ['rex-code-tdd', 'rex-gap-ts'], openWhen: [] }])
})
