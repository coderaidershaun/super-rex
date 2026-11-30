// Places the skills of one task: the rule rows, the candidates of its current search chain with the decision agent's choices, the items its skills in full declare, the adds and the overlay, then the cap and the placements an earlier call recorded.
// Pure, so every check runs for every task before rex_assign records anything, and the same book and arguments always give the same placements.
import type { RexCandidate, RexCandidateRef, RexDecision, RexJob, RexSearchedRequest } from '../../types'
import { isOwnLibrary } from '../search/libraries'
import { overCap } from './cap'
import type { SkillCap } from './cap'
import { rulePlacements } from './rules'
import type { TaskFacts } from './rules'
import { ASSIGNED_SOURCES } from './sources'
import type { AssignTable, Overlay, OverlayFor } from './table'

export type Place = 'full' | 'open-when' | 'no'

export type Choice = {
  readonly skill: string
  readonly file: string | null
  readonly place: Place
  readonly when: string | null
  readonly confirm: 'yes' | 'no' | null
  readonly reason: string
}

export type AddArg = { readonly skill: string; readonly file: string | null; readonly place: 'full' | 'open-when'; readonly when: string | null; readonly reason: string }

export type TaskArgs = TaskFacts & { readonly request: string; readonly choices: readonly Choice[]; readonly add: readonly AddArg[] }

/** One placement of one identity (skill, file) on the task, with everything its decision records. */
export type Placement = {
  readonly skill: string
  readonly file: string | null
  readonly place: Place
  /** The case of an open-when item, the language of a language file; null otherwise. */
  readonly when: string | null
  readonly language: string | null
  readonly source: RexDecision['source']
  readonly reason: string
  readonly tableVersion: string | null
  readonly overlayVersion: string | null
  readonly candidate: RexCandidateRef | null
  readonly declaredBy: string | null
  /** An add or an overlay placement, whose assignment id marks it as an override. */
  readonly isOverride: boolean
  /** Where it came from, as a refusal of an add names it. */
  readonly origin: string
}

export type Context = { readonly job: RexJob; readonly table: AssignTable; readonly overlay: Overlay | null; readonly cap: SkillCap }

export type Placed = { readonly ok: true; readonly placements: readonly Placement[] } | { readonly ok: false; readonly refused: string }

type Found = { readonly card: RexCandidate; readonly ref: RexCandidateRef }

/** The text of a refusal, which the caller answers in place of any record. */
type Refused = { readonly refused: string }

const TIER_SOURCE = { A: 'rule', B: 'declared', C: 'keyword' } as const

const NONE = { language: null, tableVersion: null, overlayVersion: null, candidate: null, declaredBy: null, isOverride: false } as const

function refused(text: string): Refused {
  return { refused: `rex_assign: ${text}` }
}

function isRefused(value: unknown): value is Refused {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'refused') === 'string'
}

function keyOf(skill: string, file: string | null): string {
  return `${skill}/${file ?? 'SKILL.md'}`
}

function nameOf(skill: string, file: string | null): string {
  return file === null ? skill : `${skill}/${file}`
}

function assertNever(value: never): never {
  throw new Error(`unhandled value: ${JSON.stringify(value)}`)
}

/** The record item and value of a placement: `skill`, `language.<skill>/<file>`, `open_when.<skill>`, `file.<skill>/<file>` or `no.<name>`. */
export function itemOf(placement: Placement): { readonly item: string; readonly value: string } {
  const name = nameOf(placement.skill, placement.file)
  switch (placement.place) {
    case 'full':
      return placement.file === null ? { item: 'skill', value: placement.skill } : { item: `language.${name}`, value: placement.language ?? '' }
    case 'open-when':
      return { item: placement.file === null ? `open_when.${name}` : `file.${name}`, value: placement.when ?? '' }
    case 'no':
      return { item: `no.${name}`, value: 'no' }
    default:
      return assertNever(placement.place)
  }
}

/** The identity of a recorded placement, or null for an item that places nothing, such as an answer or a grid agent. */
export function identityOf(decision: RexDecision): { readonly skill: string; readonly file: string | null } | null {
  if (decision.item === 'skill') return { skill: decision.value, file: null }
  const prefix = ['language.', 'open_when.', 'file.', 'no.'].find(each => decision.item.startsWith(each))
  if (prefix === undefined) return null
  const rest = decision.item.slice(prefix.length)
  const slash = rest.indexOf('/')
  return slash < 0 ? { skill: rest, file: null } : { skill: rest.slice(0, slash), file: rest.slice(slash + 1) }
}

/** The current chain of a request: the newest call with no cursor by the builder or the decision-maker, and each later call of theirs with a cursor. */
function currentChain(job: RexJob, request: string): readonly RexSearchedRequest[] | null {
  const own = (job.searched ?? []).filter(entry => entry.request === request && (entry.by ?? 'decision-maker') !== 'decision-challenger')
  const start = own.map(entry => entry.continues === true).lastIndexOf(false)
  return start < 0 ? null : own.slice(start).filter((entry, index) => index === 0 || entry.continues === true)
}

/** Each skill of the chain once, in chain order, with the newest call's candidate. */
function chainCandidates(chain: readonly RexSearchedRequest[]): readonly Found[] {
  const found = new Map<string, Found>()
  for (const entry of chain) {
    for (const card of entry.candidates) {
      found.set(card.skill, { card, ref: { call: entry.call, request: entry.request, rank: card.rank } })
    }
  }
  return [...found.values()]
}

/** A candidate of any search of the job, newest call first. */
function anyCandidate(job: RexJob, skill: string): Found | undefined {
  const searched = job.searched ?? []
  for (let index = searched.length - 1; index >= 0; index -= 1) {
    const entry = searched[index]
    const card = entry?.candidates.find(each => each.skill === skill)
    if (entry !== undefined && card !== undefined) {
      return { card, ref: { call: entry.call, request: entry.request, rank: card.rank } }
    }
  }
  return undefined
}

function forHolds(target: OverlayFor, task: TaskFacts): boolean {
  switch (target.kind) {
    case 'every-task':
      return true
    case 'writes-code':
      return task.writesCode
    case 'role':
      return task.role === target.role
    default:
      return assertNever(target)
  }
}

/** The working list of one task's placements, at most one for each identity, in the order the steps placed them. */
class Placements {
  private readonly list: Placement[] = []

  get(skill: string, file: string | null): Placement | undefined {
    return this.list.find(one => keyOf(one.skill, one.file) === keyOf(skill, file))
  }

  push(placement: Placement): void {
    this.list.push(placement)
  }

  replace(old: Placement, placement: Placement): void {
    this.list[this.list.indexOf(old)] = placement
  }

  keep(isKept: (one: Placement) => boolean): void {
    const kept = this.list.filter(isKept)
    this.list.splice(0, this.list.length, ...kept)
  }

  all(): readonly Placement[] {
    return [...this.list]
  }

  hasInFull(skill: string): boolean {
    return this.list.some(one => one.skill === skill && one.file === null && one.place === 'full')
  }
}

type Base = Omit<Placement, 'place' | 'when' | 'reason'>

/** The placement a choice gives: its place, its case (or the item's own), its reason. */
function chosen(task: TaskArgs, choice: Choice, base: Base, ownCase: string | null): Placement | Refused {
  const when = choice.when ?? ownCase
  if (choice.place === 'open-when' && when === null) {
    return refused(`task ${task.id} places ${nameOf(choice.skill, choice.file)} open-when with no case, got when none; give when: the case in which the agent opens it`)
  }
  return { ...base, place: choice.place, when: choice.place === 'open-when' ? when : null, reason: choice.reason }
}

function ruleSkillRefusal(task: TaskArgs, skill: string): Refused {
  return refused(`task ${task.id} leaves out rule skill ${skill}, got place no; a rule skill stays: give it place open-when with its case if the cap is full`)
}

/** A candidate's placement: the choice that names it, else its card's own placement; a keyword candidate with no choice is unanswered. */
function placeCandidate(task: TaskArgs, found: Found, choice: Choice | undefined): Placement | Refused | 'unanswered' {
  const { card, ref } = found
  const base: Base = { ...NONE, skill: card.skill, file: null, source: TIER_SOURCE[card.tier], candidate: ref, origin: `a candidate of request ${ref.request}` }
  if (choice === undefined) {
    if (card.tier === 'C') return 'unanswered'
    const place = card.placement ?? 'full'
    // A card can give no why: an outside library's is not kept, because its text is data. The reason and the open-when case are then the mod's own words, so a person reads why and an agent reads when.
    const reason = card.why === '' ? `${TIER_SOURCE[card.tier]} candidate of library ${card.library}` : card.why
    const ownCase = card.why === '' ? `the task needs ${card.skill} of library ${card.library}` : card.why
    return { ...base, place, when: place === 'open-when' ? ownCase : null, reason }
  }
  if (card.tier === 'C' && choice.place !== 'no' && choice.confirm !== 'yes') {
    return refused(`task ${task.id} places keyword candidate ${card.skill} with no yes, got confirm ${choice.confirm ?? 'none'}; answer its question with confirm yes and a reason, or give it place no with confirm no`)
  }
  if (card.tier === 'A' && choice.place === 'no') {
    return ruleSkillRefusal(task, card.skill)
  }
  return chosen(task, choice, base, null)
}

function chooseRuleSkill(task: TaskArgs, rule: Placement, choice: Choice): Placement | Refused {
  return choice.place === 'no' ? ruleSkillRefusal(task, rule.skill) : chosen(task, choice, rule, null)
}

type Declared = { readonly skill: string; readonly file: string | null; readonly place: 'full' | 'open-when'; readonly when: string | null; readonly language: string | null; readonly reason: string; readonly role: string | null }

/** The items that one skill in full declares on its card, in the order: language files, topic and code files with a case, open_when entries. */
function declaredOf(card: RexCandidate, langs: readonly string[]): readonly Declared[] {
  const skill = card.skill
  const languages = card.files.flatMap((file): Declared[] =>
    file.role === 'language' && file.language !== null && langs.includes(file.language)
      ? [{ skill, file: file.path, place: 'full', when: null, language: file.language, reason: `declared by ${skill}: language ${file.language}`, role: 'language' }]
      : [],
  )
  const topics = card.files.flatMap((file): Declared[] =>
    file.role !== 'language' && file.when !== null ? [{ skill, file: file.path, place: 'open-when', when: file.when, language: null, reason: `declared by ${skill}`, role: file.role }] : [],
  )
  const opens = card.openWhen.map((open): Declared => {
    const listed = open.skill === skill ? card.files.find(file => file.path === open.file) : undefined
    return { skill: open.skill, file: open.file, place: 'open-when', when: open.when, language: null, reason: `declared by ${skill}`, role: listed?.role ?? null }
  })
  return [...languages, ...topics, ...opens]
}

/**
 * The card whose items a skill in full declares: the card of its own candidate
 * when the plugin or a local folder gave it, else the newest card of the skill
 * from one of those. A card of an outside library declares nothing, because
 * its text is data.
 */
function ownCard(job: RexJob, skill: string, chainCards: readonly Found[]): RexCandidate | undefined {
  const own = chainCards.find(found => found.card.skill === skill)?.card
  if (own !== undefined) {
    return isOwnLibrary(own.library) ? own : undefined
  }
  const searched = job.searched ?? []
  for (let index = searched.length - 1; index >= 0; index -= 1) {
    const card = searched[index]?.candidates.find(each => each.skill === skill && isOwnLibrary(each.library))
    if (card !== undefined) return card
  }
  return undefined
}

/** True when a skill in full placed so far declares the identity that the choice names, so R3 places it. */
function declaresIt(context: Context, task: TaskArgs, placed: Placements, chainCards: readonly Found[], choice: Choice): boolean {
  return placed
    .all()
    .filter(one => one.place === 'full' && one.file === null)
    .some(one => {
      const card = ownCard(context.job, one.skill, chainCards)
      return card !== undefined && declaredOf(card, task.langs).some(item => item.skill === choice.skill && item.file === choice.file)
    })
}

function chooseDeclared(task: TaskArgs, item: Declared, base: Base, choice: Choice): Placement | Refused {
  if (choice.place === 'full' && item.file !== null && item.role !== 'language') {
    const role = item.role ?? 'topic'
    return refused(`task ${task.id} places ${nameOf(item.skill, item.file)} in full, got a ${role} file; a ${role} file stays open-when: give it place open-when with its case`)
  }
  return chosen(task, choice, base, item.when)
}

/**
 * R3: the items each skill in full declares, skipped when placed already; a
 * choice that names one changes it. A declared skill that a choice puts in
 * full declares its own items in turn, so the pass goes on until it has asked
 * every skill in full once.
 */
function placeDeclared(context: Context, task: TaskArgs, placed: Placements, chainCards: readonly Found[], choices: Map<string, Choice>): Refused | null {
  const asked = new Set<string>()
  for (;;) {
    const declaring = placed.all().find(one => one.place === 'full' && one.file === null && !asked.has(one.skill))
    if (declaring === undefined) return null
    asked.add(declaring.skill)
    const card = ownCard(context.job, declaring.skill, chainCards)
    for (const item of card === undefined ? [] : declaredOf(card, task.langs)) {
      const isSkillInFull = item.file === null && placed.hasInFull(item.skill)
      if (placed.get(item.skill, item.file) !== undefined || isSkillInFull) continue
      const base: Base = { ...NONE, skill: item.skill, file: item.file, language: item.language, source: declaring.source, declaredBy: declaring.skill, origin: `declared by ${declaring.skill}` }
      const choice = choices.get(keyOf(item.skill, item.file))
      choices.delete(keyOf(item.skill, item.file))
      const placement = choice === undefined ? { ...base, place: item.place, when: item.when, reason: item.reason } : chooseDeclared(task, item, base, choice)
      if (isRefused(placement)) return placement
      placed.push(placement)
    }
  }
}

/** R4 and R5: the decision agent's adds, then the overlay's adds and removes, each an override. */
function placeOverrides(context: Context, task: TaskArgs, placed: Placements, chainCards: readonly Found[]): Refused | null {
  for (const add of task.add) {
    const name = nameOf(add.skill, add.file)
    const earlier = placed.get(add.skill, add.file)
    const candidate = chainCards.find(found => found.card.skill === add.skill)?.card
    // No choice can place a file that the candidate's card does not list, so an add of such a file is taken; the skill itself and its listed files go through a choice.
    if (candidate !== undefined && (add.file === null || candidate.files.some(file => file.path === add.file))) {
      return refused(`task ${task.id} adds ${name}, got a candidate of request ${task.request}; place it with a choice`)
    }
    if (earlier !== undefined) {
      return refused(`task ${task.id} adds ${name}, got it placed already (${earlier.place}, ${earlier.origin}); leave the add out, or change it with a choice`)
    }
    if (add.place === 'open-when' && add.when === null) {
      return refused(`task ${task.id} places ${name} open-when with no case, got when none; give when: the case in which the agent opens it`)
    }
    placed.push({ ...NONE, skill: add.skill, file: add.file, place: add.place, when: add.place === 'open-when' ? add.when : null, source: 'override', reason: add.reason, isOverride: true, origin: 'an add' })
  }
  const overlay = context.overlay
  if (overlay === null) return null
  const fromOverlay = { ...NONE, source: 'override', overlayVersion: overlay.overlayVersion, isOverride: true, origin: 'the overlay' } as const
  for (const add of overlay.add.filter(one => forHolds(one.for, task))) {
    placed.keep(one => keyOf(one.skill, one.file) !== keyOf(add.skill, add.file))
    placed.push({ ...fromOverlay, skill: add.skill, file: add.file, place: add.placement, when: add.placement === 'open-when' ? add.when : null, reason: `overlay: ${add.reason}` })
  }
  for (const remove of overlay.remove) {
    placed.keep(one => one.skill !== remove.skill && one.declaredBy !== remove.skill)
    placed.push({ ...fromOverlay, skill: remove.skill, file: null, place: 'no', when: null, reason: `overlay: ${remove.reason}` })
  }
  return null
}

/** The last recorded placement of each identity of the task, by an earlier call. */
function recordedOf(job: RexJob, task: string): ReadonlyMap<string, RexDecision> {
  const recorded = new Map<string, RexDecision>()
  for (const decision of job.decisions) {
    const identity = identityOf(decision)
    if (decision.subject === `task:${task}` && ASSIGNED_SOURCES.includes(decision.source) && identity !== null) {
      recorded.set(keyOf(identity.skill, identity.file), decision)
    }
  }
  return recorded
}

function placeWord(item: string): string {
  if (item === 'skill' || item.startsWith('language.')) return 'in full'
  return item.startsWith('no.') ? 'left out' : 'open-when'
}

/** R6 and R7: every placement an earlier call recorded stays as it was, and the skills in full of both fit the cap. */
function onceAndCap(context: Context, task: TaskArgs, placements: readonly Placement[]): Refused | null {
  const recorded = recordedOf(context.job, task.id)
  for (const placement of placements) {
    const earlier = recorded.get(keyOf(placement.skill, placement.file))
    const now = itemOf(placement)
    if (earlier !== undefined && (earlier.item !== now.item || earlier.value !== now.value)) {
      return refused(`task ${task.id} has ${nameOf(placement.skill, placement.file)} ${placeWord(earlier.item)} from an earlier call, got place ${placement.place}; repeat the earlier choice, or give the change as an override of rex_job_plan`)
    }
  }
  const full = placements.filter(one => one.place === 'full' && one.file === null).map(one => one.skill)
  const kept = [...recorded.values()].filter(decision => decision.item === 'skill' && !full.includes(decision.value)).map(decision => decision.value)
  const over = overCap(task.id, [...full, ...kept], context.cap)
  return over === null ? null : refused(over)
}

/** R1 and R2: the rule rows, then each candidate of the current chain, then each choice that names no candidate of it. */
function placeRulesAndCandidates(context: Context, task: TaskArgs, chainCards: readonly Found[], choices: Map<string, Choice>): Placements | Refused {
  const placed = new Placements()
  for (const rule of rulePlacements(context.table, task)) {
    placed.push({ ...NONE, ...rule, language: null, source: 'rule', tableVersion: context.table.tableVersion, origin: `rule row ${rule.row}` })
  }
  const unanswered: string[] = []
  for (const found of chainCards) {
    const key = keyOf(found.card.skill, null)
    const choice = choices.get(key)
    choices.delete(key)
    const rule = placed.get(found.card.skill, null)
    const placement = rule === undefined ? placeCandidate(task, found, choice) : choice === undefined ? { ...rule, candidate: found.ref } : chooseRuleSkill(task, { ...rule, candidate: found.ref }, choice)
    if (isRefused(placement)) return placement
    if (placement === 'unanswered') unanswered.push(found.card.skill)
    else if (rule === undefined) placed.push(placement)
    else placed.replace(rule, placement)
  }
  if (unanswered.length > 0) {
    return refused(`task ${task.id} leaves keyword candidates unanswered, got ${unanswered.join(', ')}; give each one a choice with confirm yes or no and a reason`)
  }
  for (const [key, choice] of [...choices]) {
    const rule = choice.file === null ? placed.get(choice.skill, null) : undefined
    const other = choice.file === null && rule === undefined && !declaresIt(context, task, placed, chainCards, choice) ? anyCandidate(context.job, choice.skill) : undefined
    const placement = rule !== undefined ? chooseRuleSkill(task, rule, choice) : other !== undefined ? placeCandidate(task, other, choice) : null
    if (isRefused(placement)) return placement
    if (placement === null || placement === 'unanswered') continue
    choices.delete(key)
    if (rule === undefined) placed.push(placement)
    else placed.replace(rule, placement)
  }
  return placed
}

/** Every placement of one task in the order of steps R1 to R5, or the refusal of the first check that fails. */
export function placeTask(context: Context, task: TaskArgs): Placed {
  const chain = currentChain(context.job, task.request)
  if (chain === null) {
    return { ok: false, refused: refused(`task ${task.id} has no search in job ${context.job.id}, got request ${task.request}; call rex_skill_search with a request of id ${task.request} first, or name its request in request`).refused }
  }
  const chainCards = chainCandidates(chain)
  const choices = new Map(task.choices.map(choice => [keyOf(choice.skill, choice.file), choice]))
  const placed = placeRulesAndCandidates(context, task, chainCards, choices)
  if (isRefused(placed)) return { ok: false, refused: placed.refused }
  const declared = placeDeclared(context, task, placed, chainCards, choices)
  if (declared !== null) return { ok: false, refused: declared.refused }
  const left = [...choices.values()][0]
  if (left !== undefined) {
    return {
      ok: false,
      refused: refused(`task ${task.id} chooses ${nameOf(left.skill, left.file)}, got no search of job ${context.job.id} that returned it or named it as an open-when item; search for it with rex_skill_search, or give it under add with a reason`).refused,
    }
  }
  const overrides = placeOverrides(context, task, placed, chainCards)
  if (overrides !== null) return { ok: false, refused: overrides.refused }
  const placements = placed.all()
  const checked = onceAndCap(context, task, placements)
  return checked === null ? { ok: true, placements } : { ok: false, refused: checked.refused }
}
