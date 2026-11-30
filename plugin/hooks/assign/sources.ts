// The sources of the recorded decisions that rex_job_plan takes as a task's skills, in one place, so rex_assign and rex_job_plan never disagree on which placements count.
import type { RexDecision } from '../../types'

/** Every source but `plan`, which marks the plan's own arguments; `decision-agent` stays for placements recorded before the record of version 2. */
export const ASSIGNED_SOURCES: readonly RexDecision['source'][] = ['rule', 'declared', 'keyword', 'decision-agent', 'override']
