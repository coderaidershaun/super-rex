//! One module per `rex` command (`catalog` serves `rex commands`, `codebase` also
//! serves `rex smells`), each with a `run` handler, plus the private helpers that
//! the commands share.

// SMELL: this folder holds 21 modules, more than the 12 that one folder may hold.
// Eighteen of them are commands, so the fix is to group commands that belong
// together, as `codebase` groups two, and each such group changes public paths.
pub mod catalog;
pub mod codebase;
pub mod doctor;
pub mod feedback;
pub mod ingest;
pub mod init;
pub mod job;
pub mod jobs;
pub mod limit;
mod links;
pub mod migrate;
pub mod oms;
pub mod recall;
pub mod skills;
pub mod status;
mod stdout;
pub mod test_filter;
mod token_text;
pub mod tree;
pub mod watch;
pub mod worktree;
