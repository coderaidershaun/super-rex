//! The request side of the vocabulary: which words are terms, which facts and
//! values exist, and which free words the alias table maps onto a term or value.

use serde_json::Value;

use super::{Alias, BroaderTerm, TermGroup, Vocabulary};

impl Vocabulary {
    /// The `version` of terms.json, which `head` reports as `vocabulary`.
    #[must_use]
    pub fn terms_version(&self) -> &str {
        &self.terms_version
    }

    /// The `version` of aliases.json. A change to the table changes keyword
    /// results, though `head` does not report it.
    #[must_use]
    pub fn aliases_version(&self) -> &str {
        &self.aliases_version
    }

    #[must_use]
    pub fn has_term(&self, group: TermGroup, term: &str) -> bool {
        self.group(group).has(term)
    }

    /// True for a fact name of the vocabulary, such as `writes_code`.
    #[must_use]
    pub fn has_fact(&self, fact: &str) -> bool {
        self.facts.iter().any(|known| known.term == fact)
    }

    /// The allowed text values of a closed fact, such as the languages.
    /// `None` for an open fact, a boolean fact, or a name that is no fact.
    #[must_use]
    pub fn allowed_values(&self, fact: &str) -> Option<Vec<&str>> {
        let allowed = self.fact(fact)?.allowed.as_ref()?;
        let values: Vec<&str> = allowed.iter().filter_map(Value::as_str).collect();
        (values.len() == allowed.len()).then_some(values)
    }

    /// Every row of the alias table, in the order of the file.
    #[must_use]
    pub fn aliases(&self) -> &[Alias] {
        &self.aliases
    }

    /// The rows of `group` whose word is `word`, which must be lower case.
    #[must_use]
    pub fn aliases_of(&self, group: TermGroup, word: &str) -> Vec<&Alias> {
        self.aliases
            .iter()
            .filter(|alias| alias.group == group && alias.word == word)
            .collect()
    }

    /// The allowed value of `fact` that `word` names, when the table maps
    /// it. `word` must be lower case.
    #[must_use]
    pub fn value_of_alias(&self, fact: &str, word: &str) -> Option<&str> {
        let mut aliases = self.value_aliases.iter();
        let alias = aliases.find(|alias| alias.fact == fact && alias.word == word)?;
        Some(alias.value.as_str())
    }

    /// The term that `term` of `group` sits under, when the table names one.
    #[must_use]
    pub fn broader_of(&self, group: TermGroup, term: &str) -> Option<&BroaderTerm> {
        self.broader_terms
            .iter()
            .find(|broader| broader.group == group && broader.term == term)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::skills::vocabulary::Relation;

    #[test]
    fn every_alias_maps_onto_a_term_of_its_own_group() {
        let vocabulary = Vocabulary::embedded();
        let broken: Vec<&Alias> = vocabulary
            .aliases()
            .iter()
            .filter(|alias| !vocabulary.has_term(alias.group, &alias.term))
            .collect();
        assert!(broken.is_empty(), "aliases onto no term: {broken:?}");
    }

    #[test]
    fn every_value_alias_names_an_allowed_value_and_is_none_itself() {
        let vocabulary = Vocabulary::embedded();
        assert!(!vocabulary.value_aliases.is_empty());
        for alias in &vocabulary.value_aliases {
            let allowed = vocabulary
                .allowed_values(&alias.fact)
                .unwrap_or_else(|| panic!("{alias:?} names no closed text fact"));
            assert!(allowed.contains(&alias.value.as_str()), "{alias:?}");
            assert!(!allowed.contains(&alias.word.as_str()), "{alias:?}");
            assert_eq!(alias.word, alias.word.to_lowercase(), "{alias:?}");
        }
    }

    #[test]
    fn every_broader_term_names_two_terms_of_the_vocabulary() {
        let vocabulary = Vocabulary::embedded();
        for broader in &vocabulary.broader_terms {
            assert!(
                vocabulary.has_term(broader.group, &broader.term)
                    && vocabulary.has_term(broader.broader_group, &broader.broader_term),
                "{broader:?} names a term the vocabulary does not hold"
            );
        }
    }

    #[test]
    fn both_embedded_files_load_and_name_their_versions() {
        let vocabulary = Vocabulary::embedded();
        assert!(!vocabulary.terms_version().is_empty());
        assert!(!vocabulary.aliases_version().is_empty());
    }

    #[test]
    fn a_free_word_maps_onto_its_term_and_the_term_sits_under_its_category() {
        let vocabulary = Vocabulary::embedded();

        let p99 = vocabulary.aliases_of(TermGroup::Qualities, "p99");
        let broader = vocabulary.broader_of(TermGroup::Qualities, "latency");

        assert_eq!(
            p99.iter()
                .map(|alias| alias.term.as_str())
                .collect::<Vec<_>>(),
            ["latency"]
        );
        assert_eq!(p99[0].relation, Relation::Synonym);
        let broader = broader.expect("latency sits under a category");
        assert_eq!(
            (broader.broader_group, broader.broader_term.as_str()),
            (TermGroup::Categories, "performance")
        );
        assert!(vocabulary.aliases_of(TermGroup::Touches, "p99").is_empty());
    }

    #[test]
    fn a_word_of_several_terms_maps_onto_each_of_them() {
        let vocabulary = Vocabulary::embedded();

        let tests: Vec<&str> = vocabulary
            .aliases_of(TermGroup::Artefacts, "tests")
            .iter()
            .map(|alias| alias.term.as_str())
            .collect();

        assert_eq!(
            tests,
            [
                "unit-test",
                "contract-test",
                "fitness-test",
                "integration-test"
            ]
        );
    }

    #[test]
    fn languages_is_a_closed_fact_and_role_is_an_open_one() {
        let vocabulary = Vocabulary::embedded();

        let languages = vocabulary
            .allowed_values("languages")
            .expect("languages is closed");

        assert!(languages.contains(&"rust") && languages.contains(&"go"));
        assert!(!languages.contains(&"golang"));
        assert_eq!(vocabulary.value_of_alias("languages", "golang"), Some("go"));
        assert_eq!(vocabulary.value_of_alias("languages", "cobol"), None);
        assert_eq!(vocabulary.allowed_values("role"), None);
        assert_eq!(vocabulary.allowed_values("writes_code"), None);
        assert!(vocabulary.has_fact("repo_dependencies"));
        assert!(!vocabulary.has_fact("frobnicate"));
        assert!(vocabulary.has_term(TermGroup::Kinds, "tool"));
        assert!(!vocabulary.has_term(TermGroup::Touches, "tool"));
    }
}
