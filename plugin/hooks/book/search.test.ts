// Proves that the name of a search call stays unique in its job across sessions: a job that a resume puts back with no count of its searches still gets a new name.
import { expect, test } from 'claude-code/testing'

import { JOB, seededBook } from '../tools/act-kit'
import { START_MS } from './kit'
import { searchRecordIn } from './search'
import type { SearchRecord } from './search'

const RECORD: SearchRecord = { limit: 10, cursor: null, libraries: [], requests: [], by: 'builder', cards: [] }

test('a call is named search-<n>-<random part>, so a resumed job that counts from 1 again names a new call', () => {
  const first = searchRecordIn(seededBook(), JOB, 'b1', RECORD, START_MS, '0a1b2c3d')
  const resumed = searchRecordIn(seededBook(), JOB, 'b2', RECORD, START_MS, '9f8e7d6c')
  const next = searchRecordIn(first.book, JOB, 'b1', RECORD, START_MS, '11112222')

  expect([first.call, resumed.call, next.call]).toEqual(['search-1-0a1b2c3d', 'search-1-9f8e7d6c', 'search-2-11112222'])
})
