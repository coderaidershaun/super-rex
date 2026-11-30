// The cap: the most skills in full that one task's brief may have, read from the session, else the repo, else the default, and the one check that rex_assign and rex_job_plan both make.
// The repo's file is read here at each call, so a bad value refuses the call and never turns the mod off.
import type { EngineInterface } from 'claude-code'

import type { Read } from './table'

export const DEFAULT_SKILL_CAP = 3

/** `file` is the repo's config file, which a cap from the repo names in its refusal. */
export type SkillCap = { readonly cap: number; readonly from: 'session' | 'repo' | 'default'; readonly file: string }

const SESSION_VALUE = /^[1-9][0-9]?$/

function isCap(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 99
}

async function repoValue($: EngineInterface, file: string): Promise<Read<unknown>> {
  if (!(await $.fs.exists(file))) {
    return { ok: true, value: undefined }
  }
  try {
    const value: unknown = JSON.parse(await $.fs.read(file))
    return { ok: true, value: typeof value === 'object' && value !== null ? Reflect.get(value, 'skill_cap') : undefined }
  } catch (error) {
    if (error instanceof Error) {
      return { ok: false, problem: `${file} could not be read for skill_cap, got ${error.message}; fix the file, or remove it` }
    }
    throw error
  }
}

/** The cap in force: `REX_SKILL_CAP` of the session when set, even when the repo sets one too, else `skill_cap` of `<repo>/.rex/config.json` when the key is there, else 3. */
export async function skillCapOf($: EngineInterface, repo: string): Promise<Read<SkillCap>> {
  const file = `${repo.replace(/\/+$/, '')}/.rex/config.json`
  const session = await $.env.get('REX_SKILL_CAP')
  if (session !== undefined) {
    return SESSION_VALUE.test(session)
      ? { ok: true, value: { cap: Number(session), from: 'session', file } }
      : { ok: false, problem: `REX_SKILL_CAP must be a whole number from 1 to 99, got ${JSON.stringify(session)}; set it to 3, or unset it` }
  }
  const read = await repoValue($, file)
  if (!read.ok) return read
  if (read.value === undefined) {
    return { ok: true, value: { cap: DEFAULT_SKILL_CAP, from: 'default', file } }
  }
  return isCap(read.value)
    ? { ok: true, value: { cap: read.value, from: 'repo', file } }
    : { ok: false, problem: `skill_cap of ${file} must be a whole number from 1 to 99, got ${JSON.stringify(read.value) ?? 'none'}; set it to 3, or remove the key` }
}

function fromPhrase(cap: SkillCap): string {
  switch (cap.from) {
    case 'session':
      return 'REX_SKILL_CAP of this session'
    case 'repo':
      return `skill_cap of ${cap.file}`
    case 'default':
      return 'the default'
    default:
      return assertNever(cap.from)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled cap source: ${JSON.stringify(value)}`)
}

/** The refusal of a task with more skills in full than the cap, without the tool's name; null when the task is within it. */
export function overCap(task: string, full: readonly string[], cap: SkillCap): string | null {
  if (full.length <= cap.cap) {
    return null
  }
  const over = full.length - cap.cap
  return `task ${task} has ${String(full.length)} skills in full, got ${full.join(', ')}; the cap is ${String(cap.cap)} (${fromPhrase(cap)}): move ${String(over)} of them to open-when with its case, or split the task into passes that run in sequence`
}
