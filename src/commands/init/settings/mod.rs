//! Merges the permissions, the deny rules and the sub-agent depth into the
//! person's own settings file, so nothing of theirs is lost, and turns off a sandbox an older run set.

mod merge;
mod safety;

use std::fs;
use std::path::Path;

use serde_json::{Map, Value};

use super::error::InitError;
use super::file_change::FileChange;
use super::{InitOptions, MASTER_DEPTH, print_line_to_stderr};
use crate::commands::links::is_symlink;
use crate::commands::worktree::{SETTINGS_FILE, SettingsLock, rex_worktrees, worktrees_root};
use crate::error::RexError;
use crate::optional_file::read_if_present;
use merge::{Merge, warn_kept_value};
use safety::{parent_to_open, permission_settings, turn_old_sandbox_off};

/// The hook commands that rex 0.7 registered. Those commands are gone, so each
/// entry would fail on every event; an entry is rex's when its command is exactly one of these.
const OLD_HOOK_COMMANDS: [&str; 3] = [
    "rex hook >/dev/null 2>&1 || true",
    "rex gate 2>/dev/null || true",
    "rex test-hook 2>/dev/null || true",
];

/// The places of the repo at `cwd` that its settings name, from its
/// canonical path: the job worktrees folder, the worktrees in it, and the
/// folder above the repo when agents may write in it.
#[derive(Debug)]
struct RepoPlaces {
    root: Option<std::path::PathBuf>,
    worktrees: Vec<String>,
    opened_parent: Option<String>,
}

impl RepoPlaces {
    fn of(cwd: &Path) -> Result<Self, RexError> {
        let repo = cwd.canonicalize().map_err(|source| RexError::Io {
            path: cwd.to_path_buf(),
            source,
        })?;
        Ok(Self {
            root: worktrees_root(&repo),
            // A path that is not UTF-8 cannot be written into the file.
            worktrees: rex_worktrees(&repo)
                .iter()
                .filter_map(|dir| dir.to_str().map(str::to_owned))
                .collect(),
            opened_parent: repo.parent().and_then(parent_to_open),
        })
    }
}

/// Make sure the settings file of the repo at `cwd` holds the permissions
/// (the rule that allows every Bash command, the deny rules and the job
/// worktrees) and the sub-agent depth, with no hook entry of rex 0.7 and no
/// sandbox an older run turned on. Each worktree that is gone is taken out,
/// and an old sandbox turned off, with a notice on stderr once the file is
/// written; none of these fails the run. Every other key and value of the
/// person's is kept, in its order, and only what is missing is added. When
/// nothing changes, the file is not written at all. Gives the depth in force
/// after the merge.
///
/// The file is left as it is, and the reason added to `failures`, when it is
/// not a JSON object, cannot be read, or is to be written through a symbolic
/// link. A kept value of the person's that differs from the one rex sets is a
/// warning on stderr.
///
/// # Errors
/// [`RexError::Io`] if the repo folder cannot be found, or the file or its
/// folder cannot be written.
pub(super) fn ensure_settings(
    cwd: &Path,
    options: &InitOptions,
    failures: &mut Vec<InitError>,
) -> Result<(FileChange, u32), RexError> {
    let path = cwd.join(SETTINGS_FILE);
    let places = RepoPlaces::of(cwd)?;
    let to_add = permission_settings(places.opened_parent.as_deref(), &places.worktrees);
    // `rex worktree` writes the same file; the lock keeps one write from
    // dropping the other's.
    let _lock = SettingsLock::take(cwd)?;

    let (mut settings, change) = match read_settings(&path) {
        Err(failure) => {
            failures.push(failure);
            return Ok((FileChange::Unchanged, options.depth.unwrap_or(MASTER_DEPTH)));
        }
        Ok(None) => (Map::new(), FileChange::Created),
        Ok(Some(settings)) => (settings, FileChange::Updated),
    };
    let mut merge = Merge::default();
    merge.is_changed |= remove_old_hooks(&mut settings);
    let mut notices = turn_old_sandbox_off(&mut settings);
    if let Some(root) = &places.root {
        notices.extend(remove_gone_worktrees(
            &mut settings,
            root,
            &places.worktrees,
        ));
    }
    merge.is_changed |= !notices.is_empty();
    merge.object(&mut settings, &to_add, "");
    let depth = merge.depth(&mut settings, options.depth);
    for kept in merge.kept {
        warn_kept_value(kept);
    }
    if !merge.is_changed {
        return Ok((FileChange::Unchanged, depth));
    }

    if let Some(link) = linked_part(cwd) {
        failures.push(InitError::SettingsLinked { link });
        return Ok((FileChange::Unchanged, depth));
    }
    write_settings(&path, &Value::Object(settings))?;
    for notice in notices {
        print_line_to_stderr(&notice);
    }
    Ok((change, depth))
}

/// Takes each hook of rex 0.7 out of `settings`, then each group and event
/// that it leaves empty. Hooks of the person's own stay. True when one was taken out.
fn remove_old_hooks(settings: &mut Map<String, Value>) -> bool {
    let Some(Value::Object(events)) = settings.get_mut("hooks") else {
        return false;
    };
    let mut is_changed = false;
    for groups in events.values_mut() {
        let Value::Array(groups) = groups else {
            continue;
        };
        for group in groups.iter_mut() {
            let Some(Value::Array(hooks)) = group.get_mut("hooks") else {
                continue;
            };
            let before = hooks.len();
            hooks.retain(|hook| !is_old_hook(hook));
            is_changed |= hooks.len() != before;
        }
        groups.retain(
            |group| !matches!(group.get("hooks"), Some(Value::Array(hooks)) if hooks.is_empty()),
        );
    }
    if !is_changed {
        return false;
    }
    events.retain(|_, groups| !matches!(groups, Value::Array(groups) if groups.is_empty()));
    if events.is_empty() {
        settings.remove("hooks");
    }
    true
}

/// Takes out of `permissions.additionalDirectories` each entry inside `root`,
/// the job worktrees folder, that is not one of `live`, the worktrees there
/// now: the worktree was removed, or a job stopped before it removed it.
/// An entry outside `root` is the person's and stays. Gives one notice for
/// each entry taken out.
fn remove_gone_worktrees(
    settings: &mut Map<String, Value>,
    root: &Path,
    live: &[String],
) -> Vec<String> {
    let Some(Value::Array(entries)) = settings
        .get_mut("permissions")
        .and_then(|permissions| permissions.get_mut("additionalDirectories"))
    else {
        return Vec::new();
    };
    let mut notices = Vec::new();
    entries.retain(|entry| {
        let Some(text) = entry.as_str() else {
            return true;
        };
        let path = Path::new(text);
        let is_gone = path != root && path.starts_with(root) && !live.iter().any(|dir| dir == text);
        if is_gone {
            notices.push(format!(
                "rex init: removed {entry} from permissions.additionalDirectories in {SETTINGS_FILE}: it is no longer a worktree of this repo."
            ));
        }
        !is_gone
    });
    notices
}

fn is_old_hook(hook: &Value) -> bool {
    hook.get("command")
        .and_then(Value::as_str)
        .is_some_and(|command| OLD_HOOK_COMMANDS.contains(&command))
}

/// The part of the settings path that is a symbolic link, as messages name
/// it, or `None` when neither is one. A write through either would land on
/// whatever the link points at.
fn linked_part(cwd: &Path) -> Option<&'static str> {
    [SETTINGS_FILE, ".claude"]
        .into_iter()
        .find(|part| is_symlink(&cwd.join(part)))
}

/// The person's settings, or `None` when there is no file. A link is read
/// through, which changes nothing.
///
/// # Errors
/// The failure that names why the file cannot be merged: it cannot be read,
/// it is not JSON, or its top level is not an object.
fn read_settings(path: &Path) -> Result<Option<Map<String, Value>>, InitError> {
    let read = read_if_present(path).map_err(|source| InitError::SettingsUnreadable { source });
    let Some(bytes) = read? else {
        return Ok(None);
    };
    match serde_json::from_slice(&bytes) {
        Ok(Value::Object(settings)) => Ok(Some(settings)),
        Ok(_) => Err(InitError::SettingsNotObject),
        Err(source) => Err(InitError::SettingsNotJson { source }),
    }
}

/// Write `settings` as pretty JSON, in place, creating `.claude` if needed.
fn write_settings(path: &Path, settings: &Value) -> Result<(), RexError> {
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(|source| RexError::Io {
            path: folder.to_path_buf(),
            source,
        })?;
    }
    // `{:#}` prints a JSON value as pretty JSON with a 2-space indent. A
    // value printed into a string cannot fail, so there is no error to handle.
    let text = format!("{settings:#}\n");
    fs::write(path, text).map_err(|source| RexError::Io {
        path: path.to_path_buf(),
        source,
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn object(value: Value) -> Map<String, Value> {
        let Value::Object(map) = value else {
            panic!("not an object")
        };
        map
    }

    #[test]
    fn only_entries_inside_the_worktrees_folder_that_are_gone_are_taken_out() {
        let mut settings = object(json!({
            "permissions": { "additionalDirectories": [
                "/p", "/p/app.worktrees", "/p/app.worktrees/live", "/p/app.worktrees/gone",
                "/p/app.worktrees-other/x", 7
            ] }
        }));

        let notices = remove_gone_worktrees(
            &mut settings,
            Path::new("/p/app.worktrees"),
            &["/p/app.worktrees/live".to_owned()],
        );

        assert_eq!(notices.len(), 1, "got: {notices:?}");
        assert_eq!(
            settings["permissions"]["additionalDirectories"],
            json!([
                "/p",
                "/p/app.worktrees",
                "/p/app.worktrees/live",
                "/p/app.worktrees-other/x",
                7
            ])
        );
    }
}
