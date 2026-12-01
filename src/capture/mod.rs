//! The cost of record of sub-agent runs: reads the transcripts of the runs that
//! `rex ingest` recorded, and finds the runs whose start never reached it.

mod error;
mod place;
mod price;
mod read;
mod recovery;
mod rows;
mod runs;
mod tags;
mod tokens;
mod transcripts;

use std::path::Path;
use std::time::SystemTime;

use crate::store::JobId;

pub use error::CaptureError;
pub use price::Cost;
pub(crate) use read::QUIET;
pub use read::job_runs;
pub(crate) use rows::remember_transcript as remember_main_transcript;
pub(crate) use rows::unix_ms_sql;
pub use runs::{JobRuns, MainFacts, Run, RunState};
pub use tokens::{Reading, RunActivity, SETTLE, Step, TokenCounts, TokenTotal, TotalCheck};
pub use transcripts::{TranscriptFacts, read_transcript};

/// Where Claude Code writes the transcript of `agent_id`, a sub-agent of
/// `session_id`, beside the session's main transcript: known before the run's
/// end names it, so a run whose end is lost is still read. `None` while the
/// session's main transcript is not known.
///
/// # Errors
/// The read of the session's main transcript from the store fails.
pub(crate) fn derived_transcript(
    conn: &rusqlite::Connection,
    session_id: &str,
    agent_id: &str,
) -> rusqlite::Result<Option<String>> {
    let Some(main) = place::main_transcript(conn, session_id)? else {
        return Ok(None);
    };
    let path = recovery::subagents_folder(std::path::Path::new(&main), session_id)
        .map(|folder| folder.join(recovery::transcript_name(agent_id)));
    Ok(path.and_then(|path| path.to_str().map(str::to_owned)))
}

/// `time` in milliseconds since the epoch, the unit of every time capture
/// compares: 0 for a time before the epoch, `u64::MAX` past its range.
pub(crate) fn millis_since_epoch(time: SystemTime) -> u64 {
    time.duration_since(SystemTime::UNIX_EPOCH)
        .map_or(0, |since| {
            u64::try_from(since.as_millis()).unwrap_or(u64::MAX)
        })
}

/// Reads the main session's transcript: the tokens of the requests in `[from, to)`,
/// and the model and effort of the `rex_job_open` call that opened the job.
/// Times are text of the store's form; `to` is `None` while the job is open. Returns
/// `Ok(None)` when there is no file.
///
/// # Errors
/// - [`CaptureError::ReadTranscript`] when the file exists and cannot be read.
pub fn read_main_transcript(
    path: &Path,
    job: &JobId,
    from: &str,
    to: Option<&str>,
) -> Result<Option<MainFacts>, CaptureError> {
    transcripts::read_main_transcript(path, Some(job), from, to)
}

/// The cost of the main loop's own requests of `session_id` in `[from, to)`, read
/// from its transcript at each call and never stored: a master's spend, which is
/// no job's. `None` when the session's transcript is not known or not there.
///
/// # Errors
/// - [`CaptureError::Store`] when the store fails.
/// - [`CaptureError::ReadTranscript`] when the file exists and cannot be read.
pub(crate) fn main_loop_cost(
    conn: &rusqlite::Connection,
    session_id: &str,
    from: &str,
    to: Option<&str>,
) -> Result<Option<Cost>, CaptureError> {
    let Some(main) = place::main_transcript(conn, session_id)? else {
        return Ok(None);
    };
    let facts = transcripts::read_main_transcript(Path::new(&main), None, from, to)?;
    Ok(facts.map(|facts| facts.cost))
}
