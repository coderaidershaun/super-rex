-- Rows for every table of a version 2 store as its schema file makes it, for
-- the tests of the steps that add to such a store. The tables come from the
-- schema files of rex.
--
-- decision holds each source and manifest each source that the schema file
-- allows, and skill_open each way a file was opened that a writer ever sent.

INSERT INTO orchestrator (name, version, content_hash, description, indexed_at)
VALUES ('contract-first-units', 1, 'sha256:aa', 'Plan, build and review.', '2026-11-20T10:00:00.000Z');

INSERT INTO job (id, request, origin, restatement, class_version, work_type, size, consequence,
                 languages, pref_duration, pref_budget, pref_autonomy, merge_agreed, merge_source,
                 merge_question, policy_hash, session_id, builder_agent_id, repo, branch, base,
                 worktree, tree_id, degraded, limit_nano, limit_source, builder_model,
                 builder_effort, experience_recalled, breakdown, orchestrator_name,
                 orchestrator_version, skills, status, outcome, created_at, updated_at)
VALUES ('0g9rec0001', 'Fix the parser', 'composer', 'Goal: fix the parser.', 1, 'fix', 'small',
        'low', 'rust', NULL, 'low', NULL, 1, 'person-prompt', NULL, NULL, 'session-one', 'main',
        '/home/person/repo', 'rex/0g9rec0001', 'main', '/home/person/repo.worktrees/0g9rec0001',
        't0g9rec001', 'observer', 32000000000, 'default', 'opus', 'high', 'none',
        '| T1 | engineer |', 'contract-first-units', 1, 'rex-code-ergonomics,rex-code-tdd',
        'delivered', 'parser fixed', '2026-11-20T10:00:00.000Z', '2026-11-20T11:00:00.000Z'),
       ('0g9rec0002', 'Add a flag', 'sdk', NULL, 1, NULL, NULL, NULL, 'none', NULL, NULL, NULL, 0,
        NULL, NULL, NULL, 'session-one', 'main', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL,
        NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'created', NULL, '2026-11-21T10:00:00.000Z',
        '2026-11-21T10:00:00.000Z');

INSERT INTO job_transition (job_id, from_status, to_status, event, at)
VALUES ('0g9rec0001', NULL, 'created', 'job open', '2026-11-20T10:00:00.000Z'),
       ('0g9rec0001', 'created', 'planned', 'job plan', '2026-11-20T10:05:00.000Z'),
       ('0g9rec0001', 'planned', 'delivered', 'job close', '2026-11-20T11:00:00.000Z'),
       ('0g9rec0002', NULL, 'created', 'job open', '2026-11-21T10:00:00.000Z');

INSERT INTO role (job_id, role, in_duration, in_budget, in_autonomy, in_intelligence,
                  in_reliability, in_consequence, in_verification, agent, demand, rules, conflict,
                  oms_version, skills, source, reason)
VALUES ('0g9rec0001', 'engineer', NULL, 'low', NULL, 'high', 'high', 'low', 'low',
        'model-high-effort-high', 'model-high-effort-high', 'T1,E1', 'none', 2,
        'rex-code-ergonomics,rex-code-tdd', 'plan', NULL);

INSERT INTO delivery (job_id, repo, branch, pr, merge_agreed, merge_commit, outcome, note, recorded_at)
VALUES ('0g9rec0001', '/home/person/repo', 'rex/0g9rec0001', NULL, 1, 'c0ffee', 'merged', NULL,
        '2026-11-20T11:00:00.000Z');

INSERT INTO sub_agent_run (job_id, session_id, agent_id, parent_agent_id, depth, role, agent_type,
                           first_seen_at, started_at, stopped_at, last_started_at,
                           last_stopped_at, final_message, tokens_input, tokens_output,
                           tokens_cache_read, tokens_cache_creation, cost_nanodollars,
                           cost_unpriced_requests, tokens_provisional, parent_source,
                           planned_agent, assembled, lint, brief_hash, skills_attached)
VALUES ('0g9rec0001', 'session-one', 'a1', NULL, 1, 'engineer', 'model-high-effort-high',
        '2026-11-20T10:10:00.000Z', '2026-11-20T10:10:00.000Z', '2026-11-20T10:50:00.000Z',
        '2026-11-20T10:10:00.000Z', '2026-11-20T10:50:00.000Z', 'done', 10, 20, 30, 40, 123456,
        0, 0, 'engine', 'model-high-effort-high', 'yes', 'pass', 'sha256:b1', 'rex-code-tdd');

INSERT INTO session_tokens (job_id, tokens_input, tokens_output, tokens_cache_read,
                            tokens_cache_creation, cost_nanodollars, cost_unpriced_requests,
                            tokens_provisional, transcript_bytes, transcript_damaged_lines,
                            tokens_read_at)
VALUES ('0g9rec0001', 1, 2, 3, 4, 5678, 0, 0, 900, 0, '2026-11-20T11:00:01.000Z');

INSERT INTO feedback (job_id, given_by, said, verdict, causes, lesson, evidence, changed_skills,
                      changed_orchestrators, created_at)
VALUES ('0g9rec0001', 'human', 'good', 'accepted', NULL, NULL, NULL, NULL, NULL,
        '2026-11-20T12:00:00.000Z');

INSERT INTO meta (key, value)
VALUES ('intake.transcript.session-one', '/home/person/.claude/projects/repo/session-one.jsonl');

INSERT INTO decision (assignment_id, job_id, subject, item, value, source, reason, table_version,
                      overlay_version, at)
VALUES ('sha256:d1', '0g9rec0001', 'task:T1', 'skill', 'rex-code-tdd', 'rule',
        'rule: writes_code=true', 'sha256:f1', NULL, '2026-11-20T10:01:00.000Z'),
       ('sha256:d2', '0g9rec0001', 'task:T1', 'skill', 'rex-code-ergonomics', 'decision-agent',
        'the task names public types', 'sha256:f1', NULL, '2026-11-20T10:02:00.000Z'),
       ('sha256:d3', '0g9rec0001', 'task:T1', 'open_when.rex-code-spike',
        'you rest on an approach that is not proven', 'override',
        'overlay: this repo spikes every unproven crate', 'sha256:f1', 'sha256:f2',
        '2026-11-20T10:03:00.000Z'),
       ('sha256:d4', '0g9rec0001', 'role:engineer', 'intelligence', 'high', 'plan',
        'the plan rates the role', NULL, NULL, '2026-11-20T10:05:00.000Z'),
       ('sha256:d5', '0g9rec0002', 'task:T1', 'skill', 'rex-code-tdd', 'decision-agent',
        'the task builds a feature', NULL, NULL, '2026-11-21T10:01:00.000Z');

INSERT INTO manifest (job_id, skill, file, hash, source, reason)
VALUES ('0g9rec0001', 'rex-code-tdd', 'SKILL.md', 'sha256:e1', 'plugin', NULL),
       ('0g9rec0001', 'rex-code-ergonomics', 'SKILL.md', 'sha256:e2', 'main', 'the repo has its own copy'),
       ('0g9rec0001', 'rex-code-spike', 'SKILL.md', 'sha256:e3', 'user', NULL),
       ('0g9rec0001', 'rex-code-tdd', 'mocking.md', 'sha256:e4', 'worktree', NULL);

INSERT INTO skill_open (session_id, agent_id, skill, file, hash, how, at)
VALUES ('session-one', 'a1', 'rex-code-tdd', 'SKILL.md', 'sha256:e1', 'attached',
        '2026-11-20T10:10:00.000Z'),
       ('session-one', 'a1', 'rex-code-tdd', 'mocking.md', 'sha256:e4', 'rex_skill',
        '2026-11-20T10:20:00.000Z');

INSERT INTO ingest_stream (session_id, stream, secret_sha256, opened_at)
VALUES ('session-one', 'bbbbbbbbbbbbbbbb', 'c1', '2026-11-20T10:00:00.000Z');

INSERT INTO ingest_event (session_id, seq, stream, kind, at, agent, job_id, data)
VALUES ('session-one', 1, 'bbbbbbbbbbbbbbbb', 'session.start', '2026-11-20T10:00:00.000Z', 'main',
        NULL, '{"claude_code":"2.1.323","plugin":"0.14.0","storage":"on"}'),
       ('session-one', 2, 'bbbbbbbbbbbbbbbb', 'job.wake', '2026-11-20T10:30:00.000Z', 'main',
        '0g9rec0001', '{"reason":"stuck","count":1}');

INSERT INTO tree (id, session_id, master_agent_id, charter, charter_hash, policy_hash, state,
                  cap_nano, report_file, started_at, closed_at)
VALUES ('t0g9rec001', 'session-one', 'm1', 'Fix the parser.', 'sha256:a1', 'sha256:a2', 'done',
        64000000000, '/home/person/repo/.rex/trees/t0g9rec001.md', '2026-11-20T09:59:00.000Z',
        '2026-11-20T11:01:00.000Z');

INSERT INTO question (id, tree_id, job_id, merge_for, question, options, recommendation, category,
                      asked_at, answer, answer_source, answered_at)
VALUES ('q1', 't0g9rec001', '0g9rec0001', NULL, 'Merge?', '["yes","no"]', 'yes', 'merge',
        '2026-11-20T10:55:00.000Z', 'yes', 'dialog', '2026-11-20T10:56:00.000Z');
