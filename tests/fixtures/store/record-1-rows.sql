-- Rows for every table that record version 1 adds to a version 2 store, for
-- the tests of the step to record version 2. They belong to the first job of
-- the rows of the base tables.

INSERT INTO job_library (job_id, library, server, version, stale, reason, at)
VALUES ('0g9rec0001', 'super-rex', 'plugin:super-rex:library', 'sha256:9f', 0, NULL,
        '2026-11-20T10:00:01.000Z');

INSERT INTO search_call (id, job_id, call, agent_id, limit_items, cursor, at)
VALUES (1, '0g9rec0001', 'c1', 'a7', 10, NULL, '2026-11-20T10:00:30.000Z');

INSERT INTO search_library (call_id, library, server, answered, reason, index_version)
VALUES (1, 'super-rex', 'plugin:super-rex:library', 1, NULL, 'sha256:9f');

INSERT INTO search_request (id, call_id, request, form, agent_facts, facts_capped, more)
VALUES (1, 1, 'T1', '{"activity":["fix"]}', NULL, 0, 0);

INSERT INTO search_evidence (request_id, n, term, quote)
VALUES (1, 0, 'fix', 'Fix the parser');

INSERT INTO search_candidate (id, request_id, rank, skill, library, tier, slot, sha256)
VALUES (1, 1, 0, 'rex-code-tdd', 'super-rex', 'B', 'activity:fix', 'e1'),
       (2, 1, 1, 'rex-code-ergonomics', 'super-rex', 'C', 'keyword', NULL);

INSERT INTO search_dropped (request_id, skill, library, reason)
VALUES (1, 'tdd', 'public-pool', 'replaced by rex-code-tdd');
