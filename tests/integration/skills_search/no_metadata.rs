//! A skill of a local folder may have no `metadata`: keyword search still finds it, by its
//! name, its description and its `when_to_use`, and only as a candidate to confirm.

use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::answer::{result, skills};

/// A local folder: `plain-notes` has no `metadata`, `rex-code-tdd` declares the activity `build`.
fn local_library() -> [PathBuf; 1] {
    [Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/skills-local")]
}

fn search_with_need(need: &str) -> Value {
    let form = json!({ "id": "T1", "facts": { "writes_code": false }, "needs": [need] });
    result(&local_library(), &json!({ "requests": [form] }))
}

#[test]
fn a_skill_with_no_metadata_is_found_by_keyword_on_its_name_description_and_when_to_use_as_tier_c()
{
    // Each need holds only words of one field of plain-notes.
    let needs_by_field = [
        ("name", "plain"),
        ("description", "team library"),
        ("when_to_use", "changelog entry"),
    ];
    for (field, need) in needs_by_field {
        let found = search_with_need(need);

        assert_eq!(
            found["items"],
            json!([{
                "skill": "plain-notes",
                "library": "skills-local",
                "slot": "keyword",
                "tier": "C",
                "why": "keyword: need 1",
                "card": "How this team writes release notes for a library version bump.",
                "confirm": "Is plain-notes right for need 1?",
                "sha256": "60edf3222835c1d3300cd2cb92065980bcab3f0f447962c2411977ce9961b647",
                "words": 7
            }]),
            "a need with words of its {field} only"
        );
        assert_eq!(found["gaps"], json!([]), "{field}");
    }

    let no_word_of_it = search_with_need("something else entirely");
    assert_eq!(skills(&no_word_of_it), Vec::<&str>::new());
    assert_eq!(
        no_word_of_it["gaps"],
        json!([{ "need": "something else entirely", "reason": "no keyword match" }])
    );

    // What a form declares never finds it: only a skill with metadata is declared.
    let declared_only =
        json!({ "id": "T1", "facts": { "writes_code": true }, "activity": "build" });
    let declared = result(&local_library(), &json!({ "requests": [declared_only] }));
    assert_eq!(skills(&declared), ["rex-code-tdd"]);
}
