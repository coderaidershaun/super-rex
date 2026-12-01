//! The runs of one job as they stand at one moment. Files are read outside any
//! transaction, and what changed is stored in one short write, so the write lock is
//! never held while a transcript is parsed.

mod changes;
mod files;
mod result;
mod session;
mod state;

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use rusqlite::Connection;

use super::error::CaptureError;
use super::millis_since_epoch;
use super::place::main_transcript;
use super::price::Cost;
use super::recovery;
use super::rows::{self, StoredJob, StoredTotal};
use super::runs::JobRuns;
use super::tokens::TokenCounts;
use crate::store::{JobId, Store, StoreError};
use files::Need;
pub(crate) use state::QUIET;

/// Finds runs that left no event, reads transcripts, stores totals, and
/// returns the runs of one job as they stand at `now`. A transcript,
/// metadata file or folder that cannot be read counts as absent and sets
/// [`JobRuns::is_incomplete`].
///
/// # Errors
/// - [`CaptureError::Store`] when the store fails, and with
///   [`StoreError::JobNotFound`] for a job not in the store.
pub fn job_runs(store: &mut Store, job: &JobId, now: SystemTime) -> Result<JobRuns, CaptureError> {
    let stored_job = rows::job(store.conn(), job)?.ok_or_else(|| StoreError::JobNotFound {
        job: job.to_string(),
        store: store.paths().dir.clone(),
    })?;
    let subagents = main_transcript(store.conn(), &stored_job.session_id)?
        .and_then(|main| recovery::subagents_folder(Path::new(&main), &stored_job.session_id));
    let mut read = Read {
        job,
        stored_job: &stored_job,
        subagents,
        now,
        now_ms: millis_since_epoch(now),
        has_unreadable_file: false,
    };
    let mut runs = rows::runs(store.conn(), job)?;
    let session = read.session_total(store.conn())?;
    // A job that a sub-agent builds has no stored figure of the main session, which
    // for another job is final only after a read that followed its close. So with no
    // run, nothing shows that such a read looked for the runs that left no event.
    let may_have_lost_every_run = runs.is_empty() && !stored_job.is_main_loop_job;
    let is_all_final = !may_have_lost_every_run
        && runs.iter().all(|run| run.total.is_final)
        && session.as_ref().is_some_and(|session| session.is_final);
    if is_all_final {
        let files = read.observe(&runs, Need::State);
        let standing = read.standing(&runs, &files);
        return read.result(store.conn(), &runs, standing);
    }

    let recovery = recovery::recover(store, &stored_job.session_id)?;
    read.has_unreadable_file |= recovery.has_unreadable_file;
    if recovery.added > 0 {
        runs = rows::runs(store.conn(), job)?;
    }
    let files = read.observe(&runs, Need::LaterSources);
    let standing = read.standing(&runs, &files);
    let mut changes = read.run_changes(&runs, &files, &standing.states);
    changes.session = read.session_change(store.conn(), session.as_ref())?;
    if !changes.is_empty() {
        store.write(|tx| changes.apply(tx, job.as_str()))?;
    }
    let runs = rows::runs(store.conn(), job)?;
    read.result(store.conn(), &runs, standing)
}

/// One call of `job_runs`: the job, the moment of the read, and whether a file of
/// the job could not be read at this read.
struct Read<'a> {
    job: &'a JobId,
    stored_job: &'a StoredJob,
    /// Where the session's sub-agents write their transcripts, for a run whose
    /// row names none because its start reached the store before the session's
    /// main transcript was known.
    subagents: Option<PathBuf>,
    now: SystemTime,
    now_ms: u64,
    has_unreadable_file: bool,
}

impl Read<'_> {
    fn closed_at(&self) -> Option<SystemTime> {
        self.stored_job
            .closed_ms
            .map(|ms| SystemTime::UNIX_EPOCH + Duration::from_millis(ms))
    }

    /// The main session's stored figure for the job. A job that a sub-agent builds
    /// has a figure of nothing, whatever an older read stored for it, and that figure
    /// is final once the job closes, so that a read of an open job still recovers runs.
    fn session_total(&self, conn: &Connection) -> Result<Option<StoredTotal>, CaptureError> {
        if !self.stored_job.is_main_loop_job {
            return Ok(Some(StoredTotal {
                counts: Some(TokenCounts::default()),
                cost: Some(Cost::default()),
                is_final: self.stored_job.closed_at.is_some(),
                bytes: None,
                damaged_lines: None,
                read_at: None,
                read_ms: None,
            }));
        }
        Ok(rows::session_total(conn, self.job)?)
    }
}
