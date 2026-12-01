// Proves the fixed manifests of the roles that start before a plan, and a brief part added from another file.
import { expect, test } from 'claude-code/testing'

import { spawnInput } from '../book/kit'
import { seededBook } from '../tools/act-kit'
import { createParts } from '../parts'
import { assembled, OWN_PARTS } from './parts'
import { PROBE_PART, seenContexts } from './probe-part.fixture'
import { fixedManifests } from './manifests'

test('the fixed manifests come from the table of the builder skill', () => {
  const skill = [
    '# Builder',
    '## Fixed manifests',
    '',
    '| Role | Read-first skills |',
    '| --- | --- |',
    '| `decision-maker` | `rex-code-philosophy`, `rex-agent-prompting` |',
    '| decision-challenger | `rex-code-philosophy` |',
    '',
    '## Rules',
    '| skill-writer | `rex-skill-language` |',
  ].join('\n')

  expect([...fixedManifests(skill).entries()]).toEqual([
    ['decision-maker', [{ skill: 'rex-code-philosophy', file: 'SKILL.md' }, { skill: 'rex-agent-prompting', file: 'SKILL.md' }]],
    ['decision-challenger', [{ skill: 'rex-code-philosophy', file: 'SKILL.md' }]],
  ])
})

test('a brief part another module adds is asked with the brief context and stands in its order', () => {
  const parts = createParts()
  for (const part of OWN_PARTS) {
    parts.briefParts.add(part)
  }
  parts.briefParts.add(PROBE_PART)
  const book = seededBook()
  const job = book.jobs[0]
  if (job === undefined) {
    throw new Error('the seeded book holds no job')
  }
  const ctx = { book, job, run: null, spawn: spawnInput({ subagentType: 'general-purpose' }), role: 'engineer', task: 'T2', files: [], outputFile: `${job.repo}/.rex/plans/${job.id}/engineer.md` }

  const brief = assembled(parts.briefParts.entries(), ctx, 'Task: T2')

  expect(brief.split('\n\n').map(piece => piece.slice(0, 12))).toEqual(['Rex-Job: 0ga', 'Task: T2', 'Probe: job 0', 'Shell comman', 'Return: writ'])
  expect(seenContexts.at(-1)).toEqual(ctx)
})
