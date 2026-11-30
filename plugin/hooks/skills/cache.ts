// Keeps each checked skill file in the main checkout under its fingerprint, so every brief after the plan is built with no library call.
// A file's name is the SHA-256 of its text, so a copy is written once and is trusted only when its bytes hash to its name.
import type { EngineInterface } from 'claude-code'

import { bytesOf, hashText, sha256Of } from './resolve'

const HEX = /^[0-9a-f]{64}$/

export function cacheFolder(repo: string): string {
  return `${repo.replace(/\/+$/, '')}/.rex/cache/skills`
}

/** The bare 64-hex of a fingerprint, with or without its `sha256:` prefix. */
export function bareHex(hash: string): string {
  return hash.startsWith('sha256:') ? hash.slice('sha256:'.length) : hash
}

export type CacheWrite = { readonly ok: true } | { readonly ok: false; readonly reason: string }

/** The text of the file named `hex`; null when the file is missing, cannot be read, or its bytes do not hash to its name. */
export async function cachedText($: EngineInterface, repo: string, hex: string): Promise<string | null> {
  if (!HEX.test(hex)) {
    return null
  }
  try {
    const read = await $.fs.read(`${cacheFolder(repo)}/${hex}`, { as: 'bytes' })
    const bytes = bytesOf(read.base64)
    return (await sha256Of(bytes)) === `sha256:${hex}` ? new TextDecoder().decode(bytes) : null
  } catch (error) {
    if (error instanceof Error) {
      return null
    }
    throw error
  }
}

/**
 * Writes `text` under its fingerprint `hex`, after the folder's own ignore
 * file; a valid copy already there is kept. Every caller names the file by the
 * hash of the text it holds, so a name that is not that hash is a bug.
 */
export async function cacheText($: EngineInterface, repo: string, hex: string, text: string): Promise<CacheWrite> {
  if (!HEX.test(hex) || (await hashText(text)) !== `sha256:${hex}`) {
    throw new Error(`skill cache: the name ${hex} is not the sha256 of the text written under it`)
  }
  if ((await cachedText($, repo, hex)) !== null) {
    return { ok: true }
  }
  const folder = cacheFolder(repo)
  const ignore = `${folder.slice(0, -'/skills'.length)}/.gitignore`
  try {
    if (!(await $.fs.exists(ignore))) {
      await $.fs.write(ignore, '*\n')
    }
    await $.fs.write(`${folder}/${hex}`, text)
    return { ok: true }
  } catch (error) {
    if (error instanceof Error) {
      return { ok: false, reason: error.message }
    }
    throw error
  }
}
