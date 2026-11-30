//! The shared library exchanges: the mod's tests answer a library from this fixture, so the
//! real server must answer each recorded request as the fixture holds.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};

use serde_json::Value;

const EXCHANGES_FILE: &str = "fixtures/shared/libraries/exchange.json";

/// The word in a recorded argv that stands for the path of the served folder. An argument
/// that starts with it and `/` stands for a path inside that folder.
const FOLDER_PLACEHOLDER: &str = "<folder>";

/// One recorded run of `rex skills serve`: the folder it serves, the lines a client sends on
/// stdin, and the answers to its tool calls.
pub(super) struct Exchange {
    name: String,
    folder: PathBuf,
    argv: Vec<String>,
    stdin: Vec<String>,
    stdout: Vec<String>,
}

fn text_list(exchange: &Value, key: &str) -> Vec<String> {
    let items = exchange[key]
        .as_array()
        .unwrap_or_else(|| panic!("{key} is a list"));
    items
        .iter()
        .map(|item| item.as_str().expect("a list of text").to_owned())
        .collect()
}

impl Exchange {
    pub(super) fn all() -> Vec<Exchange> {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        let text = fs::read_to_string(root.join(EXCHANGES_FILE)).expect("read the exchanges");
        let fixture: Value = serde_json::from_str(&text).expect("the exchanges are JSON");
        let exchanges = fixture["exchanges"].as_array().expect("exchanges");
        exchanges
            .iter()
            .map(|exchange| Exchange {
                name: exchange["name"].as_str().expect("name").to_owned(),
                folder: root.join(exchange["folder"].as_str().expect("folder")),
                argv: text_list(exchange, "argv"),
                stdin: text_list(exchange, "stdin"),
                stdout: text_list(exchange, "stdout"),
            })
            .collect()
    }

    pub(super) fn named(name: &str) -> Exchange {
        let found = Exchange::all()
            .into_iter()
            .find(|exchange| exchange.name == name);
        found.unwrap_or_else(|| panic!("no exchange {name} in {EXCHANGES_FILE}"))
    }

    pub(super) fn folder(&self) -> &Path {
        &self.folder
    }

    /// Runs the built binary with the recorded arguments, as the mod runs a library: every
    /// stdin line is written, then stdin ends, and the server answers and exits.
    pub(super) fn run(&self) -> Output {
        assert_eq!(self.argv[0], "rex", "the recorded command is rex");
        let arguments = self.argv[1..].iter().map(|argument| {
            if argument == FOLDER_PLACEHOLDER {
                return self.folder.clone().into_os_string();
            }
            let inside = argument
                .strip_prefix(FOLDER_PLACEHOLDER)
                .and_then(|rest| rest.strip_prefix('/'));
            match inside {
                Some(path) => self.folder.join(path).into_os_string(),
                None => argument.into(),
            }
        });
        let mut child = Command::new(env!("CARGO_BIN_EXE_rex"))
            .args(arguments)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("start rex skills serve");
        let mut stdin = child.stdin.take().expect("stdin");
        for line in &self.stdin {
            writeln!(stdin, "{line}").expect("write a request");
        }
        drop(stdin);
        child.wait_with_output().expect("run rex skills serve")
    }

    /// The recorded answers to the tool calls, in the form of [`tool_answers`].
    fn recorded_answers(&self) -> Vec<Value> {
        self.stdout
            .iter()
            .map(|line| with_text_as_json(line))
            .collect()
    }
}

/// One answer line as a JSON value, with the text of each content block read as JSON too, so
/// that neither the order of keys nor spacing counts when two answers are compared.
fn with_text_as_json(line: &str) -> Value {
    let mut answer: Value =
        serde_json::from_str(line).unwrap_or_else(|_| panic!("answer is not JSON: {line:?}"));
    let blocks = answer
        .pointer_mut("/result/content")
        .and_then(Value::as_array_mut)
        .unwrap_or_else(|| panic!("no tool result in {line:?}"));
    for block in blocks {
        let text = block["text"].as_str().expect("a text block");
        block["text"] = serde_json::from_str(text).expect("the text is JSON");
    }
    answer
}

/// The answers of one run to its tool calls: every stdout line after the answer to
/// `initialize`, which holds the version of the binary and so is in no fixture.
pub(super) fn tool_answers(stdout: &[u8]) -> Vec<Value> {
    let text = std::str::from_utf8(stdout).expect("UTF-8 answers");
    let mut lines = text.lines();
    let initialize: Value =
        serde_json::from_str(lines.next().expect("an answer to initialize")).expect("JSON");
    assert_eq!(initialize["id"], 1);
    assert!(initialize["result"]["serverInfo"].is_object());
    lines.map(with_text_as_json).collect()
}

#[test]
fn rex_skills_serve_answers_each_request_of_the_shared_library_exchanges_as_the_fixture_holds() {
    let exchanges = Exchange::all();
    let names: Vec<&str> = exchanges
        .iter()
        .map(|exchange| exchange.name.as_str())
        .collect();
    assert_eq!(names, ["local-main", "second", "listed"]);

    for exchange in &exchanges {
        let output = exchange.run();

        assert!(
            output.status.success(),
            "{}: {}",
            exchange.name,
            String::from_utf8_lossy(&output.stderr)
        );
        let answers = tool_answers(&output.stdout);
        let recorded = exchange.recorded_answers();
        assert_eq!(answers.len(), recorded.len(), "{}", exchange.name);
        for (answer, recorded) in answers.iter().zip(&recorded) {
            assert_eq!(
                answer, recorded,
                "{}: the answer to request {}",
                exchange.name, recorded["id"]
            );
        }
    }
}
