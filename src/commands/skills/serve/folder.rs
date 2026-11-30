//! One library folder on disk: its skill folders, the listed skills that
//! declare `metadata`, and the files each skill serves.

use std::fs;
use std::io;
use std::path::Path;

use crate::commands::skills;

/// A skill folder name: lower-case letters, digits and hyphens.
pub(super) fn is_skill_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// The name of each skill folder directly in `folder`.
pub(super) fn skill_folder_names(folder: &Path) -> io::Result<Vec<String>> {
    let mut names = Vec::new();
    for entry in fs::read_dir(folder)? {
        let name = entry?.file_name().to_string_lossy().into_owned();
        if is_skill_name(&name) && is_skill_folder(&folder.join(&name)) {
            names.push(name);
        }
    }
    Ok(names)
}

/// A listed skill joins the library only when its header declares
/// `metadata`, so that a skill meant only for a person's slash command never
/// reaches an agent through search.
pub(super) fn declares_metadata(folder: &Path) -> bool {
    skills::has_metadata(&folder.join(skills::SKILL_FILE))
}

/// A real folder (not a symbolic link) that holds a real `SKILL.md`.
pub(super) fn is_skill_folder(folder: &Path) -> bool {
    is_real_folder(folder) && has_real_skill_file(folder)
}

pub(super) fn is_real_folder(folder: &Path) -> bool {
    fs::symlink_metadata(folder).is_ok_and(|meta| meta.is_dir())
}

pub(super) fn has_real_skill_file(folder: &Path) -> bool {
    fs::symlink_metadata(folder.join("SKILL.md")).is_ok_and(|meta| meta.is_file())
}

/// The served set of one skill folder: every real file below it, as a path
/// with `/` between its parts. Hidden names and symbolic links are left out at
/// any depth, so nothing outside the folder and nothing unhashed is served.
pub(super) fn served_paths(folder: &Path) -> io::Result<Vec<String>> {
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
