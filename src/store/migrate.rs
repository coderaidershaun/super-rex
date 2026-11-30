//! Moves a version 1 store to version 2 and a version 2 store to the newest record,
//! each in one transaction, and refuses any other version before it writes a byte.

use std::path::Path;

use rusqlite::{Connection, OpenFlags, OptionalExtension, Transaction, TransactionBehavior};

use super::{
    RECORD, RECORD_2, SCHEMA, SCHEMA_VERSION, Store, StoreError, StorePaths, configure,
    schema_version,
};

const MIGRATION: &str = include_str!("migrate.sql");

/// The line of the migration where the version 2 schema goes.
const SCHEMA_PLACE: &str = "-- rex:schema\n";

/// What `rex migrate` found and did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Migrated {
    /// The store was already at version 2; nothing was written.
    AlreadyCurrent,
    /// The store was at version 1 and now holds version 2, with this many jobs.
    FromVersionOne { jobs: u64 },
}

/// What moving a version 2 store to the newest record found and did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordMigrated {
    /// The store was at the newest record; nothing was written.
    AlreadyCurrent,
    /// The store is now at the newest record, and has this many jobs.
    Added { jobs: u64 },
}

/// The record a store holds: the `record_version` key of its `meta` table.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RecordVersion {
    /// A store that a rex from before the record made.
    None,
    One,
    Two,
}

impl RecordVersion {
    fn read(conn: &Connection, db: &Path) -> Result<RecordVersion, StoreError> {
        let found: Option<String> = conn
            .query_row(
                "SELECT value FROM meta WHERE key = 'record_version'",
                [],
                |row| row.get(0),
            )
            .optional()
            .map_err(StoreError::sqlite(db))?;
        match found.as_deref() {
            None => Ok(RecordVersion::None),
            Some("1") => Ok(RecordVersion::One),
            Some("2") => Ok(RecordVersion::Two),
            Some(found) => Err(StoreError::UnknownRecordVersion {
                db: db.to_path_buf(),
                found: found.to_owned(),
            }),
        }
    }
}

/// Moves the store at `db` to record version 2 in the transaction of `conn`:
/// each step it lacks, in order, and nothing when it has both. Every writer of
/// the schema calls this, so a new store and a moved one have the same tables.
///
/// The caller's transaction must roll back when this fails, or a step stays
/// half done.
///
/// # Errors
/// - [`StoreError::UnknownRecordVersion`] for a record version this rex does
///   not know, before anything is written.
/// - [`StoreError::RecordStep`] if SQLite refuses a step.
pub(crate) fn apply_record(conn: &Connection, db: &Path) -> Result<(), StoreError> {
    let steps: &[(u8, &str)] = match RecordVersion::read(conn, db)? {
        RecordVersion::None => &[(1, RECORD), (2, RECORD_2)],
        RecordVersion::One => &[(2, RECORD_2)],
        RecordVersion::Two => &[],
    };
    for (to, step) in steps {
        conn.execute_batch(step)
            .map_err(|refusal| StoreError::RecordStep {
                db: db.to_path_buf(),
                to: *to,
                reason: sqlite_reason(&refusal),
            })?;
    }
    Ok(())
}

/// SQLite's own words for `refusal`. The text of rusqlite also holds the whole
/// step, which would bury the reason in the one line a person reads.
fn sqlite_reason(refusal: &rusqlite::Error) -> String {
    match refusal {
        rusqlite::Error::SqlInputError { msg, .. } => msg.clone(),
        rusqlite::Error::SqliteFailure(_, Some(message)) => message.clone(),
        other => other.to_string(),
    }
}

/// Commits a migration and gives the count of jobs, unless a row of the store
/// names a row that is not there: then nothing is committed.
fn commit_checked(tx: Transaction<'_>, paths: &StorePaths) -> Result<u64, StoreError> {
    let broken: i64 = tx
        .query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
            row.get(0)
        })
        .map_err(StoreError::sqlite(&paths.db))?;
    if broken > 0 {
        // A reference that points nowhere must not be carried into the new
        // tables unseen; dropping the transaction keeps the store as it was.
        return Err(StoreError::BrokenReferences {
            db: paths.db.clone(),
            count: broken,
        });
    }
    let jobs: i64 = tx
        .query_row("SELECT COUNT(*) FROM job", [], |row| row.get(0))
        .map_err(StoreError::sqlite(&paths.db))?;
    tx.commit().map_err(StoreError::sqlite(&paths.db))?;
    Ok(u64::try_from(jobs).unwrap_or_default())
}

impl Store {
    /// The schema version of the store at `paths`, read without writing a byte:
    /// `None` when there is no `rex.db` yet.
    ///
    /// # Errors
    /// [`StoreError::Sqlite`] if the file cannot be read as a store.
    pub fn version_on_disk(paths: &StorePaths) -> Result<Option<i64>, StoreError> {
        if !paths.db.is_file() {
            return Ok(None);
        }
        let reader = Connection::open_with_flags(&paths.db, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(StoreError::sqlite(&paths.db))?;
        schema_version(&reader, paths).map(Some)
    }

    /// Writes a whole copy of the store at `paths` to `copy`, a file that must
    /// not exist yet, through SQLite, so pages still in the write-ahead log are
    /// in it too. The store itself is only read.
    ///
    /// # Errors
    /// [`StoreError::Sqlite`] if the copy cannot be made, for example when
    /// `copy` exists.
    pub fn back_up(paths: &StorePaths, copy: &Path) -> Result<(), StoreError> {
        let reader = Connection::open_with_flags(&paths.db, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(StoreError::sqlite(&paths.db))?;
        let target = copy.to_string_lossy();
        reader
            .execute("VACUUM INTO ?1", [target.as_ref()])
            .map_err(StoreError::sqlite(copy))?;
        Ok(())
    }

    /// Moves the store at `paths` to version 2. Safe to repeat: a store at
    /// version 2 is left as it is.
    ///
    /// # Errors
    /// - [`StoreError::NotFound`] if there is no `rex.db`.
    /// - [`StoreError::UnknownVersion`] for any version but 1 and 2, with
    ///   nothing written.
    /// - [`StoreError::BrokenReferences`] if a version 1 row names a row that
    ///   is not there; nothing is written.
    /// - [`StoreError::Sqlite`] or [`StoreError::RecordStep`] if a step fails;
    ///   the transaction is rolled back and the store stays at version 1.
    pub fn migrate(paths: &StorePaths) -> Result<Migrated, StoreError> {
        super::check_file_exists(paths)?;
        // Read-only first, so a store of an unknown version is never written.
        let reader = Connection::open_with_flags(&paths.db, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(StoreError::sqlite(&paths.db))?;
        match schema_version(&reader, paths)? {
            SCHEMA_VERSION => return Ok(Migrated::AlreadyCurrent),
            1 => {}
            found => {
                return Err(StoreError::UnknownVersion {
                    db: paths.db.clone(),
                    found,
                });
            }
        }
        drop(reader);

        let mut conn = Connection::open(&paths.db).map_err(StoreError::sqlite(&paths.db))?;
        configure(&conn, paths)?;
        // Both settings belong to the connection and take effect only outside a
        // transaction. With them, a renamed table keeps the references of the
        // others pointing at its old name, which the new table then takes.
        conn.execute_batch("PRAGMA foreign_keys = OFF; PRAGMA legacy_alter_table = ON;")
            .map_err(StoreError::sqlite(&paths.db))?;
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(StoreError::sqlite(&paths.db))?;
        // Read again under the write lock, so two runs at once migrate once.
        if schema_version(&tx, paths)? == SCHEMA_VERSION {
            return Ok(Migrated::AlreadyCurrent);
        }
        tx.execute_batch(&MIGRATION.replace(SCHEMA_PLACE, SCHEMA))
            .map_err(StoreError::sqlite(&paths.db))?;
        apply_record(&tx, &paths.db)?;
        let jobs = commit_checked(tx, paths)?;
        conn.execute_batch("PRAGMA legacy_alter_table = OFF; PRAGMA foreign_keys = ON;")
            .map_err(StoreError::sqlite(&paths.db))?;
        Ok(Migrated::FromVersionOne { jobs })
    }

    /// Moves the version 2 store at `paths` to the newest record in one
    /// transaction. A store that is there already is only read.
    ///
    /// # Errors
    /// - [`StoreError::NotFound`] if there is no `rex.db`.
    /// - [`StoreError::UnknownVersion`] for any version but 2, and
    ///   [`StoreError::UnknownRecordVersion`] for a record this rex does not
    ///   know, with nothing written.
    /// - [`StoreError::BrokenReferences`] if a row names a row that is not
    ///   there, and [`StoreError::RecordStep`] if SQLite refuses a step; the
    ///   transaction is rolled back and the store stays as it was.
    /// - [`StoreError::Sqlite`] if the store cannot be read or written.
    pub fn migrate_record(paths: &StorePaths) -> Result<RecordMigrated, StoreError> {
        super::check_file_exists(paths)?;
        let reader = Connection::open_with_flags(&paths.db, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(StoreError::sqlite(&paths.db))?;
        let found = schema_version(&reader, paths)?;
        if found != SCHEMA_VERSION {
            return Err(StoreError::UnknownVersion {
                db: paths.db.clone(),
                found,
            });
        }
        if RecordVersion::read(&reader, &paths.db)? == RecordVersion::Two {
            return Ok(RecordMigrated::AlreadyCurrent);
        }
        drop(reader);

        let mut conn = Connection::open(&paths.db).map_err(StoreError::sqlite(&paths.db))?;
        configure(&conn, paths)?;
        let tx = conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(StoreError::sqlite(&paths.db))?;
        // Read again under the write lock, so two runs at once move the store once.
        if RecordVersion::read(&tx, &paths.db)? == RecordVersion::Two {
            return Ok(RecordMigrated::AlreadyCurrent);
        }
        // With the checks put off to the end, a row that names a row that is
        // not there is copied and then counted, so the refusal can say how many.
        // The setting ends with the transaction.
        tx.execute_batch("PRAGMA defer_foreign_keys = ON;")
            .map_err(StoreError::sqlite(&paths.db))?;
        apply_record(&tx, &paths.db)?;
        let jobs = commit_checked(tx, paths)?;
        Ok(RecordMigrated::Added { jobs })
    }
}
