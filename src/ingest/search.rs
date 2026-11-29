//! The events of the skill library record: the libraries a job opened with, and
//! each search an agent of a job made with what it returned.

use rusqlite::params;
use serde::Deserialize;
use serde_json::{Map, Value};

use super::batch::Event;
use super::job::fits;
use super::{Apply, IngestError};
use crate::store::StoreError;
use crate::store::integer::signed;

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct JobLibrary {
    library: String,
    server: String,
    version: Option<String>,
    stale: bool,
    reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct SearchRecord {
    agent_id: String,
    call: String,
    limit: u64,
    cursor: Option<String>,
    libraries: Vec<SearchLibrary>,
    requests: Vec<SearchRequest>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SearchLibrary {
    library: String,
    server: String,
    answered: bool,
    reason: Option<String>,
    index_version: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct SearchRequest {
    id: String,
    form: Map<String, Value>,
    agent_facts: Option<Map<String, Value>>,
    /// Left out by a mod that predates it, which never cut the repo facts.
    #[serde(default)]
    facts_capped: bool,
    evidence: Vec<Evidence>,
    candidates: Vec<Candidate>,
    dropped: Vec<Dropped>,
    more: u64,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Evidence {
    term: String,
    quote: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Candidate {
    skill: String,
    library: String,
    tier: Tier,
    slot: String,
    sha256: Option<String>,
    rank: u64,
}

#[derive(Debug, Clone, Copy, Deserialize)]
enum Tier {
    A,
    B,
    C,
}

impl Tier {
    fn as_str(self) -> &'static str {
        match self {
            Tier::A => "A",
            Tier::B => "B",
            Tier::C => "C",
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Dropped {
    skill: String,
    library: String,
    reason: String,
}

impl Apply<'_> {
    /// The library as the job opened with it. A later event for the same job
    /// and library keeps the first row, which is the version at the job's
    /// open; the later one stays in its event row.
    pub(super) fn job_library(&self, event: &Event, data: &JobLibrary) -> Result<(), IngestError> {
        let job = event.job()?;
        let written = self.tx.execute(
            "INSERT INTO job_library (job_id, library, server, version, stale, reason, at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT (job_id, library) DO NOTHING",
            params![
                job.as_str(),
                data.library,
                data.server,
                data.version,
                data.stale,
                data.reason,
                event.at
            ],
        );
        fits(event, written, || format!("no job {job} in the store"))?;
        Ok(())
    }

    /// One row for the call, and one for each library, request, quote,
    /// candidate and dropped skill of it. Two of a kind under one key, such as
    /// the same call twice in a job, refuse the event, because the second
    /// would hide what the first returned.
    pub(super) fn search_record(
        &self,
        event: &Event,
        data: &SearchRecord,
    ) -> Result<(), IngestError> {
        let job = event.job()?;
        self.job_exists(event)?;
        let call = self.insert(
            event,
            "INSERT INTO search_call (job_id, call, agent_id, limit_items, cursor, at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                job.as_str(),
                data.call,
                data.agent_id,
                signed(data.limit),
                data.cursor,
                event.at
            ],
            || format!("call {} of job {job} is in the store already", data.call),
        )?;
        for library in &data.libraries {
            self.insert(
                event,
                "INSERT INTO search_library (call_id, library, server, answered, reason, index_version)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    call,
                    library.library,
                    library.server,
                    library.answered,
                    library.reason,
                    library.index_version
                ],
                || format!("library {} is listed twice", library.library),
            )?;
        }
        for request in &data.requests {
            self.search_request(event, call, request)?;
        }
        Ok(())
    }

    fn search_request(
        &self,
        event: &Event,
        call: i64,
        request: &SearchRequest,
    ) -> Result<(), IngestError> {
        let form = Value::Object(request.form.clone()).to_string();
        let agent_facts = request
            .agent_facts
            .as_ref()
            .map(|facts| Value::Object(facts.clone()).to_string());
        let id = self.insert(
            event,
            "INSERT INTO search_request (call_id, request, form, agent_facts, facts_capped, more)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                call,
                request.id,
                form,
                agent_facts,
                request.facts_capped,
                signed(request.more)
            ],
            || format!("request {} is listed twice", request.id),
        )?;
        for (n, evidence) in request.evidence.iter().enumerate() {
            self.insert(
                event,
                "INSERT INTO search_evidence (request_id, n, term, quote) VALUES (?1, ?2, ?3, ?4)",
                params![id, signed(n as u64), evidence.term, evidence.quote],
                || format!("request {} has two quotes at {n}", request.id),
            )?;
        }
        for candidate in &request.candidates {
            self.insert(
                event,
                "INSERT INTO search_candidate (request_id, rank, skill, library, tier, slot, sha256)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    id,
                    signed(candidate.rank),
                    candidate.skill,
                    candidate.library,
                    candidate.tier.as_str(),
                    candidate.slot,
                    candidate.sha256
                ],
                || {
                    format!(
                        "request {} has two candidates at rank {}",
                        request.id, candidate.rank
                    )
                },
            )?;
        }
        for dropped in &request.dropped {
            self.insert(
                event,
                "INSERT INTO search_dropped (request_id, skill, library, reason) VALUES (?1, ?2, ?3, ?4)",
                params![id, dropped.skill, dropped.library, dropped.reason],
                || {
                    format!(
                        "request {} drops {} of {} twice",
                        request.id, dropped.skill, dropped.library
                    )
                },
            )?;
        }
        Ok(())
    }

    /// A missing job is named as such, not as the key that its absence breaks.
    fn job_exists(&self, event: &Event) -> Result<(), IngestError> {
        let job = event.job()?;
        let found: bool = self
            .tx
            .query_row(
                "SELECT EXISTS (SELECT 1 FROM job WHERE id = ?1)",
                [job.as_str()],
                |row| row.get(0),
            )
            .map_err(StoreError::from)?;
        if found {
            Ok(())
        } else {
            Err(event.does_not_fit(format!("no job {job} in the store")))
        }
    }

    /// Runs one insert and gives the new row's id; a broken key refuses the
    /// event with `twice`.
    fn insert(
        &self,
        event: &Event,
        sql: &str,
        params: impl rusqlite::Params,
        twice: impl FnOnce() -> String,
    ) -> Result<i64, IngestError> {
        fits(event, self.tx.execute(sql, params), twice)?;
        Ok(self.tx.last_insert_rowid())
    }
}
