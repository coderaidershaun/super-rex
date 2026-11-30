// Applies the rule rows of the table to one task: each row whose rule holds for the task's facts places its skills, and settle() keeps one placement of each skill and file.
// Pure, so the same table and facts always give the same skills; no one is asked.
import { LANGUAGE } from './table'
import type { AssignTable, Criterion, CriterionRule, Row } from './table'

/** What the caller says about a task; nothing here is judged. */
export type TaskFacts = {
  readonly id: string
  readonly role: string
  readonly writesCode: boolean
  readonly langs: readonly string[]
}

/** One skill, or one file inside a skill, that a rule row places on a task. */
export type RulePlaced = {
  readonly skill: string
  readonly file: string | null
  readonly place: 'full' | 'open-when'
  readonly when: string | null
  readonly reason: string
  readonly row: string
}

function otherLanguages(task: TaskFacts): readonly string[] {
  return task.langs.filter(lang => lang !== 'rust')
}

export function ruleHolds(rule: CriterionRule, task: TaskFacts): boolean {
  switch (rule.kind) {
    case 'writes-code':
      return task.writesCode
    case 'language-not-rust':
      return task.writesCode && otherLanguages(task).length > 0
    case 'role':
      return task.role === rule.role
    default:
      return assertNever(rule)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled rule: ${JSON.stringify(value)}`)
}

function skillsOf(row: Row, task: TaskFacts): readonly string[] {
  return row.skills.flatMap(skill => (skill.includes(LANGUAGE) ? otherLanguages(task).map(lang => skill.replace(LANGUAGE, lang)) : [skill]))
}

function placementsOf(row: Row, task: TaskFacts, fit: Criterion): readonly RulePlaced[] {
  const reason = `${row.id}/${fit.id}: ${fit.text}`
  const place = row.placement === 'read-first' ? 'full' : 'open-when'
  const skills = skillsOf(row, task).map((skill): RulePlaced => ({ skill, file: null, place, when: place === 'open-when' ? fit.text : null, reason, row: row.id }))
  const files = row.files.map((file): RulePlaced => ({ skill: file.skill, file: file.file, place: 'open-when', when: file.case ?? fit.text, reason, row: row.id }))
  return [...skills, ...files]
}

/** One placement for each skill or file: a placement in full wins over open-when, else the first row's is kept. The cap is not applied here: rex_assign refuses a task over it. */
export function settle(placed: readonly RulePlaced[]): readonly RulePlaced[] {
  const same = (a: RulePlaced, b: RulePlaced): boolean => a.skill === b.skill && a.file === b.file
  return placed.filter((one, index) => {
    const first = placed.findIndex(other => same(other, one) && other.place === 'full')
    return first === -1 ? placed.findIndex(other => same(other, one)) === index : first === index
  })
}

/** The placements of every rule row whose criterion holds for the task, in row order. */
export function rulePlacements(table: AssignTable, task: TaskFacts): readonly RulePlaced[] {
  const placed = table.rows.flatMap(row => {
    if (row.scope === 'code' && !task.writesCode) {
      return []
    }
    const fit = row.criteria.find(criterion => ruleHolds(criterion.rule, task))
    return fit === undefined ? [] : placementsOf(row, task, fit)
  })
  return settle(placed)
}
