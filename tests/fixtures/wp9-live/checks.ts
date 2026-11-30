// Reads one run of the live proof back into a verdict for each line: (a) a skill of the second library from search to brief, (b) the pinned library held, (c) the fork that shadows the plugin skill, and the lines the run shows on the way.
// Each verdict comes with the answer lines, brief text and store rows it rests on, and no name of a skill of the person's own folder is printed.
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { MOVED, PIN, REX_DIR, TEAM_REVIEW_HEX, TOOL, WORKER_FIRST_LINE, WORKTREE, answerLines, at, cut, isRecord, jsonOf, listOf, passed, valueOf } from './proof.ts'
import type { Layout, Line, Run, Started, Transcript } from './proof.ts'
import { cacheFileHash, quotedRows, rowsOrNone, storeRows } from './repo.ts'
import { callsWithAnswers } from './session.ts'

export type Flow = { readonly layout: Layout; readonly transcript: Transcript; readonly run: Run; readonly jobId: string; readonly worker: Started | undefined }

/** The names of the person's own skill folders, which the report replaces, so it names them by count only. */
export const PERSONAL = ((): readonly string[] => {
  try {
    return readdirSync(join(homedir(), '.claude', 'skills'))
  } catch (error) {
    if (error instanceof Error) {
      return []
    }
    throw error
  }
})()

export function redacted(text: string): string {
  return PERSONAL.reduce((each, name) => each.split(name).join("<a skill of the person's own folder>"), text)
}

/** The text of one answer; a refused call reaches the transcript inside a <tool_use_error> tag, which is taken off. */
function answerOf(flow: Flow, tool: string, index = 0): string {
  const text = callsWithAnswers(flow.transcript, tool)[index]?.answer?.text ?? ''
  return text.replace(/^<tool_use_error>/, '').replace(/<\/tool_use_error>$/, '')
}

function lineIs(text: string, line: string): string | null {
  return text.split('\n').includes(line) ? null : `no line ${line}`
}

/** The parsed answer of the builder's rex_skill_search. */
function searchOf(flow: Flow): unknown {
  return jsonOf(answerOf(flow, TOOL.search))
}

function requestOf(search: unknown, id: string): unknown {
  return listOf(at(search, 'results')).find(result => at(result, 'request') === id)
}

function itemsOf(search: unknown, id: string): readonly (readonly [unknown, unknown, unknown])[] {
  return listOf(at(requestOf(search, id), 'items')).map(item => [at(item, 'skill'), at(item, 'library'), at(item, 'tier')] as const)
}

function libraryEntry(search: unknown, name: string): unknown {
  return listOf(at(search, 'libraries')).find(entry => at(entry, 'library') === name)
}

function keyLines(text: string, keys: readonly string[]): readonly string[] {
  return answerLines(text)
    .filter(([key]) => keys.some(prefix => key.startsWith(prefix)))
    .map(([key, value]) => `${key}=${value}`)
}

export function secondLibraryLine(flow: Flow): Line {
  const search = searchOf(flow)
  const assign = answerOf(flow, TOOL.assign)
  const plan = answerOf(flow, TOOL.plan)
  const brief = flow.worker?.prompt ?? ''
  const tag = `<skill name="team-review" source="plugin" hash="sha256:${TEAM_REVIEW_HEX}">`
  const manifest = rowsOrNone(storeRows(flow.layout.db, `SELECT skill, file, hash, source, library FROM manifest WHERE job_id = '${flow.jobId}' AND library = 'second'`))
  const candidates = rowsOrNone(storeRows(flow.layout.db, "SELECT skill, library, tier FROM search_candidate WHERE library = 'second'"))
  const cached = cacheFileHash(flow.layout, TEAM_REVIEW_HEX)
  return passed(
    [
      itemsOf(search, 'reviewer').some(([skill, library, tier]) => skill === 'team-review' && library === 'second' && tier === 'B') ? null : 'the search shows no team-review of library second for request reviewer',
      at(libraryEntry(search, 'second'), 'answered') === true ? null : 'library second did not answer the search',
      lineIs(assign, 'task.reviewer.skills=team-review'),
      lineIs(assign, 'source.reviewer.team-review=declared'),
      valueOf(plan, 'status') === 'planned' ? null : `rex_job_plan answered status=${valueOf(plan, 'status') ?? 'none'}`,
      manifest.some(row => row['skill'] === 'team-review' && row['file'] === 'SKILL.md' && row['hash'] === `sha256:${TEAM_REVIEW_HEX}` && row['source'] === 'plugin') ? null : 'the store has no manifest row of team-review from library second',
      candidates.some(row => row['skill'] === 'team-review') ? null : 'the store has no search_candidate row of library second',
      brief.includes(tag) && brief.includes('# Team review') ? null : 'the brief of the reviewer worker does not hold team-review',
      cached === TEAM_REVIEW_HEX ? null : `the cache file ${TEAM_REVIEW_HEX} hashes to ${cached ?? 'nothing (missing)'}`,
    ],
    [
      `rex_skill_search, request reviewer: items ${JSON.stringify(itemsOf(search, 'reviewer'))}; library second ${JSON.stringify(libraryEntry(search, 'second'))}`,
      ...keyLines(assign, ['task.reviewer', 'source.reviewer', 'role.reviewer']).map(line => `rex_assign: ${line}`),
      ...keyLines(plan, ['status', 'manifest_files', 'fetched', 'cached', 'from_folder']).map(line => `rex_job_plan: ${line}`),
      ...quotedRows(flow.layout.db, 'manifest rows of library second', `SELECT skill, file, hash, source, library FROM manifest WHERE job_id = '${flow.jobId}' AND library = 'second'`),
      ...quotedRows(flow.layout.db, 'search_candidate rows of library second', "SELECT skill, library, tier, sha256 FROM search_candidate WHERE library = 'second'"),
      `brief of the worker of task reviewer (${String(brief.length)} characters): ${brief.includes(tag) ? tag : 'no team-review tag'}; its <skills> block: ${cut(brief.slice(brief.indexOf('<skills>'), brief.indexOf('</skills>') + 9), 700)}`,
      `cache file ${TEAM_REVIEW_HEX}: bytes hash to ${cached ?? 'missing'}`,
    ],
  )
}

export function pinnedLine(flow: Flow): Line {
  const open = answerOf(flow, TOOL.open)
  const search = searchOf(flow)
  const refused = answerOf(flow, TOOL.skill, 1)
  const entry = libraryEntry(search, 'reviewed')
  const reason = at(entry, 'reason')
  const refusal = `rex_skill: library reviewed is pinned to ${PIN}, got head ${MOVED}; nothing of its new version is fetched`
  const fetched = rowsOrNone(storeRows(flow.layout.db, "SELECT skill FROM manifest WHERE library = 'reviewed' UNION ALL SELECT skill FROM search_candidate WHERE library = 'reviewed'"))
  return passed(
    [
      lineIs(open, `library.reviewed=${MOVED}`),
      lineIs(open, `library_held.reviewed=pinned ${PIN}, head answers ${MOVED}`),
      at(entry, 'answered') === false && typeof reason === 'string' && reason.startsWith(`held: pinned ${PIN}`) ? null : `the search entry of reviewed is ${JSON.stringify(entry)}`,
      refused.startsWith(refusal) ? null : `the second rex_skill answered ${cut(refused, 200)}`,
      fetched.length === 0 ? null : `the store holds ${String(fetched.length)} manifest or candidate rows of library reviewed`,
    ],
    [
      ...keyLines(open, ['library.reviewed', 'library_held']).map(line => `rex_job_open: ${line}`),
      `rex_skill_search, library reviewed: ${JSON.stringify(entry)}`,
      `rex_skill {"name": "release-checklist", "library": "reviewed"}: ${refused}`,
      ...quotedRows(flow.layout.db, 'job_library row of reviewed', "SELECT library, server, version, stale, reason FROM job_library WHERE library = 'reviewed'"),
      `manifest and search_candidate rows of library reviewed: ${String(fetched.length)}`,
    ],
  )
}

export function forkLine(flow: Flow): Line {
  const search = searchOf(flow)
  const read = answerOf(flow, TOOL.skill, 0)
  const fork = readFileSync(join(WORKTREE, 'tests', 'fixtures', 'skills-local', 'rex-code-tdd', 'SKILL.md'), 'utf8')
  const dropped = listOf(at(requestOf(search, 'T1'), 'dropped')).filter(isRecord)
  const shadowed = dropped.find(one => one['skill'] === 'rex-code-tdd' && one['library'] === 'super-rex')
  const manifest = rowsOrNone(storeRows(flow.layout.db, `SELECT skill, file, source, library FROM manifest WHERE job_id = '${flow.jobId}' AND skill = 'rex-code-tdd'`))
  return passed(
    [
      itemsOf(search, 'T1').some(([skill, library]) => skill === 'rex-code-tdd' && library === 'local-main') ? null : 'the search shows no rex-code-tdd of local-main for request T1',
      shadowed?.['reason'] === 'shadowed by rex-code-tdd of library local-main, which comes first' ? null : `the plugin's rex-code-tdd is dropped as ${JSON.stringify(shadowed)}`,
      valueOf(read, 'source') === 'main' && read.split('\n\n').slice(1).join('\n\n') === fork ? null : `rex_skill rex-code-tdd answered ${cut(read, 200)}`,
      manifest.some(row => row['source'] === 'main' && row['library'] === null) ? null : 'the plan manifest of rex-code-tdd does not come from .rex/skills',
    ],
    [
      `rex_skill_search, request T1: items ${JSON.stringify(itemsOf(search, 'T1'))}; dropped ${JSON.stringify(dropped)}`,
      `rex_skill {"name": "rex-code-tdd"}: ${read.split('\n\n')[0]?.replace(/\n/g, ' | ') ?? ''}; text equals the fork: ${String(read.split('\n\n').slice(1).join('\n\n') === fork)}`,
      ...quotedRows(flow.layout.db, 'manifest row of rex-code-tdd', `SELECT skill, file, hash, source, library FROM manifest WHERE job_id = '${flow.jobId}' AND skill = 'rex-code-tdd'`),
    ],
  )
}

/** The outside library that Claude Code was not told of: named stale, the job open, and the other libraries searched (acceptance line f, shown on the way). */
export function staleLine(flow: Flow): Line {
  const open = answerOf(flow, TOOL.open)
  const entry = libraryEntry(searchOf(flow), 'team-skills')
  return passed(
    [lineIs(open, 'library.team-skills=none'), lineIs(open, 'library_stale=yes'), valueOf(open, 'library_stale.team-skills') === undefined ? 'no line library_stale.team-skills' : null, valueOf(open, 'status') === 'created' && valueOf(open, 'existing') === 'no' ? null : `rex_job_open answered status=${valueOf(open, 'status') ?? 'none'}`, at(entry, 'answered') === false ? null : `the search entry of team-skills is ${JSON.stringify(entry)}`],
    [...keyLines(open, ['job', 'status', 'existing', 'library.team-skills', 'library_stale']).map(line => `rex_job_open: ${line}`), `rex_skill_search, library team-skills: ${JSON.stringify(entry)}`],
  )
}

/** The library lines of the job: one for each library of the one order that exists, the person's folder named by count only. */
export function orderLine(flow: Flow): Line {
  const open = answerOf(flow, TOOL.open)
  const names = answerLines(open)
    .filter(([key]) => key.startsWith('library.'))
    .map(([key]) => key.slice('library.'.length))
  const expected = ['local-main', 'local-worktree', 'super-rex', 'team-skills', 'second', 'reviewed', 'local-user']
  const shown = expected.filter(name => names.includes(name))
  return passed(
    [JSON.stringify(names.filter(name => expected.includes(name))) === JSON.stringify(names) && shown[0] === 'local-main' ? null : `the library lines name ${JSON.stringify(names)}`],
    [
      `library lines of rex_job_open, in order: ${names.join(', ')}`,
      `the person's ~/.claude/skills: ${String(PERSONAL.length)} entries, searched read only as local-user; ${keyLines(open, ['library_skipped.local-user']).length === 0 ? 'no folder skipped' : `library_skipped.local-user names ${String(valueOf(open, 'library_skipped.local-user')?.split(',').length ?? 0)} folder (name not printed)`}`,
      ...keyLines(open, ['library_skipped.local-main']).map(line => `rex_job_open: ${line}`),
    ],
  )
}

export function serverLine(flow: Flow): Line {
  const house = flow.run.servers.filter(server => server.isOfSession && server.command.includes('--name super-rex'))
  const offered = listOf(flow.transcript.init?.['tools']).filter((tool): tool is string => typeof tool === 'string' && tool.startsWith('mcp__plugin_super-rex_library'))
  return passed(
    [house.length > 0 && house.every(server => server.binary.startsWith(REX_DIR)) ? null : `the plugin library server ran ${house.map(server => server.binary).join(', ') || 'nothing seen'}`, offered.length === 0 ? null : `the model was offered ${offered.join(', ')}`],
    [...house.map(server => `plugin library server: pid ${String(server.pid)}, binary ${server.binary}, run marker ${String(server.hasMarker)}`), `one-shot rex skills serve runs seen: ${String(flow.run.servers.filter(server => !server.command.includes('--name super-rex')).length)} (a run lives a few milliseconds, so most are not seen)`],
  )
}

export function closeLine(flow: Flow): Line {
  const close = answerOf(flow, TOOL.close)
  return passed([valueOf(close, 'status') === 'cancelled' ? null : `rex_job_close answered ${cut(close, 200)}`], answerLines(close).slice(0, 12).map(([key, value]) => `rex_job_close: ${key}=${value}`))
}

export function workerOf(transcript: Transcript): Started | undefined {
  return transcript.started.find(each => each.prompt.trimStart().startsWith(WORKER_FIRST_LINE) || each.prompt.includes(`\n${WORKER_FIRST_LINE}\n`))
}
