//! The JSON form of one job's record, which `rex job show --json` prints and
//! `rex tree show` reuses for each job and question.

use serde_json::{Value, json};

use super::record::{DeliveryRow, FeedbackRow, JobRecord, QuestionRow, RoleRow};
use super::show::{ShownJob, limit_cost};
use super::value::{value_name, yes_no};
use crate::capture::{Cost, Run, TokenTotal};
use crate::commands::limit::SpendLimit;
use crate::ingest::comma_items;
use crate::oms::Level;
use crate::store::status::Shown;

pub(super) fn json_record(job: &ShownJob) -> Value {
    let (record, limit, view) = (&job.record, &job.limit, &job.runs);
    let shown = job.shown;
    let transitions: Vec<Value> = record
        .transitions
        .iter()
        .map(|row| json!({"from": row.from, "to": row.to, "event": row.event, "at": row.at}))
        .collect();
    let decisions: Vec<Value> = record
        .decisions
        .iter()
        .map(|row| {
            json!({
                "assignment_id": row.assignment_id, "subject": row.subject, "item": row.item,
                "value": row.value, "source": row.source, "reason": row.reason, "at": row.at,
            })
        })
        .collect();
    let manifest: Vec<Value> = record
        .manifest
        .iter()
        .map(|row| json!({"skill": row.skill, "file": row.file, "hash": row.hash, "source": row.source}))
        .collect();
    json!({
        "schema": 2,
        "job": json_job(record, shown, limit),
        "transitions": transitions,
        "roles": record.roles.iter().map(json_role).collect::<Vec<_>>(),
        "deliveries": record.deliveries.iter().map(json_delivery).collect::<Vec<_>>(),
        "runs": view.runs.iter().map(json_run).collect::<Vec<_>>(),
        "questions": record.questions.iter().map(json_question).collect::<Vec<_>>(),
        "decisions": decisions,
        "manifest": manifest,
        "tokens": json_total(view.tokens),
        "session_tokens": json_total(view.session_tokens),
        "cost": json_cost(view.cost),
        "session_cost": json_cost(view.session_cost),
        "incomplete": view.is_incomplete,
        "feedback": record.feedback.iter().map(json_feedback).collect::<Vec<_>>(),
    })
}

/// The job object that `rex job show --json` and `rex tree show --json` print.
pub(crate) fn json_job(record: &JobRecord, shown: Shown, limit: &SpendLimit) -> Value {
    let orchestrator = match (&record.orchestrator_name, record.orchestrator_version) {
        (Some(name), version) => json!({"name": name, "version": version}),
        _ => Value::Null,
    };
    json!({
        "id": record.id,
        "status": shown.to_string(),
        "stored_status": record.status.to_string(),
        "origin": record.origin,
        "session_id": record.session_id,
        "builder_agent_id": record.builder_agent_id,
        "tree": record.tree_id,
        "request": record.request,
        "restatement": record.restatement,
        "merge": {
            "answer": merge_answer(record),
            "source": record.merge_source,
            "question": record.merge_question,
        },
        "merge_agreed": record.merge_agreed,
        "policy_hash": record.policy_hash,
        "limit_usd": limit_cost(limit).dollars(),
        "limit_source": limit.source.to_string(),
        "degraded": list(record.degraded.as_deref()),
        "repo": record.repo,
        "branch": record.branch,
        "base": record.base,
        "worktree": record.worktree,
        "work_type": record.work_type,
        "size": record.size,
        "consequence": record.consequence,
        "languages": languages(&record.languages),
        "pref_duration": record.pref_duration,
        "pref_budget": record.pref_budget,
        "pref_autonomy": record.pref_autonomy,
        "builder_model": record.builder_model,
        "builder_effort": record.builder_effort,
        "experience_recalled": record.experience_recalled,
        "breakdown": record.breakdown,
        "orchestrator": orchestrator,
        "skills": list(record.skills.as_deref()),
        "outcome": record.outcome,
        "created_at": record.created_at,
        "updated_at": record.updated_at,
    })
}

/// One question as `rex job show --json` and `rex tree show --json` print it.
pub(crate) fn json_question(row: &QuestionRow) -> Value {
    let options: Value = serde_json::from_str(&row.options).unwrap_or_else(|_| json!([]));
    json!({
        "id": row.id,
        "tree": row.tree_id,
        "job": row.job_id,
        "merge_for": row.merge_for,
        "question": row.question,
        "options": options,
        "recommendation": row.recommendation,
        "category": row.category,
        "asked_at": row.asked_at,
        "answer": row.answer,
        "answer_source": row.answer_source,
        "answered_at": row.answered_at,
    })
}

/// `yes` or `no` once someone has answered, else `None`.
pub(super) fn merge_answer(record: &JobRecord) -> Option<&'static str> {
    record
        .merge_source
        .as_ref()
        .map(|_| yes_no(record.merge_agreed))
}

/// The stored languages as a list; `none` is the empty list.
fn languages(text: &str) -> Value {
    if text == "none" {
        return json!([]);
    }
    list(Some(text))
}

fn json_role(role: &RoleRow) -> Value {
    let level = |level: Option<Level>| level.map(value_name);
    let inputs = role.inputs;
    json!({
        "role": role.role,
        "inputs": {
            "duration": level(inputs.duration),
            "budget": level(inputs.budget),
            "autonomy": level(inputs.autonomy),
            "intelligence": level(inputs.intelligence),
            "reliability": level(inputs.reliability),
            "consequence": level(inputs.consequence),
            "verification": level(inputs.verification),
        },
        "agent": role.agent,
        "demand": role.demand,
        "rules": list(Some(&role.rules)),
        "conflict": match role.conflict.as_str() {
            "none" => json!([]),
            conflict => list(Some(conflict)),
        },
        "oms_version": role.oms_version,
        "skills": list(role.skills.as_deref()),
        "source": role.source,
    })
}

fn json_delivery(delivery: &DeliveryRow) -> Value {
    json!({
        "repo": delivery.repo,
        "branch": delivery.branch,
        "pr": delivery.pr,
        "merge_agreed": delivery.merge_agreed,
        "merge_commit": delivery.merge_commit,
        "outcome": delivery.outcome,
        "note": delivery.note,
        "recorded_at": delivery.recorded_at,
    })
}

fn json_feedback(row: &FeedbackRow) -> Value {
    json!({
        "id": row.id,
        "given_by": row.given_by,
        "said": row.said,
        "verdict": row.verdict,
        "causes": list(row.causes.as_deref()),
        "evidence": row.evidence,
        "lesson": row.lesson,
        "changed_skills": list(row.changed_skills.as_deref()),
        "changed_orchestrators": list(row.changed_orchestrators.as_deref()),
        "created_at": row.created_at,
    })
}

fn json_run(run: &Run) -> Value {
    json!({
        "agent_id": run.agent_id,
        "state": run.state.name(),
        "parent_agent_id": run.parent_agent_id,
        "depth": run.depth,
        "background": run.is_background,
        "role": run.role,
        "tag_job": run.tag_job,
        "agent_type": run.agent_type,
        "model_ran": run.model_ran,
        "effort_ran": run.effort_ran,
        "started_at": run.started_at,
        "stopped_at": run.stopped_at,
        "duration_ms": run.duration_ms,
        "tool_uses": run.tool_uses,
        "lines_added": run.lines_added,
        "lines_removed": run.lines_removed,
        "brief": run.brief,
        "skills_opened": run.skills_opened,
        "final_message": run.final_message,
        "tokens": json_total(run.tokens),
        "cost": json_cost(run.cost),
    })
}

/// A stored comma list as a JSON array; NULL or an empty text, the empty list, is `[]`.
fn list(text: Option<&str>) -> Value {
    json!(comma_items(text))
}

fn json_total(total: TokenTotal) -> Value {
    let (counts, is_provisional) = match total {
        TokenTotal::Unknown => return Value::Null,
        TokenTotal::Provisional(counts) => (counts, true),
        TokenTotal::Final(counts) => (counts, false),
    };
    json!({
        "input": counts.input,
        "output": counts.output,
        "cache_read": counts.cache_read,
        "cache_creation": counts.cache_creation,
        "provisional": is_provisional,
    })
}

/// `{"usd": 0.113724, "unpriced_requests": 0}`, or `null` while the tokens are unknown.
pub(crate) fn json_cost(cost: Option<Cost>) -> Value {
    cost.map_or(Value::Null, |cost| {
        json!({
            "usd": cost.dollars(),
            "unpriced_requests": cost.unpriced_requests,
        })
    })
}
