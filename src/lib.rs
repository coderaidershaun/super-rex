//! Everything behind the `rex` binary, in library form so that tests can call
//! it directly instead of running the binary.
//!
//! Priorities, in order: correctness (authority fails closed), visible state (an observer that fails marks the job degraded), simplicity.
//! Never: merge without a merge answer from the person or the pinned policy.
//! Never: open a master tree from anything but the person's own prompt of the master skill, or start a builder from anything but the master's own tool.
//! Never: let a failed observer block a prompt, a tool call or a spawn.

pub mod bundle;
pub mod capture;
pub mod commands;
pub mod error;
mod hash;
pub mod ingest;
pub mod oms;
pub(crate) mod optional_file;
pub mod store;
