//! A folder in a library that holds no `SKILL.md` is no skill: the server leaves it out, says
//! so once when it starts, and `head` names it, so that a person sees why a skill is missing.

use std::ffi::OsStr;
use std::fs;
use std::io::Write;
use std::os::unix::fs::symlink;
use std::path::Path;
use std::process::{Command, Output, Stdio};

use serde_json::{Value, json};

use super::exchange::{Exchange, tool_answers};
use super::{Server, fixture};

fn write_skill(library: &Path, name: &str) {
    fs::create_dir_all(library.join(name)).expect("make the skill folder");
    fs::write(library.join(name).join("SKILL.md"), format!("# {name}\n")).expect("write SKILL.md");
}

/// One run of `rex` with `arguments` and `stdin`, which then ends.
fn run_rex(arguments: &[&OsStr], stdin: &str) -> Output {
    let mut child = Command::new(env!("CARGO_BIN_EXE_rex"))
        .args(arguments)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("start rex");
    let mut pipe = child.stdin.take().expect("stdin");
    pipe.write_all(stdin.as_bytes()).expect("write stdin");
    drop(pipe);
    child.wait_with_output().expect("run rex")
}

/// What `rex skills serve` prints on stderr over `libraries` when no request comes.
fn stderr_of_serve(libraries: &[&Path]) -> String {
    let mut arguments = vec![OsStr::new("skills"), OsStr::new("serve")];
    for library in libraries {
        arguments.push(OsStr::new("--library"));
        arguments.push(library.as_os_str());
    }
    let output = run_rex(&arguments, "");
    assert!(output.status.success(), "{:?}", output.status);
    assert!(output.stdout.is_empty());
    String::from_utf8(output.stderr).expect("UTF-8")
}

fn warning(folder: &Path) -> String {
    format!(
        "warning: {} holds no SKILL.md, so rex skills serve leaves it out\n",
        folder.display()
    )
}

fn head_with(server: &mut Server, include: &[&str]) -> Value {
    let (is_error, head) = server.call("head", &json!({ "include": include }));
    assert!(!is_error, "{head}");
    head
}

fn keys(answer: &Value) -> Vec<&str> {
    let object = answer.as_object().expect("an object");
    object.keys().map(String::as_str).collect()
}

/// The JSON that the tool call at `position` of a run answered.
fn answer_text(answers: &[Value], position: usize) -> &Value {
    let result = &answers[position]["result"];
    assert_eq!(result["isError"], false, "{result}");
    &result["content"][0]["text"]
}

#[test]
fn a_folder_of_a_library_with_no_skill_md_is_left_out_with_one_warning_line_and_named_by_head_and_the_other_skills_are_served()
 {
    let exchange = Exchange::named("local-main");
    let served_folder = exchange
        .folder()
        .canonicalize()
        .expect("the fixture folder");

    let output = exchange.run();

    assert!(output.status.success(), "{:?}", output.status);
    assert_eq!(
        String::from_utf8(output.stderr).expect("UTF-8"),
        warning(&served_folder.join("broken-folder"))
    );
    let answers = tool_answers(&output.stdout);
    let head = answer_text(&answers, 0);
    assert_eq!(head["skipped"], json!(["broken-folder"]));
    assert_eq!(head["skills"], 2);
    let search = answer_text(&answers, 1);
    let found: Vec<&Value> = search["results"][0]["items"]
        .as_array()
        .expect("items")
        .iter()
        .map(|item| &item["skill"])
        .collect();
    assert_eq!(found, ["rex-code-tdd", "plain-notes"]);
    let got = answer_text(&answers, 2);
    assert_eq!(got["skill"], "plain-notes");
    assert_eq!(got["file"], "SKILL.md");
}

#[test]
fn head_names_each_served_skill_once_in_name_order_after_its_own_shadowing() {
    let temp = tempfile::tempdir().expect("temp folder");
    let first = temp.path().join("first");
    let second = temp.path().join("second");
    // `alpha-b/SKILL.md` sorts before `alpha/SKILL.md` as a path, and after it as a name.
    for name in ["alpha-b", "alpha", "zeta"] {
        write_skill(&first, name);
    }
    for name in ["alpha", "beta"] {
        write_skill(&second, name);
    }
    let mut server = Server::start(&[&first, &second]);
    server.initialize();
    let plain = server.head();

    let with_names = head_with(&mut server, &["names"]);

    assert_eq!(
        with_names["names"],
        json!(["alpha", "alpha-b", "beta", "zeta"])
    );
    assert_eq!(with_names["skills"], 4);
    assert_eq!(
        keys(&with_names),
        [
            "protocol",
            "library",
            "version",
            "skills",
            "vocabulary",
            "names"
        ]
    );
    for field in keys(&plain) {
        assert_eq!(with_names[field], plain[field], "{field}");
    }
}

#[test]
fn head_names_a_skipped_folder_once_and_the_server_warns_of_it_in_each_library_that_holds_it() {
    let temp = tempfile::tempdir().expect("temp folder");
    let root = temp.path().canonicalize().expect("the temp folder");
    let (first, second, outside) = (root.join("first"), root.join("second"), root.join("out"));
    write_skill(&first, "good");
    write_skill(&second, "other");
    fs::create_dir_all(&outside).expect("a folder outside the libraries");
    fs::write(outside.join("real.md"), "# Elsewhere\n").expect("a file outside");
    // Folders with a skill's name and no SKILL.md of their own.
    for skipped in [
        first.join("empty"),
        second.join("empty"),
        second.join("zeta"),
    ] {
        fs::create_dir_all(&skipped).expect("make the folder");
        fs::write(skipped.join("README.md"), "No skill here.\n").expect("write a file");
    }
    fs::create_dir_all(first.join("link-file")).expect("make the folder");
    symlink(outside.join("real.md"), first.join("link-file/SKILL.md")).expect("link a file");
    // Entries that were never skill folders, so nothing names them.
    fs::create_dir_all(first.join(".hidden")).expect("a hidden folder");
    fs::create_dir_all(first.join("Not_A_Skill")).expect("a folder with another kind of name");
    fs::write(first.join("notes"), "a file\n").expect("a file with a skill's name");
    symlink(&outside, first.join("linked")).expect("link a folder");

    let mut server = Server::start(&[&first, &second]);
    server.initialize();
    let head = head_with(&mut server, &["skipped"]);

    assert_eq!(head["skipped"], json!(["empty", "link-file", "zeta"]));
    assert_eq!(head["skills"], 2);
    assert_eq!(
        stderr_of_serve(&[&first, &second]),
        [
            warning(&first.join("empty")),
            warning(&first.join("link-file")),
            warning(&second.join("empty")),
            warning(&second.join("zeta")),
        ]
        .concat()
    );
}

#[test]
fn a_library_with_no_such_folder_gives_no_warning_and_an_empty_list() {
    let second = Exchange::named("second");
    assert_eq!(stderr_of_serve(&[second.folder()]), "");
    assert_eq!(stderr_of_serve(&[]), "", "the embedded library");

    let mut embedded = Server::start(&[]);
    embedded.initialize();
    assert_eq!(head_with(&mut embedded, &["skipped"])["skipped"], json!([]));
}

#[test]
fn head_answers_the_parts_in_one_order_and_refuses_a_part_it_does_not_know() {
    let mut server = Server::start(&[&fixture("lib-a")]);
    server.initialize();

    let all = head_with(&mut server, &["skipped", "names", "vocabulary"]);

    assert_eq!(
        keys(&all),
        [
            "protocol",
            "library",
            "version",
            "skills",
            "vocabulary",
            "terms",
            "names",
            "skipped"
        ]
    );
    assert_eq!(all["names"], json!(["alpha", "beta"]));
    assert_eq!(all["skipped"], json!(["not-a-skill"]));

    let (is_error, refusal) = server.call("head", &json!({ "include": ["names", "folders"] }));
    assert!(is_error, "{refusal}");
    assert_eq!(
        refusal,
        json!({ "code": "bad_arguments",
                "message": "`include` may hold only \"vocabulary\", \"names\" and \"skipped\", got \"folders\"" })
    );
}

#[test]
fn search_and_index_print_no_warning_of_a_folder_with_no_skill_md() {
    let local = Exchange::named("local-main");
    let library = local.folder().as_os_str();
    let form = json!({ "requests": [{ "id": "T1", "needs": ["release notes"] }] });

    let search = run_rex(
        &[
            "skills".as_ref(),
            "search".as_ref(),
            "--library".as_ref(),
            library,
        ],
        &form.to_string(),
    );
    let index = run_rex(
        &[
            "skills".as_ref(),
            "index".as_ref(),
            "--library".as_ref(),
            library,
        ],
        "",
    );

    for output in [search, index] {
        assert!(output.status.success(), "{:?}", output.status);
        assert_eq!(String::from_utf8_lossy(&output.stderr), "");
    }
}
