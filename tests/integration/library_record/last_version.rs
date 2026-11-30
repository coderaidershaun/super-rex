//! `rex skills last-version`: the newest version of a library that any job
//! recorded, which the mod uses when the library does not answer at job open.

use serde_json::json;

use super::record_ingest::{EXAMPLE, OPEN_STREAM, SEARCH_RECORD, shared_batch};
use super::support::{World, base_store_with_rows};
use crate::store_jobs::fixture::{SESSION, event, ingest, job_open, rex, stderr_of, stdout_of};

fn last_version(world: &World, library: &str) -> String {
    stdout_of(&mut rex(
        &world.repo,
        &["skills", "last-version", "--library", library],
    ))
}

/// A store that holds the job of the shared example batch with the libraries
/// it opened with and its search.
fn store_with_the_search_record() -> World {
    let world = World::new();
    for batch in [OPEN_STREAM, EXAMPLE, SEARCH_RECORD] {
        stdout_of(rex(&world.repo, &["ingest"]).write_stdin(shared_batch(batch).to_string()));
    }
    world
}

#[test]
fn a_store_with_no_record_answers_none() {
    let world = base_store_with_rows();

    assert_eq!(
        last_version(&world, "super-rex"),
        "library=super-rex\nversion=none\njob=none\n"
    );
}

#[test]
fn the_version_a_job_recorded_is_answered_and_a_library_with_none_is_none() {
    let world = store_with_the_search_record();

    assert_eq!(
        last_version(&world, "super-rex"),
        format!(
            "library=super-rex\nversion=sha256:9f2c{}\njob=0gaq820001\n",
            "0".repeat(60)
        )
    );
    assert_eq!(
        last_version(&world, "public-pool"),
        "library=public-pool\nversion=none\njob=none\n",
        "a stale library with no known version"
    );
    assert_eq!(
        last_version(&world, "nowhere"),
        "library=nowhere\nversion=none\njob=none\n"
    );
}

#[test]
fn the_newest_version_of_any_job_wins() {
    let world = store_with_the_search_record();
    let later = "0gaq820002";
    let library = |version: &str, at: &str| {
        event(
            "job.library",
            at,
            Some(later),
            json!({ "library": "super-rex", "server": "plugin:super-rex:library",
                    "version": version, "stale": false, "reason": null }),
        )
    };
    ingest(
        &world.repo,
        SESSION,
        1,
        &[
            event(
                "job.open",
                "2026-11-14T09:00:00.000Z",
                Some(later),
                job_open(SESSION, "main", &world.repo, later),
            ),
            library("sha256:newer", "2026-11-14T09:00:01.000Z"),
        ],
    );

    assert_eq!(
        last_version(&world, "super-rex"),
        "library=super-rex\nversion=sha256:newer\njob=0gaq820002\n"
    );
}

#[test]
fn with_no_store_it_fails_as_the_other_store_commands_do() {
    let temp = tempfile::tempdir().unwrap();
    std::fs::create_dir(temp.path().join(".git")).unwrap();

    let refused = stderr_of(
        &mut rex(
            temp.path(),
            &["skills", "last-version", "--library", "super-rex"],
        ),
        1,
    );
    let jobs = stderr_of(&mut rex(temp.path(), &["jobs"]), 1);

    assert_eq!(refused, jobs);
}
