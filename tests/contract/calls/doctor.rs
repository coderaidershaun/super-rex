//! `rex doctor` on a store the plugin wrote: it names a plugin of another version
//! than the binary, unless the plugin could not read its own, and an open job that
//! a newer session left behind, unless its own session still sends events.

use serde_json::json;

use super::doctor_library::served_version;
use super::harness::World;

// A plugin of another version reads keys the binary does not print, and a job
// left open by a session that ended keeps its owner from opening another:
// neither shows anywhere else, so doctor must name both.
#[test]
fn doctor_reports_version_skew_and_an_open_orphan() {
    let world = World::new();
    for path in [
        "fixtures/shared/ingest/batch-open-stream.json",
        "fixtures/shared/ingest/batch-example.json",
    ] {
        assert!(world.ingest_file(path).status.success());
    }
    let binary = env!("CARGO_PKG_VERSION");
    let later_session = json!({
        "version": 1, "session": "00000000-0000-4000-8000-000000000002",
        "stream": "dddddddddddddddd", "secret": "4".repeat(64),
        "events": [{
            "seq": 1, "at": "2026-11-14T09:00:00.000Z", "kind": "session.start", "agent": "main",
            "job": null, "data": { "claude_code": "2.1.400", "plugin": binary, "storage": "on" }
        }]
    });
    assert!(
        world
            .ingest(later_session.to_string().as_bytes())
            .status
            .success()
    );

    let output = world.rex(&["doctor"]).output().unwrap();

    assert_eq!(output.status.code(), Some(0));
    let stdout = String::from_utf8(output.stdout).unwrap();
    let library = served_version(&[]);
    assert_eq!(
        stdout,
        format!(
            "doctor=problems\nbinary={binary}\nstore=v2\nstorage=on\nclaude=2.1.400\nplugin={binary}\n\
             library=super-rex {library}\n\
             problem=open orphan: job 0gaq820001 is created, but its session 00000000-0000-4000-8000-000000000001 is not the newest and has sent nothing for 15 minutes; close it, or resume its tree with /super-rex:orchestration-master resume\n"
        )
    );

    // The first session alone: no orphan, but its plugin is not this binary.
    let first = World::new();
    for path in [
        "fixtures/shared/ingest/batch-open-stream.json",
        "fixtures/shared/ingest/batch-example.json",
    ] {
        assert!(first.ingest_file(path).status.success());
    }
    let stdout = String::from_utf8(first.rex(&["doctor"]).output().unwrap().stdout).unwrap();
    assert!(
        stdout.ends_with(&format!(
            "plugin=0.8.0\nlibrary=super-rex {library}\nproblem=version skew: plugin 0.8.0, binary {binary}; install the same version of both\n"
        )) || binary == "0.8.0",
        "{stdout}"
    );
}

/// The store's form of the time `modifier` from now, such as `-1 minute`.
fn store_time(modifier: &str) -> String {
    rusqlite::Connection::open_in_memory()
        .unwrap()
        .query_row(
            "SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?1)",
            [modifier],
            |row| row.get(0),
        )
        .unwrap()
}

// A master's session keeps its builders' jobs open while another session writes
// to the same store; its job is no orphan while that session still sends events.
#[test]
fn doctor_names_no_orphan_while_its_session_still_sends_events() {
    let world = World::new();
    for path in [
        "fixtures/shared/ingest/batch-open-stream.json",
        "fixtures/shared/ingest/batch-example.json",
    ] {
        assert!(world.ingest_file(path).status.success());
    }
    let prompt =
        json!({ "text": "Go on.", "origin": "composer", "command": null, "restatement": null });
    let still_live = json!({
        "version": 1, "session": "00000000-0000-4000-8000-000000000001",
        "stream": "aaaaaaaaaaaaaaaa", "secret": "1".repeat(64),
        "events": [{ "seq": 5, "at": store_time("-1 minute"), "kind": "prompt", "agent": "main",
                     "job": null, "data": prompt }]
    });
    let later_session = json!({
        "version": 1, "session": "00000000-0000-4000-8000-000000000002",
        "stream": "dddddddddddddddd", "secret": "4".repeat(64),
        "events": [{
            "seq": 1, "at": store_time("+0 seconds"), "kind": "session.start", "agent": "main",
            "job": null,
            "data": { "claude_code": "2.1.400", "plugin": env!("CARGO_PKG_VERSION"), "storage": "on" }
        }]
    });
    for batch in [still_live, later_session] {
        let output = world.ingest(batch.to_string().as_bytes());
        assert!(output.status.success(), "{output:?}");
    }

    let stdout = String::from_utf8(world.rex(&["doctor"]).output().unwrap().stdout).unwrap();

    assert!(!stdout.contains("open orphan"), "{stdout}");
}

// The mod reports its version as the word `unknown` when its manifest names
// none. That is no version to compare with the binary's, so it is no skew.
#[test]
fn doctor_names_no_skew_for_a_plugin_version_its_session_could_not_read() {
    let world = World::new();
    let session = json!({
        "version": 1, "session": "00000000-0000-4000-8000-000000000002",
        "stream": "dddddddddddddddd", "secret": "4".repeat(64),
        "events": [{
            "seq": 1, "at": "2026-11-14T09:00:00.000Z", "kind": "session.start", "agent": "main",
            "job": null, "data": { "claude_code": "2.1.400", "plugin": "unknown", "storage": "on" }
        }]
    });
    let ingested = world.ingest(session.to_string().as_bytes());
    assert!(ingested.status.success(), "{ingested:?}");

    let stdout = String::from_utf8(world.rex(&["doctor"]).output().unwrap().stdout).unwrap();

    assert_eq!(
        stdout,
        format!(
            "doctor=ok\nbinary={}\nstore=v2\nstorage=on\nclaude=2.1.400\nplugin=unknown\nlibrary=super-rex {}\n",
            env!("CARGO_PKG_VERSION"),
            served_version(&[])
        )
    );
}
