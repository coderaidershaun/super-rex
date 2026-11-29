// The three live modes of the proof, each one nested session with its verdicts: no job (L1 to L3), a job (L4, L5 and the raw call), and a master (L6).
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { answerLines, checkSearchAnswer, rawCallLine, recordProblems, searchLine, vocabularyLine } from './checks.ts'
import { jobPrompt, masterPrompt, noJobPrompt, tagOf } from './prompts.ts'
import { HEADLESS_REFUSAL, JOB_OPEN_TOOL, RAW_HEAD_TOOL, RAW_OTHER_TOOLS, RECORD_INDEX, RECORD_TABLES, SEARCH_TOOL, TREE_OPEN_TOOL, WORKER_REFUSAL, isRecord, passed, textOf } from './proof.ts'
import type { DirectHead, Line, Repo } from './proof.ts'
import { count, rowLines, rowsOrNone, storeEvidence, storeRows, storeText, tableNames, waitForStore } from './repo.ts'
import { agentIdIn, agentUseWith, baseArgs, resultOf, runSession, searchCallTagged, serverLine, sessionLines, touchesOf, transcriptOf } from './session.ts'

export async function runNoJob(repo: Repo, head: DirectHead): Promise<readonly Line[]> {
  const debugLog = join(repo.logs, 'debug.log')
  const args = baseArgs(noJobPrompt(repo.marker), 'sonnet', '12', debugLog, ['ToolSearch', 'Agent', SEARCH_TOOL])
  const run = await runSession(args, repo)
  writeFileSync(join(repo.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(repo.logs, 'stderr.txt'), run.stderr)
  const transcript = transcriptOf(run.stdout)
  const ready = await waitForStore(repo.db, () => tableNames(repo.db).includes('ingest_event'))
  const main = searchCallTagged(transcript, tagOf(repo.marker, 'main'))
  const sub = searchCallTagged(transcript, tagOf(repo.marker, 'sub'))
  const mainLine = searchLine(transcript, main, tagOf(repo.marker, 'main'), head, 'the main loop')
  const kinds = storeRows(repo.db, 'SELECT kind, count(*) AS n FROM ingest_event GROUP BY kind ORDER BY kind')
  const recorded = rowsOrNone(kinds).filter(row => row['kind'] === 'search.record' || row['kind'] === 'job.library')
  const calls = count(repo.db, 'search_call')
  const jobs = count(repo.db, 'job')
  const storeProblems = [
    main?.parent === null ? null : 'the tagged call is not of the main loop',
    recorded.length === 0 ? null : `the store holds ${JSON.stringify(recorded)}`,
    calls === 0 ? null : `search_call holds ${String(calls)}`,
    jobs === 0 ? null : `job holds ${String(jobs)}`,
    rowsOrNone(kinds).length > 0 ? null : 'the store holds no ingested event, so the check of no record proves nothing',
  ].filter(problem => problem !== null)
  const l1 = { verdict: mainLine.verdict === 'PASSED' && storeProblems.length === 0 ? 'PASSED' : `FAILED: ${[mainLine.verdict, ...storeProblems].filter(each => each !== 'PASSED').join('; ')}`, evidence: [...mainLine.evidence, ready, ...rowLines('ingest_event kinds', kinds), `search_call rows: ${String(calls)}`, `job rows: ${String(jobs)}`, ...rowLines('meta', storeRows(repo.db, 'SELECT key, value FROM meta ORDER BY key'))] }
  const subLine = searchLine(transcript, sub, tagOf(repo.marker, 'sub'), head, 'a sub-agent')
  const l2 = sub !== undefined && sub.parent === null ? { verdict: 'FAILED: the tagged call came from the main loop, not a sub-agent', evidence: subLine.evidence } : subLine
  const l3 = vocabularyLine(transcript, head)
  report([...sessionLines(run, transcript, repo, args), ''], [
    ['(L1) main loop with no job: answered by the real server, nothing recorded', l1],
    ['(L2) sub-agent of a session with no job: answered', l2],
    ['(L3) vocabulary true: terms with their meanings', l3],
    ['(server) the answers came from this build on the library of the plugin folder', serverLine(run, transcript, debugLog)],
  ], repo)
  return [l1, l2, l3]
}

export async function runJob(repo: Repo, head: DirectHead): Promise<readonly Line[]> {
  const debugLog = join(repo.logs, 'debug.log')
  const allowed = ['ToolSearch', 'Agent', 'Read', 'Glob', 'Grep', 'Write', SEARCH_TOOL, JOB_OPEN_TOOL, RAW_HEAD_TOOL, 'mcp__super-rex__rex_status', 'mcp__super-rex__rex_skill', 'mcp__super-rex__rex_job_close', 'mcp__super-rex__rex_recall']
  const args = [...baseArgs(jobPrompt(repo.marker), 'sonnet', '40', debugLog, allowed, RAW_OTHER_TOOLS), '--permission-mode', 'acceptEdits']
  const before = tableNames(repo.db)
  const run = await runSession(args, repo)
  writeFileSync(join(repo.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(repo.logs, 'stderr.txt'), run.stderr)
  const transcript = transcriptOf(run.stdout)
  const opens = transcript.uses.filter(use => use.name === JOB_OPEN_TOOL)
  const openResults = opens.map(use => resultOf(transcript, use.id))
  const opened = openResults.filter(result => result !== null).find(result => !result.isError)
  const lines = answerLines(opened?.text ?? '')
  const jobId = lines.get('job') ?? ''
  const ready = await waitForStore(repo.db, () => count(repo.db, 'search_call') !== 0)
  const decisionAgent = agentUseWith(transcript, 'Task: decision-maker')
  const workerAgent = agentUseWith(transcript, 'Task: T1')
  const decisionCall = transcript.uses.find(use => use.name === SEARCH_TOOL && decisionAgent !== undefined && use.parent === decisionAgent.id)
  const workerCall = transcript.uses.find(use => use.name === SEARCH_TOOL && workerAgent !== undefined && use.parent === workerAgent.id)
  const runs = rowsOrNone(storeRows(repo.db, 'SELECT agent_id, output_file FROM sub_agent_run'))
  const decisionId = runs.find(each => String(each['output_file']).endsWith('/decision-maker.md'))?.['agent_id']
  const workerId = runs.find(each => String(each['output_file']).endsWith('/agent.md'))?.['agent_id']
  const decisionAgentId = typeof decisionId === 'string' ? decisionId : null
  const workerAgentId = typeof workerId === 'string' ? workerId : null
  const decisionTag = tagOf(repo.marker, 'decision')
  const decisionCheck = decisionCall === undefined ? null : checkSearchAnswer(resultOf(transcript, decisionCall.id), decisionTag, head)
  const openProblems = [
    opened === undefined ? `no answered ${JOB_OPEN_TOOL}: ${JSON.stringify(openResults)}` : null,
    'version' in head && lines.get('library.super-rex') !== head.version ? `library.super-rex=${String(lines.get('library.super-rex'))}, the direct head is ${head.version}` : null,
    lines.has('library_stale') ? `library_stale=${String(lines.get('library_stale'))} (library_stale.super-rex=${String(lines.get('library_stale.super-rex'))})` : null,
  ].filter(problem => problem !== null)
  const decisionProblems =
    decisionCall === undefined || decisionCheck === null
      ? [`no ${SEARCH_TOOL} call of the decision agent (Agent use ${String(decisionAgent?.id)})`]
      : [...decisionCheck.problems, touchesOf(decisionCall).includes(decisionTag) ? null : `the decision agent's call does not carry ${decisionTag}`].filter(problem => problem !== null)
  const transcriptAgentId = agentIdIn(decisionAgent === undefined ? null : resultOf(transcript, decisionAgent.id))
  const agentProblems = transcriptAgentId !== null && transcriptAgentId !== decisionAgentId ? [`the Agent result names ${transcriptAgentId}, the store's decision-maker run is ${String(decisionAgentId)}`] : []
  const stored = recordProblems(repo, jobId, decisionAgentId, decisionCheck?.skills ?? [], head)
  const l4Problems = [...openProblems, ...decisionProblems, ...agentProblems, ...stored]
  const l4: Line = passed(l4Problems, [
    `rex_job_open answer: ${opened === undefined ? 'none' : opened.text.replace(/\n/g, ' | ')}`,
    `decision agent: Agent use ${String(decisionAgent?.id)}, agent id ${String(decisionAgentId)} (the Agent result names ${String(transcriptAgentId)}), subagent_type ${textOf(isRecord(decisionAgent?.input) ? decisionAgent.input['subagent_type'] : 'none')}`,
    `decision agent's tool input: ${decisionCall === undefined ? 'none' : JSON.stringify(decisionCall.input)}`,
    ...(decisionCheck?.evidence ?? []),
    `expected repo facts, read by the runner with git ls-files: repo_has=${JSON.stringify(repo.expectedHas)} repo_dependencies=${JSON.stringify(repo.expectedDependencies)}`,
    `record tables before the session: ${RECORD_TABLES.filter(table => before.includes(table)).join(',') || 'none'}`,
    ready,
    ...storeEvidence(repo),
  ])
  const workerResult = workerCall === undefined ? null : resultOf(transcript, workerCall.id)
  const workerCalls = workerAgentId === null ? [] : rowsOrNone(storeRows(repo.db, `SELECT * FROM search_call WHERE agent_id = '${workerAgentId}'`))
  const l5Problems = [
    workerCall === undefined ? `no ${SEARCH_TOOL} call of the worker (Agent use ${String(workerAgent?.id)})` : null,
    workerResult !== null && !workerResult.isError ? 'the worker was answered' : null,
    workerResult !== null && WORKER_REFUSAL.every(part => workerResult.text.includes(part)) ? null : 'the refusal text is not the report-the-missing-skill text',
    workerAgentId === null ? 'the store has no run of the worker' : null,
    workerCalls.length === 0 ? null : `the store holds a search of the worker: ${JSON.stringify(workerCalls)}`,
  ].filter(problem => problem !== null)
  const l5: Line = passed(l5Problems, [
    `worker: Agent use ${String(workerAgent?.id)}, agent id ${String(workerAgentId)}, subagent_type ${textOf(isRecord(workerAgent?.input) ? workerAgent.input['subagent_type'] : 'none')}`,
    `worker's tool input: ${workerCall === undefined ? 'none' : JSON.stringify(workerCall.input)}`,
    `worker's result (is_error ${String(workerResult?.isError)}): ${workerResult?.text ?? 'none'}`,
    `search_call rows of the worker: ${String(workerCalls.length)}`,
  ])
  const schema = [...RECORD_TABLES, RECORD_INDEX].map(name => storeText(repo.db, `.schema ${name}`)).join('\n')
  report(
    [...sessionLines(run, transcript, repo, args), '', 'rex_job_open lines:', ...(opened?.text.split('\n') ?? ['none']), '', 'record tables after the session (sqlite3 -readonly .schema):', schema, ''],
    [
      ['(L4) a decision agent of a job: answered and recorded with the repo facts that code read', l4],
      ['(L5) a worker of that job: refused with the report-the-missing-skill text', l5],
      ['(guard) a model\'s own call of the raw library tool inside the job: refused', rawCallLine(transcript, debugLog)],
      ['(server) the answers came from this build on the library of the plugin folder', serverLine(run, transcript, debugLog)],
    ],
    repo,
  )
  return [l4, l5, rawCallLine(transcript, debugLog)]
}

export async function runMaster(repo: Repo): Promise<readonly Line[]> {
  const debugLog = join(repo.logs, 'debug.log')
  const allowed = ['ToolSearch', 'Read', 'Glob', 'Grep', 'mcp__super-rex__rex_status', TREE_OPEN_TOOL, 'mcp__super-rex__rex_skill']
  const args = baseArgs(masterPrompt(), 'haiku', '8', debugLog, allowed)
  const run = await runSession(args, repo)
  writeFileSync(join(repo.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(repo.logs, 'stderr.txt'), run.stderr)
  const transcript = transcriptOf(run.stdout)
  const opens = transcript.uses.filter(use => use.name === TREE_OPEN_TOOL)
  const results = opens.map(use => resultOf(transcript, use.id))
  const refused = results.find(result => result?.isError === true && result.text.includes(HEADLESS_REFUSAL))
  const builds = transcript.uses.filter(use => use.name === 'mcp__super-rex__rex_build')
  const evidence = [`rex_tree_open calls: ${String(opens.length)}`, ...results.map(result => `rex_tree_open result (is_error ${String(result?.isError)}): ${result?.text ?? 'none'}`), `rex_build calls: ${String(builds.length)}`]
  const line: Line =
    refused !== undefined
      ? {
          verdict: `NOT EXERCISED: a headless master opens no tree unless the stored policy sets allow_headless true and is confirmed, and /rex policy set and /rex policy confirm run only from a person's own typing (origin composer or bridge); this run has no person, so rex_tree_open refused: ${refused?.text ?? ''}`,
          evidence,
        }
      : { verdict: opens.length === 0 ? 'NOT EXERCISED: the master made no rex_tree_open call' : 'FAILED: rex_tree_open did not give the headless refusal; read the evidence', evidence }
  report([...sessionLines(run, transcript, repo, args), ''], [['(L6) a builder that a real master started', line]], repo)
  return [line]
}

function report(head: readonly string[], lines: readonly (readonly [string, Line])[], repo: Repo): void {
  const text = [...repo.setup, ...head, ...lines.flatMap(([name, line]) => [`${name}: ${line.verdict}`, ...line.evidence.map(each => `    ${each}`)])].join('\n')
  writeFileSync(join(repo.logs, 'report.txt'), `${text}\n`)
  process.stdout.write(`${text}\n`)
}
