//! `rex job show`: prints one job's whole record, with its sub-agent runs, so
//! the builder and the feedback skill read the job from one command.

use std::path::Path;
use std::time::SystemTime;

use super::JobError;
use super::json::{json_record, merge_answer};
use super::record::{self, DeliveryRow, JobRecord, RoleRow};
use super::value::yes_no;
use crate::capture::{self, Cost, JobRuns, Run, TokenTotal};
use crate::commands::limit::SpendLimit;
use crate::commands::stdout::print_to_stdout;
use crate::commands::token_text::cost_usd;
use crate::store::status::Shown;
use crate::store::{JobId, Store, StoreError, StorePaths};

/// Arguments of `rex job show`.
#[derive(clap::Args, Debug)]
#[command(
    after_help = "status is the shown status: running for a planned job with a sub-agent open. stored_status is the status as stored."
)]
pub struct ShowOptions {
    /// The job to show [default: the open job of the main loop of $CLAUDE_CODE_SESSION_ID].
    job: Option<JobId>,

    /// Print the full record as one JSON line.
    #[arg(long)]
    json: bool,
}

/// The job to show: the one named, or the open job of a session.
#[derive(Debug)]
enum Target {
    Job(JobId),
    OpenJobOf(String),
}

/// # Errors
/// - [`JobError::NoJobArgument`] if no job is given and no session is set.
/// - [`JobError::Store`]: the job or the session's open job is not found, or
///   the store fails.
pub(super) fn run(cwd: &Path, options: ShowOptions) -> Result<(), JobError> {
    let target = match options.job {
        Some(job) => Target::Job(job),
        None => Target::OpenJobOf(
            non_empty_var("CLAUDE_CODE_SESSION_ID").ok_or(JobError::NoJobArgument)?,
        ),
    };
    let mut store = Store::open(&StorePaths::discover(cwd)?)?;
    let job = match target {
        Target::Job(job) => job,
        Target::OpenJobOf(session) => {
            store
                .open_job_for_session(&session)?
                .ok_or_else(|| StoreError::NoOpenJob {
                    session,
                    store: store.paths().dir.clone(),
                })?
        }
    };

    let runs = capture::job_runs(&mut store, &job, SystemTime::now())?;
    let record = record::read(store.conn(), store.paths(), &job)?;
    let limit = SpendLimit::of(&store, &job)?;
    let shown = Shown::of(record.status, runs.open);
    let job = ShownJob {
        record,
        shown,
        limit,
        runs,
    };
    let text = if options.json {
        format!("{}\n", json_record(&job))
    } else {
        job.plain_text()
    };
    print_to_stdout(&text)?;
    Ok(())
}

/// An environment variable, where an empty value counts as not set.
fn non_empty_var(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.is_empty())
}

/// One job as `rex job show` prints it: its stored record, its shown status,
/// its spend limit and its runs as they stand now.
#[derive(Debug)]
pub(super) struct ShownJob {
    pub(super) record: JobRecord,
    pub(super) shown: Shown,
    pub(super) limit: SpendLimit,
    pub(super) runs: JobRuns,
}

impl ShownJob {
    fn plain_text(&self) -> String {
        let (record, runs) = (&self.record, &self.runs);
        let mut lines = self.scalar_lines();
        lines.extend(record.roles.iter().map(role_line));
        for (number, delivery) in record.deliveries.iter().enumerate() {
            lines.push(delivery_line(number + 1, delivery));
        }
        lines.push(format!(
            "session {} provisional={}",
            token_pairs(runs.session_tokens, runs.session_cost),
            yes_no(is_provisional(runs.session_tokens)),
        ));
        lines.extend(runs.runs.iter().map(run_line));
        lines.extend(long_field_lines(record));
        lines.push(String::new());
        lines.join("\n")
    }

    /// One `key=value` line for each single value, `outcome` last.
    fn scalar_lines(&self) -> Vec<String> {
        let (record, limit, view) = (&self.record, &self.limit, &self.runs);
        let shown = self.shown;
        let mut scalars = vec![
            ("job", record.id.clone()),
            ("status", shown.to_string()),
            ("stored_status", record.status.to_string()),
            ("origin", record.origin.clone()),
            ("builder", record.builder_agent_id.clone()),
            ("tree", or_none(record.tree_id.as_deref()).to_owned()),
            ("type", or_none(record.work_type.as_deref()).to_owned()),
            ("size", or_none(record.size.as_deref()).to_owned()),
            (
                "consequence",
                or_none(record.consequence.as_deref()).to_owned(),
            ),
            ("languages", record.languages.clone()),
            (
                "duration",
                or_none(record.pref_duration.as_deref()).to_owned(),
            ),
            ("budget", or_none(record.pref_budget.as_deref()).to_owned()),
            (
                "autonomy",
                or_none(record.pref_autonomy.as_deref()).to_owned(),
            ),
            ("merge_agreed", yes_no(record.merge_agreed).to_owned()),
            ("merge", merge_answer(record).unwrap_or("none").to_owned()),
            (
                "merge_source",
                or_none(record.merge_source.as_deref()).to_owned(),
            ),
            ("session", record.session_id.clone()),
            ("repo", or_none(record.repo.as_deref()).to_owned()),
            ("branch", or_none(record.branch.as_deref()).to_owned()),
            ("base", or_none(record.base.as_deref()).to_owned()),
            ("limit_usd", limit_usd(limit)),
            ("limit_source", limit.source.to_string()),
            ("degraded", or_none(record.degraded.as_deref()).to_owned()),
            (
                "builder_model",
                or_none(record.builder_model.as_deref()).to_owned(),
            ),
            (
                "builder_effort",
                or_none(record.builder_effort.as_deref()).to_owned(),
            ),
            (
                "orchestrator",
                or_none(record.orchestrator_name.as_deref()).to_owned(),
            ),
            (
                "orchestrator_version",
                number_or_none(record.orchestrator_version),
            ),
            ("skills", or_none(record.skills.as_deref()).to_owned()),
            ("created_at", record.created_at.clone()),
            ("updated_at", record.updated_at.clone()),
        ];
        scalars.extend(
            TOKEN_SCALARS
                .into_iter()
                .zip(token_values(view.tokens, view.cost)),
        );
        scalars.extend([
            (
                "tokens_provisional",
                yes_no(is_provisional(view.tokens)).to_owned(),
            ),
            ("incomplete", yes_no(view.is_incomplete).to_owned()),
            ("outcome", record.outcome.clone().unwrap_or_default()),
        ]);
        scalars
            .into_iter()
            .map(|(key, value)| format!("{key}={value}"))
            .collect()
    }
}

fn role_line(role: &RoleRow) -> String {
    let skills = or_none(role.skills.as_deref());
    format!(
        "role.{}={} inputs={} demand={} rules={} conflict={} oms_version={} skills={skills}",
        role.role,
        role.agent,
        role.inputs.code(),
        role.demand,
        role.rules,
        role.conflict,
        role.oms_version,
    )
}

fn delivery_line(number: usize, delivery: &DeliveryRow) -> String {
    format!(
        "delivery.{number}={} branch={} pr={} merge_agreed={} merge_commit={} repo={}",
        delivery.outcome,
        or_none(delivery.branch.as_deref()),
        or_none(delivery.pr.as_deref()),
        yes_no(delivery.merge_agreed),
        or_none(delivery.merge_commit.as_deref()),
        delivery.repo,
    )
}

fn run_line(run: &Run) -> String {
    let skills = match run.skills_opened.as_deref() {
        None | Some([]) => "none".to_owned(),
        Some(skills) => skills.join(","),
    };
    format!(
        "run.{}={} parent={} role={} agent={} ran={}/{} skills={skills} {} provisional={}",
        run.agent_id,
        run.state.name(),
        run.parent_agent_id.as_deref().unwrap_or("main"),
        or_none(run.role.as_deref()),
        or_none(run.agent_type.as_deref()),
        or_none(run.model_ran.as_deref()),
        or_none(run.effort_ran.as_deref()),
        token_pairs(run.tokens, run.cost),
        yes_no(is_provisional(run.tokens)),
    )
}

/// The fields that can hold several lines: a `<key>:` line, then each line of
/// the text indented by two spaces.
fn long_field_lines(record: &JobRecord) -> Vec<String> {
    let mut fields = vec![
        ("request".to_owned(), Some(record.request.as_str())),
        ("restatement".to_owned(), record.restatement.as_deref()),
        ("breakdown".to_owned(), record.breakdown.as_deref()),
        (
            "experience_recalled".to_owned(),
            record.experience_recalled.as_deref(),
        ),
    ];
    for (number, delivery) in record.deliveries.iter().enumerate() {
        if let Some(note) = &delivery.note {
            fields.push((format!("delivery.{}.note", number + 1), Some(note)));
        }
    }
    let mut lines = Vec::new();
    for (key, value) in fields {
        lines.push(format!("{key}:"));
        for line in value.unwrap_or_default().lines() {
            lines.push(format!("  {line}"));
        }
    }
    lines
}

/// The limit in dollars, with six decimals as every amount `rex` prints.
fn limit_usd(limit: &SpendLimit) -> String {
    cost_usd(&limit_cost(limit))
}

/// The limit as an amount, so it turns into dollars the way every cost does.
pub(super) fn limit_cost(limit: &SpendLimit) -> Cost {
    Cost {
        nanodollars: limit.nanodollars,
        unpriced_requests: 0,
    }
}

/// The keys of a total's figures, in their order.
const TOKEN_KEYS: [&str; 7] = [
    "input",
    "cache_write",
    "cache_read",
    "output",
    "cache_hit",
    "cost_usd",
    "unpriced_requests",
];

/// The same keys as job scalars.
const TOKEN_SCALARS: [&str; 7] = [
    "tokens_input",
    "tokens_cache_write",
    "tokens_cache_read",
    "tokens_output",
    "tokens_cache_hit",
    "cost_usd",
    "cost_unpriced_requests",
];

/// A total's figures in the order of [`TOKEN_KEYS`]: the four counts, the hit %
/// (`90%`, `none` with no prompt token), the cost in dollars and the requests it
/// leaves out for want of a price. All `none` when the total is unknown.
fn token_values(total: TokenTotal, cost: Option<Cost>) -> [String; 7] {
    let (TokenTotal::Provisional(counts) | TokenTotal::Final(counts)) = total else {
        return ["none"; 7].map(str::to_owned);
    };
    let none = || "none".to_owned();
    [
        counts.input.to_string(),
        counts.cache_creation.to_string(),
        counts.cache_read.to_string(),
        counts.output.to_string(),
        counts
            .cache_hit_percent()
            .map_or_else(none, |percent| format!("{percent}%")),
        cost.as_ref().map_or_else(none, cost_usd),
        cost.map_or_else(none, |cost| cost.unpriced_requests.to_string()),
    ]
}

/// `input=30 cache_write=78405 cache_read=762619 output=13483 cache_hit=90%
/// cost_usd=0.441392 unpriced_requests=0`.
fn token_pairs(total: TokenTotal, cost: Option<Cost>) -> String {
    TOKEN_KEYS
        .into_iter()
        .zip(token_values(total, cost))
        .map(|(key, value)| format!("{key}={value}"))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Only a provisional total may still grow. An unknown total is not provisional, as in `rex jobs --json`.
fn is_provisional(total: TokenTotal) -> bool {
    matches!(total, TokenTotal::Provisional(_))
}

fn or_none(value: Option<&str>) -> &str {
    value.unwrap_or("none")
}

fn number_or_none(value: Option<i64>) -> String {
    value.map_or_else(|| "none".to_owned(), |number| number.to_string())
}
