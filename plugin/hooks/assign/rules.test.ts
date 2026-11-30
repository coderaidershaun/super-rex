// Proves the rule rows and the two files as pure functions: the gap row places the gap skill of each language that is not rust, settle() keeps one placement of each skill, and each file of a form that is not format 2 is refused.
import { expect, test } from 'claude-code/testing'

import { rulePlacements, settle } from './rules'
import type { RulePlaced, TaskFacts } from './rules'
import { parseOverlay, parseTable } from './table'
import { TABLE_TEXT } from './table.fixture'

const CODE: TaskFacts = { id: 'T2', role: 'engineer', writesCode: true, langs: ['rust'] }

function table(text: string = TABLE_TEXT) {
  const read = parseTable(text, 'sha256:t')
  if (!read.ok) {
    throw new Error(read.problem)
  }
  return read.value
}

test('the table holds one rule row, which places the gap skill of each language that is not rust and none for rust alone', () => {
  const rows = table().rows

  expect(rows.map(row => row.id)).toEqual(['gap-skill'])
  expect(rulePlacements(table(), CODE)).toEqual([])
  expect(rulePlacements(table(), { ...CODE, writesCode: false, langs: ['ts'] })).toEqual([])
  expect(rulePlacements(table(), { ...CODE, langs: ['rust', 'ts', 'python'] })).toEqual([
    { skill: 'rex-gap-ts', file: null, place: 'full', when: null, reason: 'gap-skill/language-not-rust: writes code in a language that is not rust', row: 'gap-skill' },
    { skill: 'rex-gap-python', file: null, place: 'full', when: null, reason: 'gap-skill/language-not-rust: writes code in a language that is not rust', row: 'gap-skill' },
  ])
})

test('settle keeps one placement of each skill and file, the one in full first, and moves nothing past a cap', () => {
  const base = { file: null, when: null, reason: 'r', row: 'a' } as const
  const placed: readonly RulePlaced[] = [
    { ...base, skill: 's1', place: 'open-when', when: 'one case' },
    { ...base, skill: 's2', place: 'full' },
    { ...base, skill: 's1', place: 'full', row: 'b' },
    { ...base, skill: 's2', place: 'full', row: 'b' },
    ...Array.from({ length: 8 }, (_, index): RulePlaced => ({ ...base, skill: `t${String(index)}`, place: 'full' })),
  ]

  const settled = settle(placed)

  expect(settled.map(one => [one.skill, one.place, one.row])).toEqual([
    ['s2', 'full', 'a'],
    ['s1', 'full', 'b'],
    ...Array.from({ length: 8 }, (_, index) => [`t${String(index)}`, 'full', 'a']),
  ])
})

test('a table of format 1, a criterion with no rule, and a placement that asks are refused with the problem seen', () => {
  const formatOne = parseTable('{"format": 1, "cap": 6, "rows": []}', 'sha256:t')
  const noRule = parseTable(TABLE_TEXT.replace('"rule": "language-not-rust"', '"rule": null'), 'sha256:t')
  const asks = parseTable(TABLE_TEXT.replace('"placement": "read-first"', '"placement": "ask"'), 'sha256:t')

  expect([formatOne.ok ? '' : formatOne.problem, noRule.ok ? '' : noRule.problem, asks.ok ? '' : asks.problem]).toEqual([
    'table.format must be 2, got 1',
    'table.rows[0].criteria[0].rule must be writes-code, language-not-rust or role:<name>, got null',
    'table.rows[0].placement must be read-first or open-when, got "ask"',
  ])
})

test('an overlay of format 2 gives its adds and removes, one of format 1 is named as the old form, and a broken one gives its problem', () => {
  const good = parseOverlay(
    JSON.stringify({ format: 2, add: [{ skill: 'rex-code-spike', placement: 'open-when', when: 'w', for: 'role:engineer', reason: 'r' }], remove: [{ skill: 'rex-mermaid-diagrams', reason: 'no diagrams' }] }),
    'sha256:o',
  )
  const old = parseOverlay('{"format": 1, "rows": []}', 'sha256:o')
  const noCase = parseOverlay(JSON.stringify({ format: 2, add: [{ skill: 'rex-code-spike', placement: 'open-when', for: 'every-task', reason: 'r' }] }), 'sha256:o')
  const noReason = parseOverlay(JSON.stringify({ format: 2, remove: [{ skill: 'rex-mermaid-diagrams' }] }), 'sha256:o')

  expect(good).toEqual({
    kind: 'overlay',
    overlay: {
      add: [{ skill: 'rex-code-spike', file: null, placement: 'open-when', when: 'w', for: { kind: 'role', role: 'engineer' }, reason: 'r' }],
      remove: [{ skill: 'rex-mermaid-diagrams', reason: 'no diagrams' }],
      overlayVersion: 'sha256:o',
    },
  })
  expect(old).toEqual({ kind: 'format-1' })
  expect([noCase, noReason]).toEqual([
    { kind: 'broken', problem: 'overlay.add[0].when must be the case for open-when, got nothing' },
    { kind: 'broken', problem: 'overlay.remove[0].reason must be text, got nothing' },
  ])
})
