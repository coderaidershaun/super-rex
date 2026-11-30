// The setup-only proofs of each arm, which spend nothing: the archived mod's own overlay parser on arm A's overlay, the library server of each binary over its plugin's library, and the store record each binary makes.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { binaryPath, childEnv, pluginDir } from './arms.ts'
import type { Arm } from './arms.ts'
import { TEMP_ROOT, isRecord, mustRun, runText, textOf } from './common.ts'
import { rowsOrNone, storeRows } from './repo.ts'

type Parse = (text: string, version: string) => unknown

async function overlayParser(commit: string): Promise<Parse> {
  const file = join(pluginDir(commit), 'hooks', 'assign', 'table.ts')
  const module: unknown = await import(file)
  const parse = isRecord(module) ? module['parseOverlay'] : undefined
  if (typeof parse !== 'function') {
    throw new Error(`${file} exports no parseOverlay`)
  }
  return (text, version) => {
    const read: unknown = Reflect.apply(parse, undefined, [text, version])
    return read
  }
}

function kindOf(read: unknown): string {
  if (!isRecord(read)) return `not an object: ${textOf(read)}`
  const problem = read['problem']
  return typeof problem === 'string' ? `${textOf(read['kind'])}: ${problem}` : textOf(read['kind'])
}

function addText(add: unknown): string {
  if (!isRecord(add)) return textOf(add)
  const target = isRecord(add['for']) ? add['for']['kind'] : add['for']
  return `${textOf(add['skill'])} ${textOf(add['placement'])} for ${textOf(target)}`
}

/** Arm A's overlay through `parseOverlay` of the archived plugin, the code that rex_assign of that plugin runs on `<repo>/.rex/assign.json`; two broken overlays show that the parser refuses. */
export async function overlayProof(arm: Arm): Promise<readonly string[]> {
  if (arm.overlay === null) return ['overlay proof: no overlay in this arm']
  const parse = await overlayParser(arm.pluginCommit)
  const read = parse(arm.overlay, 'proof')
  const overlay = isRecord(read) ? read['overlay'] : undefined
  const adds = isRecord(overlay) && Array.isArray(overlay['add']) ? overlay['add'] : []
  const removes = isRecord(overlay) && Array.isArray(overlay['remove']) ? overlay['remove'] : []
  const brokenPlacement = arm.overlay.replace('"placement": "full"', '"placement": "always"')
  const formatOne = arm.overlay.replace('"format": 2', '"format": 1')
  return [
    `overlay proof: parseOverlay of ${join(pluginDir(arm.pluginCommit), 'hooks', 'assign', 'table.ts')}`,
    `  arm ${arm.name} overlay: ${kindOf(read)}, ${String(adds.length)} adds (${adds.map(addText).join('; ')}), ${String(removes.length)} removes (${removes.map(remove => (isRecord(remove) ? textOf(remove['skill']) : textOf(remove))).join('; ')})`,
    `  the same overlay with placement "always": ${kindOf(parse(brokenPlacement, 'proof'))}`,
    `  the same overlay with format 1: ${kindOf(parse(formatOne, 'proof'))}`,
  ]
}

const MCP_INPUT = [
  { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'gate-b-setup', version: '1' } } },
  { jsonrpc: '2.0', method: 'notifications/initialized' },
  { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'head', arguments: {} } },
]
  .map(line => JSON.stringify(line))
  .join('\n')

/** The arm's binary serves the arm's plugin library as that plugin's manifest starts it: `rex skills serve --name super-rex --library <plugin>/library`. */
export function serverProof(arm: Arm): readonly string[] {
  const rex = binaryPath(arm.binaryCommit)
  const args = ['skills', 'serve', '--name', 'super-rex', '--library', join(pluginDir(arm.pluginCommit), 'library')]
  const ran = spawnSync(rex, args, { encoding: 'utf8', timeout: 30_000, input: `${MCP_INPUT}\n`, cwd: TEMP_ROOT, env: childEnv(arm).env })
  const head = ran.stdout.split('\n').find(line => line.includes('"id":2'))
  return [`library server: ${rex} ${args.join(' ')}, exit ${String(ran.status)}`, `  head answer: ${head === undefined ? `none; stderr ${ran.stderr.trim().slice(0, 300)}` : head.slice(0, 400)}`]
}

/** `rex init --with-storage` of the arm's binary in a probe repo: the store version and record version it makes, which the arm's mod then writes through `rex ingest`. */
export function storeProof(arm: Arm): readonly string[] {
  mkdirSync(join(TEMP_ROOT, 'probe'), { recursive: true })
  const dir = mkdtempSync(join(TEMP_ROOT, 'probe', `store-${arm.name}-`))
  const env = childEnv(arm).env
  mustRun('git', ['init', '-q', '-b', 'main'], dir, env)
  mkdirSync(join(dir, '.claude'), { recursive: true })
  writeFileSync(join(dir, '.claude', 'settings.json'), '{ "enabledPlugins": { "super-rex@super-rex": true } }\n')
  const init = runText(binaryPath(arm.binaryCommit), ['init', '--with-storage'], dir, env)
  const db = join(dir, '.rex', 'rex.db')
  const meta = rowsOrNone(storeRows(db, 'SELECT key, value FROM meta ORDER BY key'))
  const tables = rowsOrNone(storeRows(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('plan_file', 'search_call', 'decision', 'manifest', 'skill_open') ORDER BY name"))
  return [
    `store proof: (cd ${dir} && ${binaryPath(arm.binaryCommit)} init --with-storage), exit ${String(init.status)}`,
    `  meta: ${meta.filter(row => textOf(row['key']).endsWith('version')).map(row => `${textOf(row['key'])}=${textOf(row['value'])}`).join(' ')}`,
    `  record tables present: ${tables.map(row => textOf(row['name'])).join(', ') || 'none'}`,
  ]
}
