//! The folders (or the embedded copy) that the server and the search read skills from, with shadowing, hashing and safe file reads.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use super::ServeError;
use super::vocabulary::Vocabulary;
use crate::bundle;

/// The name `head` reports for the library embedded in the binary.
const EMBEDDED_NAME: &str = "super-rex";

pub(crate) enum Library {
    Folder(PathBuf),
    Embedded,
}

/// Why `get` could not give a file.
pub(crate) enum ReadError {
    NotFound,
    Unreadable(String),
}

/// The libraries in priority order. A skill name in an earlier one hides the
/// whole skill of that name in every later one.
pub(crate) struct Libraries {
    list: Vec<Library>,
    name: String,
    vocabulary: Vocabulary,
}

/// One skill folder of one library. `library` and `shadowed_by` are positions
/// in the priority order.
pub(crate) struct SkillPlace {
    pub(crate) skill: String,
    pub(crate) library: usize,
    /// The earlier library whose skill of the same name hides this one.
    pub(crate) shadowed_by: Option<usize>,
}

pub(super) fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// The `version` that `head` reports and every search answer carries:
/// `sha256:` and the SHA-256 of this text, in UTF-8. One line `<skill>/<file>`,
/// a tab, the file's lower-case hex SHA-256 and a newline for each served
/// file, sorted by that path as bytes; then the line `vocabulary`, a tab, the
/// vocabulary version (empty when there is none) and a newline.
pub(crate) fn library_version(
    mut files: Vec<(String, String)>,
    vocabulary: Option<&str>,
) -> String {
    files.sort();
    let mut preimage = String::new();
    for (path, sha) in &files {
        preimage.push_str(&format!("{path}\t{sha}\n"));
    }
    preimage.push_str(&format!("vocabulary\t{}\n", vocabulary.unwrap_or("")));
    format!("sha256:{}", sha256_hex(preimage.as_bytes()))
}

/// A skill folder name: lower-case letters, digits and hyphens.
pub(super) fn is_skill_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

impl Libraries {
    /// The libraries of `folders`, or the embedded one when there are none.
    /// `head` reports `name`, or else the first folder's base name.
    pub(crate) fn open(name: Option<String>, folders: &[PathBuf]) -> Result<Libraries, ServeError> {
        if folders.is_empty() {
            return Ok(Libraries {
                list: vec![Library::Embedded],
                name: name.unwrap_or_else(|| EMBEDDED_NAME.to_string()),
                vocabulary: Vocabulary::Embedded,
            });
        }
        let mut list = Vec::new();
        for folder in folders {
            let canonical = folder.canonicalize().ok().filter(|path| path.is_dir());
            let Some(canonical) = canonical else {
                return Err(ServeError::NoLibrary {
                    path: folder.clone(),
                });
            };
            list.push(Library::Folder(canonical));
        }
        let Some(Library::Folder(first)) = list.first() else {
            unreachable!("a non-empty folder list gives folder libraries");
        };
        Ok(Libraries {
            name: name.unwrap_or_else(|| folder_name(first)),
            vocabulary: Vocabulary::beside(first),
            list,
        })
    }

    pub(crate) fn name(&self) -> &str {
        &self.name
    }

    /// The library at `position` in the priority order.
    pub(crate) fn library(&self, position: usize) -> &Library {
        &self.list[position]
    }

    /// The vocabulary version, or `None` for a folder with no
    /// `vocab/terms.json` beside it.
    pub(crate) fn vocabulary_version(&self) -> Result<Option<String>, ServeError> {
        self.vocabulary.version()
    }

    /// Every skill folder of every library, in priority order and then name
    /// order, each marked with the earlier library that hides it, if any.
    pub(crate) fn skill_places(&self) -> io::Result<Vec<SkillPlace>> {
        let mut owners: BTreeMap<String, usize> = BTreeMap::new();
        let mut places = Vec::new();
        for (position, library) in self.list.iter().enumerate() {
            for skill in library.skill_names()? {
                let owner = *owners.entry(skill.clone()).or_insert(position);
                places.push(SkillPlace {
                    skill,
                    library: position,
                    shadowed_by: (owner != position).then_some(owner),
                });
            }
        }
        Ok(places)
    }

    /// Each folder directly in a library folder that has a skill's name but
    /// holds no `SKILL.md`, so no tool serves it: in priority order, then by
    /// name.
    pub(super) fn skipped_folders(&self) -> io::Result<Vec<PathBuf>> {
        let mut folders = Vec::new();
        for library in &self.list {
            folders.extend(library.skipped_folders()?);
        }
        Ok(folders)
    }

    /// Every served file as `(<skill>/<file>, file sha256)`, sorted by path:
    /// the files of the first library that has each skill.
    pub(super) fn served_files(&self) -> io::Result<Vec<(String, String)>> {
        let mut files = Vec::new();
        for place in self.skill_places()? {
            if place.shadowed_by.is_some() {
                continue;
            }
            let skill = &place.skill;
            for (file, sha) in self.library(place.library).files(skill)? {
                files.push((format!("{skill}/{file}"), sha));
            }
        }
        files.sort();
        Ok(files)
    }

    /// The text of `file` in `skill`, from the first library that has the skill.
    pub(super) fn read(&self, skill: &str, file: &str) -> Result<Vec<u8>, ReadError> {
        if !is_skill_name(skill) || !is_plain_relative(file) {
            return Err(ReadError::NotFound);
        }
        for library in &self.list {
            if library.has_skill(skill) {
                return library.read(skill, file);
            }
        }
        Err(ReadError::NotFound)
    }
}

fn folder_name(path: &Path) -> String {
    path.file_name().map_or_else(
        || "library".to_string(),
        |name| name.to_string_lossy().into_owned(),
    )
}

/// A relative file path with no `.`, `..` or hidden component, so `..` never
/// reaches the file system and `.DS_Store` is never given out.
fn is_plain_relative(file: &str) -> bool {
    !file.is_empty()
        && !file.starts_with(['/', '\\'])
        && !Path::new(file).is_absolute()
        && file
            .split(['/', '\\'])
            .all(|part| !part.is_empty() && !part.starts_with('.'))
}

impl Library {
    /// The name a search gives this library: its folder name, or the name of
    /// the embedded library.
    pub(crate) fn name(&self) -> String {
        match self {
            Library::Folder(path) => folder_name(path),
            Library::Embedded => EMBEDDED_NAME.to_string(),
        }
    }

    fn skill_names(&self) -> io::Result<Vec<String>> {
        match self {
            Library::Embedded => {
                let mut names: Vec<String> = embedded_files()
                    .filter(|(_, file, _)| file == "SKILL.md")
                    .map(|(skill, _, _)| skill)
                    .collect();
                names.sort();
                Ok(names)
            }
            Library::Folder(root) => {
                let mut names = Vec::new();
                for entry in fs::read_dir(root)? {
                    let name = entry?.file_name().to_string_lossy().into_owned();
                    if is_skill_name(&name) && is_skill_folder(&root.join(&name)) {
                        names.push(name);
                    }
                }
                names.sort();
                Ok(names)
            }
        }
    }

    /// The embedded library has none: it is built from skill folders only.
    fn skipped_folders(&self) -> io::Result<Vec<PathBuf>> {
        let Library::Folder(root) = self else {
            return Ok(Vec::new());
        };
        let mut folders = Vec::new();
        for entry in fs::read_dir(root)? {
            let name = entry?.file_name().to_string_lossy().into_owned();
            let folder = root.join(&name);
            if is_skill_name(&name) && is_real_folder(&folder) && !has_real_skill_file(&folder) {
                folders.push(folder);
            }
        }
        folders.sort();
        Ok(folders)
    }

    fn has_skill(&self, skill: &str) -> bool {
        match self {
            Library::Embedded => embedded_files().any(|(s, f, _)| s == skill && f == "SKILL.md"),
            Library::Folder(root) => is_skill_folder(&root.join(skill)),
        }
    }

    /// The files of one skill as `(path inside the skill, sha256)`: its
    /// served set.
    pub(crate) fn files(&self, skill: &str) -> io::Result<Vec<(String, String)>> {
        match self {
            Library::Embedded => Ok(embedded_files()
                .filter(|(s, _, _)| s == skill)
                .map(|(_, file, bytes)| (file, sha256_hex(bytes)))
                .collect()),
            Library::Folder(root) => {
                let folder = root.join(skill);
                served_paths(&folder)?
                    .into_iter()
                    .map(|file| {
                        let bytes = fs::read(folder.join(&file))?;
                        Ok((file, sha256_hex(&bytes)))
                    })
                    .collect()
            }
        }
    }

    /// One file of the served set of `skill`, so `get` gives exactly the
    /// files that `head` hashes.
    pub(crate) fn read(&self, skill: &str, file: &str) -> Result<Vec<u8>, ReadError> {
        match self {
            Library::Embedded => embedded_files()
                .find(|(s, f, _)| s == skill && f == file)
                .map(|(_, _, bytes)| bytes.to_vec())
                .ok_or(ReadError::NotFound),
            Library::Folder(root) => {
                let folder = root.join(skill);
                let unreadable = |error: io::Error| {
                    ReadError::Unreadable(format!("cannot read {skill}/{file}: {error}"))
                };
                let served = served_paths(&folder).map_err(unreadable)?;
                if !served.iter().any(|path| path == file) {
                    return Err(ReadError::NotFound);
                }
                fs::read(folder.join(file)).map_err(unreadable)
            }
        }
    }
}

/// A real folder (not a symbolic link) that holds a real `SKILL.md`.
fn is_skill_folder(folder: &Path) -> bool {
    is_real_folder(folder) && has_real_skill_file(folder)
}

fn is_real_folder(folder: &Path) -> bool {
    fs::symlink_metadata(folder).is_ok_and(|meta| meta.is_dir())
}

fn has_real_skill_file(folder: &Path) -> bool {
    fs::symlink_metadata(folder.join("SKILL.md")).is_ok_and(|meta| meta.is_file())
}

/// The served set of one skill folder: every real file below it, as a path
/// with `/` between its parts. Hidden names and symbolic links are left out at
/// any depth, so nothing outside the folder and nothing unhashed is served.
fn served_paths(folder: &Path) -> io::Result<Vec<String>> {
    let mut paths = Vec::new();
    walk(folder, "", &mut paths)?;
    Ok(paths)
}

fn walk(folder: &Path, prefix: &str, paths: &mut Vec<String>) -> io::Result<()> {
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let kind = entry.file_type()?;
        let relative = format!("{prefix}{name}");
        if kind.is_dir() {
            walk(&entry.path(), &format!("{relative}/"), paths)?;
        } else if kind.is_file() {
            paths.push(relative);
        }
    }
    Ok(())
}

/// The embedded library as `(skill, path inside the skill, bytes)`, for each
/// skill that holds a `SKILL.md`.
fn embedded_files() -> impl Iterator<Item = (String, String, &'static [u8])> {
    let root = Path::new(bundle::LIBRARY_ROOT);
    let all: Vec<(String, String, &'static [u8])> = bundle::walk()
        .into_iter()
        .filter_map(|(path, bytes)| {
            let inside = path.strip_prefix(root).ok()?;
            let (skill, file) = inside.to_str()?.split_once('/')?;
            Some((skill.to_string(), file.to_string(), bytes))
        })
        .collect();
    let skills: Vec<String> = all
        .iter()
        .filter(|(_, file, _)| file == "SKILL.md")
        .map(|(skill, _, _)| skill.clone())
        .collect();
    all.into_iter()
        .filter(move |(skill, _, _)| skills.contains(skill))
}
