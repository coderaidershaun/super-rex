// The cursor of rex_skill_search: for each request, where each library goes on and what the earlier pages showed, so the next page loses no item and shows none twice.
// It is base64 of JSON, opaque to the agent; a cursor the mod cannot read is refused, and the agent searches again without it.
import { hashText } from '../skills/index'

/**
 * Where one library of one request goes on: fetch with `cursor` (null for its
 * first page), then leave out the first `skip` items of that page, which an
 * earlier page showed. A library with nothing left is not in the map.
 */
export type LibraryPlace = { readonly cursor: string | null; readonly skip: number }

export type RequestPlaces = { readonly [library: string]: LibraryPlace }

/** `seen` holds the short hash of each key that the earlier pages of the request showed, in the order shown. */
export type RequestCursor = { readonly places: RequestPlaces; readonly seen: readonly string[] }

export type SearchCursor = { readonly [request: string]: RequestCursor }

const VERSION = 2
const SHORT_HASH = /^[0-9a-f]{12}$/

/** The first 12 hex of the SHA-256 of a key: short, so the cursor of a long search stays small. */
export async function shortHash(key: string): Promise<string> {
  return (await hashText(key)).slice('sha256:'.length, 'sha256:'.length + 12)
}

/** The keys among `keys` whose short hash is in `seen`: what the earlier pages showed. */
export async function keysSeen(keys: readonly string[], seen: readonly string[]): Promise<ReadonlySet<string>> {
  const known = new Set(seen)
  const found = new Set<string>()
  for (const key of new Set(keys)) {
    if (known.has(await shortHash(key))) {
      found.add(key)
    }
  }
  return found
}

function base64Of(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function textOf(base64: string): string | null {
  try {
    const binary = atob(base64)
    return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)))
  } catch (error) {
    if (error instanceof Error) {
      return null
    }
    throw error
  }
}

/** The cursor of one request, in the form `{ v, requests: { <id>: { libraries, skip, seen } } }`. */
export function encodeCursor(request: string, places: RequestPlaces, seen: readonly string[]): string {
  const libraries = Object.fromEntries(Object.entries(places).map(([name, place]) => [name, place.cursor]))
  const skip = Object.fromEntries(Object.entries(places).map(([name, place]) => [name, place.skip]))
  return base64Of(JSON.stringify({ v: VERSION, requests: { [request]: { libraries, skip, seen } } }))
}

function isObject(value: unknown): value is { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requestOf(value: unknown): RequestCursor | null {
  if (!isObject(value) || !isObject(value['libraries']) || !isObject(value['skip'])) {
    return null
  }
  const seen = value['seen']
  if (!Array.isArray(seen) || !seen.every((key: unknown) => typeof key === 'string' && SHORT_HASH.test(key))) {
    return null
  }
  const skips = value['skip']
  const places: { [library: string]: LibraryPlace } = {}
  for (const [name, cursor] of Object.entries(value['libraries'])) {
    const skip = skips[name] ?? 0
    if ((cursor !== null && typeof cursor !== 'string') || typeof skip !== 'number' || !Number.isSafeInteger(skip) || skip < 0) {
      return null
    }
    places[name] = { cursor, skip }
  }
  return { places, seen: seen.map(String) }
}

/** The places and seen keys of each request the cursor names, or null when it is not a cursor of this version of the mod. */
export function decodeCursor(cursor: string): SearchCursor | null {
  const text = textOf(cursor)
  let value: unknown
  try {
    value = text === null ? null : JSON.parse(text)
  } catch (error) {
    if (error instanceof SyntaxError) {
      return null
    }
    throw error
  }
  if (!isObject(value) || value['v'] !== VERSION || !isObject(value['requests'])) {
    return null
  }
  const requests: { [request: string]: RequestCursor } = {}
  for (const [id, one] of Object.entries(value['requests'])) {
    const read = requestOf(one)
    if (read === null) {
      return null
    }
    requests[id] = read
  }
  return Object.keys(requests).length === 0 ? null : requests
}
