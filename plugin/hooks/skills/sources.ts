// Finds one skill file in the one order that the plan, the briefs and rex_skill share: the repo's .rex/skills, the library, the plugin's listed skills, the repo's .claude/skills, the person's own.
// A fork in .rex/skills shadows the library skill of its name; a library's text is trusted only when its sha256 is the hash of that text.
import type { EngineInterface } from 'claude-code'

import type { RexCandidate, RexJob, RexLibrary, RexSkillSource } from '../../types'
import { callLibrary, shownReason } from '../search/call'
import { HOUSE_LIBRARY, librariesOf } from '../search/libraries'
import { bareHex } from './cache'
import { hashText, laterFolders, nameProblem, readInFolder, repoFolders } from './resolve'
import type { Folder, SkillPlaces } from './resolve'

/** A file as its source gave it: `library` names the library whose `get` gave it, null for a folder's file; `hex` is the bare SHA-256 of its text. */
export type SourceFile = {
  readonly skill: string
  readonly file: string
  readonly source: RexSkillSource
  readonly library: string | null
  readonly hex: string
  readonly text: string
  /** The folder path the text was read from; null for a library's file. */
  readonly path: string | null
}

/** A library that did not answer and that a lookup passed by on its way to a later folder. */
export type Unanswered = { readonly library: string; readonly reason: string }

export type SourceRead =
  | { readonly kind: 'found'; readonly file: SourceFile; readonly unanswered: Unanswered | null }
  | { readonly kind: 'missing'; readonly holds: readonly string[] }
  | { readonly kind: 'outside'; readonly landed: string | null }
  | { readonly kind: 'not-text'; readonly path: string }
  | { readonly kind: 'broken'; readonly library: string; readonly said: string; readonly own: string }
  | { readonly kind: 'no-answer'; readonly library: string; readonly reason: string }

export type CardFound = { readonly card: RexCandidate; readonly call: string }

/** The card of the newest search of the job that returned `skill`, from `library` when one is named. */
export function newestCard(job: RexJob | null | undefined, skill: string, library: string | null = null): CardFound | undefined {
  const searched = job?.searched ?? []
  for (let index = searched.length - 1; index >= 0; index -= 1) {
    const entry = searched[index]
    const card = entry?.candidates.find(each => each.skill === skill && (library === null || each.library === library))
    if (entry !== undefined && card !== undefined) {
      return { card, call: entry.call }
    }
  }
  return undefined
}

/** The library to ask for a skill: the one named, else the library of its newest card, else the house library. Null when the named one is not a library of this session. */
export async function libraryFor($: EngineInterface, job: RexJob | null | undefined, skill: string, named: string | null): Promise<RexLibrary | null> {
  const libraries = await librariesOf($)
  const wanted = named ?? newestCard(job, skill)?.card.library ?? HOUSE_LIBRARY
  return libraries.find(each => each.name === wanted) ?? (named === null ? (libraries.find(each => each.name === HOUSE_LIBRARY) ?? null) : null)
}

function textField(value: unknown, key: string): string | undefined {
  const found: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
  return typeof found === 'string' ? found : undefined
}

async function fromFolder($: EngineInterface, folder: Folder, name: string, file: string): Promise<SourceRead | null> {
  const lookup = await readInFolder($, folder, name, file)
  if (lookup === null || lookup.kind !== 'found') {
    return lookup
  }
  const found = lookup.skill
  // The fingerprint is the hash of the text served, so a file whose bytes are not exactly that text's UTF-8 (a byte order mark, a broken byte) is refused.
  if ((await hashText(found.text)) !== found.hash) {
    return { kind: 'not-text', path: found.path }
  }
  return { kind: 'found', file: { skill: name, file, source: found.source, library: null, hex: bareHex(found.hash), text: found.text, path: found.path }, unanswered: null }
}

async function fromLibrary($: EngineInterface, library: RexLibrary, name: string, file: string): Promise<SourceRead | null> {
  const answer = await callLibrary($, library, 'get', { skill: name, file })
  if (!answer.ok) {
    return answer.code === 'not_found' ? null : { kind: 'no-answer', library: library.name, reason: shownReason(library.name, answer) }
  }
  const text = textField(answer.value, 'text')
  const said = textField(answer.value, 'sha256')
  if (text === undefined || said === undefined) {
    return { kind: 'no-answer', library: library.name, reason: 'an answer with no text and sha256' }
  }
  const own = bareHex(await hashText(text))
  if (said !== own) {
    return { kind: 'broken', library: library.name, said, own }
  }
  return { kind: 'found', file: { skill: name, file, source: 'plugin', library: library.name, hex: own, text, path: null }, unanswered: null }
}

/** What a library that does not answer does to a lookup: it ends it, or, for a file with no expected fingerprint, the later folders are still asked. */
export type SilentLibrary = 'refuse' | 'ask-later-folders'

/**
 * The file from the first source that holds it: the `.rex/skills` folders,
 * then `library` (null asks none), then the later folders. A folder whose
 * skill lacks the file passes it on to the next source; when none holds it,
 * the answer lists the files of the first folder that held the skill. With
 * `ask-later-folders`, a library that does not answer passes the file on too:
 * a file found later names that library, and its failure is the answer when
 * no later folder holds the file.
 */
export async function readSource($: EngineInterface, places: SkillPlaces, library: RexLibrary | null, name: string, file: string, silent: SilentLibrary = 'refuse'): Promise<SourceRead> {
  if (nameProblem(name, file) !== null) {
    return { kind: 'missing', holds: [] }
  }
  type Step = { readonly folder: Folder } | { readonly library: RexLibrary }
  const steps: readonly Step[] = [...repoFolders(places).map(folder => ({ folder })), ...(library === null ? [] : [{ library }]), ...laterFolders(places).map(folder => ({ folder }))]
  let missing: SourceRead = { kind: 'missing', holds: [] }
  let isMissingSeen = false
  let unanswered: Extract<SourceRead, { readonly kind: 'no-answer' }> | null = null
  for (const step of steps) {
    const read = 'library' in step ? await fromLibrary($, step.library, name, file) : await fromFolder($, step.folder, name, file)
    if (read === null) {
      continue
    }
    if (read.kind === 'no-answer' && silent === 'ask-later-folders') {
      unanswered = read
      continue
    }
    if (read.kind === 'found' && unanswered !== null) {
      return { ...read, unanswered: { library: unanswered.library, reason: unanswered.reason } }
    }
    if (read.kind !== 'missing') {
      return read
    }
    if (!isMissingSeen) {
      missing = read
      isMissingSeen = true
    }
  }
  return unanswered ?? missing
}

/** True when a `.rex/skills` folder of the caller holds the file, which then comes before any library copy. */
export async function hasRepoCopy($: EngineInterface, places: SkillPlaces, name: string, file: string): Promise<boolean> {
  for (const folder of repoFolders(places)) {
    if ((await $.fs.exists(`${folder.dir}/${name}/SKILL.md`)) && (await $.fs.exists(`${folder.dir}/${name}/${file}`))) return true
  }
  return false
}
