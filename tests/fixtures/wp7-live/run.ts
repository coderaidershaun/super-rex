// Runs the live proof that a headless builder job of the real super-rex mod reaches a plan through rex_skill_search, rex_assign and rex_job_plan at a cap of 3, and starts a worker whose brief holds its skills from the skill cache.
// Mode job starts one nested session in a new temp Git repo with its own store, then prints the evidence and one verdict for each line L1 to L8 of trace V30. Usage: node tests/fixtures/wp7-live/run.ts job|lint
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assignLine, briefLine, planLine, searchLine } from './checks.ts'
import type { Flow } from './checks.ts'
import { DECISION_FIRST_LINE, PLUGIN_DIR, REX_BIN, TOOL, WORKER_FIRST_LINE, WORKTREE, errorText, isRecord, listOf, valueOf } from './proof.ts'
import type { Line } from './proof.ts'
import { decisionBrief, jobPrompt, workerBrief } from './prompts.ts'
import { closeLine, languageLine, serverLine, statusLine, storeLine } from './record.ts'
import { count, newRepo, tableNames, waitForStore } from './repo.ts'
import { agentUseWith, resultOf, runSession, sessionArgs, sessionLines, transcriptOf } from './session.ts'

const ALLOWED = ['ToolSearch', 'Agent', 'Read', 'Glob', 'Grep', 'Write', ...Object.values(TOOL)]

/** Runs the mod's own brief check on both briefs, with no session, so a brief the mod would send back is caught before a run is paid for. */
async function lintBriefs(): Promise<void> {
  const module: unknown = await import(join(PLUGIN_DIR, 'hooks', 'pipeline', 'lint.ts'))
  const lint = isRecord(module) ? module['lintFindings'] : undefined
  if (typeof lint !== 'function') {
    process.stdout.write('plugin/hooks/pipeline/lint.ts has no lintFindings\n')
    process.exitCode = 2
    return
  }
  let findings = 0
  for (const [name, brief, tasks] of [['decision', decisionBrief('00000000-0000-0000-0000-000000000000'), null], ['worker', workerBrief(), ['T1', 'reviewer']]] as const) {
    const list = listOf(lint(brief, tasks)).map(String)
    findings += list.length
    process.stdout.write(`${name} brief: ${list.length === 0 ? 'no findings' : list.join('; ')}\n${brief}\n\n`)
  }
  process.exitCode = findings === 0 ? 0 : 1
}

async function runJob(): Promise<readonly Line[]> {
  const repo = newRepo()
  const debugLog = join(repo.logs, 'debug.log')
  const args = sessionArgs(jobPrompt(repo.marker), debugLog, ALLOWED)
  const before = tableNames(repo.db)
  const run = await runSession(args, repo)
  writeFileSync(join(repo.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(repo.logs, 'stderr.txt'), run.stderr)
  const transcript = transcriptOf(run.stdout)
  const opened = transcript.uses.filter(use => use.name === TOOL.open).map(use => resultOf(transcript, use.id)).find(result => result !== null && !result.isError)
  const jobId = valueOf(opened?.text ?? '', 'job') ?? ''
  const ready = await waitForStore(repo.db, () => count(repo.db, 'search_call') !== 0)
  const flow: Flow = { repo, transcript, jobId, decision: agentUseWith(transcript, DECISION_FIRST_LINE), worker: agentUseWith(transcript, WORKER_FIRST_LINE) }
  const lines: readonly (readonly [string, Line])[] = [
    ['(L1) rex_skill_search answered and recorded in search_candidate of the temp store', searchLine(flow)],
    ['(L2) rex_assign called with choices, answered cap=3 and task.<id>.skills= lines', assignLine(flow)],
    ['(L3) rex_job_plan answered status=planned with cap=, fetched=, cached=, from_folder=', planLine(flow)],
    ['(L4) the worker brief holds its skills in a <skills> block, each hash a file of the cache', briefLine(flow)],
    ['(L5) the temp store holds record 2 rows of the run', storeLine(flow, before)],
    ['(L6) a language file in a brief', languageLine(flow)],
    ['(L7) rex_status prints a decision. line of each source that the run recorded', statusLine(flow)],
    ['(L8) rex_job_close prints one open_when. line for each open-when item and no extra.<role>=rex-agent-prompting', closeLine(flow)],
    ['(server) the library server of the session is this build on this plugin, with REX_SKILL_CAP=3 and no REX_STORE', serverLine(run, flow)],
  ]
  const head = [...repo.setup, ...sessionLines(run, transcript, repo, args), ready, '', 'rex_job_open answer:', ...(opened?.text.split('\n').map(line => `  ${line}`) ?? ['  none']), '']
  const text = [...head, ...lines.flatMap(([name, line]) => [`${name}: ${line.verdict}`, ...line.evidence.map(each => `    ${each}`)])].join('\n')
  writeFileSync(join(repo.logs, 'report.txt'), `${text}\n`)
  process.stdout.write(`${text}\n`)
  return lines.map(([, line]) => line)
}

async function main(): Promise<void> {
  if (!existsSync(REX_BIN)) {
    process.stdout.write(`no ${REX_BIN}; run cargo build in ${WORKTREE} first\n`)
    process.exitCode = 2
    return
  }
  const isCheckout = PLUGIN_DIR === join(WORKTREE, 'plugin')
  process.stdout.write(`plugin: ${PLUGIN_DIR}${isCheckout ? '' : ' (WP7_PLUGIN_DIR: a diagnostic copy, so no line of this run counts for the checkout)'}\nbuild: ${REX_BIN}\n`)
  try {
    const lines = await runJob()
    process.exitCode = lines.some(line => line.verdict.startsWith('FAILED')) ? 1 : 0
  } catch (error) {
    process.stdout.write(`the runner failed: ${errorText(error)}\n`)
    process.exitCode = 2
  }
}

const asked = process.argv.slice(2)
if (asked.length === 1 && asked[0] === 'job') {
  await main()
} else if (asked.length === 1 && asked[0] === 'lint') {
  await lintBriefs()
} else {
  process.stdout.write(`usage: node run.ts job|lint, got ${asked.join(' ') || 'nothing'}\n`)
  process.exitCode = 2
}
