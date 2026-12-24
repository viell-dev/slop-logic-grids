//! What the command says, and how it ends.
use serde_json::{Value, json};
use std::path::PathBuf;
use std::process::Command;

const CAMPERS: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../engine/puzzles/campers.json"
);

/// The exit code, what it said, and what it complained about.
fn run(args: &[&str]) -> (i32, String, String) {
    let mut command = Command::new(env!("CARGO_BIN_EXE_logic-grids"));
    let output = command.args(args).output().unwrap();
    let [said, complained] =
        [output.stdout, output.stderr].map(|bytes| String::from_utf8(bytes).unwrap());
    (output.status.code().unwrap(), said, complained)
}
fn said(args: &[&str]) -> (i32, Value) {
    let (code, said, complained) = run(args);
    assert_eq!(complained, "");
    (code, serde_json::from_str(&said).unwrap())
}
fn file(name: &str, holds: &Value) -> String {
    let path = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join(name);
    std::fs::write(&path, holds.to_string()).unwrap();
    path.into_os_string().into_string().unwrap()
}

#[test]
fn it_reads_proves_and_checks() {
    let fine = json!({ "problems": [], "notes": [] });
    assert_eq!(said(&["read", CAMPERS]), (0, fine));
    let (code, proof) = said(&["prove", CAMPERS, "--seconds", "60"]);
    assert_eq!((code, &proof["verdict"]), (0, &json!("one")));
    let right = file("right.json", &proof["answers"][0]);
    assert_eq!(
        said(&["check", CAMPERS, &right]),
        (0, json!({ "verdict": "right" }))
    );
    let wrong = file("wrong.json", &json!({ "tent": {} }));
    let (code, told) = said(&["--seconds", "60", "check", CAMPERS, &wrong]);
    assert_eq!((code, &told["verdict"]), (0, &json!("wrong")));
}
#[test]
fn it_names_rules_that_cannot_hold_together() {
    let some = json!({ "verdict": "some" });
    assert_eq!(said(&["clash", CAMPERS]), (0, some));
}
#[test]
fn it_says_the_rules() {
    let (code, told) = said(&["say", CAMPERS]);
    assert_eq!(code, 0);
    assert_eq!(told["areas"], json!({}));
    assert_eq!(told["rules"][0], "No tree has tent.");
}
#[test]
fn it_compares_rules() {
    let question = file("question.json", &json!({ "one": [0], "other": [0] }));
    let same = json!({ "verdict": "same", "one": null, "other": null });
    assert_eq!(said(&["compare", CAMPERS, &question]), (0, same));
}
#[test]
fn without_an_answer_it_ends_with_1() {
    let (code, told) = said(&["prove", CAMPERS, "--seconds", "0"]);
    assert_eq!((code, &told["verdict"]), (1, &json!("stopped")));
    let broken = file("broken.json", &json!({}));
    for call in ["read", "say", "prove", "clash"] {
        let (code, told) = said(&[call, &broken]);
        assert_eq!((code, told["problems"].as_array().unwrap().len()), (1, 1));
    }
}
#[test]
fn a_question_that_makes_no_sense_ends_with_2() {
    for args in [
        &[][..],
        &["prove"],
        &["read", "a", "b"],
        &["solve", CAMPERS],
    ] {
        let (code, said, complained) = run(args);
        assert_eq!((code, &said[..]), (2, ""));
        assert!(complained.starts_with("Usage:"));
    }
    for time in [
        &["--seconds"][..],
        &["--seconds", "soon"],
        &["--seconds", "-1"],
    ] {
        let (code, _, complained) = run(&[&["prove", CAMPERS], time].concat());
        assert_eq!((code, complained.trim()), (2, "--seconds needs a number."));
    }
    let (code, _, complained) = run(&["read", "nowhere.json"]);
    assert_eq!(code, 2);
    assert!(complained.starts_with("nowhere.json: "));
}
