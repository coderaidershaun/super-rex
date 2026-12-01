//! The header side of the vocabulary: which terms a `metadata` map may claim,
//! which fact a scope key checks, and what is wrong with one value of a fact.

use serde_json::Value;
use yaml_rust2::Yaml;

use super::{Fact, FactType, Group, Vocabulary};

/// The one value pattern the vocabulary uses today: a role id.
pub(super) const ID_PATTERN: &str = "^[a-z0-9][a-z0-9-]*$";

impl Vocabulary {
    /// The terms that the header field `kind` takes.
    pub(in crate::commands::skills) fn kinds(&self) -> &Group {
        &self.kinds
    }

    /// The terms that the header field `category` takes.
    pub(in crate::commands::skills) fn categories(&self) -> &Group {
        &self.categories
    }

    /// The group of terms that the claims field `claims.<field>` takes, such
    /// as `activities` for `activity`. `None` for `facts`, which takes facts.
    pub(in crate::commands::skills) fn claims_group(&self, field: &str) -> Option<&Group> {
        let header = format!("claims.{field}");
        [
            &self.activities,
            &self.touches,
            &self.qualities,
            &self.artefacts,
        ]
        .into_iter()
        .find(|group| group.header == header)
    }

    pub(in crate::commands::skills) fn fact(&self, term: &str) -> Option<&Fact> {
        self.facts.iter().find(|fact| fact.term == term)
    }

    /// The fact that the scope key `term` is checked against.
    pub(in crate::commands::skills) fn scope_fact(&self, term: &str) -> Option<&Fact> {
        let key = self.scope_keys.iter().find(|key| key.term == term)?;
        self.fact(&key.fact)
    }

    pub(in crate::commands::skills) fn scope_key_list(&self) -> String {
        let terms: Vec<&str> = self
            .scope_keys
            .iter()
            .map(|key| key.term.as_str())
            .collect();
        terms.join(", ")
    }
}

impl Group {
    pub(in crate::commands::skills) fn has(&self, term: &str) -> bool {
        self.terms.iter().any(|known| known.term == term)
    }

    /// The group's terms, joined by `, `, for a message.
    pub(in crate::commands::skills) fn list(&self) -> String {
        let terms: Vec<&str> = self.terms.iter().map(|known| known.term.as_str()).collect();
        terms.join(", ")
    }
}

impl Fact {
    /// What is wrong with one value of this fact, as the words that follow
    /// "holds" in a message, or `None` when the value is allowed. `shown` is
    /// the value as a message names it.
    pub(in crate::commands::skills) fn value_problem(
        &self,
        value: &Yaml,
        shown: &str,
    ) -> Option<String> {
        let is_boolean = self.takes_booleans();
        let text = match value {
            Yaml::Boolean(_) if is_boolean => None,
            Yaml::String(text) if !is_boolean => Some(text),
            _ => return Some(format!("{shown}, which is not {}", self.item_type())),
        };
        if let Some(allowed) = &self.allowed {
            let as_json = match text {
                Some(text) => Value::String(text.clone()),
                None => Value::Bool(value.as_bool().unwrap_or_default()),
            };
            return (!allowed.contains(&as_json))
                .then(|| format!("{shown}, which is not one of {}", self.allowed_list()));
        }
        let breaks_pattern = self.pattern.is_some() && text.is_some_and(|text| !is_id(text));
        breaks_pattern.then(|| format!("{shown}, which does not match {ID_PATTERN}"))
    }

    /// The YAML type of one value of this fact, for a message.
    pub(in crate::commands::skills) fn item_type(&self) -> &'static str {
        if self.takes_booleans() {
            "true or false"
        } else {
            "text"
        }
    }

    fn takes_booleans(&self) -> bool {
        self.value_type == FactType::Boolean
    }

    fn allowed_list(&self) -> String {
        let values: Vec<String> = self
            .allowed
            .iter()
            .flatten()
            .map(|value| match value {
                Value::String(text) => text.clone(),
                other => other.to_string(),
            })
            .collect();
        values.join(", ")
    }
}

/// True when `value` matches [`ID_PATTERN`].
fn is_id(value: &str) -> bool {
    let mut bytes = value.bytes();
    let starts_well = bytes
        .next()
        .is_some_and(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit());
    starts_well
        && bytes.all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}
