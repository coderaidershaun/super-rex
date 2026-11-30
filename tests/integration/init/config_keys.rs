//! `.rex/config.json` holds keys that `rex init` does not write, such as the list of skill
//! libraries: a later run must keep each of them, with its value and its place in the file.

use std::fs;
use std::path::PathBuf;

use serde_json::{Value, json};

use super::support::{Repo, repo, rex_init_ok};

fn config_path(repo: &Repo) -> PathBuf {
    repo.path().join(".rex/config.json")
}

fn config_text(repo: &Repo) -> String {
    fs::read_to_string(config_path(repo)).expect("read config")
}

/// The keys a person adds by hand: the libraries of a job, the skill cap, and one the plugin does not read.
fn keys_of_the_person() -> Value {
    json!({
        "libraries": [
            { "name": "team-skills", "server": "team-skills", "follow": true },
            { "name": "second",
              "command": ["rex", "skills", "serve", "--name", "second", "--library", "../second-library"],
              "follow": true },
            { "name": "reviewed",
              "command": ["rex", "skills", "serve", "--name", "reviewed", "--library", "../reviewed-library"],
              "pin": "sha256:61b672d32d96e5f63cb3af3b0a8ae6da2b0878ebfffe22513028cf3f76472b3e" }
        ],
        "skill_cap": 4,
        "note": { "of": "the person", "kept": [1, null, "as it is"] }
    })
}

#[test]
fn rex_init_keeps_the_libraries_list_skill_cap_and_every_other_key_of_the_config() {
    let repo = repo();
    rex_init_ok(&repo, &[]);
    let mut config: Value = serde_json::from_str(&config_text(&repo)).expect("config JSON");
    let written_by_init = config.clone();
    let added = keys_of_the_person();
    for (key, value) in added.as_object().expect("an object") {
        config[key] = value.clone();
    }
    let with_added_keys = format!("{config:#}\n");
    fs::write(config_path(&repo), &with_added_keys).expect("write config");

    // A run that asks for nothing new leaves the file as it is, byte for byte.
    let same = rex_init_ok(&repo, &[]);

    assert_eq!(config_text(&repo), with_added_keys);
    assert!(!same.stdout.contains("config.json"), "{}", same.stdout);

    // A run that changes one of its own keys keeps the others, in their order.
    let changed = rex_init_ok(&repo, &["--auto-merge"]);

    assert!(
        changed
            .stdout
            .contains("rex init: .rex/config.json updated\n"),
        "{}",
        changed.stdout
    );
    let mut expected = config.clone();
    expected["auto_merge"] = json!(true);
    let after_text = config_text(&repo);
    assert_eq!(after_text, format!("{expected:#}\n"));
    let after: Value = serde_json::from_str(&after_text).expect("config JSON");
    for key in ["libraries", "skill_cap", "note"] {
        assert_eq!(after[key], added[key], "{key}");
    }
    assert_ne!(written_by_init["auto_merge"], after["auto_merge"]);
}
