// Finds one skill file in the one order of libraries that search, the plan, the briefs and rex_skill share: a folder is read as it is, and a library is asked with get.
// A skill of an earlier library shadows one of the same name in a later one; a library's text is trusted only when its sha256 is the hash of that text, and a pinned library only at its pin.
import type { EngineInterface } from 'claude-code'

import type { RexCandidate, RexJob, RexLibrary, RexLibraryPlace, RexSkillSource } from '../../types'
import { callLibrary, shownReason } from '../search/call'
import { folderOf as heldIn, isOwnLibrary, libraryOrder } from '../search/libraries'
import type { LibraryOrder } from '../search/libraries'
import { bareHex } from './cache'
import { hashText, nameProblem, readInFolder } from './resolve'
import type { Folder, SkillPlaces } from './resolve'

/** A file as its source gave it; `hex` is the bare SHA-256 of its text. */
export type SourceFile = {
  readonly skill: string
  readonly file: string
  readonly source: RexSkillSource
  /** The library whose `get` gave it, null for a folder's file. */
  readonly library: string | null
  /** The library of the one order that held it, a folder's own name among them: its cards are the ones that describe this file. */
  readonly from: string
  /** The pin of the library that gave it; null when that library is followed. */
  readonly pin: string | null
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
  /**
   * `by`, a place earlier in the order than the library the caller named,
   * holds the skill, so the named library is not asked and none of its files
   * is served; whether it holds the skill is not known here. `holds` lists the
   * files of `by`'s copy when it lacks the file; null when it has it.
   */
  | { readonly kind: 'shadowed'; readonly library: string; readonly by: string; readonly holds: readonly string[] | null }
  | { readonly kind: 'outside'; readonly landed: string | null }
  | { readonly kind: 'not-text'; readonly path: string }
  | { readonly kind: 'broken'; readonly library: string; readonly said: string; readonly own: string }
  | { readonly kind: 'no-answer'; readonly library: string; readonly reason: string }
  /** A pinned library whose `head` answers another version than its pin: nothing of it is fetched. */
  | { readonly kind: 'pinned'; readonly library: string; readonly pin: string; readonly seen: string }
  /** The config's list of libraries is malformed; `problem` follows "<tool>: ". */
  | { readonly kind: 'bad-list'; readonly problem: string }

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

/** What a pinned library's `head` says of its pin. `names` are the skills it serves, null when it did not say. */
type PinCheck = { readonly kind: 'at-pin' } | { readonly kind: 'moved'; readonly seen: string; readonly names: readonly string[] | null } | { readonly kind: 'no-answer'; readonly reason: string }

/**
 * The libraries of one tool call: the one order, read when a lookup first
 * needs it, and the `head` of each pinned library, asked once. Only
 * `walkOrder` and the pin check of this module change it.
 */
export type Walk = {
  readonly places: SkillPlaces
  orderRead: Promise<LibraryOrder> | null
  readonly pins: Map<string, Promise<PinCheck>>
}

export function startWalk(places: SkillPlaces): Walk {
  return { places, orderRead: null, pins: new Map() }
}

/** The one order of the walk's caller, or the problem of the config's list of libraries. */
export function walkOrder($: EngineInterface, walk: Walk): Promise<LibraryOrder> {
  walk.orderRead ??= libraryOrder($, walk.places)
  return walk.orderRead
}

function pinCheck($: EngineInterface, walk: Walk, library: RexLibrary, pin: string): Promise<PinCheck> {
  const asked = walk.pins.get(library.name) ?? askPin($, library, pin)
  walk.pins.set(library.name, asked)
  return asked
}

function fieldOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

function textField(value: unknown, key: string): string | undefined {
  const found = fieldOf(value, key)
  return typeof found === 'string' ? found : undefined
}

const VERSION = /^sha256:[0-9a-f]{64}$/
const HEX = /^[0-9a-f]{64}$/

/** An outside library's own words must not reach an agent in a refusal, so a value of its answer is shown only when it has the form of a fingerprint. */
function shownValue(library: string, value: string, form: RegExp, otherwise: string): string {
  return isOwnLibrary(library) || form.test(value) ? value : otherwise
}

/** The sha256 that a library's card or answer gave, as a refusal shows it. */
export function shownHex(library: string, value: string): string {
  return shownValue(library, value, HEX, 'a value that is not 64 hex digits')
}

async function askPin($: EngineInterface, library: RexLibrary, pin: string): Promise<PinCheck> {
  const answer = await callLibrary($, library, 'head', { include: ['names'] })
  if (!answer.ok) {
    return { kind: 'no-answer', reason: shownReason(library.name, answer) }
  }
  const seen = textField(answer.value, 'version')
  if (seen === undefined) {
    return { kind: 'no-answer', reason: 'an answer with no version' }
  }
  if (seen === pin) {
    return { kind: 'at-pin' }
  }
  const names = fieldOf(answer.value, 'names')
  const shown = shownValue(library.name, seen, VERSION, 'a version that is not sha256: and 64 hex digits')
  return { kind: 'moved', seen: shown, names: Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : null }
}

/** A folder that is none of the local places is the plugin's own. */
const FOLDER_SOURCE: { readonly [place in RexLibraryPlace]: RexSkillSource } = { main: 'main', worktree: 'worktree', house: 'plugin', listed: 'plugin', outside: 'plugin', project: 'project', user: 'user' }

/** The folder the mod reads itself for a folder library; null for a library that is asked with `get`. */
function folderOf(library: RexLibrary): Folder | null {
  return library.reach?.kind === 'folder' ? { source: FOLDER_SOURCE[library.place ?? 'listed'], dir: library.reach.dir } : null
}

async function fromFolder($: EngineInterface, folder: Folder, library: string, name: string, file: string): Promise<SourceRead | null> {
  const lookup = await readInFolder($, folder, name, file)
  if (lookup === null || lookup.kind !== 'found') {
    return lookup
  }
  const found = lookup.skill
  // The fingerprint is the hash of the text served, so a file whose bytes are not exactly that text's UTF-8 (a byte order mark, a broken byte) is refused.
  if ((await hashText(found.text)) !== found.hash) {
    return { kind: 'not-text', path: found.path }
  }
  return { kind: 'found', file: { skill: name, file, source: found.source, library: null, from: library, pin: null, hex: bareHex(found.hash), text: found.text, path: found.path }, unanswered: null }
}

/** The pin's verdict on a `get` of `name`: null lets it go on. A library off its pin is passed by only for a skill it says it does not serve. */
async function pinProblem($: EngineInterface, walk: Walk, library: RexLibrary, pin: string, name: string): Promise<SourceRead | 'pass-by' | null> {
  const check = await pinCheck($, walk, library, pin)
  switch (check.kind) {
    case 'at-pin':
      return null
    case 'no-answer':
      return { kind: 'no-answer', library: library.name, reason: `head: ${check.reason}` }
    case 'moved':
      return check.names !== null && !check.names.includes(name) ? 'pass-by' : { kind: 'pinned', library: library.name, pin, seen: check.seen }
    default:
      return assertNever(check)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled pin check: ${JSON.stringify(value)}`)
}

/** Why a library gave no file: it does not hold the skill, or it answered that it has no such file, which does not say whether it holds the skill. */
type NoFile = 'no-such-skill' | 'no-such-file'

async function fromLibrary($: EngineInterface, walk: Walk, library: RexLibrary, name: string, file: string): Promise<SourceRead | NoFile> {
  const pin = library.pin ?? null
  const held = pin === null ? null : await pinProblem($, walk, library, pin, name)
  if (held !== null) {
    return held === 'pass-by' ? 'no-such-skill' : held
  }
  const answer = await callLibrary($, library, 'get', { skill: name, file })
  if (!answer.ok) {
    if (answer.code === 'not_found') {
      return file === 'SKILL.md' ? 'no-such-skill' : 'no-such-file'
    }
    return { kind: 'no-answer', library: library.name, reason: shownReason(library.name, answer) }
  }
  const text = textField(answer.value, 'text')
  const said = textField(answer.value, 'sha256')
  if (text === undefined || said === undefined) {
    return { kind: 'no-answer', library: library.name, reason: 'an answer with no text and sha256' }
  }
  const own = bareHex(await hashText(text))
  if (said !== own) {
    return { kind: 'broken', library: library.name, said: shownHex(library.name, said), own }
  }
  return { kind: 'found', file: { skill: name, file, source: 'plugin', library: library.name, from: library.name, pin, hex: own, text, path: null }, unanswered: null }
}

/** What a library that does not answer does to a lookup: it ends it, or, for a file with no expected fingerprint, the later folders are still asked. */
export type SilentLibrary = 'refuse' | 'ask-later-folders'

/**
 * Which libraries a lookup asks with `get`: the one named (null asks none: a
 * folder's file), or, by a job's searches, the library of the skill's newest
 * card, and each library in order when the job has no card of the skill.
 */
export type Asked = { readonly library: string | null } | { readonly searchedBy: RexJob | null | undefined }

/** The one library to ask, null for none, undefined for each in order. A card of a library that the order no longer holds asks each in order. */
function askedLibrary(asked: Asked, libraries: readonly RexLibrary[], name: string): string | null | undefined {
  if ('library' in asked) {
    return asked.library
  }
  const carded = newestCard(asked.searchedBy, name)?.card.library
  return libraries.some(library => library.name === carded) ? carded : undefined
}

/**
 * A library's answer for a file of a skill, with the skill kept whole: an
 * outside library that has no such file is asked whether it holds the skill,
 * and when it does, it is the skill's place and `lacks-file` ends the lookup.
 * Null passes the file on to the next place.
 */
async function askLibrary($: EngineInterface, walk: Walk, library: RexLibrary, name: string, file: string): Promise<SourceRead | 'lacks-file' | null> {
  const read = await fromLibrary($, walk, library, name, file)
  if (read === 'no-such-skill' || (read === 'no-such-file' && library.place !== 'outside')) {
    return null
  }
  if (read !== 'no-such-file') {
    return read
  }
  const skill = await callLibrary($, library, 'get', { skill: name, file: 'SKILL.md' })
  if (skill.ok) {
    return 'lacks-file'
  }
  return skill.code === 'not_found' ? null : { kind: 'no-answer', library: library.name, reason: shownReason(library.name, skill) }
}

/**
 * The file from the first library of the one order that holds it. Every folder
 * is read; a library is asked with `get` only when `asked` says so. A skill is
 * one library's as a whole: once the plugin library or a folder holds it, no
 * outside library is asked for any of its files, and an outside library that
 * holds it and lacks the file ends the lookup. Only a place of the plugin's or
 * the person's own passes a file that its skill lacks on to the next such
 * place, so a fork of one file still reads the others from the plugin
 * library. When no place holds the file, the answer lists the files of the
 * first folder that held the skill. With `ask-later-folders`, a library that
 * does not answer passes the file on to the later folders, never to another
 * library: a file found later names the library, and its failure is the
 * answer when no later folder holds the file.
 */
export async function readSource($: EngineInterface, walk: Walk, asked: Asked, name: string, file: string, silent: SilentLibrary = 'refuse'): Promise<SourceRead> {
  if (nameProblem(name, file) !== null) {
    return { kind: 'missing', holds: [] }
  }
  const order = await walkOrder($, walk)
  if (!order.ok) {
    return { kind: 'bad-list', problem: order.problem }
  }
  const one = askedLibrary(asked, order.libraries, name)
  let missing: SourceRead = { kind: 'missing', holds: [] }
  let isMissingSeen = false
  let holder: RexLibrary | null = null
  let shadowedNamed: string | null = null
  let unanswered: Extract<SourceRead, { readonly kind: 'no-answer' }> | null = null
  for (const library of order.libraries) {
    const folder = folderOf(library)
    const isAsked = one === undefined || one === library.name
    if (folder === null && (!isAsked || unanswered !== null)) {
      continue
    }
    if (library.place === 'outside') {
      holder ??= await pluginLibraryHolding($, order.libraries, walk.places.pluginRoot, name)
      if (holder !== null) {
        shadowedNamed = one === library.name ? library.name : shadowedNamed
        continue
      }
    }
    const read = folder === null ? await askLibrary($, walk, library, name, file) : await fromFolder($, folder, library.name, name, file)
    if (read === null) {
      continue
    }
    if (read === 'lacks-file') {
      return { kind: 'missing', holds: [] }
    }
    holder ??= folder === null ? null : library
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
  if (shadowedNamed !== null && holder !== null) {
    return shadowedRead($, shadowedNamed, holder, walk.places.pluginRoot, name, file)
  }
  return unanswered ?? missing
}

/** The plugin library when it is in the order and the folder its server serves holds the skill, the same test that search uses to shadow a later library's skill; else null. */
async function pluginLibraryHolding($: EngineInterface, libraries: readonly RexLibrary[], pluginRoot: string, name: string): Promise<RexLibrary | null> {
  const house = libraries.find(library => library.place === 'house')
  const dir = house === undefined ? null : heldIn(house, pluginRoot)
  return house !== undefined && dir !== null && (await $.fs.exists(`${dir}/${name}/SKILL.md`)) ? house : null
}

/** The named library's copy is shadowed by `holder`'s; the files of `holder`'s copy are listed when it lacks the file, so the caller can name one that it has. */
async function shadowedRead($: EngineInterface, named: string, holder: RexLibrary, pluginRoot: string, name: string, file: string): Promise<SourceRead> {
  const dir = heldIn(holder, pluginRoot)
  const lookup = dir === null ? null : await readInFolder($, { source: 'plugin', dir }, name, file)
  return { kind: 'shadowed', library: named, by: holder.name, holds: lookup?.kind === 'found' ? null : lookup?.kind === 'missing' ? lookup.holds : [] }
}

/**
 * True when a place that comes before `library` in the order shadows that
 * library's copy of the file. A skill of an outside library is shadowed as a
 * whole, by any earlier folder or the plugin library that holds the skill; a
 * file of the plugin library only by a folder that holds that file too.
 */
export async function isHeldBefore($: EngineInterface, libraries: readonly RexLibrary[], pluginRoot: string, library: string, name: string, file: string): Promise<boolean> {
  const isWholeSkill = libraries.some(each => each.name === library && each.place === 'outside')
  for (const earlier of libraries) {
    if (earlier.name === library) {
      return false
    }
    const dir = isWholeSkill ? heldIn(earlier, pluginRoot) : (folderOf(earlier)?.dir ?? null)
    if (dir === null || !(await $.fs.exists(`${dir}/${name}/SKILL.md`))) {
      continue
    }
    if (isWholeSkill || (await $.fs.exists(`${dir}/${name}/${file}`))) {
      return true
    }
  }
  return false
}

/** True when the mod reads this library of the order as a folder. */
export function isFolderLibrary(libraries: readonly RexLibrary[], library: string): boolean {
  return libraries.some(each => each.name === library && folderOf(each) !== null)
}

/** The refusal of a file of a pinned library whose version moved, in words that follow "<tool>: "; `repo` is the checkout whose config holds the pin. */
export function pinnedText(read: Extract<SourceRead, { readonly kind: 'pinned' }>, repo: string): string {
  return `library ${read.library} is pinned to ${read.pin}, got head ${read.seen}; nothing of its new version is fetched: tell the person, who reviews that version and sets the pin of ${read.library} in ${repo}/.rex/config.json to it`
}
