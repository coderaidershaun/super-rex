// Each program a shell line runs, as the guard follows it through wrappers, shells, a `cd` and the line's own variables, and the folder a word names.
// It reads the command as text and follows no symbolic link, so what it gives is a tripwire's view of the line, not the shell's.
import { baseName, literal, NAME, simpleCommands, written } from './shell'
import type { Simple, Word } from './shell'

/** The folders the guard decides by, each an absolute path with no `/` at its end. */
export type RmPlaces = {
  /** Where the command runs; null when the mod cannot tell. */
  readonly cwd: string | null
  readonly home: string | null
  /** The main checkout of the session's repo. */
  readonly repo: string
  /** The folder that holds the main checkout, or null when that folder holds the home folder or is the root. */
  readonly parent: string | null
  /** The temp folders: `/tmp`, the system's own, and `TMPDIR`. */
  readonly temp: readonly string[]
}

/** Programs and shell words that run the command after them, with the options of each that take a value. */
const WRAPPERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['env', new Set(['-u', '--unset', '-C', '--chdir', '-S', '--split-string'])],
  ['command', new Set<string>()],
  ['builtin', new Set<string>()],
  ['exec', new Set(['-a'])],
  ['nohup', new Set<string>()],
  ['time', new Set<string>()],
  ['nice', new Set(['-n'])],
  ['timeout', new Set(['-s', '--signal', '-k', '--kill-after'])],
  ['xargs', new Set(['-I', '-L', '-n', '-P', '-s', '-d', '-E', '-a'])],
  ['sudo', new Set(['-u', '-g', '-C', '-D', '-h', '-p', '-U'])],
  ['doas', new Set(['-u', '-C'])],
  ['stdbuf', new Set(['-i', '-o', '-e'])],
  ['if', new Set<string>()],
  ['then', new Set<string>()],
  ['else', new Set<string>()],
  ['elif', new Set<string>()],
  ['do', new Set<string>()],
  ['while', new Set<string>()],
  ['until', new Set<string>()],
  ['!', new Set<string>()],
  ['{', new Set<string>()],
])
export const SHELLS: ReadonlySet<string> = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'mksh', 'fish'])
const COUNT_OR_DURATION = /^\d+(\.\d+)?[smhd]?$/

/** What one simple command is to the guard, once its assignments and wrappers are passed. */
type Seen =
  | { readonly kind: 'run'; readonly program: string; readonly args: readonly Word[] }
  | { readonly kind: 'cd'; readonly to: Word | null }
  | { readonly kind: 'script'; readonly program: string; readonly args: readonly Word[]; readonly text: string }
  | { readonly kind: 'set'; readonly values: readonly (readonly [string, Word | null])[] }

/** Shell words that give variables a value for the commands after them. */
const DECLARES = new Set(['export', 'local', 'readonly', 'declare', 'typeset'])

/** The name and value of a word `NAME=value`, or null when the word is no assignment. */
function assigned(word: Word): readonly [string, Word] | null {
  const first = word[0]
  const match = first?.kind === 'text' ? /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(first.text) : null
  if (first?.kind !== 'text' || match === null) {
    return null
  }
  const rest = first.text.slice(match[0].length)
  // The shell expands a `~` that opens the value, as it does one that opens a word.
  const isHome = rest === '~' || rest.startsWith('~/')
  const head: Word = rest === '' ? [] : isHome ? [{ kind: 'home' }, { kind: 'text', text: rest.slice(1) }] : [{ kind: 'text', text: rest }]
  return [match[1] ?? '', [...head, ...word.slice(1)]]
}

function seenIn(words: readonly Word[]): Seen {
  let rest = words
  for (;;) {
    const start = rest.findIndex(word => assigned(word) === null)
    if (start === -1) {
      // Only assignments: each holds for the commands after it.
      return { kind: 'set', values: rest.flatMap(word => [assigned(word)].filter(pair => pair !== null)) }
    }
    rest = rest.slice(start)
    const program = baseName(literal(rest[0]) ?? '')
    if (DECLARES.has(program)) {
      return { kind: 'set', values: rest.slice(1).flatMap(word => [assigned(word)].filter(pair => pair !== null)) }
    }
    if (program === 'for' || program === 'read') {
      // A loop or a read gives its variables values the guard cannot know.
      const names = rest.slice(1).map(word => literal(word) ?? '').filter(name => NAME.test(name) && name !== 'in')
      return { kind: 'set', values: (program === 'for' ? names.slice(0, 1) : names).map(name => [name, null]) }
    }
    const valued = WRAPPERS.get(program)
    if (valued !== undefined) {
      let index = 1
      while (index < rest.length) {
        const word = literal(rest[index]) ?? ''
        if (word === '--') {
          index += 1
          break
        }
        if (!word.startsWith('-') && !COUNT_OR_DURATION.test(word)) {
          break
        }
        index += valued.has(word) ? 2 : 1
      }
      rest = rest.slice(index)
      continue
    }
    if (program === 'eval') {
      return { kind: 'script', program, args: rest.slice(1), text: rest.slice(1).map(written).join(' ') }
    }
    if (SHELLS.has(program)) {
      const flag = rest.findIndex((word, index) => index > 0 && /^-[a-z]*c[a-z]*$/.test(literal(word) ?? ''))
      const script = flag === -1 ? undefined : rest[flag + 1]
      if (script !== undefined) {
        return { kind: 'script', program, args: rest.slice(1), text: written(script) }
      }
    }
    if (program === 'cd' || program === 'pushd') {
      return { kind: 'cd', to: rest[1] ?? null }
    }
    if (program === 'popd') {
      return { kind: 'cd', to: [{ kind: 'unknown' }] }
    }
    return { kind: 'run', program, args: rest.slice(1) }
  }
}

/** A path with its `.` and `..` steps taken, by its text alone. */
export function normal(path: string): string {
  const steps: string[] = []
  for (const step of path.split('/')) {
    if (step === '..') {
      steps.pop()
    } else if (step !== '' && step !== '.') {
      steps.push(step)
    }
  }
  return `/${steps.join('/')}`
}

/** True when `path` is `folder` or lies below it. */
export function isAtOrBelow(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder === '/' ? '/' : `${folder}/`)
}

export function isBelow(path: string, folder: string): boolean {
  return path !== folder && isAtOrBelow(path, folder)
}

/** The values the line itself gave its variables: a text, or null for a value only the shell knows. */
export type Vars = ReadonlyMap<string, string | null>

/** A word as the shell expands it, as far as the text tells. */
type Expanded = {
  readonly text: string
  /** Where the first glob stands in `text`, or null when the word has none. */
  readonly glob: number | null
  /** A variable or a command that was never given a value in the line was taken as empty. */
  readonly hasUnknown: boolean
  /** A variable the line gave a value the guard cannot know: the word names nothing it can place. */
  readonly isOpaque: boolean
}

function expanded(word: Word, places: RmPlaces, vars: Vars): Expanded {
  let text = ''
  let glob: number | null = null
  let hasUnknown = false
  let isOpaque = false
  for (const part of word) {
    if (part.kind === 'text') {
      text += part.text
    } else if (part.kind === 'glob') {
      glob ??= text.length
      text += '*'
    } else if (part.kind === 'var' && vars.has(part.name)) {
      const value = vars.get(part.name) ?? null
      isOpaque ||= value === null
      text += value ?? ''
    } else if (part.kind === 'home' || (part.kind === 'var' && part.name === 'HOME')) {
      hasUnknown ||= places.home === null
      text += places.home ?? ''
    } else if (part.kind === 'var' && part.name === 'PWD') {
      isOpaque ||= places.cwd === null
      text += places.cwd ?? ''
    } else if (part.kind === 'var' && part.name === 'TMPDIR' && places.temp.length > 0) {
      text += places.temp[places.temp.length - 1] ?? ''
    } else {
      hasUnknown = true
    }
  }
  return { text, glob, hasUnknown, isOpaque }
}

/** What a word names once the shell has expanded it. */
export type Named = {
  /** The absolute path, or null when the word names nothing the guard can place. */
  readonly path: string | null
  readonly hasUnknown: boolean
}

/**
 * The folder a word names. A variable the line never set counts as empty,
 * which is what the shell does with an unset one: `rm -rf "$DIR"/` then names
 * the root. A component that is only a glob names every entry of its folder,
 * so the folder itself is what is cleared; a glob inside a name stays an
 * entry of its folder.
 */
export function namedBy(word: Word, places: RmPlaces, vars: Vars): Named {
  const { text, glob, hasUnknown, isOpaque } = expanded(word, places, vars)
  let path = text
  if (glob !== null) {
    const start = path.lastIndexOf('/', glob) + 1
    const end = path.indexOf('/', glob)
    const component = path.slice(start, end === -1 ? path.length : end)
    const folder = path.slice(0, start)
    // `*` and `.*` clear the folder; `build*` deletes entries of it.
    path = /^\.?\*+$/.test(component) ? (folder === '' ? '.' : folder) : `${folder}${component}`
  }
  if (isOpaque || path === '' || path === '-') {
    return { path: null, hasUnknown }
  }
  if (!path.startsWith('/')) {
    if (places.cwd === null) {
      return { path: null, hasUnknown }
    }
    path = `${places.cwd}/${path}`
  }
  return { path: normal(path), hasUnknown }
}

/** The folders in which a recursive rm may delete anything below them. */
export function clearable(places: RmPlaces): readonly string[] {
  return [places.parent ?? places.repo, `${places.repo}.worktrees`, ...places.temp]
}

/** Why a change of everything below `path` is stopped because of the machine's own folders, or null when the path is none of them. */
export function machineReason(named: Named, places: RmPlaces): string | null {
  const path = named.path
  if (path === '/') {
    return 'the root folder'
  }
  if (path !== null && places.home !== null && path === places.home) {
    return 'your home folder'
  }
  if (path !== null && places.home !== null && isAtOrBelow(places.home, path)) {
    return 'a folder that holds your home folder'
  }
  return null
}

/** One program the line runs, with where it runs and the variables the line gave values before it. */
export type Run = {
  /** The program's name without its folder; empty for a command that runs none, such as `X=1 > out`. */
  readonly program: string
  readonly args: readonly Word[]
  readonly simple: Simple
  readonly places: RmPlaces
  readonly vars: Vars
}

/** How deep one command may run another before the guard stops reading: `sh -c "sh -c ..."` ends somewhere. */
const MAX_NESTING = 4

/** The text a command reads on its input from the line: its own here-documents and here-strings, and what `echo`, `printf` or `cat` before it in the pipeline write. */
export function inputOf(simple: Simple): readonly string[] {
  const piped = simple.upstream.flatMap(before => {
    const program = baseName(literal(before.words[0]) ?? '')
    const said = program === 'echo' || program === 'printf' ? [before.words.slice(1).map(written).join(' ')] : []
    return [...said, ...before.input]
  })
  return [...simple.input, ...piped]
}

function walk(line: string, start: RmPlaces, known: Vars, depth: number, out: Run[]): void {
  let places = start
  const vars = new Map(known)
  for (const simple of simpleCommands(line)) {
    const seen = seenIn(simple.words)
    if (seen.kind === 'script' && depth < MAX_NESTING) {
      walk(seen.text, places, vars, depth + 1, out)
    }
    if (seen.kind === 'set') {
      for (const [name, value] of seen.values) {
        const given = value === null ? null : expanded(value, places, vars)
        vars.set(name, given === null || given.hasUnknown || given.isOpaque || given.glob !== null ? null : given.text)
      }
    }
    if (seen.kind === 'cd') {
      // `cd` with no folder goes home; a folder the guard cannot read leaves the place unknown.
      const to = seen.to === null ? { path: places.home, hasUnknown: false } : namedBy(seen.to, places, vars)
      places = { ...places, cwd: to.hasUnknown ? null : to.path }
    }
    const isRun = seen.kind === 'run' || seen.kind === 'script'
    if (seen.kind === 'run' && SHELLS.has(seen.program) && depth < MAX_NESTING && seen.args.every(word => (literal(word) ?? '').startsWith('-'))) {
      // A shell with no script file runs what it reads: a here-document, or a script piped in.
      for (const script of inputOf(simple)) {
        walk(script, places, vars, depth + 1, out)
      }
    }
    out.push({ program: isRun ? seen.program : '', args: isRun ? seen.args : [], simple, places, vars: new Map(vars) })
  }
}

/** Each program the line runs, as the guard follows it through wrappers, shells, `eval`, a `cd` and the line's own variables. */
export function runsOf(line: string, places: RmPlaces): readonly Run[] {
  const out: Run[] = []
  walk(line, places, new Map(), 0, out)
  return out
}

/** The options of a program, split from its other words: a word that starts with `-` and is not `-` alone, until `--`. */
export function splitArgs(args: readonly Word[], valued: ReadonlySet<string> = new Set()): { readonly options: readonly string[]; readonly plain: readonly Word[] } {
  const options: string[] = []
  const plain: Word[] = []
  let isOver = false
  for (let index = 0; index < args.length; index += 1) {
    const word = args[index] ?? []
    const text = literal(word)
    if (!isOver && text === '--') {
      isOver = true
    } else if (!isOver && text !== null && text.startsWith('-') && text.length > 1) {
      options.push(text)
      if (valued.has(text)) {
        index += 1
      }
    } else {
      plain.push(word)
    }
  }
  return { options, plain }
}

/** True when a short option group such as `-fdx` holds the letter. */
export function hasShort(options: readonly string[], letter: string): boolean {
  return options.some(option => !option.startsWith('--') && option.slice(1).includes(letter))
}
