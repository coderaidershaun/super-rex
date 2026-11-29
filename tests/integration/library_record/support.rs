//! What the record tests share: a repo whose store has the base schema and real
//! rows, and reads of a store's tables, rows and schema that compare whole.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::Connection;
use rusqlite::types::Value as Cell;
use serde_json::json;
use super_rex::store::{Store, StorePaths};

use crate::store_jobs::fixture::{SESSION, event, ingest, rex, stdout_of, storage_on};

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

pub const JOB: &str = "0gaq820001";

/// A temp repo with storage on and its store.
pub struct World {
    _temp: tempfile::TempDir,
    pub repo: PathBuf,
    pub db: PathBuf,
}

impl World {
    /// A repo whose store this rex made, so it has the record tables.
    pub fn new() -> World {
        let temp = tempfile::tempdir().unwrap();
        let repo = temp.path().canonicalize().unwrap();
        fs::create_dir(repo.join(".git")).unwrap();
        let paths = StorePaths::locate(&repo).unwrap();
        drop(Store::create(&paths).unwrap());
        storage_on(&repo);
        World {
            _temp: temp,
            db: paths.db,
            repo,
        }
    }

    pub fn conn(&self) -> Connection {
        Connection::open(&self.db).unwrap()
    }
}

/// A store as rex of the base left it, with the job of the shared example
/// batch and rows in several tables: made by this rex, then the record tables
/// and their key removed.
pub fn base_store_with_rows() -> World {
    let world = World::new();
    for batch in [
        "fixtures/shared/ingest/batch-open-stream.json",
        "fixtures/shared/ingest/batch-example.json",
    ] {
        let bytes = fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join(batch)).unwrap();
        stdout_of(rex(&world.repo, &["ingest"]).write_stdin(bytes));
    }
    let options = json!(["yes", "no"]);
    ingest(
        &world.repo,
        SESSION,
        1,
        &[
            event(
                "session.start",
                "2026-11-13T20:00:00.000Z",
                None,
                json!({ "claude_code": "2.1.323", "plugin": "0.14.0", "storage": "on" }),
            ),
            event(
                "skill.open",
                "2026-11-13T20:00:02.000Z",
                Some(JOB),
                json!({ "agent_id": "a1", "skill": "rex-code-tdd", "file": "SKILL.md",
                        "hash": "sha256:00", "how": "rex_skill" }),
            ),
            event(
                "question.ask",
                "2026-11-13T20:00:03.000Z",
                Some(JOB),
                json!({ "id": "q1", "tree": null, "question": "Merge?", "options": options,
                        "recommendation": "yes", "category": "merge", "merge_for": null }),
            ),
        ],
    );
    remove_record(&world.conn());
    world
}

fn remove_record(conn: &Connection) {
    for table in RECORD_TABLES.iter().rev() {
        conn.execute_batch(&format!("DROP TABLE IF EXISTS {table};"))
            .unwrap();
    }
    conn.execute("DELETE FROM meta WHERE key = 'record_version'", [])
        .unwrap();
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
