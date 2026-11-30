// The cards that rex_skill_search keeps for a job: one read from a library's item, the newest card of a skill, and the fingerprint a card gives for one of its files.
// Pure, so rex_assign, rex_job_plan and rex_skill read the same card the same way.
import type { RexCandidate, RexCardFile, RexCardOpenWhen, RexJob } from '../../types'
import { HOUSE_LIBRARY } from '../search/libraries'

type Fields = { readonly [key: string]: unknown }

const TIERS: readonly RexCandidate['tier'][] = ['A', 'B', 'C']
const ROLES: readonly RexCardFile['role'][] = ['topic', 'language', 'code']

function fieldsOf(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function listOf(value: unknown): readonly Fields[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value.flatMap((item: unknown) => {
    const fields = fieldsOf(item)
    return fields === null ? [] : [fields]
  })
}

function cardFile(fields: Fields): RexCardFile | null {
  const path = fields['path']
  const role = ROLES.find(each => each === fields['role'])
  if (typeof path !== 'string' || role === undefined) {
    return null
  }
  return { path, role, language: textOrNull(fields['language']), when: textOrNull(fields['when']), sha256: textOrNull(fields['sha256']) }
}

function cardOpenWhen(fields: Fields, ownSkill: string): RexCardOpenWhen | null {
  const when = fields['when']
  const skill = fields['skill']
  const file = fields['file']
  if (typeof when !== 'string' || (typeof skill !== 'string' && typeof file !== 'string')) {
    return null
  }
  return { skill: textOr(skill, ownSkill), file: textOrNull(file), when }
}

/**
 * The candidate that one shown item of a search gives, at its rank on the page.
 * An entry of `files` or `open_when` in a form the mod cannot read is left out;
 * an outside library's `why` is its own text, so it is kept as empty.
 */
export function candidateOf(item: Fields, library: string, rank: number): RexCandidate {
  const skill = textOr(item['skill'], '')
  const placement = item['placement']
  return {
    rank,
    skill,
    library,
    tier: TIERS.find(each => each === item['tier']) ?? 'C',
    slot: textOr(item['slot'], ''),
    placement: placement === 'full' || placement === 'open-when' ? placement : null,
    why: library === HOUSE_LIBRARY ? textOr(item['why'], '') : '',
    sha256: textOrNull(item['sha256']),
    files: listOf(item['files']).flatMap(fields => cardFile(fields) ?? []),
    openWhen: listOf(item['open_when']).flatMap(fields => cardOpenWhen(fields, skill) ?? []),
  }
}

/** The candidate of the newest search of the job that returned `skill` from `library`. */
export function cardOf(job: RexJob, library: string, skill: string): RexCandidate | undefined {
  const searched = job.searched ?? []
  for (let index = searched.length - 1; index >= 0; index -= 1) {
    const found = searched[index]?.candidates.find(card => card.library === library && card.skill === skill)
    if (found !== undefined) {
      return found
    }
  }
  return undefined
}

/** The bare hex the card gives for one of its files: `SKILL.md` from the card itself, another file from its `files` entry; null when it gives none. */
export function cardHash(card: RexCandidate, file: string): string | null {
  if (file === 'SKILL.md') {
    return card.sha256
  }
  return card.files.find(entry => entry.path === file)?.sha256 ?? null
}
