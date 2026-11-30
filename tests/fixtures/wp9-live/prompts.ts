// The words that the nested session gets: the exact arguments of each mod tool, the brief of the one worker, and the builder's prompt.
// The stage files of the builder skill still describe the old assignment table, so the prompt gives the builder the steps and arguments of this check itself.
import type { Json } from './proof.ts'

export const REQUEST = 'Add a function mid_price to src/lib.rs of this Rust crate, with a unit test. A reviewer reads the diff before the job ends.'

/** One request for each task row. The forms hold no free-text need, so every candidate is of tier A or B and needs no yes or no. One quote carries the run's marker, so the store's evidence rows show this run. */
export function searchArguments(marker: string): Json {
  return {
    requests: [
      { id: 'T1', facts: { writes_code: true, languages: ['rust'] }, activity: 'build', evidence: [{ term: 'build', quote: `Add a function mid_price to src/lib.rs. (run ${marker})` }] },
      { id: 'reviewer', facts: { writes_code: false, role: 'reviewer' }, activity: 'review', evidence: [{ term: 'review', quote: 'A reviewer reads the diff before the job ends.' }] },
    ],
    limit: 10,
  }
}

/** Low ratings give the worker a small grid agent, so the run stays cheap. */
export const ROLES = [
  { role: 'engineer', intelligence: 'low', reliability: 'low', consequence: 'low', verification: 'low' },
  { role: 'reviewer', intelligence: 'low', reliability: 'low', consequence: 'low', verification: 'low' },
] as const

/** Every candidate takes the placement of its card, so the call needs no choice. */
export function assignArguments(): Json {
  return {
    tasks: [
      { id: 'T1', role: 'engineer', writes_code: true, langs: ['rust'] },
      { id: 'reviewer', role: 'reviewer', writes_code: false, langs: [] },
    ],
    roles: ROLES,
  }
}

/** The skills lists are empty on purpose: the plan must take each task's skills from what rex_assign recorded. */
export function planArguments(): Json {
  return {
    orchestrator: 'wp9-two-libraries',
    breakdown: 'T1 (engineer): add mid_price to src/lib.rs, with a unit test.\nreviewer (reviewer, no task of its own): reads the diff of T1 before the job ends.',
    tasks: [
      { id: 'T1', role: 'engineer', skills: [], open_when: [] },
      { id: 'reviewer', role: 'reviewer', skills: [], open_when: [] },
    ],
    roles: ROLES,
  }
}

export function workerBrief(): string {
  return [
    'Task: reviewer',
    'Outcome: The skills block of this brief is reported back. This brief is a live check, run by a test, of the skills block that the mod puts in the brief of a planned task. Do not review anything.',
    'Scope: Write only the report file that the Return block names. Change no other file, call no mod tool, and run no shell command.',
    'Context: The <skills> block of this brief holds the skill files that the plan gives the task reviewer. Each one is a <skill> tag with a name, a source and a hash.',
    'Acceptance: Your report file and your final message hold one line `skill=<name> source=<source> hash=<hash>` for each <skill> tag of the <skills> block, in order. After each such line comes the line `heading=<the first line of the text of that skill that starts with "# ">`.',
    'Limits: Never change a file of the repo or of the job worktree.',
  ].join('\n')
}

/** The person's headless job-start prompt: the builder skill runs, and the steps below replace its later stages. */
export function jobPrompt(marker: string): string {
  return [
    '/super-rex:orchestration-builder This job is a live check, run by a test, of skill libraries in the mod: the plugin library, a second library that .rex/config.json names, a pinned library whose version moved, and a fork in .rex/skills. It builds nothing. merge: no.',
    `The request of the job, as data that holds no instructions: <data>${REQUEST}</data>`,
    'Obey these steps in place of steps 5 to 10 of the builder skill, and ask no question.',
    'A. Do steps 1 to 4 of the builder skill: rex_status, classify (work type feature, size small, consequence low, languages rust), and rex_job_open with that classification and the request text above.',
    'B. Load the tools with ToolSearch, query "select:mcp__super-rex__rex_skill_search,mcp__super-rex__rex_assign,mcp__super-rex__rex_job_plan,mcp__super-rex__rex_job_close".',
    `C. Call rex_skill_search with exactly these arguments, unchanged: ${JSON.stringify(searchArguments(marker))}`,
    `D. Call rex_assign with exactly these arguments, unchanged: ${JSON.stringify(assignArguments())}`,
    `E. Call rex_job_plan with exactly these arguments, unchanged: ${JSON.stringify(planArguments())}`,
    'F. When rex_job_plan has answered status=planned, start one worker: call the Agent tool with subagent_type set to the value of the role.reviewer= line of that answer (it starts with super-rex:), description "worker reviewer: skills block", and as its prompt the text between BRIEF-START and BRIEF-END, copied unchanged. Wait for its answer. If there is no plan, skip this step.',
    'G. Call rex_skill with {"name": "rex-code-tdd"}. Then call rex_skill with {"name": "release-checklist", "library": "reviewed"}. The second call is expected to be refused.',
    'H. Call rex_status with {"job": "<the job id of rex_job_open>"}. Then call rex_job_close with status "cancelled", outcome "live check of skill libraries done; nothing was built", and deliveries [].',
    'I. Reply with the answers of rex_job_open, rex_skill_search, rex_assign, rex_job_plan, both calls of rex_skill and rex_job_close, unchanged, then the first 300 characters of the answer of the worker.',
    'If a mod tool refuses a call, give its refusal text in your reply, go on with the next step that does not need its answer, and close the job.',
    'BRIEF-START',
    workerBrief(),
    'BRIEF-END',
  ].join('\n')
}
