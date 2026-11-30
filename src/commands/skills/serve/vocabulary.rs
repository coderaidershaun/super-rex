//! The shared vocabulary that `head` reports, its version and on request its terms: the copy
//! embedded in the binary, or `vocab/terms.json` beside a library folder.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

use super::ServeError;
use super::library::{Libraries, Library};
use crate::commands::skills::metadata;

/// The same file that the embedded version is read from.
const EMBEDDED_TERMS_JSON: &str = include_str!("../../../../plugin/vocab/terms.json");

/// Where a library's vocabulary version comes from.
pub(super) enum Vocabulary {
    /// The `terms.json` that the binary embeds, for the embedded library.
    Embedded,
    /// The `vocab/terms.json` beside the first folder, which may not exist.
    Beside(PathBuf),
    /// A first folder with no parent, so nothing can sit beside it.
    Missing,
}

impl Vocabulary {
    pub(super) fn beside(folder: &Path) -> Vocabulary {
        folder.parent().map_or(Vocabulary::Missing, |parent| {
            Vocabulary::Beside(parent.join("vocab/terms.json"))
        })
    }

    /// The vocabulary of `libraries`, found the way they found it when they opened.
    pub(super) fn served_by(libraries: &Libraries) -> Vocabulary {
        match libraries.library(0) {
            Library::Embedded => Vocabulary::Embedded,
            Library::Folder { root, .. } => Vocabulary::beside(root),
        }
    }

    /// The version, or `None` when no vocabulary file sits beside the folder.
    pub(super) fn version(&self) -> Result<Option<String>, ServeError> {
        match self {
            Vocabulary::Embedded => Ok(Some(metadata::embedded_version())),
            Vocabulary::Beside(path) => version_of(path),
            Vocabulary::Missing => Ok(None),
        }
    }

    /// Each group of terms, keyed by its name as `terms.json` holds it: every
    /// top-level entry whose value is an object. Empty when there is no file.
    pub(super) fn terms(&self) -> Result<Map<String, Value>, ServeError> {
        let value = match self {
            Vocabulary::Embedded => Some(
                serde_json::from_str(EMBEDDED_TERMS_JSON)
                    .expect("the embedded plugin/vocab/terms.json must be JSON"),
            ),
            Vocabulary::Beside(path) => read(path)?,
            Vocabulary::Missing => None,
        };
        let Some(Value::Object(top)) = value else {
            return Ok(Map::new());
        };
        Ok(top
            .into_iter()
            .filter(|(_, group)| group.is_object())
            .collect())
    }
}

/// The top-level `"version"` string of the file at `path`. A file that does not
/// exist gives `None`; a file that cannot be read, is not JSON, or has no string
/// `version` is an error, because a silent `None` would change the library's
/// version without a trace.
fn version_of(path: &Path) -> Result<Option<String>, ServeError> {
    let Some(value) = read(path)? else {
        return Ok(None);
    };
    match value.get("version").and_then(Value::as_str) {
        Some(version) => Ok(Some(version.to_string())),
        None => Err(ServeError::VocabularyInvalid {
            path: path.to_path_buf(),
            reason: "it has no top-level string \"version\"".to_string(),
        }),
    }
}

/// The file at `path` as JSON, or `None` when it does not exist.
fn read(path: &Path) -> Result<Option<Value>, ServeError> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(source) if source.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(source) => {
            return Err(ServeError::VocabularyRead {
                path: path.to_path_buf(),
                source,
            });
        }
    };
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|error| ServeError::VocabularyInvalid {
            path: path.to_path_buf(),
            reason: error.to_string(),
        })
}
