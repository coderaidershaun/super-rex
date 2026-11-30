-- The step from record version 1 to 2 of a version 2 store: a decision keeps
-- where its choice came from, and the store keeps each file a plan gives each task.

-- Warning: this file runs once, on a store at record version 1. A second run
-- fails at its first statement.

-- A decision may now have the source declared or keyword, and can name the
-- search candidate it was chosen from and the skill that declared its item. A
-- manifest row may have the source project, and names its library.
--
-- SQLite cannot change a CHECK list in place, so decision and manifest are
-- rebuilt: a new table, every row copied by name, the old one dropped, the new
-- one renamed. No table refers to either one, and the step runs inside the
-- caller's write transaction, so a failure leaves both tables as they were.
CREATE TABLE decision_record_2 (
    assignment_id   TEXT    NOT NULL PRIMARY KEY,
    job_id          TEXT    NOT NULL REFERENCES job (id),
    subject         TEXT    NOT NULL,
    item            TEXT    NOT NULL,
    value           TEXT    NOT NULL,
    source          TEXT    NOT NULL CHECK (source IN ('rule', 'declared', 'keyword', 'decision-agent', 'override', 'plan')),
    reason          TEXT    NOT NULL,
    table_version   TEXT,
    overlay_version TEXT,
    at              TEXT    NOT NULL,
    candidate_id    INTEGER REFERENCES search_candidate (id),
    declared_by     TEXT
) STRICT;
INSERT INTO decision_record_2 (assignment_id, job_id, subject, item, value, source, reason, table_version, overlay_version, at)
    SELECT assignment_id, job_id, subject, item, value, source, reason, table_version, overlay_version, at FROM decision;
DROP TABLE decision;
ALTER TABLE decision_record_2 RENAME TO decision;

CREATE TABLE manifest_record_2 (
    job_id  TEXT NOT NULL REFERENCES job (id),
    skill   TEXT NOT NULL,
    file    TEXT NOT NULL,
    hash    TEXT NOT NULL,
    source  TEXT NOT NULL CHECK (source IN ('main', 'plugin', 'user', 'worktree', 'project')),
    reason  TEXT,
    library TEXT,
    PRIMARY KEY (job_id, skill, file)
) STRICT;
INSERT INTO manifest_record_2 (job_id, skill, file, hash, source, reason)
    SELECT job_id, skill, file, hash, source, reason FROM manifest;
DROP TABLE manifest;
ALTER TABLE manifest_record_2 RENAME TO manifest;

-- An open of a file that a library gave names it; changed is 1 when its hash
-- differs from the card the job's search returned. Both are NULL on older rows.
ALTER TABLE skill_open ADD COLUMN library TEXT;
ALTER TABLE skill_open ADD COLUMN changed INTEGER CHECK (changed IN (0, 1));

-- Each file a plan gives each task: in full or open-when, and for an open-when
-- item whether a chosen skill's card declared it or the decision agent added
-- it. The hash is the manifest's for the same job, skill and file.
CREATE TABLE plan_file (
    job_id    TEXT NOT NULL REFERENCES job (id),
    task      TEXT NOT NULL,
    skill     TEXT NOT NULL,
    file      TEXT NOT NULL,
    placement TEXT NOT NULL CHECK (placement IN ('full', 'open-when')),
    origin    TEXT CHECK (origin IS NULL OR origin IN ('declared', 'added')),
    PRIMARY KEY (job_id, task, skill, file)
) STRICT;

UPDATE meta SET value = '2' WHERE key = 'record_version';
