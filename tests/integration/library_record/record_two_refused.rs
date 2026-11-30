//! `rex ingest` refuses a batch whole when the store cannot be moved to record
//! version 2 or when an event of the batch does not fit that record.

use std::process::Output;

use serde_json::json;

use super::record_ingest::{EXAMPLE, OPEN_STREAM, SEARCH_RECORD, shared_batch};
use super::record_two_ingest::{RECORD_TWO, SHARED_SESSION, batch_of, send, stored};
use super::record_two_migrate::add_a_decision_of_no_job;
use super::support::{JOB, World, record_version, rows_of_every_table};
use crate::store_jobs::fixture::{SESSION, event};

/// What a refused batch printed, after a check that it was refused with exit 2
/// and printed nothing else.
fn refusal(output: &Output) -> String {
    assert_eq!(output.status.code(), Some(2), "{output:?}");
    assert!(output.stdout.is_empty(), "{output:?}");
    String::from_utf8(output.stderr.clone()).unwrap()
}

// A plain read of a skill file was never sent by any mod. A batch that brings
// one comes from something else, so it is refused whole.
#[test]
fn a_skill_open_with_how_read_is_refused() {
    let world = World::new();
    for path in [OPEN_STREAM, EXAMPLE] {
        stored(&world, path);
    }
    let before = rows_of_every_table(&world.conn());
    let open = |how: &str| {
        event(
            "skill.open",
            "2026-11-13T20:00:05.000Z",
            Some(JOB),
            json!({ "agent_id": "a1", "skill": "rex-code-tdd", "file": "SKILL.md",
                    "hash": format!("sha256:{}", "0".repeat(64)), "how": how,
                    "library": "super-rex", "changed": false }),
        )
    };

    let refused = send(
        &world,
        &batch_of(SHARED_SESSION, 5, &[open("attached"), open("read")]),
    );

    assert_eq!(
        refusal(&refused),
        "ingest refused: seq 6 skill.open: unknown variant `read`, expected `attached` or `rex_skill`\n"
    );
    assert_eq!(rows_of_every_table(&world.conn()), before);
}

// The batch arrives on a store whose step to record version 2 cannot run. The
// store must stay as it was, and the mod keeps the events it could not store.
#[test]
fn a_failed_record_step_inside_ingest_refuses_the_batch_and_stores_no_event() {
    let world = World::at_record_one();
    add_a_decision_of_no_job(&world);
    let rows = rows_of_every_table(&world.conn());
    let before = world.store_bytes();
    let start = event(
        "session.start",
        "2026-11-22T10:00:00.000Z",
        None,
        json!({ "claude_code": "2.1.323", "plugin": "0.14.0", "storage": "on" }),
    );

    let refused = send(&world, &batch_of(SESSION, 1, &[start]));

    assert_eq!(
        refusal(&refused),
        format!(
            "ingest refused: the step to record version 2 failed on {}: FOREIGN KEY constraint failed, so nothing was changed; run rex migrate, which counts the rows that block it\n",
            world.db.display()
        )
    );
    assert_eq!(world.store_bytes(), before);
    let conn = world.conn();
    assert_eq!(record_version(&conn), Some("1".to_owned()));
    assert_eq!(rows_of_every_table(&conn), rows, "no event of the batch");
}

// A decision that points at a candidate must point at a stored one, or the
// record would say a skill was chosen from a search that never returned it.
#[test]
fn a_decision_that_names_a_candidate_no_search_stored_is_refused() {
    let world = World::new();
    for path in [OPEN_STREAM, EXAMPLE, SEARCH_RECORD] {
        stored(&world, path);
    }
    let before = rows_of_every_table(&world.conn());
    let mut batch = shared_batch(RECORD_TWO);
    let decision = &mut batch["events"][1];
    assert_eq!(decision["kind"], "decision");
    decision["data"]["candidate"]["call"] = json!("c9");
    let id = decision["data"]["assignment_id"]
        .as_str()
        .unwrap()
        .to_owned();

    let refused = send(&world, &batch);

    assert_eq!(
        refusal(&refused),
        format!(
            "ingest refused: seq 9 decision: decision {id} names candidate c9/T2/0, which no search of job {JOB} stored\n"
        )
    );
    assert_eq!(rows_of_every_table(&world.conn()), before);
}
