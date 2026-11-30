// Checks one run against the acceptance lines of the WP10 proof: the prompt, the planned job, the cap, the search answer and the decision that placed rex-pr-review, the spend and time, and the home store.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUDGET_USD, EXPECTED_CAP, PROOF_SKILL, RUN_TIME_LIMIT_MS, TOOL, cut, isRecord, jsonOf, listOf, passed, sqlText, textOf, valueOf } from './proof.ts'
import type { Json, Line } from './proof.ts'
import { jobShow, quotedRows, rowsOrNone, storeRows } from './repo.ts'
import type { Repo } from './repo.ts'
import { agentOf, callsOf, resultOf } from './session.ts'
import type { Run, ToolUse, Transcript } from './session.ts'

export type Flow = {
  readonly repo: Repo
  readonly run: Run
  readonly transcript: Transcript
  readonly jobId: string
  readonly prompt: string
  readonly promptFile: string
  readonly homeBefore: string
  readonly homeAfter: string
}

/** Sources of a placement that a search candidate made; an `add` or an overlay records `override` instead. */
const SEARCH_SOURCES = ['rule', 'declared', 'keyword']

function grepCount(pattern: readonly string[], file: string): string {
  const run = spawnSync('grep', [...pattern, file], { encoding: 'utf8', timeout: 5_000 })
  return run.stdout.trim()
}

export function promptLine(flow: Flow): Line {
  const skillCount = grepCount(['-c', PROOF_SKILL], flow.promptFile)
  const toolCount = grepCount(['-c', '-E', 'rex_|mcp__|skill|\\{'], flow.promptFile)
  const init = flow.transcript.init
  return passed(
    [
      skillCount === '0' ? null : `grep -c ${PROOF_SKILL} gives ${skillCount}`,
      toolCount === '0' ? null : `the prompt names a tool, a skill or a JSON argument (${toolCount} lines)`,
      flow.prompt.includes(flow.repo.marker) ? null : 'the prompt lacks the run marker',
    ],
    [
      `prompt, whole: ${flow.prompt}`,
      `grep -c ${PROOF_SKILL} ${flow.promptFile}: ${skillCount}`,
      `grep -c -E 'rex_|mcp__|skill|\\{' ${flow.promptFile}: ${toolCount}`,
      `session id of the nested session: ${textOf(init?.['session_id'] ?? 'none')}`,
    ],
  )
}

export function plannedLine(flow: Flow): Line {
  const { repo, jobId } = flow
  const id = sqlText(jobId)
  const transitions = rowsOrNone(storeRows(repo.db, `SELECT from_status, to_status, event, at FROM job_transition WHERE job_id = '${id}' ORDER BY id`))
  const job = rowsOrNone(storeRows(repo.db, `SELECT request FROM job WHERE id = '${id}'`))[0]
  const request = textOf(job?.['request'] ?? '')
  return passed(
    [
      jobId === '' ? 'no answered rex_job_open call, so no job id' : null,
      transitions.some(row => row['to_status'] === 'planned') ? null : 'no job_transition of the job to planned',
      request.includes(repo.marker) ? null : `the stored request of the job lacks the marker ${repo.marker}`,
    ],
    [
      `marker of the run: ${repo.marker}`,
      `the runner saw planned first at: ${flow.run.plannedSeen ?? 'never'}`,
      ...quotedRows(repo.db, 'job_transition', `SELECT from_status, to_status, event, at FROM job_transition WHERE job_id = '${id}' ORDER BY id`),
      ...quotedRows(repo.db, 'job', `SELECT id, origin, status, work_type, size, consequence, languages, merge_agreed, merge_source, orchestrator_name, request FROM job`),
      ...jobShow(repo, jobId).filter(line => /^\s*\(cd|status|^\s*job/.test(line)),
    ],
  )
}

type Answered = { readonly use: ToolUse; readonly text: string }

function answered(transcript: Transcript, tool: string): readonly Answered[] {
  return callsOf(transcript, tool).flatMap(use => {
    const result = resultOf(transcript, use.id)
    return result === null || result.isError ? [] : [{ use, text: result.text }]
  })
}

export function capLine(flow: Flow): Line {
  const assigns = answered(flow.transcript, TOOL.assign).map(({ use, text }) => ({ id: use.id, cap: valueOf(text, 'cap'), from: valueOf(text, 'cap_from') }))
  const plans = answered(flow.transcript, TOOL.plan).map(({ use, text }) => ({ id: use.id, cap: valueOf(text, 'cap'), status: valueOf(text, 'status') }))
  const configFile = join(flow.repo.dir, '.rex', 'config.json')
  const config = jsonOf(readFileSync(configFile, 'utf8'))
  const repoCap = isRecord(config) && 'skill_cap' in config ? textOf(config['skill_cap']) : 'absent'
  return passed(
    [
      flow.repo.env['REX_SKILL_CAP'] === undefined ? null : 'REX_SKILL_CAP is set in the session environment',
      repoCap === 'absent' ? null : `skill_cap of ${configFile} is ${repoCap}`,
      assigns.length > 0 ? null : 'no answered rex_assign call',
      assigns.every(line => line.cap === EXPECTED_CAP.cap && line.from === EXPECTED_CAP.from) ? null : `a rex_assign answer does not give cap=${EXPECTED_CAP.cap} and cap_from=${EXPECTED_CAP.from}`,
      plans.every(line => line.cap === EXPECTED_CAP.cap) ? null : `a rex_job_plan answer does not give cap=${EXPECTED_CAP.cap}`,
    ],
    [
      `expected: cap=${EXPECTED_CAP.cap} cap_from=${EXPECTED_CAP.from}`,
      ...assigns.map(line => `rex_assign answer of ${line.id}: cap=${String(line.cap)} cap_from=${String(line.from)}`),
      ...plans.map(line => `rex_job_plan answer of ${line.id}: cap=${String(line.cap)} status=${String(line.status)}`),
      `REX_SKILL_CAP in the session environment: ${flow.repo.env['REX_SKILL_CAP'] ?? 'unset'}`,
      `skill_cap in ${configFile}: ${repoCap}`,
    ],
  )
}

function linesWith(text: string, word: string): readonly string[] {
  return text.split('\n').filter(line => line.includes(word)).map(line => `  ${cut(line, 900)}`)
}

/** The items of a search answer that name this skill, each with the request it answers; the answer is one JSON line, too long to quote whole. */
function searchItems(text: string, skill: string): readonly string[] {
  const answer = jsonOf(text)
  const results = listOf(isRecord(answer) ? answer['results'] : undefined).filter(isRecord)
  const found = results.flatMap(result =>
    listOf(result['items'])
      .filter(isRecord)
      .filter(item => item['skill'] === skill)
      .map(item => `  request ${textOf(result['request'])}: ${JSON.stringify(item)}`),
  )
  return found.length > 0 ? found : linesWith(text, skill)
}

const CANDIDATE_SQL = (jobId: string): string =>
  `SELECT c.id AS candidate_id, c.skill, c.library, c.tier, c.slot, c.rank, q.request, q.form, sc.call, sc.agent_id FROM search_candidate c JOIN search_request q ON q.id = c.request_id JOIN search_call sc ON sc.id = q.call_id WHERE sc.job_id = '${sqlText(jobId)}' AND c.skill = '${PROOF_SKILL}' ORDER BY c.id`

function activityOf(form: unknown): string {
  const parsed = jsonOf(textOf(form))
  return isRecord(parsed) ? textOf(parsed['activity'] ?? 'none') : 'unreadable'
}

export function searchLine(flow: Flow): Line {
  const { transcript, repo, jobId } = flow
  const holding = answered(transcript, TOOL.search).filter(each => each.text.includes(PROOF_SKILL))
  const rows = rowsOrNone(storeRows(repo.db, CANDIDATE_SQL(jobId)))
  const reviewRows = rows.filter(row => activityOf(row['form']) === 'review')
  return passed(
    [
      holding.length > 0 ? null : `no answered rex_skill_search call holds ${PROOF_SKILL}`,
      rows.length > 0 ? null : `no search_candidate row of ${PROOF_SKILL} in the temp store`,
      reviewRows.length > 0 ? null : `no search request with activity review got ${PROOF_SKILL}`,
    ],
    [
      `rex_skill_search calls: ${String(callsOf(transcript, TOOL.search).length)}; answers that hold ${PROOF_SKILL}: ${String(holding.length)}`,
      ...holding.flatMap(({ use, text }) => [
        `call ${use.id} by ${agentOf(transcript, use.parent)}, arguments: ${cut(JSON.stringify(use.input), 1500)}`,
        `items of its answer that name ${PROOF_SKILL}:`,
        ...searchItems(text, PROOF_SKILL),
      ]),
      ...quotedRows(repo.db, `search candidates of ${PROOF_SKILL}`, CANDIDATE_SQL(jobId)),
    ],
  )
}

function addsOf(use: ToolUse): readonly Json[] {
  const tasks = listOf(isRecord(use.input) ? use.input['tasks'] : undefined).filter(isRecord)
  return tasks.flatMap(task => listOf(task['add']).filter(isRecord))
}

const DECISION_SQL = (jobId: string): string =>
  `SELECT d.subject, d.item, d.value, d.source, d.reason, d.candidate_id, d.declared_by, d.at, c.skill AS candidate_skill, c.tier AS candidate_tier, q.request AS candidate_request FROM decision d LEFT JOIN search_candidate c ON c.id = d.candidate_id LEFT JOIN search_request q ON q.id = c.request_id WHERE d.job_id = '${sqlText(jobId)}' AND (d.value = '${PROOF_SKILL}' OR d.item LIKE '%${PROOF_SKILL}%') ORDER BY d.at`

export function decisionLine(flow: Flow): Line {
  const { transcript, repo, jobId } = flow
  const rows = rowsOrNone(storeRows(repo.db, DECISION_SQL(jobId)))
  const fromSearch = rows.filter(
    row => SEARCH_SOURCES.includes(textOf(row['source'])) && row['candidate_skill'] === PROOF_SKILL && row['subject'] === `task:${textOf(row['candidate_request'])}`,
  )
  const overrides = rows.filter(row => row['source'] === 'override')
  const assigns = callsOf(transcript, TOOL.assign)
  const added = assigns.filter(use => addsOf(use).some(add => add['skill'] === PROOF_SKILL))
  const answerLines = answered(transcript, TOOL.assign).flatMap(({ use, text }) => [`answer of rex_assign ${use.id}, lines that hold ${PROOF_SKILL}:`, ...linesWith(text, PROOF_SKILL)])
  return passed(
    [
      rows.length > 0 ? null : `no decision row of ${PROOF_SKILL}`,
      fromSearch.length > 0 ? null : `no decision row places ${PROOF_SKILL} from a search candidate of its own task`,
      overrides.length === 0 ? null : `${String(overrides.length)} decision rows of ${PROOF_SKILL} have source override`,
      added.length === 0 ? null : `${String(added.length)} rex_assign calls give ${PROOF_SKILL} under add`,
    ],
    [
      ...quotedRows(repo.db, `decision rows of ${PROOF_SKILL}`, DECISION_SQL(jobId)),
      `rex_assign calls: ${String(assigns.length)}; with ${PROOF_SKILL} under add: ${String(added.length)}; every add of every call: ${JSON.stringify(assigns.flatMap(addsOf))}`,
      ...assigns.map(use => `rex_assign ${use.id} by ${agentOf(transcript, use.parent)}, tasks: ${cut(JSON.stringify(isRecord(use.input) ? use.input['tasks'] : null), 1500)}`),
      ...answerLines,
      ...quotedRows(repo.db, `plan_file rows of ${PROOF_SKILL}`, `SELECT task, skill, file, placement, origin FROM plan_file WHERE job_id = '${sqlText(jobId)}' AND skill = '${PROOF_SKILL}'`),
      ...quotedRows(repo.db, `manifest rows of ${PROOF_SKILL}`, `SELECT skill, file, source, library, hash FROM manifest WHERE job_id = '${sqlText(jobId)}' AND skill = '${PROOF_SKILL}'`),
    ],
  )
}

function minutesOf(run: Run): number {
  return (Date.parse(run.endedAt) - Date.parse(run.startedAt)) / 60_000
}

export function spendLine(flow: Flow): Line {
  const { repo, transcript, jobId, run } = flow
  const id = sqlText(jobId)
  const fromResult = transcript.result?.['total_cost_usd']
  const tokens = rowsOrNone(storeRows(repo.db, `SELECT cost_nanodollars FROM session_tokens WHERE job_id = '${id}'`))[0]
  const agents = rowsOrNone(storeRows(repo.db, `SELECT sum(cost_nanodollars) AS nano FROM sub_agent_run WHERE job_id = '${id}'`))[0]
  const store = (Number(tokens?.['cost_nanodollars'] ?? 0) + Number(agents?.['nano'] ?? 0)) / 1e9
  const spend = typeof fromResult === 'number' ? fromResult : store
  const how = typeof fromResult === 'number' ? 'result record of the session' : 'store at list prices, a lower bound: the session was stopped before its result record'
  const minutes = minutesOf(run)
  return passed(
    [
      spend < BUDGET_USD ? null : `spend $${spend.toFixed(2)} is not under $${String(BUDGET_USD)}`,
      minutes < RUN_TIME_LIMIT_MS / 60_000 && run.ending !== 'time limit' ? null : `time ${minutes.toFixed(1)} min reached the limit of ${String(RUN_TIME_LIMIT_MS / 60_000)} min`,
    ],
    [
      `spend: $${spend.toFixed(2)} (${how}); limit $${String(BUDGET_USD)}, passed to the session as --max-budget-usd ${String(BUDGET_USD)}`,
      `time: ${minutes.toFixed(1)} min from ${run.startedAt} to ${run.endedAt}; limit ${String(RUN_TIME_LIMIT_MS / 60_000)} min, enforced by the runner`,
      `runner ending: ${run.ending}; exit ${run.exit}; result subtype ${textOf(transcript.result?.['subtype'] ?? 'none')}`,
      `result record total_cost_usd: ${textOf(fromResult ?? 'none')}`,
      ...quotedRows(repo.db, 'session_tokens', `SELECT cost_nanodollars, cost_unpriced_requests, tokens_provisional FROM session_tokens WHERE job_id = '${id}'`),
      ...quotedRows(repo.db, 'sub_agent_run', `SELECT agent_id, role, agent_type, cost_nanodollars, cost_unpriced_requests FROM sub_agent_run WHERE job_id = '${id}' ORDER BY id`),
    ],
  )
}

export function homeStoreLine(flow: Flow): Line {
  return passed([flow.homeBefore === flow.homeAfter ? null : 'the home store line changed'], [`before: ${flow.homeBefore}`, `after:  ${flow.homeAfter}`])
}
