//! Merges rex's settings into the person's own: a value of theirs is kept,
//! with a warning where it differs from the one rex sets.

use serde_json::{Map, Value};

use crate::commands::init::{MASTER_DEPTH, print_line_to_stderr};
use crate::commands::worktree::SETTINGS_FILE;

/// The variable of Claude Code that caps how deep sub-agents may start sub-agents.
const DEPTH_VARIABLE: &str = "CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH";

/// A value of the person's that rex left in place although it differs from
/// the one rex sets.
#[derive(Debug)]
pub(super) struct KeptValue {
    /// The keys from the top of the file down to the value, joined by dots.
    key: String,
    found: Value,
    needed: Value,
}

/// The work of one merge of rex's settings into the person's.
#[derive(Debug, Default)]
pub(super) struct Merge {
    pub(super) is_changed: bool,
    pub(super) kept: Vec<KeptValue>,
}

impl Merge {
    /// Sets the depth of `env` and gives the depth in force. `asked`, from
    /// `--depth`, is written as given. With none, a value of the person's of at
    /// least the master depth is kept as it is; a lower one is kept with a
    /// warning, because a master tree needs that depth.
    pub(super) fn depth(&mut self, settings: &mut Map<String, Value>, asked: Option<u32>) -> u32 {
        let env = settings
            .entry("env")
            .or_insert_with(|| Value::Object(Map::new()));
        let Value::Object(env) = env else {
            self.kept.push(KeptValue {
                key: "env".to_owned(),
                found: env.clone(),
                needed: serde_json::json!({ DEPTH_VARIABLE: MASTER_DEPTH.to_string() }),
            });
            return 0;
        };
        let found = env.get(DEPTH_VARIABLE).cloned();
        if asked.is_none()
            && let Some(found) = &found
        {
            let depth = depth_of(found).unwrap_or(0);
            if depth < MASTER_DEPTH {
                warn_low_depth(found);
            }
            return depth;
        }
        let wanted = asked.unwrap_or(MASTER_DEPTH);
        let value = Value::String(wanted.to_string());
        if found.as_ref() != Some(&value) {
            env.insert(DEPTH_VARIABLE.to_owned(), value);
            self.is_changed = true;
        }
        wanted
    }

    /// Add each key of `to_add` that `settings` lacks, after the keys it has,
    /// and merge the values of the keys both have.
    pub(super) fn object(
        &mut self,
        settings: &mut Map<String, Value>,
        to_add: &Map<String, Value>,
        parent_key: &str,
    ) {
        for (name, needed) in to_add {
            let key = if parent_key.is_empty() {
                name.clone()
            } else {
                format!("{parent_key}.{name}")
            };
            if let Some(found) = settings.get_mut(name) {
                self.value(found, needed, key);
            } else {
                settings.insert(name.clone(), needed.clone());
                self.is_changed = true;
            }
        }
    }

    fn value(&mut self, found: &mut Value, needed: &Value, key: String) {
        match (found, needed) {
            (Value::Object(found), Value::Object(needed)) => self.object(found, needed, &key),
            (Value::Array(found), Value::Array(needed)) => {
                for element in needed {
                    if !found.contains(element) {
                        found.push(element.clone());
                        self.is_changed = true;
                    }
                }
            }
            (found, needed) if found == needed => {}
            (found, needed) => self.kept.push(KeptValue {
                key,
                found: found.clone(),
                needed: needed.clone(),
            }),
        }
    }
}

/// The depth of a stored value: a whole number, as text (Claude Code reads
/// environment values as text) or as a JSON number.
fn depth_of(value: &Value) -> Option<u32> {
    match value {
        Value::String(text) => text.trim().parse().ok(),
        Value::Number(number) => number.as_u64().and_then(|n| u32::try_from(n).ok()),
        _ => None,
    }
}

/// A depth below the master's is the person's to keep, so it is a warning that
/// names what it costs.
fn warn_low_depth(found: &Value) {
    print_line_to_stderr(&format!(
        "rex init: warning: kept env.{DEPTH_VARIABLE} = {found} in {SETTINGS_FILE}, below {MASTER_DEPTH}, so /super-rex:orchestration-master refuses to start: its workers start their own sub-agents at depth {MASTER_DEPTH}; run rex init --depth {MASTER_DEPTH} to allow it."
    ));
}

/// Tell the person about a value of theirs that rex kept, with the value
/// SuperRex sets.
pub(super) fn warn_kept_value(kept: KeptValue) {
    let KeptValue { key, found, needed } = kept;
    print_line_to_stderr(&format!(
        "rex init: warning: kept {key} = {found} in {SETTINGS_FILE}; SuperRex sets {needed}."
    ));
}
