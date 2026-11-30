//! The skill library's side of job open and search: `head` with the vocabulary,
//! the record tables of what searches returned, and the last known library version.

mod batch_schema;
mod head_include;
mod last_version;
mod record_ingest;
mod record_migrate;
mod record_two_ingest;
mod record_two_migrate;
mod record_two_refused;
mod served_name;
mod support;
