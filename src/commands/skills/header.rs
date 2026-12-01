//! Reads the header at the top of a `SKILL.md`, with its `metadata` map.
//! Listing and checking skills both read it here, so they see the same fields.

use std::fs;
use std::path::Path;

use yaml_rust2::yaml::Hash;
use yaml_rust2::{ScanError, Yaml, YamlLoader};

/// The keys of the `metadata` map that a skill library search reads. Claude
/// Code treats `metadata` as free-form, so any other key, such as `author`,
/// is left alone.
pub(super) const METADATA_KEYS: [&str; 12] = [
    "kind",
    "category",
    "claims",
    "placement",
    "scope",
    "not_when",
    "intents",
    "files",
    "open_when",
    "requires",
    "replaces",
    "max_topics",
];

/// A `SKILL.md` cut at its header. Line ends are LF.
#[derive(Debug)]
pub(super) struct Parts {
    /// The lines between the opening and the closing `---`.
    pub(super) header: String,
    /// Everything after the closing `---` line.
    pub(super) body: String,
}

impl Parts {
    /// Cuts `text` at its header. `None` when line 1 is not exactly `---` or
    /// no later line is exactly `---`.
    pub(super) fn split(text: &str) -> Option<Parts> {
        let text = text.replace("\r\n", "\n");
        let rest = text.strip_prefix("---\n")?;
        let mut offset = 0;
        for line in rest.split_inclusive('\n') {
            if line.strip_suffix('\n').unwrap_or(line) == "---" {
                return Some(Parts {
                    header: rest[..offset].to_owned(),
                    body: rest[offset + line.len()..].to_owned(),
                });
            }
            offset += line.len();
        }
        None
    }
}

/// Why a header could not be read as a YAML mapping.
#[derive(Debug)]
pub(super) enum HeaderError {
    Yaml(ScanError),
    NotMapping,
}

/// The parsed header, with the lines it was written as.
#[derive(Debug)]
pub(super) struct Header {
    fields: Hash,
    written: String,
}

impl Header {
    /// Parses the header lines that [`Parts::split`] gives.
    pub(super) fn parse(header: &str) -> Result<Header, HeaderError> {
        let documents = YamlLoader::load_from_str(header).map_err(HeaderError::Yaml)?;
        match documents.into_iter().next() {
            Some(Yaml::Hash(fields)) => Ok(Header {
                fields,
                written: header.to_owned(),
            }),
            _ => Err(HeaderError::NotMapping),
        }
    }

    /// The header of a whole `SKILL.md`, or `None` when it has no header or
    /// the header is not a YAML mapping.
    pub(super) fn of_skill_file(text: &str) -> Option<Header> {
        let parts = Parts::split(text)?;
        Header::parse(&parts.header).ok()
    }

    /// The header of the `SKILL.md` at `path`, or `None` when the file cannot
    /// be read or [`Header::of_skill_file`] finds no header. Bytes that are not
    /// UTF-8 are read as U+FFFD.
    pub(super) fn of_skill_path(path: &Path) -> Option<Header> {
        let bytes = fs::read(path).ok()?;
        Header::of_skill_file(&String::from_utf8_lossy(&bytes))
    }

    pub(super) fn value(&self, key: &str) -> Option<&Yaml> {
        self.fields.get(&Yaml::String(key.to_owned()))
    }

    /// The `metadata` map, or `None` when the header has none, it is not a
    /// map, or it holds none of [`METADATA_KEYS`].
    pub(super) fn metadata(&self) -> Option<Metadata<'_>> {
        let Some(Yaml::Hash(map)) = self.value("metadata") else {
            return None;
        };
        let metadata = Metadata(map);
        METADATA_KEYS
            .iter()
            .any(|key| metadata.get(key).is_some())
            .then_some(metadata)
    }

    /// The value of `key` as one line of text, or `None` when it is missing or
    /// is not a string.
    pub(super) fn text(&self, key: &str) -> Option<String> {
        self.value(key)?.as_str().map(one_line)
    }

    /// Every key in written order. A key that is not a string is shown as
    /// YAML's debug form, so that a check can still name it.
    pub(super) fn keys(&self) -> Vec<String> {
        self.fields
            .keys()
            .map(|key| match key {
                Yaml::String(key) => key.clone(),
                other => format!("{other:?}"),
            })
            .collect()
    }

    /// The text of `key` as written, when its value is plain (it starts on
    /// the key's own line and not with a quote or a block mark). The lines
    /// that continue a plain value are joined on, so the text can be compared
    /// with what YAML gave back.
    pub(super) fn written_plain_text(&self, key: &str) -> Option<String> {
        let mut lines = self.written.lines();
        let first = lines.find_map(|line| line.strip_prefix(key)?.strip_prefix(':'))?;
        let first = first.trim();
        if first.is_empty() || first.starts_with(['>', '|', '\'', '"']) {
            return None;
        }
        let continued = lines.take_while(|line| line.is_empty() || line.starts_with([' ', '\t']));
        let written: Vec<&str> = std::iter::once(first).chain(continued).collect();
        Some(one_line(&written.join(" ")))
    }
}

/// The `metadata` map of a header that holds a key a search reads.
pub(super) struct Metadata<'a>(&'a Hash);

impl<'a> Metadata<'a> {
    pub(super) fn get(&self, key: &str) -> Option<&'a Yaml> {
        self.0.get(&Yaml::String(key.to_owned()))
    }

    /// The values of the keys of [`METADATA_KEYS`], in written order.
    pub(super) fn search_fields(&self) -> impl Iterator<Item = (&'a str, &'a Yaml)> {
        self.0.iter().filter_map(|(key, value)| {
            let key = key.as_str()?;
            METADATA_KEYS.contains(&key).then_some((key, value))
        })
    }
}

/// Makes each run of spaces, tabs and line ends one space, with no space at
/// either end.
pub(super) fn one_line(text: &str) -> String {
    let words: Vec<&str> = text
        .split([' ', '\t', '\n', '\r'])
        .filter(|word| !word.is_empty())
        .collect();
    words.join(" ")
}
