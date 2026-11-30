// Checks one run against the acceptance lines of the WP8 proof: the planned job, the two searches, the choices of rex_assign, refusal F14, the cap, how the run ended and what it spent.
import { EXPECTED_CAP, TOOL, cut, isRecord, listOf, passed, textOf, valueOf } from './proof.ts'
import type { Json, Line } from './proof.ts'
import { jobShow, quotedRows, rowsOrNone, storeRows } from './repo.ts'
import type { Repo } from './repo.ts'
import { agentOf, callsOf, resultOf } from './session.ts'
import type { Run, ToolUse, Transcript } from './session.ts'

export type Flow = { readonly repo: Repo; readonly run: Run; readonly transcript: Transcript; readonly jobId: string }

const F14_TEXT = 'answers are gone'

function callLines(flow: Flow, uses: readonly ToolUse[]): readonly string[] {
  return uses.flatMap((use, n) => {
    const result = resultOf(flow.transcript, use.id)
    return [
      `call ${String(n + 1)} by ${agentOf(flow.transcript, use.parent)}, arguments: ${JSON.stringify(use.input)}`,
      `answer of call ${String(n + 1)} (is_error ${String(result?.isError)}):`,
      ...(result?.text ?? 'none').split('\n').map(line => `  ${line}`),
    ]
  })
}

export function plannedLine(flow: Flow): Line {
  const { repo, jobId } = flow
  const transitions = rowsOrNone(storeRows(repo.db, `SELECT from_status, to_status, event, at FROM job_transition WHERE job_id = '${jobId}' ORDER BY id`))
  const show = jobShow(repo, jobId)
  const problems = [
    jobId === '' ? 'no answered rex_job_open call, so no job id' : null,
    transitions.some(row => row['to_status'] === 'planned') ? null : 'no job_transition of the job to planned',
  ]
  return passed(problems, [
    `the runner saw planned first at: ${flow.run.plannedSeen ?? 'never'}`,
    ...quotedRows(repo.db, 'job_transition', `SELECT from_status, to_status, event, at FROM job_transition WHERE job_id = '${jobId}' ORDER BY id`),
    ...quotedRows(repo.db, 'job', `SELECT id, origin, status, work_type, size, consequence, languages, merge_agreed, merge_source FROM job`),
    ...show.filter(line => /^\s*\(cd|status|^\s*job/.test(line)),
  ])
}

type Started = { readonly agentId: string; readonly toolUseId: string }

/** The `task_started` records of the stream, which tie each sub-agent's ID, as the store records it, to the Agent call that started it. */
function startedOf(transcript: Transcript): readonly Started[] {
  return transcript.records
    .filter(record => record['type'] === 'system' && record['subtype'] === 'task_started')
    .map(record => ({ agentId: textOf(record['task_id']), toolUseId: textOf(record['tool_use_id']) }))
}

export function searchLine(flow: Flow): Line {
  const { repo, transcript, jobId } = flow
  const sql = `SELECT sc.id, sc.call, sc.agent_id, r.role, r.agent_type, (SELECT count(*) FROM search_request q WHERE q.call_id = sc.id) AS requests, (SELECT count(*) FROM search_candidate c JOIN search_request q ON q.id = c.request_id WHERE q.call_id = sc.id) AS candidates FROM search_call sc LEFT JOIN sub_agent_run r ON r.job_id = sc.job_id AND r.agent_id = sc.agent_id WHERE sc.job_id = '${jobId}' ORDER BY sc.id`
  const rows = rowsOrNone(storeRows(repo.db, sql))
  const roles = rows.map(row => textOf(row['role'] ?? 'none'))
  const started = startedOf(transcript)
  const calls = callsOf(transcript, TOOL.search)
  const byAgent = rows.map(row => {
    const start = started.find(each => each.agentId === textOf(row['agent_id']))
    return `store call ${textOf(row['call'])} of agent ${textOf(row['agent_id'])}: started by ${start === undefined ? 'no task_started record of the stream' : agentOf(transcript, start.toolUseId)}`
  })
  const problems = [
    roles.includes('decision-maker') ? null : 'no search_call row of an agent with role decision-maker',
    roles.includes('decision-challenger') ? null : 'no search_call row of an agent with role decision-challenger',
  ]
  return passed(problems, [
    ...quotedRows(repo.db, 'search_call', sql),
    ...byAgent,
    `rex_skill_search calls in the transcript: ${calls.map(use => `${use.id} by ${agentOf(transcript, use.parent)}`).join('; ') || 'none'}`,
  ])
}

function tasksOf(use: ToolUse): readonly Json[] {
  return listOf(isRecord(use.input) ? use.input['tasks'] : undefined).filter(isRecord)
}

function hasChoices(use: ToolUse): boolean {
  return tasksOf(use).some(task => listOf(task['choices']).length > 0)
}

function hasAnswers(use: ToolUse): boolean {
  return isRecord(use.input) && 'answers' in use.input
}

function answered(flow: Flow): readonly { readonly use: ToolUse; readonly text: string }[] {
  return callsOf(flow.transcript, TOOL.assign).flatMap(use => {
    const result = resultOf(flow.transcript, use.id)
    return result === null || result.isError ? [] : [{ use, text: result.text }]
  })
}

export function assignLine(flow: Flow): Line {
  const calls = callsOf(flow.transcript, TOOL.assign)
  const withChoices = calls.filter(hasChoices)
  const withAnswers = calls.filter(hasAnswers)
  const answeredWithChoices = answered(flow).filter(each => hasChoices(each.use))
  const problems = [
    calls.length > 0 ? null : 'no rex_assign call',
    withChoices.length > 0 ? null : 'no rex_assign call has a task with choices',
    answeredWithChoices.length > 0 ? null : 'no rex_assign call with choices was answered',
    withAnswers.length === 0 ? null : `${String(withAnswers.length)} rex_assign calls give answers`,
  ]
  return passed(problems, [
    `rex_assign calls: ${String(calls.length)}; with choices: ${String(withChoices.length)}; with an answers argument: ${String(withAnswers.length)}; answered with choices: ${String(answeredWithChoices.length)}`,
    ...calls.map((use, n) => `call ${String(n + 1)}: tasks ${tasksOf(use).map(task => `${textOf(task['id'])} with ${String(listOf(task['choices']).length)} choices and ${String(listOf(task['add']).length)} adds`).join(', ')}; roles ${String(listOf(isRecord(use.input) ? use.input['roles'] : undefined).length)}; keys ${isRecord(use.input) ? Object.keys(use.input).join(',') : 'none'}`),
    ...quotedRows(flow.repo.db, 'decision rows by source', `SELECT source, count(*) AS n FROM decision WHERE job_id = '${flow.jobId}' GROUP BY source ORDER BY source`),
    ...callLines(flow, calls),
  ])
}

export function refusalLine(flow: Flow): Line {
  const calls = callsOf(flow.transcript, TOOL.assign)
  const refused = calls.flatMap(use => {
    const result = resultOf(flow.transcript, use.id)
    return result !== null && result.isError ? [result.text] : []
  })
  const f14 = calls.filter(use => (resultOf(flow.transcript, use.id)?.text ?? '').includes(F14_TEXT))
  const sql = `SELECT seq, kind, agent, substr(data, 1, 300) AS data FROM ingest_event WHERE data LIKE '%${F14_TEXT}%' ORDER BY seq`
  const stored = rowsOrNone(storeRows(flow.repo.db, sql))
  const problems = [
    f14.length === 0 ? null : `${String(f14.length)} rex_assign answers hold the F14 text`,
    stored.length === 0 ? null : `${String(stored.length)} ingest events hold the F14 text`,
  ]
  return passed(problems, [
    `rex_assign answers that hold "${F14_TEXT}": ${String(f14.length)}`,
    `refused rex_assign calls: ${String(refused.length)}${refused.map(text => `; ${cut(text.replace(/\n/g, ' | '), 400)}`).join('')}`,
    ...quotedRows(flow.repo.db, 'ingest events with the F14 text', sql),
    ...quotedRows(flow.repo.db, 'fail events of the store', "SELECT seq, kind, agent, substr(data, 1, 300) AS data FROM ingest_event WHERE kind LIKE '%fail%' ORDER BY seq"),
  ])
}

export function capLine(flow: Flow): Line {
  const expected = EXPECTED_CAP[flow.repo.mode]
  const each = answered(flow).map(({ use, text }) => ({ id: use.id, cap: valueOf(text, 'cap'), from: valueOf(text, 'cap_from') }))
  const plans = callsOf(flow.transcript, TOOL.plan).map(use => resultOf(flow.transcript, use.id)?.text ?? '')
  const problems = [
    each.length > 0 ? null : 'no answered rex_assign call',
    each.every(line => line.cap === expected.cap && line.from === expected.from) ? null : `an answer does not give cap=${expected.cap} and cap_from=${expected.from}`,
  ]
  return passed(problems, [
    `expected: cap=${expected.cap} cap_from=${expected.from}`,
    ...each.map(line => `rex_assign answer of ${line.id}: cap=${String(line.cap)} cap_from=${String(line.from)}`),
    ...plans.map((text, n) => `rex_job_plan answer ${String(n + 1)}: cap=${String(valueOf(text, 'cap'))} status=${String(valueOf(text, 'status'))}`),
    `REX_SKILL_CAP in the session environment: ${flow.repo.env['REX_SKILL_CAP'] ?? 'unset'}`,
  ])
}

export function endingLine(flow: Flow): Line {
  const { run, transcript } = flow
  const subtype = textOf(transcript.result?.['subtype'] ?? 'none')
  const isBudget = subtype.includes('budget')
  const ending = run.ending === 'ended by itself' && isBudget ? 'budget' : run.ending
  return {
    verdict: ending === 'stopped at planned' ? 'stopped at planned' : `${ending} (not stopped at planned)`,
    evidence: [`runner ending: ${run.ending}; exit ${run.exit}; result subtype ${subtype}; planned seen ${run.plannedSeen ?? 'never'}`],
  }
}

export function spendLine(flow: Flow): Line {
  const { repo, transcript, jobId } = flow
  const fromResult = transcript.result?.['total_cost_usd']
  const tokens = rowsOrNone(storeRows(repo.db, `SELECT cost_nanodollars, cost_unpriced_requests, tokens_provisional FROM session_tokens WHERE job_id = '${jobId}'`))[0]
  const agents = rowsOrNone(storeRows(repo.db, `SELECT count(*) AS runs, sum(cost_nanodollars) AS nano, sum(cost_unpriced_requests) AS unpriced FROM sub_agent_run WHERE job_id = '${jobId}'`))[0]
  const main = Number(tokens?.['cost_nanodollars'] ?? 0)
  const subs = Number(agents?.['nano'] ?? 0)
  const store = (main + subs) / 1e9
  const verdict = typeof fromResult === 'number' ? `$${fromResult.toFixed(2)} (result record of the session)` : `$${store.toFixed(2)} at list prices (store: session_tokens + sub_agent_run; the session was stopped before its result record)`
  return {
    verdict,
    evidence: [
      `result record total_cost_usd: ${textOf(fromResult ?? 'none')}`,
      ...quotedRows(repo.db, 'session_tokens', `SELECT cost_nanodollars, cost_unpriced_requests, tokens_provisional FROM session_tokens WHERE job_id = '${jobId}'`),
      ...quotedRows(repo.db, 'sub_agent_run', `SELECT agent_id, role, agent_type, cost_nanodollars, cost_unpriced_requests FROM sub_agent_run WHERE job_id = '${jobId}' ORDER BY id`),
    ],
  }
}
