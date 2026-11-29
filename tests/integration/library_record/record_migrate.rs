//! The record tables reach every version 2 store with no version bump, through
//! `rex init` and `rex migrate`, with every old row kept and a current store unchanged.

use std::fs;

use rusqlite::Connection;
use rusqlite::types::Value as Cell;

use super_rex::store::{Store, StorePaths};

use super::support::{
    RECORD_TABLES, base_store_with_rows, record_version, repo_with_sql, rows_of_every_table,
    schema_of, table_names,
};
use crate::store_jobs::fixture::{rex, stdout_of};

const VERSION_ONE: &str = include_str!("../../fixtures/store/v1.sql");

#[test]
fn a_new_store_has_the_record_tables_and_the_record_version() {
    let temp = tempfile::tempdir().unwrap();
    fs::create_dir(temp.path().join(".git")).unwrap();
    drop(Store::create(&StorePaths::locate(temp.path()).unwrap()).unwrap());

    let conn = Connection::open(temp.path().join(".rex/rex.db")).unwrap();
    let tables = table_names(&conn);
    for table in RECORD_TABLES {
        assert!(tables.contains(&table.to_owned()), "{table} in {tables:?}");
    }
    assert_eq!(record_version(&conn), Some("1".to_owned()));
    let version: i64 = conn
        .pragma_query_value(None, "user_version", |row| row.get(0))
        .unwrap();
    assert_eq!(version, 2, "the store version does not change");
}

// The tables are added to stores that rex of the base wrote, so a migration
// that lost or changed one old row would damage a record nobody can rebuild.
#[test]
fn migrate_adds_the_record_to_a_base_store_and_keeps_every_old_row() {
    let world = base_store_with_rows();
    let conn = Connection::open(&world.db).unwrap();
    let old_tables = table_names(&conn);
    let before = rows_of_every_table(&conn);
    drop(conn);
    assert!(
        before.values().map(Vec::len).sum::<usize>() > 10,
        "the base store holds rows: {before:?}"
    );

    assert_eq!(
        stdout_of(&mut rex(&world.repo, &["migrate"])),
        "store=v2 migrated=yes jobs=1\n"
    );

    let conn = Connection::open(&world.db).unwrap();
    let after = rows_of_every_table(&conn);
    let mut after_old = after.clone();
    let meta = after_old.get_mut("meta").unwrap();
    let marker = vec![Cell::Text("record_version".into()), Cell::Text("1".into())];
    let marker_at = meta.iter().position(|row| *row == marker).unwrap();
    meta.remove(marker_at);
    for table in &old_tables {
        assert_eq!(
            after_old[table].len(),
            before[table].len(),
            "row count of {table}"
        );
        assert_eq!(after_old[table], before[table], "rows of {table}");
    }
    for table in RECORD_TABLES {
        assert_eq!(after[table].len(), 0, "{table} is new and empty");
    }
    assert_eq!(record_version(&conn), Some("1".to_owned()));
    drop(conn);

    assert_eq!(
        stdout_of(&mut rex(&world.repo, &["migrate"])),
        "store=v2 migrated=no\n"
    );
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
    // empty log beside it, as rex of the base does; neither holds a change.
    let log = world.repo.join(".rex/rex.db-wal");
    if log.exists() {
        assert_eq!(fs::metadata(&log).unwrap().len(), 0, "nothing was logged");
    }
}

#[test]
fn a_version_one_store_migrates_to_a_store_with_the_record() {
    let (temp, db) = repo_with_sql(VERSION_ONE);

    assert_eq!(
        stdout_of(&mut rex(temp.path(), &["migrate"])),
        "store=v2 migrated=yes jobs=2\n"
    );

    let conn = Connection::open(&db).unwrap();
    let tables = table_names(&conn);
    for table in RECORD_TABLES {
        assert!(tables.contains(&table.to_owned()), "{table} in {tables:?}");
    }
    assert_eq!(record_version(&conn), Some("1".to_owned()));
}

// The base store this file starts from must be the base schema exactly, or the
// test above would prove nothing about stores that rex of the base wrote.
#[test]
fn the_base_store_of_these_tests_has_the_base_schema() {
    let world = base_store_with_rows();
    let conn = Connection::open(&world.db).unwrap();
    let base = Connection::open_in_memory().unwrap();
    base.execute_batch(include_str!("../../../src/store/schema.sql"))
        .unwrap();

    assert_eq!(schema_of(&conn), schema_of(&base));
    assert_eq!(record_version(&conn), None);
}
