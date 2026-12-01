// The guard's shell reader: the simple commands of a line with their words, redirects and input.
// It reads the command as text and follows no symbolic link, so what it gives is a tripwire's view of the line, not the shell's.

/** One piece of a shell word: text as the program gets it, or something only the shell knows. */
export type Part =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'var'; readonly name: string }
  | { readonly kind: 'home' }
  | { readonly kind: 'glob' }
  | { readonly kind: 'unknown' }

export type Word = readonly Part[]

/** A redirect of a simple command: its operator, such as `>` or `<`, and the word after it. */
export type Redirect = { readonly op: string; readonly target: Word }

/** One simple command of a line. */
export type Simple = {
  readonly words: readonly Word[]
  /** Its redirects to and from files; a duplication such as `2>&1` is not one. */
  readonly redirects: readonly Redirect[]
  /** What it reads on its input from the line itself: the body of each here-document, and each here-string. */
  readonly input: readonly string[]
  /** The commands before it in its pipeline, whose output it reads. */
  readonly upstream: readonly Simple[]
}

export const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const NAME_START = /[A-Za-z_]/
const NAME_CHAR = /[A-Za-z0-9_]/

/** The index of the bracket that closes the one before `from`, or the end of the text when none does. */
function closing(text: string, from: number, open: string, close: string): number {
  let depth = 1
  for (let index = from; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') {
      index += 1
    } else if (char === open) {
      depth += 1
    } else if (char === close) {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }
  return text.length
}

type Building = { words: Word[]; redirects: Redirect[]; input: string[]; upstream: Simple[] }

function fresh(): Building {
  return { words: [], redirects: [], input: [], upstream: [] }
}

/**
 * The simple commands of a shell line. A command substitution is read as
 * commands of its own. A redirect target is no word of its command, and a
 * here-document body is no command: both are kept beside the words.
 */
export function simpleCommands(line: string): readonly Simple[] {
  const commands: Simple[] = []
  let current = fresh()
  let pipe: Simple[] = []
  let parts: Part[] = []
  let isWordOpen = false
  let redirectOp: string | null = null
  const heredocs: { readonly delimiter: string; readonly into: Building }[] = []

  const addText = (text: string): void => {
    const last = parts[parts.length - 1]
    if (last?.kind === 'text') {
      parts[parts.length - 1] = { kind: 'text', text: last.text + text }
    } else {
      parts.push({ kind: 'text', text })
    }
    isWordOpen = true
  }
  const add = (part: Part): void => {
    parts.push(part)
    isWordOpen = true
  }
  const endWord = (): void => {
    if (isWordOpen && redirectOp === '<<<') {
      current.input.push(written(parts))
    } else if (isWordOpen && redirectOp !== null) {
      current.redirects.push({ op: redirectOp, target: parts })
    } else if (isWordOpen) {
      current.words.push(parts)
    }
    if (isWordOpen) {
      redirectOp = null
    }
    parts = []
    isWordOpen = false
  }
  const endCommand = (isPipe: boolean): void => {
    endWord()
    if (current.words.length > 0 || current.redirects.length > 0 || current.input.length > 0 || heredocs.some(heredoc => heredoc.into === current)) {
      current.upstream = [...pipe]
      commands.push(current)
      pipe = isPipe ? [...pipe, current] : []
    } else if (!isPipe) {
      pipe = []
    }
    current = fresh()
  }
  const nested = (text: string): void => {
    commands.push(...simpleCommands(text))
  }
  /** Reads what follows a `$` at `at`; gives the index of its last character. */
  const dollar = (at: number): number => {
    const next = line[at + 1] ?? ''
    if (next === '(') {
      const end = closing(line, at + 2, '(', ')')
      nested(line.slice(at + 2, end))
      add({ kind: 'unknown' })
      return end
    }
    if (next === '{') {
      const end = closing(line, at + 2, '{', '}')
      const inner = line.slice(at + 2, end)
      add(NAME.test(inner) ? { kind: 'var', name: inner } : { kind: 'unknown' })
      return end
    }
    if (NAME_START.test(next)) {
      let end = at + 1
      while (end + 1 < line.length && NAME_CHAR.test(line[end + 1] ?? '')) {
        end += 1
      }
      add({ kind: 'var', name: line.slice(at + 1, end + 1) })
      return end
    }
    if (next === '' || /\s/.test(next) || next === '"') {
      addText('$')
      return at
    }
    add({ kind: 'unknown' })
    return at + 1
  }
  /** Reads a command in backticks that opens at `at`; gives the index of the closing one. */
  const backtick = (at: number): number => {
    let end = at + 1
    while (end < line.length && line[end] !== '`') {
      end += line[end] === '\\' ? 2 : 1
    }
    nested(line.slice(at + 1, end))
    add({ kind: 'unknown' })
    return end
  }
  /** Reads a redirect operator that opens at `at`; gives the index after it. */
  const redirect = (at: number): number => {
    let index = at
    while (line[index] === '>' || line[index] === '<' || line[index] === '|' || (index === at && line[index] === '&')) {
      index += 1
    }
    const op = line.slice(at, index)
    if (line[index] === '&') {
      index += 1
      while (/[\d-]/.test(line[index] ?? '')) {
        index += 1
      }
    } else if (line[index] !== '(') {
      redirectOp = op
    }
    return index
  }

  let index = 0
  while (index < line.length) {
    const char = line[index] ?? ''
    if (char === "'") {
      const end = line.indexOf("'", index + 1)
      addText(line.slice(index + 1, end === -1 ? line.length : end))
      index = end === -1 ? line.length : end + 1
      continue
    }
    if (char === '"') {
      isWordOpen = true
      index += 1
      while (index < line.length && line[index] !== '"') {
        const inner = line[index] ?? ''
        if (inner === '\\' && /[$`"\\\n]/.test(line[index + 1] ?? '')) {
          if (line[index + 1] !== '\n') {
            addText(line[index + 1] ?? '')
          }
          index += 2
        } else if (inner === '$') {
          index = dollar(index) + 1
        } else if (inner === '`') {
          index = backtick(index) + 1
        } else {
          addText(inner)
          index += 1
        }
      }
      index += 1
      continue
    }
    if (char === '\\') {
      if (line[index + 1] !== '\n') {
        addText(line[index + 1] ?? '')
      }
      index += 2
      continue
    }
    if (char === '\n') {
      endCommand(false)
      index += 1
      while (heredocs.length > 0) {
        const heredoc = heredocs.shift()
        const rows: string[] = []
        while (index < line.length) {
          const end = line.indexOf('\n', index)
          const row = line.slice(index, end === -1 ? line.length : end)
          index = end === -1 ? line.length : end + 1
          if (row.trim() === heredoc?.delimiter) {
            break
          }
          rows.push(row)
        }
        heredoc?.into.input.push(rows.join('\n'))
      }
      continue
    }
    if (char === ' ' || char === '\t') {
      endWord()
      index += 1
      continue
    }
    if (char === '#' && !isWordOpen) {
      const end = line.indexOf('\n', index)
      index = end === -1 ? line.length : end
      continue
    }
    if (char === '<' && line[index + 1] === '<' && line[index + 2] !== '<') {
      endWord()
      const named = /^<<-?\s*(?:'([^']*)'|"([^"]*)"|\\?([^\s;|&<>()]+))/.exec(line.slice(index))
      if (named !== null) {
        heredocs.push({ delimiter: named[1] ?? named[2] ?? named[3] ?? '', into: current })
        index += named[0].length
        continue
      }
    }
    if (char === '>' || char === '<' || (char === '&' && line[index + 1] === '>')) {
      // A file descriptor before the redirect, as in `2>`, is no word of the command.
      const isDescriptor = parts.length === 1 && parts[0]?.kind === 'text' && /^\d+$/.test(parts[0].text)
      if (isDescriptor) {
        parts = []
        isWordOpen = false
      }
      endWord()
      index = redirect(index)
      continue
    }
    if (char === '|' && line[index + 1] !== '|') {
      endCommand(true)
      index += line[index + 1] === '&' ? 2 : 1
      continue
    }
    if (char === ';' || char === '|' || char === '&' || char === '(' || char === ')') {
      endCommand(false)
      index += 1
      continue
    }
    if (char === '$') {
      index = dollar(index) + 1
      continue
    }
    if (char === '`') {
      index = backtick(index) + 1
      continue
    }
    if (char === '~' && !isWordOpen) {
      const next = line[index + 1] ?? ''
      add(next === '' || next === '/' || /[\s;|&)]/.test(next) ? { kind: 'home' } : { kind: 'unknown' })
      index += 1
      continue
    }
    if (char === '*' || char === '?' || char === '[') {
      add({ kind: 'glob' })
      index += 1
      continue
    }
    addText(char)
    index += 1
  }
  endCommand(false)
  return commands
}

/** The simple commands of a shell line, each as its words. */
export function commandsOf(line: string): readonly (readonly Word[])[] {
  return simpleCommands(line)
    .filter(command => command.words.length > 0)
    .map(command => command.words)
}

/** The word as plain text when the shell changes nothing in it, else null. */
export function literal(word: Word | undefined): string | null {
  if (word === undefined) {
    return null
  }
  return word.every(part => part.kind === 'text') ? word.map(part => (part.kind === 'text' ? part.text : '')).join('') : null
}

/** The word as the line wrote it, near enough to run again as a command of its own. */
export function written(word: Word): string {
  return word.map(part => (part.kind === 'text' ? part.text : part.kind === 'var' ? `$${part.name}` : part.kind === 'home' ? '~' : part.kind === 'glob' ? '*' : '$UNKNOWN')).join('')
}

export function baseName(program: string): string {
  return program.slice(program.lastIndexOf('/') + 1)
}
