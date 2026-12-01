//! The folders (or the embedded copy) that the server and the search read skills from, with shadowing, hashing and safe file reads.

mod folder;
mod vocabulary;

pub(super) use vocabulary::VocabularySource;

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::bundle;
use crate::commands::skills::header::Header;
use crate::hash::sha256_hex;
use folder::{
    declares_metadata, has_real_skill_file, is_real_folder, is_skill_folder, is_skill_name,
    served_paths, skill_folder_names,
};

/// Why the libraries could not be opened, or their vocabulary not read.
#[derive(thiserror::Error, Debug)]
pub enum LibraryError {
    #[error("library folder {} does not exist or is not a folder", path.display())]
    NoLibrary { path: PathBuf },

    #[error("listed skills folder {} does not exist or is not a folder", path.display())]
    NoListedFolder { path: PathBuf },

    #[error("cannot read the vocabulary file {}", path.display())]
    VocabularyRead {
        path: PathBuf,
        #[source]
        source: io::Error,
    },

    #[error("vocabulary file {} is not valid: {reason}", path.display())]
    VocabularyInvalid { path: PathBuf, reason: String },
}

/// The name `head` reports for the library embedded in the binary.
const EMBEDDED_NAME: &str = "super-rex";

#[derive(Debug)]
pub(crate) enum Library {
    /// A folder of skill folders, and the folder of listed skills that joins
    /// it, if any.
    Folder {
        root: PathBuf,
        listed: Option<PathBuf>,
    },
    Embedded,
}

/// Why `get` could not give a file.
#[derive(Debug)]
pub(crate) enum ReadError {
    NotFound,
    Unreadable(String),
}

/// The libraries in priority order. A skill name in an earlier one hides the
/// whole skill of that name in every later one.
#[derive(Debug)]
pub(crate) struct Libraries {
    list: Vec<Library>,
    name: String,
    vocabulary: VocabularySource,
}

/// One skill folder of one library. `library` and `shadowed_by` are positions
/// in the priority order.
#[derive(Debug)]
pub(crate) struct SkillPlace {
    pub(crate) skill: String,
    pub(crate) library: usize,
    /// The earlier library whose skill of the same name hides this one.
    pub(crate) shadowed_by: Option<usize>,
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

impl Libraries {
    /// The libraries of `folders`, or the embedded one when there are none.
    /// `head` reports `name`, or else the first folder's base name. The
    /// skills of `listed` join the first folder, after its own skills.
    pub(crate) fn open(
        name: Option<String>,
        folders: &[PathBuf],
        listed: Option<&Path>,
    ) -> Result<Libraries, LibraryError> {
        if folders.is_empty() {
            return Ok(Libraries {
                list: vec![Library::Embedded],
                name: name.unwrap_or_else(|| EMBEDDED_NAME.to_string()),
                vocabulary: VocabularySource::Embedded,
            });
        }
        let mut list = Vec::new();
        for folder in folders {
            let canonical = folder.canonicalize().ok().filter(|path| path.is_dir());
            let Some(canonical) = canonical else {
                return Err(LibraryError::NoLibrary {
                    path: folder.clone(),
                });
            };
            list.push(Library::Folder {
                root: canonical,
                listed: None,
            });
        }
        if let Some(listed) = listed {
            let canonical = listed.canonicalize().ok().filter(|path| path.is_dir());
            let Some(canonical) = canonical else {
                return Err(LibraryError::NoListedFolder {
                    path: listed.to_path_buf(),
                });
            };
            if let Some(Library::Folder { listed, .. }) = list.first_mut() {
                *listed = Some(canonical);
            }
        }
        let Some(Library::Folder { root: first, .. }) = list.first() else {
            unreachable!("a non-empty folder list gives folder libraries");
        };
        Ok(Libraries {
            name: name.unwrap_or_else(|| folder_name(first)),
            vocabulary: VocabularySource::beside(first),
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
    pub(crate) fn vocabulary_version(&self) -> Result<Option<String>, LibraryError> {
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
            Library::Folder { root, .. } => folder_name(root),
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
            Library::Folder { root, listed } => {
                let mut names = skill_folder_names(root)?;
                if let Some(listed) = listed {
                    for name in skill_folder_names(listed)? {
                        if !names.contains(&name) && declares_metadata(&listed.join(&name)) {
                            names.push(name);
                        }
                    }
                }
                names.sort();
                Ok(names)
            }
        }
    }

    /// The embedded library has none: it is built from skill folders only.
    fn skipped_folders(&self) -> io::Result<Vec<PathBuf>> {
        let Library::Folder { root, .. } = self else {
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
            Library::Folder { .. } => self.skill_folder(skill).is_some(),
        }
    }

    /// The folder of `skill`: in the library folder, or else in the folder of
    /// listed skills.
    pub(crate) fn skill_folder(&self, skill: &str) -> Option<PathBuf> {
        let Library::Folder { root, listed } = self else {
            return None;
        };
        let own = root.join(skill);
        if is_skill_folder(&own) {
            return Some(own);
        }
        let listed = listed.as_ref()?.join(skill);
        (is_skill_folder(&listed) && declares_metadata(&listed)).then_some(listed)
    }

    /// The path of the folder of `skill` from the library folder, with `/`
    /// between its parts, when it is not the skill's name: for a listed skill,
    /// such as `../skills/rex-pr-review`.
    pub(crate) fn path_from_root(&self, skill: &str) -> Option<String> {
        let Library::Folder { root, .. } = self else {
            return None;
        };
        let folder = self.skill_folder(skill)?;
        (folder != root.join(skill)).then(|| relative_path(root, &folder))
    }

    /// The files of one skill as `(path inside the skill, sha256)`: its
    /// served set.
    pub(crate) fn files(&self, skill: &str) -> io::Result<Vec<(String, String)>> {
        match self {
            Library::Embedded => Ok(embedded_files()
                .filter(|(s, _, _)| s == skill)
                .map(|(_, file, bytes)| (file, sha256_hex(bytes)))
                .collect()),
            Library::Folder { root, .. } => {
                let folder = self.skill_folder(skill).unwrap_or_else(|| root.join(skill));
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
            Library::Folder { root, .. } => {
                let folder = self.skill_folder(skill).unwrap_or_else(|| root.join(skill));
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

/// `to` as a path from `from`, both canonical, with `/` between its parts.
fn relative_path(from: &Path, to: &Path) -> String {
    let from: Vec<_> = from.components().collect();
    let to: Vec<_> = to.components().collect();
    let shared = from
        .iter()
        .zip(&to)
        .take_while(|(left, right)| left == right)
        .count();
    let mut parts = vec!["..".to_owned(); from.len() - shared];
    parts.extend(
        to[shared..]
            .iter()
            .map(|part| part.as_os_str().to_string_lossy().into_owned()),
    );
    parts.join("/")
}

/// The embedded library as `(skill, path inside the skill, bytes)`: the
/// skills of the plugin library, then each listed skill of the plugin that
/// declares `metadata`, as the plugin's server entry serves them.
fn embedded_files() -> impl Iterator<Item = (String, String, &'static [u8])> {
    let library = embedded_skills(bundle::LIBRARY_ROOT);
    let listed = embedded_skills(bundle::SKILLS_ROOT);
    let library_skills: Vec<&str> = library.iter().map(|(skill, _, _)| skill.as_str()).collect();
    let joined: Vec<String> = listed
        .iter()
        .filter(|(skill, file, bytes)| {
            file == "SKILL.md"
                && !library_skills.contains(&skill.as_str())
                && text_declares_metadata(bytes)
        })
        .map(|(skill, _, _)| skill.clone())
        .collect();
    let joined_files = listed
        .into_iter()
        .filter(move |(skill, _, _)| joined.contains(skill));
    library.into_iter().chain(joined_files)
}

/// The files of one embedded root as `(skill, path inside the skill, bytes)`,
/// for each skill that holds a `SKILL.md`.
fn embedded_skills(root: &str) -> Vec<(String, String, &'static [u8])> {
    let root = Path::new(root);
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
        .filter(|(skill, _, _)| skills.contains(skill))
        .collect()
}

fn text_declares_metadata(skill_md: &[u8]) -> bool {
    Header::of_skill_file(&String::from_utf8_lossy(skill_md))
        .is_some_and(|header| header.metadata().is_some())
}
