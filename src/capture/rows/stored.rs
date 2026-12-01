//! Plain reads of what the store holds for one job: the job's time window, its runs
//! and the main session's stored figure. Stored times also come back as milliseconds.

use std::time::{Duration, SystemTime};

use rusqlite::{Connection, OptionalExtension, Row};

use super::readings::Judged;
use crate::capture::price::Cost;
use crate::capture::tokens::{Reading, TokenCounts, TokenTotal};
use crate::store::JobId;
use crate::store::integer::unsigned;
use crate::store::status::OPEN_STATUSES_SQL;

/// The facts of a job that capture uses.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct StoredJob {
    pub(crate) session_id: String,
    pub(crate) created_at: String,
    /// The `at` of the job's first transition to a status that is not open.
    pub(crate) closed_at: Option<String>,
    pub(crate) closed_ms: Option<u64>,
    pub(crate) builder_model: Option<String>,
    pub(crate) builder_effort: Option<String>,
    /// The session's main loop builds the job. A builder that a master started is a
    /// sub-agent, so the main loop's requests are the master's and not the job's.
    pub(crate) is_main_loop_job: bool,
}

/// One row of `sub_agent_run`, with its times also in milliseconds.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct StoredRun {
    pub(crate) id: i64,
    pub(crate) agent_id: String,
    pub(crate) parent_agent_id: Option<String>,
    pub(crate) depth: Option<u32>,
    pub(crate) role: Option<String>,
    pub(crate) tag_job: Option<String>,
    pub(crate) agent_type: Option<String>,
    pub(crate) model_ran: Option<String>,
    pub(crate) effort_ran: Option<String>,
    pub(crate) brief: Option<String>,
    /// Joined by commas, as the store keeps a list. Empty when the transcript
    /// was read and opened no skill, NULL when no transcript was read.
    pub(crate) skills_opened: Option<String>,
    pub(crate) background: Option<bool>,
    pub(crate) started_at: Option<String>,
    pub(crate) started_ms: Option<u64>,
    pub(crate) stopped_at: Option<String>,
    pub(crate) stopped_ms: Option<u64>,
    /// The newest start line. A teammate that a message woke again has one later
    /// than its stop.
    pub(crate) last_started_ms: Option<u64>,
    pub(crate) duration_ms: Option<u64>,
    pub(crate) tool_uses: Option<u64>,
    pub(crate) lines_added: Option<u64>,
    pub(crate) lines_removed: Option<u64>,
    pub(crate) final_message: Option<String>,
    pub(crate) transcript_path: Option<String>,
    pub(crate) total: StoredTotal,
}

/// A stored token total and the reading it came from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct StoredTotal {
    /// `None` while no reading was stored.
    pub(crate) counts: Option<TokenCounts>,
    /// `None` while no reading was stored.
    pub(crate) cost: Option<Cost>,
    pub(crate) is_final: bool,
    pub(crate) bytes: Option<u64>,
    pub(crate) damaged_lines: Option<u64>,
    pub(crate) read_at: Option<String>,
    pub(crate) read_ms: Option<u64>,
}

impl StoredRun {
    /// The stop time of a run that has not started again since it stopped. A
    /// teammate that a message woke has a stop line before its newest start line.
    /// A stop and a start in the same millisecond count as started again, because
    /// a run that stays quiet is shown unconfirmed later anyway.
    pub(crate) fn last_stop_ms(&self) -> Option<u64> {
        self.stopped_ms.filter(|stopped| {
            self.last_started_ms
                .is_none_or(|started| *stopped > started)
        })
    }

    /// [`Self::last_stop_ms`] as stored text.
    pub(crate) fn last_stop_at(&self) -> Option<&str> {
        self.last_stop_ms().and(self.stopped_at.as_deref())
    }
}

impl StoredTotal {
    pub(crate) fn total(&self) -> TokenTotal {
        match (self.counts, self.is_final) {
            (None, _) => TokenTotal::Unknown,
            (Some(counts), false) => TokenTotal::Provisional(counts),
            (Some(counts), true) => TokenTotal::Final(counts),
        }
    }

    /// The stored reading, as the rule for a final total needs it.
    pub(crate) fn reading(&self) -> Option<Reading> {
        self.counts?;
        Some(Reading {
            transcript_bytes: self.bytes?,
            damaged_lines: self.damaged_lines.unwrap_or(0),
            read_at: SystemTime::UNIX_EPOCH + Duration::from_millis(self.read_ms?),
        })
    }

    /// The stored reading as a step to final names it, so that the step changes
    /// nothing IF a newer reading was stored in the meantime.
    pub(crate) fn judged(&self) -> Option<Judged> {
        Some(Judged {
            bytes: self.bytes?,
            read_at: self.read_at.clone()?,
        })
    }

    pub(crate) fn has_damaged_lines(&self) -> bool {
        self.damaged_lines.is_some_and(|damaged| damaged > 0)
    }
}

/// The SQL of a job's close time, for a statement that reads `job`: the time of
/// its first transition to a status that is not open, and NULL while it is open.
pub(super) fn closed_at_sql() -> String {
    format!(
        "(SELECT MIN(at) FROM job_transition
          WHERE job_transition.job_id = job.id
            AND job_transition.to_status NOT IN {OPEN_STATUSES_SQL})"
    )
}

/// The SQL that turns the stored time `time`, a column or a parameter, into whole
/// milliseconds since the Unix epoch: 2440587.5 is the Julian day of 1970-01-01,
/// and a day has 86400000 milliseconds.
pub(crate) fn unix_ms_sql(time: &str) -> String {
    format!("CAST(ROUND((julianday({time}) - 2440587.5) * 86400000) AS INTEGER)")
}

/// The job `job`, IF the store has it.
pub(crate) fn job(conn: &Connection, job: &JobId) -> rusqlite::Result<Option<StoredJob>> {
    let closed_at = closed_at_sql();
    let closed_ms = unix_ms_sql("closed_at");
    conn.query_row(
        &format!(
            "SELECT session_id, created_at, closed_at, {closed_ms},
                    builder_model, builder_effort, builder_agent_id = 'main'
             FROM (SELECT session_id, created_at, builder_model, builder_effort,
                          builder_agent_id, {closed_at} AS closed_at
                   FROM job WHERE id = ?1)"
        ),
        [job.as_str()],
        |row| {
            Ok(StoredJob {
                session_id: row.get(0)?,
                created_at: row.get(1)?,
                closed_at: row.get(2)?,
                closed_ms: unsigned(row, 3)?,
                builder_model: row.get(4)?,
                builder_effort: row.get(5)?,
                is_main_loop_job: row.get(6)?,
            })
        },
    )
    .optional()
}

/// The runs of `job`, by `started_at`, then `agent_id`.
pub(crate) fn runs(conn: &Connection, job: &JobId) -> rusqlite::Result<Vec<StoredRun>> {
    let started_ms = unix_ms_sql("started_at");
    let stopped_ms = unix_ms_sql("stopped_at");
    let last_started_ms = unix_ms_sql("last_started_at");
    let tokens_read_ms = unix_ms_sql("tokens_read_at");
    let mut select = conn.prepare(&format!(
        "SELECT id, agent_id, parent_agent_id, depth, role, tag_job, agent_type, model_ran,
                effort_ran, brief, skills_opened, background,
                started_at, {started_ms},
                stopped_at, {stopped_ms},
                {last_started_ms},
                duration_ms, tool_uses, lines_added, lines_removed, final_message, transcript_path,
                tokens_input, tokens_output, tokens_cache_read, tokens_cache_creation,
                tokens_provisional, transcript_bytes, transcript_damaged_lines, tokens_read_at,
                {tokens_read_ms},
                cost_nanodollars, cost_unpriced_requests
         FROM sub_agent_run WHERE job_id = ?1
         ORDER BY started_at, agent_id"
    ))?;
    let runs = select.query_map([job.as_str()], |row| {
        Ok(StoredRun {
            id: row.get(0)?,
            agent_id: row.get(1)?,
            parent_agent_id: row.get(2)?,
            depth: row.get(3)?,
            role: row.get(4)?,
            tag_job: row.get(5)?,
            agent_type: row.get(6)?,
            model_ran: row.get(7)?,
            effort_ran: row.get(8)?,
            brief: row.get(9)?,
            skills_opened: row.get(10)?,
            background: row.get(11)?,
            started_at: row.get(12)?,
            started_ms: unsigned(row, 13)?,
            stopped_at: row.get(14)?,
            stopped_ms: unsigned(row, 15)?,
            last_started_ms: unsigned(row, 16)?,
            duration_ms: unsigned(row, 17)?,
            tool_uses: unsigned(row, 18)?,
            lines_added: unsigned(row, 19)?,
            lines_removed: unsigned(row, 20)?,
            final_message: row.get(21)?,
            transcript_path: row.get(22)?,
            total: total_from(row, 23)?,
        })
    })?;
    runs.collect()
}

/// The main session's stored figure for `job`. `None` = no row.
pub(crate) fn session_total(
    conn: &Connection,
    job: &JobId,
) -> rusqlite::Result<Option<StoredTotal>> {
    let tokens_read_ms = unix_ms_sql("tokens_read_at");
    conn.query_row(
        &format!(
            "SELECT tokens_input, tokens_output, tokens_cache_read, tokens_cache_creation,
                tokens_provisional, transcript_bytes, transcript_damaged_lines, tokens_read_at,
                {tokens_read_ms},
                cost_nanodollars, cost_unpriced_requests
         FROM session_tokens WHERE job_id = ?1"
        ),
        [job.as_str()],
        |row| total_from(row, 0),
    )
    .optional()
}

/// The eleven token columns that start at `first`: the four counts, the provisional
/// flag, the bytes, the damaged lines, the read time, that time in milliseconds, and
/// the two cost columns.
fn total_from(row: &Row<'_>, first: usize) -> rusqlite::Result<StoredTotal> {
    let counts = [
        unsigned(row, first)?,
        unsigned(row, first + 1)?,
        unsigned(row, first + 2)?,
        unsigned(row, first + 3)?,
    ];
    let is_provisional: bool = row.get(first + 4)?;
    let [input, output, cache_read, cache_creation] = counts;
    let counts = counts.iter().any(Option::is_some).then(|| TokenCounts {
        input: input.unwrap_or(0),
        output: output.unwrap_or(0),
        cache_read: cache_read.unwrap_or(0),
        cache_creation: cache_creation.unwrap_or(0),
    });
    let unpriced_requests = unsigned(row, first + 10)?.unwrap_or(0);
    let cost = unsigned(row, first + 9)?.map(|nanodollars| Cost {
        nanodollars,
        unpriced_requests,
    });
    Ok(StoredTotal {
        counts,
        cost,
        is_final: !is_provisional,
        bytes: unsigned(row, first + 5)?,
        damaged_lines: unsigned(row, first + 6)?,
        read_at: row.get(first + 7)?,
        read_ms: unsigned(row, first + 8)?,
    })
}
