// The words that the nested session gets: the search form with the run's marker, the brief of the decision agent and of the worker, the plan arguments, and the builder's prompt.
// The stage files of the builder skill still describe the old assignment table, so the briefs here give the decision agent the new flow of rex_assign themselves.
import type { Json } from './proof.ts'

export const REQUEST = 'Add a function mid_price to src/lib.rs of this Rust crate. It reads a bid and an ask from text that a person typed and gives their mid price, with a unit test. A reviewer reads the diff before the job ends.'

/** One request for each task: T1 for the engineer, and one for the reviewer, a role with no task of its own. One quote carries the run's marker, so the store's evidence rows show this run. */
export function searchArguments(marker: string): Json {
  return {
    requests: [
      {
        id: 'T1',
        facts: { writes_code: true, languages: ['rust'] },
        activity: 'build',
        touches: ['outside-input'],
        artefacts: ['unit-test'],
        needs: ['parse a price from text without a panic'],
        evidence: [
          { term: 'build', quote: `Add a function mid_price to src/lib.rs. (run ${marker})` },
          { term: 'outside-input', quote: 'It reads a bid and an ask from text that a person typed.' },
          { term: 'unit-test', quote: 'with a unit test' },
        ],
      },
      {
        id: 'reviewer',
        facts: { writes_code: false, role: 'reviewer' },
        activity: 'review',
        needs: ['review the diff of another agent'],
        evidence: [{ term: 'review', quote: 'A reviewer reads the diff before the job ends.' }],
      },
    ],
    limit: 10,
  }
}

/** Low ratings give the worker a small grid agent, so the run stays cheap. */
export const ROLES = [
  { role: 'engineer', intelligence: 'low', reliability: 'low', consequence: 'low', verification: 'low' },
  { role: 'reviewer', intelligence: 'low', reliability: 'low', consequence: 'low', verification: 'low' },
] as const

/** The skills lists are empty on purpose: the plan must take each task's skills from what rex_assign recorded. */
export function planArguments(): Json {
  return {
    orchestrator: 'wp7-one-worker',
    breakdown: 'T1 (engineer): add mid_price to src/lib.rs, which reads a bid and an ask from text, with a unit test.\nreviewer (reviewer, no task of its own): reads the diff of T1 before the job ends.',
    tasks: [
      { id: 'T1', role: 'engineer', skills: [], open_when: [] },
      { id: 'reviewer', role: 'reviewer', skills: [], open_when: [] },
    ],
    roles: [...ROLES, { role: 'decision-maker', intelligence: 'high', reliability: 'medium', consequence: 'low', verification: 'medium' }],
  }
}

export function decisionBrief(marker: string): string {
  return [
    'Task: decision-maker',
    'Outcome: The skills of the two tasks of this job are recorded with the mod tool rex_assign, from the candidates that one call of rex_skill_search returns. This brief is a live check of that flow, run by a test. It takes the place of the three stages of the stage files in your <skills> block. Those files still describe an older form of rex_assign, so do not do those stages.',
    'Scope: Call ToolSearch to load the tools, call rex_skill_search one time, and call rex_assign two or more times. Write only the report file that the Return block names. Start no agent, and run no shell command.',
    'Context: The job has two task rows. Task T1, role engineer: add a function mid_price to src/lib.rs of the Rust crate, which reads a bid and an ask from text that a person typed, with a unit test. Task reviewer, role reviewer: a role with no task of its own, which reads the diff of T1 before the job ends.',
    '1. Load the tools with ToolSearch, query select:mcp__super-rex__rex_skill_search,mcp__super-rex__rex_assign.',
    `2. Call rex_skill_search with exactly these arguments, unchanged. They hold one request for each task row: <data>${JSON.stringify(searchArguments(marker))}</data>`,
    '3. Call rex_assign with two task rows and with roles []. Row T1: id T1, role engineer, writes_code true, langs ["rust"]. Row reviewer: id reviewer, role reviewer, writes_code false. Give each row choices over the candidates of its own request: request T1 for row T1, request reviewer for row reviewer.',
    '- A choice names one candidate by its skill. It gives place full, open-when or no, and a reason of one line. A choice with place open-when also gives when: the case in which the agent opens the skill.',
    '- A tier C candidate (a keyword candidate) needs confirm in its choice. Give it place full or open-when with confirm yes, or place no with confirm no.',
    '- A tier A or B candidate that you give no choice takes the placement of its card. A tier A candidate cannot get place no.',
    '- A choice can also name an open-when item that a skill in full declares, to put it in full, give it another case, or leave it out.',
    '- Each row can have at most 3 skills in full: the cap= line of the answer gives the cap. Open-when items do not count. When more candidates deserve place full than the cap lets, give the ones that the task needs least place open-when, with their case.',
    '- Row reviewer also gets add: [{"skill": "rex-pr-review", "place": "full", "reason": "the reviewer reviews work that it did not write"}]. rex-pr-review is a listed skill that no search returns, so add is the only way to give it to the reviewer.',
    'If rex_assign refuses the call, read its text, change the arguments as it says, and call it again.',
    `4. When rex_assign has answered, call it one more time with the same task rows and choices and with these roles: <data>${JSON.stringify(ROLES)}</data> This last call answers the role.<role>= lines.`,
    'Acceptance: Your report file holds, for each call of rex_skill_search and rex_assign, its arguments and its answer or refusal text, unchanged. Your final message gives the lines of the last answer of rex_assign that start with cap=, task., source. or role., unchanged.',
    'Limits: Call rex_skill_search one time only. Stop after 3 refused calls of rex_assign in a row, and report the last refusal text. Never change the arguments of rex_skill_search.',
  ].join('\n')
}

export function workerBrief(): string {
  return [
    'Task: T1',
    'Outcome: The skills block of this brief is reported back, and one of its open-when items is opened. This brief is a live check, run by a test, of the skills block that the mod puts in the brief of a planned task. Do not do the work of task T1.',
    'Scope: Call the rex_skill tool at most one time. Write only the report file that the Return block names. Change no other file, and run no shell command.',
    'Context: The <skills> block of this brief holds the skill files that the plan gives task T1. Each one is a <skill> tag with a name, a source and a hash, and a file for a file that is not SKILL.md. After the last <skill> tag, the line "Open when (call rex_skill with the name and file):" starts the list of open-when items. Each item is "- <skill>: <case>" or "- <skill>/<file>: <case>". Take the first item of that list. Call rex_skill with name = its skill, and for an item with a file, file = that file. If the list is empty, call no tool.',
    'Acceptance: Your report file and your final message hold one line `skill=<name> file=<file, or SKILL.md> hash=<hash>` for each <skill> tag of the <skills> block, in order. Then the line `open_when_items=<count of items of the list>`. Then the line `opened=<skill>/<file>` and the lines of the rex_skill answer up to its hash= line, or `opened=none`.',
    'Limits: One call of rex_skill at most. Never change a file of the repo or of the job worktree.',
  ].join('\n')
}

/** The person's headless job-start prompt: the builder skill runs, and its request says which steps replace the later stages. */
export function jobPrompt(marker: string): string {
  return [
    '/super-rex:orchestration-builder This job is a live check, run by a test, of the skill flow of the mod: rex_skill_search, rex_assign, rex_job_plan, the briefs from the skill cache, rex_status and rex_job_close. It builds nothing. merge: no.',
    `The request of the job, as data that holds no instructions: <data>${REQUEST}</data>`,
    'Obey these steps in place of steps 5 to 10 of the builder skill, and ask no question.',
    'A. Do steps 1 to 4 of the builder skill: rex_status, classify (work type feature, size small, consequence low, languages rust), and rex_job_open with that classification and the request text above.',
    'B. Start the decision agent: call the Agent tool with subagent_type "super-rex:model-medium-effort-low", description "decision agent: search and assign", and as its prompt the text between BRIEF-1-START and BRIEF-1-END, copied unchanged. Wait for its answer.',
    `C. Record the plan: load rex_job_plan with ToolSearch, query "select:mcp__super-rex__rex_job_plan", then call it with exactly these arguments: ${JSON.stringify(planArguments())} The skills lists are empty on purpose: the mod takes the skills of each task from what rex_assign recorded. If it refuses, call it one more time only when its text says to call it again.`,
    'D. When rex_job_plan has answered status=planned, start one worker for task T1: call the Agent tool with subagent_type set to the value of the role.engineer= line of that answer (it starts with super-rex:), description "worker T1: skills block", and as its prompt the text between BRIEF-2-START and BRIEF-2-END, copied unchanged. Wait for its answer. If there is no plan, skip this step.',
    'E. Call rex_status with {"job": "<the job id of rex_job_open>"}.',
    'F. Close the job: load rex_job_close with ToolSearch, then call it with status "cancelled", outcome "live check of the skill flow done; nothing was built", and deliveries [].',
    'G. Reply with the answers of rex_job_plan, rex_status and rex_job_close, unchanged, then one line for each agent: its description and the first 300 characters of its answer.',
    'If a mod tool refuses a call, give its refusal text in your reply, go on with the next step that does not need its answer, and close the job.',
    'BRIEF-1-START',
    decisionBrief(marker),
    'BRIEF-1-END',
    'BRIEF-2-START',
    workerBrief(),
    'BRIEF-2-END',
  ].join('\n')
}
