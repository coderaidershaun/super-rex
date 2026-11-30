//! Listed skills, which Claude Code lists by name, in the library server: a listed skill
//! whose header declares `metadata` is served with the library, and one with no `metadata` is not.

use std::ffi::{OsStr, OsString};
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::Server;

const PLUGIN_ROOT_VARIABLE: &str = "${CLAUDE_PLUGIN_ROOT}";

fn plugin_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("plugin")
}

/// The arguments after `rex skills serve` of the plugin's server entry, with the plugin
/// folder in place of the variable that Claude Code fills in.
fn plugin_server_arguments() -> Vec<OsString> {
    let manifest = plugin_root().join(".claude-plugin/plugin.json");
    let text = fs::read_to_string(&manifest).expect("read plugin.json");
    let manifest: Value = serde_json::from_str(&text).expect("plugin.json is JSON");
    let entry = &manifest["mcpServers"]["library"];
    assert_eq!(entry["command"], "rex");
    let arguments: Vec<&str> = entry["args"]
        .as_array()
        .expect("args is a list")
        .iter()
        .map(|argument| argument.as_str().expect("each argument is text"))
        .collect();
    assert_eq!(arguments[..2], ["skills", "serve"]);
    let root = plugin_root().display().to_string();
    arguments[2..]
        .iter()
        .map(|argument| argument.replace(PLUGIN_ROOT_VARIABLE, &root).into())
        .collect()
}

fn start_plugin_server() -> Server {
    let arguments = plugin_server_arguments();
    let arguments: Vec<&OsStr> = arguments.iter().map(OsString::as_os_str).collect();
    let mut server = Server::start_with(&arguments);
    server.initialize();
    server
}

fn review_request() -> Value {
    json!({
        "requests": [{
            "id": "R",
            "facts": { "writes_code": false },
            "activity": "review",
            "needs": ["review a pull request before it merges"]
        }],
        "limit": 10
    })
}

fn item_names(answer: &Value) -> Vec<&str> {
    answer["results"][0]["items"]
        .as_array()
        .expect("items is a list")
        .iter()
        .map(|item| item["skill"].as_str().expect("skill"))
        .collect()
}

#[test]
fn the_plugin_server_entry_finds_rex_pr_review_for_a_review_request() {
    let mut server = start_plugin_server();

    let (is_error, answer) = server.call("search", &review_request());

    assert!(!is_error, "search failed: {answer}");
    let items = answer["results"][0]["items"].as_array().expect("items");
    let review = items
        .iter()
        .find(|item| item["skill"] == "rex-pr-review")
        .unwrap_or_else(|| panic!("no rex-pr-review in {answer}"));
    assert_eq!(review["library"], "super-rex");
    assert_eq!(review["kind"], "method");
    assert_eq!(review["category"], "review");
    assert_eq!(review["why"], "declared: activity review");
}

#[test]
fn the_plugin_server_entry_serves_rex_pr_review_and_no_other_listed_skill() {
    let mut server = start_plugin_server();

    let (is_error, head) = server.call("head", &json!({ "include": ["names"] }));

    assert!(!is_error, "head failed: {head}");
    assert_eq!(head["library"], "super-rex");
    assert_eq!(head["skills"], 26);
    let names = head["names"].as_array().expect("names");
    assert!(names.contains(&json!("rex-pr-review")), "{head}");
    for listed_with_no_metadata in ["orchestration-builder", "rex-grill-me", "rex-rules"] {
        assert!(!names.contains(&json!(listed_with_no_metadata)), "{head}");
    }
    let (is_error, served) = server.call(
        "get",
        &json!({ "skill": "rex-pr-review", "file": "SKILL.md" }),
    );
    assert!(!is_error, "get failed: {served}");
    let on_disk = fs::read_to_string(plugin_root().join("skills/rex-pr-review/SKILL.md"))
        .expect("read rex-pr-review");
    assert_eq!(served["text"], on_disk);
}

fn listed_fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/skills-listed")
}

/// `--library <fixture>/library --listed <fixture>/skills`: one library skill, and two
/// listed skills of which only `rex-pr-review` declares `metadata`.
fn fixture_arguments() -> Vec<OsString> {
    let fixture = listed_fixture();
    vec![
        "--library".into(),
        fixture.join("library").into(),
        "--listed".into(),
        fixture.join("skills").into(),
    ]
}

#[test]
fn a_listed_skill_with_no_metadata_is_in_no_search_index_or_get_answer() {
    let arguments = fixture_arguments();
    let arguments: Vec<&OsStr> = arguments.iter().map(OsString::as_os_str).collect();
    let mut server = Server::start_with(&arguments);
    server.initialize();

    let (is_error, head) = server.call("head", &json!({ "include": ["names", "skipped"] }));
    assert!(!is_error, "head failed: {head}");
    assert_eq!(head["names"], json!(["rex-pr-review", "test-first"]));
    assert_eq!(head["skills"], 2);
    assert_eq!(head["skipped"], json!([]));

    let (is_error, answer) = server.call("search", &review_request());
    assert!(!is_error, "search failed: {answer}");
    assert_eq!(item_names(&answer), ["rex-pr-review"], "{answer}");

    let (code, _) = server.get_error_code("review-checklist", "SKILL.md");
    assert_eq!(code, "not_found");
    let (is_error, served) = server.call(
        "get",
        &json!({ "skill": "rex-pr-review", "file": "SKILL.md" }),
    );
    assert!(!is_error, "get failed: {served}");
    let on_disk = fs::read_to_string(listed_fixture().join("skills/rex-pr-review/SKILL.md"))
        .expect("read the listed skill");
    assert_eq!(served["text"], on_disk);

    let index = std::process::Command::new(env!("CARGO_BIN_EXE_rex"))
        .args(["skills", "index"])
        .args(fixture_arguments())
        .output()
        .expect("run rex skills index");
    assert!(
        index.status.success(),
        "{}",
        String::from_utf8_lossy(&index.stderr)
    );
    let index: Value = serde_json::from_slice(&index.stdout).expect("the index is JSON");
    let indexed: Vec<&str> = index["skills"]
        .as_array()
        .expect("skills is a list")
        .iter()
        .map(|skill| skill["name"].as_str().expect("name"))
        .collect();
    assert_eq!(indexed, ["rex-pr-review", "test-first"]);
}

#[test]
fn each_index_url_resolves_from_the_library_folder_to_the_file_it_names() {
    let index = std::process::Command::new(env!("CARGO_BIN_EXE_rex"))
        .args(["skills", "index"])
        .args(fixture_arguments())
        .output()
        .expect("run rex skills index");
    assert!(
        index.status.success(),
        "{}",
        String::from_utf8_lossy(&index.stderr)
    );
    let index: Value = serde_json::from_slice(&index.stdout).expect("the index is JSON");
    let library = listed_fixture().join("library");

    let mut urls = Vec::new();
    for skill in index["skills"].as_array().expect("skills is a list") {
        let url = skill["url"].as_str().expect("url");
        let bytes = fs::read(library.join(url)).unwrap_or_else(|error| {
            panic!("{url} does not resolve from the library folder: {error}")
        });
        assert_eq!(
            skill["digest"],
            format!("sha256:{}", super::sha256_hex(&bytes)),
            "{url}"
        );
        urls.push(url);
    }
    assert_eq!(
        urls,
        ["../skills/rex-pr-review/SKILL.md", "test-first/SKILL.md"]
    );
}
