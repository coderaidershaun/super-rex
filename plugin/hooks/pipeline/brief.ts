// What the pipeline knows about one new brief before it asks the parts: its case, task, role, the skill files it attaches, and its lint verdict.
// The files of a plan task come from the skill cache by their manifest fingerprints, so a brief after the plan needs no library call and fails closed when a file cannot be had.
import type { AgentSpawnInput, EngineInterface } from 'claude-code'

import type { RexBook, RexJob, RexRun, RexTask } from '../../types'
import { planRoleOf } from '../book/runs'
import { isOwnSpawn } from '../gate/checks'
import type { BriefFile } from '../parts'
import { skillEntry } from '../skills/fetch'
import { resolveSkill, skillPlaces } from '../skills/index'
import { plannedText } from '../skills/planned'
import type { SkillPlaces } from '../skills/resolve'
import { startWalk } from '../skills/sources'
import { fixedManifests, PRE_PLAN_ROLES } from './manifests'
import type { ManifestEntry } from './manifests'
import { PROMPTING_SKILL, taskOf } from './parts'
import { gridOf, TIER_FILE } from './tiers'

export type SpawnCase = 'own' | 'resume' | 'team' | 'fork' | 'new' | 'other'

/** The cases of a spawn, first match wins; `job` is the job of the spawn's parent, or of the main loop. */
export function spawnCase(book: RexBook, event: AgentSpawnInput, origin: string | undefined, job: RexJob | undefined): SpawnCase {
  if (isOwnSpawn(book, event, origin)) return 'own'
  if (event.resume !== undefined) return 'resume'
  if (event.isTeammate === true || event.workflow !== undefined) return 'team'
  if (event.fork && job !== undefined) return 'fork'
  if (job !== undefined) return 'new'
  return 'other'
}

/** The plan role of a new agent, as the book gives it, else a pre-plan role its Task line names. */
export function roleFor(book: RexBook, job: RexJob, task: string | null, agentType: string, parentAgentId: string | undefined): string | null {
  if (job.plan === null) {
    return PRE_PLAN_ROLES.find(role => role === task) ?? null
  }
  const parentRole = parentAgentId === undefined ? null : (book.runs.find(run => run.agentId === parentAgentId)?.role ?? null)
  return planRoleOf(job, task, agentType, parentRole)
}

/** The fixed files of a pre-plan role, as the builder skill's table names them; none for any other brief. */
async function fixedFiles($: EngineInterface, job: RexJob, places: SkillPlaces, role: string | null): Promise<readonly ManifestEntry[]> {
  if (job.plan !== null || role === null) {
    return []
  }
  const builder = await resolveSkill($, places, 'orchestration-builder', 'SKILL.md')
  return builder === null ? [] : (fixedManifests(builder.text).get(role) ?? [])
}

export type BriefFiles = { readonly ok: true; readonly files: readonly BriefFile[] } | { readonly ok: false; readonly text: string; readonly skill: string; readonly file: string; readonly reason: string }

/** Each file in full of a plan task, from the cache; the first one that cannot be had refuses the brief. */
async function planTaskFiles($: EngineInterface, job: RexJob, places: SkillPlaces, task: RexTask): Promise<BriefFiles> {
  const files: BriefFile[] = []
  const walk = startWalk(places)
  for (const named of task.skills.map(skillEntry)) {
    const planned = await plannedText($, job, walk, named.skill, named.file)
    if (planned.kind === 'cached' || planned.kind === 'rebuilt') {
      const { entry } = planned
      files.push({ skill: entry.skill, file: entry.file, source: entry.source, hash: entry.hash, text: planned.text, library: entry.library ?? null })
      continue
    }
    const reason = planned.kind === 'changed' ? `a text whose sha256 is ${planned.found.hex} from ${planned.found.library === null ? (planned.found.path ?? 'a folder') : `library ${planned.found.library}`}` : planned.reason
    const hash = planned.entry === null ? '' : ` ${planned.entry.hash}`
    return {
      ok: false,
      text: `rex: the brief of task ${task.id} needs ${named.skill}/${named.file}${hash} from the cache, got ${reason}; call rex_job_plan with amend: true for task ${task.id}, then start the agent again`,
      skill: named.skill,
      file: named.file,
      reason,
    }
  }
  return { ok: true, files }
}

/**
 * Every file the brief's parts read: each file in full of its plan task, from
 * the cache, else the fixed files of its pre-plan role; then the tier file of
 * its grid agent. A fixed file or a tier file that no folder holds is left out.
 */
export async function briefFiles($: EngineInterface, job: RexJob, task: string | null, role: string | null, agentType: string): Promise<BriefFiles> {
  const places = await skillPlaces($, job)
  const planTask = taskOf(job, task)
  const planned = planTask === undefined ? ({ ok: true, files: [] } as const) : await planTaskFiles($, job, places, planTask)
  if (!planned.ok) {
    return planned
  }
  const grid = gridOf(agentType)
  const wanted = [...(planTask === undefined ? await fixedFiles($, job, places, role) : []), ...(grid === null ? [] : [{ skill: PROMPTING_SKILL, file: TIER_FILE[grid.tier] }])]
  const files: BriefFile[] = [...planned.files]
  for (const one of wanted) {
    const found = await resolveSkill($, places, one.skill, one.file)
    if (found !== null) {
      files.push({ skill: found.skill, file: found.file, source: found.source, hash: found.hash, text: found.text, library: null })
    }
  }
  return { ok: true, files }
}

/** The lint key: one brief of one parent for one task of one job is sent back once. */
export function lintKey(parentAgentId: string | undefined, job: RexJob, task: string | null): string {
  return `${parentAgentId ?? 'main'}|${job.id}|${task ?? '-'}`
}

/** A run's own brief facts for a late assembly: its task and role as the spawn recorded them. */
export function lateFacts(run: RexRun): { readonly task: string | null; readonly role: string | null; readonly agentType: string } {
  return { task: run.task, role: run.role, agentType: run.planned ?? run.agentType }
}
