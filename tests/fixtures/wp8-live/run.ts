// Runs the live proof that a fresh headless builder, given only a small request, reaches a planned job through rex_skill_search and rex_assign with choices, as the skill text of this checkout teaches it.
// Mode default runs with no cap setting (cap 6 from the default), mode session with REX_SKILL_CAP=3. Usage: node tests/fixtures/wp8-live/run.ts default|session
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PLUGIN_DIR, PROMPT, REX_BIN, TOOL, WORKTREE, cut, errorText, isRecord, jsonOf, listOf, textOf, valueOf } from './proof.ts'
import type { CapMode, Line } from './proof.ts'
import { homeStore, mtimeLine, newRepo, sessionEnv, tiedVariables } from './repo.ts'
import type { Repo } from './repo.ts'
import { builderTexts, callsOf, resultOf, runSession, sessionArgs, transcriptOf } from './session.ts'
import type { Ending, Run, Transcript } from './session.ts'
import { assignLine, capLine, endingLine, plannedLine, refusalLine, searchLine, spendLine } from './verdicts.ts'
import type { Flow } from './verdicts.ts'

function sessionFacts(transcript: Transcript): readonly string[] {
  const init = transcript.init
  const plugins = listOf(init?.['plugins']).filter(isRecord).filter(plugin => plugin['name'] === 'super-rex')
  const denials = listOf(transcript.result?.['permission_denials']).map(denial => (isRecord(denial) ? textOf(denial['tool_name']) : textOf(denial)))
  return [
    `claude ${textOf(init?.['claude_code_version'] ?? 'unknown')}, model ${textOf(init?.['model'] ?? 'unknown')}, permission mode ${textOf(init?.['permissionMode'] ?? 'unknown')}`,
    `super-rex plugins at init: ${JSON.stringify(plugins)}`,
    `permission denials: ${denials.length === 0 ? 'none' : denials.join(', ')}`,
    `tool calls: ${transcript.uses.map(use => `${use.name}${use.parent === null ? '' : ` in ${use.parent}`}`).join(', ')}`,
    ...builderTexts(transcript).map(text => `builder text: ${cut(text.replace(/\n/g, ' | '), 400)}`),
  ]
}

async function runOnce(mode: CapMode): Promise<readonly Line[]> {
  const home = homeStore()
  const homeBefore = mtimeLine(home)
  const repo = newRepo(mode)
  const args = sessionArgs(join(repo.logs, 'debug.log'))
  const run = await runSession(args, repo)
  writeFileSync(join(repo.logs, 'transcript.jsonl'), run.stdout)
  writeFileSync(join(repo.logs, 'stderr.txt'), run.stderr)
  const saved: SavedRun = { mode, dir: repo.dir, setup: repo.setup, exit: run.exit, ending: run.ending, plannedSeen: run.plannedSeen, homeBefore }
  writeFileSync(join(repo.logs, 'run.json'), `${JSON.stringify(saved, null, 2)}\n`)
  return report(repo, run, args, homeBefore)
}

/** What a run leaves beside its transcript, so its verdicts can be read again from the saved transcript and the kept store. */
type SavedRun = { readonly mode: CapMode; readonly dir: string; readonly setup: readonly string[]; readonly exit: string; readonly ending: Ending; readonly plannedSeen: string | null; readonly homeBefore: string }

function savedRunOf(value: unknown): SavedRun | string {
  if (!isRecord(value)) return 'run.json holds no object'
  const { mode, dir, exit, ending, plannedSeen, homeBefore } = value
  if (mode !== 'default' && mode !== 'session') return `run.json mode is ${textOf(mode)}, expected default or session`
  if (ending !== 'stopped at planned' && ending !== 'time limit' && ending !== 'ended by itself') return `run.json ending is ${textOf(ending)}`
  if (typeof dir !== 'string' || typeof exit !== 'string' || typeof homeBefore !== 'string' || (plannedSeen !== null && typeof plannedSeen !== 'string')) return 'run.json lacks dir, exit, homeBefore or plannedSeen'
  return { mode, dir, setup: listOf(value['setup']).map(textOf), exit, ending, plannedSeen, homeBefore }
}

/** Reads the verdicts of a finished run again, from `<repo>-logs/run.json`, its transcript and its temp store. */
function checkAgain(dir: string): readonly Line[] {
  const logs = `${dir}-logs`
  const saved = savedRunOf(jsonOf(readFileSync(join(logs, 'run.json'), 'utf8')))
  if (typeof saved === 'string') throw new Error(`cannot read ${join(logs, 'run.json')}: ${saved}`)
  const repo: Repo = { mode: saved.mode, dir, db: join(dir, '.rex', 'rex.db'), logs, env: sessionEnv(saved.mode), setup: saved.setup }
  const stdout = readFileSync(join(logs, 'transcript.jsonl'), 'utf8')
  const run: Run = { stdout, stderr: readFileSync(join(logs, 'stderr.txt'), 'utf8'), exit: saved.exit, ending: saved.ending, plannedSeen: saved.plannedSeen }
  return report(repo, run, sessionArgs(join(logs, 'debug.log')), saved.homeBefore)
}

function report(repo: Repo, run: Run, args: readonly string[], homeBefore: string): readonly Line[] {
  const mode = repo.mode
  const home = homeStore()
  const transcript = transcriptOf(run.stdout)
  const opened = callsOf(transcript, TOOL.open).map(use => resultOf(transcript, use.id)).find(result => result !== null && !result.isError)
  const jobId = valueOf(opened?.text ?? '', 'job') ?? ''
  const flow: Flow = { repo, run, transcript, jobId }
  const lines: readonly (readonly [string, Line])[] = [
    ['(V1) the nested job reaches status=planned', plannedLine(flow)],
    ['(V2) the temp store records a rex_skill_search call of the decision agent and one of the challenger', searchLine(flow)],
    ['(V3) rex_assign was called with choices and no answers', assignLine(flow)],
    ['(V4) no refusal F14 happened', refusalLine(flow)],
    [`(V5) the cap= line is ${mode === 'default' ? '6 with cap_from=default' : '3 with cap_from=session'}`, capLine(flow)],
    ['(V6) how the run ended', endingLine(flow)],
    ['(V7) the spend of the run', spendLine(flow)],
  ]
  const head = [
    ...repo.setup,
    `command: (cd ${repo.dir} && PATH=${join(WORKTREE, 'target', 'debug')}:$PATH ${mode === 'session' ? 'REX_SKILL_CAP=3 ' : ''}claude ${args.map(arg => JSON.stringify(arg)).join(' ')})`,
    `prompt, whole: ${PROMPT}`,
    `temp repo: ${repo.dir}`,
    `runner files: ${repo.logs}`,
    `REX_ and CLAUDE variables of the session: ${tiedVariables(repo)}`,
    `job: ${jobId === '' ? 'none' : jobId}`,
    ...sessionFacts(transcript),
    `home store before: ${homeBefore}`,
    `home store after: ${mtimeLine(home)}`,
    '',
  ]
  const text = [...head, ...lines.flatMap(([name, line]) => [`${name}: ${line.verdict}`, ...line.evidence.map(each => `    ${each}`)])].join('\n')
  writeFileSync(join(repo.logs, 'report.txt'), `${text}\n`)
  process.stdout.write(`${text}\n`)
  return lines.map(([, line]) => line)
}

async function main(mode: CapMode): Promise<void> {
  if (!existsSync(REX_BIN)) {
    process.stdout.write(`no ${REX_BIN}; run cargo build in ${WORKTREE} first\n`)
    process.exitCode = 2
    return
  }
  process.stdout.write(`plugin: ${PLUGIN_DIR}\nbuild: ${REX_BIN}\nmode: ${mode}\n`)
  try {
    const lines = await runOnce(mode)
    process.exitCode = lines.some(line => line.verdict.startsWith('FAILED')) ? 1 : 0
  } catch (error) {
    process.stdout.write(`the runner failed: ${errorText(error)}\n`)
    process.exitCode = 2
  }
}

const asked = process.argv.slice(2)
if (asked.length === 1 && (asked[0] === 'default' || asked[0] === 'session')) {
  await main(asked[0])
} else if (asked.length === 2 && asked[0] === 'check' && asked[1] !== undefined) {
  const lines = checkAgain(asked[1])
  process.exitCode = lines.some(line => line.verdict.startsWith('FAILED')) ? 1 : 0
} else {
  process.stdout.write(`usage: node run.ts default|session, or node run.ts check <temp repo>, got ${asked.join(' ') || 'nothing'}\n`)
  process.exitCode = 2
}
