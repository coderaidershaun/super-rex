// Checks the second half of a run against lines L5 to L8 of trace V30: the record 2 rows of the temp store, the language file, the decision lines of rex_status and the open-when lines of rex_job_close.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { itemsOf } from './checks.ts'
import type { Flow } from './checks.ts'
import { LIBRARY_SERVER, PLACEMENT_SOURCES, PLUGIN_DIR, REX_BIN, TOOL, isRecord, listOf, passed, textOf } from './proof.ts'
import type { Json, Line, Run } from './proof.ts'
import { quotedRows, rowsOrNone, storeRows } from './repo.ts'
import { callsOf, resultOf } from './session.ts'

/** The skill a decision places: the value of a `skill` item, else the skill its item names. */
function skillOfDecision(row: Json): string {
  const item = textOf(row['item'])
  if (item === 'skill') {
    return textOf(row['value'])
  }
  const named = item.slice(item.indexOf('.') + 1)
  return named.split('/')[0] ?? named
}

const DECISIONS_SQL = (job: string): string =>
  `SELECT d.subject, d.item, d.value, d.source, d.candidate_id, d.declared_by, c.skill AS candidate_skill, c.tier AS candidate_tier, sr.request AS candidate_request, c.rank AS candidate_rank, sc.call AS candidate_call FROM decision d LEFT JOIN search_candidate c ON c.id = d.candidate_id LEFT JOIN search_request sr ON sr.id = c.request_id LEFT JOIN search_call sc ON sc.id = sr.call_id WHERE d.job_id = '${job}' ORDER BY d.rowid`

export function storeLine(flow: Flow, before: readonly string[]): Line {
  const { repo, jobId } = flow
  const meta = rowsOrNone(storeRows(repo.db, 'SELECT key, value FROM meta ORDER BY key'))
  const decisions = rowsOrNone(storeRows(repo.db, DECISIONS_SQL(jobId)))
  const planFiles = rowsOrNone(storeRows(repo.db, `SELECT * FROM plan_file WHERE job_id = '${jobId}'`))
  const manifest = rowsOrNone(storeRows(repo.db, `SELECT * FROM manifest WHERE job_id = '${jobId}'`))
  const placed = decisions.filter(row => PLACEMENT_SOURCES.some(source => source === row['source']))
  const referenced = placed.filter(row => row['candidate_id'] !== null)
  const wrongReference = referenced.filter(row => row['candidate_skill'] !== skillOfDecision(row))
  const problems = [
    meta.find(row => row['key'] === 'record_version')?.['value'] === '2' ? null : `record_version is ${textOf(meta.find(row => row['key'] === 'record_version')?.['value'] ?? 'absent')}`,
    placed.length > 0 ? null : 'no decision row of the job has a source of rule, declared, keyword or override',
    referenced.length > 0 ? null : 'no placement row has a candidate_id',
    wrongReference.length === 0 ? null : `candidate_id names another skill: ${JSON.stringify(wrongReference)}`,
    planFiles.length > 0 ? null : 'no plan_file row of the job',
    manifest.some(row => row['library'] === 'super-rex') ? null : 'no manifest row has library super-rex',
  ]
  return passed(problems, [
    `tables of the store before the session: ${before.join(',')}`,
    ...quotedRows(repo.db, 'meta', 'SELECT key, value FROM meta ORDER BY key'),
    `placement rows: ${String(placed.length)}, with a candidate_id: ${String(referenced.length)}, sources: ${[...new Set(placed.map(row => textOf(row['source'])))].join(',')}`,
    ...quotedRows(repo.db, 'decision', DECISIONS_SQL(jobId)),
    ...quotedRows(repo.db, 'plan_file', `SELECT * FROM plan_file WHERE job_id = '${jobId}' ORDER BY task, placement, skill, file`),
    ...quotedRows(repo.db, 'manifest', `SELECT * FROM manifest WHERE job_id = '${jobId}' ORDER BY skill, file`),
    ...quotedRows(repo.db, 'skill_open', 'SELECT agent_id, skill, file, hash, how, library, changed FROM skill_open ORDER BY rowid'),
    ...quotedRows(repo.db, 'job', `SELECT id, status, origin, work_type, size, consequence, languages, skills, orchestrator_name, repo FROM job WHERE id = '${jobId}'`),
    ...quotedRows(repo.db, 'ingest_event kinds', 'SELECT kind, count(*) AS n FROM ingest_event GROUP BY kind ORDER BY kind'),
  ])
}

/** The files with role `language` of every card that the run's search answered, and of every skill of the plugin's library. */
export function languageLine(flow: Flow): Line {
  const search = flow.decision === undefined ? undefined : callsOf(flow.transcript, TOOL.search, flow.decision.id)[0]
  const items = [...itemsOf(search === undefined ? null : resultOf(flow.transcript, search.id)).values()].flat()
  const cardFiles = items.flatMap(item => item.files.map(file => `${item.skill}/${textOf(file['path'])} role ${textOf(file['role'])}`))
  const library = join(PLUGIN_DIR, 'library')
  const declaring = readdirSync(library)
    .filter(name => existsSync(join(library, name, 'SKILL.md')))
    .filter(name => /role:\s*language/.test(readFileSync(join(library, name, 'SKILL.md'), 'utf8')))
  const isExercised = cardFiles.some(file => file.endsWith('role language'))
  const evidence = [`card files of the search answer: ${cardFiles.length === 0 ? 'none' : cardFiles.join('; ')}`, `skills of ${library} whose header lists a file with role language: ${declaring.length === 0 ? 'none' : declaring.join(', ')}`]
  return isExercised
    ? { verdict: 'FAILED: a card lists a language file, so this line must be checked by hand against the brief', evidence }
    : { verdict: 'NOT EXERCISED: no library skill declares a language file (decision block REPORT); the kit tests V4 and V24 carry it', evidence }
}

function lastAnswer(flow: Flow, tool: string): { readonly text: string; readonly isError: boolean; readonly input: unknown } | null {
  const calls = callsOf(flow.transcript, tool, null)
  const last = calls[calls.length - 1]
  const result = last === undefined ? null : resultOf(flow.transcript, last.id)
  return last === undefined || result === null ? null : { ...result, input: last.input }
}

export function statusLine(flow: Flow): Line {
  const calls = callsOf(flow.transcript, TOOL.status, null).map(use => ({ use, result: resultOf(flow.transcript, use.id) }))
  const withDecisions = calls.filter(each => (each.result?.text ?? '').includes('decision.'))
  const last = withDecisions[withDecisions.length - 1]
  const lines = (last?.result?.text ?? '').split('\n').filter(line => line.startsWith('decision.'))
  const decisions = rowsOrNone(storeRows(flow.repo.db, `SELECT source FROM decision WHERE job_id = '${flow.jobId}'`))
  const sources = [...new Set(decisions.map(row => textOf(row['source'])))].sort()
  const problems = [
    last === undefined ? 'no rex_status call of the builder printed a decision. line' : null,
    ...sources.map(source => (lines.some(line => line.slice(line.indexOf('=') + 1).startsWith(`${source}: `)) ? null : `no decision. line has source ${source}`)),
    lines.length === decisions.length ? null : `rex_status printed ${String(lines.length)} decision. lines for ${String(decisions.length)} decision rows`,
  ]
  return passed(problems, [
    `rex_status calls of the builder: ${String(calls.length)}; the one quoted had arguments ${JSON.stringify(last?.use.input ?? null)}`,
    `sources that the store recorded for the job: ${sources.join(', ')}`,
    'answer:',
    ...(last?.result?.text ?? 'none').split('\n').map(line => `  ${line}`),
  ])
}

export function closeLine(flow: Flow): Line {
  const close = lastAnswer(flow, TOOL.close)
  const text = close?.text ?? ''
  const opens = rowsOrNone(storeRows(flow.repo.db, `SELECT task, skill, file, origin FROM plan_file WHERE job_id = '${flow.jobId}' AND placement = 'open-when' ORDER BY rowid`))
  const expected = opens.map(row => `open_when.${textOf(row['task'])}.${row['file'] === 'SKILL.md' ? textOf(row['skill']) : `${textOf(row['skill'])}/${textOf(row['file'])}`}=${textOf(row['origin'] ?? 'added')}`)
  const printed = text.split('\n').filter(line => line.startsWith('open_when.'))
  const missing = expected.filter(line => !printed.some(each => each.startsWith(`${line},`)))
  const unplanned = printed.filter(line => !expected.some(each => line.startsWith(`${each},`)))
  const problems = [
    close === null ? `no ${TOOL.close} call of the builder` : null,
    close?.isError === true ? 'rex_job_close refused' : null,
    opens.length > 0 ? null : 'the plan has no open-when item, so the line proves nothing',
    missing.length === 0 ? null : `no line with origin for ${missing.join(', ')}`,
    unplanned.length === 0 ? null : `lines for no planned item: ${unplanned.join(', ')}`,
    /^extra\.[^=]+=rex-agent-prompting$/m.test(text) ? 'an extra.<role>=rex-agent-prompting line is printed' : null,
  ]
  return passed(problems, [
    `arguments: ${JSON.stringify(close?.input ?? null)}`,
    ...quotedRows(flow.repo.db, 'open-when items of the plan', `SELECT task, skill, file, origin FROM plan_file WHERE job_id = '${flow.jobId}' AND placement = 'open-when' ORDER BY rowid`),
    'answer:',
    ...(close?.text ?? 'none').split('\n').map(line => `  ${line}`),
  ])
}

/** True when the library server of the session runs this build on this checkout's library, with the cap of the session and no store named. */
export function serverLine(run: Run, flow: Flow): Line {
  const ofSession = run.servers.filter(server => server.isOfSession)
  const library = listOf(flow.transcript.init?.['mcp_servers']).filter(isRecord).find(server => server['name'] === LIBRARY_SERVER)
  const isOurs = ofSession.length > 0 && ofSession.every(server => server.binary === realpathSync(REX_BIN) && server.command.includes(`--library ${join(PLUGIN_DIR, 'library')}`) && server.hasMarker && server.hasCap && !server.hasStore)
  return passed(
    [library?.['status'] === 'connected' ? null : `${LIBRARY_SERVER} is ${textOf(library?.['status'] ?? 'absent')} at init`, isOurs ? null : 'no server process of the session runs this build on this library with the marker, REX_SKILL_CAP=3 and no REX_STORE'],
    ofSession.map(server => `pid ${String(server.pid)} binary ${server.binary} marker ${String(server.hasMarker)} cap ${String(server.hasCap)} REX_STORE ${server.hasStore ? 'set' : 'unset'}`),
  )
}
