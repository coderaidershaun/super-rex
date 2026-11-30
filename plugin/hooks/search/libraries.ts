// The skill libraries of a caller in the one order that search, the plan, the brief and rex_skill share: a skill of an earlier library shadows one of the same name in a later one.
// The plugin's library, its listed skills and the local folders are the house's own text; every library the config adds is outside, and its text reaches an agent as data.
import type { EngineInterface } from 'claude-code'

import type { RexLibrary, RexLibraryPlace, RexLibraryReach } from '../../types'
import { isReservedLibraryName, PLUGIN_LIBRARY, readLibraries } from '../book/config'
import { laterFolders, repoFolders } from '../skills/resolve'
import type { Folder, SkillPlaces } from '../skills/resolve'

/** The plugin's own library: its items are the house's text, and every other library's text reaches an agent as data. */
export const HOUSE_LIBRARY = PLUGIN_LIBRARY.name

export const LIBRARIES: readonly RexLibrary[] = [{ name: HOUSE_LIBRARY, server: PLUGIN_LIBRARY.server }]

/** The plugin's listed skills: read as a folder, never searched. */
export const LISTED_LIBRARY = 'super-rex-listed'

export const LOCAL_LIBRARIES = { main: 'local-main', worktree: 'local-worktree', project: 'local-project', user: 'local-user' } as const

const OWN_LIBRARIES: ReadonlySet<string> = new Set([HOUSE_LIBRARY, LISTED_LIBRARY, ...Object.values(LOCAL_LIBRARIES)])

/** True for super-rex, super-rex-* and local-*: the names of the libraries that keep their fixed places, which a config entry may not take. */
export function isReservedName(name: string): boolean {
  return isReservedLibraryName(name)
}

/** True for the plugin library, its listed skills and the local folders: their text is shown as it is, and their cards declare items. */
export function isOwnLibrary(name: string): boolean {
  return OWN_LIBRARIES.has(name)
}

/** Where a test puts its own list. The mod never writes it, so a session reads the plugin library and the config. */
const TEST_LIST = { plugin: 'super-rex', key: 'libraries' } as const

const PLACES: readonly RexLibraryPlace[] = ['main', 'worktree', 'house', 'listed', 'outside', 'project', 'user']

function fieldOf(value: object, key: string): unknown {
  return Reflect.get(value, key)
}

function isReach(value: unknown): value is RexLibraryReach {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const kind = fieldOf(value, 'kind')
  if (kind === 'server') {
    return typeof fieldOf(value, 'server') === 'string'
  }
  if (kind === 'folder') {
    return typeof fieldOf(value, 'dir') === 'string'
  }
  const argv = fieldOf(value, 'argv')
  const cwd = fieldOf(value, 'cwd')
  return kind === 'command' && Array.isArray(argv) && argv.every(part => typeof part === 'string') && (cwd === undefined || typeof cwd === 'string')
}

function isLibrary(value: unknown): value is RexLibrary {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const reach = fieldOf(value, 'reach')
  const place = fieldOf(value, 'place')
  const pin = fieldOf(value, 'pin')
  const hasName = typeof fieldOf(value, 'name') === 'string' && typeof fieldOf(value, 'server') === 'string'
  const hasPlace = place === undefined || PLACES.some(each => each === place)
  return hasName && (reach === undefined || isReach(reach)) && hasPlace && (pin === undefined || pin === null || typeof pin === 'string')
}

/** A test's list when it gave one that is not empty and has the form of a library list, else null. */
async function testListOf($: EngineInterface): Promise<readonly RexLibrary[] | null> {
  const { value } = await $.state.get(TEST_LIST)
  const given: unknown = value
  return Array.isArray(given) && given.length > 0 && given.every(isLibrary) ? given : null
}

/** The plugin library and the outside libraries of this session: a test's list, else the plugin's own. */
export async function librariesOf($: EngineInterface): Promise<readonly RexLibrary[]> {
  return (await testListOf($)) ?? LIBRARIES
}

function folderLibrary(folder: Folder): RexLibrary {
  const named = (name: string, place: RexLibraryPlace): RexLibrary => ({ name, server: `folder: ${folder.dir}`, reach: { kind: 'folder', dir: folder.dir }, place })
  switch (folder.source) {
    case 'main':
      return named(LOCAL_LIBRARIES.main, 'main')
    case 'worktree':
      return named(LOCAL_LIBRARIES.worktree, 'worktree')
    case 'plugin':
      return named(LISTED_LIBRARY, 'listed')
    case 'project':
      return named(LOCAL_LIBRARIES.project, 'project')
    case 'user':
      return named(LOCAL_LIBRARIES.user, 'user')
    default:
      return assertNever(folder.source)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled folder source: ${JSON.stringify(value)}`)
}

/** A library of a list as the one order keeps it: with its place, and with the MCP server of its name when it gives no other way to reach it. */
function remoteLibrary(library: RexLibrary): RexLibrary {
  return { ...library, reach: library.reach ?? { kind: 'server', server: library.server }, place: library.place ?? (library.name === HOUSE_LIBRARY ? 'house' : 'outside') }
}

/**
 * The one order: the `.rex/skills` folders, the plugin library and right after
 * it the plugin's listed skills, the other libraries of `remote` in their
 * order, then the repo's `.claude/skills` and the person's own. Every folder
 * is in it whether or not it exists; a list with no plugin library puts the
 * listed skills first among `remote`.
 */
export function orderOf(places: SkillPlaces, remote: readonly RexLibrary[]): readonly RexLibrary[] {
  const [listed, ...afterOutside] = laterFolders(places).map(folderLibrary)
  const libraries = remote.map(remoteLibrary)
  const house = libraries.findIndex(library => library.name === HOUSE_LIBRARY)
  const beforeListed = libraries.slice(0, house + 1)
  const afterListed = libraries.slice(house + 1)
  return [...repoFolders(places).map(folderLibrary), ...beforeListed, ...(listed === undefined ? [] : [listed]), ...afterListed, ...afterOutside]
}

/** The one order of a caller, or the one problem of the config's libraries list, in words that follow "<tool>: ". */
export type LibraryOrder = { readonly ok: true; readonly libraries: readonly RexLibrary[] } | { readonly ok: false; readonly problem: string }

/** The one order of a caller: a test's list in place of the plugin library and the config's libraries when a test gave one, else both. */
export async function libraryOrder($: EngineInterface, places: SkillPlaces): Promise<LibraryOrder> {
  const given = await testListOf($)
  if (given !== null) {
    return { ok: true, libraries: orderOf(places, given) }
  }
  const configured = await readLibraries($, places.repo)
  if (!configured.ok) {
    return configured
  }
  return { ok: true, libraries: orderOf(places, [...LIBRARIES, ...configured.libraries]) }
}

/** The folder a library is read from as files: a local folder's or the listed skills' own, and for the plugin library the folder its server serves; null for an outside library. */
export function folderOf(library: RexLibrary, pluginRoot: string): string | null {
  if (library.reach?.kind === 'folder') {
    return library.reach.dir
  }
  return library.name === HOUSE_LIBRARY ? `${pluginRoot}/library` : null
}

/**
 * The libraries of an order that a search or a job open asks: every library
 * but the listed skills, and a local folder only when it exists, because the
 * server refuses a folder that is missing.
 */
export async function searchedLibraries($: EngineInterface, order: readonly RexLibrary[]): Promise<readonly RexLibrary[]> {
  const asked: RexLibrary[] = []
  for (const library of order) {
    if (library.place === 'listed') {
      continue
    }
    if (library.reach?.kind !== 'folder' || (await $.fs.exists(library.reach.dir))) {
      asked.push(library)
    }
  }
  return asked
}
