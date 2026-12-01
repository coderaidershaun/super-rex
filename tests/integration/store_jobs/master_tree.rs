//! A master's session with builder jobs, as `rex limit`, `rex job show` and `rex tree
//! show` read it: the master's own spend and helpers stay out of its builders' jobs
//! and the tree gives that spend, a worker read before its start event still lands
//! in its builder's job, and a closed builder job with no run still finds the runs
//! that left no event; also a plan amendment's skills on the job.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::json;

use super::fixture::{
    event, ingest, job_open, new_repo, new_store, rex, show_json, stdout_of, storage_on,
};

const MASTER_SESSION: &str = "00000000-0000-4000-8000-0000000000aa";
const JOB_A: &str = "0gaq820001";
const JOB_B: &str = "0gaq820002";

/// One assistant request of `input` input tokens at `at`.
fn request(id: &str, at: &str, input: u64) -> String {
    json!({
        "type": "assistant", "timestamp": at,
        "message": { "id": id, "model": "claude-opus-5-5", "role": "assistant",
                     "content": [{ "type": "text", "text": "done" }],
                     "usage": { "input_tokens": input, "output_tokens": 0,
                                "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0 } }
    })
    .to_string()
}

/// A repo with a store, and the master session's main transcript holding `main_lines`.
struct World {
    _temp: tempfile::TempDir,
    repo: PathBuf,
    main: PathBuf,
}

impl World {
    fn new(main_lines: &[String]) -> World {
        let temp = tempfile::tempdir().unwrap();
        let repo = new_repo(temp.path(), "shop");
        new_store(&repo, "pipeline");
        storage_on(&repo);
        let main = temp.path().canonicalize().unwrap().join("main.jsonl");
        fs::write(&main, main_lines.join("\n") + "\n").unwrap();
        World {
            _temp: temp,
            repo,
            main,
        }
    }

    /// Writes a sub-agent's transcript of one request and its metadata file, as
    /// Claude Code does beside the main transcript.
    fn sub_agent(&self, agent: &str, at: &str, input: u64, meta: serde_json::Value) {
        let folder = self
            .main
            .parent()
            .unwrap()
            .join(MASTER_SESSION)
            .join("subagents");
        fs::create_dir_all(&folder).unwrap();
        fs::write(
            folder.join(format!("agent-{agent}.jsonl")),
            request(&format!("msg_{agent}"), at, input) + "\n",
        )
        .unwrap();
        fs::write(
            folder.join(format!("agent-{agent}.meta.json")),
            meta.to_string(),
        )
        .unwrap();
    }

    /// The master's session opens a builder job for each of `builders`, one second apart.
    fn open_builder_jobs(&self, builders: &[(&str, &str)]) -> usize {
        let mut events = vec![event(
            "session.transcript",
            "2026-11-13T20:00:00.000Z",
            None,
            json!({ "transcript_path": self.main }),
        )];
        for (index, (job, builder)) in builders.iter().enumerate() {
            let mut data = job_open(MASTER_SESSION, builder, &self.repo, job);
            data["origin"] = json!("master");
            events.push(event(
                "job.open",
                &format!("2026-11-13T20:00:0{}.000Z", index + 2),
                Some(job),
                data,
            ));
        }
        ingest(&self.repo, MASTER_SESSION, 1, &events);
        events.len()
    }

    fn spent_usd(&self, job: &str) -> f64 {
        let line = stdout_of(&mut rex(&self.repo, &["limit", job, "--json"]));
        serde_json::from_str::<serde_json::Value>(&line).unwrap()["spent_usd"]
            .as_f64()
            .unwrap()
    }

    fn run_ids(&self, job: &str) -> Vec<String> {
        show_json(&self.repo, job)["runs"]
            .as_array()
            .unwrap()
            .iter()
            .map(|run| run["agent_id"].as_str().unwrap().to_owned())
            .collect()
    }
}

fn run_start(agent: &str, parent: &str, depth: u32, agent_type: &str) -> serde_json::Value {
    json!({
        "agent_id": agent, "parent": parent, "parent_source": "engine", "depth": depth,
        "agent_type": agent_type, "planned": null, "role": null, "task": null,
        "tool_use_id": null, "brief_hash": null, "assembled": "no", "lint": null,
        "skills_attached": [], "tree": null
    })
}

// A builder a master started has no main session of its own; the master's
// main-loop requests belong to the tree's ledger, not to every open builder job.
#[test]
fn the_masters_own_requests_are_charged_to_none_of_its_builder_jobs() {
    let world = World::new(&[request(
        "msg_master_1",
        "2026-11-13T20:00:05.000Z",
        1_000_000,
    )]);
    world.open_builder_jobs(&[(JOB_A, "builderA"), (JOB_B, "builderB")]);

    assert_eq!(world.spent_usd(JOB_A), 0.0, "job A ran nothing");
    assert_eq!(world.spent_usd(JOB_B), 0.0, "job B ran nothing");
}

// A helper the master starts for itself is sent with no job; its events all
// arrived, so no read may recover it into a builder's job.
#[test]
fn a_helper_the_master_starts_for_itself_stays_out_of_a_builder_job() {
    let world = World::new(&[]);
    let sent = world.open_builder_jobs(&[(JOB_A, "builderA")]);
    world.sub_agent(
        "masterhelper",
        "2026-11-13T20:00:06.000Z",
        500_000,
        json!({ "agentType": "Explore", "spawnDepth": 1, "requestShape": "foreground", "finished": true }),
    );
    ingest(
        &world.repo,
        MASTER_SESSION,
        sent + 1,
        &[
            event(
                "run.start",
                "2026-11-13T20:00:05.500Z",
                None,
                run_start("masterhelper", "main", 1, "Explore"),
            ),
            event(
                "run.end",
                "2026-11-13T20:00:07.000Z",
                None,
                json!({ "agent_id": "masterhelper", "reason": "answer",
                        "tokens": { "input": 500_000, "output": 0, "cache_read": 0, "cache_creation": 0 },
                        "spent_nano": 2_000_000_000_u64, "final_message": "explored", "output_file": null }),
            ),
        ],
    );

    assert_eq!(world.spent_usd(JOB_A), 0.0, "the helper is the master's");
    assert!(
        world.run_ids(JOB_A).is_empty(),
        "runs of job A: {:?}",
        world.run_ids(JOB_A)
    );
}

// A read between a worker's first record and its start event (sent up to
// ten seconds late) must not leave the worker in another builder's job.
#[test]
fn a_worker_read_before_its_start_event_ends_in_its_own_builders_job() {
    let world = World::new(&[]);
    let sent = world.open_builder_jobs(&[(JOB_A, "builderA"), (JOB_B, "builderB")]);
    world.sub_agent(
        "workerA",
        "2026-11-13T20:00:10.000Z",
        250_000,
        json!({ "agentType": "super-rex:model-high-effort-high", "spawnDepth": 2,
                "parentAgentId": "builderA", "requestShape": "foreground" }),
    );

    // `rex watch` or `rex jobs` reads the session before the plugin's next flush.
    stdout_of(&mut rex(&world.repo, &["limit", JOB_B, "--json"]));
    ingest(
        &world.repo,
        MASTER_SESSION,
        sent + 1,
        &[event(
            "run.start",
            "2026-11-13T20:00:10.500Z",
            Some(JOB_A),
            run_start("workerA", "builderA", 2, "super-rex:model-high-effort-high"),
        )],
    );

    assert_eq!(
        world.run_ids(JOB_A),
        ["workerA"],
        "the start event names job A"
    );
    assert!(
        world.run_ids(JOB_B).is_empty(),
        "runs of job B: {:?}",
        world.run_ids(JOB_B)
    );
    assert_eq!(world.spent_usd(JOB_B), 0.0);
    assert!(world.spent_usd(JOB_A) > 0.0);
}

// A builder's job has no main session to read, so nothing of it is left to read
// once it has closed with no run in the store. That is the job whose runs left no
// event, so a read of it must still look for them.
#[test]
fn a_closed_builder_job_with_no_run_still_finds_the_runs_that_left_no_event() {
    let world = World::new(&[]);
    let sent = world.open_builder_jobs(&[(JOB_A, "builderA")]);
    world.sub_agent(
        "builderA",
        "2026-11-13T20:00:10.000Z",
        250_000,
        json!({ "agentType": "super-rex:model-high-effort-high", "spawnDepth": 1,
                "requestShape": "foreground", "finished": true }),
    );
    ingest(
        &world.repo,
        MASTER_SESSION,
        sent + 1,
        &[event(
            "job.close",
            "2026-11-13T20:05:00.000Z",
            Some(JOB_A),
            json!({ "status": "cancelled", "outcome": "stopped", "deliveries": [] }),
        )],
    );

    assert_eq!(world.run_ids(JOB_A), ["builderA"]);
    assert!(world.spent_usd(JOB_A) > 0.0);
}

fn task(id: &str, skill: &str) -> serde_json::Value {
    json!({ "id": id, "role": "engineer", "skills": [skill], "open_when": [] })
}

// An amendment may add a task to a role of the plan without naming the role
// again; the job and the role then hold its skills too.
#[test]
fn an_amendment_that_adds_a_task_to_an_existing_role_adds_its_skills() {
    let temp = tempfile::tempdir().unwrap();
    let repo: &Path = &new_repo(temp.path(), "shop");
    new_store(repo, "pipeline");
    storage_on(repo);
    let plan = json!({
        "orchestrator": "pipeline", "breakdown": "1. Reject zero.",
        "tasks": [task("T1", "skill-a")],
        "roles": [{ "role": "engineer", "intelligence": "high", "reliability": "high",
                    "consequence": "high", "verification": "low",
                    "grid_agent": "model-high-effort-high", "conflict": null, "oms_version": 2 }],
        "manifest": []
    });
    ingest(
        repo,
        MASTER_SESSION,
        1,
        &[
            event(
                "job.open",
                "2026-11-13T20:00:02.000Z",
                Some(JOB_A),
                job_open(MASTER_SESSION, "main", repo, JOB_A),
            ),
            event("job.plan", "2026-11-13T20:01:00.000Z", Some(JOB_A), plan),
            event(
                "job.amend",
                "2026-11-13T20:02:00.000Z",
                Some(JOB_A),
                json!({ "tasks": [task("T2", "skill-b")], "roles": [], "manifest": [] }),
            ),
        ],
    );

    let record = show_json(repo, JOB_A);
    assert_eq!(record["job"]["skills"], json!(["skill-a", "skill-b"]));
    assert_eq!(record["roles"][0]["skills"], json!(["skill-a", "skill-b"]));
}

// The master's own requests are no job's, so `rex tree show` gives them, read
// from the main transcript inside the tree's time, for a master that starts again.
#[test]
fn tree_show_gives_the_masters_own_spend_inside_the_trees_time() {
    let world = World::new(&[
        request("msg_before", "2026-11-13T19:59:00.000Z", 500_000),
        request("msg_master_1", "2026-11-13T20:00:05.000Z", 1_000_000),
        request("msg_after", "2026-11-13T20:10:00.000Z", 250_000),
    ]);
    let sent = world.open_builder_jobs(&[(JOB_A, "builderA")]);
    let tree = json!({ "id": "t1", "charter": "Fix the parser.", "charter_hash": "c",
                       "policy_hash": "p", "cap_nano": 50_000_000_000_u64, "session": MASTER_SESSION });
    ingest(
        &world.repo,
        MASTER_SESSION,
        sent + 1,
        &[
            event("tree.open", "2026-11-13T20:00:01.000Z", None, tree),
            event(
                "tree.close",
                "2026-11-13T20:05:00.000Z",
                None,
                json!({ "tree": "t1", "state": "done", "report_file": null }),
            ),
        ],
    );

    let shown: serde_json::Value = serde_json::from_str(&stdout_of(&mut rex(
        &world.repo,
        &["tree", "show", "t1", "--json"],
    )))
    .unwrap();

    // One million input tokens of claude-opus-5-5 at list price; the requests before
    // the tree opened and after it closed are left out.
    assert_eq!(
        shown["tree"]["master_cost"],
        json!({ "usd": 4.0, "unpriced_requests": 0 })
    );
}

// A master resume reads `rex tree show`, so a main transcript that cannot be read
// must not stop it: the master's own spend is then unknown, not an error.
#[test]
fn tree_show_gives_no_master_spend_when_the_main_transcript_cannot_be_read() {
    let world = World::new(&[request(
        "msg_master_1",
        "2026-11-13T20:00:05.000Z",
        1_000_000,
    )]);
    let sent = world.open_builder_jobs(&[(JOB_A, "builderA")]);
    let tree = json!({ "id": "t1", "charter": "Fix the parser.", "charter_hash": "c",
                       "policy_hash": "p", "cap_nano": 50_000_000_000_u64, "session": MASTER_SESSION });
    ingest(
        &world.repo,
        MASTER_SESSION,
        sent + 1,
        &[event("tree.open", "2026-11-13T20:00:01.000Z", None, tree)],
    );
    fs::remove_file(&world.main).unwrap();
    fs::create_dir(&world.main).unwrap();

    let shown: serde_json::Value = serde_json::from_str(&stdout_of(&mut rex(
        &world.repo,
        &["tree", "show", "t1", "--json"],
    )))
    .unwrap();

    assert_eq!(shown["tree"]["id"], json!("t1"));
    assert_eq!(shown["tree"]["master_cost"], serde_json::Value::Null);
}
