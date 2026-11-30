// Writes the sealed folder for the blind reviewer: for each matrix run, its request text and its result diff under a shuffled neutral id, with nothing that names the arm; the map from id to run goes to a file outside that folder.
// Usage: node tests/fixtures/gate-b/seal.ts [results folder]; it refuses to finish when a sealed file or path still holds a forbidden token.
import { randomInt } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ARMS, ARM_NAMES, BRANCH_COMMIT, OLD_COMMIT, pluginDir } from './arms.ts'
import { REQUEST_DIR, RESULTS_DIR, TEMP_ROOT, isRecord, isRequestId, jsonOf, textOf } from './common.ts'
import type { Json } from './common.ts'

/** The sealed folder sits beside the temp root, not in it, so its path names no job of this harness. */
const SEAL_PARENT = '/private/tmp'
const REDACTED = '[redacted]'

/** Paths a run's diff may touch that belong to the set-up, not to the work: they would show how the job ran, not what it built. */
const SET_UP_PATHS = /^(\.rex\/|\.claude\/)/

function jsonFile(file: string): Json {
  const parsed = jsonOf(readFileSync(file, 'utf8'))
  if (!isRecord(parsed)) throw new Error(`${file} holds no JSON object`)
  return parsed
}

function neutralId(taken: ReadonlySet<string>): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789'
  for (;;) {
    const id = `item-${Array.from({ length: 5 }, () => letters[randomInt(letters.length)] ?? 'x').join('')}`
    if (!taken.has(id)) return id
  }
}

function shuffled<T>(items: readonly T[]): readonly T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = randomInt(index + 1)
    const here = copy[index]
    const there = copy[other]
    if (here === undefined || there === undefined) throw new Error(`shuffle index out of range: ${String(index)}, ${String(other)}`)
    copy[index] = there
    copy[other] = here
  }
  return copy
}

/** The diff without the sections of set-up paths. */
function workDiff(patch: string): string {
  const sections = patch.split(/^(?=diff --git )/m)
  return sections.filter(section => !SET_UP_PATHS.test(/^diff --git a\/(\S+)/.exec(section)?.[1] ?? '')).join('')
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Every text that would name an arm, a run, a job, a store, a transcript, a plugin path, a cap or a skill. */
function forbidden(runs: readonly Json[]): readonly RegExp[] {
  const literal = [
    TEMP_ROOT,
    'gate-b',
    BRANCH_COMMIT,
    OLD_COMMIT,
    BRANCH_COMMIT.slice(0, 7),
    OLD_COMMIT.slice(0, 7),
    ...ARM_NAMES.map(name => pluginDir(ARMS[name].pluginCommit)),
    ...runs.flatMap(run => [textOf(run['label']), textOf(run['repo']), textOf(run['logs']), textOf(run['job'])]).filter(text => text.length >= 4),
  ]
  return [
    ...literal.map(text => new RegExp(escaped(text), 'g')),
    /\brex-[a-z0-9][a-z0-9-]*/g,
    /\borchestration-(builder|master)\b/g,
    /\bsuper-?rex\b/gi,
    /\bREX_[A-Z_]+/g,
    /\bskill_cap\b/g,
    /\bcap(_from)?=\S*/g,
    /\barm [ABC]\b/g,
    /\.rex\/rex\.db\b/g,
    /transcript\.jsonl/g,
  ]
}

function scrubbed(text: string, patterns: readonly RegExp[]): { readonly text: string; readonly count: number } {
  let count = 0
  let out = text
  for (const pattern of patterns) {
    out = out.replace(pattern, () => {
      count += 1
      return REDACTED
    })
  }
  return { text: out, count }
}

function leftovers(text: string, patterns: readonly RegExp[]): readonly string[] {
  return patterns.flatMap(pattern => [...text.matchAll(new RegExp(pattern.source, pattern.flags))].map(match => match[0]))
}

function main(resultsDir: string): number {
  const labels = existsSync(resultsDir) ? readdirSync(resultsDir).filter(label => existsSync(join(resultsDir, label, 'diff.patch')) && existsSync(join(resultsDir, label, 'run.json'))) : []
  const runs = labels.map(label => {
    const run = jsonFile(join(resultsDir, label, 'run.json'))
    const collected = jsonFile(join(resultsDir, label, 'collect.json'))
    const job = isRecord(collected['job']) ? textOf(collected['job']['id']) : ''
    return { label, request: textOf(run['request']), arm: textOf(run['arm']), repo: textOf(run['repo']), logs: textOf(run['logs']), job }
  })
  if (runs.length === 0) {
    process.stdout.write(`no results with diff.patch and run.json under ${resultsDir}; nothing to seal\n`)
    return 2
  }
  const patterns = forbidden(runs)
  const taken = new Set<string>()
  const sealId = neutralId(taken).replace('item-', '')
  const sealed = join(SEAL_PARENT, `review-${sealId}`)
  mkdirSync(sealed, { recursive: true })
  const map: Json[] = []
  for (const run of shuffled(runs)) {
    if (!isRequestId(run.request)) throw new Error(`run ${run.label} has request ${run.request}, expected R1 or R2`)
    const id = neutralId(taken)
    taken.add(id)
    const diff = scrubbed(workDiff(readFileSync(join(resultsDir, run.label, 'diff.patch'), 'utf8')), patterns)
    const request = readFileSync(join(REQUEST_DIR, `${run.request}.txt`), 'utf8')
    mkdirSync(join(sealed, id), { recursive: true })
    writeFileSync(join(sealed, id, 'request.txt'), request)
    writeFileSync(join(sealed, id, 'diff.patch'), diff.text)
    map.push({ id, label: run.label, arm: run.arm, request: run.request, job: run.job, redactions: diff.count })
  }
  const found = readdirSync(sealed).flatMap(id =>
    readdirSync(join(sealed, id)).flatMap(file => {
      const path = join(sealed, id, file)
      return leftovers(`${path}\n${readFileSync(path, 'utf8')}`, patterns).map(token => `${id}/${file}: ${token}`)
    }),
  )
  const mapFile = join(TEMP_ROOT, `seal-map-${sealId}.json`)
  writeFileSync(mapFile, `${JSON.stringify({ sealed, items: map }, null, 2)}\n`)
  if (found.length > 0) {
    process.stdout.write(`sealed folder ${sealed} still holds forbidden tokens, so it must not go to a reviewer:\n${found.join('\n')}\n`)
    return 1
  }
  process.stdout.write(`sealed folder: ${sealed} (${String(map.length)} items, each request.txt + diff.patch); map outside it: ${mapFile}; scan of every sealed path and file: 0 forbidden tokens\n`)
  return 0
}

process.exitCode = main(process.argv[2] ?? RESULTS_DIR)
