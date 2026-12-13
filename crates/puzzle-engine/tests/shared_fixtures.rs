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
//! - `modes.json`: version 2 puzzles with the status a solve request must
//!   give them.
//! - `shapes.json`: version 3 puzzles with a region shape, listed the same
//!   way.
//! - `runs.json`: version 4 puzzles with run clues, listed the same way.
//! - `areas.json`: version 5 puzzles with area clues, listed the same way.
//! - `differences.json`: version 6 puzzles with difference clues, listed the
//!   same way.
//! - `cell-shapes.json`: version 7 puzzles with shape clues, listed the same
//!   way.
//! - `counts.json`: version 8 puzzles with count clues, listed the same way.
//! - `chains.json`: version 9 puzzles with path conditions, listed the same
//!   way.
//! - `tiles.json`: version 10 puzzles with tile runs, listed the same way.
//! - `large-grids.json`: version 14 puzzles on boards of up to 25 by 25,
//!   listed the same way, and documents whose status is `error` because no
//!   version reads them.

use std::path::Path;

use puzzle_engine::protocol::respond;
use puzzle_engine::{Answer, DEFAULT_NODE_LIMIT, Puzzle, Status, check, solve};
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
fn the_mode_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("modes.json");
}

#[test]
fn the_shape_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("shapes.json");
}

#[test]
fn the_run_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("runs.json");
}

#[test]
fn the_area_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("areas.json");
    // The file is about area clues, so every puzzle in it can carry them.
    for case in cases("areas.json") {
        assert_eq!(case["puzzle"]["version"], 5, "{}", case["name"]);
    }
}

#[test]
fn the_difference_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("differences.json");
    // The file is about difference clues, so every puzzle in it can carry
    // them.
    for case in cases("differences.json") {
        assert_eq!(case["puzzle"]["version"], 6, "{}", case["name"]);
    }
}

#[test]
fn the_cell_shape_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("cell-shapes.json");
    // The file is about shape clues, so every puzzle in it can carry them.
    for case in cases("cell-shapes.json") {
        assert_eq!(case["puzzle"]["version"], 7, "{}", case["name"]);
    }
}

#[test]
fn the_count_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("counts.json");
    // The file is about count clues, so every puzzle in it can carry them.
    for case in cases("counts.json") {
        assert_eq!(case["puzzle"]["version"], 8, "{}", case["name"]);
    }
}

#[test]
fn the_chain_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("chains.json");
    // The file is about path conditions, so every puzzle in it can carry
    // them.
    for case in cases("chains.json") {
        assert_eq!(case["puzzle"]["version"], 9, "{}", case["name"]);
    }
}

#[test]
fn the_tile_examples_have_the_expected_statuses() {
    examples_have_the_expected_statuses("tiles.json");
    // The file is about version 10. An answer to a puzzle with tile runs
    // lists a tile or background for every cell and no color, and an answer
    // to one that keeps the two colors lists no tiles.
    let mut tiled = 0;
    for case in cases("tiles.json") {
        let name = &case["name"];
        assert_eq!(case["puzzle"]["version"], 10, "{name}");
        let puzzle =
            Puzzle::from_value(&case["puzzle"]).unwrap_or_else(|error| panic!("{name}: {error}"));
        let cells = match puzzle.tile_runs() {
            Some(_) => puzzle.grid().cells().count(),
            None => 0,
        };
        tiled += usize::from(puzzle.tile_runs().is_some());
        for answer in solve(&puzzle, DEFAULT_NODE_LIMIT).solutions {
            assert_eq!(answer.tiles.len(), cells, "{name}");
            assert!(cells == 0 || answer.colors.is_empty(), "{name}");
            assert_eq!(
                answer.to_value().get("tiles").is_some(),
                cells > 0,
                "{name}"
            );
        }
    }
    assert!(tiled > 0, "tiles.json has no puzzle with tile runs");
}
/// The larger boards of version 14, and what the format refuses around
/// them. A case with the status `error` holds a document that must not
/// decode, and a request about it is an error that says why.
#[test]
fn the_large_grid_examples_have_the_expected_statuses() {
    let cases = cases("large-grids.json");
    let (refused, read): (Vec<&Value>, Vec<&Value>) =
        cases.iter().partition(|case| case["status"] == "error");
    assert!(!refused.is_empty() && !read.is_empty());

    for &case in &read {
        example_has_the_expected_status(case);
    }
    // The file reaches the largest board, its last cell, and the longest
    // line, in every kind of answer.
    let reads = |wanted: &dyn Fn(&Value) -> bool| read.iter().any(|case| wanted(&case["puzzle"]));
    assert!(reads(&|puzzle| puzzle["version"] == 14
        && puzzle["width"] == 25
        && puzzle["height"] == 25));
    assert!(reads(&|puzzle| puzzle["width"] == 20
        && puzzle["height"] == 15
        && puzzle["rules"]["runs"].is_object()));
    assert!(reads(
        &|puzzle| puzzle["width"] == 25 && puzzle["height"] == 1
    ));
    assert!(reads(
        &|puzzle| puzzle["width"] == 1 && puzzle["height"] == 25
    ));
    assert!(reads(
        &|puzzle| puzzle["tileRuns"].is_object() && puzzle["width"] == 25
    ));
    for mode in ["colors", "borders", "both"] {
        assert!(reads(
            &|puzzle| puzzle["answerMode"] == mode && puzzle["width"] == 25
        ));
    }
    for status in ["unique", "none", "multiple"] {
        assert!(read.iter().any(|case| case["status"] == status), "{status}");
    }

    for &case in &refused {
        let name = &case["name"];
        let document = &case["puzzle"];
        let error = Puzzle::from_value(document)
            .expect_err("the document must not decode")
            .to_string();
        assert!(error.starts_with("puzzle"), "{name}: {error}");
        let expected = json!({ "status": "error", "message": error });
        let response = request(&json!({ "op": "solve", "puzzle": document }));
        assert_eq!(response, expected, "{name}");
        let response = request(&json!({ "op": "check", "puzzle": document, "answer": {} }));
        assert_eq!(response, expected, "{name}");
    }
    // An older version keeps the limits it was written with.
    assert!(refused.iter().any(|case| case["puzzle"]["version"] == 10));
}

/// Solves every puzzle of a file of `{name, puzzle, status}` cases and
/// compares what the search established with the status the file gives.
fn examples_have_the_expected_statuses(file: &str) {
    for case in cases(file) {
        example_has_the_expected_status(&case);
    }
}

/// Solves the puzzle of one `{name, puzzle, status}` case and compares what
/// the search established with the status the case gives.
fn example_has_the_expected_status(case: &Value) {
    let name = &case["name"];
    let document = &case["puzzle"];
    let puzzle = Puzzle::from_value(document).unwrap_or_else(|error| panic!("{name}: {error}"));

    // The file says how many answers there are; the witnesses are checked
    // here, since which of several answers a search finds is not fixed.
    let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);
    let (status, witnesses) = match analysis.status {
        Status::None => ("none", 0),
        Status::Unique => ("unique", 1),
        Status::Multiple => ("multiple", 2),
        Status::Inconclusive => panic!("{name}: the search did not finish"),
    };
    assert_eq!(case["status"], status, "{name}");
    assert_eq!(analysis.solutions.len(), witnesses, "{name}");
    for answer in &analysis.solutions {
        assert_eq!(check(&puzzle, answer), Ok(()), "{name}: {answer:?}");
    }
    if let [first, second] = analysis.solutions.as_slice() {
        assert_ne!(first, second, "{name}: the two answers must differ");
    }

    // A host gets the same answers, and each passes a check request.
    let solutions: Vec<Value> = analysis.solutions.iter().map(Answer::to_value).collect();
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
