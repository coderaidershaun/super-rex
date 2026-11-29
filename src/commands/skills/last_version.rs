//! `rex skills last-version`: the newest version of a skill library that any job
//! recorded, for a job that opens while that library does not answer.

use std::path::Path;

use rusqlite::{Connection, OptionalExtension};

use crate::commands::stdout::print_to_stdout;
use crate::store::{Store, StoreError, StorePaths};

use super::SkillsError;

/// Prints the three lines for `library`, `none` where no job recorded a version.
///
/// # Errors
/// - [`SkillsError::Store`] if the repo has no store, or it cannot be read.
/// - [`SkillsError::Rex`] if the output cannot be written.
pub(super) fn run(cwd: &Path, library: &str) -> Result<(), SkillsError> {
    let paths = StorePaths::discover(cwd)?;
    let store = Store::open(&paths)?;
    let newest = newest_version(store.conn(), library).map_err(StoreError::from)?;
    let (version, job) = newest.unwrap_or_else(|| ("none".to_owned(), "none".to_owned()));
    print_to_stdout(&format!(
        "library={library}\nversion={version}\njob={job}\n"
    ))?;
    Ok(())
}

/// The version and job of the newest row with a version. A store that rex of
/// an older version made has no record tables yet, and so no version.
fn newest_version(conn: &Connection, library: &str) -> rusqlite::Result<Option<(String, String)>> {
    let has_record: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM meta WHERE key = 'record_version')",
        [],
        |row| row.get(0),
    )?;
    if !has_record {
        return Ok(None);
    }
    conn.query_row(
        "SELECT version, job_id FROM job_library
         WHERE library = ?1 AND version IS NOT NULL
         ORDER BY at DESC, rowid DESC LIMIT 1",
        [library],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )
    .optional()
}
