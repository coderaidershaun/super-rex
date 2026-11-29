// Checks what a run produced against the spec: the shape of each search answer, the vocabulary, the record of a search in the store, and the refusal of a raw library call.
import { existsSync, readFileSync } from 'node:fs'
import { AGENT_FACTS, GUARD_REFUSAL, JOB_OPEN_TOOL, LIBRARY_SERVER, RAW_HEAD_TOOL, SEARCH_TOOL, cut, isRecord, isSameList, jsonOf, listOf, passed, textOf } from './proof.ts'
import type { DirectHead, Line, Repo, ToolResult, ToolUse, Transcript } from './proof.ts'
import { rowsOrNone, storeRows } from './repo.ts'
import { resultOf } from './session.ts'

type SearchCheck = { readonly problems: readonly string[]; readonly evidence: readonly string[]; readonly skills: readonly string[] }

/** Checks one answer of rex_skill_search against the 8.2 shape and against this build's own `head`. */
export function checkSearchAnswer(result: ToolResult | null, tag: string, head: DirectHead): SearchCheck {
  if (result === null) {
    return { problems: ['the call has no result in the transcript'], evidence: [], skills: [] }
  }
  const evidence = [`answer (${String(result.text.length)} characters): ${cut(result.text, 1600)}`]
  const value = jsonOf(result.text)
  if (result.isError || !isRecord(value)) {
    return { problems: [`the answer is ${result.isError ? 'a refusal' : 'not a JSON object'}`], evidence, skills: [] }
  }
  const problems: string[] = []
  const first = listOf(value['results'])[0]
  const items = listOf(isRecord(first) ? first['items'] : undefined).filter(isRecord)
  if (!isRecord(first) || first['request'] !== 'T1') {
    problems.push('results[0] is not the result of request T1')
  }
  if (items.length === 0) {
    problems.push('no items')
  }
  const weak = items.filter(item => !['A', 'B', 'C'].includes(String(item['tier'])) || typeof item['slot'] !== 'string' || typeof item['why'] !== 'string')
  if (weak.length > 0) {
    problems.push(`${String(weak.length)} items lack tier, slot or why`)
  }
  if (isRecord(first) && typeof first['more'] !== 'number') {
    problems.push('no more count')
  }
  if (isRecord(first) && (typeof first['cursor'] !== 'string' || first['cursor'] === '')) {
    problems.push(`cursor is ${textOf(first['cursor'])}`)
  }
  const unrecognised = listOf(isRecord(first) ? first['unrecognised'] : undefined)
  if (!unrecognised.includes(`touches:${tag}`)) {
    problems.push(`unrecognised does not echo touches:${tag}`)
  }
  const library = listOf(value['libraries']).filter(isRecord).find(each => each['library'] === 'super-rex')
  if (library?.['answered'] !== true) {
    problems.push(`the super-rex library is not answered (reason: ${textOf(library?.['reason'] ?? 'none')})`)
  }
  if ('version' in head && library?.['index_version'] !== head.version) {
    problems.push(`index_version ${textOf(library?.['index_version'])}, the direct head of this build is ${head.version}`)
  }
  evidence.push(
    ...items.map((item, rank) => `item ${String(rank)}: ${String(item['skill'])} library=${String(item['library'])} tier=${String(item['tier'])} slot=${String(item['slot'])} why=${String(item['why'])}${'sha256' in item ? ' sha256=present' : ''}`),
    `more=${textOf(isRecord(first) ? first['more'] : undefined)} cursor=${textOf(isRecord(first) ? first['cursor'] : undefined)}`,
    `gaps=${JSON.stringify(isRecord(first) ? first['gaps'] : undefined)} unrecognised=${JSON.stringify(unrecognised)} dropped=${JSON.stringify(isRecord(first) ? first['dropped'] : undefined)}`,
    `libraries=${JSON.stringify(value['libraries'])}`,
  )
  return { problems, evidence, skills: items.map(item => String(item['skill'])) }
}

export function searchLine(transcript: Transcript, use: ToolUse | undefined, tag: string, head: DirectHead, who: string): Line {
  if (use === undefined) {
    return { verdict: `FAILED: no ${SEARCH_TOOL} call of ${who} carries ${tag}`, evidence: [] }
  }
  const check = checkSearchAnswer(resultOf(transcript, use.id), tag, head)
  return passed(check.problems, [`caller: ${use.parent === null ? 'main' : `sub-agent of tool use ${use.parent}`}`, `tool input: ${JSON.stringify(use.input)}`, ...check.evidence])
}

export function vocabularyLine(transcript: Transcript, head: DirectHead): Line {
  const use = transcript.uses.find(each => each.name === SEARCH_TOOL && isRecord(each.input) && each.input['vocabulary'] === true)
  if (use === undefined) {
    return { verdict: `FAILED: no ${SEARCH_TOOL} call with vocabulary true`, evidence: [] }
  }
  const result = resultOf(transcript, use.id)
  const value = result === null ? undefined : jsonOf(result.text)
  const library = listOf(isRecord(value) ? value['libraries'] : undefined).filter(isRecord).find(each => each['library'] === 'super-rex')
  const terms = library?.['terms']
  const groups = isRecord(terms) ? Object.keys(terms).sort() : []
  const withAbout = isRecord(terms)
    ? Object.values(terms).flatMap(group => listOf(isRecord(group) ? group['terms'] : undefined).filter(term => isRecord(term) && typeof term['about'] === 'string'))
    : []
  const sample = withAbout.slice(0, 3).map(term => JSON.stringify(term))
  const problems: string[] = []
  if (result === null || result.isError) {
    problems.push(result === null ? 'no result' : 'refused')
  }
  if (library?.['answered'] !== true) {
    problems.push('the super-rex library is not answered')
  }
  if ('version' in head && library?.['vocabulary'] !== head.vocabulary) {
    problems.push(`vocabulary ${textOf(library?.['vocabulary'])}, the direct head says ${head.vocabulary}`)
  }
  if ('version' in head && !isSameList(groups, head.groups)) {
    problems.push(`groups ${groups.join(',')}, the direct head with include has ${head.groups.join(',')}`)
  }
  if (withAbout.length === 0) {
    problems.push('no term with its about')
  }
  return passed(problems, [
    `caller: ${use.parent === null ? 'main' : `sub-agent of tool use ${use.parent}`}`,
    `tool input: ${JSON.stringify(use.input)}`,
    `answer (${String(result?.text.length ?? 0)} characters): ${cut(result?.text ?? 'none', 300)}`,
    `library=${String(library?.['library'])} answered=${String(library?.['answered'])} vocabulary=${String(library?.['vocabulary'])} groups=${groups.join(',')} terms with about=${String(withAbout.length)}`,
    ...sample.map(term => `term: ${term}`),
  ])
}

/** The lines of a `key=value` answer such as rex_job_open's. */
export function answerLines(text: string): ReadonlyMap<string, string> {
  const lines = new Map<string, string>()
  for (const line of text.split('\n')) {
    const at = line.indexOf('=')
    if (at > 0) {
      lines.set(line.slice(0, at).trim(), line.slice(at + 1).trim())
    }
  }
  return lines
}

/** The record of the decision agent's call, as the store holds it, checked against the answer the agent got and the repo facts that code reads. */
export function recordProblems(repo: Repo, jobId: string, agentId: string | null, answerSkills: readonly string[], head: DirectHead): readonly string[] {
  const problems: string[] = []
  const library = rowsOrNone(storeRows(repo.db, `SELECT * FROM job_library WHERE job_id = '${jobId}'`))
  const row = library.find(each => each['library'] === 'super-rex')
  if (row === undefined || row['server'] !== LIBRARY_SERVER || row['stale'] !== 0 || ('version' in head && row['version'] !== head.version)) {
    problems.push(`job_library of ${jobId} is ${JSON.stringify(library)}`)
  }
  const calls = rowsOrNone(storeRows(repo.db, `SELECT * FROM search_call WHERE job_id = '${jobId}'`))
  const call = calls.find(each => each['agent_id'] === agentId)
  if (agentId === null || call === undefined) {
    return [...problems, `no search_call of agent ${String(agentId)} in job ${jobId}: ${JSON.stringify(calls)}`]
  }
  const callId = Number(call['id'])
  // The mod names a call `search-<n>-<8 hex>`, so that a job put back in a new session keeps each name unique.
  if (!/^search-\d+-[0-9a-f]{8}$/.test(String(call['call']))) {
    problems.push(`search_call.call is ${String(call['call'])}, not of the form search-<n>-<8 hex>`)
  }
  const searchLibrary = rowsOrNone(storeRows(repo.db, `SELECT * FROM search_library WHERE call_id = ${String(callId)}`))
  if (searchLibrary[0]?.['answered'] !== 1 || ('version' in head && searchLibrary[0]['index_version'] !== head.version)) {
    problems.push(`search_library is ${JSON.stringify(searchLibrary)}`)
  }
  const request = rowsOrNone(storeRows(repo.db, `SELECT * FROM search_request WHERE call_id = ${String(callId)}`))[0]
  if (request === undefined) {
    return [...problems, `no search_request of call ${String(callId)}`]
  }
  const form = jsonOf(String(request['form']))
  const facts = isRecord(form) ? form['facts'] : undefined
  if (!isRecord(facts) || !isSameList(listOf(facts['repo_has']), repo.expectedHas) || !isSameList(listOf(facts['repo_dependencies']), repo.expectedDependencies)) {
    problems.push(`the recorded facts ${JSON.stringify(facts)} are not the repo facts ${JSON.stringify({ repo_has: repo.expectedHas, repo_dependencies: repo.expectedDependencies })}`)
  }
  // The temp repo holds a few files, so the mod cut no list of repo facts.
  if (request['facts_capped'] !== 0) {
    problems.push(`search_request.facts_capped is ${textOf(request['facts_capped'] ?? 'absent')}, expected 0 for the small temp repo`)
  }
  if (JSON.stringify(jsonOf(String(request['agent_facts']))) !== JSON.stringify(AGENT_FACTS)) {
    problems.push(`agent_facts is ${String(request['agent_facts'])}`)
  }
  const requestId = Number(request['id'])
  const quotes = rowsOrNone(storeRows(repo.db, `SELECT quote FROM search_evidence WHERE request_id = ${String(requestId)} ORDER BY n`)).map(each => String(each['quote']))
  if (!quotes.some(quote => quote.includes(repo.marker))) {
    problems.push(`no recorded quote holds the marker: ${JSON.stringify(quotes)}`)
  }
  const candidates = rowsOrNone(storeRows(repo.db, `SELECT * FROM search_candidate WHERE request_id = ${String(requestId)} ORDER BY rank`))
  if (!isSameList(candidates.map(each => each['skill']), answerSkills)) {
    problems.push(`candidates ${JSON.stringify(candidates.map(each => each['skill']))} are not the items the agent got ${JSON.stringify(answerSkills)}`)
  }
  if (candidates.some(each => typeof each['sha256'] !== 'string' || !['A', 'B', 'C'].includes(String(each['tier'])))) {
    problems.push('a candidate lacks its sha256 or tier')
  }
  return problems
}

/** The builder's own call of the raw `head` tool after its job opened must be refused by the guard and never reach the server; only the mod's `head` of rex_job_open may. */
export function rawCallLine(transcript: Transcript, debugLog: string): Line {
  const openAt = transcript.uses.findIndex(use => use.name === JOB_OPEN_TOOL)
  const rawAt = transcript.uses.findIndex(use => use.name === RAW_HEAD_TOOL)
  const raw = transcript.uses[rawAt]
  const result = raw === undefined ? null : resultOf(transcript, raw.id)
  const debug = existsSync(debugLog) ? readFileSync(debugLog, 'utf8').split('\n') : []
  const serverHeads = debug.filter(line => line.includes(LIBRARY_SERVER) && line.includes('Calling MCP tool: head'))
  const rawLines = debug.filter(line => line.includes(RAW_HEAD_TOOL)).map(line => `debug: ${cut(line, 300)}`)
  const problems = [
    raw === undefined ? `no call of ${RAW_HEAD_TOOL}` : null,
    raw !== undefined && raw.parent !== null ? 'the raw call is not of the builder' : null,
    raw !== undefined && (openAt === -1 || rawAt < openAt) ? 'the raw call came before the job opened' : null,
    result !== null && result.isError && result.text.includes(GUARD_REFUSAL) ? null : 'the raw call was not refused by the library guard',
    serverHeads.length === 1 ? null : `the server got ${String(serverHeads.length)} head calls, expected 1, the mod's own of rex_job_open`,
  ].filter(problem => problem !== null)
  return passed(problems, [
    `raw call: ${raw === undefined ? 'none' : `${raw.name} in ${raw.parent ?? 'main'}, input ${JSON.stringify(raw.input)}, tool call ${String(rawAt)} of the transcript, rex_job_open at ${String(openAt)}`}`,
    `raw call result (is_error ${String(result?.isError)}): ${result?.text ?? 'none'}`,
    `head calls that reached the server: ${String(serverHeads.length)}`,
    ...rawLines,
  ])
}
