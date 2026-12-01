//! `rex skills`: lists the skills an agent can choose from, checks skills against the rules for
//! their header and text, serves and searches a skill library, and recalls its last version.

mod check;
mod header;
mod intents;
mod last_version;
mod library;
mod list;
mod metadata;
mod references;
mod rules;
pub mod search;
mod serve;
mod vocabulary;

pub use references::KnownSkills;
pub use rules::{Finding, Rule, Skill, SkillFile, check_skill};

use std::io;
use std::path::{Path, PathBuf};

use crate::error::{CommandError, FailureClass, RexError};
use crate::store::StoreError;

use header::Header;

/// The file that makes a folder a skill.
const SKILL_FILE: &str = "SKILL.md";

/// The folders of a repo, and of the user's home for the first, that `rex skills list` reads.
pub(crate) const REPO_SKILLS_FOLDER: &str = ".claude/skills";
pub(crate) const REPO_LIBRARY_FOLDER: &str = ".rex/skills";

/// The `description` of the `SKILL.md` at `skill_file`, as one line (the text
/// `rex skills list` prints). `None` when the file cannot be read, has no
/// header, the header is not valid YAML, or `description` is missing or not a
/// string. Fits the `describe` argument of `store::orchestrator::index_all`.
pub fn describe(skill_file: &Path) -> Option<String> {
    Header::of_skill_path(skill_file)?.text("description")
}

/// True when the `SKILL.md` at `skill_file` has a `metadata` map that holds a
/// key a skill library search reads.
pub fn has_metadata(skill_file: &Path) -> bool {
    Header::of_skill_path(skill_file).is_some_and(|header| header.metadata().is_some())
}

/// List the skills, or check a skill file.
#[derive(clap::Args, Debug)]
pub struct SkillsOptions {
    #[command(subcommand)]
    pub command: SkillsCommand,
}

/// The commands of `rex skills`.
#[derive(clap::Subcommand, Debug)]
pub enum SkillsCommand {
    /// Print each skill's name, description and when to use it.
    #[command(
        after_help = "Looks in the repo's .claude/skills (source=repo), the repo's skill library in .rex/skills (source=library), and $HOME/.claude/skills (source=user), then lists the plugin's skills (source=plugin) and its skill library (source=plugin-library), which this binary holds, with path=plugin. shadowed=yes marks a repo skill that a user skill of the same name replaces, and a plugin library skill that a repo library skill of the same name replaces. The libraries of .rex/config.json are not listed; search them with rex_skill_search."
    )]
    List {
        /// Print the list as one JSON line.
        #[arg(long)]
        json: bool,
    },

    /// Check skills against the rules for their header and text.
    #[command(
        after_help = "Prints `ok <path>` for each skill that passes, and `<path>: <rule>: <what is wrong>` for each finding. Exits 1 when there is at least one finding. A skill file that the text names as `<skill>/<file>.md` must be in plugin/skills or plugin/library of the plugin, in the repo's .rex/skills, or beside a skill that is checked."
    )]
    Check {
        /// A `SKILL.md` file, a skill folder, or a folder of skill folders.
        #[arg(required = true)]
        paths: Vec<PathBuf>,

        /// A folder of other skills to search among when each intent phrase
        /// must find its own skill. Give it more than once for several.
        #[arg(long = "pool")]
        pools: Vec<PathBuf>,
    },

    /// Serve a skill library to an MCP client over stdin and stdout.
    #[command(
        after_help = "Answers the tools head, search and get, one JSON-RPC message per line. Give --library more than once for several folders, first one wins when a skill name repeats. With no --library, serves the library embedded in this binary."
    )]
    Serve {
        /// The name `head` reports; the first folder's base name, or super-rex, when left out.
        #[arg(long)]
        name: Option<String>,
        /// A folder of skill folders.
        #[arg(long = "library")]
        libraries: Vec<PathBuf>,
        /// A folder of listed skills, such as plugin/skills: each one whose header declares `metadata` joins the first --library folder; the others are left out.
        #[arg(long, requires = "libraries")]
        listed: Option<PathBuf>,
    },

    /// Search a skill library with request forms, as the search tool of `rex skills serve` does.
    #[command(
        after_help = "Reads the arguments of the search tool as one JSON object on stdin: requests, limit, cursor, kinds, categories, token_budget and keep_hashes. Prints the answer as one JSON line. Give --library more than once for several folders, first one wins when a skill name repeats. With no --library, searches the library embedded in this binary."
    )]
    Search {
        /// A folder of skill folders.
        #[arg(long = "library")]
        libraries: Vec<PathBuf>,
        /// A folder of listed skills, such as plugin/skills: each one whose header declares `metadata` joins the first --library folder; the others are left out.
        #[arg(long, requires = "libraries")]
        listed: Option<PathBuf>,
        /// For measurement: the share of the best keyword score that a keyword candidate must reach, above 0 and at most 1, in place of the built-in 0.5.
        #[arg(long = "keyword-ratio", value_name = "SHARE")]
        keyword_ratio: Option<f64>,
        /// For measurement: add `score` and `best_score` to each tier C item.
        #[arg(long = "keyword-scores")]
        keyword_scores: bool,
    },

    /// Print the static index of a skill library as JSON, to publish beside it.
    #[command(
        after_help = "Prints one JSON document: each served skill with its name, type, description, url and sha256 digest, and the fields a search reads. Give --library more than once for several folders, first one wins when a skill name repeats. With no --library, indexes the library embedded in this binary."
    )]
    Index {
        /// A folder of skill folders.
        #[arg(long = "library")]
        libraries: Vec<PathBuf>,
        /// A folder of listed skills, such as plugin/skills: each one whose header declares `metadata` joins the first --library folder; the others are left out.
        #[arg(long, requires = "libraries")]
        listed: Option<PathBuf>,
    },

    /// Print the newest version of a skill library that a job of the store recorded.
    #[command(
        after_help = "Prints `library=<name>`, `version=<the newest version a job recorded, or none>` and `job=<that job, or none>`. Reads the repo's store as the other store commands do, and fails as they do when there is none."
    )]
    LastVersion {
        /// The library's name, as `head` answers it, such as super-rex.
        #[arg(long)]
        library: String,
    },
}

/// Failure of `rex skills`.
#[derive(thiserror::Error, Debug)]
pub enum SkillsError {
    #[error("cannot read {}", path.display())]
    Read {
        path: PathBuf,
        #[source]
        source: io::Error,
    },

    #[error("{} does not exist", path.display())]
    Missing { path: PathBuf },

    #[error("{} is a folder with no SKILL.md and no skill folder in it", path.display())]
    NoSkillFile { path: PathBuf },

    #[error("{} is not named SKILL.md; give a SKILL.md file or a skill folder", path.display())]
    NotSkillFile { path: PathBuf },

    #[error("{findings} findings in {skills_with_findings} of {skills} skills")]
    Findings {
        findings: usize,
        skills_with_findings: usize,
        skills: usize,
    },

    #[error("failed to write the skills as JSON")]
    Json {
        #[source]
        source: serde_json::Error,
    },

    #[error(transparent)]
    Rex(#[from] RexError),

    #[error(transparent)]
    Serve(#[from] serve::ServeError),

    #[error(transparent)]
    Search(#[from] search::SearchError),

    #[error(transparent)]
    Store(#[from] StoreError),
}

impl SkillsError {
    fn read(path: &Path) -> impl FnOnce(io::Error) -> SkillsError {
        let path = path.to_path_buf();
        move |source| SkillsError::Read { path, source }
    }
}

impl CommandError for SkillsError {
    fn failure_class(&self) -> FailureClass {
        match self {
            SkillsError::Read { .. } => FailureClass::Retry,
            SkillsError::Missing { .. }
            | SkillsError::NoSkillFile { .. }
            | SkillsError::NotSkillFile { .. }
            | SkillsError::Findings { .. }
            | SkillsError::Json { .. } => FailureClass::Reject,
            SkillsError::Rex(error) => error.failure_class(),
            SkillsError::Serve(_) => FailureClass::Reject,
            SkillsError::Search(error) => error.failure_class(),
            SkillsError::Store(error) => error.failure_class(),
        }
    }

    fn is_usage(&self) -> bool {
        matches!(self, SkillsError::NotSkillFile { .. })
    }

    fn exit_code(&self) -> u8 {
        match self {
            SkillsError::Store(error) => error.exit_code(),
            _ if self.is_usage() => 2,
            _ => 1,
        }
    }

    fn is_bare_line(&self) -> bool {
        matches!(self, SkillsError::Store(error) if error.is_bare_line())
    }
}

/// Run `rex skills list`, `check`, `serve`, `search`, `index` or `last-version`.
///
/// # Errors
/// - [`SkillsError::Read`] if a skills folder or a skill file exists but
///   cannot be read.
/// - [`SkillsError::Missing`], [`SkillsError::NoSkillFile`] or
///   [`SkillsError::NotSkillFile`] if a path given to `check` is not a skill.
/// - [`SkillsError::Findings`] if `check` finds a broken rule.
/// - [`SkillsError::Json`] or [`SkillsError::Rex`] if the output cannot be
///   written.
/// - [`SkillsError::Serve`] or [`SkillsError::Search`] if a library cannot
///   be served, searched or indexed.
/// - [`SkillsError::Store`] if `last-version` finds no store or cannot read it.
pub fn run(cwd: &Path, options: SkillsOptions) -> Result<(), SkillsError> {
    match options.command {
        SkillsCommand::List { json } => list::run(cwd, json),
        SkillsCommand::Check { paths, pools } => check::run(cwd, &paths, &pools),
        SkillsCommand::Serve {
            name,
            libraries,
            listed,
        } => Ok(serve::run(name, &libraries, listed.as_deref())?),
        SkillsCommand::Search {
            libraries,
            listed,
            keyword_ratio,
            keyword_scores,
        } => {
            let settings = search::KeywordSettings::new(keyword_ratio, keyword_scores)?;
            search::run_search(&libraries, listed.as_deref(), &settings)
        }
        SkillsCommand::Index { libraries, listed } => {
            search::run_index(&libraries, listed.as_deref())
        }
        SkillsCommand::LastVersion { library } => last_version::run(cwd, &library),
    }
}
