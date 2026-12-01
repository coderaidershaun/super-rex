//! The shared vocabulary of skill headers, embedded in the binary and read
//! once: what `rex skills check` holds a header to and what a search request reads.

mod file;
mod header;
mod request;

pub use file::{Alias, BroaderTerm, Relation, TermGroup, ValueAlias};
pub(in crate::commands::skills) use file::{Fact, FactType, Group};

use std::sync::LazyLock;

use file::{AliasesFile, ScopeKey, TermsFile};
use header::ID_PATTERN;

/// The `terms.json` the binary embeds, as text, for a reader that needs the
/// file's own JSON rather than its terms.
pub(in crate::commands::skills) const TERMS_JSON: &str =
    include_str!("../../../../plugin/vocab/terms.json");
const ALIASES_JSON: &str = include_str!("../../../../plugin/vocab/aliases.json");

static VOCABULARY: LazyLock<Vocabulary> = LazyLock::new(|| {
    let terms: TermsFile = serde_json::from_str(TERMS_JSON)
        .expect("the embedded plugin/vocab/terms.json must have the form its contract gives");
    let aliases: AliasesFile = serde_json::from_str(ALIASES_JSON)
        .expect("the embedded plugin/vocab/aliases.json must have the form its contract gives");
    for fact in &terms.facts.terms {
        if let Some(pattern) = &fact.pattern {
            assert_eq!(
                pattern, ID_PATTERN,
                "rex skills check cannot check the pattern of the fact `{}`",
                fact.term
            );
        }
    }
    assert_eq!(
        aliases.vocabulary, terms.version,
        "the embedded alias table must be written for the embedded terms version"
    );
    Vocabulary {
        terms_version: terms.version,
        aliases_version: aliases.version,
        kinds: terms.kinds,
        categories: terms.categories,
        activities: terms.activities,
        touches: terms.touches,
        qualities: terms.qualities,
        artefacts: terms.artefacts,
        facts: terms.facts.terms,
        scope_keys: terms.scope_keys.terms,
        aliases: aliases.aliases,
        broader_terms: aliases.broader_terms,
        value_aliases: aliases.value_aliases,
    }
});

/// The terms of `plugin/vocab/terms.json` and the table of
/// `plugin/vocab/aliases.json`.
#[derive(Debug)]
pub struct Vocabulary {
    terms_version: String,
    aliases_version: String,
    kinds: Group,
    categories: Group,
    activities: Group,
    touches: Group,
    qualities: Group,
    artefacts: Group,
    facts: Vec<Fact>,
    scope_keys: Vec<ScopeKey>,
    aliases: Vec<Alias>,
    broader_terms: Vec<BroaderTerm>,
    value_aliases: Vec<ValueAlias>,
}

impl Vocabulary {
    #[must_use]
    pub fn embedded() -> &'static Vocabulary {
        &VOCABULARY
    }

    /// The group of terms that `group` names.
    fn group(&self, group: TermGroup) -> &Group {
        match group {
            TermGroup::Kinds => &self.kinds,
            TermGroup::Categories => &self.categories,
            TermGroup::Activities => &self.activities,
            TermGroup::Touches => &self.touches,
            TermGroup::Qualities => &self.qualities,
            TermGroup::Artefacts => &self.artefacts,
        }
    }
}

/// The top-level `version` of the embedded `terms.json`, which a library
/// server reports as the vocabulary of the library embedded in the binary.
pub(in crate::commands::skills) fn embedded_version() -> String {
    Vocabulary::embedded().terms_version().to_owned()
}
