//! The shared vocabulary that `head` reports, its version and on request its terms: the copy
//! embedded in the binary, or `vocab/terms.json` beside a library folder.

use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

use super::{Libraries, Library, LibraryError};
use crate::commands::skills::vocabulary::{TERMS_JSON, embedded_version};
use crate::optional_file::read_if_present;

/// Where a library's vocabulary version comes from.
#[derive(Debug)]
pub(in crate::commands::skills) enum VocabularySource {
    /// The `terms.json` that the binary embeds, for the embedded library.
    Embedded,
    /// The `vocab/terms.json` beside the first folder, which may not exist.
    Beside(PathBuf),
    /// A first folder with no parent, so nothing can sit beside it.
    Missing,
}

impl VocabularySource {
    pub(super) fn beside(folder: &Path) -> VocabularySource {
        folder.parent().map_or(VocabularySource::Missing, |parent| {
            VocabularySource::Beside(parent.join("vocab/terms.json"))
        })
    }

    /// The vocabulary of `libraries`, found the way they found it when they opened.
    pub(in crate::commands::skills) fn served_by(libraries: &Libraries) -> VocabularySource {
        match libraries.library(0) {
            Library::Embedded => VocabularySource::Embedded,
            Library::Folder { root, .. } => VocabularySource::beside(root),
        }
    }

    /// The version, or `None` when no vocabulary file sits beside the folder.
    pub(super) fn version(&self) -> Result<Option<String>, LibraryError> {
        match self {
            VocabularySource::Embedded => Ok(Some(embedded_version())),
            VocabularySource::Beside(path) => version_of(path),
            VocabularySource::Missing => Ok(None),
        }
    }

    /// Each group of terms, keyed by its name as `terms.json` holds it: every
    /// top-level entry whose value is an object. Empty when there is no file.
    pub(in crate::commands::skills) fn terms(&self) -> Result<Map<String, Value>, LibraryError> {
        let value = match self {
            VocabularySource::Embedded => Some(
                serde_json::from_str(TERMS_JSON)
                    .expect("the embedded plugin/vocab/terms.json must be JSON"),
            ),
            VocabularySource::Beside(path) => read(path)?,
            VocabularySource::Missing => None,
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
fn version_of(path: &Path) -> Result<Option<String>, LibraryError> {
    let Some(value) = read(path)? else {
        return Ok(None);
    };
    match value.get("version").and_then(Value::as_str) {
        Some(version) => Ok(Some(version.to_string())),
        None => Err(LibraryError::VocabularyInvalid {
            path: path.to_path_buf(),
            reason: "it has no top-level string \"version\"".to_string(),
        }),
    }
}

/// The file at `path` as JSON, or `None` when it does not exist.
fn read(path: &Path) -> Result<Option<Value>, LibraryError> {
    let read = read_if_present(path).map_err(|source| LibraryError::VocabularyRead {
        path: path.to_path_buf(),
        source,
    });
    let Some(bytes) = read? else {
        return Ok(None);
    };
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|error| LibraryError::VocabularyInvalid {
            path: path.to_path_buf(),
            reason: error.to_string(),
        })
}
