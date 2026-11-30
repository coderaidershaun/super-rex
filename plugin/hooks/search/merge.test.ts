// Proves the merge of library pages and the cursor as pure functions: the order, the limit, a malformed item, the gaps of a need, and a cursor that reads back as it was written.
import { expect, test } from 'claude-code/testing'

import { decodeCursor, encodeCursor } from './cursor'
import { mergePage } from './merge'
import type { Fetched, Item } from './merge'

function page(library: string, items: readonly Item[], extra: Partial<Fetched['result']> = {}): Fetched {
  return { library, place: { cursor: null, skip: 0 }, result: { items, more: 0, cursor: null, gaps: [], unrecognised: [], dropped: [], isOverBudget: false, ...extra } }
}

test('items come in the order tier, library, rank, and the page stops at the limit with the rest counted in more', () => {
  const merged = mergePage(
    [
      page('house', [{ skill: 'b', tier: 'B' }, { skill: 'c', tier: 'C' }]),
      page('pool', [{ skill: 'a', tier: 'A' }, { skill: 'd', tier: 'B' }]),
    ],
    3,
  )
  expect(merged.shown.map(one => `${one.library}:${one.skill}`)).toEqual(['pool:a', 'house:b', 'pool:d'])
  expect(merged.more).toBe(1)
  expect(merged.places).toEqual({ house: { cursor: null, skip: 1 } })
})

test('an item with no tier A, B or C or no skill name is dropped with its reason and never shown', () => {
  const merged = mergePage([page('pool', [{ skill: 'Bad Name', tier: 'A' }, { skill: 'ok', tier: 'Z' }, { skill: 'fine', tier: 'C' }])], 10)
  expect(merged.shown.map(one => one.skill)).toEqual(['fine'])
  expect(merged.dropped.map(one => [one.skill, one.rawSkill])).toEqual([
    ['', 'Bad Name'],
    ['ok', null],
  ])
})

test('a gap of a need stays only when every library reports it; a gap of a skill always stays', () => {
  const merged = mergePage(
    [
      page('house', [], { gaps: [{ need: 'touches:threads', reason: 'no skill claims it' }, { need: 'must_have:latency', skill: 'rex-code-latency', reason: 'scope' }] }),
      page('pool', [], { gaps: [{ need: 'touches:threads', reason: 'none here' }, { need: 'artefacts:diagram', reason: 'none here' }] }),
    ],
    10,
  )
  expect(merged.gaps.map(one => [one.library, one.gap['need']])).toEqual([
    ['house', 'touches:threads'],
    ['house', 'must_have:latency'],
  ])
})

test('a cursor reads back as it was written, and anything else reads as no cursor', () => {
  const places = { house: { cursor: 'c1.3.x.y', skip: 0 }, pool: { cursor: null, skip: 2 } }
  const seen = ['0123456789ab']
  const text = encodeCursor('T1', places, seen)
  expect(JSON.parse(atob(text))).toEqual({ v: 2, requests: { T1: { libraries: { house: 'c1.3.x.y', pool: null }, skip: { house: 0, pool: 2 }, seen } } })
  expect(decodeCursor(text)).toEqual({ T1: { places, seen } })
  const versionOne = btoa('{"v":1,"requests":{"T1":{"libraries":{"a":null},"skip":{}}}}')
  const badSeen = btoa('{"v":2,"requests":{"T1":{"libraries":{"a":null},"skip":{},"seen":["xyz"]}}}')
  expect([decodeCursor('nonsense'), decodeCursor(btoa('{"v":2,"requests":{}}')), decodeCursor(btoa('{"v":2,"requests":{"T1":{"libraries":{"a":1},"skip":{},"seen":[]}}}')), decodeCursor(versionOne), decodeCursor(badSeen)]).toEqual([null, null, null, null, null])
})

test('a library that answers out of tier order loses no item and shows none twice over pages of one', () => {
  const house = [{ skill: 'h1', tier: 'A' }]
  const pool = [{ skill: 'p1', tier: 'C' }, { skill: 'p2', tier: 'A' }]
  const shown: string[] = []
  let places: { readonly [library: string]: { readonly cursor: string | null; readonly skip: number } } = { house: { cursor: null, skip: 0 }, pool: { cursor: null, skip: 0 } }
  for (let round = 0; round < 5 && Object.keys(places).length > 0; round += 1) {
    const fetched = Object.entries(places).map(([library, place]) => ({ ...page(library, library === 'house' ? house : pool), place }))
    const merged = mergePage(fetched, 1)
    shown.push(...merged.shown.map(one => one.skill))
    places = merged.places
  }
  expect(shown).toEqual(['h1', 'p2', 'p1'])
})

test('two items with no skill name of one library give one dropped row, so the record keeps one row for each skill and library', () => {
  const merged = mergePage([page('pool', [{ tier: 'B' }, { tier: 'C' }, { skill: 'ok-skill', tier: 'A' }])], 10)
  expect(merged.shown.map(one => one.skill)).toEqual(['ok-skill'])
  expect(merged.dropped.map(one => [one.skill, one.library])).toEqual([['', 'pool']])
})
