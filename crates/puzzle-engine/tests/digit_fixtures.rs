//! Runs the engine against the digit puzzle files in `fixtures/` at the
//! repository root, which the browser tests read too. They are kept apart
//! from the files of the color and region puzzles, whose tests do not read
//! them.
//!
//! - `digits.json`: version 11 puzzles as `{name, puzzle, status}`, with the
//!   status a solve request must give them.
//! - `digit-groups.json`: version 12 puzzles with custom groups in the same
//!   layout, beside version 11 ones to compare them with. The first three
//!   are the acceptance puzzles of the issue that defines the groups.
//! - `digit-runs.json`: version 13 puzzles with run clues in the same
//!   layout, beside ones without to compare them with.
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

use common::digits::{Reference, Shading, board_of, cells_of, full_four_by_four};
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
/// puzzle is counted among every full board written out, and shading that
/// is an answer value of its own multiplies the boards by its ways.
fn reference_status(reference: &Reference, four_by_four: &[Vec<[u8; 16]>; 2]) -> &'static str {
    if reference.side != 4 {
        return reference.status();
    }
    let boards = &four_by_four[usize::from(reference.boxed)];
    let shadings = if reference.independent() {
        reference.shadings(2).len()
    } else {
        1
    };
    match boards
        .iter()
        .filter(|board| reference.accepts(*board))
        .count()
        * shadings
    {
        0 => "none",
        1 => "unique",
        _ => "multiple",
    }
}

/// Holds every case of a file of puzzles to its status, by the reference, by
/// the engine, and through the request format, and to the document it
/// encodes back to. Returns each puzzle as the reference read it, with the
/// first of the boards the engine found for it.
fn examples(file: &str, versions: &[u64]) -> Vec<(Reference, Option<Vec<u8>>)> {
    let four_by_four = [full_four_by_four(false), full_four_by_four(true)];
    let mut seen = Vec::new();
    for case in cases(file) {
        let name = &case["name"];
        let document = &case["puzzle"];
        let version = document["version"].as_u64().expect("a version");
        assert!(versions.contains(&version), "{name}");
        let puzzle =
            DigitPuzzle::from_value(document).unwrap_or_else(|error| panic!("{name}: {error}"));
        let reference = Reference::read(document);
        assert_eq!(
            case["status"],
            reference_status(&reference, &four_by_four),
            "{name}"
        );
        assert_eq!(puzzle.version(), version, "{name}");
        assert_eq!(&puzzle.to_value(), document, "{name}");
        assert_eq!(
            puzzle.custom_groups().len(),
            reference.custom_groups().len(),
            "{name}"
        );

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
                reference.accepts_answer(&answer.to_value()),
                "{name}: {answer:?}"
            );
            assert_eq!(
                answer.shaded.is_some(),
                reference.independent(),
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
        let first = analysis.solutions.first();
        seen.push((reference, first.map(|answer| board_of(&answer.to_value()))));
    }
    seen
}

#[test]
fn the_digit_examples_have_the_expected_statuses() {
    let seen = examples("digits.json", &[11]);
    // The file covers both sizes, each with and without boxes.
    for kind in [(4, true), (4, false), (9, true), (9, false)] {
        assert!(
            seen.iter()
                .any(|(reference, _)| (reference.side, reference.boxed) == kind),
            "digits.json has no {kind:?} puzzle"
        );
    }
}

#[test]
fn the_group_examples_have_the_expected_statuses() {
    let seen = examples("digit-groups.json", &[11, 12]);
    // The acceptance puzzles come first, each with its one answer.
    let acceptance = [
        (4, true, 2, "1234431221433421"),
        (4, false, 4, "2431124331244312"),
        (
            9,
            true,
            2,
            "314785269785269431269134587697512843821346795453897612546923178978651324132478956",
        ),
    ];
    assert!(seen.len() >= acceptance.len());
    for ((reference, found), (side, boxed, groups, answer)) in seen.iter().zip(acceptance) {
        assert_eq!((reference.side, reference.boxed), (side, boxed));
        assert_eq!(reference.custom_groups().len(), groups);
        assert_eq!(reference.answers(2), [cells_of(answer)]);
        assert_eq!(found.as_deref(), Some(cells_of(answer).as_slice()));
    }
    // The file covers both sizes, each with and without boxes, short and
    // full groups, a puzzle without any, and the most a document can list.
    for kind in [(4, true), (4, false), (9, true), (9, false)] {
        assert!(
            seen.iter().any(|(reference, _)| {
                (reference.side, reference.boxed) == kind && !reference.custom_groups().is_empty()
            }),
            "digit-groups.json has no {kind:?} puzzle with groups"
        );
    }
    let groups = || {
        seen.iter().flat_map(|(reference, _)| {
            reference
                .custom_groups()
                .iter()
                .map(move |group| (group.len(), reference.side))
        })
    };
    assert!(groups().any(|(cells, side)| cells == side), "a full group");
    assert!(groups().any(|(cells, side)| cells < side), "a short group");
    let counts = |count: usize| {
        seen.iter().any(|(reference, _)| {
            reference
                .groups
                .as_ref()
                .is_some_and(|groups| groups.len() == count)
        })
    };
    assert!(counts(0), "a version 12 puzzle without groups");
    assert!(counts(64), "a puzzle with 64 groups");
}

#[test]
fn the_run_examples_have_the_expected_statuses() {
    let seen = examples("digit-runs.json", &[11, 12, 13]);
    // The acceptance puzzle of the issue that defines the run clues: three
    // clues read against the even digits leave one answer.
    let even_picture =
        Reference::new(4, true, &[(0, 1), (2, 4), (6, 1)]).shaded(Some(Shading::written(
            &["-", "-", "1 1", "2"],
            &["-", "-", "-", "2"],
            Some(&[2, 4]),
        )));
    let answer = cells_of("1243431221343421");
    let found = seen.iter().find(|(reference, _)| {
        reference.side == 4
            && reference.boxed
            && reference.givens == even_picture.givens
            && reference.custom_groups().is_empty()
            && reference.shading() == even_picture.shading()
    });
    let (_, board) = found.expect("digit-runs.json has the Even picture puzzle");
    assert_eq!(board.as_deref(), Some(answer.as_slice()));
    assert_eq!(even_picture.answers(2), [answer]);

    // The file covers both sizes with digits that shade, shading that is
    // an answer value of its own, and a version 13 puzzle without shading.
    for side in [4, 9] {
        assert!(
            seen.iter().any(|(reference, _)| {
                reference.side == side && reference.shading_digits().is_some()
            }),
            "digit-runs.json has no {side}x{side} puzzle whose digits shade"
        );
    }
    assert!(
        seen.iter().any(|(reference, _)| reference.independent()),
        "digit-runs.json has no puzzle with independent shading"
    );
    assert!(
        seen.iter()
            .any(|(reference, _)| reference.shading == Some(None)),
        "digit-runs.json has no version 13 puzzle without shading"
    );
}

/// Whether an answer document follows the answer format for a board of the
/// given side, read without the engine. Only an answer to a puzzle with
/// independent shading lists shaded cells, and it must.
fn well_formed(answer: &Value, side: usize, independent: bool) -> bool {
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
    let shaded = match (fields.get("shaded"), independent) {
        (None, false) => true,
        (Some(Value::Array(cells)), true) => {
            let cells: Option<Vec<u64>> = cells.iter().map(Value::as_u64).collect();
            cells.is_some_and(|cells| {
                cells.windows(2).all(|pair| pair[0] < pair[1])
                    && cells
                        .iter()
                        .all(|&cell| (0..side * side).any(|at| is(&json!(cell), at)))
            })
        }
        _ => false,
    };
    shaded
        && fields.len() == 3 + usize::from(independent)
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
        let expected = if !well_formed(answer, reference.side, reference.independent()) {
            "error"
        } else if reference.accepts_answer(answer) {
            "valid"
        } else {
            "invalid"
        };
        assert_eq!(case["status"], expected, "{name}");
        match DigitAnswer::from_value(answer, &puzzle) {
            Ok(decoded) => {
                assert_eq!(decoded.digits.len(), puzzle.cell_count(), "{name}");
                assert_eq!(&decoded.to_value(), answer, "{name}");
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
            // A document that says it is version 11, 12 or 13 gets the
            // digit decoder's explanation.
            Ok(value)
                if [json!(11), json!(12), json!(13)]
                    .iter()
                    .any(|version| value.get("version") == Some(version)) =>
            {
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
