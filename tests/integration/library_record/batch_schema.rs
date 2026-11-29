//! The batch schema that the mod writes its events by names both new kinds with
//! the keys `rex ingest` reads, so the two halves meet on one form.

use serde_json::Value;

use super::record_ingest::{SEARCH_RECORD, shared_batch};

const SCHEMA: &str = "fixtures/shared/ingest/batch.schema.json";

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
fn has_the_keys(sent: &Value, schema: &Value, at: &str) {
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
