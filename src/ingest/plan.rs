//! The plan events of a batch: a plan and an amendment, with the role rows, the
//! manifest and the files of each task that they write.

use rusqlite::{OptionalExtension, params};

use super::batch::Event;
use super::data::{ItemOrigin, JobAmend, JobPlan, ManifestEntry, Rating, Role, Task};
use super::job::comma_list;
use super::{Apply, IngestError};
use crate::oms::{self, Inputs};
use crate::store::integer::signed;
use crate::store::orchestrator;
use crate::store::status::Event as StatusEvent;
use crate::store::{JobId, StoreError};

/// The file of a skill that an item names when it names no file.
const SKILL_FILE: &str = "SKILL.md";

impl Apply<'_> {
    pub(super) fn job_plan(&self, event: &Event, data: &JobPlan) -> Result<(), IngestError> {
        let job = event.job()?;
        self.move_status(event, job, StatusEvent::Plan)?;
        let orchestrator = self.orchestrator_version(&data.orchestrator)?;
        let skills = comma_list(skills_in_full(&data.tasks));
        self.update_job(
            event,
            "UPDATE job SET breakdown = ?2, orchestrator_name = ?3, orchestrator_version = ?4,
                            skills = ?5, updated_at = ?6
             WHERE id = ?1",
            params![
                job.as_str(),
                data.breakdown,
                data.orchestrator,
                orchestrator,
                skills,
                event.at
            ],
        )?;
        self.upsert_roles(event, job, &data.roles, &data.tasks)?;
        self.upsert_manifest(job, &data.manifest)?;
        self.replace_plan_files(job, &data.tasks)
    }

    /// Replaces the rows of the roles and the tasks the amendment names and
    /// keeps the rest.
    pub(super) fn job_amend(&self, event: &Event, data: &JobAmend) -> Result<(), IngestError> {
        let job = event.job()?;
        self.upsert_roles(event, job, &data.roles, &data.tasks)?;
        self.upsert_manifest(job, &data.manifest)?;
        self.replace_plan_files(job, &data.tasks)?;
        let role_skills: Vec<Option<String>> = {
            let mut statement = self
                .tx
                .prepare("SELECT skills FROM role WHERE job_id = ?1")
                .map_err(StoreError::from)?;
            let rows = statement
                .query_map([job.as_str()], |row| row.get(0))
                .map_err(StoreError::from)?;
            rows.collect::<Result<_, _>>().map_err(StoreError::from)?
        };
        let skills = comma_list(
            role_skills
                .iter()
                .flatten()
                .flat_map(|list| list.split(',')),
        );
        self.update_job(
            event,
            "UPDATE job SET skills = ?2, updated_at = ?3 WHERE id = ?1",
            params![job.as_str(), skills, event.at],
        )
    }

    /// Writes one row for each role, with what the selection function gives for
    /// the job's preferences and the role's ratings, and the skills of its tasks.
    /// The agent is the one the plugin chose, which a cap of a master may hold
    /// below the function's; the rest is the function's own, so the record and
    /// the function never disagree.
    fn upsert_roles(
        &self,
        event: &Event,
        job: &JobId,
        roles: &[Role],
        tasks: &[Task],
    ) -> Result<(), IngestError> {
        let prefs: Option<(Option<String>, Option<String>, Option<String>)> = self
            .tx
            .query_row(
                "SELECT pref_duration, pref_budget, pref_autonomy FROM job WHERE id = ?1",
                [job.as_str()],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .optional()
            .map_err(StoreError::from)?;
        let Some((duration, budget, autonomy)) = prefs else {
            return Err(event.does_not_fit(format!("no job {job} in the store")));
        };
        for role in roles {
            let inputs = Inputs {
                duration: stored_level(duration.as_deref()),
                budget: stored_level(budget.as_deref()),
                autonomy: stored_level(autonomy.as_deref()),
                intelligence: rating(role.intelligence),
                reliability: rating(role.reliability),
                consequence: rating(role.consequence),
                verification: rating(role.verification),
            };
            let chosen = oms::select(inputs);
            let rules: Vec<&str> = chosen.rules.iter().map(|rule| rule.id()).collect();
            let conflict: Vec<&str> = chosen.conflict.iter().map(|cap| cap.name()).collect();
            let conflict = if conflict.is_empty() {
                "none".to_owned()
            } else {
                conflict.join(",")
            };
            let skills = comma_list(skills_in_full(
                tasks.iter().filter(|task| task.role == role.role),
            ));
            self.tx
                .execute(
                    "INSERT INTO role (job_id, role, in_duration, in_budget, in_autonomy,
                                       in_intelligence, in_reliability, in_consequence,
                                       in_verification, agent, demand, rules, conflict,
                                       oms_version, skills, source)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 'plan')
                     ON CONFLICT (job_id, role) DO UPDATE SET
                         in_intelligence = excluded.in_intelligence,
                         in_reliability = excluded.in_reliability,
                         in_consequence = excluded.in_consequence,
                         in_verification = excluded.in_verification,
                         agent = excluded.agent, demand = excluded.demand, rules = excluded.rules,
                         conflict = excluded.conflict, oms_version = excluded.oms_version,
                         skills = excluded.skills",
                    params![
                        job.as_str(),
                        role.role,
                        duration,
                        budget,
                        autonomy,
                        rating_text(role.intelligence),
                        rating_text(role.reliability),
                        rating_text(role.consequence),
                        rating_text(role.verification),
                        role.grid_agent,
                        chosen.demand.to_string(),
                        rules.join(","),
                        conflict,
                        signed(role.oms_version),
                        skills,
                    ],
                )
                .map_err(StoreError::from)?;
        }
        Ok(())
    }

    fn upsert_manifest(&self, job: &JobId, manifest: &[ManifestEntry]) -> Result<(), IngestError> {
        for entry in manifest {
            self.tx
                .execute(
                    "INSERT INTO manifest (job_id, skill, file, hash, source, library)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                     ON CONFLICT (job_id, skill, file) DO UPDATE SET
                         hash = excluded.hash, source = excluded.source, library = excluded.library",
                    params![
                        job.as_str(),
                        entry.skill,
                        entry.file,
                        entry.hash,
                        entry.source.as_str(),
                        entry.library
                    ],
                )
                .map_err(StoreError::from)?;
        }
        Ok(())
    }

    /// Writes each file that `tasks` give their agents, in full or as an
    /// open-when item, in place of the rows these tasks had. A task of the job
    /// that is not in `tasks` keeps its rows.
    fn replace_plan_files(&self, job: &JobId, tasks: &[Task]) -> Result<(), IngestError> {
        for task in tasks {
            self.tx
                .execute(
                    "DELETE FROM plan_file WHERE job_id = ?1 AND task = ?2",
                    params![job.as_str(), task.id],
                )
                .map_err(StoreError::from)?;
            for entry in &task.skills {
                let (skill, file) = entry.split_once('/').unwrap_or((entry, SKILL_FILE));
                self.insert_plan_file(job, &task.id, (skill, file), "full", None)?;
            }
            for item in &task.open_when {
                let file = item.file.as_deref().unwrap_or(SKILL_FILE);
                self.insert_plan_file(
                    job,
                    &task.id,
                    (&item.skill, file),
                    "open-when",
                    item.origin,
                )?;
            }
        }
        Ok(())
    }

    fn insert_plan_file(
        &self,
        job: &JobId,
        task: &str,
        (skill, file): (&str, &str),
        placement: &str,
        origin: Option<ItemOrigin>,
    ) -> Result<(), IngestError> {
        // A file that a task names twice keeps its first row. The files in
        // full are written first, and the agent has that text whatever a
        // later item says.
        self.tx
            .execute(
                "INSERT INTO plan_file (job_id, task, skill, file, placement, origin)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT (job_id, task, skill, file) DO NOTHING",
                params![
                    job.as_str(),
                    task,
                    skill,
                    file,
                    placement,
                    origin.map(ItemOrigin::as_str)
                ],
            )
            .map_err(StoreError::from)?;
        Ok(())
    }

    /// The version of the orchestrator folder `name` in the library, indexed
    /// now; `None` when the library has no such folder.
    fn orchestrator_version(&self, name: &str) -> Result<Option<i64>, IngestError> {
        if !self.orchestrators.join(name).is_dir() {
            return Ok(None);
        }
        let indexed = orchestrator::index(self.tx, self.orchestrators, name, self.describe)?;
        Ok(Some(indexed.version))
    }
}

/// The skills that `tasks` have in full. A language file of a skill, which the
/// list holds as `<skill>/<file>`, is no skill of its own and is left out.
fn skills_in_full<'a>(
    tasks: impl IntoIterator<Item = &'a Task>,
) -> impl Iterator<Item = &'a String> {
    tasks
        .into_iter()
        .flat_map(|task| task.skills.iter())
        .filter(|entry| !entry.contains('/'))
}

fn rating(rating: Rating) -> Option<oms::Level> {
    match rating {
        Rating::Low => Some(oms::Level::Low),
        Rating::Medium => Some(oms::Level::Medium),
        Rating::High => Some(oms::Level::High),
        Rating::None => None,
    }
}

fn rating_text(rating: Rating) -> Option<&'static str> {
    match rating {
        Rating::None => None,
        other => Some(other.as_str()),
    }
}

fn stored_level(text: Option<&str>) -> Option<oms::Level> {
    match text? {
        "low" => Some(oms::Level::Low),
        "medium" => Some(oms::Level::Medium),
        "high" => Some(oms::Level::High),
        _ => None,
    }
}
