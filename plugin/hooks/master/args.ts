// Reads the arguments of the master's tools, which come from the model as unchecked JSON; the refusal and the readers that every mod tool shares come from tools/args.
import { field, refused } from '../tools/args'
import type { Refused } from '../tools/args'

export { field, isRefused, refused, word } from '../tools/args'
export type { Refused } from '../tools/args'

export function text(tool: string, event: object, key: string, todo: string): string | Refused {
  const value = field(event, key)
  return typeof value === 'string' && value.trim() !== '' ? value : refused(tool, `${key} must be text`, value, todo)
}

export function optionalText(tool: string, event: object, key: string): string | null | Refused {
  const value = field(event, key)
  if (value === undefined || value === null) {
    return null
  }
  return typeof value === 'string' && value.trim() !== '' ? value : refused(tool, `${key} must be text`, value, `call it again with ${key} as text, or without it`)
}

export function textList(tool: string, event: object, key: string): readonly string[] | Refused {
  const value = field(event, key)
  if (value === undefined || value === null) {
    return []
  }
  const isTextList = Array.isArray(value) && value.every((item: unknown) => typeof item === 'string')
  return isTextList ? value.map(String) : refused(tool, `${key} must be a list of job ids`, value, `call it again with a list such as ["0gaq820001"]`)
}

export function optionalNumber(tool: string, event: object, key: string, most: number): number | null | Refused {
  const value = field(event, key)
  if (value === undefined || value === null) {
    return null
  }
  const isAmount = typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= most
  return isAmount ? value : refused(tool, `${key} must be an amount from 0 to ${String(most)}`, value, 'call it again with a number of dollars')
}

export function optionalObject(tool: string, event: object, key: string): object | null | Refused {
  const value = field(event, key)
  if (value === undefined || value === null) {
    return null
  }
  return typeof value === 'object' && !Array.isArray(value) ? value : refused(tool, `${key} must be an object`, value, 'call it again with an object')
}
