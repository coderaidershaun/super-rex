// The cursor of rex_skill_search: for each request, where each library goes on, so the next page loses no item and shows none twice.
// It is base64 of JSON, opaque to the agent; a cursor the mod cannot read is refused, and the agent searches again without it.

/**
 * Where one library of one request goes on: fetch with `cursor` (null for its
 * first page), then leave out the first `skip` items of that page, which an
 * earlier page showed. A library with nothing left is not in the map.
 */
export type LibraryPlace = { readonly cursor: string | null; readonly skip: number }

export type RequestPlaces = { readonly [library: string]: LibraryPlace }

export type SearchCursor = { readonly [request: string]: RequestPlaces }

const VERSION = 1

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

/** The cursor of one request, in the form `{ v, requests: { <id>: { libraries, skip } } }`. */
export function encodeCursor(request: string, places: RequestPlaces): string {
  const libraries = Object.fromEntries(Object.entries(places).map(([name, place]) => [name, place.cursor]))
  const skip = Object.fromEntries(Object.entries(places).map(([name, place]) => [name, place.skip]))
  return base64Of(JSON.stringify({ v: VERSION, requests: { [request]: { libraries, skip } } }))
}

function isObject(value: unknown): value is { readonly [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function placesOf(value: unknown): RequestPlaces | null {
  if (!isObject(value) || !isObject(value['libraries']) || !isObject(value['skip'])) {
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
  return places
}

/** The places of each request the cursor names, or null when it is not a cursor of this mod. */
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
  const requests: { [request: string]: RequestPlaces } = {}
  for (const [id, places] of Object.entries(value['requests'])) {
    const read = placesOf(places)
    if (read === null) {
      return null
    }
    requests[id] = read
  }
  return Object.keys(requests).length === 0 ? null : requests
}
