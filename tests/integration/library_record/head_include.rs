//! `head` with `include: ["vocabulary"]` adds the served vocabulary's terms, and
//! without it answers exactly the text it answered before the argument was read.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::skills_serve::{Server, copy_tree, fixture};

const EMBEDDED_TERMS: &str = include_str!("../../../plugin/vocab/terms.json");

/// The raw text of the `head` answer, so two answers compare byte for byte.
fn head_text(server: &mut Server, arguments: &Value) -> String {
    let answer = server.request(
        "tools/call",
        &json!({ "name": "head", "arguments": arguments }),
    );
    assert_eq!(answer["result"]["isError"], json!(false), "{answer}");
    answer["result"]["content"][0]["text"]
        .as_str()
        .expect("text content")
        .to_owned()
}

fn started(libraries: &[&Path]) -> Server {
    let mut server = Server::start(libraries);
    server.initialize();
    server
}

/// The groups of a `terms.json`: each top-level entry that is an object.
fn groups(terms_json: &str) -> Value {
    let terms: Value = serde_json::from_str(terms_json).unwrap();
    let groups: serde_json::Map<String, Value> = terms
        .as_object()
        .unwrap()
        .iter()
        .filter(|(_, value)| value.is_object())
        .map(|(key, value)| (key.clone(), value.clone()))
        .collect();
    Value::Object(groups)
}

fn the_five_fields(head: &Value) -> Value {
    let mut head = head.clone();
    head.as_object_mut().unwrap().remove("terms");
    head
}

#[test]
fn the_embedded_library_answers_its_terms_with_their_about_and_the_same_version() {
    let mut server = started(&[]);
    let plain: Value = serde_json::from_str(&head_text(&mut server, &json!({}))).unwrap();
    let with: Value = serde_json::from_str(&head_text(
        &mut server,
        &json!({ "include": ["vocabulary"] }),
    ))
    .unwrap();

    assert_eq!(
        the_five_fields(&with),
        plain,
        "version and the rest unchanged"
    );
    assert_eq!(with["terms"], groups(EMBEDDED_TERMS));
    let kinds = &with["terms"]["kinds"];
    assert_eq!(kinds["request"], "kinds");
    assert_eq!(kinds["terms"][0]["term"], "rule");
    assert_eq!(
        kinds["terms"][0]["about"],
        "Standards for how a type of work must be done."
    );
    for group in [
        "kinds",
        "categories",
        "facts",
        "scope_keys",
        "activities",
        "touches",
        "qualities",
        "artefacts",
    ] {
        assert!(with["terms"][group]["terms"].is_array(), "group {group}");
    }
}

#[test]
fn a_folder_library_answers_the_terms_of_the_vocabulary_beside_it() {
    let temp = tempfile::tempdir().unwrap();
    let library = temp.path().join("lib");
    copy_tree(&fixture("lib-a"), &library);
    let vocabulary = json!({
        "version": "7",
        "about": "A small vocabulary.",
        "kinds": { "header": "kind", "request": "kinds",
                   "terms": [{ "term": "rule", "about": "How work must be done." }] },
        "touches": { "header": "touches", "request": "touches",
                     "terms": [{ "term": "latency", "about": "Time to answer.", "aliases": ["lag"] }] }
    });
    fs::create_dir_all(temp.path().join("vocab")).unwrap();
    fs::write(temp.path().join("vocab/terms.json"), vocabulary.to_string()).unwrap();

    let mut server = started(&[&library]);
    let plain: Value = serde_json::from_str(&head_text(&mut server, &json!({}))).unwrap();
    let with: Value = serde_json::from_str(&head_text(
        &mut server,
        &json!({ "include": ["vocabulary"] }),
    ))
    .unwrap();

    assert_eq!(the_five_fields(&with), plain);
    assert_eq!(with["vocabulary"], "7");
    assert_eq!(
        with["terms"],
        json!({ "kinds": vocabulary["kinds"], "touches": vocabulary["touches"] })
    );
}

#[test]
fn a_folder_library_with_no_vocabulary_answers_no_terms() {
    let mut server = started(&[&fixture("lib-a")]);
    let with: Value = serde_json::from_str(&head_text(
        &mut server,
        &json!({ "include": ["vocabulary"] }),
    ))
    .unwrap();

    assert_eq!(with["vocabulary"], json!(null));
    assert_eq!(with["terms"], json!({}));
}

// Clients of an older rex compare `head` answers, so an answer without the
// argument must not change by one byte.
#[test]
fn without_include_the_answer_is_byte_for_byte_the_answer_of_no_arguments() {
    for libraries in [vec![], vec![fixture("lib-a")]] {
        let paths: Vec<&Path> = libraries.iter().map(PathBuf::as_path).collect();
        let mut server = started(&paths);
        let bare = head_text(&mut server, &json!({}));
        assert_eq!(head_text(&mut server, &json!({ "include": [] })), bare);
        assert_eq!(head_text(&mut server, &json!({ "include": null })), bare);
        let no_arguments = server.request("tools/call", &json!({ "name": "head" }));
        assert_eq!(no_arguments["result"]["content"][0]["text"], json!(bare));
        let fields: Vec<String> = serde_json::from_str::<serde_json::Map<String, Value>>(&bare)
            .unwrap()
            .keys()
            .cloned()
            .collect();
        assert_eq!(
            fields,
            ["protocol", "library", "version", "skills", "vocabulary"]
        );
    }
}

#[test]
fn an_unknown_include_is_refused_with_its_name() {
    let mut server = started(&[]);
    let (is_error, value) = server.call("head", &json!({ "include": ["skills"] }));
    assert!(is_error, "{value}");
    assert_eq!(value["code"], "bad_arguments");
    assert!(
        value["message"].as_str().unwrap().contains("\"skills\""),
        "{value}"
    );

    let (is_error, value) = server.call("head", &json!({ "include": "vocabulary" }));
    assert!(is_error, "{value}");
    assert_eq!(value["code"], "bad_arguments");
}
