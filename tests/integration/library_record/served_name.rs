//! Each search item names its library as `head` does, so a client that merges
//! several servers can match an item to the library it asked.

use std::ffi::OsStr;
use std::path::PathBuf;

use serde_json::{Value, json};

use crate::skills_serve::{Server, fixture};

fn plugin_library() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("plugin/library")
}

fn search(args: &[&OsStr], requests: &Value) -> Value {
    let mut server = Server::start_with(args);
    server.initialize();
    let (is_error, answer) = server.call("search", &json!({ "requests": requests }));
    assert!(!is_error, "{answer}");
    answer
}

fn labels(answer: &Value, list: &str) -> Vec<String> {
    answer["results"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|result| result[list].as_array().unwrap().clone())
        .map(|item| item["library"].as_str().unwrap().to_owned())
        .collect()
}

fn rust_build() -> Value {
    json!([{ "id": "T1", "facts": { "writes_code": true, "languages": ["rust"] },
             "activity": "build", "evidence": [] }])
}

#[test]
fn the_plugin_server_entry_labels_each_item_super_rex() {
    let library = plugin_library();
    let answer = search(
        &[
            OsStr::new("--name"),
            OsStr::new("super-rex"),
            OsStr::new("--library"),
            library.as_os_str(),
        ],
        &rust_build(),
    );

    let items = labels(&answer, "items");
    assert!(!items.is_empty(), "{answer}");
    assert!(items.iter().all(|label| label == "super-rex"), "{items:?}");
}

#[test]
fn with_no_name_an_item_keeps_the_folder_name() {
    let library = plugin_library();
    let answer = search(
        &[OsStr::new("--library"), library.as_os_str()],
        &rust_build(),
    );

    let items = labels(&answer, "items");
    assert!(!items.is_empty(), "{answer}");
    assert!(items.iter().all(|label| label == "library"), "{items:?}");
}

#[test]
fn a_skill_shadowed_by_the_named_library_names_it() {
    let lib_a = fixture("lib-a");
    let lib_b = fixture("lib-b");
    let answer = search(
        &[
            OsStr::new("--name"),
            OsStr::new("team"),
            OsStr::new("--library"),
            lib_a.as_os_str(),
            OsStr::new("--library"),
            lib_b.as_os_str(),
        ],
        &json!([{ "id": "R", "needs": ["alpha"], "evidence": [] }]),
    );

    let dropped = &answer["results"][0]["dropped"];
    assert_eq!(
        dropped,
        &json!([{ "skill": "alpha", "library": "lib-b",
                  "reason": "shadowed by alpha of library team" }]),
        "{answer}"
    );
    assert!(
        labels(&answer, "items").iter().all(|label| label == "team"),
        "{answer}"
    );
}
