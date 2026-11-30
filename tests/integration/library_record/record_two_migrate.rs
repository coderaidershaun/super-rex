//! `rex migrate` moves a store to record version 2 with every row of every table
//! kept, changes nothing on a second run, and leaves the store as it was when a step fails.

use std::collections::BTreeMap;
use std::path::Path;

use rusqlite::Connection;
use super_rex::store::{Store, StoreError, StorePaths};

use super::record_ingest::{OPEN_STREAM, shared_batch};
use super::support::{
    World, at_record_version, base_store_with_rows, broken_references, columns_of_every_table,
    record_version, repo_with_sql, rows_by_columns, rows_of_every_table, schema_of, table_names,
};
use crate::store_jobs::fixture::{rex, stderr_of, stdout_of};

/// The store of rex 0.7 with two jobs, as SQL.
const VERSION_ONE: &str = include_str!("../../fixtures/store/v1.sql");

/// The tables that record version 2 rebuilds, changes or adds.
const CHANGED_TABLES: [&str; 4] = ["decision", "manifest", "skill_open", "plan_file"];

/// The columns that record version 2 adds to tables that hold rows already.
const NEW_COLUMNS: [(&str, &str); 5] = [
    ("decision", "candidate_id"),
    ("decision", "declared_by"),
    ("manifest", "library"),
    ("skill_open", "library"),
    ("skill_open", "changed"),
];

fn count(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |row| row.get(0)).unwrap()
}

/// How many rows of `table` hold each value of `column`.
fn rows_of_each_value(conn: &Connection, table: &str, column: &str) -> BTreeMap<String, i64> {
    let mut statement = conn
        .prepare(&format!(
            "SELECT {column}, COUNT(*) FROM {table} GROUP BY {column}"
        ))
        .unwrap();
    statement
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

// The step rebuilds two tables of a person's store. A row that it lost or
// changed could not be made again, so the whole store is compared.
#[test]
fn record_two_keeps_every_row_of_every_table() {
    let world = World::at_record_one();
    let conn = world.conn();
    let columns = columns_of_every_table(&conn);
    let before = rows_by_columns(&conn, &columns);
    for (table, rows) in &before {
        assert!(!rows.is_empty(), "{table} holds a row before the step");
    }
    assert_eq!(record_version(&conn), Some("1".to_owned()));
    drop(conn);

    assert_eq!(
        stdout_of(&mut rex(&world.repo, &["migrate"])),
        "store=v2 migrated=yes jobs=2\n"
    );

    let conn = world.conn();
    assert_eq!(record_version(&conn), Some("2".to_owned()));
    let expected = at_record_version(&before, "2");
    let after = rows_by_columns(&conn, &columns);
    for (table, rows) in &expected {
        assert_eq!(&after[table], rows, "rows of {table}");
    }
    for (table, column) in NEW_COLUMNS {
        let filled = count(
            &conn,
            &format!("SELECT COUNT(*) FROM {table} WHERE {column} IS NOT NULL"),
        );
        assert_eq!(filled, 0, "{table}.{column} of an old row");
    }
    let mut tables: Vec<String> = columns.keys().cloned().collect();
    tables.push("plan_file".to_owned());
    tables.sort_unstable();
    assert_eq!(table_names(&conn), tables);
    assert_eq!(count(&conn, "SELECT COUNT(*) FROM plan_file"), 0);
    assert_eq!(broken_references(&conn), 0);
    assert_eq!(
        schema_of(&conn),
        schema_of(&World::new().conn()),
        "a moved store has the schema of a new one"
    );
}

#[test]
fn a_second_migrate_prints_migrated_no_and_leaves_the_store_byte_equal() {
    let world = World::at_record_one();
    assert_eq!(
        stdout_of(&mut rex(&world.repo, &["migrate"])),
        "store=v2 migrated=yes jobs=2\n"
    );
    let before = world.store_bytes();

    assert_eq!(
        stdout_of(&mut rex(&world.repo, &["migrate"])),
        "store=v2 migrated=no\n"
    );

    assert_eq!(world.store_bytes(), before);
}

// The step copies decision and manifest into tables with longer lists of
// allowed values. A value of the old list that the new list lacked would stop
// the step on a real store, so the store holds a row of each one.
#[test]
fn every_value_of_each_changed_check_list_survives_the_rebuild() {
    let world = World::at_record_one();
    let conn = world.conn();
    let lists = [
        (
            "decision",
            "source",
            vec!["decision-agent", "override", "plan", "rule"],
        ),
        (
            "manifest",
            "source",
            vec!["main", "plugin", "user", "worktree"],
        ),
        ("skill_open", "how", vec!["attached", "rex_skill"]),
    ];
    let mut before = Vec::new();
    for (table, column, values) in &lists {
        let rows = rows_of_each_value(&conn, table, column);
        assert_eq!(rows.keys().collect::<Vec<_>>(), *values, "{table}.{column}");
        before.push(rows);
    }
    // The step drops both tables, which is safe only while no row of another
    // table can point at one of their rows.
    for table in table_names(&conn) {
        let pointed_at = count(
            &conn,
            &format!(
                "SELECT COUNT(*) FROM pragma_foreign_key_list('{table}')
                 WHERE \"table\" IN ('decision', 'manifest')"
            ),
        );
        assert_eq!(pointed_at, 0, "{table} refers to a rebuilt table");
    }
    drop(conn);

    stdout_of(&mut rex(&world.repo, &["migrate"]));

    let conn = world.conn();
    assert_eq!(record_version(&conn), Some("2".to_owned()));
    for ((table, column, _), rows) in lists.iter().zip(&before) {
        assert_eq!(
            &rows_of_each_value(&conn, table, column),
            rows,
            "{table}.{column}"
        );
    }
}

fn table_sql(conn: &Connection, table: &str) -> String {
    conn.query_row(
        "SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = ?1",
        [table],
        |row| row.get(0),
    )
    .unwrap()
}

/// `rex migrate` in `repo` moves its store of two jobs to record version 2 in
/// one run, to the tables a new store has, and a second run has nothing to do.
fn reaches_record_two_in_one_run(repo: &Path, db: &Path) {
    assert_eq!(
        stdout_of(&mut rex(repo, &["migrate"])),
        "store=v2 migrated=yes jobs=2\n"
    );

    let conn = Connection::open(db).unwrap();
    assert_eq!(record_version(&conn), Some("2".to_owned()));
    assert_eq!(broken_references(&conn), 0);
    let new = World::new();
    for table in CHANGED_TABLES {
        assert_eq!(
            table_sql(&conn, table),
            table_sql(&new.conn(), table),
            "{table}"
        );
    }
    assert_eq!(
        stdout_of(&mut rex(repo, &["migrate"])),
        "store=v2 migrated=no\n"
    );
}

// A person may come to this rex from any older one, and runs rex migrate once.
#[test]
fn a_store_with_no_record_and_a_store_at_record_one_reach_record_two_in_one_run() {
    let (version_one, db) = repo_with_sql(VERSION_ONE);
    reaches_record_two_in_one_run(version_one.path(), &db);

    let no_record = base_store_with_rows();
    let conn = no_record.conn();
    assert_eq!(record_version(&conn), None);
    let columns = columns_of_every_table(&conn);
    let before = rows_by_columns(&conn, &columns);
    drop(conn);
    reaches_record_two_in_one_run(&no_record.repo, &no_record.db);
    let conn = no_record.conn();
    let after = rows_by_columns(&conn, &columns);
    for (table, rows) in &at_record_version(&before, "2") {
        assert_eq!(&after[table], rows, "rows of {table}");
    }
    assert_eq!(schema_of(&conn), schema_of(&World::new().conn()));

    let record_one = World::at_record_one();
    reaches_record_two_in_one_run(&record_one.repo, &record_one.db);
}

// `rex init` opens the store through this call, so it must bring an older
// store to the same record as `rex migrate` does, and lose nothing.
#[test]
fn making_the_store_again_moves_a_record_one_store_to_record_two() {
    let world = World::at_record_one();
    let conn = world.conn();
    let columns = columns_of_every_table(&conn);
    let before = rows_by_columns(&conn, &columns);
    drop(conn);

    drop(Store::create(&StorePaths::locate(&world.repo).unwrap()).unwrap());

    let conn = world.conn();
    let after = rows_by_columns(&conn, &columns);
    for (table, rows) in &at_record_version(&before, "2") {
        assert_eq!(&after[table], rows, "rows of {table}");
    }
    assert_eq!(schema_of(&conn), schema_of(&World::new().conn()));
}

/// Adds a decision of a job that is not in the store, as only a writer with
/// the foreign keys off could.
pub fn add_a_decision_of_no_job(world: &World) {
    world
        .conn()
        .execute_batch(
            "PRAGMA foreign_keys = OFF;
             INSERT INTO decision (assignment_id, job_id, subject, item, value, source, reason, at)
             VALUES ('sha256:d9', '0g9rec0009', 'task:T1', 'skill', 'rex-code-tdd', 'rule',
                     'rule: writes_code=true', '2026-11-22T10:00:00.000Z');",
        )
        .unwrap();
    world.settle();
}

// A step that stops half way must not leave a person's store between two
// records: every byte stays, and one line says what to do.
#[test]
fn a_failed_record_step_leaves_record_one_byte_equal_and_prints_one_line() {
    let world = World::at_record_one();
    add_a_decision_of_no_job(&world);
    let rows = rows_of_every_table(&world.conn());
    let before = world.store_bytes();

    let stderr = stderr_of(&mut rex(&world.repo, &["migrate"]), 2);

    assert_eq!(
        stderr,
        format!(
            "migrate refused: 1 rows of {} name a row that is not there, so nothing was changed; restore the store from a backup or remove those rows\n",
            world.db.display()
        )
    );
    assert_eq!(world.store_bytes(), before);
    let conn = world.conn();
    assert_eq!(record_version(&conn), Some("1".to_owned()));
    assert_eq!(rows_of_every_table(&conn), rows);
}

#[test]
fn a_record_step_that_sqlite_refuses_names_the_store_the_step_and_the_reason() {
    let world = World::at_record_one();
    world
        .conn()
        .execute_batch("CREATE TABLE decision_record_2 (note TEXT);")
        .unwrap();
    world.settle();
    let before = world.store_bytes();

    let stderr = stderr_of(&mut rex(&world.repo, &["migrate"]), 2);

    assert_eq!(
        stderr,
        format!(
            "error: the step to record version 2 failed on {}: table decision_record_2 already exists, so nothing was changed; run rex migrate, which counts the rows that name a row that is not there; if it prints this line too, report it with the reason\n",
            world.db.display()
        )
    );
    assert_eq!(world.store_bytes(), before);
    assert_eq!(record_version(&world.conn()), Some("1".to_owned()));
}

// A record that a newer rex wrote may hold tables this rex would damage, so
// each command that can change the schema refuses it before it writes.
#[test]
fn a_record_version_this_rex_does_not_know_is_refused_before_any_write() {
    let world = World::at_record_one();
    world
        .conn()
        .execute(
            "UPDATE meta SET value = '3' WHERE key = 'record_version'",
            [],
        )
        .unwrap();
    world.settle();
    let before = world.store_bytes();
    let line = format!(
        "error: {} has record version 3, but this rex knows record versions 1 and 2, so nothing was changed; install a newer rex\n",
        world.db.display()
    );

    assert_eq!(stderr_of(&mut rex(&world.repo, &["migrate"]), 2), line);
    assert_eq!(
        stderr_of(
            rex(&world.repo, &["ingest"]).write_stdin(shared_batch(OPEN_STREAM).to_string()),
            2
        ),
        line
    );
    let made = Store::create(&StorePaths::locate(&world.repo).unwrap());
    assert!(
        matches!(&made, Err(StoreError::UnknownRecordVersion { found, .. }) if found == "3"),
        "{made:?}"
    );

    assert_eq!(world.store_bytes(), before);
}
