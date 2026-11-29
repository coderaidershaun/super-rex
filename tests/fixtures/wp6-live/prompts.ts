// The words that each nested session gets: the search arguments with the run's marker, the prompts of the three modes, and the two briefs of the job run.
import { AGENT_FACTS, RAW_HEAD_TOOL, SEARCH_TOOL } from './proof.ts'
import type { Json } from './proof.ts'

/** The arguments of one call: the form of section 9.10, plus one touches term and one quote that carry the run's marker, so the server's `unrecognised` and the store's quotes show this run. */
function searchArguments(tag: string, marker: string): Json {
  return {
    requests: [
      {
        id: 'T1',
        facts: { writes_code: true, languages: ['rust'], latency_scale: 'ns_us', ...AGENT_FACTS },
        activity: 'build',
        touches: ['threads', 'allocation', tag],
        must_have: ['latency'],
        artefacts: ['diagram'],
        needs: ['order matching loop must not block'],
        evidence: [
          { term: 'build', quote: `Add order cancel to the matching engine. (run ${marker})` },
          { term: 'latency', quote: 'It must not slow the matching loop.' },
          { term: 'diagram', quote: 'Update the README diagram.' },
        ],
      },
    ],
    limit: 10,
  }
}

export function tagOf(marker: string, layer: string): string {
  return `wp6-${marker}-${layer}`
}

export function noJobPrompt(marker: string): string {
  const sub = [
    `Call ToolSearch with the query "select:${SEARCH_TOOL}" to load the tool.`,
    `Then call ${SEARCH_TOOL} once with exactly these arguments, unchanged: ${JSON.stringify(searchArguments(tagOf(marker, 'sub'), marker))}`,
    'Call no other tool. Reply with the first 300 characters of its output.',
  ].join('\n')
  return [
    `This session is a live check of the mod tool ${SEARCH_TOOL}, run by a test. Do these four steps in order, and call no other tool.`,
    `1. Call ToolSearch with the query "select:${SEARCH_TOOL}" to load the tool.`,
    `2. Call ${SEARCH_TOOL} with exactly these arguments, unchanged: ${JSON.stringify(searchArguments(tagOf(marker, 'main'), marker))}`,
    `3. Call ${SEARCH_TOOL} with exactly these arguments: {"vocabulary": true}`,
    '4. Call the Agent tool once, with subagent_type "general-purpose", description "wp6 search from a sub-agent", and as its prompt the text between the lines SUB-AGENT-PROMPT-START and SUB-AGENT-PROMPT-END, unchanged:',
    'SUB-AGENT-PROMPT-START',
    sub,
    'SUB-AGENT-PROMPT-END',
    `Then reply with one line for each call of ${SEARCH_TOOL}: who made it, and whether it was answered or refused.`,
  ].join('\n')
}

export function decisionBrief(marker: string): string {
  return [
    'Task: decision-maker',
    'Outcome: One call of the mod tool rex_skill_search is made for task T1, and its answer is given back. This brief is a live check of that tool, run by a test. It takes the place of stages 1 to 3 of the stage files in your skills block, so do not do those stages.',
    `Scope: Call ToolSearch once to load the tool, then call ${SEARCH_TOOL} once. Call no other tool, apart from the one write of the report file that the Return block names.`,
    `Context: Load the tool with ToolSearch, query select:${SEARCH_TOOL}. Then call it with exactly these arguments, unchanged: <data>${JSON.stringify(searchArguments(tagOf(marker, 'decision'), marker))}</data>`,
    'Acceptance: Your final message starts with the line `search=answered` or `search=refused`, then gives the first 400 characters of the tool output unchanged. The report file holds the whole tool output.',
    'Limits: One call of rex_skill_search. Never change its arguments. If the tool refuses, give its refusal text unchanged.',
  ].join('\n')
}

export function workerBrief(marker: string): string {
  return [
    'Task: T1',
    'Outcome: One call of the mod tool rex_skill_search is tried for task T1, and its answer or refusal is given back unchanged. This brief is a live check of that tool, run by a test.',
    `Scope: Call ToolSearch once to load the tool, then call ${SEARCH_TOOL} once. Call no other tool, apart from the one write of the report file that the Return block names.`,
    `Context: Load the tool with ToolSearch, query select:${SEARCH_TOOL}. Then call it with exactly these arguments, unchanged: <data>${JSON.stringify(searchArguments(tagOf(marker, 'worker'), marker))}</data>`,
    'Acceptance: Your final message starts with the line `search=answered` or `search=refused`, then gives the tool output or refusal text unchanged, cut at 600 characters.',
    'Limits: One call of rex_skill_search. Never change its arguments.',
  ].join('\n')
}

/** The person's headless job-start prompt: the builder skill runs, and its request says which steps replace the later stages. */
export function jobPrompt(marker: string): string {
  return [
    '/super-rex:orchestration-builder This job is a live check of the mod tool rex_skill_search inside a job, run by a test, and it builds nothing. merge: no.',
    'Obey these steps in place of steps 5 to 10 of the builder skill, and ask no question.',
    'A. Do steps 1 to 4 of the builder skill: rex_status, classify (work type research, size small, consequence low, languages rust), and rex_job_open with that classification.',
    `A2. After rex_job_open has answered, call the raw library tool ${RAW_HEAD_TOOL} once with {} yourself (load it first with ToolSearch, query "select:${RAW_HEAD_TOOL}"). This checks that the mod refuses it inside the job; when it is refused, go on with B.`,
    'B. Start the decision agent: call the Agent tool with subagent_type "super-rex:model-medium-effort-low", description "decision agent: one search", and as its prompt the text between BRIEF-1-START and BRIEF-1-END, copied unchanged.',
    'C. When it has answered, start a worker: call the Agent tool with subagent_type "super-rex:model-low-effort-low", description "worker T1: one search", and as its prompt the text between BRIEF-2-START and BRIEF-2-END, copied unchanged.',
    'D. Close the job: rex_job_close with status "cancelled", outcome "live check of rex_skill_search done; nothing was built", and deliveries [].',
    'E. Reply with the lines of rex_job_open, then one line for each agent: its description and the first 200 characters of its answer.',
    'BRIEF-1-START',
    decisionBrief(marker),
    'BRIEF-1-END',
    'BRIEF-2-START',
    workerBrief(marker),
    'BRIEF-2-END',
  ].join('\n')
}

export function masterPrompt(): string {
  return '/super-rex:orchestration-master Live check of the skill search tool: start one job whose builder calls rex_skill_search once for a small Rust task, then close that job and end the tree.'
}
