//! The record tables reach a new store with no version bump, and a store that has
//! them is left as it is.

use std::fs;

use rusqlite::Connection;

use super_rex::store::{Store, StorePaths};

use super::support::{RECORD_TABLES, base_store_with_rows, record_version, table_names};
use crate::store_jobs::fixture::{rex, stdout_of};

#[test]
fn a_new_store_has_the_record_tables_and_the_record_version() {
    let temp = tempfile::tempdir().unwrap();
    fs::create_dir(temp.path().join(".git")).unwrap();
    drop(Store::create(&StorePaths::locate(temp.path()).unwrap()).unwrap());

    let conn = Connection::open(temp.path().join(".rex/rex.db")).unwrap();
    let tables = table_names(&conn);
    for table in RECORD_TABLES.into_iter().chain(["plan_file"]) {
        assert!(tables.contains(&table.to_owned()), "{table} in {tables:?}");
    }
    assert_eq!(record_version(&conn), Some("2".to_owned()));
    let version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 2, "the store version does not change");
}

#[test]
fn a_store_that_has_the_record_is_left_byte_for_byte() {
    let world = base_store_with_rows();
    stdout_of(&mut rex(&world.repo, &["migrate"]));
    let before = fs::read(&world.db).unwrap();

    assert_eq!(
        stdout_of(&mut rex(&world.repo, &["migrate"])),
        "store=v2 migrated=no\n"
    );

    assert_eq!(fs::read(&world.db).unwrap(), before);
    // A read-only open of a store in WAL mode makes SQLite's index file and an
    // empty log beside it, as an older rex does; neither holds a change.
    let log = world.repo.join(".rex/rex.db-wal");
    if log.exists() {
        assert_eq!(fs::metadata(&log).unwrap().len(), 0, "nothing was logged");
    }
}
