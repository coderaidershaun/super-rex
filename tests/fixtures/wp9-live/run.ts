// Runs the live proof that a headless builder job of the real super-rex mod searches, places, fetches and briefs a skill of a second library, holds a pinned library whose version moved, and lets a fork in .rex/skills shadow the plugin skill.
// Mode job starts one nested session in new temp folders with their own store, then prints the evidence and one verdict for each line. Usage: node tests/fixtures/wp9-live/run.ts job|lint
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { closeLine, forkLine, orderLine, pinnedLine, redacted, secondLibraryLine, serverLine, staleLine, workerOf } from './checks.ts'
import type { Flow } from './checks.ts'
import { PLUGIN_DIR, REX_BIN, TOOL, WORKTREE, errorText, isRecord, listOf, valueOf } from './proof.ts'
import type { Line } from './proof.ts'
import { jobPrompt, workerBrief } from './prompts.ts'
import { count, newLayout, waitForStore } from './repo.ts'
import { callsWithAnswers, runSession, sessionArgs, sessionLines, transcriptOf } from './session.ts'

const ALLOWED = ['ToolSearch', 'Agent', 'Read', 'Write', ...Object.values(TOOL)]

/** Runs the mod's own brief check on the worker brief, with no session, so a brief the mod would send back is caught before a run is paid for. */
async function lintBrief(): Promise<void> {
  const module: unknown = await import(join(PLUGIN_DIR, 'hooks', 'pipeline', 'lint.ts'))
  const lint = isRecord(module) ? module['lintFindings'] : undefined
  if (typeof lint !== 'function') {
    process.stdout.write('plugin/hooks/pipeline/lint.ts has no lintFindings\n')
    process.exitCode = 2
    return
  }
  const findings = listOf(lint(workerBrief(), ['T1', 'reviewer'])).map(String)
  process.stdout.write(`worker brief: ${findings.length === 0 ? 'no findings' : findings.join('; ')}\n${workerBrief()}\n`)
  process.exitCode = findings.length === 0 ? 0 : 1
}

/** Each line of the session's debug log that Claude Code marked as a warning or an error, so each one is read and explained. */
function loggedProblems(debugLog: string): readonly string[] {
  if (!existsSync(debugLog)) {
    return ['no debug log']
  }
  return readFileSync(debugLog, 'utf8')
    .split('\n')
    .filter(line => /\[(?:WARN|ERROR)\]/.test(line))
}

async function runJob(): Promise<readonly Line[]> {
  const layout = newLayout()
  const debugLog = join(layout.logs, 'debug.log')
  const args = sessionArgs(jobPrompt(layout.marker), debugLog, ALLOWED)
  const run = await runSession(args, layout)
  writeFileSync(join(layout.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(layout.logs, 'stderr.txt'), run.stderr)
  const transcript = transcriptOf(run.stdout)
  const opened = callsWithAnswers(transcript, TOOL.open).find(call => call.answer !== null && !call.answer.isError)
  const jobId = valueOf(opened?.answer?.text ?? '', 'job') ?? ''
  const ready = await waitForStore(layout.db, () => count(layout.db, 'search_call') !== 0)
  const flow: Flow = { layout, transcript, run, jobId, worker: workerOf(transcript) }
  const lines: readonly (readonly [string, Line])[] = [
    ['(L-a) a skill of the second library is searched with the plugin library, placed by rex_assign, fetched and checked by rex_job_plan, cached, and in the brief', secondLibraryLine(flow)],
    ['(L-b) the pinned library whose version moved is held: one line at job open, no search uses it, rex_skill refuses its file', pinnedLine(flow)],
    ['(L-c) the fork in .rex/skills shadows the plugin skill of the same name in rex_skill_search, in rex_skill and in the plan', forkLine(flow)],
    ['(L-f) the outside library that Claude Code does not run is stale, and the job opens and searches the others', staleLine(flow)],
    ['(L-order) the library lines of rex_job_open follow the one order', orderLine(flow)],
    ['(L-server) the plugin library server is this build, and the model is offered no raw library tool', serverLine(flow)],
    ['(L-close) rex_job_close closes the job', closeLine(flow)],
  ]
  const problems = loggedProblems(debugLog)
  const answers = Object.values(TOOL).flatMap(tool => callsWithAnswers(transcript, tool).flatMap(({ use, answer }) => [`${use.name} ${JSON.stringify(use.input)}`, ...(answer?.text.split('\n').map(line => `  ${line}`) ?? ['  no answer']), '']))
  const head = [...layout.setup, ...sessionLines(run, transcript, layout, args), ready, '']
  const verdicts = lines.flatMap(([name, line]) => [`${name}: ${line.verdict}`, ...line.evidence.map(each => `    ${each}`)])
  const text = redacted([...head, ...verdicts, '', `debug log WARN and ERROR lines: ${String(problems.length)}`, ...problems.map(line => `  ${line}`), '', 'every mod tool call and its answer:', ...answers].join('\n'))
  writeFileSync(join(layout.logs, 'report.txt'), `${text}\n`)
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
  process.stdout.write(`plugin: ${PLUGIN_DIR}${isCheckout ? '' : ' (WP9_PLUGIN_DIR: a diagnostic copy, so no line of this run counts for the checkout)'}\nbuild: ${REX_BIN}\n`)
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
  await lintBrief()
} else {
  process.stdout.write(`usage: node run.ts job|lint, got ${asked.join(' ') || 'nothing'}\n`)
  process.exitCode = 2
}
