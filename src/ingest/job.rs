//! The job events of a batch: open, close, and the answers, limits, marks,
//! owners and decisions that change a job's row.

use rusqlite::{ErrorCode, OptionalExtension, params};

use super::batch::Event;
use super::data::{
    CandidateRef, CloseStatus, Decision, JobClose, JobLimit, JobOpen, Level, Mark, MergeAnswer,
    Rebind, Size, WorkType,
};
use super::{Apply, IngestError};
use crate::store::integer::signed;
use crate::store::status::{self, Closed, Event as StatusEvent};
use crate::store::{JobId, StoreError};

/// The version of the classification lists, for the column a job of rex 0.7 had.
const CLASS_VERSION: i64 = 1;

impl Apply<'_> {
    pub(super) fn job_open(&self, event: &Event, data: &JobOpen) -> Result<(), IngestError> {
        let job = event.job()?;
        let inserted = self.tx.execute(
            "INSERT INTO job (id, request, origin, restatement, class_version, work_type, size,
                              consequence, languages, pref_duration, pref_budget, pref_autonomy,
                              merge_agreed, session_id, builder_agent_id, repo, branch, base,
                              worktree, tree_id, limit_nano, limit_source, status, created_at,
                              updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, ?13, ?14, ?15, ?16,
                     ?17, ?18, ?19, ?20, ?21, 'created', ?22, ?22)",
            params![
                job.as_str(),
                data.request,
                data.origin.as_str(),
                data.restatement,
                CLASS_VERSION,
                data.work_type.map(WorkType::as_str),
                data.size.map(Size::as_str),
                data.consequence.map(Level::as_str),
                comma_list(&data.langs).unwrap_or_else(|| "none".to_owned()),
                data.prefs.duration.map(Level::as_str),
                data.prefs.budget.map(Level::as_str),
                data.prefs.autonomy.map(Level::as_str),
                data.owner.session,
                data.owner.builder,
                data.repo,
                data.branch,
                data.base,
                data.worktree,
                data.tree,
                signed(data.limit_nano),
                data.limit_source.as_str(),
                event.at,
            ],
        );
        fits(event, inserted, || {
            format!(
                "job {job} is in the store already, or its owner ({}, {}) has an open job",
                data.owner.session, data.owner.builder
            )
        })?;
        self.tx
            .execute(
                "INSERT INTO job_transition (job_id, from_status, to_status, event, at)
                 VALUES (?1, NULL, 'created', 'job open', ?2)",
                params![job.as_str(), event.at],
            )
            .map_err(StoreError::from)?;
        Ok(())
    }

    pub(super) fn job_close(&self, event: &Event, data: &JobClose) -> Result<(), IngestError> {
        let job = event.job()?;
        let closed = match data.status {
            CloseStatus::Delivered => Closed::Delivered,
            CloseStatus::Blocked => Closed::Blocked,
            CloseStatus::Failed => Closed::Failed,
            CloseStatus::Cancelled => Closed::Cancelled,
            CloseStatus::Lost => Closed::Lost,
        };
        self.move_status(event, job, StatusEvent::Close(closed))?;
        self.update_job(
            event,
            "UPDATE job SET outcome = ?2, updated_at = ?3 WHERE id = ?1",
            params![job.as_str(), data.outcome, event.at],
        )?;
        for delivery in &data.deliveries {
            let written = self.tx.execute(
                "INSERT INTO delivery (job_id, repo, branch, pr, merge_agreed, merge_commit, outcome, note, recorded_at)
                 SELECT ?1, ?2, ?3, ?4, merge_agreed, ?5, ?6, ?7, ?8 FROM job WHERE id = ?1
                 ON CONFLICT (job_id, repo) DO UPDATE SET
                     branch = excluded.branch, pr = excluded.pr, merge_agreed = excluded.merge_agreed,
                     merge_commit = excluded.merge_commit, outcome = excluded.outcome,
                     note = excluded.note, recorded_at = excluded.recorded_at",
                params![
                    job.as_str(),
                    delivery.repo,
                    delivery.branch,
                    delivery.pr,
                    delivery.merge_commit,
                    delivery.outcome.as_str(),
                    delivery.note,
                    event.at,
                ],
            );
            fits(event, written, || {
                format!(
                    "the delivery to {} is {} with no {}",
                    delivery.repo,
                    delivery.outcome.as_str(),
                    if delivery.outcome.as_str() == "merged" {
                        "merge_commit"
                    } else {
                        "pr"
                    }
                )
            })?;
        }
        Ok(())
    }

    pub(super) fn job_merge_answer(
        &self,
        event: &Event,
        data: &MergeAnswer,
    ) -> Result<(), IngestError> {
        let job = event.job()?;
        self.update_job(
            event,
            "UPDATE job SET merge_agreed = ?2, merge_source = ?3, merge_question = ?4,
                            policy_hash = ?5, updated_at = ?6
             WHERE id = ?1",
            params![
                job.as_str(),
                data.answer.as_str() == "yes",
                data.source.as_str(),
                data.question,
                data.policy_hash,
                event.at
            ],
        )
    }

    pub(super) fn job_limit(&self, event: &Event, data: &JobLimit) -> Result<(), IngestError> {
        let job = event.job()?;
        self.update_job(
            event,
            "UPDATE job SET limit_nano = ?2, limit_source = ?3, updated_at = ?4 WHERE id = ?1",
            params![
                job.as_str(),
                signed(data.limit_nano),
                data.source.as_str(),
                event.at
            ],
        )
    }

    /// Adds the mark to the job's list, once.
    pub(super) fn job_degraded(&self, event: &Event, data: &Mark) -> Result<(), IngestError> {
        let job = event.job()?;
        self.update_job(
            event,
            "UPDATE job SET degraded = CASE
                 WHEN degraded IS NULL OR degraded = '' THEN ?2
                 WHEN instr(',' || degraded || ',', ',' || ?2 || ',') > 0 THEN degraded
                 ELSE degraded || ',' || ?2 END,
               updated_at = ?3
             WHERE id = ?1",
            params![job.as_str(), data.mark, event.at],
        )
    }

    pub(super) fn job_rebind(&self, event: &Event, data: &Rebind) -> Result<(), IngestError> {
        let job = event.job()?;
        self.update_job(
            event,
            "UPDATE job SET session_id = ?2, builder_agent_id = ?3, updated_at = ?4 WHERE id = ?1",
            params![
                job.as_str(),
                data.owner.session,
                data.owner.builder,
                event.at
            ],
        )
    }

    /// The first decision of an assignment is kept; a second of one id is the same answer.
    pub(super) fn decision(&self, event: &Event, data: &Decision) -> Result<(), IngestError> {
        let job = event.job()?;
        let candidate = match &data.candidate {
            Some(named) => Some(self.candidate_id(event, job, &data.assignment_id, named)?),
            None => None,
        };
        let inserted = self.tx.execute(
            "INSERT INTO decision (assignment_id, job_id, subject, item, value, source, reason,
                                   table_version, overlay_version, at, candidate_id, declared_by)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT (assignment_id) DO NOTHING",
            params![
                data.assignment_id,
                job.as_str(),
                data.subject,
                data.item,
                data.value,
                data.source.as_str(),
                data.reason,
                data.table_version,
                data.overlay_version,
                event.at,
                candidate,
                data.declared_by,
            ],
        );
        fits(event, inserted, || format!("no job {job} in the store"))?;
        Ok(())
    }

    /// The row of the candidate that a decision names, which a search of the
    /// same job must have stored before the decision arrives.
    fn candidate_id(
        &self,
        event: &Event,
        job: &JobId,
        assignment_id: &str,
        named: &CandidateRef,
    ) -> Result<i64, IngestError> {
        let found: Option<i64> = self
            .tx
            .query_row(
                "SELECT candidate.id
                 FROM search_call AS call
                 JOIN search_request AS request ON request.call_id = call.id
                 JOIN search_candidate AS candidate ON candidate.request_id = request.id
                 WHERE call.job_id = ?1 AND call.call = ?2 AND request.request = ?3
                   AND candidate.rank = ?4",
                params![job.as_str(), named.call, named.request, signed(named.rank)],
                |row| row.get(0),
            )
            .optional()
            .map_err(StoreError::from)?;
        found.ok_or_else(|| {
            event.does_not_fit(format!(
                "decision {assignment_id} names candidate {}/{}/{}, which no search of job {job} stored",
                named.call, named.request, named.rank
            ))
        })
    }

    /// Moves the job's status by the one transition table, at the event's time.
    pub(super) fn move_status(
        &self,
        event: &Event,
        job: &JobId,
        change: StatusEvent,
    ) -> Result<(), IngestError> {
        match status::apply_at(self.tx, job, change, &event.at) {
            Ok(_) => Ok(()),
            Err(error @ (StoreError::Refused { .. } | StoreError::JobNotFound { .. })) => {
                Err(event.does_not_fit(error.to_string()))
            }
            Err(error) => Err(error.into()),
        }
    }

    /// Runs `sql` on the job of `event`, and refuses the event when no job has its ID.
    pub(super) fn update_job(
        &self,
        event: &Event,
        sql: &str,
        params: impl rusqlite::Params,
    ) -> Result<(), IngestError> {
        let job = event.job()?;
        let changed = fits(event, self.tx.execute(sql, params), || {
            format!("the change does not fit job {job}")
        })?;
        if changed == 0 {
            return Err(event.does_not_fit(format!("no job {job} in the store")));
        }
        Ok(())
    }
}

/// The result of a write, with a broken rule of the store turned into a
/// refusal of the event that `reason` explains.
pub(super) fn fits<T>(
    event: &Event,
    result: rusqlite::Result<T>,
    reason: impl FnOnce() -> String,
) -> Result<T, IngestError> {
    match result {
        Ok(value) => Ok(value),
        Err(rusqlite::Error::SqliteFailure(failure, _))
            if failure.code == ErrorCode::ConstraintViolation =>
        {
            Err(event.does_not_fit(reason()))
        }
        Err(error) => Err(StoreError::from(error).into()),
    }
}

/// The names sorted, without repeats, joined by commas; `None` when there are none.
pub(super) fn comma_list<S: AsRef<str>>(names: impl IntoIterator<Item = S>) -> Option<String> {
    let mut names: Vec<String> = names
        .into_iter()
        .map(|name| name.as_ref().to_owned())
        .filter(|name| !name.is_empty())
        .collect();
    names.sort_unstable();
    names.dedup();
    if names.is_empty() {
        None
    } else {
        Some(names.join(","))
    }
}

/// The items of a stored comma list, the form [`comma_list`] writes; NULL or the
/// empty text is the empty list.
pub(crate) fn comma_items(text: Option<&str>) -> Vec<String> {
    text.filter(|text| !text.is_empty())
        .map_or_else(Vec::new, |text| {
            text.split(',').map(str::to_owned).collect()
        })
}
