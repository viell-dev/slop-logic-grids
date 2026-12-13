//! Runs the engine against the digit puzzle files in `fixtures/` at the
//! repository root, which the browser tests read too. They are kept apart
//! from the files of the color and region puzzles, whose tests do not read
//! them.
//!
//! - `digits.json`: version 11 puzzles as `{name, puzzle, status}`, with the
//!   status a solve request must give them.
//! - `digit-checks.json`: answers as `{name, puzzle, answer, status}`, with
//!   the status a check request must give them.
//! - `digit-malformed.json`: documents as `{name, puzzle}` that no decoder
//!   may accept.
//!
//! Every status of a well-formed case is also worked out here from the rules
//! alone, by `common::digits`, so the files and the engine are both held to
//! it.

mod common;

use std::collections::BTreeMap;
use std::path::Path;

use common::digits::{Reference, board_of, full_four_by_four};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    DEFAULT_NODE_LIMIT, DigitAnswer, DigitPuzzle, Puzzle, Status, check_digits, solve_digits,
};
use serde_json::value::RawValue;
use serde_json::{Value, json};

fn read(name: &str) -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures")
        .join(name);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    serde_json::from_str(&text)
        .unwrap_or_else(|error| panic!("{} is not JSON: {error}", path.display()))
}

fn cases(name: &str) -> Vec<Value> {
    let Value::Array(cases) = read(name) else {
        panic!("{name} should hold an array of cases");
    };
    assert!(!cases.is_empty(), "{name} has no cases");
    cases
}

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

/// How many answers a puzzle has, up to two, by the reference. A 4 by 4
/// puzzle is counted among every full board written out.
fn reference_status(reference: &Reference, four_by_four: &[Vec<[u8; 16]>; 2]) -> &'static str {
    if reference.side != 4 {
        return reference.status();
    }
    let boards = &four_by_four[usize::from(reference.boxed)];
    match boards
        .iter()
        .filter(|board| reference.keeps_givens(*board))
        .count()
    {
        0 => "none",
        1 => "unique",
        _ => "multiple",
    }
}

#[test]
fn the_digit_examples_have_the_expected_statuses() {
    let four_by_four = [full_four_by_four(false), full_four_by_four(true)];
    let mut seen = Vec::new();
    for case in cases("digits.json") {
        let name = &case["name"];
        let document = &case["puzzle"];
        assert_eq!(document["version"], 11, "{name}");
        let puzzle =
            DigitPuzzle::from_value(document).unwrap_or_else(|error| panic!("{name}: {error}"));
        let reference = Reference::read(document);
        assert_eq!(
            case["status"],
            reference_status(&reference, &four_by_four),
            "{name}"
        );
        seen.push((reference.side, reference.boxed));

        let analysis = solve_digits(&puzzle, DEFAULT_NODE_LIMIT);
        let (status, witnesses) = match analysis.status {
            Status::None => ("none", 0),
            Status::Unique => ("unique", 1),
            Status::Multiple => ("multiple", 2),
            Status::Inconclusive => panic!("{name}: the search did not finish"),
        };
        assert_eq!(case["status"], status, "{name}");
        assert_eq!(analysis.solutions.len(), witnesses, "{name}");
        for answer in &analysis.solutions {
            assert_eq!(check_digits(&puzzle, answer), Ok(()), "{name}: {answer:?}");
            assert!(
                reference.accepts(&board_of(&answer.to_value())),
                "{name}: {answer:?}"
            );
        }
        if let [first, second] = analysis.solutions.as_slice() {
            assert_ne!(first, second, "{name}: the two answers must differ");
        }

        // A host gets the same answers, and each passes a check request.
        let solutions: Vec<Value> = analysis
            .solutions
            .iter()
            .map(DigitAnswer::to_value)
            .collect();
        let response = request(&json!({ "op": "solve", "puzzle": document }));
        assert_eq!(
            response,
            json!({ "status": status, "solutions": solutions }),
            "{name}"
        );
        for answer in solutions {
            let verdict = request(&json!({ "op": "check", "puzzle": document, "answer": answer }));
            assert_eq!(verdict, json!({ "status": "valid" }), "{name}: {answer}");
        }

        // The decoder of the earlier versions has no use for the document.
        assert!(Puzzle::from_value(document).is_err(), "{name}");
    }
    // The file covers both sizes, each with and without boxes.
    for kind in [(4, true), (4, false), (9, true), (9, false)] {
        assert!(seen.contains(&kind), "digits.json has no {kind:?} puzzle");
    }
}

/// Whether an answer document follows the answer format for a board of the
/// given side, read without the engine.
fn well_formed(answer: &Value, side: usize) -> bool {
    let Some(fields) = answer.as_object() else {
        return false;
    };
    let empty = |name: &str| {
        fields
            .get(name)
            .and_then(Value::as_array)
            .is_some_and(Vec::is_empty)
    };
    let Some(digits) = fields.get("digits").and_then(Value::as_array) else {
        return false;
    };
    let is = |value: &Value, whole: usize| value.as_u64() == u64::try_from(whole).ok();
    fields.len() == 3
        && empty("colors")
        && empty("edges")
        && digits.len() == side * side
        && digits.iter().enumerate().all(|(cell, pair)| {
            pair.as_array().is_some_and(|pair| {
                pair.len() == 2 && is(&pair[0], cell) && (1..=side).any(|digit| is(&pair[1], digit))
            })
        })
}

#[test]
fn shared_digit_answers_get_the_expected_verdicts() {
    let mut statuses = Vec::new();
    for case in cases("digit-checks.json") {
        let name = &case["name"];
        let document = match &case["puzzle"] {
            Value::String(file) => read(file),
            inline => inline.clone(),
        };
        let answer = &case["answer"];
        let response = request(&json!({ "op": "check", "puzzle": document, "answer": answer }));
        assert_eq!(response["status"], case["status"], "{name}: {response}");
        // Only a rejection carries an explanation.
        assert_eq!(
            response["message"].is_string(),
            case["status"] != "valid",
            "{name}: {response}"
        );
        statuses.push(case["status"].as_str().unwrap_or_default().to_owned());

        // The verdict the rules give, for a puzzle that decodes.
        let Ok(puzzle) = DigitPuzzle::from_value(&document) else {
            assert_eq!(case["status"], "error", "{name}");
            continue;
        };
        let reference = Reference::read(&document);
        let expected = if !well_formed(answer, reference.side) {
            "error"
        } else if reference.accepts(&board_of(answer)) {
            "valid"
        } else {
            "invalid"
        };
        assert_eq!(case["status"], expected, "{name}");
        match DigitAnswer::from_value(answer, &puzzle) {
            Ok(decoded) => {
                assert_eq!(decoded.digits.len(), puzzle.cell_count(), "{name}");
                assert_eq!(
                    check_digits(&puzzle, &decoded).is_ok(),
                    expected == "valid",
                    "{name}"
                );
            }
            Err(error) => {
                assert_eq!(expected, "error", "{name}: {error}");
                assert_eq!(response["message"], error.to_string(), "{name}");
            }
        }
    }
    for status in ["valid", "invalid", "error"] {
        assert!(
            statuses.iter().any(|seen| seen == status),
            "digit-checks.json has no {status} case"
        );
    }
}

#[test]
fn malformed_digit_documents_are_rejected_with_an_explanation() {
    // The cases are taken as text, one at a time. One of them holds half of
    // a surrogate pair, which is no text at all to this crate's JSON reader,
    // so reading the whole file into values would fail before any test ran.
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/digit-malformed.json");
    let text = std::fs::read_to_string(&path).expect("the file can be read");
    let cases: Vec<BTreeMap<String, Box<RawValue>>> =
        serde_json::from_str(&text).expect("an array of cases");
    assert!(!cases.is_empty());
    let mut unreadable = 0;
    for case in &cases {
        let name = case["name"].get();
        let document = case["puzzle"].get();
        let error =
            DigitPuzzle::from_json(document).expect_err(&format!("{name} should not decode"));
        assert!(error.path().starts_with("puzzle"), "{name}: {error}");
        assert!(!error.problem().is_empty(), "{name}: {error}");
        // Nor does it pass as a puzzle of an earlier version.
        assert!(Puzzle::from_json(document).is_err(), "{name}");

        let request = format!(r#"{{"op":"solve","puzzle":{document}}}"#);
        let response: Value =
            serde_json::from_slice(&respond(request.as_bytes())).expect("responses are JSON");
        assert_eq!(response["status"], "error", "{name}: {response}");
        assert!(response["message"].is_string(), "{name}: {response}");
        match serde_json::from_str::<Value>(document) {
            // A document that says it is version 11 gets the digit
            // decoder's explanation.
            Ok(value) if value.get("version") == Some(&json!(11)) => {
                assert_eq!(response["message"], error.to_string(), "{name}");
            }
            Ok(_) => {}
            Err(_) => unreadable += 1,
        }
    }
    assert!(
        unreadable <= 1,
        "only the surrogate case is unreadable as JSON"
    );
}
