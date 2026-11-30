// Reads .rex/config.json, which says whether this session keeps a store, whether its jobs merge with no question and which outside skill libraries it searches, and the plugin's own version from its manifest.
import type { EngineInterface } from 'claude-code'

import type { RexLibrary } from '../../types'
import { errorText } from './failure'
import type { RexFailure } from './failure'

type Config = { readonly storage: 'on' | 'off'; readonly jobsFromSdk: boolean; readonly autoMerge: boolean }
type ConfigRead = { readonly kind: 'missing' } | { readonly kind: 'unreadable'; readonly reason: string } | { readonly kind: 'read'; readonly config: Config }

export async function readConfig($: EngineInterface, root: string): Promise<ConfigRead> {
  const path = `${root}/.rex/config.json`
  if (!(await $.fs.exists(path))) {
    return { kind: 'missing' }
  }
  let text: string
  try {
    text = await $.fs.read(path)
  } catch (error) {
    return { kind: 'unreadable', reason: errorText(error) }
  }
  return parseConfig(text)
}

export function parseConfig(text: string): ConfigRead {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    return { kind: 'unreadable', reason: errorText(error) }
  }
  if (typeof value !== 'object' || value === null) {
    return { kind: 'unreadable', reason: 'it holds no JSON object' }
  }
  const storage: unknown = Reflect.get(value, 'storage')
  const jobsFromSdk: unknown = Reflect.get(value, 'jobs_from_sdk')
  const autoMerge: unknown = Reflect.get(value, 'auto_merge')
  if (storage !== 'on' && storage !== 'off') {
    return { kind: 'unreadable', reason: `storage must be "on" or "off", got ${JSON.stringify(storage) ?? 'nothing'}` }
  }
  if (jobsFromSdk !== undefined && typeof jobsFromSdk !== 'boolean') {
    return { kind: 'unreadable', reason: `jobs_from_sdk must be true or false, got ${JSON.stringify(jobsFromSdk)}` }
  }
  if (autoMerge !== undefined && typeof autoMerge !== 'boolean') {
    return { kind: 'unreadable', reason: `auto_merge must be true or false, got ${JSON.stringify(autoMerge)}` }
  }
  return { kind: 'read', config: { storage, jobsFromSdk: jobsFromSdk ?? true, autoMerge: autoMerge ?? false } }
}

/** The plugin's own version, from its manifest; `unknown` when the manifest cannot be read. */
export async function pluginVersion($: EngineInterface): Promise<string> {
  try {
    const value: unknown = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))
    const version: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, 'version') : undefined
    return typeof version === 'string' ? version : 'unknown'
  } catch (error) {
    return `unknown (${errorText(error)})`
  }
}

/** The plugin's own skill library: its name in every answer, and its server as `$.mcp.call` takes it. */
export const PLUGIN_LIBRARY = { name: 'super-rex', server: 'plugin:super-rex:library' } as const

/** True for super-rex, super-rex-* and local-*: the names of the libraries that keep their fixed places, which a config entry may not take. */
export function isReservedLibraryName(name: string): boolean {
  return name === PLUGIN_LIBRARY.name || name.startsWith(`${PLUGIN_LIBRARY.name}-`) || name.startsWith('local-')
}

/** The outside libraries of a repo's config in its order, or the one problem of its libraries list, in words that follow "<tool>: ". */
export type LibrariesRead = { readonly ok: true; readonly libraries: readonly RexLibrary[] } | { readonly ok: false; readonly problem: string }

const LIBRARY_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/
/** A server name in the two forms whose raw tool names the library guard can spell exactly. */
const SERVER_NAME = /^(?:[A-Za-z0-9_-]{1,64}|plugin:[a-z0-9-]+:[A-Za-z0-9_-]+)$/
const PINNED_VERSION = /^sha256:[0-9a-f]{64}$/
const ENTRY_KEYS = ['name', 'server', 'command', 'follow', 'pin']
/** The only command the mod runs from a config: a file that a repo commits must start no other program. */
const SERVE_COMMAND = ['rex', 'skills', 'serve']
const SEEN_LENGTH = 80

function seen(value: unknown): string {
  return (JSON.stringify(value) ?? 'nothing').slice(0, SEEN_LENGTH)
}

function isTextList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

type Entry = { readonly ok: true; readonly library: RexLibrary } | { readonly ok: false; readonly problem: string }

/** Where the config of a repo is. */
function configFile(repo: string): string {
  return `${repo}/.rex/config.json`
}

/** One entry of the list as a library, or its first problem. `earlier` holds the names of the entries before it, and `repo` is the repo whose config holds the list. */
function entryOf(value: unknown, index: number, earlier: readonly string[], repo: string): Entry {
  const file = configFile(repo)
  const at = `libraries[${String(index)}]`
  const bad = (key: string, rule: string, got: string, fix: string): Entry => ({ ok: false, problem: `${at}${key} of ${file} ${rule}, got ${got}; ${fix}` })
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return bad('', 'must be an object with name, server or command, and follow or pin', seen(value), 'give each library as such an object')
  }
  const name: unknown = Reflect.get(value, 'name')
  if (typeof name !== 'string' || !LIBRARY_NAME.test(name)) {
    return bad('.name', 'must be a name of a-z, 0-9 and -, at most 40 characters', seen(name), 'give a name such as team-skills')
  }
  if (isReservedLibraryName(name)) {
    return bad('.name', 'names a library that is searched always', seen(name), "remove the entry: super-rex, super-rex-* and local-* are the plugin's own library and the local folders")
  }
  const repeated = earlier.indexOf(name)
  if (repeated !== -1) {
    return bad('.name', `repeats the name of libraries[${String(repeated)}]`, seen(name), 'give each library its own name')
  }
  const server: unknown = Reflect.get(value, 'server')
  const command: unknown = Reflect.get(value, 'command')
  if ((server === undefined) === (command === undefined)) {
    return bad('', 'must have one of server and command', server === undefined ? 'neither' : 'both', 'give server for an MCP server that Claude Code runs, or command for rex skills serve')
  }
  if (server !== undefined && (typeof server !== 'string' || !SERVER_NAME.test(server))) {
    return bad('.server', 'must be a server name of letters, digits, _ and - as /mcp lists it, or plugin:<plugin>:<server>', seen(server), "give the server's name as /mcp lists it")
  }
  if (server === PLUGIN_LIBRARY.server) {
    return bad('.server', "is the plugin's own library", seen(server), 'remove the entry: super-rex is searched always')
  }
  if (command !== undefined && !(isTextList(command) && SERVE_COMMAND.every((word, place) => command[place] === word))) {
    return bad('.command', 'must be a list of text that starts with "rex", "skills", "serve"', seen(command), 'give the argv of rex skills serve --name <name> --library <folder>, or reach another server with server')
  }
  // Before the check of follow and pin, so that a misspelt pin is named as the key it is.
  const unknown = Object.keys(value).find(key => !ENTRY_KEYS.includes(key))
  if (unknown !== undefined) {
    return bad('', 'has a key that a library does not take', seen(unknown), 'a library takes name, server, command, follow and pin')
  }
  const follow: unknown = Reflect.get(value, 'follow')
  const pin: unknown = Reflect.get(value, 'pin')
  if ((follow === undefined) === (pin === undefined)) {
    return bad('', 'must have one of follow and pin', follow === undefined ? 'neither' : 'both', `give pin with the version that rex_job_open answers as library.${name}=, or follow: true for a library you trust as your own`)
  }
  if (follow !== undefined && follow !== true) {
    return bad('.follow', 'must be true', seen(follow), 'give pin with a version, or set follow to true')
  }
  if (pin !== undefined && (typeof pin !== 'string' || !PINNED_VERSION.test(pin))) {
    return bad('.pin', 'must be sha256: and 64 lower-case hex digits', seen(pin), `set it to the version that rex_job_open answers as library.${name}=`)
  }
  const pinned = typeof pin === 'string' ? pin : null
  if (typeof server === 'string') {
    return { ok: true, library: { name, server, reach: { kind: 'server', server }, place: 'outside', pin: pinned } }
  }
  const argv = isTextList(command) ? command : []
  // The command runs in the repo that names it, so a relative --library path of its config is read from that repo.
  return { ok: true, library: { name, server: `command: ${argv.join(' ')}`, reach: { kind: 'command', argv, cwd: repo }, place: 'outside', pin: pinned } }
}

/**
 * The outside libraries of a config's text, for the repo whose config it is:
 * each problem names the config's path, and a command library runs in the
 * repo. A text that is no config has no list; `readLibraries` refuses a file
 * with such a text.
 */
export function parseLibraries(text: string, repo: string): LibrariesRead {
  if (parseConfig(text).kind !== 'read') {
    return { ok: true, libraries: [] }
  }
  const config: unknown = JSON.parse(text)
  const list: unknown = typeof config === 'object' && config !== null ? Reflect.get(config, 'libraries') : undefined
  if (list === undefined) {
    return { ok: true, libraries: [] }
  }
  if (!Array.isArray(list)) {
    return {
      ok: false,
      problem: `libraries of ${configFile(repo)} must be a list of libraries, got ${seen(list)}; give a list such as [{"name": "team-skills", "server": "team-skills", "pin": "sha256:<64 hex>"}], or remove the key`,
    }
  }
  const libraries: RexLibrary[] = []
  for (const [index, value] of list.entries()) {
    const entry = entryOf(
      value,
      index,
      libraries.map(library => library.name),
      repo,
    )
    if (!entry.ok) {
      return entry
    }
    libraries.push(entry.library)
  }
  return { ok: true, libraries }
}

/**
 * The outside libraries of `<repo>/.rex/config.json`, read at each call, so a
 * bad list refuses the calls that need it and never turns the mod off; a
 * missing file, no key or an empty list gives none. A file that is there and
 * is no config is a problem: with no list the mod would know no library
 * server, and the library guard would let an agent of a job call their raw tools.
 */
export async function readLibraries($: EngineInterface, repo: string): Promise<LibrariesRead> {
  const file = configFile(repo)
  if (!(await $.fs.exists(file))) {
    return { ok: true, libraries: [] }
  }
  const unreadable = (reason: string): LibrariesRead => ({ ok: false, problem: `${file} cannot be read as a config, got ${reason}; correct it` })
  let text: string
  try {
    text = await $.fs.read(file)
  } catch (error) {
    return unreadable(errorText(error))
  }
  const config = parseConfig(text)
  if (config.kind === 'unreadable') {
    return unreadable(config.reason)
  }
  return parseLibraries(text, repo)
}

/** The failure a tool records when it refuses a call for a problem of the libraries list; the problem holds the key, the value seen and the fix. */
export function libraryConfigFailure(tool: string, problem: string): RexFailure {
  return { kind: 'library-config-bad', tool, key: 'libraries', value: problem }
}
