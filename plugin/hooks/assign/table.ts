// The rule rows of the plugin's table.json and a repo's .rex/assign.json of format 2, read as data: what code decides from a task's facts, and the skills a repo adds or removes with a reason.
// Both files come from outside the code, so each is checked here and a bad one is a refusal with the problem seen, never a guess.

/** A criterion that code decides from the facts the caller gave about a task, so nobody is asked. */
export type CriterionRule = { readonly kind: 'writes-code' } | { readonly kind: 'language-not-rust' } | { readonly kind: 'role'; readonly role: string }

export type Criterion = {
  readonly id: string
  readonly text: string
  readonly rule: CriterionRule
}

/** A file inside a skill other than its SKILL.md; it is always an open-when item, with its own case or the criterion that fit. */
export type SiblingFile = {
  readonly skill: string
  readonly file: string
  readonly case: string | null
}

export type Row = {
  readonly id: string
  readonly work: string
  readonly scope: 'code' | 'any'
  readonly placement: 'read-first' | 'open-when'
  readonly criteria: readonly Criterion[]
  readonly skills: readonly string[]
  readonly files: readonly SiblingFile[]
}

export type AssignTable = {
  readonly rows: readonly Row[]
  readonly tableVersion: string
}

/** Which tasks an overlay's add is for: every task, each task that writes code, or each task of one role. */
export type OverlayFor = { readonly kind: 'every-task' } | { readonly kind: 'writes-code' } | { readonly kind: 'role'; readonly role: string }

export type OverlayAdd = {
  readonly skill: string
  readonly file: string | null
  readonly placement: 'full' | 'open-when'
  readonly when: string | null
  readonly for: OverlayFor
  readonly reason: string
}

export type OverlayRemove = { readonly skill: string; readonly reason: string }

export type Overlay = {
  readonly add: readonly OverlayAdd[]
  readonly remove: readonly OverlayRemove[]
  readonly overlayVersion: string
}

export type OverlayRead = { readonly kind: 'overlay'; readonly overlay: Overlay } | { readonly kind: 'format-1' } | { readonly kind: 'broken'; readonly problem: string }

export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly problem: string }

/** The text that stands for each language in a skill name, as in `rex-gap-{language}`. */
export const LANGUAGE = '{language}'

const FORMAT = 2
const ID = /^[a-z0-9][a-z0-9-]*$/
const SKILL = /^[a-z0-9][a-z0-9{}-]*$/
const FILE = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.md$/

type Fields = { readonly [key: string]: unknown }

function fieldsOf(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null
}

function seen(value: unknown): string {
  return JSON.stringify(value) ?? 'nothing'
}

function fail<T>(problem: string): Read<T> {
  return { ok: false, problem }
}

function textOf(fields: Fields, key: string, at: string): Read<string> {
  const value = fields[key]
  return typeof value === 'string' && value.trim() !== '' ? { ok: true, value } : fail(`${at}.${key} must be text, got ${seen(value)}`)
}

function listOf(fields: Fields, key: string, at: string): Read<readonly unknown[]> {
  const value = fields[key]
  return Array.isArray(value) ? { ok: true, value } : fail(`${at}.${key} must be a list, got ${seen(value)}`)
}

function ruleOf(value: unknown, at: string): Read<CriterionRule> {
  if (value === 'writes-code' || value === 'language-not-rust') {
    return { ok: true, value: { kind: value } }
  }
  if (typeof value === 'string' && value.startsWith('role:') && ID.test(value.slice('role:'.length))) {
    return { ok: true, value: { kind: 'role', role: value.slice('role:'.length) } }
  }
  return fail(`${at}.rule must be writes-code, language-not-rust or role:<name>, got ${seen(value)}`)
}

function criterionOf(value: unknown, at: string): Read<Criterion> {
  const fields = fieldsOf(value)
  if (fields === null) {
    return fail(`${at} must be an object, got ${seen(value)}`)
  }
  const id = textOf(fields, 'id', at)
  const text = textOf(fields, 'text', at)
  const rule = ruleOf(fields['rule'], at)
  if (!id.ok) return id
  if (!ID.test(id.value)) return fail(`${at}.id must be lower-case words with hyphens, got ${seen(id.value)}`)
  if (!text.ok) return text
  if (!rule.ok) return rule
  return { ok: true, value: { id: id.value, text: text.value, rule: rule.value } }
}

function fileOf(value: unknown, at: string): Read<SiblingFile> {
  const fields = fieldsOf(value)
  if (fields === null) {
    return fail(`${at} must be an object, got ${seen(value)}`)
  }
  const skill = textOf(fields, 'skill', at)
  const file = textOf(fields, 'file', at)
  const named = fields['case']
  if (!skill.ok) return skill
  if (!file.ok) return file
  if (!SKILL.test(skill.value) || !FILE.test(file.value) || file.value === 'SKILL.md') {
    return fail(`${at} must name a skill and a .md file inside it other than SKILL.md, got ${seen(value)}`)
  }
  if (named !== undefined && named !== null && (typeof named !== 'string' || named.trim() === '')) {
    return fail(`${at}.case must be text or null, got ${seen(named)}`)
  }
  return { ok: true, value: { skill: skill.value, file: file.value, case: typeof named === 'string' ? named : null } }
}

function each<T>(items: readonly unknown[], at: string, read: (item: unknown, at: string) => Read<T>): Read<readonly T[]> {
  const values: T[] = []
  for (const [index, item] of items.entries()) {
    const one = read(item, `${at}[${String(index)}]`)
    if (!one.ok) return one
    values.push(one.value)
  }
  return { ok: true, value: values }
}

function rowOf(value: unknown, at: string): Read<Row> {
  const fields = fieldsOf(value)
  if (fields === null) {
    return fail(`${at} must be an object, got ${seen(value)}`)
  }
  const id = textOf(fields, 'id', at)
  const work = textOf(fields, 'work', at)
  const { scope, placement } = fields
  const criteria = listOf(fields, 'criteria', at)
  const skills = listOf(fields, 'skills', at)
  const files = listOf(fields, 'files', at)
  if (!id.ok) return id
  if (!ID.test(id.value)) return fail(`${at}.id must be lower-case words with hyphens, got ${seen(id.value)}`)
  if (!work.ok) return work
  if (scope !== 'code' && scope !== 'any') return fail(`${at}.scope must be code or any, got ${seen(scope)}`)
  if (placement !== 'read-first' && placement !== 'open-when') return fail(`${at}.placement must be read-first or open-when, got ${seen(placement)}`)
  if (!criteria.ok) return criteria
  if (!skills.ok) return skills
  if (!files.ok) return files
  const readCriteria = each(criteria.value, `${at}.criteria`, criterionOf)
  if (!readCriteria.ok) return readCriteria
  if (readCriteria.value.length === 0) return fail(`${at}.criteria must hold one criterion at least, got none`)
  const ids = readCriteria.value.map(criterion => criterion.id)
  const twice = ids.find((one, index) => ids.indexOf(one) !== index)
  if (twice !== undefined) return fail(`${at}.criteria holds ${twice} twice`)
  const badSkill = skills.value.find(skill => typeof skill !== 'string' || !SKILL.test(skill))
  if (badSkill !== undefined) return fail(`${at}.skills must be skill names, got ${seen(badSkill)}`)
  const readFiles = each(files.value, `${at}.files`, fileOf)
  if (!readFiles.ok) return readFiles
  if (skills.value.length === 0 && readFiles.value.length === 0) return fail(`${at} gives no skill and no file`)
  return { ok: true, value: { id: id.value, work: work.value, scope, placement, criteria: readCriteria.value, skills: skills.value.map(String), files: readFiles.value } }
}

function jsonOf(text: string, at: string): Read<Fields> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) {
      return fail(`${at} is not JSON: ${error.message}`)
    }
    throw error
  }
  const fields = fieldsOf(parsed)
  return fields === null ? fail(`${at} must be a JSON object, got ${seen(parsed)}`) : { ok: true, value: fields }
}

/** The plugin's rule rows; a table of another format, or a criterion with no rule, is broken. */
export function parseTable(text: string, version: string): Read<AssignTable> {
  const fields = jsonOf(text, 'table')
  if (!fields.ok) return fields
  if (fields.value['format'] !== FORMAT) return fail(`table.format must be ${String(FORMAT)}, got ${seen(fields.value['format'])}`)
  const rows = listOf(fields.value, 'rows', 'table')
  if (!rows.ok) return rows
  const read = each(rows.value, 'table.rows', rowOf)
  if (!read.ok) return read
  const ids = read.value.map(row => row.id)
  const twice = ids.find((one, index) => ids.indexOf(one) !== index)
  if (twice !== undefined) return fail(`table.rows holds row ${twice} twice`)
  return { ok: true, value: { rows: read.value, tableVersion: version } }
}

function forOf(value: unknown, at: string): Read<OverlayFor> {
  if (value === 'every-task' || value === 'writes-code') {
    return { ok: true, value: { kind: value } }
  }
  if (typeof value === 'string' && value.startsWith('role:') && value.length > 'role:'.length) {
    return { ok: true, value: { kind: 'role', role: value.slice('role:'.length) } }
  }
  return fail(`${at}.for must be every-task, writes-code or role:<name>, got ${seen(value)}`)
}

function addOf(value: unknown, at: string): Read<OverlayAdd> {
  const fields = fieldsOf(value)
  if (fields === null) return fail(`${at} must be an object, got ${seen(value)}`)
  const skill = textOf(fields, 'skill', at)
  const reason = textOf(fields, 'reason', at)
  const target = forOf(fields['for'], at)
  const { file, placement, when } = fields
  if (!skill.ok) return skill
  if (!ID.test(skill.value)) return fail(`${at}.skill must be a skill name, got ${seen(skill.value)}`)
  if (placement !== 'full' && placement !== 'open-when') return fail(`${at}.placement must be full or open-when, got ${seen(placement)}`)
  if (file !== undefined && (typeof file !== 'string' || !FILE.test(file) || file === 'SKILL.md')) return fail(`${at}.file must be a .md file of the skill other than SKILL.md, got ${seen(file)}`)
  if (file !== undefined && placement !== 'open-when') return fail(`${at}.file needs placement open-when, got ${seen(placement)}`)
  if (placement === 'open-when' && (typeof when !== 'string' || when.trim() === '')) return fail(`${at}.when must be the case for open-when, got ${seen(when)}`)
  if (!target.ok) return target
  if (!reason.ok) return reason
  return {
    ok: true,
    value: { skill: skill.value, file: typeof file === 'string' ? file : null, placement, when: typeof when === 'string' ? when : null, for: target.value, reason: reason.value },
  }
}

function removeOf(value: unknown, at: string): Read<OverlayRemove> {
  const fields = fieldsOf(value)
  if (fields === null) return fail(`${at} must be an object, got ${seen(value)}`)
  const skill = textOf(fields, 'skill', at)
  const reason = textOf(fields, 'reason', at)
  if (!skill.ok) return skill
  if (!ID.test(skill.value)) return fail(`${at}.skill must be a skill name, got ${seen(skill.value)}`)
  if (!reason.ok) return reason
  return { ok: true, value: { skill: skill.value, reason: reason.value } }
}

/** A repo's overlay: format 2 gives its adds and removes, format 1 is the form of the old table, which nothing reads any more. */
export function parseOverlay(text: string, version: string): OverlayRead {
  const fields = jsonOf(text, 'overlay')
  if (!fields.ok) return { kind: 'broken', problem: fields.problem }
  const format = fields.value['format']
  if (format === 1) return { kind: 'format-1' }
  if (format !== FORMAT) return { kind: 'broken', problem: `overlay.format must be ${String(FORMAT)}, got ${seen(format)}` }
  const adds = fields.value['add'] === undefined ? ({ ok: true, value: [] } as const) : listOf(fields.value, 'add', 'overlay')
  const removes = fields.value['remove'] === undefined ? ({ ok: true, value: [] } as const) : listOf(fields.value, 'remove', 'overlay')
  if (!adds.ok) return { kind: 'broken', problem: adds.problem }
  if (!removes.ok) return { kind: 'broken', problem: removes.problem }
  const add = each(adds.value, 'overlay.add', addOf)
  const remove = each(removes.value, 'overlay.remove', removeOf)
  if (!add.ok) return { kind: 'broken', problem: add.problem }
  if (!remove.ok) return { kind: 'broken', problem: remove.problem }
  return { kind: 'overlay', overlay: { add: add.value, remove: remove.value, overlayVersion: version } }
}
