//! The three library tools: `head`, `search` and `get`, behind one dispatch.

use serde_json::{Value, json};

use super::library::{Libraries, ReadError, library_version, sha256_hex};
use super::vocabulary::Vocabulary;
use crate::commands::skills::search::{self, Index, IndexVersion, SearchError, SearchRequest};

const PROTOCOL: &str = "skills/1";

/// A failed call, as the `{ code, message }` text of an `isError` result.
struct ToolError {
    code: &'static str,
    message: String,
}

impl ToolError {
    fn new(code: &'static str, message: impl Into<String>) -> ToolError {
        ToolError {
            code,
            message: message.into(),
        }
    }
}

pub(super) fn list() -> Value {
    json!([
        {
            "name": "head",
            "description": "The library's name, version and size. Cheap; call it when a job opens. With include [\"vocabulary\"], also the terms a request form is filled from.",
            "inputSchema": { "type": "object", "properties": {
                "include": { "type": "array", "items": { "type": "string", "enum": ["vocabulary"] } }
            } }
        },
        {
            "name": "search",
            "description": "Find skills for one or more request forms. Returns cards, never skill text.",
            "inputSchema": { "type": "object", "properties": {
                "requests": { "type": "array", "items": { "type": "object" } },
                "limit": { "type": "integer", "minimum": 1 },
                "cursor": { "type": ["string", "null"] },
                "kinds": { "type": ["array", "null"], "items": { "type": "string" } },
                "categories": { "type": ["array", "null"], "items": { "type": "string" } },
                "token_budget": { "type": "integer", "minimum": 1 },
                "keep_hashes": { "type": "boolean" }
            }, "required": ["requests"] }
        },
        {
            "name": "get",
            "description": "One skill file and its SHA-256.",
            "inputSchema": { "type": "object", "properties": {
                "skill": { "type": "string" },
                "file": { "type": "string" }
            }, "required": ["skill", "file"] }
        }
    ])
}

/// Run the tool that a `tools/call` names and wrap its answer as a tool result.
pub(super) fn call(libraries: &Libraries, params: &Value) -> Value {
    let name = params.get("name").and_then(Value::as_str).unwrap_or("");
    let arguments = params.get("arguments").unwrap_or(&Value::Null);
    let outcome = match name {
        "head" => head(libraries, arguments),
        "search" => search(libraries, arguments),
        "get" => get(libraries, arguments),
        other => Err(ToolError::new("unknown_tool", format!("no tool {other}"))),
    };
    match outcome {
        Ok(value) => result(&value, false),
        Err(error) => result(
            &json!({ "code": error.code, "message": error.message }),
            true,
        ),
    }
}

fn result(value: &Value, is_error: bool) -> Value {
    json!({ "content": [{ "type": "text", "text": value.to_string() }], "isError": is_error })
}

/// The same answer as `rex skills search`: the index and its version come
/// from one scan of the disk on each call, as `head` scans on each call.
fn search(libraries: &Libraries, arguments: &Value) -> Result<Value, ToolError> {
    let answer = || -> Result<Value, SearchError> {
        let request: SearchRequest =
            serde_json::from_value(arguments.clone()).map_err(|error| {
                SearchError::BadArguments {
                    message: error.to_string(),
                }
            })?;
        let mut index = Index::load(libraries)?;
        label_with_served_name(&mut index, libraries);
        let vocabulary = libraries.vocabulary_version()?;
        let version = IndexVersion::of(&index, vocabulary.as_deref());
        let response = search::search(&index, &version, &request)?;
        Ok(serde_json::to_value(&response).expect("an answer of strings and numbers is JSON"))
    };
    answer().map_err(|error| ToolError::new(error.code(), error.to_string()))
}

/// Gives the first library's skills the name `head` reports, which `--name`
/// may set, in place of its folder name, so a client can match each item to
/// the library it asked. The version reads no name, so it does not change.
fn label_with_served_name(index: &mut Index, libraries: &Libraries) {
    let folder_name = libraries.library(0).name();
    let served_name = libraries.name();
    if folder_name == served_name {
        return;
    }
    for entry in &mut index.skills {
        if entry.library_priority == 0 {
            entry.library = served_name.to_owned();
        }
        // SMELL: `shadowed_by` holds a library's name, not its position, so a
        // later folder with the first folder's base name is renamed too. The
        // index needs to carry the position of the library that shadows.
        if entry.shadowed_by.as_deref() == Some(folder_name.as_str()) {
            entry.shadowed_by = Some(served_name.to_owned());
        }
    }
}

/// Today's five fields, and the vocabulary's terms after them when `include`
/// names `vocabulary`.
fn head(libraries: &Libraries, arguments: &Value) -> Result<Value, ToolError> {
    let has_terms = includes_vocabulary(arguments)?;
    let unreadable =
        |error: &dyn std::fmt::Display| ToolError::new("unreadable", error.to_string());
    let files = libraries
        .served_files()
        .map_err(|error| unreadable(&error))?;
    let vocabulary = libraries
        .vocabulary_version()
        .map_err(|error| unreadable(&error))?;

    let mut skills: Vec<&str> = Vec::new();
    for (path, _) in &files {
        let skill = path.split('/').next().unwrap_or("");
        if skills.last() != Some(&skill) {
            skills.push(skill);
        }
    }
    let skill_count = skills.len();

    let mut answer = json!({
        "protocol": PROTOCOL,
        "library": libraries.name(),
        "version": library_version(files, vocabulary.as_deref()),
        "skills": skill_count,
        "vocabulary": vocabulary,
    });
    if has_terms {
        let terms = Vocabulary::served_by(libraries)
            .terms()
            .map_err(|error| unreadable(&error))?;
        answer["terms"] = Value::Object(terms);
    }
    Ok(answer)
}

/// True when `include` names `vocabulary`. A missing or null `include` names
/// nothing; any other value than a list of known names is refused, so a client
/// never takes a missing part for an empty one.
fn includes_vocabulary(arguments: &Value) -> Result<bool, ToolError> {
    let bad = |message: String| ToolError::new("bad_arguments", message);
    let names = match arguments.get("include") {
        None | Some(Value::Null) => return Ok(false),
        Some(Value::Array(names)) => names,
        Some(other) => {
            return Err(bad(format!(
                "`include` must be a list of names, got {other}"
            )));
        }
    };
    for name in names {
        if name != "vocabulary" {
            return Err(bad(format!(
                "`include` may hold only \"vocabulary\", got {name}"
            )));
        }
    }
    Ok(!names.is_empty())
}

fn get(libraries: &Libraries, arguments: &Value) -> Result<Value, ToolError> {
    let text_argument = |key: &str| {
        arguments
            .get(key)
            .and_then(Value::as_str)
            .ok_or_else(|| ToolError::new("bad_arguments", format!("`{key}` must be a string")))
    };
    let skill = text_argument("skill")?;
    let file = text_argument("file")?;
    let not_found = || ToolError::new("not_found", format!("no file {file:?} in skill {skill:?}"));

    let bytes = libraries.read(skill, file).map_err(|error| match error {
        ReadError::NotFound => not_found(),
        ReadError::Unreadable(message) => ToolError::new("unreadable", message),
    })?;
    let text = String::from_utf8(bytes)
        .map_err(|_| ToolError::new("unreadable", format!("{skill}/{file} is not UTF-8 text")))?;
    Ok(json!({ "skill": skill, "file": file, "sha256": sha256_hex(text.as_bytes()), "text": text }))
}
