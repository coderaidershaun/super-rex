// Finds which libraries of one search hold a skill that a later library answered, so that the later copy is dropped as a whole skill even when the earlier library's page does not show it.
// A fork in a local folder must hide the plugin skill of its name for every request, not only for the requests its own search matches.
import type { EngineInterface } from 'claude-code'

import type { RexLibrary } from '../../types'
import type { Fetch } from './fetch'
import { folderOf } from './libraries'
import { SKILL_NAME } from './merge'
import type { Holders } from './merge'

/**
 * `list` holds the libraries of the search in the one order: those searched,
 * and the plugin's listed skills, which are never searched and still shadow.
 * A library read as a folder holds a skill when the folder has its SKILL.md;
 * an outside library holds the names its head listed, also when a cursor gave
 * it no search on this call. A skill is looked up
 * only in the libraries before the one that answered it, so a search of the
 * plugin library alone reads no file.
 */
export async function holdersOf($: EngineInterface, list: readonly RexLibrary[], fetch: Fetch, pluginRoot: string): Promise<Holders> {
  const order = list.map(library => library.name)
  const named = new Map([...fetch.earlierNames, ...fetch.libraries.map(state => [state.library.name, state.names] as const)].map(([library, names]) => [library, new Set(names)]))
  const held = new Map<string, Set<string>>()
  const asked = new Set<string>()
  for (const page of [...fetch.pages.values()].flat()) {
    const earlier = list.slice(0, Math.max(0, order.indexOf(page.library)))
    for (const item of page.result.items) {
      const skill = item['skill']
      if (typeof skill !== 'string' || !SKILL_NAME.test(skill)) {
        continue
      }
      for (const library of earlier) {
        const key = `${library.name}/${skill}`
        if (asked.has(key)) {
          continue
        }
        asked.add(key)
        const folder = folderOf(library, pluginRoot)
        const holds = folder === null ? named.get(library.name)?.has(skill) === true : await $.fs.exists(`${folder}/${skill}/SKILL.md`)
        if (holds) {
          held.set(library.name, (held.get(library.name) ?? new Set<string>()).add(skill))
        }
      }
    }
  }
  return { order, held }
}
