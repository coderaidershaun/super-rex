// rex_job_plan, and the call to rex oms that gives each role its grid agent.
// The plan reads the placements that rex_assign recorded, checks the cap again, and records only files that it fetched, checked and cached.
import type { EngineInterface, ToolCallResult } from 'claude-code'

import type { RexDecision, RexJob, RexOpenWhen, RexRating, RexRatings, RexRole, RexTask } from '../../types'
import { overCap, skillCapOf } from '../assign/cap'
import { identityOf } from '../assign/place'
import { ASSIGNED_SOURCES as ASSIGNED } from '../assign/sources'
import { amendPlan, fail, planJob, readBook, recordDecision } from '../book/index'
import type { RexFailure } from '../book/index'
import type { ToolEntry } from '../parts'
import { fetchPlanFiles, planFiles } from '../skills/fetch'
import { hashText, skillPlaces } from '../skills/index'
import { newestCard } from '../skills/sources'
import { argsOf, field, isRefused, objectList, optionalText, optionalTextList, textArg, word } from './args'
import type { Args, Refused } from './args'
import { jsonField, readBinary } from './binary'
import { callerIn, callerRefusal, jobArgRefusal } from './caller'
import { answer, deny } from './text'

export type OmsInput = { readonly prefs: RexJob['prefs']; readonly ratings: RexRatings }
export type OmsAnswer = { readonly ok: true; readonly agent: string; readonly conflict: readonly string[]; readonly version: number } | { readonly ok: false; readonly line: string }

export function omsArgv(input: OmsInput): readonly string[] {
  const { prefs, ratings } = input
  return [
    'rex', 'oms', '--json',
    '--duration', prefs.duration ?? 'none',
    '--budget', prefs.budget ?? 'none',
    '--autonomy', prefs.autonomy ?? 'none',
    '--intelligence', ratings.intelligence,
    '--reliability', ratings.reliability,
    '--consequence', ratings.consequence,
    '--verification', ratings.verification,
  ]
}

/** Reads the one JSON line of `rex oms --json`; anything that is not its shape is a refusal with the text seen. */
export function omsAnswerOf(stdout: string): OmsAnswer {
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch (error) {
    return { ok: false, line: `rex oms printed no JSON, got ${stdout.slice(0, 80)} (${error instanceof Error ? error.name : 'Error'})` }
  }
  const agent = jsonField(parsed, 'agent')
  const conflict = jsonField(parsed, 'conflict')
  const version = jsonField(parsed, 'version')
  const isConflictList = Array.isArray(conflict) && conflict.every((item: unknown) => typeof item === 'string')
  if (typeof agent !== 'string' || !isConflictList || typeof version !== 'number') {
    return { ok: false, line: `rex oms answered no agent, conflict and version, got ${stdout.slice(0, 80)}` }
  }
  return { ok: true, agent, conflict: conflict.map(String), version }
}

export async function runOms($: EngineInterface, input: OmsInput): Promise<OmsAnswer> {
  const read = await readBinary($, omsArgv(input))
  return read.ok ? omsAnswerOf(read.stdout) : { ok: false, line: read.line }
}

const TOOL = 'rex_job_plan'
const RATINGS: readonly RexRating[] = ['low', 'medium', 'high', 'none']

type PlanArgs = {
  readonly orchestrator: string
  readonly breakdown: string
  readonly tasks: readonly RexTask[]
  readonly roles: readonly { readonly role: string; readonly ratings: RexRatings }[]
  readonly overrides: readonly { readonly subject: string; readonly item: string; readonly value: string; readonly reason: string }[]
  readonly isAmend: boolean
}

function taskOf(item: Args): RexTask | Refused {
  const todo = 'give each task id, role, skills and open_when'
  const id = textArg(TOOL, item, 'id', todo)
  const role = textArg(TOOL, item, 'role', todo)
  const skills = optionalTextList(TOOL, item, 'skills')
  const opens = field(item, 'open_when') === undefined ? [] : objectList(TOOL, item, 'open_when', 'give each open_when skill and when')
  if (isRefused(id)) return id
  if (isRefused(role)) return role
  if (isRefused(skills)) return skills
  if (isRefused(opens)) return opens
  const openWhen: RexOpenWhen[] = []
  for (const open of opens) {
    const skill = textArg(TOOL, open, 'skill', 'name the skill to open')
    const when = textArg(TOOL, open, 'when', 'say in which case the agent opens it')
    const file = optionalText(TOOL, open, 'file', 'name a .md file inside the skill')
    if (isRefused(skill)) return skill
    if (isRefused(when)) return when
    if (isRefused(file)) return file
    openWhen.push({ skill, file, when, origin: 'added' })
  }
  return { id, role, skills, openWhen }
}

function roleOf(item: Args): { readonly role: string; readonly ratings: RexRatings } | Refused {
  const role = textArg(TOOL, item, 'role', 'give each role its name and four ratings')
  const intelligence = word(TOOL, item, 'intelligence', RATINGS)
  const reliability = word(TOOL, item, 'reliability', RATINGS)
  const consequence = word(TOOL, item, 'consequence', RATINGS)
  const verification = word(TOOL, item, 'verification', RATINGS)
  if (isRefused(role)) return role
  if (isRefused(intelligence)) return intelligence
  if (isRefused(reliability)) return reliability
  if (isRefused(consequence)) return consequence
  if (isRefused(verification)) return verification
  return { role, ratings: { intelligence, reliability, consequence, verification } }
}

function planArgs(args: Args): PlanArgs | Refused {
  const orchestrator = textArg(TOOL, args, 'orchestrator', 'name the orchestrator and its version')
  const breakdown = textArg(TOOL, args, 'breakdown', 'give the work breakdown as text')
  const taskItems = objectList(TOOL, args, 'tasks', 'give a list of tasks')
  const roleItems = objectList(TOOL, args, 'roles', 'give a list of roles')
  const overrideItems = field(args, 'overrides') === undefined ? [] : objectList(TOOL, args, 'overrides', 'give each override subject, item, value and reason')
  if (isRefused(orchestrator)) return orchestrator
  if (isRefused(breakdown)) return breakdown
  if (isRefused(taskItems)) return taskItems
  if (isRefused(roleItems)) return roleItems
  if (isRefused(overrideItems)) return overrideItems
  const tasks: RexTask[] = []
  for (const item of taskItems) {
    const task = taskOf(item)
    if (isRefused(task)) return task
    tasks.push(task)
  }
  const roles: { readonly role: string; readonly ratings: RexRatings }[] = []
  for (const item of roleItems) {
    const role = roleOf(item)
    if (isRefused(role)) return role
    roles.push(role)
  }
  const overrides: PlanArgs['overrides'][number][] = []
  for (const item of overrideItems) {
    const todo = 'give each override subject, item, value and reason'
    const subject = textArg(TOOL, item, 'subject', todo)
    const name = textArg(TOOL, item, 'item', todo)
    const value = textArg(TOOL, item, 'value', todo)
    const reason = textArg(TOOL, item, 'reason', todo)
    if (isRefused(subject)) return subject
    if (isRefused(name)) return name
    if (isRefused(value)) return value
    if (isRefused(reason)) return reason
    overrides.push({ subject, item: name, value, reason })
  }
  return { orchestrator, breakdown, tasks, roles, overrides, isAmend: field(args, 'amend') === true }
}

/**
 * A task's skills from what rex_assign and the overrides recorded for it, in
 * record order: the last decision of each identity wins, at the place of its
 * first; `no.` items are left out. Items `skill` and `language.` give the
 * skills in full, each language file right after its skill; `open_when.` and
 * `file.` give the open-when items, `declared` when a skill's card declared
 * them. Null when nothing was recorded for the task.
 */
export function assignedSkills(decisions: readonly RexDecision[], task: RexTask): RexTask | null {
  const own = decisions.filter(decision => decision.subject === `task:${task.id}` && ASSIGNED.includes(decision.source))
  if (own.length === 0) {
    return null
  }
  const last = new Map<string, RexDecision>()
  for (const decision of own) {
    const identity = identityOf(decision)
    if (identity !== null) {
      last.set(`${identity.skill}/${identity.file ?? ''}`, decision)
    }
  }
  const placed = [...last.values()]
  const languageFiles = placed.filter(decision => decision.item.startsWith('language.')).map(decision => decision.item.slice('language.'.length))
  const inFull = placed.filter(decision => decision.item === 'skill').map(decision => decision.value)
  const skills = inFull.flatMap(skill => [skill, ...languageFiles.filter(path => path.startsWith(`${skill}/`))])
  // A language file whose skill is not in full is kept at the end, so the plan's own check refuses it and the builder sees it.
  const orphans = languageFiles.filter(path => !inFull.some(skill => path.startsWith(`${skill}/`)))
  const openWhen = placed.flatMap((decision): RexOpenWhen[] => {
    const identity = identityOf(decision)
    const isOpen = decision.item.startsWith('open_when.') || decision.item.startsWith('file.')
    return identity === null || !isOpen ? [] : [{ skill: identity.skill, file: identity.file, when: decision.value, origin: decision.declaredBy === null || decision.declaredBy === undefined ? 'added' : 'declared' }]
  })
  return { ...task, skills: [...skills, ...orphans], openWhen }
}

/** An override of rex_job_plan names its value in its id, so a new case for an item is a new decision that is recorded after the earlier one and wins. */
async function overrideId(job: string, override: PlanArgs['overrides'][number]): Promise<string> {
  return hashText([job, override.subject, override.item, override.value, 'override'].join('|'))
}

type Refusal = { readonly text: string; readonly failure: RexFailure }

type Capped = { readonly ok: true; readonly cap: number } | { readonly ok: false; readonly refusal: Refusal }

/** The cap in force when every task is within it; else the first task over it, or the cap setting's own problem. Language files do not count. */
async function cappedTasks($: EngineInterface, job: RexJob, tasks: readonly RexTask[]): Promise<Capped> {
  const cap = await skillCapOf($, job.repo)
  if (!cap.ok) {
    return { ok: false, refusal: { text: `${TOOL}: ${cap.problem}`, failure: { kind: 'bad-argument', tool: TOOL, argument: 'skill_cap', value: cap.problem } } }
  }
  for (const task of tasks) {
    const over = overCap(task.id, task.skills.filter(entry => !entry.includes('/')), cap.value)
    if (over !== null) {
      return { ok: false, refusal: { text: `${TOOL}: ${over}`, failure: { kind: 'bad-argument', tool: TOOL, argument: 'tasks', value: over } } }
    }
  }
  return { ok: true, cap: cap.value.cap }
}

/** A `<skill>/<file>` entry of a task's skills must be a language file, by the newest card of the skill, of a skill the task has in full. */
function languageProblem(job: RexJob, tasks: readonly RexTask[]): Refusal | null {
  for (const task of tasks) {
    for (const entry of task.skills.filter(each => each.includes('/'))) {
      const slash = entry.indexOf('/')
      const skill = entry.slice(0, slash)
      const file = entry.slice(slash + 1)
      const failure: RexFailure = { kind: 'bad-argument', tool: TOOL, argument: 'skills', value: entry }
      if (!task.skills.includes(skill)) {
        return { text: `${TOOL}: task ${task.id} names ${entry} in skills, got no ${skill} in full in task ${task.id}; a file in skills must be a language file of a skill that the task has in full`, failure }
      }
      const listed = newestCard(job, skill)?.card.files.find(each => each.path === file)
      if (listed === undefined) {
        return { text: `${TOOL}: task ${task.id} names ${entry} in skills, got no card of job ${job.id} that lists it as a language file; give it in open_when with its case`, failure }
      }
      if (listed.role !== 'language') {
        return { text: `${TOOL}: task ${task.id} names ${entry} in skills, got a ${listed.role} file; give it in open_when with its case`, failure }
      }
    }
  }
  return null
}

async function refused($: EngineInterface, refusal: Refusal): Promise<ToolCallResult> {
  await fail($, refusal.failure)
  return deny(refusal.text)
}

export async function serveJobPlan($: EngineInterface, event: { readonly agentId?: string }, entry: ToolEntry): Promise<ToolCallResult> {
  const book = await readBook($)
  const caller = callerIn(book, event.agentId)
  const callerText = callerRefusal(entry, caller)
  const job = caller.job
  if (callerText !== null || job === null) {
    await fail($, { kind: 'caller-not-allowed', tool: TOOL, caller: caller.kind })
    return deny(callerText ?? `${TOOL}: only a builder may call it, got ${caller.kind}`)
  }
  const args = argsOf(event)
  const jobText = jobArgRefusal(TOOL, field(args, 'job'), job)
  const parsed = planArgs(args)
  const refusal = jobText ?? (isRefused(parsed) ? parsed.refused : null)
  if (refusal !== null || isRefused(parsed)) {
    await fail($, { kind: 'bad-argument', tool: TOOL, argument: 'arguments', value: refusal ?? '' })
    return deny(refusal ?? '')
  }
  if (job.plan !== null && !parsed.isAmend) {
    return deny(`${TOOL}: job ${job.id} has a plan already, got a second plan; call it with amend: true to replace the rows it names`)
  }
  const roleNames = new Set([...parsed.roles.map(role => role.role), ...(job.plan?.roles.map(role => role.role) ?? [])])
  const orphan = parsed.tasks.find(task => !roleNames.has(task.role))
  if (orphan !== undefined) {
    return deny(`${TOOL}: task ${orphan.id} names role ${orphan.role}, got no such role in roles; add the role with its ratings`)
  }
  const roles: RexRole[] = []
  for (const role of parsed.roles) {
    const oms = await runOms($, { prefs: job.prefs, ratings: role.ratings })
    if (!oms.ok) {
      return deny(`${TOOL}: rex oms refused role ${role.role}, got ${oms.line}; call it again`)
    }
    roles.push({ role: role.role, ratings: role.ratings, gridAgent: oms.agent, conflict: oms.conflict.length === 0 ? null : oms.conflict.join(','), omsVersion: oms.version })
  }
  // The overrides of this call count for its own plan; they are recorded only after every check passed, so a refused plan changes nothing.
  const overrides: RexDecision[] = []
  for (const override of parsed.overrides) {
    overrides.push({ assignmentId: await overrideId(job.id, override), subject: override.subject, item: override.item, value: override.value, source: 'override', reason: override.reason, tableVersion: null, overlayVersion: null })
  }
  const newOverrides = overrides.filter(decision => !job.decisions.some(old => old.assignmentId === decision.assignmentId))
  const decisions = [...job.decisions, ...newOverrides]
  const tasks = parsed.tasks.map(task => assignedSkills(decisions, task) ?? task)
  const capped = await cappedTasks($, job, tasks)
  if (!capped.ok) {
    return refused($, capped.refusal)
  }
  const language = languageProblem(job, tasks)
  if (language !== null) {
    return refused($, language)
  }
  const files = await fetchPlanFiles($, job, await skillPlaces($, job), planFiles(tasks))
  if (!files.ok) {
    return refused($, { text: files.refused, failure: files.failure })
  }
  for (const decision of newOverrides) {
    await recordDecision($, job.id, decision)
  }
  if (job.plan === null) {
    await planJob($, job.id, { orchestrator: parsed.orchestrator, breakdown: parsed.breakdown, tasks, roles, manifest: files.manifest })
  } else {
    await amendPlan($, job.id, { tasks, roles, manifest: files.manifest })
  }
  const planned = (await readBook($)).jobs.find(each => each.id === job.id) ?? job
  const roleLines = (planned.plan?.roles ?? roles).flatMap(role => [
    `role.${role.role}=super-rex:${role.gridAgent}`,
    ...(role.conflict === null ? [] : [`conflict.${role.role}=${role.conflict}`]),
  ])
  return answer([
    `job=${job.id}`,
    `status=${planned.status}`,
    `orchestrator=${planned.plan?.orchestrator ?? parsed.orchestrator}`,
    ...roleLines,
    `cap=${String(capped.cap)}`,
    `manifest_files=${String(planned.plan?.manifest.length ?? files.manifest.length)}`,
    `fetched=${String(files.fetched)}`,
    `cached=${String(files.cached)}`,
    `from_folder=${String(files.fromFolder)}`,
  ])
}
