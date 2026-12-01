// The budget, the time and the builders of a master tree as pure decisions: the options the person chooses from when a tree opens, how a typed amount or span is read, whether a tree has reached one of the two, and the one question the mod asks then.
import type { RexBook, RexQuestion, RexTree } from '../../types'
import { usd } from '../tools/text'
import { treeSpentNano } from './gates'

/** Every amount in dollars stays at most this, so nanodollars stay safe integers. */
const MAX_USD = 9_000_000
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
/** No tree is given less than a minute or more than a year. */
const MAX_TIME_MS = 365 * DAY_MS

/** A group of budgets: its name, which typed alone means its usual amount, and the amounts the second dialog offers, lowest first. */
export type BudgetGroup = { readonly name: string; readonly label: string; readonly usd: number; readonly amounts: readonly number[] }
/** A group of times: its name, which typed alone means its usual span, and the spans the second dialog offers, shortest first. No spans means no limit. */
export type TimeGroup = { readonly name: string; readonly label: string; readonly timeMs: number | null; readonly spans: readonly number[] }

/** The four groups of the first budget dialog, lowest first; the person picks an amount of the group in a second dialog. */
export const BUDGET_GROUPS: readonly BudgetGroup[] = [
  { name: 'low', label: 'Low', usd: 10, amounts: [5, 10, 25, 50] },
  { name: 'medium', label: 'Medium', usd: 250, amounts: [100, 250, 500, 1_000] },
  { name: 'high', label: 'High', usd: 5_000, amounts: [2_500, 5_000, 10_000, 25_000] },
  { name: 'xhigh', label: 'Extra high', usd: 100_000, amounts: [50_000, 100_000, 250_000, 500_000] },
]

/** The four groups of the first time dialog, shortest first; the person picks a span of the group in a second dialog. */
export const TIME_GROUPS: readonly TimeGroup[] = [
  { name: 'short', label: 'Short term', timeMs: HOUR_MS, spans: [1, 2, 3, 4].map(hours => hours * HOUR_MS) },
  { name: 'medium', label: 'Medium term', timeMs: 8 * HOUR_MS, spans: [6, 8, 12, 18].map(hours => hours * HOUR_MS) },
  { name: 'long', label: 'Long term', timeMs: 3 * DAY_MS, spans: [1, 2, 3, 7].map(days => days * DAY_MS) },
  { name: 'unlimited', label: 'Unlimited', timeMs: null, spans: [] },
]

/** The builders that may run at once, as the dialog offers them; another whole number up to MAX_BUILDERS may be typed. */
export const BUILDER_COUNTS: readonly number[] = [1, 2, 3, 5]
const MAX_BUILDERS = 20

export const BUDGET_QUESTION = 'How much may this master tree spend?'
export const BUDGET_PICK_QUESTION = 'Which budget, exactly?'
export const TIME_QUESTION = 'How long may this master tree run?'
export const TIME_PICK_QUESTION = 'Which time, exactly?'
export const BUILDERS_QUESTION = 'How many builders may run at once?'

/** An amount as the person reads it: `$5,000`, or `$12.50` when it has cents. */
export function moneyText(nano: number): string {
  const usd = nano / 1e9
  const [whole = '0', cents = '00'] = usd.toFixed(2).split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return cents === '00' ? `$${grouped}` : `$${grouped}.${cents}`
}

function counted(count: number, unit: string): string {
  return `${String(count)} ${unit}${count === 1 ? '' : 's'}`
}

/** A span as the person reads it: `3 days`, `8 hours`, `90 minutes`. */
export function spanText(timeMs: number | null): string {
  if (timeMs === null) {
    return 'unlimited'
  }
  if (timeMs % DAY_MS === 0) {
    return counted(timeMs / DAY_MS, 'day')
  }
  if (timeMs % HOUR_MS === 0) {
    return counted(timeMs / HOUR_MS, 'hour')
  }
  return counted(Math.max(1, Math.round(timeMs / MINUTE_MS)), 'minute')
}

/** A moment as the person reads it, in UTC: `2026-11-19 14:05 UTC`. */
export function whenText(at: number): string {
  return `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

/** A group as the first dialog shows it: `Low ($5 to $50)`. */
export function budgetGroupLabel(group: BudgetGroup): string {
  const first = group.amounts[0] ?? group.usd
  const last = group.amounts.at(-1) ?? group.usd
  return `${group.label} (${moneyText(first * 1e9)} to ${moneyText(last * 1e9)})`
}

/** A group as the first dialog shows it: `Short term (1 to 4 hours)`; `Unlimited` alone. */
export function timeGroupLabel(group: TimeGroup): string {
  const first = group.spans[0]
  const last = group.spans.at(-1)
  if (first === undefined || last === undefined) {
    return group.label
  }
  const [count, ...unit] = spanText(last).split(' ')
  const from = spanText(first).split(' ')[0] ?? ''
  return `${group.label} (${from} to ${count ?? ''} ${unit.join(' ')})`
}

export function builderLabel(count: number): string {
  return count === 1 ? 'One at a time' : `Up to ${String(count)}`
}

function sameWords(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** The group a typed answer names: its option in the first dialog, its name or its label. */
export function budgetGroupOf(typed: string): BudgetGroup | undefined {
  return BUDGET_GROUPS.find(each => sameWords(typed, budgetGroupLabel(each)) || sameWords(typed, each.name) || sameWords(typed, each.label))
}

export function timeGroupOf(typed: string): TimeGroup | undefined {
  return TIME_GROUPS.find(each => sameWords(typed, timeGroupLabel(each)) || sameWords(typed, each.name) || sameWords(typed, each.label))
}

/**
 * The budget a typed answer names, in nanodollars: the name of a group
 * (`low`, `medium`, `high`, `xhigh`) for its usual amount, or an amount in
 * dollars such as `750` or `$1,500`. Null when it names none.
 */
export function budgetOf(typed: string): number | null {
  const group = budgetGroupOf(typed)
  if (group !== undefined) {
    return group.usd * 1e9
  }
  const amount = typed.trim().replace(/^\$/, '').replace(/,/g, '')
  if (!/^\d+(\.\d+)?$/.test(amount)) {
    return null
  }
  const usd = Number(amount)
  return usd > 0 && usd <= MAX_USD ? Math.round(usd * 1e9) : null
}

const UNIT_MS: readonly (readonly [RegExp, number])[] = [
  [/^(m|min|mins|minute|minutes)$/, MINUTE_MS],
  [/^(h|hr|hrs|hour|hours)$/, HOUR_MS],
  [/^(d|day|days)$/, DAY_MS],
  [/^(w|week|weeks)$/, 7 * DAY_MS],
]

/**
 * The time a typed answer names: the name of a group (`short`, `medium`,
 * `long`, `unlimited`) for its usual span, or a span such as `90m`, `36h`,
 * `2 days`; a number alone is hours. `{ timeMs: null }` is no limit; null
 * means the text names no time.
 */
export function timeOf(typed: string): { readonly timeMs: number | null } | null {
  const group = timeGroupOf(typed)
  if (group !== undefined) {
    return { timeMs: group.timeMs }
  }
  if (/^(none|no limit|forever)$/i.test(typed.trim())) {
    return { timeMs: null }
  }
  const span = /^(\d+(?:\.\d+)?)\s*([a-z]*)$/.exec(typed.trim().toLowerCase())
  const unit = span === null ? undefined : span[2] === '' ? HOUR_MS : UNIT_MS.find(([name]) => name.test(span[2] ?? ''))?.[1]
  if (span === null || unit === undefined) {
    return null
  }
  const timeMs = Math.round(Number(span[1]) * unit)
  return timeMs >= MINUTE_MS && timeMs <= MAX_TIME_MS ? { timeMs } : null
}

/** The builders a typed answer allows at once: an option of the dialog, or a whole number from 1 to MAX_BUILDERS. Null when it names none. */
export function buildersOf(typed: string): number | null {
  const count = BUILDER_COUNTS.find(each => sameWords(typed, builderLabel(each)))
  if (count !== undefined) {
    return count
  }
  const number = /^(?:up to\s+)?(\d+)$/i.exec(typed.trim())
  const whole = number === null ? 0 : Number(number[1])
  return whole >= 1 && whole <= MAX_BUILDERS ? whole : null
}

/** How a budget, a time and a count of builders may be typed, for a refusal. */
export const BUDGET_FORMS = `${BUDGET_GROUPS.map(group => group.name).join(', ')}, or an amount in dollars such as 750`
export const TIME_FORMS = `${TIME_GROUPS.map(group => group.name).join(', ')}, or a span such as 90m, 36h or 2d`
export const BUILDERS_FORMS = `a whole number from 1 to ${String(MAX_BUILDERS)}`

/** The limits of a tree as the master reads them: its budget, its time, when that ends, and how many builders may run at once. */
export function treeLimitLines(tree: RexTree): readonly string[] {
  return [`budget_usd=${usd(tree.capNano)}`, `time=${spanText(tree.timeMs)}`, `ends_at=${tree.deadlineAt === null ? 'none' : whenText(tree.deadlineAt)}`, `max_builders=${tree.maxBuilders === null ? 'policy' : String(tree.maxBuilders)}`]
}

/** The limit a tree has reached: its budget, by what the master and every job spent, or its time. */
export type TreeOver =
  | { readonly kind: 'budget'; readonly spentNano: number; readonly capNano: number }
  | { readonly kind: 'time'; readonly timeMs: number; readonly deadlineAt: number }

/** The budget is looked at first: a tree over both is asked about its budget, then about its time. */
export function treeOver(book: RexBook, tree: RexTree, now: number): TreeOver | null {
  const spentNano = treeSpentNano(book, tree)
  if (spentNano >= tree.capNano) {
    return { kind: 'budget', spentNano, capNano: tree.capNano }
  }
  if (tree.deadlineAt !== null && tree.timeMs !== null && now >= tree.deadlineAt) {
    return { kind: 'time', timeMs: tree.timeMs, deadlineAt: tree.deadlineAt }
  }
  return null
}

/** What happened, to follow `master tree <id>`: `has spent $10.02 of its budget of $10`. */
export function overWords(over: TreeOver): string {
  return over.kind === 'budget'
    ? `has spent ${moneyText(over.spentNano)} of its budget of ${moneyText(over.capNano)}`
    : `has run for its time of ${spanText(over.timeMs)}, which ended at ${whenText(over.deadlineAt)}`
}

/** The budget after one raise: the usual amount of the next group above it, else double; never past what an amount may be. */
export function raisedCapNano(capNano: number): number {
  const next = BUDGET_GROUPS.map(group => group.usd * 1e9).find(nano => nano > capNano)
  return Math.min(next ?? capNano * 2, MAX_USD * 1e9)
}

export const RAISE_BUDGET = 'Raise it'
export const MORE_TIME = 'Give it more time'
export const STOP_TREE = 'Stop the tree'

/** The option that lets the tree go on. */
export function goOnOption(over: TreeOver): string {
  return over.kind === 'budget' ? RAISE_BUDGET : MORE_TIME
}

/** The question for one limit: its text names the limit, so a raised budget or a later end gets a question of its own. */
export function limitQuestionText(tree: RexTree, over: TreeOver): string {
  return over.kind === 'budget'
    ? `Master tree ${tree.id} has spent its budget of ${moneyText(over.capNano)}. Raise it to ${moneyText(raisedCapNano(over.capNano))}?`
    : `Master tree ${tree.id} has run for its time of ${spanText(over.timeMs)}, which ended at ${whenText(over.deadlineAt)}. Give it ${spanText(over.timeMs)} more?`
}

/** True for the mod's question about a tree at its budget or its time, which carries the options the mod acts on. */
export function isTreeLimitQuestion(question: RexQuestion): boolean {
  const [first, second, ...rest] = question.options
  return question.category === 'spend' && question.job === null && question.tree !== null && (first === RAISE_BUDGET || first === MORE_TIME) && second === STOP_TREE && rest.length === 0
}

/** True while the question's own limit is the one its tree stands at now: an answer to it can still change something. */
export function isLimitStillReached(book: RexBook, question: RexQuestion, now: number): boolean {
  const tree = book.trees.find(each => each.id === question.tree && (each.state === 'running' || each.state === 'paused'))
  const over = tree === undefined ? null : treeOver(book, tree, now)
  return tree !== undefined && over !== null && limitQuestionText(tree, over) === question.question
}

/** Why rex_build starts no job and a job of the tree starts no agent, or null while the tree is under its budget and its time. */
export function treeLimitRefusal(book: RexBook, tree: RexTree, now: number): string | null {
  const over = treeOver(book, tree, now)
  if (over === null) {
    return null
  }
  const command = over.kind === 'budget' ? '/rex budget <usd>' : '/rex time <span>'
  return `rex gate: master tree ${tree.id} ${overWords(over)}; nothing new starts until the person raises it (they answer the mod's question, or type ${command}) or stops the tree; end your turn, and the mod wakes you`
}

/** What a master may ask the person to raise with rex_raise. */
export type RaiseKind = 'budget' | 'time' | 'job'

/** The option that leaves a limit as it is, for each kind of the master's request. */
export const KEEP_OPTION: Readonly<Record<RaiseKind, string>> = { budget: 'Keep the budget', time: 'Keep the time', job: 'Keep the limit' }

const REQUEST_START = 'The master of tree '
const RAISE_TO = 'Raise it to '
const GIVE_IT = 'Give it '

/** The option that allows the master's request. It names the new value, so the person reads what they allow and the mod reads what to set. */
export function allowOption(kind: RaiseKind, value: number | null): string {
  return kind === 'time' ? `${GIVE_IT}${spanText(value)}` : `${RAISE_TO}${moneyText(value ?? 0)}`
}

/** The question of one request of the master: who asks, what for, from what to what, and the master's reason as it gave it. */
export function requestText(tree: string, kind: RaiseKind, from: string, to: string, reason: string, job: string | null): string {
  const what = kind === 'budget' ? 'raise its budget' : kind === 'time' ? 'change its time' : `raise the spend limit of job ${job ?? ''}`
  return `${REQUEST_START}${tree} asks you to ${what} from ${from} to ${to}. Its reason: ${reason.replace(/\s+/g, ' ').trim()}`
}

/** The kind of a question that is a request of the master to raise a limit, or null for any other question. */
export function requestKind(question: RexQuestion): RaiseKind | null {
  const [, keep, ...rest] = question.options
  if (question.category !== 'spend' || question.tree === null || !question.question.startsWith(REQUEST_START) || rest.length > 0) {
    return null
  }
  const kind = (['budget', 'time', 'job'] as const).find(each => KEEP_OPTION[each] === keep) ?? null
  return kind === null || (kind === 'job') !== (question.job !== null) ? null : kind
}

/** What the allowing option of a request sets: nanodollars for a budget or a job's limit, a span for a time. Null when the option is not the allowing one. */
export function allowedValue(question: RexQuestion, option: string): { readonly nano: number } | { readonly timeMs: number | null } | null {
  const kind = requestKind(question)
  if (kind === null || option !== question.options[0]) {
    return null
  }
  if (kind === 'time') {
    return option.startsWith(GIVE_IT) ? timeOf(option.slice(GIVE_IT.length)) : null
  }
  const nano = option.startsWith(RAISE_TO) ? budgetOf(option.slice(RAISE_TO.length)) : null
  return nano === null ? null : { nano }
}

/**
 * The commands a person can type when a tree stands at a limit, one line
 * each, for the transcript: the two answers of the question, then the
 * commands that set any budget, time or job limit, and the policy.
 */
export function limitCommands(tree: RexTree, over: TreeOver, question: string): readonly string[] {
  const goOn = over.kind === 'budget' ? `raise the budget to ${moneyText(raisedCapNano(over.capNano))}` : `give the tree ${spanText(over.timeMs)} more`
  return [
    `rex: master tree ${tree.id} ${overWords(over)}. Nothing new starts. What you can type:`,
    `  /rex answer ${question} 1      ${goOn}`,
    `  /rex answer ${question} 2      stop the tree`,
    `  /rex budget <amount>        set the budget: ${BUDGET_GROUPS.map(group => `${group.name} (${moneyText(group.usd * 1e9)})`).join(', ')}, or dollars`,
    `  /rex time <span>            set how long the tree may run from now: ${TIME_GROUPS.map(group => group.name).join(', ')}, or 90m, 36h, 2d`,
    '  /rex limit <job> <usd>      set the spend limit of one job',
    '  /rex policy show            see what the master may decide as you',
    '  You can also tell the master to raise it: it asks the mod with rex_raise, and you confirm in a dialog.',
  ]
}
