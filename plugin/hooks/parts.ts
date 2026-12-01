// The four tables through which one module adds sub-commands, tools, status lines and brief parts to the work of another module, so neither edits the other's files.
// No entry holds or takes `$`: the engine refuses `$` inside an object. A sub-command and a tool act through their owner's own hook; the other two compute from data.
import type { AgentSpawnInput } from 'claude-code'

import type { RexBook, RexJob, RexRun, RexSkillSource } from '../types'

export type CallerKind = 'main' | 'builder' | 'master' | 'agent'

/** Who called a tool, read from the engine's `agentId` and the book, never from an argument. */
export type Caller = {
  readonly kind: CallerKind
  readonly agentId: string | null
  readonly job: RexJob | null
}

/**
 * One `/rex <name>` sub-command, as data. Its owner serves it with its own hook
 * `on('command.run', { command: 'rex', args: /^<name>(\s|$)/ }, hook)` and first asks the origin check that `commands` exports.
 */
export type Subcommand = {
  readonly name: string
  readonly summary: string
  readonly grantsAuthority: boolean
}

/**
 * One mod tool, as data, listed as `mcp__super-rex__<name>`. The `tools` module registers it with the engine;
 * its owner serves it with its own hook `on('tool.call', { tool: 'mcp__super-rex__<name>' }, hook)`.
 */
export type ToolEntry = {
  readonly name: string
  readonly description: string
  readonly inputSchema: { readonly [key: string]: unknown }
  readonly isDeferred: boolean
  readonly callers: readonly CallerKind[]
}

export type StatusContext = {
  readonly book: RexBook
  readonly job: RexJob | null
  readonly caller: Caller
}

export type StatusSection = {
  readonly name: string
  readonly order: number
  readonly lines: (ctx: StatusContext) => readonly string[]
}

/** A skill file the pipeline read for this brief before it asked the parts. */
export type BriefFile = {
  readonly skill: string
  readonly file: string
  readonly source: RexSkillSource
  readonly hash: string
  readonly text: string
  /** The library that gave the text, as the plan's manifest names it; null for a folder's file. */
  readonly library: string | null
}

/** `spawn` is absent when `rex_skill` with no name hands an agent its missing assembly. */
export type BriefContext = {
  readonly book: RexBook
  readonly job: RexJob
  readonly run: RexRun | null
  readonly spawn: AgentSpawnInput | null
  readonly role: string | null
  readonly task: string | null
  readonly files: readonly BriefFile[]
  /** The file the agent writes its report to, chosen once before the parts are asked. */
  readonly outputFile: string
}

/** One part of an assembled brief; the author's own text stands at order 30. */
export type BriefPart = {
  readonly name: string
  readonly order: number
  readonly text: (ctx: BriefContext) => string | null
}

export class DuplicateEntryError extends Error {
  readonly table: string
  readonly entry: string

  constructor(table: string, entry: string) {
    super(`table ${table} already holds an entry named ${entry}`)
    this.name = 'DuplicateEntryError'
    this.table = table
    this.entry = entry
  }
}

export class Table<T extends { readonly name: string }> {
  readonly label: string
  readonly #entries = new Map<string, T>()

  constructor(label: string) {
    this.label = label
  }

  add(entry: T): void {
    if (this.#entries.has(entry.name)) {
      throw new DuplicateEntryError(this.label, entry.name)
    }
    this.#entries.set(entry.name, entry)
  }

  get(name: string): T | undefined {
    return this.#entries.get(name)
  }

  entries(): readonly T[] {
    return [...this.#entries.values()]
  }
}

export type Parts = {
  readonly subcommands: Table<Subcommand>
  readonly tools: Table<ToolEntry>
  readonly statusSections: Table<StatusSection>
  readonly briefParts: Table<BriefPart>
}

export function createParts(): Parts {
  return {
    subcommands: new Table<Subcommand>('subcommands'),
    tools: new Table<ToolEntry>('tools'),
    statusSections: new Table<StatusSection>('statusSections'),
    briefParts: new Table<BriefPart>('briefParts'),
  }
}
