//! What the record tests share: repos whose stores are as an older rex left them,
//! with a row in every table, and reads of a store that compare it whole.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::PathBuf;

use rusqlite::Connection;
use rusqlite::types::Value as Cell;
use super_rex::store::{Store, StorePaths};

use crate::store_jobs::fixture::storage_on;

/// The tables that `record_version` 1 adds.
pub const RECORD_TABLES: [&str; 7] = [
    "job_library",
    "search_call",
    "search_library",
    "search_request",
    "search_evidence",
    "search_candidate",
    "search_dropped",
];

/// The job of the shared example batch.
pub const JOB: &str = "0gaq820001";

const SCHEMA: &str = include_str!("../../../src/store/schema.sql");
const RECORD_ONE: &str = include_str!("../../../src/store/record.sql");
const BASE_ROWS: &str = include_str!("../../fixtures/store/base-rows.sql");
const RECORD_ONE_ROWS: &str = include_str!("../../fixtures/store/record-1-rows.sql");

/// A temp repo with storage on and its store.
pub struct World {
    _temp: tempfile::TempDir,
    pub repo: PathBuf,
    pub db: PathBuf,
}

impl World {
    /// A repo whose store this rex made, so it has the whole record.
    pub fn new() -> World {
        let world = World::without_store();
        drop(Store::create(&StorePaths::locate(&world.repo).unwrap()).unwrap());
        world
    }

    /// A repo whose store is at record version 1 with a row in every table.
    pub fn at_record_one() -> World {
        World::from_sql(&[SCHEMA, RECORD_ONE, BASE_ROWS, RECORD_ONE_ROWS])
    }

    fn without_store() -> World {
        let temp = tempfile::tempdir().unwrap();
        let repo = temp.path().canonicalize().unwrap();
        fs::create_dir(repo.join(".git")).unwrap();
        let paths = StorePaths::locate(&repo).unwrap();
        fs::create_dir_all(&paths.orchestrators).unwrap();
        storage_on(&repo);
        World {
            _temp: temp,
            db: paths.db,
            repo,
        }
    }

    /// A store made by `scripts` in order, with the settings rex gives a
    /// store and a writer, so a row that breaks a rule of the schema fails here.
    fn from_sql(scripts: &[&str]) -> World {
        let world = World::without_store();
        let conn = world.conn();
        conn.execute_batch(
            "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA recursive_triggers = ON;",
        )
        .unwrap();
        for script in scripts {
            conn.execute_batch(script).unwrap();
        }
        drop(conn);
        world.settle();
        world
    }

    pub fn conn(&self) -> Connection {
        Connection::open(&self.db).unwrap()
    }

    /// Moves every page that waits in the log into `rex.db`, so the bytes of
    /// that one file are the whole store.
    pub fn settle(&self) {
        self.conn()
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .unwrap();
    }

    /// The bytes of `rex.db`, which are the whole store only while nothing
    /// waits in the log beside it.
    pub fn store_bytes(&self) -> Vec<u8> {
        let log = self.db.with_extension("db-wal");
        if log.exists() {
            assert_eq!(fs::metadata(&log).unwrap().len(), 0, "the log is empty");
        }
        fs::read(&self.db).unwrap()
    }
}

/// A version 2 store as a rex from before the record tables left it: no record
/// tables, and a row in every other table.
pub fn base_store_with_rows() -> World {
    World::from_sql(&[SCHEMA, BASE_ROWS])
}

/// A Git repo with a `.rex/rex.db` made by `sql`, and the path of that file.
pub fn repo_with_sql(sql: &str) -> (tempfile::TempDir, PathBuf) {
    let temp = tempfile::tempdir().unwrap();
    fs::create_dir(temp.path().join(".git")).unwrap();
    fs::create_dir(temp.path().join(".rex")).unwrap();
    let db = temp.path().join(".rex/rex.db");
    Connection::open(&db).unwrap().execute_batch(sql).unwrap();
    (temp, db)
}

pub fn table_names(conn: &Connection) -> Vec<String> {
    let mut statement = conn
        .prepare(
            "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
             ORDER BY name",
        )
        .unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

pub fn record_version(conn: &Connection) -> Option<String> {
    conn.query_row(
        "SELECT value FROM meta WHERE key = 'record_version'",
        [],
        |row| row.get(0),
    )
    .ok()
}

/// Every row of every table, each cell as SQLite holds it, in rowid order.
pub fn rows_of_every_table(conn: &Connection) -> BTreeMap<String, Vec<Vec<Cell>>> {
    let mut all = BTreeMap::new();
    for table in table_names(conn) {
        let mut statement = conn
            .prepare(&format!("SELECT * FROM {table} ORDER BY rowid"))
            .unwrap();
        let width = statement.column_count();
        let rows: Vec<Vec<Cell>> = statement
            .query_map([], |row| (0..width).map(|index| row.get(index)).collect())
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        all.insert(table, rows);
    }
    all
}

/// Each table, index and trigger with its SQL.
pub fn schema_of(conn: &Connection) -> BTreeSet<(String, String, Option<String>)> {
    let mut statement = conn
        .prepare("SELECT type, name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'")
        .unwrap();
    statement
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

/// The column names of each table, in the order of the table.
pub fn columns_of_every_table(conn: &Connection) -> BTreeMap<String, Vec<String>> {
    let mut all = BTreeMap::new();
    for table in table_names(conn) {
        let mut statement = conn
            .prepare("SELECT name FROM pragma_table_info(?1) ORDER BY cid")
            .unwrap();
        let columns = statement
            .query_map([&table], |row| row.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        all.insert(table, columns);
    }
    all
}

/// Every row of each table of `columns`, read by those columns alone in rowid
/// order, so a store can be compared with itself after it gained columns.
pub fn rows_by_columns(
    conn: &Connection,
    columns: &BTreeMap<String, Vec<String>>,
) -> BTreeMap<String, Vec<Vec<Cell>>> {
    let mut all = BTreeMap::new();
    for (table, names) in columns {
        let mut statement = conn
            .prepare(&format!(
                "SELECT {} FROM {table} ORDER BY rowid",
                names.join(", ")
            ))
            .unwrap();
        let rows: Vec<Vec<Cell>> = statement
            .query_map([], |row| {
                (0..names.len()).map(|index| row.get(index)).collect()
            })
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        all.insert(table.clone(), rows);
    }
    all
}

/// `before` as it must read once the store is at record version `version`:
/// the same rows, with that one value of `meta` changed, or added as the last row.
pub fn at_record_version(
    before: &BTreeMap<String, Vec<Vec<Cell>>>,
    version: &str,
) -> BTreeMap<String, Vec<Vec<Cell>>> {
    let mut expected = before.clone();
    let meta = expected.get_mut("meta").unwrap();
    let key = Cell::Text("record_version".into());
    let value = Cell::Text(version.into());
    match meta.iter_mut().find(|row| row[0] == key) {
        Some(row) => row[1] = value,
        None => meta.push(vec![key, value]),
    }
    expected
}

pub fn broken_references(conn: &Connection) -> i64 {
    conn.query_row("SELECT COUNT(*) FROM pragma_foreign_key_check", [], |row| {
        row.get(0)
    })
    .unwrap()
}
