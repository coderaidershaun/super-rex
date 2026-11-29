// The skill libraries the mod asks, in priority order: a skill of an earlier library shadows one of the same name in a later one.
import type { EngineInterface } from 'claude-code'

import type { RexLibrary } from '../../types'

/** The plugin's own library: its items are the house's text, and every other library's text reaches an agent as data. */
export const HOUSE_LIBRARY = 'super-rex'

export const LIBRARIES: readonly RexLibrary[] = [{ name: HOUSE_LIBRARY, server: 'plugin:super-rex:library' }]

/** Where a test puts a longer list. The mod never writes it, so a session always reads the list above. */
const TEST_LIST = { plugin: 'super-rex', key: 'libraries' } as const

function isLibrary(value: unknown): value is RexLibrary {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'name') === 'string' && typeof Reflect.get(value, 'server') === 'string'
}

/** The libraries of this session: the list above, unless a test gave another that is not empty and has the form of a library list. */
export async function librariesOf($: EngineInterface): Promise<readonly RexLibrary[]> {
  const { value } = await $.state.get(TEST_LIST)
  const given: unknown = value
  return Array.isArray(given) && given.length > 0 && given.every(isLibrary) ? given : LIBRARIES
}
