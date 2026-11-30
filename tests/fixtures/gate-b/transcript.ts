// Reads the stream-json transcript of a nested session: its records, every tool call of the main loop and of each sub-agent, and the answer of each call.
import { isRecord, jsonOf, listOf, textOf } from './common.ts'
import type { Json } from './common.ts'

export type ToolUse = { readonly id: string; readonly name: string; readonly parent: string | null; readonly input: unknown }

export type ToolResult = { readonly text: string; readonly isError: boolean }

export type Transcript = { readonly records: readonly Json[]; readonly uses: readonly ToolUse[]; readonly init: Json | undefined; readonly result: Json | undefined }

function contentOf(record: Json): readonly unknown[] {
  const message = record['message']
  return listOf(isRecord(message) ? message['content'] : undefined)
}

export function transcriptOf(stdout: string): Transcript {
  const records = stdout
    .split('\n')
    .filter(line => line.startsWith('{'))
    .map(jsonOf)
    .filter(isRecord)
  const uses: ToolUse[] = []
  for (const record of records.filter(each => each['type'] === 'assistant')) {
    const parent = typeof record['parent_tool_use_id'] === 'string' ? record['parent_tool_use_id'] : null
    for (const block of contentOf(record)) {
      if (isRecord(block) && block['type'] === 'tool_use') {
        uses.push({ id: textOf(block['id']), name: textOf(block['name']), parent, input: block['input'] })
      }
    }
  }
  const init = records.find(record => record['type'] === 'system' && record['subtype'] === 'init')
  const result = records.findLast(record => record['type'] === 'result')
  return { records, uses, init, result }
}

export function resultOf(transcript: Transcript, toolUseId: string): ToolResult | null {
  for (const record of transcript.records.filter(each => each['type'] === 'user')) {
    for (const block of contentOf(record)) {
      if (!isRecord(block) || block['type'] !== 'tool_result' || block['tool_use_id'] !== toolUseId) {
        continue
      }
      const content = block['content']
      const text = typeof content === 'string' ? content : listOf(content).map(part => (isRecord(part) && typeof part['text'] === 'string' ? part['text'] : '')).join('')
      return { text, isError: block['is_error'] === true }
    }
  }
  return null
}

export function callsOf(transcript: Transcript, tool: string): readonly ToolUse[] {
  return transcript.uses.filter(use => use.name === tool)
}

/** The answers of every call of one tool that was answered without an error, in order. */
export function answersOf(transcript: Transcript, tool: string): readonly string[] {
  return callsOf(transcript, tool).flatMap(use => {
    const result = resultOf(transcript, use.id)
    return result === null || result.isError ? [] : [result.text]
  })
}
