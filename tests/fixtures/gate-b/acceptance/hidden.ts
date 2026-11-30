// Runs the hidden acceptance tests of one request on a copy of a result: copies the result into a fresh temp folder, adds the hidden Rust test files, builds and runs each, and prints pass and fail counts.
// Each hidden file is its own test crate, so a clause that does not compile fails only its own tests; nothing here is ever copied into a temp repo of a nested run.
import { basename, join } from 'node:path'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { GATE_DIR, TEMP_ROOT, errorText, mustRun, runText } from '../common.ts'
import type { Env, RequestId } from '../common.ts'
import { writeFixture } from '../fixture.ts'

export type Source = { readonly kind: 'start' } | { readonly kind: 'dir'; readonly dir: string } | { readonly kind: 'git'; readonly repo: string; readonly ref: string } | { readonly kind: 'diff'; readonly file: string }

export type TargetResult = { readonly target: string; readonly tests: number; readonly passed: number; readonly failed: number; readonly build: 'ok' | 'failed'; readonly failedTests: readonly string[] }

export type OwnTests = { readonly build: 'ok' | 'failed'; readonly passed: number; readonly failed: number }

export type Acceptance = {
  readonly request: RequestId
  readonly source: string
  readonly copy: string
  readonly targets: readonly TargetResult[]
  readonly passed: number
  readonly failed: number
  readonly total: number
  readonly ownTests: OwnTests
}

const CARGO_TIMEOUT_MS = 15 * 60_000
const SKIPPED_NAMES = new Set(['target', '.git'])

function cargoEnv(): Env {
  const kept = Object.entries(process.env).filter(([key]) => !key.startsWith('REX_') && !key.startsWith('CARGO_TARGET'))
  return { ...Object.fromEntries(kept), CARGO_TERM_COLOR: 'never' }
}

function sourceText(source: Source): string {
  switch (source.kind) {
    case 'start':
      return 'the unchanged start repo, written by fixture.ts'
    case 'dir':
      return `folder ${source.dir}`
    case 'git':
      return `${source.ref} of the Git repo ${source.repo}`
    case 'diff':
      return `the start repo with the diff ${source.file} applied`
    default:
      return assertNever(source)
  }
}

function assertNever(value: never): never {
  throw new Error(`unhandled acceptance source: ${JSON.stringify(value)}`)
}

/** Puts the result into `copy`, an empty folder outside every repo. */
function materialize(source: Source, copy: string): void {
  const env = cargoEnv()
  switch (source.kind) {
    case 'start':
      writeFixture(copy)
      return
    case 'dir':
      cpSync(source.dir, copy, { recursive: true, filter: path => !SKIPPED_NAMES.has(basename(path)) })
      return
    case 'git': {
      const archive = `${copy}.tar`
      mustRun('git', ['-C', source.repo, 'archive', '--format=tar', '-o', archive, source.ref], copy, env)
      mustRun('tar', ['-xf', archive, '-C', copy], copy, env)
      return
    }
    case 'diff': {
      writeFixture(copy)
      const text = readFileSync(source.file, 'utf8')
      if (text.trim() !== '') {
        mustRun('git', ['apply', '--whitespace=nowarn', source.file], copy, env)
      }
      return
    }
    default:
      assertNever(source)
  }
}

function testCount(file: string): number {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(line => line.trim() === '#[test]').length
}

type Counted = { readonly passed: number; readonly failed: number; readonly failedTests: readonly string[]; readonly sawResult: boolean }

/** Counts the `test <name> ... ok` and `... FAILED` lines of a cargo test run, so the counts hold whatever the harness summary says. */
function counted(output: string): Counted {
  const lines = output.split('\n')
  const failedTests = lines.flatMap(line => {
    const match = /^test (\S+) \.\.\. FAILED$/.exec(line.trim())
    return match?.[1] === undefined ? [] : [match[1]]
  })
  const passed = lines.filter(line => /^test \S+ \.\.\. ok$/.test(line.trim())).length
  const sawResult = lines.some(line => line.startsWith('test result: '))
  return { passed, failed: failedTests.length, failedTests, sawResult }
}

function runTarget(copy: string, target: string, tests: number): TargetResult {
  const ran = runText('cargo', ['test', '--test', target, '--no-fail-fast'], copy, cargoEnv(), CARGO_TIMEOUT_MS)
  const seen = counted(`${ran.stdout}\n${ran.stderr}`)
  if (!seen.sawResult) {
    return { target, tests, passed: 0, failed: tests, build: 'failed', failedTests: [`${target} did not build or run: exit ${String(ran.status)}`] }
  }
  return { target, tests, passed: seen.passed, failed: tests - seen.passed, build: 'ok', failedTests: seen.failedTests }
}

function ownTests(copy: string): OwnTests {
  const ran = runText('cargo', ['test', '--no-fail-fast'], copy, cargoEnv(), CARGO_TIMEOUT_MS)
  const seen = counted(`${ran.stdout}\n${ran.stderr}`)
  return { build: seen.sawResult ? 'ok' : 'failed', passed: seen.passed, failed: seen.failed }
}

/** The hidden test files of a request, in name order. */
export function hiddenFiles(request: RequestId): readonly string[] {
  const dir = join(GATE_DIR, 'acceptance', request.toLowerCase())
  return readdirSync(dir)
    .filter(name => name.endsWith('.rs'))
    .sort()
    .map(name => join(dir, name))
}

export function accept(request: RequestId, source: Source): Acceptance {
  mkdirSync(join(TEMP_ROOT, 'accept'), { recursive: true })
  const copy = mkdtempSync(join(TEMP_ROOT, 'accept', `${request}-`))
  materialize(source, copy)
  const own = ownTests(copy)
  mkdirSync(join(copy, 'tests'), { recursive: true })
  const targets = hiddenFiles(request).map(file => {
    const target = `acceptance_${request.toLowerCase()}_${basename(file).replace(/\.rs$/, '')}`
    const placed = join(copy, 'tests', `${target}.rs`)
    if (existsSync(placed)) {
      throw new Error(`the result already holds ${placed}, so the hidden test ${file} cannot be added; rename the hidden file`)
    }
    writeFileSync(placed, readFileSync(file, 'utf8'))
    return { target, tests: testCount(file) }
  })
  const results = targets.map(({ target, tests }) => runTarget(copy, target, tests))
  const passed = results.reduce((sum, result) => sum + result.passed, 0)
  const total = results.reduce((sum, result) => sum + result.tests, 0)
  return { request, source: sourceText(source), copy, targets: results, passed, failed: total - passed, total, ownTests: own }
}

function sourceOf(args: readonly string[]): Source | string {
  const [kind, first, second] = args
  if (kind === 'start' && first === undefined) return { kind: 'start' }
  if (kind === 'dir' && first !== undefined && second === undefined) return { kind: 'dir', dir: first }
  if (kind === 'git' && first !== undefined && second !== undefined) return { kind: 'git', repo: first, ref: second }
  if (kind === 'diff' && first !== undefined && second === undefined) return { kind: 'diff', file: first }
  return `expected start, dir <folder>, git <repo> <ref> or diff <patch file>, got ${args.join(' ') || 'nothing'}`
}

export function acceptanceText(result: Acceptance): string {
  return [
    `acceptance ${result.request} on ${result.source}`,
    `copy: ${result.copy}`,
    `own tests of the result: build ${result.ownTests.build}, ${String(result.ownTests.passed)} passed, ${String(result.ownTests.failed)} failed`,
    ...result.targets.map(target => `  ${target.target}: build ${target.build}, ${String(target.passed)} passed, ${String(target.failed)} failed of ${String(target.tests)}${target.failedTests.length === 0 ? '' : `; failed: ${target.failedTests.join(', ')}`}`),
    `hidden tests: ${String(result.passed)} passed, ${String(result.failed)} failed, of ${String(result.total)}`,
  ].join('\n')
}

/** The command line of one acceptance script: `<source...> [--out <json file>]`. Exit 0 when every hidden test passes, 1 when one fails, 2 when the script cannot run. */
export function acceptMain(request: RequestId, argv: readonly string[]): void {
  const outAt = argv.indexOf('--out')
  const out = outAt >= 0 ? argv[outAt + 1] : undefined
  const args = outAt >= 0 ? [...argv.slice(0, outAt), ...argv.slice(outAt + 2)] : argv
  const source = sourceOf(args)
  if (typeof source === 'string' || (outAt >= 0 && out === undefined)) {
    process.stdout.write(`usage: node acceptance/${request.toLowerCase()}.ts start | dir <folder> | git <repo> <ref> | diff <patch file> [--out <json file>]; ${typeof source === 'string' ? source : '--out needs a file'}\n`)
    process.exitCode = 2
    return
  }
  try {
    const result = accept(request, source)
    process.stdout.write(`${acceptanceText(result)}\n`)
    if (out !== undefined) {
      writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`)
    }
    process.exitCode = result.failed === 0 ? 0 : 1
  } catch (error) {
    process.stdout.write(`acceptance ${request} could not run: ${errorText(error)}\n`)
    process.exitCode = 2
  }
}
