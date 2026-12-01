//! The name a library is served under: the first folder's base name, or the one given,
//! which never changes the version.

use std::ffi::OsStr;
use std::path::PathBuf;

use serde_json::Value;

use super::{Server, fixture};

fn plugin_library() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("plugin/library")
}

fn head_with(args: &[&OsStr]) -> Value {
    let mut server = Server::start_with(args);
    server.initialize();
    server.head()
}

#[test]
fn with_no_name_the_first_folder_base_name_stays_the_name() {
    let library = plugin_library();
    let lib_a = fixture("lib-a");

    let plugin = head_with(&[OsStr::new("--library"), library.as_os_str()]);
    let fixture = head_with(&[OsStr::new("--library"), lib_a.as_os_str()]);

    assert_eq!(plugin["library"], "library");
    assert_eq!(fixture["library"], "lib-a");
}

#[test]
fn a_name_does_not_change_the_version() {
    let library = plugin_library();
    let named = head_with(&[
        OsStr::new("--name"),
        OsStr::new("other"),
        OsStr::new("--library"),
        library.as_os_str(),
    ]);
    let unnamed = head_with(&[OsStr::new("--library"), library.as_os_str()]);

    assert_eq!(named["library"], "other");
    assert_eq!(named["version"], unnamed["version"]);
}
