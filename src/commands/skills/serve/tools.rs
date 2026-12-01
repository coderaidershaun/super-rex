//! The three library tools: `head`, `search` and `get`, behind one dispatch.

use std::collections::BTreeSet;
use std::path::PathBuf;

use serde_json::{Value, json};

use crate::commands::skills::library::{Libraries, ReadError, VocabularySource, library_version};
use crate::commands::skills::search::{self, Index, IndexVersion, SearchError, SearchRequest};
use crate::hash::sha256_hex;

const PROTOCOL: &str = "skills/1";

/// A failed call, as the `{ code, message }` text of an `isError` result.
#[derive(Debug)]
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
            "description": "The library's name, version and size. Cheap; call it when a job opens. include adds parts: \"vocabulary\", the terms a request form is filled from; \"names\", the name of each skill served; \"skipped\", the folders left out because they hold no SKILL.md.",
            "inputSchema": { "type": "object", "properties": {
                "include": { "type": "array", "items": { "type": "string", "enum": ["vocabulary", "names", "skipped"] } }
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
        Ok(value) => ok_result(&value),
        Err(error) => error_result(&error),
    }
}

fn ok_result(value: &Value) -> Value {
    json!({ "content": [{ "type": "text", "text": value.to_string() }], "isError": false })
}

fn error_result(error: &ToolError) -> Value {
    let value = json!({ "code": error.code, "message": error.message });
    json!({ "content": [{ "type": "text", "text": value.to_string() }], "isError": true })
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

/// The five fields that every answer has, then each part that `include`
/// names, in the order `terms`, `names`, `skipped`.
fn head(libraries: &Libraries, arguments: &Value) -> Result<Value, ToolError> {
    let include = Include::of(arguments)?;
    let unreadable =
        |error: &dyn std::fmt::Display| ToolError::new("unreadable", error.to_string());
    let files = libraries
        .served_files()
        .map_err(|error| unreadable(&error))?;
    let vocabulary = libraries
        .vocabulary_version()
        .map_err(|error| unreadable(&error))?;

    let skills = skill_names(&files);

    let mut answer = json!({
        "protocol": PROTOCOL,
        "library": libraries.name(),
        "version": library_version(files, vocabulary.as_deref()),
        "skills": skills.len(),
        "vocabulary": vocabulary,
    });
    if include.has_terms {
        let terms = VocabularySource::served_by(libraries)
            .terms()
            .map_err(|error| unreadable(&error))?;
        answer["terms"] = Value::Object(terms);
    }
    if include.has_names {
        answer["names"] = json!(skills);
    }
    if include.has_skipped {
        let folders = libraries
            .skipped_folders()
            .map_err(|error| unreadable(&error))?;
        answer["skipped"] = json!(folder_names(&folders));
    }
    Ok(answer)
}

/// The name of each served skill, in name order, each once. The paths are in
/// another order: `alpha-b/SKILL.md` sorts before `alpha/SKILL.md`.
fn skill_names(files: &[(String, String)]) -> Vec<String> {
    let names: BTreeSet<&str> = files
        .iter()
        .filter_map(|(path, _)| path.split('/').next())
        .collect();
    names.into_iter().map(str::to_owned).collect()
}

/// The name of each folder, sorted, each once: two served folders may both
/// hold a folder of one name.
fn folder_names(folders: &[PathBuf]) -> Vec<String> {
    let names: BTreeSet<String> = folders
        .iter()
        .filter_map(|folder| folder.file_name())
        .map(|name| name.to_string_lossy().into_owned())
        .collect();
    names.into_iter().collect()
}

/// The parts of a `head` answer that the caller asked for beside its five fields.
#[derive(Debug, Default)]
struct Include {
    has_terms: bool,
    has_names: bool,
    has_skipped: bool,
}

impl Include {
    /// A missing or null `include` names nothing; any other value than a list
    /// of known names is refused, so a client never takes a missing part for
    /// an empty one.
    fn of(arguments: &Value) -> Result<Include, ToolError> {
        let bad = |message: String| ToolError::new("bad_arguments", message);
        let names = match arguments.get("include") {
            None | Some(Value::Null) => return Ok(Include::default()),
            Some(Value::Array(names)) => names,
            Some(other) => {
                return Err(bad(format!(
                    "`include` must be a list of names, got {other}"
                )));
            }
        };
        let mut include = Include::default();
        for name in names {
            match name.as_str() {
                Some("vocabulary") => include.has_terms = true,
                Some("names") => include.has_names = true,
                Some("skipped") => include.has_skipped = true,
                _ => {
                    return Err(bad(format!(
                        "`include` may hold only \"vocabulary\", \"names\" and \"skipped\", got {name}"
                    )));
                }
            }
        }
        Ok(include)
    }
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
