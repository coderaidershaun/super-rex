// Proves that the name of a search call stays unique in its job across sessions, and that the book keeps a library's pin and skipped folders while its event carries neither.
import { expect, test } from 'claude-code/testing'

import { JOB, seededBook } from '../tools/act-kit'
import { START_MS } from './kit'
import { jobLibrariesIn, searchRecordIn } from './search'
import type { SearchRecord } from './search'

const RECORD: SearchRecord = { limit: 10, cursor: null, libraries: [], requests: [], by: 'builder', cards: [] }

test('a call is named search-<n>-<random part>, so a resumed job that counts from 1 again names a new call', () => {
  const first = searchRecordIn(seededBook(), JOB, 'b1', RECORD, START_MS, '0a1b2c3d')
  const resumed = searchRecordIn(seededBook(), JOB, 'b2', RECORD, START_MS, '9f8e7d6c')
  const next = searchRecordIn(first.book, JOB, 'b1', RECORD, START_MS, '11112222')

  expect([first.call, resumed.call, next.call]).toEqual(['search-1-0a1b2c3d', 'search-1-9f8e7d6c', 'search-2-11112222'])
})

test('the book keeps the pin and the skipped folders of a library, and its job.library event carries only the five keys that rex ingest takes', () => {
  const pin = `sha256:${'6'.repeat(64)}`
  const held = { library: 'reviewed', server: 'command: rex skills serve --name reviewed --library ../reviewed', version: `sha256:${'9'.repeat(64)}`, stale: false, reason: `held: pinned ${pin}`, pin, skipped: ['broken-folder'] }

  const opened = jobLibrariesIn(seededBook({ storage: 'on' }), JOB, [held], START_MS)

  expect(opened.jobs.find(job => job.id === JOB)?.libraries).toEqual([held])
  expect((opened.ingest?.queue ?? []).filter(event => event.kind === 'job.library').map(event => event.data)).toEqual([{ library: held.library, server: held.server, version: held.version, stale: false, reason: held.reason }])
})
