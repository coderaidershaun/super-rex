// The three arms of gate B, each with its plugin from one fixed commit, its binary, its overlay and its cap, and the steps that make each plugin folder and binary from that commit outside the repo.
// Arm A: today's set (four rulebooks in full, cap 6); arm B: the digest with REX_SKILL_CAP=3; arm C: the plugin and binary of 3586225, with the table and its questions.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TEMP_ROOT, WORKTREE, isRecord, jsonOf, mustRun, runText, sha256OfFile } from './common.ts'
import type { Env } from './common.ts'

export const ARM_NAMES = ['A', 'B', 'C'] as const
export type ArmName = (typeof ARM_NAMES)[number]

export function isArmName(value: string): value is ArmName {
  return value === 'A' || value === 'B' || value === 'C'
}

/** The commit of this branch whose plugin and binary arms A and B use; arm C uses the one before the search flow's mod. */
export const BRANCH_COMMIT = '0ff1f82aca6dd40f1e85c8d274c48d374f4cb4fd'
export const OLD_COMMIT = '3586225d757e12618b5520e421a1675413198ed5'

/** Format 2 overlay of arm A: each code task gets the four rulebooks in full in place of the digest. */
export const OVERLAY_A = `${JSON.stringify(
  {
    format: 2,
    add: ['rex-code-philosophy', 'rex-code-commenting', 'rex-code-ergonomics', 'rex-code-error-writing'].map(skill => ({
      skill,
      placement: 'full',
      for: 'writes-code',
      reason: 'this repo gives each code task the four full rulebooks',
    })),
    remove: [{ skill: 'rex-code-essentials', reason: 'this repo uses the four full rulebooks in place of the digest' }],
  },
  null,
  2,
)}\n`

export type Arm = {
  readonly name: ArmName
  readonly about: string
  readonly pluginCommit: string
  readonly binaryCommit: string
  readonly cap: string | null
  readonly overlay: string | null
}

export const ARMS: Readonly<Record<ArmName, Arm>> = {
  A: { name: 'A', about: 'today\'s set: the four rulebooks in full by the overlay, no digest, default cap 6', pluginCommit: BRANCH_COMMIT, binaryCommit: BRANCH_COMMIT, cap: null, overlay: OVERLAY_A },
  B: { name: 'B', about: 'the digest in full with its four rulebooks open-when, REX_SKILL_CAP=3', pluginCommit: BRANCH_COMMIT, binaryCommit: BRANCH_COMMIT, cap: '3', overlay: null },
  C: { name: 'C', about: 'plugin and binary of 3586225: the assignment table with its questions, six in full', pluginCommit: OLD_COMMIT, binaryCommit: OLD_COMMIT, cap: null, overlay: null },
}

const MOD_TOOLS = ['status', 'skill', 'job_open', 'recall', 'skill_search', 'assign', 'job_plan', 'job_close', 'note', 'report', 'raise', 'ask_owner', 'worktree', 'continue', 'cancel', 'merge', 'build']
export const ALLOWED_TOOLS: readonly string[] = ['ToolSearch', 'Agent', 'SendMessage', 'Read', 'Glob', 'Grep', 'Write', 'Edit', 'Bash', 'Monitor', 'TaskOutput', 'TaskStop', 'TodoWrite', ...MOD_TOOLS.map(name => `mcp__super-rex__rex_${name}`)]
/** The model may not call the raw library tools, so each library answer of a run came through the mod. */
export const RAW_LIBRARY_TOOLS: readonly string[] = ['mcp__plugin_super-rex_library', 'mcp__plugin_super-rex_library__*']

export function pluginDir(commit: string): string {
  return join(TEMP_ROOT, 'plugins', commit, 'plugin')
}

export function binaryDir(commit: string): string {
  return join(TEMP_ROOT, 'build', commit, 'target', 'debug')
}

export function binaryPath(commit: string): string {
  return join(binaryDir(commit), 'rex')
}

const BUILD_TIMEOUT_MS = 30 * 60_000

/** Archives `plugin/` of the commit and builds its binary from a full archive of it, each once; later calls reuse them. */
export function prepareCommit(commit: string): readonly string[] {
  const env = process.env
  mustRun('git', ['-C', WORKTREE, 'cat-file', '-e', `${commit}^{commit}`], WORKTREE, env)
  const lines: string[] = []
  const plugins = join(TEMP_ROOT, 'plugins', commit)
  if (!existsSync(join(pluginDir(commit), '.claude-plugin', 'plugin.json'))) {
    mkdirSync(plugins, { recursive: true })
    mustRun('git', ['-C', WORKTREE, 'archive', '--format=tar', '-o', join(plugins, 'plugin.tar'), commit, 'plugin'], WORKTREE, env)
    mustRun('tar', ['-xf', join(plugins, 'plugin.tar'), '-C', plugins], plugins, env)
    lines.push(`archived: git -C ${WORKTREE} archive --format=tar -o ${join(plugins, 'plugin.tar')} ${commit} plugin, then tar -xf into ${plugins}`)
  }
  const build = join(TEMP_ROOT, 'build', commit)
  if (!existsSync(binaryPath(commit))) {
    const source = join(build, 'source')
    mkdirSync(source, { recursive: true })
    mustRun('git', ['-C', WORKTREE, 'archive', '--format=tar', '-o', join(build, 'source.tar'), commit], WORKTREE, env)
    mustRun('tar', ['-xf', join(build, 'source.tar'), '-C', source], source, env)
    mustRun('cargo', ['build', '--locked', '--bin', 'rex', '--target-dir', join(build, 'target')], source, env, BUILD_TIMEOUT_MS)
    lines.push(`built: (cd ${source} && cargo build --locked --bin rex --target-dir ${join(build, 'target')}) from git archive of ${commit}`)
  }
  return lines
}

/** Keys of this session's environment that tie a process to it, its job, its terminal pane or its store; none reaches a nested run. */
function isTiedKey(key: string): boolean {
  if (key === 'CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS') return false
  return key.startsWith('REX_') || key.startsWith('CLAUDE') || key === 'AI_AGENT' || key.startsWith('HERDR_')
}

export type ChildEnv = { readonly env: Env; readonly removed: readonly string[]; readonly set: Readonly<Record<string, string>> }

/**
 * The environment of a nested session of the arm: this session's environment
 * with every tied key removed, the arm's binary first on PATH, no wait ceiling
 * for background agents in `-p` (else they stop after 10 minutes), and the
 * cap of arm B.
 */
export function childEnv(arm: Arm): ChildEnv {
  const entries = Object.entries(process.env)
  const kept = entries.filter(([key]) => !isTiedKey(key))
  const removed = entries.filter(([key]) => isTiedKey(key)).map(([key]) => key).sort()
  const set: Record<string, string> = { PATH: `${binaryDir(arm.binaryCommit)}:${process.env['PATH'] ?? ''}`, CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0' }
  if (arm.cap !== null) {
    set['REX_SKILL_CAP'] = arm.cap
  }
  return { env: { ...Object.fromEntries(kept), ...set }, removed, set }
}

export function pluginVersion(commit: string): string {
  const parsed = jsonOf(readFileSync(join(pluginDir(commit), '.claude-plugin', 'plugin.json'), 'utf8'))
  return isRecord(parsed) && typeof parsed['version'] === 'string' ? parsed['version'] : 'unknown'
}

export type BinaryFacts = { readonly path: string; readonly commit: string; readonly version: string; readonly sha256: string }

export function binaryFacts(commit: string): BinaryFacts {
  const path = binaryPath(commit)
  const version = runText(path, ['--version'], TEMP_ROOT, process.env).stdout.trim()
  return { path, commit, version, sha256: sha256OfFile(path) }
}
