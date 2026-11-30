// Checks the first half of a run against lines L1 to L4 of trace V30: the search and its record, the calls of rex_assign, the plan, and the worker's brief against the skill cache.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TOOL, cut, isRecord, jsonOf, listOf, passed, textOf, valueOf } from './proof.ts'
import type { Json, Line, Repo, Started, ToolResult, ToolUse, Transcript } from './proof.ts'
import { cacheFiles, cacheIgnore, gitStatus, quotedRows, rowsOrNone, storeRows } from './repo.ts'
import { callsOf, resultOf } from './session.ts'

export type Flow = { readonly repo: Repo; readonly transcript: Transcript; readonly jobId: string; readonly decision: ToolUse | undefined; readonly worker: ToolUse | undefined }

type Item = { readonly skill: string; readonly tier: string; readonly slot: string; readonly why: string; readonly files: readonly Json[]; readonly openWhen: readonly Json[] }

/** The items of each request of one rex_skill_search answer, in order. */
export function itemsOf(result: ToolResult | null): ReadonlyMap<string, readonly Item[]> {
  const value = result === null || result.isError ? undefined : jsonOf(result.text)
  const requests = new Map<string, readonly Item[]>()
  for (const each of listOf(isRecord(value) ? value['results'] : undefined).filter(isRecord)) {
    const items = listOf(each['items'])
      .filter(isRecord)
      .map(item => ({ skill: textOf(item['skill']), tier: textOf(item['tier']), slot: textOf(item['slot']), why: textOf(item['why']), files: listOf(item['files']).filter(isRecord), openWhen: listOf(item['open_when']).filter(isRecord) }))
    requests.set(textOf(each['request']), items)
  }
  return requests
}

function callLines(transcript: Transcript, uses: readonly ToolUse[]): readonly string[] {
  return uses.flatMap((use, n) => {
    const result = resultOf(transcript, use.id)
    return [
      `call ${String(n + 1)} by ${use.parent === null ? 'the builder (main loop)' : `the sub-agent of tool use ${use.parent}`}, arguments: ${JSON.stringify(use.input)}`,
      `answer of call ${String(n + 1)} (is_error ${String(result?.isError)}):`,
      ...(result?.text ?? 'none').split('\n').map(line => `  ${line}`),
    ]
  })
}

const CANDIDATES_SQL = (job: string): string =>
  `SELECT sc.call, sc.agent_id, sr.request, c.rank, c.skill, c.library, c.tier, c.slot, c.sha256 FROM search_candidate c JOIN search_request sr ON sr.id = c.request_id JOIN search_call sc ON sc.id = sr.call_id WHERE sc.job_id = '${job}' ORDER BY sc.id, sr.request, c.rank`

export function searchLine(flow: Flow): Line {
  const { repo, transcript, jobId, decision } = flow
  const calls = decision === undefined ? [] : callsOf(transcript, TOOL.search, decision.id)
  const first = calls[0]
  const result = first === undefined ? null : resultOf(transcript, first.id)
  const answered = itemsOf(result)
  const stored = rowsOrNone(storeRows(repo.db, CANDIDATES_SQL(jobId)))
  const storedOf = (request: string): readonly string[] => stored.filter(row => row['request'] === request).map(row => textOf(row['skill']))
  const evidenceSql = `SELECT e.term, e.quote FROM search_evidence e JOIN search_request sr ON sr.id = e.request_id JOIN search_call sc ON sc.id = sr.call_id WHERE sc.job_id = '${jobId}' ORDER BY e.request_id, e.n`
  const quotes = rowsOrNone(storeRows(repo.db, evidenceSql)).map(row => textOf(row['quote']))
  const problems = [
    decision === undefined ? 'no Agent call of the decision agent' : null,
    first === undefined ? `no ${TOOL.search} call of the decision agent` : null,
    result === null || result.isError ? 'the search was not answered' : null,
    answered.size === 2 ? null : `the answer holds ${String(answered.size)} requests, expected T1 and reviewer`,
    stored.length > 0 ? null : 'search_candidate of the temp store holds no row of the job',
    ...[...answered.entries()].map(([request, items]) => (JSON.stringify(items.map(item => item.skill)) === JSON.stringify(storedOf(request)) ? null : `the stored candidates of ${request} are ${JSON.stringify(storedOf(request))}, the answer gave ${JSON.stringify(items.map(item => item.skill))}`)),
    quotes.some(quote => quote.includes(repo.marker)) ? null : 'no recorded quote holds the marker of the run',
  ]
  return passed(problems, [
    `search calls of the decision agent: ${String(calls.length)}; of the builder: ${String(callsOf(transcript, TOOL.search, null).length)}`,
    `arguments: ${first === undefined ? 'none' : JSON.stringify(first.input)}`,
    ...[...answered.entries()].flatMap(([request, items]) => items.map((item, rank) => `answer item ${request}/${String(rank)}: ${item.skill} tier=${item.tier} slot=${item.slot} why=${item.why}`)),
    `answer (${String(result?.text.length ?? 0)} characters): ${cut(result?.text ?? 'none', 600)}`,
    ...quotedRows(repo.db, 'search_call', `SELECT * FROM search_call WHERE job_id = '${jobId}'`),
    ...quotedRows(repo.db, 'search_candidate', CANDIDATES_SQL(jobId)),
    ...quotedRows(repo.db, 'search_evidence', evidenceSql),
  ])
}

function hasChoices(use: ToolUse): boolean {
  const tasks = listOf(isRecord(use.input) ? use.input['tasks'] : undefined).filter(isRecord)
  return tasks.some(task => listOf(task['choices']).length > 0)
}

export function assignLine(flow: Flow): Line {
  const { transcript } = flow
  const calls = callsOf(transcript, TOOL.assign, undefined)
  const answered = calls.map(use => ({ use, result: resultOf(transcript, use.id) })).filter(each => each.result !== null && !each.result.isError)
  const withChoices = answered.filter(each => hasChoices(each.use))
  const last = answered[answered.length - 1]
  const lastText = last?.result?.text ?? ''
  const fromDecision = calls.every(use => use.parent !== null && use.parent === flow.decision?.id)
  const problems = [
    calls.length > 0 ? null : `no ${TOOL.assign} call`,
    fromDecision ? null : 'a call of rex_assign did not come from the decision agent',
    withChoices.length > 0 ? null : 'no answered call has a task with choices',
    withChoices.every(each => valueOf(each.result?.text ?? '', 'cap') === '3' && valueOf(each.result?.text ?? '', 'cap_from') === 'session') ? null : 'an answered call does not give cap=3 and cap_from=session',
    withChoices.every(each => valueOf(each.result?.text ?? '', 'task.T1.skills') !== undefined && valueOf(each.result?.text ?? '', 'task.reviewer.skills') !== undefined) ? null : 'an answered call lacks a task.T1.skills= or task.reviewer.skills= line',
    valueOf(lastText, 'role.engineer') !== undefined && valueOf(lastText, 'role.reviewer') !== undefined ? null : 'the last answered call gives no role.engineer= and role.reviewer= lines',
    (valueOf(lastText, 'task.reviewer.skills') ?? '').split(',').includes('rex-pr-review') ? null : 'rex-pr-review is not a skill in full of task reviewer',
  ]
  return passed(problems, [`calls of rex_assign: ${String(calls.length)}, answered: ${String(answered.length)}, refused: ${String(calls.length - answered.length)}`, ...callLines(transcript, calls)])
}

export function planLine(flow: Flow): Line {
  const { transcript } = flow
  const calls = callsOf(transcript, TOOL.plan, undefined)
  const planned = calls.map(use => resultOf(transcript, use.id)).find(result => result !== null && !result.isError && valueOf(result.text, 'status') === 'planned')
  const text = planned?.text ?? ''
  const counts = ['fetched', 'cached', 'from_folder'].map(key => Number(valueOf(text, key)))
  const keys = ['cap', 'manifest_files', 'fetched', 'cached', 'from_folder']
  const problems = [
    calls.length > 0 ? null : `no ${TOOL.plan} call`,
    calls.every(use => use.parent === null) ? null : 'a call of rex_job_plan did not come from the builder',
    planned === undefined ? 'no call answered status=planned' : null,
    valueOf(text, 'cap') === '3' ? null : `cap is ${String(valueOf(text, 'cap'))}, expected 3`,
    keys.every(key => valueOf(text, key) !== undefined) ? null : `a line of ${keys.join(', ')} is missing`,
    counts.reduce((sum, each) => sum + each, 0) === Number(valueOf(text, 'manifest_files')) ? null : 'fetched + cached + from_folder is not manifest_files on the first plan',
  ]
  return passed(problems, [`calls of rex_job_plan: ${String(calls.length)}`, ...callLines(transcript, calls)])
}

type BriefSkill = { readonly name: string; readonly file: string; readonly source: string; readonly hex: string; readonly text: string; readonly tag: string }

/** The `<skill>` tags of a brief's skills block, each with its text, and the lines of its Open when list. */
export function skillsBlockOf(prompt: string): { readonly isFound: boolean; readonly skills: readonly BriefSkill[]; readonly openLines: readonly string[] } {
  const start = prompt.indexOf('<skills>\n')
  const end = prompt.indexOf('\n</skills>', start)
  if (start < 0 || end < 0) {
    return { isFound: false, skills: [], openLines: [] }
  }
  let body = prompt.slice(start + '<skills>\n'.length, end)
  const skills: BriefSkill[] = []
  const tag = /^<skill name="([^"]+)"(?: file="([^"]+)")? source="([^"]+)" hash="sha256:([0-9a-f]{64})">\n/
  for (let match = tag.exec(body); match !== null; match = tag.exec(body)) {
    const close = body.indexOf('\n</skill>', match[0].length - 1)
    if (close < 0) {
      break
    }
    skills.push({ name: match[1] ?? '', file: match[2] ?? 'SKILL.md', source: match[3] ?? '', hex: match[4] ?? '', text: body.slice(match[0].length, close), tag: match[0].trim() })
    body = body.slice(close + '\n</skill>'.length).replace(/^\n/, '')
  }
  return { isFound: true, skills, openLines: body.split('\n').filter(line => line.startsWith('- ') || line.startsWith('Open when')) }
}

export function briefLine(flow: Flow): Line {
  const { repo, transcript, jobId, worker } = flow
  const started: Started | undefined = worker === undefined ? undefined : transcript.started.find(each => each.toolUseId === worker.id)
  const block = skillsBlockOf(started?.prompt ?? '')
  const cache = cacheFiles(repo)
  const folder = join(repo.dir, '.rex', 'cache', 'skills')
  const manifest = rowsOrNone(storeRows(repo.db, `SELECT skill, file, hash, source, library FROM manifest WHERE job_id = '${jobId}'`))
  const inFull = rowsOrNone(storeRows(repo.db, `SELECT skill, file FROM plan_file WHERE job_id = '${jobId}' AND task = 'T1' AND placement = 'full' ORDER BY rowid`))
  const tagProblems = block.skills.flatMap(skill => {
    const file = cache.find(each => each.name === skill.hex)
    const entry = manifest.find(row => row['skill'] === skill.name && row['file'] === skill.file)
    return [
      file === undefined ? `${skill.name}/${skill.file} hash ${skill.hex} is no file of ${folder}` : null,
      file !== undefined && file.bytesHash !== file.name ? `the cache file ${file.name} hashes to ${file.bytesHash}` : null,
      file !== undefined && readFileSync(join(folder, file.name), 'utf8') !== skill.text ? `the text of ${skill.name}/${skill.file} in the brief is not the text of its cache file` : null,
      entry?.['hash'] === `sha256:${skill.hex}` ? null : `the manifest of the store gives ${skill.name}/${skill.file} ${textOf(entry?.['hash'] ?? 'no entry')}`,
    ]
  })
  const fullNames = inFull.map(row => `${textOf(row['skill'])}/${textOf(row['file'])}`)
  const tagNames = block.skills.map(skill => `${skill.name}/${skill.file}`)
  const problems = [
    worker === undefined ? 'no Agent call of the worker' : null,
    started === undefined ? 'no task_started record of the worker, so its brief is not in the transcript' : null,
    block.isFound ? null : 'the worker brief has no <skills> block',
    block.skills.length > 0 ? null : 'the <skills> block holds no <skill> tag',
    JSON.stringify(tagNames) === JSON.stringify(fullNames) ? null : `the tags ${JSON.stringify(tagNames)} are not the files in full of T1 in plan_file ${JSON.stringify(fullNames)}`,
    ...tagProblems,
  ]
  return passed(problems, [
    `worker: Agent use ${String(worker?.id)}, agent ${String(started?.agentId)}, ${String(started?.subagentType)}`,
    ...block.skills.map(skill => `brief tag: ${skill.tag} (${String(skill.text.length)} characters of text)`),
    ...block.openLines.map(line => `brief: ${line}`),
    `cache folder ${folder}:`,
    ...cache.map(file => `  ${file.name} (SHA-256 of its bytes ${file.bytesHash === file.name ? 'equals its name' : `is ${file.bytesHash}`})`),
    `${join(repo.dir, '.rex', 'cache', '.gitignore')}: ${cacheIgnore(repo)}`,
    `git status --porcelain of the temp repo after the run: ${gitStatus(repo)}`,
    `brief head: ${cut((started?.prompt ?? '').split('\n').slice(0, 3).join(' | '), 300)}`,
    `worker answer: ${cut(worker === undefined ? 'none' : (resultOf(transcript, worker.id)?.text ?? 'none'), 1200)}`,
  ])
}
