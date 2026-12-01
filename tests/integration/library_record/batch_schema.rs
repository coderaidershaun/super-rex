//! The batch schema that the mod writes its events by names the kinds and keys of
//! the record with the keys `rex ingest` reads, so the two halves meet on one form.

use serde_json::Value;

use super::record_ingest::{SEARCH_RECORD, shared_batch};

const SCHEMA: &str = "fixtures/shared/ingest/batch.schema.json";
const RECORD_TWO: &str = "fixtures/shared/ingest/batch-record-2.json";

fn rule_of<'a>(schema: &'a Value, kind: &str) -> &'a Value {
    schema["properties"]["events"]["items"]["allOf"]
        .as_array()
        .unwrap()
        .iter()
        .find(|rule| rule["if"]["properties"]["kind"]["const"] == kind)
        .unwrap_or_else(|| panic!("no rule for {kind}"))
}

/// Each object of `sent` has every key the schema object requires and no key
/// it does not name, down through every array and object the schema describes.
/// A null where the schema allows one has no keys to check.
fn has_the_keys(sent: &Value, schema: &Value, at: &str) {
    let may_be_null = schema["type"]
        .as_array()
        .is_some_and(|types| types.iter().any(|name| name == "null"));
    if sent.is_null() && may_be_null {
        return;
    }
    if schema["additionalProperties"] == Value::Bool(false) {
        let object = sent
            .as_object()
            .unwrap_or_else(|| panic!("{at} is not an object"));
        for key in schema["required"].as_array().unwrap() {
            let key = key.as_str().unwrap();
            assert!(object.contains_key(key), "{at} lacks {key}");
        }
        for key in object.keys() {
            assert!(
                schema["properties"].get(key).is_some(),
                "{at} has {key}, which the schema does not name"
            );
        }
        for (key, value) in sent.as_object().unwrap() {
            has_the_keys(value, &schema["properties"][key], &format!("{at}.{key}"));
        }
    }
    if let (Some(items), Some(sent)) = (schema.get("items"), sent.as_array()) {
        for (index, item) in sent.iter().enumerate() {
            has_the_keys(item, items, &format!("{at}[{index}]"));
        }
    }
}

#[test]
fn the_schema_names_both_kinds_with_the_keys_of_the_example_batch() {
    let schema = shared_batch(SCHEMA);
    let kinds = &schema["properties"]["events"]["items"]["properties"]["kind"]["enum"];
    let batch = shared_batch(SEARCH_RECORD);

    for kind in ["job.library", "search.record"] {
        assert!(
            kinds.as_array().unwrap().iter().any(|known| known == kind),
            "{kind} in the kind list"
        );
        let rule = rule_of(&schema, kind);
        let sent: Vec<&Value> = batch["events"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|event| event["kind"] == kind)
            .collect();
        assert!(!sent.is_empty(), "the example batch sends {kind}");
        for event in sent {
            has_the_keys(&event["data"], &rule["then"]["properties"]["data"], kind);
        }
    }
}

#[test]
fn facts_capped_is_an_optional_boolean_of_each_request() {
    let schema = shared_batch(SCHEMA);
    let request = &rule_of(&schema, "search.record")["then"]["properties"]["data"]["properties"]["requests"]
        ["items"];

    assert_eq!(request["properties"]["facts_capped"]["type"], "boolean");
    let required = request["required"].as_array().unwrap();
    assert!(!required.iter().any(|key| key == "facts_capped"));
}

#[test]
fn a_tier_is_one_of_the_three_lookups() {
    let schema = shared_batch(SCHEMA);
    let rule = rule_of(&schema, "search.record");
    let tier = &rule["then"]["properties"]["data"]["properties"]["requests"]["items"]["properties"]
        ["candidates"]["items"]["properties"]["tier"];

    assert_eq!(tier["enum"], serde_json::json!(["A", "B", "C"]));
}

/// The schema of the `data` of `kind`.
fn data_of<'a>(schema: &'a Value, kind: &str) -> &'a Value {
    &rule_of(schema, kind)["then"]["properties"]["data"]
}

#[test]
fn the_schema_names_each_key_of_the_record_two_example_batch() {
    let schema = shared_batch(SCHEMA);
    let batch = shared_batch(RECORD_TWO);

    for kind in [
        "search.record",
        "decision",
        "job.plan",
        "job.amend",
        "skill.open",
    ] {
        let sent: Vec<&Value> = batch["events"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|event| event["kind"] == kind)
            .collect();
        assert!(!sent.is_empty(), "the example batch sends {kind}");
        for event in sent {
            has_the_keys(&event["data"], data_of(&schema, kind), kind);
        }
    }
}

// A mod from before record version 2 sends none of these keys, and its batches must
// still fit, so the schema may name them but not ask for them.
#[test]
fn each_key_of_record_two_is_named_and_none_is_required() {
    let schema = shared_batch(SCHEMA);
    let decision = data_of(&schema, "decision");
    let plan = data_of(&schema, "job.plan");
    let amend = data_of(&schema, "job.amend");
    let open = data_of(&schema, "skill.open");
    let item_of = |data: &'_ Value| {
        data["properties"]["tasks"]["items"]["properties"]["open_when"]["items"].clone()
    };
    let new_keys = [
        ("decision", decision.clone(), "candidate"),
        ("decision", decision.clone(), "declared_by"),
        ("job.plan open_when", item_of(plan), "origin"),
        (
            "job.plan manifest",
            plan["properties"]["manifest"]["items"].clone(),
            "library",
        ),
        ("job.amend", amend.clone(), "manifest"),
        ("job.amend open_when", item_of(amend), "origin"),
        (
            "job.amend manifest",
            amend["properties"]["manifest"]["items"].clone(),
            "library",
        ),
        ("skill.open", open.clone(), "library"),
        ("skill.open", open.clone(), "changed"),
    ];

    for (place, object, key) in new_keys {
        assert!(
            object["properties"].get(key).is_some(),
            "{place} names {key}"
        );
        let required = object["required"].as_array().unwrap();
        assert!(
            !required.iter().any(|name| name == key),
            "{place} asks for {key}"
        );
    }
}

#[test]
fn the_lists_of_record_two_hold_the_new_values_and_no_plain_read() {
    let schema = shared_batch(SCHEMA);
    let source_of = |kind: &str| {
        data_of(&schema, kind)["properties"]["manifest"]["items"]["properties"]["source"]["enum"]
            .clone()
    };

    assert_eq!(
        data_of(&schema, "decision")["properties"]["source"]["enum"],
        serde_json::json!([
            "rule",
            "declared",
            "keyword",
            "decision-agent",
            "override",
            "plan"
        ])
    );
    for kind in ["job.plan", "job.amend"] {
        assert_eq!(
            source_of(kind),
            serde_json::json!(["main", "plugin", "user", "worktree", "project"]),
            "{kind}"
        );
    }
    assert_eq!(
        data_of(&schema, "skill.open")["properties"]["how"]["enum"],
        serde_json::json!(["attached", "rex_skill"])
    );
}
