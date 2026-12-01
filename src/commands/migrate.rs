//! `rex migrate`: moves the repo's store to the version and the record this rex
//! writes, once, and refuses a store of a version or a record it does not know.

use std::path::Path;

use super::stdout::print_line_to_stdout;
use crate::error::{CommandError, FailureClass, RexError};
use crate::store::{Migrated, RecordMigrated, Store, StoreError, StorePaths};

/// Move the store to the current version. Safe to run twice.
#[derive(clap::Args, Debug)]
#[command(
    after_help = "Prints `store=v2 migrated=yes jobs=<n>` after a migration, or `store=v2 migrated=no` when there was nothing to do. A version 1 store moves to version 2; a version 2 store at an older record of skill libraries, searches and choices moves to the newest record, and keeps version 2. A store of any other version, of a record this rex does not know, or with a row that names a row that is not there is refused with exit 2, and nothing is written."
)]
pub struct MigrateOptions {}

#[derive(thiserror::Error, Debug)]
pub enum MigrateError {
    #[error(transparent)]
    Store(#[from] StoreError),
    #[error(transparent)]
    Rex(#[from] RexError),
}

impl CommandError for MigrateError {
    fn failure_class(&self) -> FailureClass {
        match self {
            MigrateError::Store(error) => error.failure_class(),
            MigrateError::Rex(error) => error.failure_class(),
        }
    }

    fn exit_code(&self) -> u8 {
        match self {
            MigrateError::Store(error) => error.exit_code(),
            MigrateError::Rex(error) => error.exit_code(),
        }
    }

    fn is_bare_line(&self) -> bool {
        match self {
            MigrateError::Store(error) => error.is_bare_line(),
            MigrateError::Rex(error) => error.is_bare_line(),
        }
    }
}

/// # Errors
/// - [`StoreError::NotFound`] if the repo has no store.
/// - [`StoreError::UnknownVersion`], [`StoreError::UnknownRecordVersion`] or
///   [`StoreError::BrokenReferences`] for a store this rex will not migrate,
///   with nothing written.
/// - [`StoreError::RecordStep`] or [`StoreError::Sqlite`] if the migration
///   fails; it is rolled back.
pub fn run(cwd: &Path, _options: MigrateOptions) -> Result<(), MigrateError> {
    let paths = StorePaths::discover(cwd)?;
    let migrated = match Store::migrate(&paths)? {
        Migrated::FromVersionOne { jobs } => Some(jobs),
        Migrated::AlreadyCurrent => match Store::migrate_record(&paths)? {
            RecordMigrated::Added { jobs } => Some(jobs),
            RecordMigrated::AlreadyCurrent => None,
        },
    };
    let line = match migrated {
        Some(jobs) => format!("store=v2 migrated=yes jobs={jobs}"),
        None => "store=v2 migrated=no".to_owned(),
    };
    print_line_to_stdout(&line)?;
    Ok(())
}
