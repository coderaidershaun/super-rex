// Runs the live proof that a fresh headless builder of this branch, given only a small fix with no setting, plans a job at the default cap of 3 and gives its reviewer rex-pr-review from search.
// Usage: node tests/fixtures/wp10-live/run.ts, or node tests/fixtures/wp10-live/run.ts check <temp repo> to read the verdicts of a finished run again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MARKER_ENV, PLUGIN_DIR, REX_BIN, REX_DIR, TOOL, WORKTREE, cut, errorText, isRecord, jsonOf, listOf, promptOf, textOf, valueOf } from './proof.ts'
import type { Line } from './proof.ts'
import { homeLine, homeStore, newRepo, sessionEnv, tiedVariables } from './repo.ts'
import type { Repo } from './repo.ts'
import { builderTexts, callsOf, resultOf, runSession, sessionArgs, transcriptOf } from './session.ts'
import type { Ending, Run, Transcript } from './session.ts'
import { capLine, decisionLine, homeStoreLine, plannedLine, promptLine, searchLine, spendLine } from './verdicts.ts'
import type { Flow } from './verdicts.ts'

function sessionFacts(transcript: Transcript): readonly string[] {
  const init = transcript.init
  const plugins = listOf(init?.['plugins']).filter(isRecord).filter(plugin => plugin['name'] === 'super-rex')
  const servers = listOf(init?.['mcp_servers']).filter(isRecord).filter(server => textOf(server['name']).includes('super-rex'))
  const denials = listOf(transcript.result?.['permission_denials']).map(denial => (isRecord(denial) ? textOf(denial['tool_name']) : textOf(denial)))
  return [
    `claude ${textOf(init?.['claude_code_version'] ?? 'unknown')}, model ${textOf(init?.['model'] ?? 'unknown')}, permission mode ${textOf(init?.['permissionMode'] ?? 'unknown')}`,
    `super-rex plugins at init: ${JSON.stringify(plugins)}`,
    `super-rex MCP servers at init: ${JSON.stringify(servers)}`,
    `permission denials: ${denials.length === 0 ? 'none' : denials.join(', ')}`,
    `tool calls: ${transcript.uses.map(use => `${use.name}${use.parent === null ? '' : ` in ${use.parent}`}`).join(', ')}`,
    ...builderTexts(transcript).map(text => `builder text: ${cut(text.replace(/\n/g, ' | '), 400)}`),
  ]
}

/** What a run leaves beside its transcript, so its verdicts can be read again from the saved transcript and the kept store. */
type SavedRun = {
  readonly dir: string
  readonly marker: string
  readonly setup: readonly string[]
  readonly exit: string
  readonly ending: Ending
  readonly plannedSeen: string | null
  readonly startedAt: string
  readonly endedAt: string
  readonly homeBefore: string
  readonly homeAfter: string
}

async function runOnce(): Promise<readonly Line[]> {
  const home = homeStore()
  const homeBefore = homeLine(home)
  const repo = newRepo()
  const prompt = promptOf(repo.marker)
  writeFileSync(join(repo.logs, 'prompt.txt'), `${prompt}\n`)
  const args = sessionArgs(prompt, join(repo.logs, 'debug.log'))
  process.stdout.write(`marker: ${repo.marker}\ntemp repo: ${repo.dir}\nsession started at ${new Date().toISOString()}\n`)
  const run = await runSession(args, repo)
  const homeAfter = homeLine(home)
  writeFileSync(join(repo.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(repo.logs, 'stderr.txt'), run.stderr)
  const saved: SavedRun = { dir: repo.dir, marker: repo.marker, setup: repo.setup, exit: run.exit, ending: run.ending, plannedSeen: run.plannedSeen, startedAt: run.startedAt, endedAt: run.endedAt, homeBefore, homeAfter }
  writeFileSync(join(repo.logs, 'run.json'), `${JSON.stringify(saved, null, 2)}\n`)
  return report(repo, run, args, prompt, homeBefore, homeAfter)
}

function savedRunOf(value: unknown): SavedRun | string {
  if (!isRecord(value)) return 'run.json holds no object'
  const { dir, marker, exit, ending, plannedSeen, startedAt, endedAt, homeBefore, homeAfter } = value
  if (ending !== 'stopped at planned' && ending !== 'time limit' && ending !== 'ended by itself') return `run.json ending is ${textOf(ending)}`
  const texts = [dir, marker, exit, startedAt, endedAt, homeBefore, homeAfter]
  if (!texts.every(each => typeof each === 'string') || (plannedSeen !== null && typeof plannedSeen !== 'string')) return 'run.json lacks a text field'
  return {
    dir: textOf(dir),
    marker: textOf(marker),
    setup: listOf(value['setup']).map(textOf),
    exit: textOf(exit),
    ending,
    plannedSeen: typeof plannedSeen === 'string' ? plannedSeen : null,
    startedAt: textOf(startedAt),
    endedAt: textOf(endedAt),
    homeBefore: textOf(homeBefore),
    homeAfter: textOf(homeAfter),
  }
}

/** Reads the verdicts of a finished run again, from `<repo>-logs/run.json`, its transcript and its temp store. */
function checkAgain(dir: string): readonly Line[] {
  const logs = `${dir}-logs`
  const saved = savedRunOf(jsonOf(readFileSync(join(logs, 'run.json'), 'utf8')))
  if (typeof saved === 'string') throw new Error(`cannot read ${join(logs, 'run.json')}: ${saved}`)
  const repo: Repo = { dir, db: join(dir, '.rex', 'rex.db'), logs, marker: saved.marker, env: sessionEnv(dir, saved.marker), setup: saved.setup }
  const stdout = readFileSync(join(logs, 'transcript.jsonl'), 'utf8')
  const run: Run = { stdout, stderr: readFileSync(join(logs, 'stderr.txt'), 'utf8'), exit: saved.exit, ending: saved.ending, plannedSeen: saved.plannedSeen, startedAt: saved.startedAt, endedAt: saved.endedAt }
  const prompt = readFileSync(join(logs, 'prompt.txt'), 'utf8').trimEnd()
  return report(repo, run, sessionArgs(prompt, join(logs, 'debug.log')), prompt, saved.homeBefore, saved.homeAfter)
}

function report(repo: Repo, run: Run, args: readonly string[], prompt: string, homeBefore: string, homeAfter: string): readonly Line[] {
  const transcript = transcriptOf(run.stdout)
  const opened = callsOf(transcript, TOOL.open).map(use => resultOf(transcript, use.id)).find(result => result !== null && !result.isError)
  const jobId = valueOf(opened?.text ?? '', 'job') ?? ''
  const flow: Flow = { repo, run, transcript, jobId, prompt, promptFile: join(repo.logs, 'prompt.txt'), homeBefore, homeAfter }
  const lines: readonly (readonly [string, Line])[] = [
    ['(a) the prompt is the slash command and a small request, with no skill name and no tool argument', promptLine(flow)],
    ['(b) the nested job reached status=planned', plannedLine(flow)],
    ['(c) rex_assign and rex_job_plan answer cap=3 and cap_from=default', capLine(flow)],
    ['(d) a rex_skill_search answer holds rex-pr-review for the reviewer request', searchLine(flow)],
    ['(e) the decision of the reviewer task places rex-pr-review from search, not from add or an override', decisionLine(flow)],
    ['(f) the spend and the time of the nested session are under the limits', spendLine(flow)],
    ['(g) the home store change time and user_version are equal before and after', homeStoreLine(flow)],
  ]
  const head = [
    `plugin: ${PLUGIN_DIR}`,
    `build: ${REX_BIN}`,
    ...repo.setup,
    `command: (cd ${repo.dir} && PATH=${REX_DIR}:$PATH REX_STORE=${join(repo.dir, '.rex')} ${MARKER_ENV}=${repo.marker} claude ${args.map(arg => JSON.stringify(arg)).join(' ')})`,
    `temp repo: ${repo.dir}`,
    `runner files: ${repo.logs}`,
    `REX_, CLAUDE and marker variables of the session: ${tiedVariables(repo)}`,
    `job: ${jobId === '' ? 'none' : jobId}`,
    ...sessionFacts(transcript),
    '',
  ]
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
  try {
    const lines = await runOnce()
    process.exitCode = lines.some(line => line.verdict.startsWith('FAILED')) ? 1 : 0
  } catch (error) {
    process.stdout.write(`the runner failed: ${errorText(error)}\n`)
    process.exitCode = 2
  }
}

const asked = process.argv.slice(2)
if (asked.length === 0) {
  await main()
} else if (asked.length === 2 && asked[0] === 'check' && asked[1] !== undefined) {
  const lines = checkAgain(asked[1])
  process.exitCode = lines.some(line => line.verdict.startsWith('FAILED')) ? 1 : 0
} else {
  process.stdout.write(`usage: node run.ts, or node run.ts check <temp repo>, got ${asked.join(' ')}\n`)
  process.exitCode = 2
}
