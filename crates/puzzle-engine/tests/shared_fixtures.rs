//! Runs the engine against the files in `fixtures/` at the repository root.
//!
//! The browser tests read the same files, so a change to a rule or to the
//! document format shows up on both sides.
//!
//! - `multiple.json`, `unique.json`, `none.json`: the puzzles of the first
//!   prototype's acceptance example.
//! - `expected.json`: the solve response for each of those puzzles.
//! - `checks.json`: answers with the status a check request must give them.
//! - `accepted.json`, `malformed.json`: documents that must and must not
//!   decode.

use std::path::Path;

use puzzle_engine::protocol::respond;
use puzzle_engine::{DEFAULT_NODE_LIMIT, Puzzle, Status, check, solve};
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

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

fn cases(name: &str) -> Vec<Value> {
    let Value::Array(cases) = read(name) else {
        panic!("{name} should hold an array of cases");
    };
    assert!(!cases.is_empty(), "{name} has no cases");
    cases
}

#[test]
fn the_prototype_puzzles_have_the_expected_analyses() {
    let expected = read("expected.json");
    for (name, status) in [
        ("multiple.json", Status::Multiple),
        ("unique.json", Status::Unique),
        ("none.json", Status::None),
    ] {
        let document = read(name);

        let puzzle =
            Puzzle::from_value(&document).unwrap_or_else(|error| panic!("{name}: {error}"));
        let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);
        assert_eq!(analysis.status, status, "{name}");
        for answer in &analysis.solutions {
            assert_eq!(check(&puzzle, answer), Ok(()), "{name}");
        }

        let response = request(&json!({ "op": "solve", "puzzle": document }));
        assert_eq!(response, expected[name], "{name}");
    }
}

#[test]
fn shared_answers_get_the_expected_verdicts() {
    for case in cases("checks.json") {
        let name = &case["name"];
        let puzzle = match &case["puzzle"] {
            Value::String(file) => read(file),
            inline => inline.clone(),
        };
        let response = request(&json!({
            "op": "check",
            "puzzle": puzzle,
            "answer": case["answer"],
        }));
        assert_eq!(response["status"], case["status"], "{name}: {response}");
        // Only a rejection carries an explanation.
        assert_eq!(
            response["message"].is_string(),
            case["status"] != "valid",
            "{name}: {response}"
        );
    }
}

#[test]
fn accepted_documents_decode() {
    for case in cases("accepted.json") {
        let name = &case["name"];
        if let Err(error) = Puzzle::from_value(&case["input"]) {
            panic!("{name}: {error}");
        }
        let response = request(&json!({ "op": "solve", "puzzle": case["input"] }));
        assert_ne!(response["status"], "error", "{name}: {response}");
    }
}

#[test]
fn malformed_documents_are_rejected_with_an_explanation() {
    for case in cases("malformed.json") {
        let name = &case["name"];
        let error =
            Puzzle::from_value(&case["input"]).expect_err(&format!("{name} should not decode"));
        assert!(error.path().starts_with("puzzle"), "{name}: {error}");
        assert!(!error.problem().is_empty(), "{name}: {error}");

        let response = request(&json!({ "op": "solve", "puzzle": case["input"] }));
        assert_eq!(
            response,
            json!({ "status": "error", "message": error.to_string() }),
            "{name}"
        );
    }
}
