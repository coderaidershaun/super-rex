// Reads one finished run without writing to it: a filled copy of its temp store, its transcript and its temp repo, and gives the fields that the gate B report compares, as JSON, plus the result diff as text.
// A field that the store of the older arm C record does not hold is written "absent", never a guess.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TEMP_ROOT, isRecord, listOf, runText, sha256OfFile, textOf, textOrNull, valueOf, wordCount } from './common.ts'
import type { Json } from './common.ts'
import { rowsOrNone, storeRows } from './repo.ts'
import { answersOf, transcriptOf } from './transcript.ts'
import type { Transcript } from './transcript.ts'

export const ABSENT = 'absent'
type Absent = typeof ABSENT

/** `rex` is the arm's binary, which fills the copy of the store. */
export type RunPlace = { readonly repo: string; readonly logs: string; readonly startCommit: string; readonly startedAt: string | null; readonly endedAt: string | null; readonly rex: string }

const TOOL = {
  assign: 'mcp__super-rex__rex_assign',
  plan: 'mcp__super-rex__rex_job_plan',
  close: 'mcp__super-rex__rex_job_close',
} as const

const RAW_LIBRARY_PREFIX = 'mcp__plugin_super-rex_library'
/** Brief parts that the mod attaches to a brief and that are not the skills of a task: the stage text of the builder and the tier text. */
const NOT_TASK_SKILLS = new Set(['orchestration-builder', 'rex-agent-prompting', 'rex-deliver'])

function rows(db: string, sql: string): readonly Json[] {
  return rowsOrNone(storeRows(db, sql))
}

function columnsOf(db: string, table: string): ReadonlySet<string> {
  return new Set(rows(db, `SELECT name FROM pragma_table_info('${table}')`).map(row => textOf(row['name'])))
}

function hasTable(db: string, table: string): boolean {
  return rows(db, `SELECT name FROM sqlite_master WHERE type = 'table' AND name = '${table}'`).length > 0
}

function quoted(value: string): string {
  return value.replace(/'/g, "''")
}

type Placement = { readonly item: string; readonly value: string; readonly source: string; readonly declaredBy: string | null | Absent; readonly at: string }

type Placed = { readonly place: 'full' | 'open-when' | 'left out' | 'other'; readonly row: Placement }

/** What one decision row says of one skill or file: `skill` and `language.` rows place it in full, `open_when.` and `file.` rows open-when, `no.` rows leave it out. */
function placedBy(row: Placement): { readonly name: string; readonly placed: Placed } {
  if (row.item === 'skill') return { name: row.value, placed: { place: 'full', row } }
  const at = row.item.indexOf('.')
  const kind = at > 0 ? row.item.slice(0, at) : row.item
  const name = at > 0 ? row.item.slice(at + 1) : row.item
  if (kind === 'language') return { name: row.item, placed: { place: 'full', row } }
  if (kind === 'open_when' || kind === 'file') return { name, placed: { place: 'open-when', row } }
  if (kind === 'no') return { name, placed: { place: 'left out', row } }
  return { name: row.item, placed: { place: 'other', row } }
}

/** Every decision row of each task, in order; the last row of each skill or file says where it ended: in full, open-when or left out. */
function taskPlacements(db: string, job: string): readonly Json[] {
  const hasDeclaredBy = columnsOf(db, 'decision').has('declared_by')
  const sql = `SELECT subject, item, value, source, at${hasDeclaredBy ? ', declared_by' : ''} FROM decision WHERE job_id = '${quoted(job)}' AND subject LIKE 'task:%' ORDER BY at, rowid`
  const bySubject = new Map<string, Placement[]>()
  for (const row of rows(db, sql)) {
    const subject = textOf(row['subject']).slice('task:'.length)
    const placement: Placement = { item: textOf(row['item']), value: textOf(row['value']), source: textOf(row['source']), declaredBy: hasDeclaredBy ? textOrNull(row['declared_by']) : ABSENT, at: textOf(row['at']) }
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), placement])
  }
  return [...bySubject.entries()].map(([task, placements]) => {
    const last = new Map<string, Placed>()
    for (const row of placements) {
      const { name, placed } = placedBy(row)
      last.set(name, placed)
    }
    const ended = [...last.entries()]
    const of = (place: Placed['place']): readonly (readonly [string, Placed])[] => ended.filter(([, placed]) => placed.place === place)
    return {
      task,
      full: of('full').map(([name, { row }]) => ({ skill: name, source: row.source, declared_by: row.declaredBy })),
      open_when: of('open-when').map(([, { row }]) => ({ item: row.item, case: row.value, source: row.source, declared_by: row.declaredBy })),
      left_out: of('left out').map(([name]) => name).sort(),
      other: of('other').map(([name, { row }]) => ({ item: name, value: row.value, source: row.source })),
      rows: placements.length,
    }
  })
}

function planFiles(db: string, job: string): readonly Json[] | Absent {
  if (!hasTable(db, 'plan_file')) return ABSENT
  return rows(db, `SELECT task, skill, file, placement, origin FROM plan_file WHERE job_id = '${quoted(job)}' ORDER BY task, placement, skill, file`)
}

type SkillPart = { readonly name: string; readonly file: string; readonly words: number }

/** The skill elements of the `<skills>` block of one brief, each with the words of its text. */
function skillParts(brief: string): readonly SkillPart[] {
  const block = /<skills>([\s\S]*?)<\/skills>/.exec(brief)?.[1] ?? ''
  const parts: SkillPart[] = []
  for (const match of block.matchAll(/<skill ([^>]*)>([\s\S]*?)<\/skill>/g)) {
    const attributes = match[1] ?? ''
    const name = /name="([^"]*)"/.exec(attributes)?.[1] ?? 'unnamed'
    const file = /file="([^"]*)"/.exec(attributes)?.[1] ?? 'SKILL.md'
    parts.push({ name, file, words: wordCount(match[2] ?? '') })
  }
  return parts
}

function briefs(db: string, job: string): readonly Json[] {
  return rows(db, `SELECT agent_id, role, agent_type, brief, skills_attached, skills_opened, assembled FROM sub_agent_run WHERE job_id = '${quoted(job)}' ORDER BY id`).map(row => {
    const brief = typeof row['brief'] === 'string' ? row['brief'] : ''
    const parts = skillParts(brief)
    const headers = brief
      .split('\n')
      .filter(line => /^Rex-[A-Za-z-]+: /.test(line))
      .slice(0, 6)
    return {
      agent_id: textOf(row['agent_id']),
      role: textOrNull(row['role']),
      agent_type: textOrNull(row['agent_type']),
      assembled: textOrNull(row['assembled']),
      headers,
      skills_attached: textOrNull(row['skills_attached']),
      skills_opened: textOrNull(row['skills_opened']),
      brief_words: wordCount(brief),
      skill_words_total: parts.reduce((sum, part) => sum + part.words, 0),
      skill_words_of_task_skills: parts.filter(part => !NOT_TASK_SKILLS.has(part.name)).reduce((sum, part) => sum + part.words, 0),
      skills: parts,
    }
  })
}

function closeFields(transcript: Transcript, isNewFlow: boolean): Json {
  const answer = answersOf(transcript, TOOL.close).at(-1)
  if (answer === undefined) {
    return { answered: false, open_when: isNewFlow ? [] : ABSENT, missed: [], extra: [] }
  }
  const lines = answer.split('\n').map(line => line.trim())
  const starting = (prefix: string): readonly string[] => lines.filter(line => line.startsWith(prefix))
  return {
    answered: true,
    status: valueOf(answer, 'status') ?? ABSENT,
    spent_usd: valueOf(answer, 'spent_usd') ?? ABSENT,
    cost_of_record_usd: valueOf(answer, 'cost_of_record_usd') ?? ABSENT,
    runs: valueOf(answer, 'runs') ?? ABSENT,
    degraded: valueOf(answer, 'degraded') ?? ABSENT,
    open_when: isNewFlow ? starting('open_when.') : ABSENT,
    missed: starting('missed.'),
    extra: starting('extra.'),
    kept: starting('kept.'),
    removed: starting('removed.'),
  }
}

function capFields(transcript: Transcript, isNewFlow: boolean): Json | Absent {
  if (!isNewFlow) return ABSENT
  return {
    rex_assign: answersOf(transcript, TOOL.assign).map(text => ({ cap: valueOf(text, 'cap') ?? ABSENT, cap_from: valueOf(text, 'cap_from') ?? ABSENT })),
    rex_job_plan: answersOf(transcript, TOOL.plan).map(text => ({ cap: valueOf(text, 'cap') ?? ABSENT, status: valueOf(text, 'status') ?? ABSENT })),
  }
}

/** Tasks of the breakdown that are passes: a task line that names `pass <n>`. The rule is a reading of the text, so the text is kept beside the count. */
function passFields(breakdown: string, tasks: readonly string[]): Json {
  const passLines = breakdown.split('\n').filter(line => /\bpass\s*[0-9]+\b/i.test(line))
  return { rule: "breakdown lines that name 'pass <n>'", count: passLines.length, lines: passLines, tasks: tasks.length, task_ids: tasks, breakdown }
}

function spendFields(db: string, job: string, transcript: Transcript): Json {
  const main = rows(db, `SELECT cost_nanodollars, tokens_provisional FROM session_tokens WHERE job_id = '${quoted(job)}'`)[0]
  const subs = rows(db, `SELECT count(*) AS runs, sum(cost_nanodollars) AS nano FROM sub_agent_run WHERE job_id = '${quoted(job)}'`)[0]
  const storeUsd = (Number(main?.['cost_nanodollars'] ?? 0) + Number(subs?.['nano'] ?? 0)) / 1e9
  const fromResult = transcript.result?.['total_cost_usd']
  return {
    result_total_cost_usd: typeof fromResult === 'number' ? fromResult : ABSENT,
    store_usd: Number(storeUsd.toFixed(4)),
    store_rule: 'session_tokens.cost_nanodollars + sum(sub_agent_run.cost_nanodollars) of the job, at list prices',
    session_tokens_provisional: textOf(main?.['tokens_provisional'] ?? ABSENT),
  }
}

function minutesBetween(from: string | null, to: string | null): number | Absent {
  if (from === null || to === null) return ABSENT
  const span = Date.parse(to) - Date.parse(from)
  return Number.isNaN(span) ? ABSENT : Number((span / 60_000).toFixed(2))
}

function diffFields(place: RunPlace, branch: string | null): { readonly fields: Json; readonly patch: string } {
  const env = process.env
  const branches = runText('git', ['-C', place.repo, 'branch', '--list', '--format=%(refname:short) %(objectname)'], place.repo, env).stdout.trim().split('\n')
  if (branch === null || runText('git', ['-C', place.repo, 'rev-parse', '--verify', '--quiet', `${branch}^{commit}`], place.repo, env).status !== 0) {
    return { fields: { base: place.startCommit, head: ABSENT, reason: `no job branch ${branch ?? '(none recorded)'} in the temp repo`, branches }, patch: '' }
  }
  const head = runText('git', ['-C', place.repo, 'rev-parse', branch], place.repo, env).stdout.trim()
  const numstat = runText('git', ['-C', place.repo, 'diff', '--numstat', place.startCommit, head], place.repo, env).stdout.trim()
  const files = numstat === '' ? [] : numstat.split('\n').map(line => line.split('\t'))
  const sum = (index: number): number => files.reduce((total, parts) => total + (Number(parts[index]) || 0), 0)
  const patch = runText('git', ['-C', place.repo, 'diff', place.startCommit, head], place.repo, env).stdout
  return {
    fields: {
      base: place.startCommit,
      branch,
      head,
      commits: Number(runText('git', ['-C', place.repo, 'rev-list', '--count', `${place.startCommit}..${head}`], place.repo, env).stdout.trim()),
      files_changed: files.length,
      insertions: sum(0),
      deletions: sum(1),
      files: files.map(parts => parts[2] ?? ''),
      branches,
      patch_file: 'diff.patch',
    },
    patch,
  }
}

export type Collected = { readonly fields: Json; readonly patch: string }

const STORE_FILES = ['rex.db', 'rex.db-wal', 'rex.db-shm']

function storeHashes(dir: string): string {
  return STORE_FILES.filter(name => existsSync(join(dir, name)))
    .map(name => `${name}=${sha256OfFile(join(dir, name))}`)
    .join(' ')
}

/**
 * A copy of the run's store that `rex job show` of the arm's binary has
 * filled from the session transcripts: a run stopped before its last flush
 * leaves the token, cost, role and brief columns empty, and `rex job show`
 * writes them into the store it shows. So it runs on the copy, and the hashes
 * of the run's own store before and after show that it was not written.
 */
function filledCopy(place: RunPlace, job: string): { readonly db: string; readonly fields: Json } {
  const store = join(place.repo, '.rex')
  const before = storeHashes(store)
  mkdirSync(join(TEMP_ROOT, 'collect'), { recursive: true })
  const copy = mkdtempSync(join(TEMP_ROOT, 'collect', 'store-'))
  for (const name of STORE_FILES.filter(file => existsSync(join(store, file)))) {
    copyFileSync(join(store, name), join(copy, name))
  }
  if (job === '') {
    return { db: join(copy, 'rex.db'), fields: { copy, filled_by: 'nothing: the store holds no job', run_store_before: before, run_store_after: storeHashes(store) } }
  }
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('REX_'))), REX_STORE: copy }
  const shown = runText(place.rex, ['job', 'show', job], place.repo, env)
  return {
    db: join(copy, 'rex.db'),
    fields: {
      copy,
      filled_by: `(cd ${place.repo} && REX_STORE=${copy} ${place.rex} job show ${job}), exit ${String(shown.status)}`,
      cost_usd: valueOf(shown.stdout, 'cost_usd') ?? ABSENT,
      cost_unpriced_requests: valueOf(shown.stdout, 'cost_unpriced_requests') ?? ABSENT,
      tokens_provisional: valueOf(shown.stdout, 'tokens_provisional') ?? ABSENT,
      incomplete: valueOf(shown.stdout, 'incomplete') ?? ABSENT,
      run_store_before: before,
      run_store_after: storeHashes(store),
    },
  }
}

export function collect(place: RunPlace): Collected {
  const original = join(place.repo, '.rex', 'rex.db')
  const firstJob = rows(original, 'SELECT id FROM job ORDER BY created_at').at(-1)
  const copy = filledCopy(place, firstJob === undefined ? '' : textOf(firstJob['id']))
  const db = copy.db
  const transcriptFile = join(place.logs, 'transcript.jsonl')
  const transcript = transcriptOf(existsSync(transcriptFile) ? readFileSync(transcriptFile, 'utf8') : '')
  const meta = Object.fromEntries(rows(db, 'SELECT key, value FROM meta').map(row => [textOf(row['key']), textOf(row['value'])]))
  const isNewFlow = hasTable(db, 'plan_file')
  const jobs = rows(db, 'SELECT id, status, outcome, branch, base, worktree, degraded, orchestrator_name, breakdown, created_at, updated_at FROM job ORDER BY created_at')
  const job = jobs.at(-1)
  const jobId = job === undefined ? '' : textOf(job['id'])
  const transitions = rows(db, `SELECT from_status, to_status, event, at FROM job_transition WHERE job_id = '${quoted(jobId)}' ORDER BY id`)
  const planned = transitions.find(row => row['to_status'] === 'planned')
  const delivered = transitions.find(row => row['to_status'] === 'delivered')
  const tasks = taskPlacements(db, jobId)
  const diff = diffFields(place, job === undefined || job['branch'] === null ? null : textOf(job['branch']))
  const agentCalls = transcript.uses.filter(use => use.name === 'Agent' || use.name === 'Task')
  const denials = listOf(transcript.result?.['permission_denials']).map(denial => (isRecord(denial) ? textOf(denial['tool_name']) : textOf(denial)))
  const lastAt = transitions.at(-1)?.['at']
  const fields: Json = {
    collector: 'gate-b collect 1',
    store: { path: original, read_from: copy.fields, store_version: meta['store_version'] ?? ABSENT, record_version: meta['record_version'] ?? ABSENT, new_flow_tables: isNewFlow },
    jobs_in_store: jobs.length,
    job: job === undefined ? ABSENT : { id: jobId, status: textOf(job['status']), outcome: textOrNull(job['outcome']), branch: textOrNull(job['branch']), base: textOrNull(job['base']), worktree: textOrNull(job['worktree']), degraded: textOrNull(job['degraded']), orchestrator: textOrNull(job['orchestrator_name']), created_at: textOf(job['created_at']), updated_at: textOf(job['updated_at']) },
    reached_planned: { value: planned !== undefined, at: planned === undefined ? null : textOf(planned['at']) },
    closed_delivered: { value: delivered !== undefined, status: job === undefined ? ABSENT : textOf(job['status']), at: delivered === undefined ? null : textOf(delivered['at']) },
    transitions,
    cap_lines: capFields(transcript, isNewFlow),
    tasks,
    plan_file: planFiles(db, jobId),
    briefs: briefs(db, jobId),
    close: closeFields(transcript, isNewFlow),
    agents: { store_runs: rows(db, `SELECT count(*) AS n FROM sub_agent_run WHERE job_id = '${quoted(jobId)}'`)[0]?.['n'] ?? 0, transcript_agent_calls: agentCalls.length },
    passes: passFields(job === undefined ? '' : textOf(job['breakdown'] ?? ''), tasks.map(task => textOf(task['task']))),
    spend: { ...spendFields(db, jobId, transcript), rex_job_show_cost_usd: Number(copy.fields['cost_usd']) || ABSENT },
    wall: {
      job_created_at: job === undefined ? ABSENT : textOf(job['created_at']),
      job_last_transition_at: lastAt === undefined ? ABSENT : textOf(lastAt),
      job_minutes: minutesBetween(job === undefined ? null : textOf(job['created_at']), lastAt === undefined ? null : textOf(lastAt)),
      runner_started_at: place.startedAt ?? ABSENT,
      runner_ended_at: place.endedAt ?? ABSENT,
      runner_minutes: minutesBetween(place.startedAt, place.endedAt),
      result_duration_ms: transcript.result?.['duration_ms'] ?? ABSENT,
    },
    session: { result_subtype: textOf(transcript.result?.['subtype'] ?? ABSENT), num_turns: transcript.result?.['num_turns'] ?? ABSENT, claude_code: textOf(transcript.init?.['claude_code_version'] ?? ABSENT), model: textOf(transcript.init?.['model'] ?? ABSENT) },
    raw_library_calls: transcript.uses.filter(use => use.name.startsWith(RAW_LIBRARY_PREFIX)).length,
    tool_calls: transcript.uses.length,
    permission_denials: denials,
    diff: diff.fields,
  }
  return { fields, patch: diff.patch }
}
