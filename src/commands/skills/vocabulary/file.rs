//! The form of `plugin/vocab/terms.json` and `plugin/vocab/aliases.json`, key
//! for key, as serde reads them.

use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Deserialize)]
pub(super) struct TermsFile {
    pub(super) version: String,
    pub(super) kinds: Group,
    pub(super) categories: Group,
    pub(super) facts: FactsFile,
    pub(super) scope_keys: ScopeKeys,
    pub(super) activities: Group,
    pub(super) touches: Group,
    pub(super) qualities: Group,
    pub(super) artefacts: Group,
}

#[derive(Debug, Deserialize)]
pub(in crate::commands::skills) struct Group {
    /// The header field that takes the terms, such as `claims.activity`.
    pub(super) header: String,
    pub(super) terms: Vec<Term>,
}

#[derive(Debug, Deserialize)]
pub(super) struct Term {
    pub(super) term: String,
}

#[derive(Debug, Deserialize)]
pub(super) struct FactsFile {
    pub(super) terms: Vec<Fact>,
}

#[derive(Debug, Deserialize)]
pub(in crate::commands::skills) struct Fact {
    pub(in crate::commands::skills) term: String,
    #[serde(rename = "type")]
    pub(in crate::commands::skills) value_type: FactType,
    /// The allowed values of a closed fact; `None` for an open fact.
    #[serde(default)]
    pub(super) allowed: Option<Vec<Value>>,
    /// The pattern each value of an open fact matches; `None` when its values
    /// are not checked.
    pub(super) pattern: Option<String>,
    pub(in crate::commands::skills) claimable: bool,
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(in crate::commands::skills) enum FactType {
    Boolean,
    String,
    List,
}

#[derive(Debug, Deserialize)]
pub(super) struct ScopeKeys {
    pub(super) terms: Vec<ScopeKey>,
}

#[derive(Debug, Deserialize)]
pub(super) struct ScopeKey {
    pub(super) term: String,
    pub(super) fact: String,
}

#[derive(Debug, Deserialize)]
pub(super) struct AliasesFile {
    pub(super) version: String,
    pub(super) vocabulary: String,
    pub(super) aliases: Vec<Alias>,
    pub(super) broader_terms: Vec<BroaderTerm>,
    pub(super) value_aliases: Vec<ValueAlias>,
}

/// A group of terms, named as both files name it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TermGroup {
    Kinds,
    Categories,
    Activities,
    Touches,
    Qualities,
    Artefacts,
}

/// What an alias word is to its term.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Relation {
    /// The word means the term.
    Synonym,
    /// The word is one case of the term.
    Narrower,
    /// The word covers the term and other terms.
    Broader,
}

/// One row of the alias table: a free word and the term it maps onto.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Alias {
    /// Lower case, with single spaces between its words.
    pub word: String,
    pub relation: Relation,
    pub group: TermGroup,
    pub term: String,
}

/// A common full name of an allowed value of a closed fact, such as
/// `typescript` for the language `ts`. It means the value.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ValueAlias {
    /// Lower case, with single spaces between its words.
    pub word: String,
    pub fact: String,
    pub value: String,
}

/// One term and the broader term it sits under, such as `latency` under the
/// category `performance`.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct BroaderTerm {
    pub group: TermGroup,
    pub term: String,
    pub broader_group: TermGroup,
    pub broader_term: String,
}
