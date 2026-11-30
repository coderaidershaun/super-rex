// Prints the fields of each gate B run and one comparison table per request, read only from the raw results under results/<label>/; it writes nothing.
// Usage: node tests/fixtures/gate-b/summary.ts [results folder]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { RESULTS_DIR, REQUEST_IDS, isRecord, jsonOf, listOf, textOf } from './common.ts'
import type { Json } from './common.ts'

const PLANNING_ROLES = new Set(['decision-maker', 'decision-challenger'])

type RunResult = { readonly label: string; readonly run: Json; readonly collected: Json; readonly acceptance: Json }

function jsonFile(file: string): Json {
  if (!existsSync(file)) return {}
  const parsed = jsonOf(readFileSync(file, 'utf8'))
  return isRecord(parsed) ? parsed : {}
}

function field(record: unknown, ...path: readonly string[]): unknown {
  let value: unknown = record
  for (const key of path) {
    value = isRecord(value) ? value[key] : undefined
  }
  return value
}

function shown(value: unknown): string {
  if (value === undefined) return 'absent'
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(2)
  return textOf(value)
}

function readRuns(dir: string): readonly RunResult[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter(label => existsSync(join(dir, label, 'run.json')))
    .sort()
    .map(label => ({ label, run: jsonFile(join(dir, label, 'run.json')), collected: jsonFile(join(dir, label, 'collect.json')), acceptance: jsonFile(join(dir, label, 'acceptance.json')) }))
}

function workerBriefs(collected: Json): readonly Json[] {
  return listOf(collected['briefs'])
    .filter(isRecord)
    .filter(brief => !PLANNING_ROLES.has(textOf(brief['role'])))
}

function closeList(collected: Json, key: string): readonly string[] | 'absent' {
  const value = field(collected, 'close', key)
  return value === 'absent' ? 'absent' : listOf(value).map(textOf)
}

function countOf(list: readonly string[] | 'absent', test: (line: string) => boolean = () => true): string {
  return list === 'absent' ? 'absent' : String(list.filter(test).length)
}

function fullPerTask(collected: Json): readonly string[] {
  const planFiles = field(collected, 'plan_file')
  if (Array.isArray(planFiles)) {
    const byTask = new Map<string, string[]>()
    for (const row of planFiles.filter(isRecord).filter(row => row['placement'] === 'full')) {
      const task = textOf(row['task'])
      byTask.set(task, [...(byTask.get(task) ?? []), row['file'] === 'SKILL.md' ? textOf(row['skill']) : `${textOf(row['skill'])}/${textOf(row['file'])}`])
    }
    return [...byTask.entries()].map(([task, skills]) => `${task}: ${skills.join(', ')}`)
  }
  return listOf(collected['tasks'])
    .filter(isRecord)
    .map(task => `${textOf(task['task'])}: ${listOf(task['full']).map(one => (isRecord(one) ? `${textOf(one['skill'])} (${textOf(one['source'])})` : textOf(one))).join(', ')}`)
}

function maxFull(collected: Json): number {
  return Math.max(0, ...listOf(collected['tasks']).filter(isRecord).map(task => listOf(task['full']).length))
}

function openWhenCount(collected: Json): number {
  return listOf(collected['tasks'])
    .filter(isRecord)
    .reduce((sum, task) => sum + listOf(task['open_when']).length, 0)
}

function runLines(result: RunResult): readonly string[] {
  const { run, collected, acceptance } = result
  const openWhen = closeList(collected, 'open_when')
  const workers = workerBriefs(collected)
  return [
    `## ${result.label} (arm ${shown(run['arm'])}, ${shown(run['request'])})`,
    `- plugin: ${shown(field(run, 'plugin', 'commit'))}; binary: ${shown(field(run, 'binary', 'version'))} of ${shown(field(run, 'binary', 'commit'))}; runner commit: ${shown(run['runner_commit'])}`,
    `- ending: ${shown(field(run, 'run', 'ending'))}, exit ${shown(field(run, 'run', 'exit'))}; job ${shown(field(collected, 'job', 'id'))} status ${shown(field(collected, 'job', 'status'))}`,
    `- reached planned: ${shown(field(collected, 'reached_planned', 'value'))}; closed delivered: ${shown(field(collected, 'closed_delivered', 'value'))}`,
    `- cap lines: ${JSON.stringify(collected['cap_lines'] ?? 'absent')}`,
    ...fullPerTask(collected).map(line => `- in full, ${line}`),
    ...listOf(collected['tasks'])
      .filter(isRecord)
      .map(task => `- open-when, ${textOf(task['task'])}: ${listOf(task['open_when']).map(one => (isRecord(one) ? `${textOf(one['item'])} (${textOf(one['source'])}${one['declared_by'] === 'absent' ? ', declared_by absent' : one['declared_by'] === null ? '' : `, declared by ${textOf(one['declared_by'])}`})` : textOf(one))).join('; ') || 'none'}`),
    ...workers.map(brief => `- worker brief ${textOf(brief['agent_id'])} (${textOf(brief['role'])}): ${shown(brief['skill_words_of_task_skills'])} words of task skill text, ${shown(brief['skill_words_total'])} words in <skills>`),
    `- close open_when lines: ${openWhen === 'absent' ? 'absent' : openWhen.join('; ') || 'none'}`,
    `- close missed: ${closeList(collected, 'missed') === 'absent' ? 'absent' : listOf(field(collected, 'close', 'missed')).map(textOf).join('; ') || 'none'}; extra: ${listOf(field(collected, 'close', 'extra')).map(textOf).join('; ') || 'none'}`,
    `- agents: ${shown(field(collected, 'agents', 'store_runs'))} in the store; passes: ${shown(field(collected, 'passes', 'count'))} of ${shown(field(collected, 'passes', 'tasks'))} tasks`,
    `- spend: result record ${shown(field(collected, 'spend', 'result_total_cost_usd'))} USD, store ${shown(field(collected, 'spend', 'store_usd'))} USD, rex job show ${shown(field(collected, 'spend', 'rex_job_show_cost_usd'))} USD, close spent_usd ${shown(field(collected, 'close', 'spent_usd'))}`,
    `- wall: job ${shown(field(collected, 'wall', 'job_minutes'))} min, runner ${shown(field(collected, 'wall', 'runner_minutes'))} min`,
    `- diff: ${shown(field(collected, 'diff', 'files_changed'))} files, +${shown(field(collected, 'diff', 'insertions'))} -${shown(field(collected, 'diff', 'deletions'))}`,
    `- acceptance: ${acceptance['total'] === undefined ? shown(acceptance['not_run']) : `${shown(acceptance['passed'])} passed, ${shown(acceptance['failed'])} failed of ${shown(acceptance['total'])}; own tests ${shown(field(acceptance, 'ownTests', 'passed'))} passed, ${shown(field(acceptance, 'ownTests', 'failed'))} failed`}`,
    `- raw library calls: ${shown(collected['raw_library_calls'])}; permission denials: ${listOf(collected['permission_denials']).length}`,
    '',
  ]
}

const COLUMNS = ['run', 'arm', 'delivered', 'hidden pass', 'own tests', 'USD', 'minutes', 'agents', 'passes', 'max full', 'open-when', 'opened', 'not opened', 'missed', 'extra', 'worker skill words (max)', 'diff +/-'] as const

function tableRow(result: RunResult): readonly string[] {
  const { run, collected, acceptance } = result
  const openWhen = closeList(collected, 'open_when')
  const words = workerBriefs(collected).map(brief => Number(brief['skill_words_of_task_skills'] ?? 0))
  const spend = Math.max(...['result_total_cost_usd', 'store_usd', 'rex_job_show_cost_usd'].map(key => Number(field(collected, 'spend', key)) || 0))
  return [
    result.label,
    shown(run['arm']),
    shown(field(collected, 'closed_delivered', 'value')),
    acceptance['total'] === undefined ? 'not run' : `${shown(acceptance['passed'])}/${shown(acceptance['total'])}`,
    acceptance['total'] === undefined ? 'not run' : `${shown(field(acceptance, 'ownTests', 'passed'))}/${String(Number(field(acceptance, 'ownTests', 'passed') ?? 0) + Number(field(acceptance, 'ownTests', 'failed') ?? 0))}`,
    spend.toFixed(2),
    shown(field(collected, 'wall', 'runner_minutes')),
    shown(field(collected, 'agents', 'store_runs')),
    shown(field(collected, 'passes', 'count')),
    String(maxFull(collected)),
    String(openWhenCount(collected)),
    countOf(openWhen, line => line.endsWith(',opened')),
    countOf(openWhen, line => line.endsWith(',not_opened')),
    countOf(closeList(collected, 'missed')),
    countOf(closeList(collected, 'extra')),
    words.length === 0 ? 'none' : String(Math.max(...words)),
    `+${shown(field(collected, 'diff', 'insertions'))}/-${shown(field(collected, 'diff', 'deletions'))}`,
  ]
}

function table(results: readonly RunResult[]): readonly string[] {
  const sorted = [...results].sort((a, b) => textOf(a.run['arm']).localeCompare(textOf(b.run['arm'])) || a.label.localeCompare(b.label))
  return [`| ${COLUMNS.join(' | ')} |`, `| ${COLUMNS.map(() => '---').join(' | ')} |`, ...sorted.map(result => `| ${tableRow(result).join(' | ')} |`)]
}

function main(dir: string): void {
  const runs = readRuns(dir)
  const lines = [`# Gate B results from ${dir}: ${String(runs.length)} runs`, '', ...runs.flatMap(runLines)]
  for (const request of REQUEST_IDS) {
    const ofRequest = runs.filter(result => result.run['request'] === request)
    lines.push(`# Comparison, ${request} (${String(ofRequest.length)} runs)`, '', ...(ofRequest.length === 0 ? ['no runs'] : table(ofRequest)), '')
  }
  process.stdout.write(`${lines.join('\n')}\n`)
}

main(process.argv[2] ?? RESULTS_DIR)
