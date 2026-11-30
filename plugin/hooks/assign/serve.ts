// rex_assign: places the skills of each task from the rule rows, the candidates that rex_skill_search recorded for the job, the decision agent's choices and adds, and the repo's overlay, checks the cap, and records every placement with its source and reason.
// Every check runs for every task before the book changes, so a refused call records nothing, and a placement recorded once stays as it was.
import type { EngineInterface, ToolCallResult } from 'claude-code'

import type { RexDecision, RexJob, RexRatings } from '../../types'
import { fail, readBook, recordDecision } from '../book/index'
import type { Caller, ToolEntry } from '../parts'
import { hashText } from '../skills/index'
import { answer, callerOf, deny, jobArgRefusal, runOms } from '../tools/index'
import { isRefusal, oneLine, parseArgs, RATINGS, TOOL } from './args'
import type { Fields } from './args'
import { skillCapOf } from './cap'
import type { SkillCap } from './cap'
import { identityOf, itemOf, placeTask } from './place'
import type { Placement, TaskArgs } from './place'
import { ASSIGNED_SOURCES as ASSIGNED } from './sources'
import { parseOverlay, parseTable } from './table'
import type { AssignTable, Overlay, Read } from './table'

export { TOOL }

/** The role whose agent may assign the skills of its job, besides the builder. */
export const DECISION_ROLE = 'decision-maker'

const ENGINE_KEYS = new Set(['tool', 'tool_use_id', 'agentId', 'requestMeta', 'consent'])

/** Who may call it: a builder for its own job, or the decision agent of the job, by plan role or, before a plan, by its brief's Task line. */
function callerProblem(caller: Caller, run: { readonly role: string | null; readonly task: string | null } | undefined): string | null {
  const job = caller.job
  const isDecisionAgent = caller.kind === 'agent' && job !== null && (run?.role === DECISION_ROLE || (job.plan === null && run?.task === DECISION_ROLE))
  if ((caller.kind === 'builder' && job !== null) || isDecisionAgent) {
    return null
  }
  return `${TOOL}: only a builder or the ${DECISION_ROLE} agent of its job may call it, got ${caller.kind}`
}

async function readText($: EngineInterface, path: string): Promise<Read<string>> {
  try {
    return { ok: true, value: await $.fs.read(path) }
  } catch (error) {
    if (error instanceof Error) {
      return { ok: false, problem: `${path} could not be read: ${error.message}` }
    }
    throw error
  }
}

type Rules = { readonly table: AssignTable; readonly overlay: Overlay | null }

/** The plugin's rule rows and the job repo's overlay, or the refusal text of a broken one. */
async function rulesFor($: EngineInterface, job: RexJob): Promise<Read<Rules>> {
  const tablePath = `${$.plugin.root}/assign/table.json`
  const broken = (problem: string, file: string): Read<Rules> => ({ ok: false, problem: `${TOOL}: the assignment table is broken, got ${problem}; fix ${file}` })
  const text = await readText($, tablePath)
  if (!text.ok) return broken(text.problem, 'assign/table.json of the plugin')
  const table = parseTable(text.value, await hashText(text.value))
  if (!table.ok) return broken(table.problem, 'assign/table.json of the plugin')
  const overlayPath = `${job.repo}/.rex/assign.json`
  if (!(await $.fs.exists(overlayPath))) return { ok: true, value: { table: table.value, overlay: null } }
  const overlayText = await readText($, overlayPath)
  if (!overlayText.ok) return broken(overlayText.problem, overlayPath)
  const overlay = parseOverlay(overlayText.value, await hashText(overlayText.value))
  switch (overlay.kind) {
    case 'overlay':
      return { ok: true, value: { table: table.value, overlay: overlay.overlay } }
    case 'broken':
      return broken(overlay.problem, overlayPath)
    case 'format-1':
      return {
        ok: false,
        problem: `${TOOL}: ${overlayPath} is in the form of the old assignment table, got format 1; it needs format 2: {"format": 2, "add": [{"skill", "placement", "for", "reason"}], "remove": [{"skill", "reason"}]}, or no file; tell the person: until then no job of this repo can assign skills`,
      }
    default:
      return assertNever(overlay)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled overlay read: ${JSON.stringify(value)}`)
}

/** The first table and overlay this job was assigned with; a later one would mix two tables in one plan. */
function versionProblem(job: RexJob, rules: Rules): string | null {
  const overlayVersion = rules.overlay?.overlayVersion ?? null
  const earlier = job.decisions.find(
    decision => (decision.tableVersion !== null && decision.tableVersion !== rules.table.tableVersion) || (decision.overlayVersion !== null && decision.overlayVersion !== overlayVersion),
  )
  if (earlier === undefined) {
    return null
  }
  const versions = (tableVersion: string | null, overlay: string | null) => `table ${tableVersion ?? 'none'} and overlay ${overlay ?? 'none'}`
  return `${TOOL}: job ${job.id} was assigned with ${versions(earlier.tableVersion, earlier.overlayVersion)}, got ${versions(rules.table.tableVersion, overlayVersion)}; give each change as an override of rex_job_plan`
}

function ratingsText(ratings: RexRatings): string {
  return `rated intelligence ${ratings.intelligence}, reliability ${ratings.reliability}, consequence ${ratings.consequence}, verification ${ratings.verification}`
}

/** The decision of one placement; an add or an overlay placement has an id of its own, so it never takes the id of a candidate's placement. */
async function decisionOf(job: string, task: string, placement: Placement): Promise<RexDecision> {
  const subject = `task:${task}`
  const { item, value } = itemOf(placement)
  const parts = [job, subject, item, item === 'skill' ? value : '', ...(placement.isOverride ? ['override'] : [])]
  return {
    assignmentId: await hashText(parts.join('|')),
    subject,
    item,
    value,
    source: placement.source,
    reason: oneLine(placement.reason),
    tableVersion: placement.tableVersion,
    overlayVersion: placement.overlayVersion,
    candidate: placement.candidate,
    declaredBy: placement.declaredBy,
  }
}

function nameOf(decision: RexDecision): string {
  const identity = identityOf(decision)
  return identity === null ? decision.item : identity.file === null ? identity.skill : `${identity.skill}/${identity.file}`
}

/** The lines of one task from the book: its skills in full with each language file after its skill, its open-when items, what it leaves out, and the source of each. */
function taskLines(job: RexJob, task: TaskArgs): readonly string[] {
  const latest = new Map<string, RexDecision>()
  for (const decision of job.decisions) {
    if (decision.subject === `task:${task.id}` && ASSIGNED.includes(decision.source) && identityOf(decision) !== null) {
      latest.set(nameOf(decision), decision)
    }
  }
  const own = [...latest.values()]
  const languages = own.filter(decision => decision.item.startsWith('language.'))
  const full = own.filter(decision => decision.item === 'skill').flatMap(decision => [decision, ...languages.filter(language => identityOf(language)?.skill === decision.value)])
  const skills = [...full, ...languages.filter(language => !full.includes(language))]
  const opens = own.filter(decision => decision.item.startsWith('open_when.') || decision.item.startsWith('file.'))
  const left = own.filter(decision => decision.item.startsWith('no.'))
  return [
    `task.${task.id}.skills=${skills.length === 0 ? 'none' : skills.map(nameOf).join(',')}`,
    ...opens.map(decision => `task.${task.id}.open_when.${nameOf(decision)}=${decision.value}`),
    ...(left.length === 0 ? [] : [`task.${task.id}.left_out=${left.map(nameOf).join(',')}`]),
    ...[...skills, ...opens, ...left].map(decision => `source.${task.id}.${nameOf(decision)}=${decision.source}`),
  ]
}

async function refuse($: EngineInterface, text: string, argument: string): Promise<ToolCallResult> {
  await fail($, { kind: 'bad-argument', tool: TOOL, argument, value: text })
  return deny(text)
}

/** The placements of every task, or the first refusal: nothing is recorded until each task passed every check. */
function placeAll(job: RexJob, rules: Rules, cap: SkillCap, tasks: readonly TaskArgs[]): readonly { readonly task: TaskArgs; readonly placements: readonly Placement[] }[] | string {
  const placed: { readonly task: TaskArgs; readonly placements: readonly Placement[] }[] = []
  for (const task of tasks) {
    const one = placeTask({ job, table: rules.table, overlay: rules.overlay, cap }, task)
    if (!one.ok) return one.refused
    placed.push({ task, placements: one.placements })
  }
  return placed
}

export async function serveAssign($: EngineInterface, event: { readonly agentId?: string }): Promise<ToolCallResult> {
  const book = await readBook($)
  const caller = await callerOf($, event.agentId)
  const run = book.runs.find(each => each.agentId === event.agentId)
  const problem = callerProblem(caller, run)
  const job = caller.job
  if (problem !== null || job === null) {
    await fail($, { kind: 'caller-not-allowed', tool: TOOL, caller: caller.kind })
    return deny(problem ?? `${TOOL}: only a builder may call it, got ${caller.kind}`)
  }
  const args: Fields = Object.fromEntries(Object.entries(event).filter(([key]) => !ENGINE_KEYS.has(key)))
  const jobText = jobArgRefusal(TOOL, args['job'], job)
  if (jobText !== null) return refuse($, jobText, 'job')
  const parsed = parseArgs(args, job)
  if (isRefusal(parsed)) return refuse($, parsed.refused, 'arguments')
  const cap = await skillCapOf($, job.repo)
  if (!cap.ok) return refuse($, `${TOOL}: ${cap.problem}`, 'cap')
  const rules = await rulesFor($, job)
  if (!rules.ok) return refuse($, rules.problem, 'table')
  const versionText = versionProblem(job, rules.value)
  if (versionText !== null) return refuse($, versionText, 'table')
  const placed = placeAll(job, rules.value, cap.value, parsed.tasks)
  if (typeof placed === 'string') return refuse($, placed, 'tasks')

  const roles: { readonly role: string; readonly agent: string; readonly ratings: RexRatings }[] = []
  for (const role of parsed.roles) {
    const oms = await runOms($, { prefs: job.prefs, ratings: role.ratings })
    if (!oms.ok) {
      return deny(`${TOOL}: rex oms refused role ${role.role}, got ${oms.line}; call it again`)
    }
    roles.push({ role: role.role, agent: oms.agent, ratings: role.ratings })
  }
  for (const { task, placements } of placed) {
    for (const placement of placements) {
      const decision = await decisionOf(job.id, task.id, placement)
      const isKept = job.decisions.some(old => old.subject === decision.subject && nameOf(old) === nameOf(decision) && old.item === decision.item && old.value === decision.value)
      if (!isKept) await recordDecision($, job.id, decision)
    }
  }
  for (const role of roles) {
    const subject = `role:${role.role}`
    const assignmentId = await hashText([job.id, subject, 'grid_agent', ratingsText(role.ratings)].join('|'))
    const grid: RexDecision = { assignmentId, subject, item: 'grid_agent', value: `super-rex:${role.agent}`, source: 'decision-agent', reason: ratingsText(role.ratings), tableVersion: null, overlayVersion: null, candidate: null, declaredBy: null }
    await recordDecision($, job.id, grid)
  }
  const recorded = (await readBook($)).jobs.find(each => each.id === job.id) ?? job
  const capLines = [`cap=${String(cap.value.cap)}`, `cap_from=${cap.value.from}`]
  return answer([...capLines, ...parsed.tasks.flatMap(task => taskLines(recorded, task)), ...roles.map(role => `role.${role.role}=super-rex:${role.agent}`)])
}

const CHOICE = {
  type: 'object',
  properties: {
    skill: { type: 'string', description: 'The skill name of a candidate, or of an open-when item that a skill in full declares.' },
    file: { type: 'string', description: 'A file of its card; left out, the skill.' },
    place: { type: 'string', enum: ['full', 'open-when', 'no'] },
    when: { type: 'string', description: 'The case in which the agent opens it. Needed for open-when, unless the card gives the case of the file.' },
    confirm: { type: 'string', enum: ['yes', 'no'], description: 'Needed for a keyword candidate (tier C).' },
    reason: { type: 'string', description: 'One line: why.' },
  },
  required: ['skill', 'place', 'reason'],
} as const

const ADD = {
  type: 'object',
  properties: {
    skill: { type: 'string', description: 'A skill that no search of the job returned, such as a listed skill. With file, it can be a candidate whose card does not list that file.' },
    file: { type: 'string', description: 'A .md file of it; left out, its SKILL.md.' },
    place: { type: 'string', enum: ['full', 'open-when'] },
    when: { type: 'string', description: 'The case. Needed for open-when.' },
    reason: { type: 'string', description: 'One line: why.' },
  },
  required: ['skill', 'place', 'reason'],
} as const

export const ASSIGN_TOOL: ToolEntry = {
  name: TOOL,
  description: [
    "Records the skills of your job's tasks from the candidates that rex_skill_search returned.",
    'For each task, give id, role, writes_code and langs.',
    'Give choices over its candidates: place full, open-when (with when) or no, each with a reason.',
    'A keyword candidate (tier C) also needs confirm yes or no.',
    'A candidate that you do not name takes the placement of its card.',
    'A choice can also name an open-when item that a skill in full declares.',
    'Such a choice puts it in full, gives it another case, or leaves it out.',
    'A skill that no search returned goes under add, with a reason.',
    'A task or role that reviews work that it did not write gets rex-pr-review that way.',
    'Each task can have at most cap skills in full (the cap= line). Open-when items and language files do not count.',
    'First call: roles []. Last call: the same tasks and choices, with every role. It answers the role.<role>= lines.',
  ].join(' '),
  inputSchema: {
    type: 'object',
    properties: {
      job: { type: 'string', description: 'Your own job id; left out, your own job.' },
      tasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'The task id of the work breakdown; a lead or a role with no task gives its role name.' },
            role: { type: 'string' },
            writes_code: { type: 'boolean', description: 'True when the task writes or changes code.' },
            langs: { type: 'array', items: { type: 'string' }, description: 'The languages of its code, as rex codebase --only names them; left out, the languages of the job.' },
            request: { type: 'string', description: 'The id of the rex_skill_search request whose candidates the choices are over; left out, the task id.' },
            choices: { type: 'array', items: CHOICE },
            add: { type: 'array', items: ADD },
          },
          required: ['id', 'role', 'writes_code'],
        },
      },
      roles: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            role: { type: 'string' },
            intelligence: { type: 'string', enum: [...RATINGS] },
            reliability: { type: 'string', enum: [...RATINGS] },
            consequence: { type: 'string', enum: [...RATINGS] },
            verification: { type: 'string', enum: [...RATINGS] },
          },
          required: ['role', 'intelligence', 'reliability', 'consequence', 'verification'],
        },
      },
    },
    required: ['tasks', 'roles'],
  },
  isDeferred: true,
  callers: ['builder', 'agent'],
}
