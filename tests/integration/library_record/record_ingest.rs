//! `rex ingest` stores `job.library` and `search.record` once, moving a store
//! with no record tables to the newest record in the same write, and refuses a misfit with nothing changed.

use std::fs;
use std::path::Path;

use rusqlite::Connection;
use serde_json::{Value, json};

use super::support::{
    JOB, RECORD_TABLES, World, base_store_with_rows, record_version, rows_of_every_table,
};
use crate::store_jobs::fixture::{rex, stdout_of};

pub const OPEN_STREAM: &str = "fixtures/shared/ingest/batch-open-stream.json";
pub const EXAMPLE: &str = "fixtures/shared/ingest/batch-example.json";
pub const SEARCH_RECORD: &str = "fixtures/shared/ingest/batch-search-record.json";

pub fn shared_batch(path: &str) -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
}

/// The shared batch at `path` with the events of the example batch before its
/// own, so a store that holds no event of the session takes it as one batch.
fn after_the_example(path: &str) -> Value {
    let mut batch = shared_batch(path);
    let mut events = shared_batch(EXAMPLE)["events"].as_array().unwrap().clone();
    events.append(batch["events"].as_array_mut().unwrap());
    batch["events"] = Value::Array(events);
    batch
}

fn ingest_batch(world: &World, batch: &Value) -> std::process::Output {
    rex(&world.repo, &["ingest"])
        .write_stdin(batch.to_string())
        .output()
        .unwrap()
}

fn count(conn: &Connection, table: &str) -> i64 {
    conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
        row.get(0)
    })
    .unwrap()
}

fn texts(conn: &Connection, sql: &str) -> Vec<String> {
    let mut statement = conn.prepare(sql).unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

#[test]
fn both_kinds_reach_a_base_store_and_a_resent_batch_adds_no_row() {
    let world = base_store_with_rows();
    let batch = after_the_example(SEARCH_RECORD);

    for _ in 0..2 {
        let output = ingest_batch(&world, &batch);
        assert!(output.status.success(), "{output:?}");
        assert_eq!(
            String::from_utf8(output.stdout).unwrap(),
            "last_sequence=7\n"
        );
    }

    let conn = world.conn();
    assert_eq!(record_version(&conn), Some("2".to_owned()));
    let counted: Vec<(&str, i64)> = RECORD_TABLES
        .iter()
        .map(|table| (*table, count(&conn, table)))
        .collect();
    assert_eq!(
        counted,
        [
            ("job_library", 2),
            ("search_call", 1),
            ("search_library", 2),
            ("search_request", 1),
            ("search_evidence", 2),
            ("search_candidate", 3),
            ("search_dropped", 1),
        ]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT job_id || ' ' || library || ' ' || server || ' ' || COALESCE(version, 'null')
                    || ' ' || stale || ' ' || COALESCE(reason, 'null') || ' ' || at
             FROM job_library ORDER BY library"
        ),
        [
            format!("{JOB} public-pool public-pool null 1 timeout 2026-11-13T20:00:04.000Z"),
            format!(
                "{JOB} super-rex plugin:super-rex:library sha256:9f2c{} 0 null 2026-11-13T20:00:03.000Z",
                "0".repeat(60)
            ),
        ]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT c.call || ' ' || c.agent_id || ' ' || c.limit_items || ' '
                    || COALESCE(c.cursor, 'null') || ' ' || r.request || ' ' || r.more
             FROM search_call c JOIN search_request r ON r.call_id = c.id"
        ),
        ["c1 a7f3c2e1 10 null T1 2"]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT rank || ' ' || skill || ' ' || library || ' ' || tier || ' ' || slot || ' '
                    || COALESCE(substr(sha256, 1, 4), 'null')
             FROM search_candidate ORDER BY rank"
        ),
        [
            "0 rex-code-essentials super-rex A rule aaaa",
            "1 rex-code-latency super-rex B quality:latency bbbb",
            "2 rex-mermaid-diagrams super-rex B artefact:diagram null",
        ]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT n || ' ' || term || ': ' || quote FROM search_evidence ORDER BY n"
        ),
        [
            "0 latency: It must not slow the matching loop.",
            "1 diagram: Add a diagram to the README.",
        ]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT skill || ' ' || library || ' ' || reason FROM search_dropped"
        ),
        ["mermaid public-pool replaced by rex-mermaid-diagrams"]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT library || ' ' || answered || ' ' || COALESCE(reason, 'null') || ' '
                    || COALESCE(substr(index_version, 1, 11), 'null')
             FROM search_library ORDER BY library"
        ),
        ["public-pool 0 timeout null", "super-rex 1 null sha256:9f2c"]
    );

    // The form and the agent's own facts are kept whole, as JSON.
    let sent = &batch["events"][6]["data"]["requests"][0];
    let (form, agent_facts): (String, String) = conn
        .query_row("SELECT form, agent_facts FROM search_request", [], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })
        .unwrap();
    assert_eq!(serde_json::from_str::<Value>(&form).unwrap(), sent["form"]);
    assert_eq!(
        serde_json::from_str::<Value>(&agent_facts).unwrap(),
        sent["agent_facts"]
    );
}

// A refused batch must change nothing, the record tables included, so a store
// with no record tables stays exactly as an older rex would read it.
#[test]
fn an_event_for_a_job_the_store_lacks_is_refused_and_nothing_changes() {
    let world = base_store_with_rows();
    let before = rows_of_every_table(&world.conn());
    let mut batch = after_the_example(SEARCH_RECORD);
    batch["events"][6]["job"] = json!("0gaq829999");

    let output = ingest_batch(&world, &batch);

    assert_eq!(output.status.code(), Some(2), "{output:?}");
    let stderr = String::from_utf8(output.stderr).unwrap();
    assert_eq!(
        stderr,
        "ingest refused: seq 7 search.record: no job 0gaq829999 in the store\n"
    );
    let conn = world.conn();
    assert_eq!(rows_of_every_table(&conn), before);
    assert_eq!(record_version(&conn), None);
}

#[test]
fn a_candidate_of_an_unknown_tier_is_refused_before_anything_is_written() {
    let world = World::new();
    stdout_of(
        rex(&world.repo, &["ingest"]).write_stdin(
            fs::read(
                Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("fixtures/shared/ingest/batch-open-stream.json"),
            )
            .unwrap(),
        ),
    );
    let mut batch = shared_batch(SEARCH_RECORD);
    batch["events"][2]["data"]["requests"][0]["candidates"][0]["tier"] = json!("D");

    let output = ingest_batch(&world, &batch);

    assert!(!output.status.success(), "{output:?}");
    let stderr = String::from_utf8(output.stderr).unwrap();
    assert!(
        stderr.starts_with("ingest refused: seq 7 search.record: "),
        "{stderr}"
    );
    assert!(stderr.contains("`D`"), "{stderr}");
    assert_eq!(count(&world.conn(), "search_call"), 0);
}

#[test]
fn the_same_call_twice_in_a_job_is_refused() {
    let world = base_store_with_rows();
    let mut batch = after_the_example(SEARCH_RECORD);
    let mut again = batch["events"][6].clone();
    again["seq"] = json!(8);
    batch["events"].as_array_mut().unwrap().push(again);

    let output = ingest_batch(&world, &batch);

    let stderr = String::from_utf8(output.stderr).unwrap();
    assert_eq!(
        stderr,
        format!(
            "ingest refused: seq 8 search.record: call c1 of job {JOB} is in the store already\n"
        )
    );
    assert_eq!(record_version(&world.conn()), None);
}

// The mod keeps at most 200 repo facts of each kind, so the record must say
// when it cut them. A mod from before this field sends none, which means not cut.
#[test]
fn facts_capped_is_stored_and_a_request_without_it_counts_as_not_capped() {
    let world = base_store_with_rows();
    let mut batch = after_the_example(SEARCH_RECORD);
    let sent = &batch["events"][6]["data"]["requests"][0];
    assert_eq!(sent["facts_capped"], json!(true), "the example sends it");
    let mut without = batch["events"][6].clone();
    without["seq"] = json!(8);
    without["data"]["call"] = json!("c2");
    without["data"]["requests"][0]
        .as_object_mut()
        .unwrap()
        .remove("facts_capped");
    batch["events"].as_array_mut().unwrap().push(without);

    let output = ingest_batch(&world, &batch);

    assert!(output.status.success(), "{output:?}");
    assert_eq!(
        texts(
            &world.conn(),
            "SELECT c.call || ' ' || r.facts_capped
             FROM search_call c JOIN search_request r ON r.call_id = c.id ORDER BY c.call"
        ),
        ["c1 1", "c2 0"]
    );
}
