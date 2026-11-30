// Reads the arguments of rex_assign: the tasks with their facts, choices and adds, and the roles with their ratings; each bad field is a refusal that names the field and the value seen.
import type { RexJob, RexRating, RexRatings } from '../../types'
import type { AddArg, Choice, TaskArgs } from './place'

export const TOOL = 'rex_assign'
export const RATINGS: readonly RexRating[] = ['low', 'medium', 'high', 'none']

const TASK_ID = /^[A-Za-z0-9_-]+$/
const REQUEST_ID = /^.{1,64}$/
const SKILL = /^[a-z0-9][a-z0-9-]*$/
const FILE = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.md$/
const CHOICE_TODO = 'give each choice a skill, place full, open-when or no, and a reason'
const ADD_TODO = 'give each add a skill, place full or open-when, and a reason'

export type Fields = { readonly [key: string]: unknown }
export type RoleArg = { readonly role: string; readonly ratings: RexRatings }
export type AssignArgs = { readonly tasks: readonly TaskArgs[]; readonly roles: readonly RoleArg[] }
export type Refusal = { readonly refused: string }

export function refusal(wrong: string, seen: unknown, todo: string): Refusal {
  return { refused: `${TOOL}: ${wrong}, got ${typeof seen === 'string' ? seen : (JSON.stringify(seen) ?? 'none')}; ${todo}` }
}

/** A refusal of a field of a choice or an add, whose value is quoted, as `got "first"`. */
function quoted(wrong: string, seen: unknown, todo: string): Refusal {
  return { refused: `${TOOL}: ${wrong}, got ${JSON.stringify(seen) ?? 'none'}; ${todo}` }
}

export function isRefusal(value: unknown): value is Refusal {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'refused') === 'string'
}

export function fieldsOf(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null
}

function itemsOf(value: unknown, key: string, todo: string): readonly Fields[] | Refusal {
  if (!Array.isArray(value)) {
    return refusal(`${key} must be a list`, value, todo)
  }
  const items: Fields[] = []
  for (const item of value) {
    const fields = fieldsOf(item)
    if (fields === null) {
      return refusal(`each item of ${key} must be an object`, item, todo)
    }
    items.push(fields)
  }
  return items
}

/** One line of text: a reason with line ends would break the key=value lines it is shown in. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function caseOf(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null
  return typeof value === 'string' && oneLine(value) !== '' ? oneLine(value) : undefined
}

function fileOf(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === 'SKILL.md') return null
  return typeof value === 'string' && FILE.test(value) ? value : undefined
}

function choiceOf(fields: Fields, task: string): Choice | Refusal {
  const { skill, file, place, when, confirm, reason } = fields
  if (typeof skill !== 'string' || !SKILL.test(skill)) return quoted(`task ${task} each choice must name a skill`, skill, CHOICE_TODO)
  const named = fileOf(file)
  const given = caseOf(when)
  if (named === undefined) return quoted(`task ${task} choice ${skill} file must be a .md file of the skill`, file, CHOICE_TODO)
  const name = named === null ? skill : `${skill}/${named}`
  if (place !== 'full' && place !== 'open-when' && place !== 'no') return quoted(`task ${task} choice ${name} place must be full, open-when or no`, place, CHOICE_TODO)
  if (given === undefined) return quoted(`task ${task} choice ${name} when must be the case as text`, when, CHOICE_TODO)
  if (confirm !== undefined && confirm !== null && confirm !== 'yes' && confirm !== 'no') return quoted(`task ${task} choice ${name} confirm must be yes or no`, confirm, CHOICE_TODO)
  if (typeof reason !== 'string' || oneLine(reason) === '') return quoted(`task ${task} choice ${name} needs a reason`, reason, CHOICE_TODO)
  return { skill, file: named, place, when: given, confirm: confirm === 'yes' || confirm === 'no' ? confirm : null, reason: oneLine(reason) }
}

function addOf(fields: Fields, task: string): AddArg | Refusal {
  const { skill, file, place, when, reason } = fields
  if (typeof skill !== 'string' || !SKILL.test(skill)) return quoted(`task ${task} each add must name a skill`, skill, ADD_TODO)
  const named = fileOf(file)
  const given = caseOf(when)
  if (named === undefined) return quoted(`task ${task} add ${skill} file must be a .md file of the skill`, file, ADD_TODO)
  const name = named === null ? skill : `${skill}/${named}`
  if (place !== 'full' && place !== 'open-when') return quoted(`task ${task} add ${name} place must be full or open-when`, place, ADD_TODO)
  if (named !== null && place === 'full') return quoted(`task ${task} add ${name} place must be open-when for a file`, place, 'give a file place open-when with its case')
  if (given === undefined) return quoted(`task ${task} add ${name} when must be the case as text`, when, ADD_TODO)
  if (typeof reason !== 'string' || oneLine(reason) === '') return quoted(`task ${task} add ${name} needs a reason`, reason, ADD_TODO)
  return { skill, file: named, place, when: given, reason: oneLine(reason) }
}

function listOf<T>(value: unknown, key: string, task: string, read: (fields: Fields, task: string) => T | Refusal): readonly T[] | Refusal {
  if (value === undefined) return []
  const items = itemsOf(value, `task ${task} ${key}`, `give ${key} as a list of objects`)
  if (isRefusal(items)) return items
  const values: T[] = []
  for (const item of items) {
    const one = read(item, task)
    if (isRefusal(one)) return one
    values.push(one)
  }
  return values
}

function twice(task: string, choices: readonly Choice[]): Refusal | null {
  const names = choices.map(choice => (choice.file === null ? choice.skill : `${choice.skill}/${choice.file}`))
  const repeated = names.find((name, index) => names.indexOf(name) !== index)
  return repeated === undefined ? null : refusal(`task ${task} chooses ${repeated} twice`, `${String(names.filter(name => name === repeated).length)} choices`, 'give each skill and each file one choice')
}

function taskOf(fields: Fields, job: RexJob): TaskArgs | Refusal {
  const todo = 'give each task id, role and writes_code, and langs when they differ from the job'
  const { id, role, writes_code: writesCode, langs, request } = fields
  if (typeof id !== 'string' || !TASK_ID.test(id)) return refusal('each task id must be letters, digits, _ or -', id, todo)
  if (typeof role !== 'string' || role.trim() === '') return refusal(`task ${id} role must be text`, role, todo)
  if (typeof writesCode !== 'boolean') return refusal(`task ${id} writes_code must be true or false`, writesCode, todo)
  if (langs !== undefined && !(Array.isArray(langs) && langs.every((lang: unknown) => typeof lang === 'string'))) return refusal(`task ${id} langs must be a list of text`, langs, todo)
  if (request !== undefined && (typeof request !== 'string' || !REQUEST_ID.test(request))) return refusal(`task ${id} request must be the id of a request of rex_skill_search`, request, 'leave it out to use the task id')
  const choices = listOf(fields['choices'], 'choices', id, choiceOf)
  const add = listOf(fields['add'], 'add', id, addOf)
  if (isRefusal(choices)) return choices
  if (isRefusal(add)) return add
  const repeated = twice(id, choices)
  if (repeated !== null) return repeated
  return { id, role, writesCode, langs: Array.isArray(langs) ? langs.map(String) : job.langs, request: typeof request === 'string' ? request : id, choices, add }
}

function roleOf(fields: Fields): RoleArg | Refusal {
  const todo = 'give each role its name and the four ratings low, medium, high or none'
  const { role } = fields
  if (typeof role !== 'string' || role.trim() === '') return refusal('each role must have a name', role, todo)
  const rating = (key: keyof RexRatings): RexRating | Refusal => RATINGS.find(each => each === fields[key]) ?? refusal(`role ${role} ${key} must be one of ${RATINGS.join(', ')}`, fields[key], todo)
  const intelligence = rating('intelligence')
  const reliability = rating('reliability')
  const consequence = rating('consequence')
  const verification = rating('verification')
  if (isRefusal(intelligence)) return intelligence
  if (isRefusal(reliability)) return reliability
  if (isRefusal(consequence)) return consequence
  if (isRefusal(verification)) return verification
  return { role, ratings: { intelligence, reliability, consequence, verification } }
}

/** The arguments of one call; `answers` of the old question flow is refused with the form that replaced it. */
export function parseArgs(args: Fields, job: RexJob): AssignArgs | Refusal {
  if (args['answers'] !== undefined) {
    return refusal('answers are gone', 'answers', 'give each task choices over its candidates: place full, open-when or no, with a reason')
  }
  const taskItems = itemsOf(args['tasks'], 'tasks', 'give the tasks of the work breakdown')
  const roleItems = itemsOf(args['roles'], 'roles', 'give the roles of the role table with their ratings')
  if (isRefusal(taskItems)) return taskItems
  if (isRefusal(roleItems)) return roleItems
  const tasks: TaskArgs[] = []
  for (const item of taskItems) {
    const task = taskOf(item, job)
    if (isRefusal(task)) return task
    if (tasks.some(each => each.id === task.id)) return refusal('each task id must be named once', task.id, 'give each task one row')
    tasks.push(task)
  }
  const roles: RoleArg[] = []
  for (const item of roleItems) {
    const role = roleOf(item)
    if (isRefusal(role)) return role
    roles.push(role)
  }
  return { tasks, roles }
}
