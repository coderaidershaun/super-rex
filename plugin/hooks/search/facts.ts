// The two repo facts of a request form, read by code from the repo, because an agent's guess of the files and dependencies a repo holds is not evidence.
import type { EngineInterface } from 'claude-code'

import { git } from '../tools/git'

/** Each fact holds at most this many entries: the first ones in sort order. */
export const FACTS_CAP = 200

const MANIFESTS = new Set(['Cargo.toml', 'package.json', 'go.mod', 'pyproject.toml', 'requirements.txt', 'Gemfile', 'pom.xml', 'build.gradle', 'build.gradle.kts'])
const CARGO_TABLES = new Set(['dependencies', 'dev-dependencies', 'build-dependencies', 'workspace.dependencies'])
const PACKAGE_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies'] as const

export type RepoFacts = {
  readonly repoHas: readonly string[]
  readonly repoDependencies: readonly string[]
  /** True when a fact held more than `FACTS_CAP` entries and was cut. */
  readonly isCapped: boolean
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

function sortedUnique(names: Iterable<string>): string[] {
  return [...new Set(names)].sort()
}

/** The tracked files at the repo root, and each tracked manifest at any depth. */
export function repoHasOf(tracked: readonly string[]): string[] {
  return sortedUnique(tracked.filter(path => !path.includes('/') || MANIFESTS.has(fileName(path))))
}

/** The package names of the four dependency tables of a Cargo.toml, in either form: `name = ...` under the table, or a table `[dependencies.name]`. */
export function cargoDependencies(text: string): string[] {
  const names: string[] = []
  let isInTable = false
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const header = /^\[([^\]]+)\]$/.exec(line)?.[1]?.trim()
    if (header !== undefined) {
      const parent = header.slice(0, header.lastIndexOf('.'))
      const isSubTable = CARGO_TABLES.has(parent) && !CARGO_TABLES.has(header)
      isInTable = CARGO_TABLES.has(header)
      if (isSubTable) {
        names.push(header.slice(parent.length + 1))
      }
      continue
    }
    const name = /^([A-Za-z0-9_-]+)\s*[=.]/.exec(line)?.[1]
    if (isInTable && name !== undefined) {
      names.push(name)
    }
  }
  return names
}

/** The package names of `dependencies`, `devDependencies` and `peerDependencies` of a package.json; a file that is not JSON gives none. */
export function packageDependencies(text: string): string[] {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) {
      return []
    }
    throw error
  }
  return PACKAGE_FIELDS.flatMap(field => {
    const table: unknown = typeof value === 'object' && value !== null ? Reflect.get(value, field) : undefined
    return typeof table === 'object' && table !== null && !Array.isArray(table) ? Object.keys(table) : []
  })
}

async function readText($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(path)
  } catch (error) {
    if (error instanceof Error) {
      return null
    }
    throw error
  }
}

/**
 * The repo facts of `repo` as git tracks it now. A repo that git cannot list
 * gives none, and a manifest that cannot be read gives no dependencies.
 */
export async function readRepoFacts($: EngineInterface, repo: string): Promise<RepoFacts> {
  const listed = await git($, repo, ['ls-files', '-z'])
  const tracked = listed.exitCode === 0 ? listed.stdout.split('\0').filter(path => path !== '') : []
  const dependencies: string[] = []
  for (const path of tracked.filter(each => fileName(each) === 'Cargo.toml' || fileName(each) === 'package.json')) {
    const text = await readText($, `${repo}/${path}`)
    if (text !== null) {
      dependencies.push(...(fileName(path) === 'Cargo.toml' ? cargoDependencies(text) : packageDependencies(text)))
    }
  }
  const repoHas = repoHasOf(tracked)
  const repoDependencies = sortedUnique(dependencies)
  return { repoHas: repoHas.slice(0, FACTS_CAP), repoDependencies: repoDependencies.slice(0, FACTS_CAP), isCapped: repoHas.length > FACTS_CAP || repoDependencies.length > FACTS_CAP }
}
