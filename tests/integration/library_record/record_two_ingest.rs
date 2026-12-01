//! `rex ingest` stores the keys of record version 2: the candidate a decision was
//! chosen from, the files a plan gives each task, and whether an opened file changed.

use std::process::Output;

use rusqlite::Connection;
use serde_json::{Value, json};

use super::record_ingest::{EXAMPLE, OPEN_STREAM, SEARCH_RECORD, shared_batch};
use super::support::{
    JOB, World, at_record_version, columns_of_every_table, record_version, rows_by_columns,
};
use crate::store_jobs::fixture::{event, rex};

pub const RECORD_TWO: &str = "fixtures/shared/ingest/batch-record-2.json";

/// The session of the shared batches.
pub const SHARED_SESSION: &str = "00000000-0000-4000-8000-000000000001";

pub fn send(world: &World, batch: &Value) -> Output {
    rex(&world.repo, &["ingest"])
        .write_stdin(batch.to_string())
        .output()
        .unwrap()
}

/// Sends the shared batch at `path` and gives the line `rex ingest` printed.
pub fn stored(world: &World, path: &str) -> String {
    let output = send(world, &shared_batch(path));
    assert!(output.status.success(), "{path}: {output:?}");
    String::from_utf8(output.stdout).unwrap()
}

/// A batch of `session` with `events` numbered from `first`.
pub fn batch_of(session: &str, first: usize, events: &[Value]) -> Value {
    let numbered: Vec<Value> = events
        .iter()
        .enumerate()
        .map(|(index, event)| {
            let mut event = event.clone();
            event["seq"] = json!(first + index);
            event
        })
        .collect();
    json!({ "version": 1, "session": session, "stream": "aaaaaaaaaaaaaaaa",
            "secret": "1".repeat(64), "events": numbered })
}

fn count(conn: &Connection, sql: &str) -> i64 {
    conn.query_row(sql, [], |row| row.get(0)).unwrap()
}

fn texts(conn: &Connection, sql: &str) -> Vec<String> {
    let mut statement = conn.prepare(sql).unwrap();
    statement
        .query_map([], |row| row.get(0))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

fn text_or_null(value: &Value) -> String {
    value.as_str().map_or("null".to_owned(), str::to_owned)
}

/// The rows that the shared batch of record version 2 leaves for its job and
/// session, each table read whole for them and compared with what the batch sent.
fn the_record_two_rows_are_stored(conn: &Connection) {
    let batch = shared_batch(RECORD_TWO);
    let events = batch["events"].as_array().unwrap();
    let of_kind = |kind: &str| -> Vec<&Value> {
        events
            .iter()
            .filter(|event| event["kind"] == kind)
            .map(|event| &event["data"])
            .collect()
    };

    // Each decision points at the candidate it named, found again through
    // the call and the request of that candidate.
    let sent: Vec<String> = of_kind("decision")
        .iter()
        .map(|decision| {
            let candidate = &decision["candidate"];
            let named = if candidate.is_null() {
                "null".to_owned()
            } else {
                format!(
                    "{}/{}/{}",
                    candidate["call"].as_str().unwrap(),
                    candidate["request"].as_str().unwrap(),
                    candidate["rank"]
                )
            };
            format!(
                "{} {} {named} {}",
                decision["assignment_id"].as_str().unwrap(),
                decision["source"].as_str().unwrap(),
                text_or_null(&decision["declared_by"])
            )
        })
        .collect();
    assert_eq!(sent.len(), 10);
    assert_eq!(
        sent.iter().filter(|line| line.contains(" c2/T2/")).count(),
        4,
        "the decisions of the batch that name a candidate"
    );
    assert_eq!(
        texts(
            conn,
            &format!(
                "SELECT d.assignment_id || ' ' || d.source || ' '
                        || COALESCE(c.call || '/' || r.request || '/' || k.rank, 'null') || ' '
                        || COALESCE(d.declared_by, 'null')
                 FROM decision AS d
                 LEFT JOIN search_candidate AS k ON k.id = d.candidate_id
                 LEFT JOIN search_request AS r ON r.id = k.request_id
                 LEFT JOIN search_call AS c ON c.id = r.call_id
                 WHERE d.job_id = '{JOB}' ORDER BY d.rowid"
            )
        ),
        sent
    );
    assert_eq!(
        texts(
            conn,
            &format!(
                "SELECT d.value || ' is ' || k.skill
                 FROM decision AS d JOIN search_candidate AS k ON k.id = d.candidate_id
                 WHERE d.job_id = '{JOB}' AND d.item = 'skill' ORDER BY d.rowid"
            )
        ),
        [
            "rex-code-essentials is rex-code-essentials",
            "rex-code-tdd is rex-code-tdd"
        ]
    );

    // The amendment sends every file of the task, so its list is the manifest.
    let manifest: Vec<String> = of_kind("job.amend")[0]["manifest"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| {
            format!(
                "{}/{} {} {} {}",
                entry["skill"].as_str().unwrap(),
                entry["file"].as_str().unwrap(),
                entry["hash"].as_str().unwrap(),
                entry["source"].as_str().unwrap(),
                text_or_null(&entry["library"])
            )
        })
        .collect();
    assert_eq!(manifest.len(), 9);
    assert!(
        manifest[8].starts_with("house-style/SKILL.md ") && manifest[8].ends_with(" project null"),
        "{}",
        manifest[8]
    );
    assert_eq!(
        texts(
            conn,
            &format!(
                "SELECT skill || '/' || file || ' ' || hash || ' ' || source || ' '
                        || COALESCE(library, 'null')
                 FROM manifest WHERE job_id = '{JOB}' ORDER BY rowid"
            )
        ),
        manifest
    );

    assert_eq!(
        texts(
            conn,
            &format!(
                "SELECT task || ' ' || skill || '/' || file || ' ' || placement || ' '
                        || COALESCE(origin, 'null')
                 FROM plan_file WHERE job_id = '{JOB}' ORDER BY rowid"
            )
        ),
        [
            "T2 rex-code-essentials/SKILL.md full null",
            "T2 rex-code-tdd/SKILL.md full null",
            "T2 rex-code-tdd/rust.md full null",
            "T2 rex-code-failure-policy/SKILL.md open-when added",
            "T2 rex-code-ergonomics/SKILL.md open-when declared",
            "T2 rex-code-tdd/mocking.md open-when declared",
            "T2 rex-pr-review/SKILL.md open-when added",
            "T2 rex-code-spike/SKILL.md open-when added",
            "T2 house-style/SKILL.md open-when added",
        ]
    );

    assert_eq!(
        texts(
            conn,
            &format!(
                "SELECT skill || '/' || file || ' ' || how || ' ' || COALESCE(library, 'null')
                        || ' ' || COALESCE(changed, 'null')
                 FROM skill_open WHERE session_id = '{SHARED_SESSION}' ORDER BY rowid"
            )
        ),
        [
            "rex-code-essentials/SKILL.md attached super-rex 0",
            "rex-code-tdd/SKILL.md attached super-rex 0",
            "rex-code-tdd/rust.md attached super-rex 0",
            "rex-code-tdd/mocking.md rex_skill super-rex 0",
            "rex-code-tests-unit-testing/SKILL.md rex_skill super-rex 1",
        ]
    );

    // A language file is a file of a skill the task has, not a skill of its own.
    assert_eq!(
        texts(
            conn,
            &format!(
                "SELECT skills FROM job WHERE id = '{JOB}'
                 UNION ALL SELECT role || ' ' || skills FROM role WHERE job_id = '{JOB}'"
            )
        ),
        [
            "rex-code-essentials,rex-code-tdd",
            "engineer rex-code-essentials,rex-code-tdd"
        ]
    );
}

// The mod queues these events and the binary stores them; the shared batch is
// the one form both sides are tested against.
#[test]
fn the_record_two_batch_is_stored_with_each_candidate_reference() {
    let world = World::new();

    let printed: Vec<String> = [OPEN_STREAM, EXAMPLE, SEARCH_RECORD, RECORD_TWO]
        .iter()
        .map(|path| stored(&world, path))
        .collect();

    assert_eq!(printed[3], "last_sequence=25\n", "{printed:?}");
    let conn = world.conn();
    the_record_two_rows_are_stored(&conn);
    let counted: Vec<i64> = ["decision", "manifest", "plan_file", "skill_open"]
        .iter()
        .map(|table| count(&conn, &format!("SELECT COUNT(*) FROM {table}")))
        .collect();
    assert_eq!(counted, [10, 9, 9, 5], "no row but those of the batch");
}

// The mod sends the new keys as soon as it is installed, before anyone runs
// rex migrate, so the first batch must move the store and lose no row of it.
#[test]
fn ingest_moves_a_record_one_store_and_stores_the_new_keys() {
    let world = World::at_record_one();
    let conn = world.conn();
    let mut columns = columns_of_every_table(&conn);
    // The first batch opens its stream, which is one more row of this table.
    columns.remove("ingest_stream");
    let before = rows_by_columns(&conn, &columns);
    drop(conn);

    assert_eq!(stored(&world, OPEN_STREAM), "last_sequence=0\n");

    let conn = world.conn();
    assert_eq!(record_version(&conn), Some("2".to_owned()));
    let after = rows_by_columns(&conn, &columns);
    for (table, rows) in &at_record_version(&before, "2") {
        assert_eq!(&after[table], rows, "rows of {table}");
    }
    drop(conn);

    for path in [EXAMPLE, SEARCH_RECORD] {
        stored(&world, path);
    }
    assert_eq!(stored(&world, RECORD_TWO), "last_sequence=25\n");
    the_record_two_rows_are_stored(&world.conn());
}

fn plan(tasks: Value) -> Value {
    json!({
        "orchestrator": "contract-first-units", "breakdown": "| T1 | engineer |",
        "tasks": tasks,
        "roles": [{ "role": "engineer", "intelligence": "high", "reliability": "high",
                    "consequence": "medium", "verification": "medium",
                    "grid_agent": "model-high-effort-high", "conflict": null, "oms_version": 2 }],
        "manifest": [{ "skill": "rex-code-tdd", "file": "SKILL.md",
                       "hash": format!("sha256:{}", "1".repeat(64)), "source": "plugin" }]
    })
}

// A mod from before record version 2 sends none of the new keys, and its events may
// still wait in its queue when this rex is installed.
#[test]
fn a_batch_of_the_older_form_is_stored_with_null_in_the_new_columns() {
    let world = World::new();
    for path in [OPEN_STREAM, EXAMPLE] {
        stored(&world, path);
    }
    let events = [
        event(
            "decision",
            "2026-11-13T20:00:05.000Z",
            Some(JOB),
            json!({ "assignment_id": "sha256:aa", "subject": "task:T1", "item": "skill",
                    "value": "rex-code-tdd", "source": "decision-agent", "reason": "builds",
                    "table_version": null, "overlay_version": null }),
        ),
        event(
            "job.plan",
            "2026-11-13T20:00:06.000Z",
            Some(JOB),
            plan(
                json!([{ "id": "T1", "role": "engineer", "skills": ["rex-code-tdd"],
                          "open_when": [{ "skill": "rex-code-tdd", "file": "mocking.md",
                                          "when": "a test crosses the file system" }] }]),
            ),
        ),
        event(
            "skill.open",
            "2026-11-13T20:00:07.000Z",
            Some(JOB),
            json!({ "agent_id": "a1", "skill": "rex-code-tdd", "file": "SKILL.md",
                    "hash": format!("sha256:{}", "1".repeat(64)), "how": "attached" }),
        ),
    ];

    let output = send(&world, &batch_of(SHARED_SESSION, 5, &events));

    assert!(output.status.success(), "{output:?}");
    let conn = world.conn();
    assert_eq!(
        texts(
            &conn,
            "SELECT 'decision ' || COALESCE(candidate_id, 'null') || ' ' || COALESCE(declared_by, 'null')
             FROM decision
             UNION ALL SELECT 'manifest ' || COALESCE(library, 'null') FROM manifest
             UNION ALL SELECT 'skill_open ' || COALESCE(library, 'null') || ' ' || COALESCE(changed, 'null')
             FROM skill_open"
        ),
        ["decision null null", "manifest null", "skill_open null null"]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT task || ' ' || skill || '/' || file || ' ' || placement || ' '
                    || COALESCE(origin, 'null')
             FROM plan_file ORDER BY rowid"
        ),
        [
            "T1 rex-code-tdd/SKILL.md full null",
            "T1 rex-code-tdd/mocking.md open-when null"
        ]
    );
}

// An amendment names only the tasks it changes, so the files of every other
// task of the plan must stay as the plan gave them.
#[test]
fn an_amendment_writes_the_files_of_its_tasks_again_and_keeps_the_other_tasks() {
    let world = World::new();
    for path in [OPEN_STREAM, EXAMPLE] {
        stored(&world, path);
    }
    let task = |id: &str, skills: Value, open_when: Value| json!({ "id": id, "role": "engineer", "skills": skills, "open_when": open_when });
    let spike = json!([{ "skill": "rex-code-spike", "file": null, "when": "an approach is not proven",
                         "origin": "added" }]);
    let planned = plan(json!([
        task("T1", json!(["rex-code-tdd"]), spike.clone()),
        task("T2", json!(["rex-code-tdd", "rex-code-tdd/rust.md"]), spike),
    ]));
    let amended = json!({
        "tasks": [task("T2", json!(["rex-code-tdd"]), json!([]))],
        "roles": [],
        "manifest": [{ "skill": "rex-code-tdd", "file": "SKILL.md",
                       "hash": format!("sha256:{}", "2".repeat(64)), "source": "project",
                       "library": null }]
    });
    let events = [
        event("job.plan", "2026-11-13T20:00:05.000Z", Some(JOB), planned),
        event("job.amend", "2026-11-13T20:00:06.000Z", Some(JOB), amended),
    ];

    let output = send(&world, &batch_of(SHARED_SESSION, 5, &events));

    assert!(output.status.success(), "{output:?}");
    let conn = world.conn();
    assert_eq!(
        texts(
            &conn,
            "SELECT task || ' ' || skill || '/' || file || ' ' || placement FROM plan_file
             ORDER BY task, rowid"
        ),
        [
            "T1 rex-code-tdd/SKILL.md full",
            "T1 rex-code-spike/SKILL.md open-when",
            "T2 rex-code-tdd/SKILL.md full",
        ]
    );
    assert_eq!(
        texts(
            &conn,
            "SELECT skill || '/' || file || ' ' || substr(hash, 8, 1) || ' ' || source FROM manifest"
        ),
        ["rex-code-tdd/SKILL.md 2 project"],
        "the amendment's entry replaces the plan's"
    );
}
