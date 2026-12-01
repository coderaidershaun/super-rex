//! Integration tests: each one meets the outside world the way a user or an
//! agent does, through the built `rex` binary or real files that Claude Code wrote.

mod capture;
mod codebase;
mod commands;
mod experience;
mod init;
mod library_record;
mod oms_skills;
mod skills_search;
mod skills_serve;
mod store_jobs;
mod watch;
mod worktree;

use std::path::Path;

use assert_cmd::Command;

/// `rex` run in `cwd`, with none of the variables that pick a store, a session or
/// an effort, so the test machine's own setup cannot reach a test's store.
pub fn rex_in(cwd: &Path) -> Command {
    let mut command = Command::cargo_bin("rex").unwrap();
    command
        .current_dir(cwd)
        .env_remove("REX_STORE")
        .env_remove("CLAUDE_PROJECT_DIR")
        .env_remove("CLAUDE_CODE_SESSION_ID")
        .env_remove("CLAUDE_EFFORT");
    command
}
