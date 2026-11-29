-- The record of which skill libraries each job used and what each search of
-- the job returned, added to a version 2 store without changing its version.

-- A rex that predates these tables still reads the store, because they only
-- add to it. Every statement may run again on a store that has them, so rex
-- init, rex migrate and rex ingest can each apply the whole file.

-- One row for each library a job opened with: the version head answered, or
-- the last known one when the library did not answer (stale = 1).
CREATE TABLE IF NOT EXISTS job_library (
    job_id  TEXT    NOT NULL REFERENCES job (id),
    library TEXT    NOT NULL,
    server  TEXT    NOT NULL,
    version TEXT,
    stale   INTEGER NOT NULL CHECK (stale IN (0, 1)),
    reason  TEXT,
    at      TEXT    NOT NULL,
    PRIMARY KEY (job_id, library)
) STRICT;

CREATE INDEX IF NOT EXISTS job_library_library_at ON job_library (library, at);

-- One call of the search tool by an agent of a job.
CREATE TABLE IF NOT EXISTS search_call (
    id          INTEGER PRIMARY KEY,
    job_id      TEXT    NOT NULL REFERENCES job (id),
    call        TEXT    NOT NULL,
    agent_id    TEXT    NOT NULL,
    limit_items INTEGER NOT NULL,
    cursor      TEXT,
    at          TEXT    NOT NULL,
    UNIQUE (job_id, call)
) STRICT;

-- Each library a call asked, and whether it answered.
CREATE TABLE IF NOT EXISTS search_library (
    call_id       INTEGER NOT NULL REFERENCES search_call (id),
    library       TEXT    NOT NULL,
    server        TEXT    NOT NULL,
    answered      INTEGER NOT NULL CHECK (answered IN (0, 1)),
    reason        TEXT,
    index_version TEXT,
    PRIMARY KEY (call_id, library)
) STRICT;

-- Each request form of a call, as JSON text: the form as sent to the
-- libraries, and what the agent wrote for the repo facts that code replaced.
-- facts_capped is 1 when the mod cut a list of repo facts at its limit.
CREATE TABLE IF NOT EXISTS search_request (
    id           INTEGER PRIMARY KEY,
    call_id      INTEGER NOT NULL REFERENCES search_call (id),
    request      TEXT    NOT NULL,
    form         TEXT    NOT NULL,
    agent_facts  TEXT,
    facts_capped INTEGER NOT NULL DEFAULT 0 CHECK (facts_capped IN (0, 1)),
    more         INTEGER NOT NULL,
    UNIQUE (call_id, request)
) STRICT;

-- The quotes that justify the ticks of a form, in the order the agent gave them.
CREATE TABLE IF NOT EXISTS search_evidence (
    request_id INTEGER NOT NULL REFERENCES search_request (id),
    n          INTEGER NOT NULL,
    term       TEXT    NOT NULL,
    quote      TEXT    NOT NULL,
    PRIMARY KEY (request_id, n)
) STRICT;

-- Each skill a request got, at its 0-based rank in the merged order. Later
-- rows of choices, placements and opens reference this row.
CREATE TABLE IF NOT EXISTS search_candidate (
    id         INTEGER PRIMARY KEY,
    request_id INTEGER NOT NULL REFERENCES search_request (id),
    rank       INTEGER NOT NULL,
    skill      TEXT    NOT NULL,
    library    TEXT    NOT NULL,
    tier       TEXT    NOT NULL CHECK (tier IN ('A', 'B', 'C')),
    slot       TEXT    NOT NULL,
    sha256     TEXT,
    UNIQUE (request_id, rank)
) STRICT;

-- Each skill left out of a request's answer, such as one that an earlier
-- library's skill of the same name shadowed.
CREATE TABLE IF NOT EXISTS search_dropped (
    request_id INTEGER NOT NULL REFERENCES search_request (id),
    skill      TEXT    NOT NULL,
    library    TEXT    NOT NULL,
    reason     TEXT    NOT NULL,
    PRIMARY KEY (request_id, skill, library)
) STRICT;

INSERT OR IGNORE INTO meta (key, value) VALUES ('record_version', '1');
