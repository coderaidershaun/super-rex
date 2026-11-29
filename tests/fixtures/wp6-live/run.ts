// Runs the live proof that rex_skill_search, called through the real super-rex mod in a headless Claude Code session, gets its answer from the real library server, and that a job keeps the call in its store.
// Each mode starts one nested session in a new temp Git repo with its own store, then prints the evidence and one verdict for each of its lines of RESULTS.md. Usage: node tests/fixtures/wp6-live/run.ts nojob|job|master|lint
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runJob, runMaster, runNoJob } from './modes.ts'
import { decisionBrief, workerBrief } from './prompts.ts'
import { LIBRARY_DIR, PLUGIN_DIR, REX_BIN, WORKTREE, errorText, isRecord, listOf } from './proof.ts'
import type { Mode } from './proof.ts'
import { newRepo } from './repo.ts'
import { directHead } from './session.ts'

/** Runs the mod's own brief check on both briefs of the job run, with no session, so a brief the mod would send back is caught before a run is paid for. */
async function lintBriefs(): Promise<void> {
  const module: unknown = await import(join(PLUGIN_DIR, 'hooks', 'pipeline', 'lint.ts'))
  const lint = isRecord(module) ? module['lintFindings'] : undefined
  if (typeof lint !== 'function') {
    process.stdout.write('plugin/hooks/pipeline/lint.ts has no lintFindings\n')
    process.exitCode = 2
    return
  }
  const marker = randomUUID()
  let findings = 0
  for (const [name, brief] of [['decision', decisionBrief(marker)], ['worker', workerBrief(marker)]] as const) {
    const found: unknown = lint(brief, null)
    const list = listOf(found).map(String)
    findings += list.length
    process.stdout.write(`${name} brief: ${list.length === 0 ? 'no findings' : list.join('; ')}\n${brief}\n\n`)
  }
  process.exitCode = findings === 0 ? 0 : 1
}

async function main(mode: Mode): Promise<void> {
  if (!existsSync(REX_BIN)) {
    process.stdout.write(`no ${REX_BIN}; run cargo build in ${WORKTREE} first\n`)
    process.exitCode = 2
    return
  }
  const head = directHead()
  const isCheckout = PLUGIN_DIR === join(WORKTREE, 'plugin')
  process.stdout.write(`mode: ${mode}\nplugin: ${PLUGIN_DIR}${isCheckout ? '' : ' (WP6_PLUGIN_DIR: a diagnostic copy, so no line of this run counts for the checkout)'}\nhead, direct from ${REX_BIN} for ${LIBRARY_DIR}: ${JSON.stringify(head)}\n`)
  const repo = newRepo(mode)
  try {
    const lines = mode === 'nojob' ? await runNoJob(repo, head) : mode === 'job' ? await runJob(repo, head) : await runMaster(repo)
    process.exitCode = lines.some(line => line.verdict.startsWith('FAILED')) ? 1 : 0
  } catch (error) {
    process.stdout.write(`the runner failed: ${errorText(error)}\n`)
    process.exitCode = 2
  }
}

const asked = process.argv.slice(2)
const mode = asked[0]
if (asked.length === 1 && (mode === 'nojob' || mode === 'job' || mode === 'master')) {
  await main(mode)
} else if (asked.length === 1 && mode === 'lint') {
  await lintBriefs()
} else {
  process.stdout.write(`usage: node run.ts nojob|job|master|lint, got ${asked.join(' ') || 'nothing'}\n`)
  process.exitCode = 2
}
