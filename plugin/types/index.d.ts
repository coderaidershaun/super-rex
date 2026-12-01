// The live book of the super-rex mod as Claude Code keeps it for the session: every module reads it, and only the book module writes it.
// Its shape is the contract between the modules, so a field is added here before any module relies on it.

/** JSON data, as `$.state` and `$.store` keep it. */
export type RexJson = string | number | boolean | null | readonly RexJson[] | { readonly [key: string]: RexJson }

/** Who started a job: the person by prompt origin, or a master tree. */
export type RexOriginKind = 'composer' | 'bridge' | 'sdk' | 'master'

export type RexLevel = 'low' | 'medium' | 'high'

/** A role rating, as `rex oms` takes it. */
export type RexRating = RexLevel | 'none'

export type RexJobStatus = 'created' | 'planned' | 'blocked' | 'failed' | 'delivered' | 'cancelled' | 'lost'

/** Token counts of one request, a run or a job; each a safe integer. */
export type RexTokens = {
  readonly input: number
  readonly output: number
  readonly cacheRead: number
  readonly cacheCreation: number
}

/** The key that a job's open-job rule is about: one open job for each pair. `builder` is `main` or an agent id. */
export type RexOwner = {
  readonly session: string
  readonly builder: string
}

/** The latest merge answer of a job. A person's answer replaces an earlier one; `question` names the parked question it answered. Source `policy` with no `policyHash` is the repo's auto-merge. */
export type RexMergeAnswer = {
  readonly answer: 'yes' | 'no'
  readonly source: 'dialog' | 'person-prompt' | 'sdk-prompt' | 'question' | 'policy'
  readonly question: string | null
  readonly policyHash: string | null
  readonly at: number
}

/** A spend limit in nanodollars: a safe integer, so at most 9,000,000 dollars, which every setter refuses to pass. */
export type RexLimit = {
  readonly nano: number
  readonly source: 'default' | 'set' | 'policy'
}

export type RexOpenWhen = {
  readonly skill: string
  readonly file: string | null
  readonly when: string
  /** `declared`: the card of a skill the task has in full names it; `added`: the decision agent, an override or the overlay placed it. Absent on a plan recorded before the record of version 2. */
  readonly origin?: 'declared' | 'added'
}

export type RexTask = {
  readonly id: string
  readonly role: string
  /** Each skill in full, and after a skill each language file of it in full as `<skill>/<file>`. */
  readonly skills: readonly string[]
  readonly openWhen: readonly RexOpenWhen[]
}

export type RexRatings = {
  readonly intelligence: RexRating
  readonly reliability: RexRating
  readonly consequence: RexRating
  readonly verification: RexRating
}

/** A plan role and the grid agent `rex oms` gave it, without the plugin prefix. */
export type RexRole = {
  readonly role: string
  readonly ratings: RexRatings
  readonly gridAgent: string
  readonly conflict: string | null
  readonly omsVersion: number
}

/** Where a skill file came from: `.rex/skills/` of the main checkout or of the worktree, the plugin, the repo's `.claude/skills/` (`project`), or `~/.claude/skills/`. */
export type RexSkillSource = 'main' | 'plugin' | 'user' | 'worktree' | 'project'

/** One skill file a plan names, with the content hash it had when the plan was recorded. */
export type RexSkillFile = {
  readonly skill: string
  readonly file: string
  readonly hash: string
  readonly source: RexSkillSource
  /** The library whose `get` gave the text, null for a file read from a folder; absent on a plan recorded before the record of version 2. */
  readonly library?: string | null
}

export type RexPlan = {
  readonly orchestrator: string
  readonly breakdown: string
  readonly tasks: readonly RexTask[]
  readonly roles: readonly RexRole[]
  readonly manifest: readonly RexSkillFile[]
}

/** The search candidate a placement came from: the call of rex_skill_search, the request id and the 0-based rank on that call's page. */
export type RexCandidateRef = {
  readonly call: string
  readonly request: string
  readonly rank: number
}

/**
 * Why a skill or a rating is on a task or role: `rule` (a rule of the table or
 * lookup A), `declared` (lookup B), `keyword` (lookup C, answered yes or no),
 * `override` (the decision agent, the overlay or the plan's overrides),
 * `decision-agent` (a role's grid agent, and every placement recorded before
 * the record of version 2), or `plan` (the plan as written).
 */
export type RexDecision = {
  readonly assignmentId: string
  readonly subject: string
  readonly item: string
  readonly value: string
  readonly source: 'rule' | 'declared' | 'keyword' | 'decision-agent' | 'override' | 'plan'
  readonly reason: string
  readonly tableVersion: string | null
  readonly overlayVersion: string | null
  /** The candidate of a placement chosen over a search result; null or absent otherwise. */
  readonly candidate?: RexCandidateRef | null
  /** The skill in full whose card declares this open-when item or language file; null or absent otherwise. */
  readonly declaredBy?: string | null
}

export type RexDoneCheck = {
  readonly check: 'fetched' | 'merged' | 'base_current' | 'branches_gone' | 'worktrees_gone' | 'output_exists' | 'checks_on_base'
  readonly result: 'pass' | 'fail' | 'not-set'
  readonly at: number
}

export type RexDelivery = {
  readonly repo: string
  readonly branch: string | null
  readonly pr: string | null
  readonly outcome: 'merged' | 'pr-open' | 'kept-local' | 'blocked'
  readonly mergeCommit: string | null
  readonly note: string | null
}

/** How the mod reaches a library: an MCP server by the name /mcp lists it under, a `rex skills serve` command it runs once for each call, or a folder it serves the same way and whose files it reads itself. */
export type RexLibraryReach =
  | { readonly kind: 'server'; readonly server: string }
  /** `cwd` is the folder the command runs in, the repo whose config names it, so a relative `--library` path is read from that repo; absent, the session's root. */
  | { readonly kind: 'command'; readonly argv: readonly string[]; readonly cwd?: string }
  | { readonly kind: 'folder'; readonly dir: string }

/** Where a library sits in the one order: the repo's `.rex/skills`, the job worktree's, the plugin library, the plugin's listed skills, an outside library of the config, the repo's `.claude/skills`, the person's own. */
export type RexLibraryPlace = 'main' | 'worktree' | 'house' | 'listed' | 'outside' | 'project' | 'user'

/** One skill library, in the one order: `name` is the name every answer and record uses; `server` is what the record keeps of where it is: the MCP server name, `command: <argv joined by spaces>`, or `folder: <absolute path>`. */
export type RexLibrary = {
  readonly name: string
  readonly server: string
  /** Absent: the MCP server named `server`, the form of a library list before outside libraries could be configured. */
  readonly reach?: RexLibraryReach
  /** Absent: `house` for super-rex, else `outside`. */
  readonly place?: RexLibraryPlace
  /** The version a person pinned; absent or null: the library is followed. */
  readonly pin?: string | null
}

/** A sibling file on a card, as the library listed it under `files`. */
export type RexCardFile = {
  readonly path: string
  readonly role: 'topic' | 'language' | 'code'
  readonly language: string | null
  readonly when: string | null
  /** Bare hex, as the card gave it; null when the card gave no hash. */
  readonly sha256: string | null
}

/** An `open_when` item of a card; `skill` is the card's own skill when the item named only a file. */
export type RexCardOpenWhen = {
  readonly skill: string
  readonly file: string | null
  readonly when: string
}

/** One item that a search returned, as its card gave it, with the hashes the mod asked for. */
export type RexCandidate = {
  readonly rank: number
  readonly skill: string
  readonly library: string
  readonly tier: 'A' | 'B' | 'C'
  readonly slot: string
  /** The card's default placement, null when the card gave none. */
  readonly placement: 'full' | 'open-when' | null
  /** The card's `why` line; empty for an outside library, whose text is data. */
  readonly why: string
  /** Bare hex of the skill's SKILL.md, as the card gave it. */
  readonly sha256: string | null
  readonly files: readonly RexCardFile[]
  readonly openWhen: readonly RexCardOpenWhen[]
}

/** One request of one rex_skill_search call of a job, with the candidates of its page in rank order. */
export type RexSearchedRequest = {
  readonly call: string
  readonly request: string
  readonly candidates: readonly RexCandidate[]
  /** True when the call went on from a cursor; a search chain starts at a call with no cursor. */
  readonly continues?: boolean
  /** Who searched: only the chains of the builder and the decision-maker give a task its candidates. */
  readonly by?: 'builder' | 'decision-maker' | 'decision-challenger'
}

/** A library's version as a job saw it when it opened: from `head`, else the last known one with `stale` and the reason `head` failed. */
export type RexJobLibrary = {
  readonly library: string
  readonly server: string
  readonly version: string | null
  readonly stale: boolean
  readonly reason: string | null
  /** The pin of the config when the job opened; absent or null: followed. Only the book keeps it: the `job.library` event does not carry it. */
  readonly pin?: string | null
  /** The folders the library left out because they hold no SKILL.md, as its `head` named them. Only the book keeps them. */
  readonly skipped?: readonly string[]
}

export type RexJob = {
  readonly id: string
  readonly owner: RexOwner
  readonly tree: string | null
  readonly origin: RexOriginKind
  readonly request: string
  readonly restatement: string | null
  /** Where the job's work lives and lands, fixed when the job opens: the mod never takes them from a tool argument. */
  readonly repo: string
  readonly branch: string
  readonly base: string
  readonly worktree: string | null
  readonly type: 'feature' | 'fix' | 'refactor' | 'chore' | 'research' | 'other' | null
  readonly size: 'small' | 'medium' | 'large' | null
  readonly consequence: RexLevel | null
  readonly langs: readonly string[]
  readonly prefs: {
    readonly duration: RexLevel | null
    readonly budget: RexLevel | null
    readonly autonomy: RexLevel | null
  }
  readonly status: RexJobStatus
  readonly outcome: string | null
  readonly merge: RexMergeAnswer | null
  readonly mergeQuestion: string | null
  readonly limit: RexLimit
  readonly spentNano: number
  readonly tokens: RexTokens
  readonly plan: RexPlan | null
  readonly decisions: readonly RexDecision[]
  readonly deliveries: readonly RexDelivery[]
  readonly degraded: readonly string[]
  readonly dependsOn: readonly string[]
  readonly mergeAfter: readonly string[]
  readonly outputFile: string | null
  readonly retries: number
  readonly stuckWakes: number
  readonly doneChecks: readonly RexDoneCheck[]
  /** Absent on a job that opened before the mod asked its libraries for their versions. */
  readonly libraries?: readonly RexJobLibrary[]
  /** How many rex_skill_search calls the job recorded, so each record gets a call name unique in the job. */
  readonly searchCalls?: number
  /** Each request of each rex_skill_search call of the job with its cards, in call order: what rex_assign chooses over and rex_job_plan checks fingerprints against. */
  readonly searched?: readonly RexSearchedRequest[]
  readonly createdAt: number
  readonly updatedAt: number
}

/** One agent of the session. `parent` is `main` or an agent id; `parentSource` says whether the engine or the mod gave it. */
export type RexRun = {
  readonly agentId: string
  readonly toolUseId: string | null
  readonly job: string | null
  /** Null on every run: a tree's master is the session's main loop, which has no run. The store's run rows keep the column. */
  readonly tree: string | null
  readonly parent: string
  readonly parentSource: 'engine' | 'mod'
  readonly depth: number
  readonly role: string | null
  readonly task: string | null
  readonly agentType: string
  readonly planned: string | null
  readonly ran: { readonly model: string; readonly effort: string | null } | null
  readonly marks: readonly string[]
  readonly state: 'open' | 'done' | 'lost'
  readonly endReason: 'answer' | 'aborted' | 'refusal' | 'error' | null
  readonly startedAt: number
  readonly endedAt: number | null
  readonly tokens: RexTokens
  readonly spentNano: number
  readonly briefHash: string | null
  readonly assembled: 'yes' | 'no' | 'late'
  readonly lint: 'pass' | 'passed-marked' | null
  readonly lintFindings: readonly string[]
  readonly skillsAttached: readonly string[]
  readonly skillsOpened: readonly string[]
  /** The files the agent itself opened with rex_skill, as `<skill>/<file>`; the files its brief attached are not here. Absent on a run of a book from before the record of version 2. */
  readonly rexSkillOpens?: readonly string[]
  readonly answerChars: number | null
  readonly outputFile: string | null
}

/** A brief that lint sent back once; the key is parent, job and task. */
export type RexLintAttempt = {
  readonly key: string
  readonly findings: readonly string[]
  readonly at: number
}

export type RexAnswer = {
  readonly option: string
  /** `mod`: the mod closed a question that an act of the person or the end of its job left with nothing to answer. */
  readonly source: 'dialog' | 'pane' | 'command' | 'mod'
  readonly at: number
}

export type RexQuestion = {
  readonly id: string
  readonly tree: string | null
  readonly job: string | null
  readonly question: string
  readonly options: readonly string[]
  readonly recommendation: string
  readonly category: 'merge' | 'scope' | 'spend' | 'other'
  /** The job whose merge answer this question decides; its answer becomes that answer. */
  readonly mergeFor: string | null
  readonly askedAt: number
  readonly answer: RexAnswer | null
}

export type RexTreeBuilder = {
  readonly job: string
  readonly agentId: string
}

/** The watchdog tick that first saw a job's spend as it is now, or the stuck wake after it; a tree keeps one for each job. */
export type RexTreeTick = {
  readonly at: number
  readonly job: string
  readonly spentNano: number
}

export type RexTreeNote = {
  readonly at: number
  readonly job: string | null
  readonly text: string
}

/** A tree of jobs that the main loop of `session` runs as master, with its charter as the person wrote it. */
export type RexTree = {
  readonly id: string
  readonly session: string
  /** `main`: the main loop of `session` is the master. Its own steps go to `ledgerNano`. */
  readonly master: string | null
  readonly charter: string
  readonly charterHash: string
  readonly policyHash: string
  readonly state: 'running' | 'paused' | 'blocked' | 'done' | 'lost'
  readonly ledgerNano: number
  /** The budget of the tree: what the master and every job of it may spend together. */
  readonly capNano: number
  /** The time the person gave the tree, counted from when they set it; null for no limit. */
  readonly timeMs: number | null
  /** When that time ends; null for no limit. */
  readonly deadlineAt: number | null
  /** How many builders the person lets run at once; null when nobody was asked, and `max_parallel_builders` of the policy decides. */
  readonly maxBuilders: number | null
  readonly builders: readonly RexTreeBuilder[]
  readonly ticks: readonly RexTreeTick[]
  readonly notes: readonly RexTreeNote[]
  readonly startedAt: number
  readonly closedAt: number | null
  readonly reportFile: string | null
}

/** A spawn the mod is about to make, so the run that its `agent.spawn` raises is known before `$.agent.spawn` resolves. */
export type RexPendingSpawn = {
  readonly description: string
  readonly kind: 'builder'
  readonly tree: string
  readonly job: string | null
  readonly at: number
}

/** One event waiting for `rex ingest`, in the form of the shared batch schema. */
export type RexEvent = {
  readonly seq: number
  readonly at: string
  readonly kind: string
  readonly agent: string
  readonly job: string | null
  readonly data: { readonly [key: string]: RexJson }
}

/** The stream of this load of the mod to `rex ingest`; `halted` holds the reason once ingest stopped. */
export type RexIngest = {
  readonly stream: string
  readonly secret: string
  readonly nextSequence: number
  readonly acked: number
  readonly failures: number
  readonly resets: number
  readonly halted: string | null
  readonly dropped: number
  readonly queue: readonly RexEvent[]
}

/** The person's prompt that may open a job, until a job opens or another prompt replaces it. */
export type RexJobStartPrompt = {
  readonly origin: RexOriginKind
  readonly text: string
  readonly restatement: string | null
  readonly restatementSkipped: string | null
  readonly at: number
}

/** The person's prompt that may open a master tree, until a tree opens or another such prompt replaces it; `text` is the charter, `@<path>`, or `resume`. */
export type RexTreeStartPrompt = {
  readonly origin: RexOriginKind
  readonly text: string
  readonly at: number
}

/** Versions the pane header shows; `binary` and `claudeCode` stay null until read (`calls/version.json`, `$.session.version()`). */
export type RexVersions = {
  readonly mod: string
  readonly binary: string | null
  readonly claudeCode: string | null
}

export type RexBook = {
  readonly session: string
  readonly versions: RexVersions
  /** Permission asks seen at `tool.check` this session (decision `ask`), for the band. */
  readonly permissionAsks: number
  readonly inert: string | null
  readonly storage: 'on' | 'off'
  readonly prompts: 'off' | 'observe' | 'improve'
  readonly jobsFromSdk: boolean
  /** `auto_merge` of `.rex/config.json`, read when the session starts: every job gets the merge answer `yes` with no question. */
  readonly autoMerge: boolean
  readonly jobStartPrompt: RexJobStartPrompt | null
  readonly treeStartPrompt: RexTreeStartPrompt | null
  readonly jobs: readonly RexJob[]
  readonly runs: readonly RexRun[]
  readonly lintAttempts: readonly RexLintAttempt[]
  readonly questions: readonly RexQuestion[]
  readonly trees: readonly RexTree[]
  readonly pendingSpawns: readonly RexPendingSpawn[]
  /** The session's main transcript, from the first event that named it; its `session.transcript` event was queued then, and never again. */
  readonly transcript: string | null
  readonly ingest: RexIngest | null
}

declare module 'claude-code' {
  interface PluginState {
    'super-rex': {
      book: Shaped<RexBook>
      /** Only a test writes it, in place of the plugin library and the libraries of the config, each entry with or without `reach`, `place` and `pin`; the mod never writes it. */
      libraries: readonly RexLibrary[]
      view: string
      at: string
      page: number
    }
  }
}
