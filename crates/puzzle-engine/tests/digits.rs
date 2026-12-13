//! Digit puzzles, version 11: the document, the groups, the checker, the
//! search and its budget, and the request format.
//!
//! Expected answers and counts come from `common::digits`, which reads the
//! rules on its own, or from boards written out in the issue that defines the
//! format. Nothing here takes the engine's word for what a puzzle means.

mod common;

use common::digits::{
    Reference, all_row_boards, answer_document, board_of, cells_of, full_four_by_four,
};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    DEFAULT_NODE_LIMIT, DIGIT_VERSION, DigitAnalysis, DigitAnswer, DigitGroupKind, DigitPuzzle,
    MAX_DIGIT_CELLS, MAX_DIGIT_SIDE, Puzzle, Status, check_digits, solve_digits,
};
use serde_json::{Value, json};

const MORNING: &str = "
    .64..12..
    ...35....
    95.482637
    .1..2...3
    237...965
    6...3..1.
    173248.96
    ....73...
    ..51..37.";
const MORNING_ANSWER: &str =
    "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
const MORNING_SECOND: &str =
    "368791254742356189951482637519627843237814965684935712173248596896573421425169378";
const CORNERS_ANSWER: &str = "1234341241232341";
const CORNERS_SECOND: &str = "4231241331241342";
const NO_BOARDS: [Vec<u8>; 0] = [];

/// Different subsets of the completed example, with digits relabelled.
/// Each still has just one answer but requires more than single candidates.
const HARD: [&str; 3] = [
    "...7...5.....5.1..9......3..1..27...2..8.4...6.89..7...7...8..6.......2......93.4",
    ".....3.7.9.4.7..6.....1.....3.8.9..5.5.1.62..........43........6...9........8259.",
    "......6..2...9...4.....6.7.9..16.......3..4.9.83....5...76.3....4...7..5..951.72.",
];

fn morning() -> Reference {
    Reference::written(9, true, MORNING)
}

fn corners() -> Reference {
    Reference::new(4, true, &[(1, 2), (5, 4), (6, 1), (9, 1), (10, 2), (14, 4)])
}

fn decode(document: &Value) -> DigitPuzzle {
    DigitPuzzle::from_value(document).unwrap_or_else(|error| panic!("{error}\nin {document}"))
}

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

fn board(answer: &DigitAnswer) -> Vec<u8> {
    for (index, &(cell, _)) in answer.digits.iter().enumerate() {
        assert_eq!(usize::from(cell), index, "cells are listed in order");
    }
    answer.digits.iter().map(|&(_, digit)| digit).collect()
}

fn answer_of(board: &[u8]) -> DigitAnswer {
    let digits = (0..).zip(board.iter().copied()).collect();
    DigitAnswer {
        digits,
        shaded: None,
    }
}

fn status_name(status: Status) -> &'static str {
    match status {
        Status::None => "none",
        Status::Unique => "unique",
        Status::Multiple => "multiple",
        Status::Inconclusive => "inconclusive",
    }
}

/// Analyzes a puzzle and confirms every answer found without the engine, and
/// with its checker and through the request format too.
fn analyze(reference: &Reference, node_limit: u64) -> DigitAnalysis {
    let document = reference.document();
    let puzzle = decode(&document);
    let analysis = solve_digits(&puzzle, node_limit);
    let expected = match analysis.status {
        Status::None => 0..=0,
        Status::Unique => 1..=1,
        Status::Multiple => 2..=2,
        Status::Inconclusive => 0..=1,
    };
    assert!(expected.contains(&analysis.solutions.len()), "{analysis:?}");
    for answer in &analysis.solutions {
        assert_eq!(answer.digits.len(), puzzle.cell_count());
        assert!(reference.accepts(&board(answer)), "{answer:?}");
        assert_eq!(check_digits(&puzzle, answer), Ok(()), "{answer:?}");
        let verdict = request(&json!({
            "op": "check", "puzzle": document, "answer": answer.to_value(),
        }));
        assert_eq!(verdict, json!({ "status": "valid" }));
    }
    if let [first, second] = analysis.solutions.as_slice() {
        assert_ne!(board(first), board(second), "the two answers must differ");
    }
    analysis
}

/// Analyzes with the default budget, which must settle the question, and
/// compares the outcome with the reference.
fn settled(reference: &Reference) -> Vec<Vec<u8>> {
    let analysis = analyze(reference, DEFAULT_NODE_LIMIT);
    assert_eq!(
        status_name(analysis.status),
        reference.status(),
        "{reference:?}"
    );
    analysis.solutions.iter().map(board).collect()
}

/// A small repeatable source of numbers for picking cases.
struct Sequence(u64);

impl Sequence {
    fn next(&mut self, below: u64) -> u64 {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 33) % below
    }
}

#[test]
fn the_limits_are_those_of_a_nine_by_nine_board() {
    assert_eq!(DIGIT_VERSION, 11);
    assert_eq!(MAX_DIGIT_SIDE, 9);
    assert_eq!(MAX_DIGIT_CELLS, 81);
}

#[test]
fn a_document_decodes_into_its_parts_and_back() {
    let document = json!({
        "version": 11,
        "title": "Four corners",
        "width": 4,
        "height": 4,
        "givens": [[1, 2], [5, 4], [6, 1], [9, 1], [10, 2], [14, 4]],
        "rules": { "boxes": { "width": 2, "height": 2 } }
    });
    let puzzle = decode(&document);
    assert_eq!(puzzle.title(), "Four corners");
    assert_eq!(puzzle.side(), 4);
    assert_eq!(puzzle.cell_count(), 16);
    assert_eq!(puzzle.boxes(), Some((2, 2)));
    assert_eq!(
        puzzle.givens(),
        [(1, 2), (5, 4), (6, 1), (9, 1), (10, 2), (14, 4)]
    );
    assert_eq!(puzzle.to_value(), document);
    assert_eq!(
        DigitPuzzle::from_json(&document.to_string()).as_ref(),
        Ok(&puzzle)
    );

    // Givens keep the order of the file, and a board without boxes says so.
    let mut plain = document.clone();
    plain["givens"] = json!([[14, 4], [1, 2], [15, 1]]);
    plain["rules"]["boxes"] = Value::Null;
    let puzzle = decode(&plain);
    assert_eq!(puzzle.givens(), [(14, 4), (1, 2), (15, 1)]);
    assert_eq!(puzzle.boxes(), None);
    assert_eq!(puzzle.to_value(), plain);
}

#[test]
fn the_edges_of_the_format_are_accepted() {
    let nine = Reference::new(9, true, &[(80, 9), (0, 1)]);
    let puzzle = decode(&nine.document());
    assert_eq!(puzzle.givens(), [(80, 9), (0, 1)]);
    assert_eq!(puzzle.boxes(), Some((3, 3)));
    assert_eq!(puzzle.coordinate(80), "I9");
    assert_eq!(puzzle.coordinate(0), "A1");
    assert_eq!(puzzle.coordinate(9), "A2");

    let mut titled = nine.document();
    titled["title"] = json!("é".repeat(100));
    decode(&titled);
    decode(&Reference::new(9, false, &[]).document());
    decode(&Reference::new(4, false, &[(15, 4)]).document());

    // Givens that repeat a digit in a group are valid input.
    let repeated = Reference::new(4, true, &[(0, 3), (3, 3)]);
    decode(&repeated.document());
    assert_eq!(settled(&repeated), NO_BOARDS);
}

#[test]
fn the_groups_are_the_rows_the_columns_and_the_boxes() {
    for (side, boxed) in [(4, true), (4, false), (9, true), (9, false)] {
        let reference = Reference::new(side, boxed, &[]);
        let puzzle = decode(&reference.document());
        let groups = puzzle.groups();
        assert_eq!(groups.len(), side * if boxed { 3 } else { 2 });
        for (position, group) in groups.iter().enumerate() {
            let kind = [
                DigitGroupKind::Row,
                DigitGroupKind::Column,
                DigitGroupKind::Box,
            ][position / side];
            assert_eq!(group.kind(), kind);
            assert_eq!(usize::from(group.index()), position % side);
            assert_eq!(group.cells().len(), side);
            assert!(group.cells().is_sorted_by(|low, high| low < high));
        }
        // Two cells share a group exactly when the rules keep them apart.
        for first in 0..side * side {
            for second in 0..side * side {
                let together = first != second
                    && groups.iter().any(|group| {
                        let has = |cell: usize| {
                            group
                                .cells()
                                .iter()
                                .any(|&member| usize::from(member) == cell)
                        };
                        has(first) && has(second)
                    });
                assert_eq!(together, reference.see_each_other(first, second));
            }
        }
    }

    let four = decode(&Reference::new(4, true, &[]).document());
    assert_eq!(four.groups()[0].cells(), [0, 1, 2, 3]);
    assert_eq!(four.groups()[5].cells(), [1, 5, 9, 13]);
    assert_eq!(four.groups()[9].cells(), [2, 3, 6, 7]);
    let nine = decode(&Reference::new(9, true, &[]).document());
    assert_eq!(
        nine.groups()[26].cells(),
        [60, 61, 62, 69, 70, 71, 78, 79, 80]
    );
}

#[test]
fn malformed_puzzles_are_refused_with_the_place_of_the_problem() {
    let four = corners().document();
    let nine = morning().document();
    let cases: Vec<(&Value, &str, Value)> = vec![
        (&four, "/version", json!(10)),
        (&four, "/version", json!(12)),
        (&four, "/version", json!("11")),
        (&four, "/version", json!(11.5)),
        (&four, "/title", json!(7)),
        (&four, "/title", json!("x".repeat(101))),
        (&four, "/width", json!(5)),
        (&four, "/width", json!(0)),
        (&four, "/width", json!(8)),
        (&four, "/width", json!(9)),
        (&four, "/width", json!("4")),
        (&four, "/height", json!(9)),
        (&four, "/height", json!(3)),
        (&nine, "/width", json!(4)),
        (&nine, "/width", json!(16)),
        (&four, "/givens", json!({})),
        (&four, "/givens", json!(null)),
        (&four, "/givens/0", json!([1])),
        (&four, "/givens/0", json!([1, 2, 3])),
        (&four, "/givens/0", json!("1,2")),
        (&four, "/givens/0", json!({ "cell": 1, "digit": 2 })),
        (&four, "/givens/0", json!([16, 2])),
        (&four, "/givens/0", json!([-1, 2])),
        (&four, "/givens/0", json!([1.5, 2])),
        (&four, "/givens/0", json!(["1", 2])),
        (&four, "/givens/0", json!([1, 0])),
        (&four, "/givens/0", json!([1, 5])),
        (&four, "/givens/0", json!([1, "2"])),
        (&four, "/givens/0", json!([1, 2.5])),
        (&four, "/givens/0", json!([1, null])),
        (&four, "/givens/0", json!([5, 2])),
        (&four, "/givens/5", json!([1, 2])),
        (&nine, "/givens/0", json!([81, 1])),
        (&nine, "/givens/0", json!([300, 1])),
        (&nine, "/givens/0", json!([1, 10])),
        (&four, "/rules", json!(null)),
        (&four, "/rules", json!({})),
        (
            &four,
            "/rules",
            json!({ "boxes": null, "alternate": false }),
        ),
        (&four, "/rules/boxes", json!(false)),
        (&four, "/rules/boxes", json!([2, 2])),
        (&four, "/rules/boxes", json!({ "width": 2 })),
        (&four, "/rules/boxes", json!({ "height": 2 })),
        (
            &four,
            "/rules/boxes",
            json!({ "width": 2, "height": 2, "depth": 2 }),
        ),
        (&four, "/rules/boxes", json!({ "width": 3, "height": 3 })),
        (&four, "/rules/boxes", json!({ "width": 4, "height": 1 })),
        (&four, "/rules/boxes", json!({ "width": 2, "height": 4 })),
        (&four, "/rules/boxes", json!({ "width": "2", "height": 2 })),
        (&nine, "/rules/boxes", json!({ "width": 2, "height": 2 })),
        (&nine, "/rules/boxes", json!({ "width": 9, "height": 1 })),
    ];
    let mut documents: Vec<Value> = cases
        .into_iter()
        .map(|(base, place, value)| {
            let mut document = base.clone();
            *document.pointer_mut(place).expect("the place exists") = value;
            document
        })
        .collect();
    for name in ["version", "title", "width", "height", "givens", "rules"] {
        let mut document = four.clone();
        document.as_object_mut().expect("an object").remove(name);
        documents.push(document);
    }
    for extra in ["holes", "colors", "answerMode", "tileRuns", "digits"] {
        let mut document = four.clone();
        document[extra] = json!([]);
        documents.push(document);
    }
    documents.extend([json!(null), json!([]), json!("puzzle")]);

    for document in &documents {
        let error = DigitPuzzle::from_value(document).expect_err(&format!("{document}"));
        assert!(error.path().starts_with("puzzle"), "{error}");
        assert!(!error.problem().is_empty(), "{error}");
        let answer = answer_document(&cells_of(CORNERS_ANSWER));
        for response in [
            request(&json!({ "op": "solve", "puzzle": document })),
            request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        ] {
            assert_eq!(response["status"], "error", "{document}: {response}");
            assert!(response["message"].is_string(), "{response}");
        }
    }
    assert!(
        DigitPuzzle::from_json("{").is_err(),
        "text that is not JSON"
    );
}

#[test]
fn puzzle_errors_name_the_place_of_the_problem() {
    let four = corners().document();
    let error = |place: &str, value: Value| {
        let mut document = four.clone();
        *document.pointer_mut(place).expect("the place exists") = value;
        DigitPuzzle::from_value(&document)
            .expect_err("malformed")
            .to_string()
    };
    assert!(error("/givens/2", json!([16, 1])).starts_with("puzzle.givens[2][0]: cell 16 "));
    assert!(error("/givens/2", json!([6, 5])).starts_with("puzzle.givens[2][1]: "));
    assert!(error("/givens/3", json!([1, 3])).starts_with("puzzle.givens[3]: cell 1 "));
    assert!(error("/height", json!(9)).starts_with("puzzle.height: "));
    assert!(error("/rules/boxes/width", json!(3)).starts_with("puzzle.rules.boxes.width: "));
}

#[test]
fn the_two_kinds_of_puzzle_do_not_read_each_other() {
    // The color and region puzzle refuses version 11 as it always has.
    let error = Puzzle::from_value(&corners().document()).expect_err("a digit document");
    assert_eq!(error.path(), "puzzle.version");
    let legacy = legacy_document(10);
    let error = DigitPuzzle::from_value(&legacy).expect_err("a color document");
    assert_eq!(error.path(), "puzzle.version");

    // A version 10 document does not become a digit puzzle by carrying its
    // fields, nor a digit puzzle a larger color board.
    let mut mixed = legacy.clone();
    mixed["givens"] = json!([]);
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": mixed }))["status"],
        "error"
    );
    let mut wide = legacy;
    wide["width"] = json!(9);
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": wide }))["status"],
        "error"
    );
}

/// A one-cell color puzzle of the given version with every field the
/// version has.
fn legacy_document(version: u64) -> Value {
    let mut document = json!({
        "version": version, "title": "", "width": 1, "height": 1, "holes": [],
        "colors": [], "edges": [],
        "rules": { "alternate": false, "regionSize": null },
    });
    let added: [(u64, &str, Value); 8] = [
        (2, "answerMode", json!("colors")),
        (2, "relations", json!([])),
        (5, "areas", json!([])),
        (6, "differences", json!([])),
        (7, "shapes", json!([])),
        (8, "counts", json!([])),
        (9, "chains", json!([])),
        (10, "tileRuns", json!(null)),
    ];
    for (since, name, value) in added {
        if version >= since {
            document[name] = value;
        }
    }
    if version >= 3 {
        document["rules"]["regionShape"] = json!(null);
    }
    if version >= 4 {
        document["rules"]["runs"] = json!(null);
    }
    document
}

#[test]
fn answers_to_earlier_puzzles_cannot_carry_digits() {
    for version in 1..=10 {
        let puzzle = legacy_document(version);
        let answer = json!({ "colors": [[0, "blue"]], "edges": [] });
        let check =
            |answer: &Value| request(&json!({ "op": "check", "puzzle": puzzle, "answer": answer }));
        assert_eq!(check(&answer), json!({ "status": "valid" }), "{version}");
        for digits in [json!([]), json!([[0, 1]]), json!(null)] {
            let mut carrying = answer.clone();
            carrying["digits"] = digits;
            let response = check(&carrying);
            assert_eq!(response["status"], "error", "{version}: {response}");
            let message = response["message"].as_str().expect("a message");
            assert!(message.contains("digits"), "{version}: {message}");
            let decoded = Puzzle::from_value(&puzzle).expect("a valid puzzle");
            assert!(puzzle_engine::Answer::from_value(&carrying, &decoded).is_err());
        }
        // Its solutions have no such field either.
        let solved = request(&json!({ "op": "solve", "puzzle": puzzle }));
        assert_eq!(solved["status"], "multiple", "{version}");
        for solution in solved["solutions"].as_array().expect("solutions") {
            assert!(solution.get("digits").is_none(), "{version}: {solution}");
        }
    }

    // A puzzle with tiles keeps its own answer fields and gains no other.
    let tiled = json!({
        "version": 10, "title": "", "width": 1, "height": 1, "holes": [],
        "answerMode": "colors", "colors": [], "edges": [], "relations": [], "areas": [],
        "differences": [], "shapes": [], "counts": [], "chains": [],
        "tileRuns": {
            "background": "#000000", "inks": [{ "id": 1, "color": "#ffffff" }],
            "tiles": [{ "id": "W", "kind": "solid", "ink": 1 }], "fixed": [],
            "rows": [null], "columns": [null],
        },
        "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null },
    });
    let answer = json!({ "colors": [], "edges": [], "tiles": [[0, "W"]] });
    let check =
        |answer: &Value| request(&json!({ "op": "check", "puzzle": tiled, "answer": answer }));
    assert_eq!(check(&answer), json!({ "status": "valid" }));
    let mut carrying = answer;
    carrying["digits"] = json!([[0, 1]]);
    assert_eq!(check(&carrying)["status"], "error");
}

#[test]
fn malformed_answers_are_errors() {
    let reference = corners();
    let document = reference.document();
    let puzzle = decode(&document);
    let good = answer_document(&cells_of(CORNERS_ANSWER));
    assert_eq!(
        DigitAnswer::from_value(&good, &puzzle).map(|answer| board(&answer)),
        Ok(cells_of(CORNERS_ANSWER))
    );
    assert_eq!(
        DigitAnswer::from_json(&good.to_string(), &puzzle).map(|answer| answer.to_value()),
        Ok(good.clone())
    );

    let changed = |place: &str, value: Value| {
        let mut answer = good.clone();
        *answer.pointer_mut(place).expect("the place exists") = value;
        answer
    };
    let mut answers = vec![
        json!(null),
        json!([]),
        json!("1234341241232341"),
        changed("/colors", json!([[0, "blue"]])),
        changed("/colors", json!(null)),
        changed("/edges", json!([[0, 1, "open"]])),
        changed("/edges", json!({})),
        changed("/digits", json!(null)),
        changed("/digits", json!("1234341241232341")),
        changed("/digits", json!([])),
        changed("/digits/3", json!([3])),
        changed("/digits/3", json!([3, 4, 4])),
        changed("/digits/3", json!(4)),
        changed("/digits/3", json!([3, 0])),
        changed("/digits/3", json!([3, 5])),
        changed("/digits/3", json!([3, "4"])),
        changed("/digits/3", json!([3, 4.5])),
        changed("/digits/3", json!([3, null])),
        changed("/digits/3", json!([2, 4])),
        changed("/digits/3", json!([4, 4])),
        changed("/digits/15", json!([16, 1])),
        changed("/digits/15", json!([14, 1])),
        changed("/digits/0", json!([-1, 1])),
        changed("/digits/0", json!([1, 1])),
    ];
    for name in ["colors", "edges", "digits"] {
        let mut answer = good.clone();
        answer.as_object_mut().expect("an object").remove(name);
        answers.push(answer);
    }
    for extra in ["tiles", "notes", "givens"] {
        let mut answer = good.clone();
        answer[extra] = json!([]);
        answers.push(answer);
    }
    // One cell short at either end or in the middle, and one too many.
    for cell in [0, 7, 15] {
        let mut answer = good.clone();
        answer["digits"]
            .as_array_mut()
            .expect("a list")
            .remove(cell);
        answers.push(answer);
    }
    let mut long = good.clone();
    long["digits"]
        .as_array_mut()
        .expect("a list")
        .push(json!([16, 1]));
    answers.push(long);

    for answer in &answers {
        let error = DigitAnswer::from_value(answer, &puzzle).expect_err(&format!("{answer}"));
        assert!(error.path().starts_with("answer"), "{error}");
        let response = request(&json!({ "op": "check", "puzzle": document, "answer": answer }));
        assert_eq!(
            response,
            json!({ "status": "error", "message": error.to_string() }),
            "{answer}"
        );
    }

    // The same board is an answer to no puzzle of another size.
    let nine = decode(&morning().document());
    assert!(DigitAnswer::from_value(&good, &nine).is_err());
    let full = answer_document(&cells_of(MORNING_ANSWER));
    assert!(DigitAnswer::from_value(&full, &puzzle).is_err());
    assert!(DigitAnswer::from_value(&full, &nine).is_ok());
}

#[test]
fn the_checker_refuses_answers_built_without_the_decoder() {
    let puzzle = decode(&corners().document());
    let good = cells_of(CORNERS_ANSWER);
    assert_eq!(check_digits(&puzzle, &answer_of(&good)), Ok(()));
    // The order of the pairs plays no part for the checker itself.
    let mut reversed = answer_of(&good);
    reversed.digits.reverse();
    assert_eq!(check_digits(&puzzle, &reversed), Ok(()));

    let mut short = answer_of(&good);
    short.digits.pop();
    let mut twice = answer_of(&good);
    twice.digits[15] = (0, 1);
    let mut outside = answer_of(&good);
    outside.digits[15] = (16, 1);
    let mut zero = answer_of(&good);
    zero.digits[15] = (15, 0);
    let mut large = answer_of(&good);
    large.digits[15] = (15, 5);
    for answer in [DigitAnswer::default(), short, twice, outside, zero, large] {
        assert!(check_digits(&puzzle, &answer).is_err(), "{answer:?}");
    }
}

/// The verdict of a check request on a full board, with the explanation of
/// a refusal.
fn verdict(reference: &Reference, board: &[u8]) -> Result<(), String> {
    let document = reference.document();
    let response = request(&json!({
        "op": "check", "puzzle": document, "answer": answer_document(board),
    }));
    let native = check_digits(&decode(&document), &answer_of(board));
    match response["status"].as_str() {
        Some("valid") => {
            assert_eq!(response, json!({ "status": "valid" }));
            assert_eq!(native, Ok(()));
            Ok(())
        }
        Some("invalid") => {
            let message = response["message"].as_str().expect("a message").to_owned();
            assert_eq!(native, Err(message.clone()));
            Err(message)
        }
        _ => panic!("{response}"),
    }
}

/// Asserts that a board is refused and that the explanation names every one
/// of the given coordinates.
fn refused_naming(reference: &Reference, board: &[u8], coordinates: &[&str]) {
    assert!(!reference.accepts(board));
    let message = verdict(reference, board).expect_err("an invalid answer");
    for coordinate in coordinates {
        assert!(message.contains(coordinate), "{message}");
    }
}

#[test]
fn invalid_answers_are_explained_with_coordinates() {
    let reference = corners();
    let good = cells_of(CORNERS_ANSWER);
    assert_eq!(verdict(&reference, &good), Ok(()));

    // B1 is given as 2. Swapping the first two rows keeps every group whole
    // and moves the givens.
    let mut swapped = good.clone();
    swapped[..8].rotate_left(4);
    assert!(Reference::new(4, true, &[]).accepts(&swapped));
    refused_naming(&reference, &swapped, &["B1"]);

    // A repeat in the first row alone, with the column and box repeats that
    // follow from it found later.
    let mut repeated = good.clone();
    repeated[0] = 3;
    refused_naming(&reference, &repeated, &["A1", "C1", "3"]);

    // Four equal rows keep every row whole and no column.
    let equal: Vec<u8> = cells_of("2143214321432143");
    refused_naming(&Reference::new(4, false, &[]), &equal, &["A1", "A2"]);

    // The second filling of the board without boxes keeps every given, row,
    // and column, and repeats digits in its boxes alone: the first holds 4,
    // 2, 2, 4.
    let second = cells_of(CORNERS_SECOND);
    assert_eq!(verdict(&Reference::new(4, false, &[]), &second), Ok(()));
    assert_eq!(verdict(&reference.without_boxes(), &second), Ok(()));
    refused_naming(&reference, &second, &["B1", "A2", "2"]);
}

#[test]
fn the_last_cell_of_row_nine_is_checked() {
    let reference = morning();
    let good = cells_of(MORNING_ANSWER);
    assert_eq!(good.len(), 81);
    assert_eq!(verdict(&reference, &good), Ok(()));
    assert_eq!(good[80], 4);

    // I9 is not given, so a wrong digit there shows up in its groups.
    assert!(reference.givens.iter().all(|&(cell, _)| cell != 80));
    for wrong in [1, 9] {
        let mut changed = good.clone();
        changed[80] = wrong;
        refused_naming(&reference, &changed, &["I9"]);
    }
    // With boxes switched off and I9 given, each kind of problem there is
    // still found.
    let given = Reference::new(9, false, &[(80, 4)]);
    assert_eq!(verdict(&given, &good), Ok(()));
    let mut changed = good.clone();
    changed[80] = 1;
    refused_naming(&given, &changed, &["I9", "4"]);
    refused_naming(&Reference::new(9, false, &[(80, 5)]), &good, &["I9", "5"]);
    // Exchanging the last cells of rows 8 and 9 keeps column I whole and
    // puts a second 4 in row 8, which starts with one.
    let mut swapped = good.clone();
    swapped.swap(71, 80);
    refused_naming(&Reference::new(9, false, &[]), &swapped, &["A8", "I8", "4"]);
}

#[test]
fn every_four_by_four_board_gets_the_verdict_of_the_rules() {
    let plain = decode(&Reference::new(4, false, &[]).document());
    let boxed = decode(&Reference::new(4, true, &[]).document());
    let rules = (Reference::new(4, false, &[]), Reference::new(4, true, &[]));
    let (mut latin, mut classic) = (0, 0);
    for board in all_row_boards() {
        let answer = answer_of(&board);
        let plain_ok = check_digits(&plain, &answer).is_ok();
        let boxed_ok = check_digits(&boxed, &answer).is_ok();
        assert_eq!(plain_ok, rules.0.obeys_groups(&board), "{board:?}");
        assert_eq!(boxed_ok, rules.1.obeys_groups(&board), "{board:?}");
        assert!(plain_ok || !boxed_ok, "{board:?}");
        latin += usize::from(plain_ok);
        classic += usize::from(boxed_ok);
    }
    assert_eq!((latin, classic), (576, 288));

    // A board with a repeat inside a row is no answer either. These lie
    // outside the boards above, so a sample of them stands for the rest.
    let mut sequence = Sequence(38);
    for _ in 0..20_000 {
        let board: Vec<u8> = (0..16)
            .map(|_| u8::try_from(sequence.next(4)).expect("small") + 1)
            .collect();
        let answer = answer_of(&board);
        assert_eq!(
            check_digits(&plain, &answer).is_ok(),
            rules.0.obeys_groups(&board)
        );
        assert_eq!(
            check_digits(&boxed, &answer).is_ok(),
            rules.1.obeys_groups(&board)
        );
    }
}

/// Counts the answers of a puzzle with the search alone, by fixing the first
/// free cell to each digit in turn wherever the search reports several.
fn count_by_search(reference: &Reference) -> usize {
    let analysis = analyze(reference, DEFAULT_NODE_LIMIT);
    match analysis.status {
        Status::None => 0,
        Status::Unique => 1,
        Status::Multiple => {
            let cell = (0..reference.side * reference.side)
                .find(|cell| reference.givens.iter().all(|(given, _)| given != cell))
                .expect("a puzzle with several answers has a free cell");
            let side = u8::try_from(reference.side).expect("small");
            (1..=side)
                .map(|digit| count_by_search(&reference.with(cell, digit)))
                .sum()
        }
        Status::Inconclusive => panic!("the search did not finish: {reference:?}"),
    }
}

#[test]
fn a_blank_four_by_four_has_288_boards_with_boxes_and_576_without() {
    assert_eq!(full_four_by_four(true).len(), 288);
    assert_eq!(full_four_by_four(false).len(), 576);
    assert_eq!(count_by_search(&Reference::new(4, true, &[])), 288);
    assert_eq!(count_by_search(&Reference::new(4, false, &[])), 576);
}

#[test]
fn four_by_four_searches_agree_with_every_board_written_out() {
    let mut sequence = Sequence(11);
    for boxed in [true, false] {
        let boards = full_four_by_four(boxed);
        let matching = |reference: &Reference| -> Vec<Vec<u8>> {
            let fits = boards.iter().filter(|board| reference.keeps_givens(*board));
            fits.map(|board| board.to_vec()).collect()
        };
        let mut seen = [0_usize; 3];
        let mut compare = |reference: &Reference| {
            let expected = matching(reference);
            let analysis = analyze(reference, DEFAULT_NODE_LIMIT);
            let found: Vec<Vec<u8>> = analysis.solutions.iter().map(board).collect();
            let status = match expected.len() {
                0 => Status::None,
                1 => Status::Unique,
                _ => Status::Multiple,
            };
            assert_eq!(analysis.status, status, "{reference:?}");
            assert!(found.iter().all(|board| expected.contains(board)));
            assert_eq!(found.len(), expected.len().min(2), "{reference:?}");
            seen[expected.len().min(2)] += 1;
        };

        // Givens taken from a full board, a different choice for each.
        for full in &boards {
            for round in 0..4 {
                // About a quarter, a half, three quarters, and an eighth of
                // the cells.
                let (first, second) = (sequence.next(1 << 16), sequence.next(1 << 16));
                let mask = match round {
                    0 => first & second,
                    1 => first,
                    2 => first | second,
                    _ => first & second & sequence.next(1 << 16),
                };
                let givens: Vec<(usize, u8)> = (0..16)
                    .filter(|cell| (mask >> cell) & 1 == 1)
                    .map(|cell| (cell, full[cell]))
                    .collect();
                compare(&Reference::new(4, boxed, &givens));
            }
        }
        // Givens placed without regard to any board, most of which clash
        // sooner or later.
        for _ in 0..3_000 {
            let mut reference = Reference::new(4, boxed, &[]);
            for _ in 0..=sequence.next(7) {
                let cell = usize::try_from(sequence.next(16)).expect("small");
                let digit = u8::try_from(sequence.next(4)).expect("small") + 1;
                reference = reference.with(cell, digit);
            }
            compare(&reference);
        }
        assert!(seen.iter().all(|&count| count > 50), "{seen:?}");
    }
}

#[test]
fn four_corners_has_one_answer_with_boxes_and_two_without() {
    let reference = corners();
    assert_eq!(settled(&reference), [cells_of(CORNERS_ANSWER)]);

    let plain = reference.without_boxes();
    let mut found = settled(&plain);
    found.sort();
    assert_eq!(found, [cells_of(CORNERS_ANSWER), cells_of(CORNERS_SECOND)]);
    // Exactly two, by every board written out.
    let all = full_four_by_four(false);
    assert_eq!(
        all.iter()
            .filter(|board| plain.keeps_givens(*board))
            .count(),
        2
    );
    assert!(verdict(&reference, &cells_of(CORNERS_SECOND)).is_err());
}

#[test]
fn morning_squares_has_one_answer_a_player_reaches_cell_by_cell() {
    let reference = morning();
    assert_eq!(reference.givens.len(), 40);
    assert!(reference.givens.contains(&(2, 4)));
    assert!(reference.givens.contains(&(5, 1)));
    assert_eq!(reference.fill_single_candidates(), cells_of(MORNING_ANSWER));
    assert_eq!(settled(&reference), [cells_of(MORNING_ANSWER)]);
    assert_eq!(reference.answers(3), [cells_of(MORNING_ANSWER)]);
    // Nothing in it needs a choice, so no budget is too small for it.
    for limit in [0, 1, 2] {
        let analysis = analyze(&reference, limit);
        assert_eq!(analysis.status, Status::Unique, "{limit}");
        assert_eq!(board(&analysis.solutions[0]), cells_of(MORNING_ANSWER));
    }
}

#[test]
fn editing_morning_squares_changes_its_answers_and_undoing_restores_them() {
    let original = morning();

    // Without C1 there are exactly two answers.
    let open = original.without(2);
    assert_eq!(open.givens.len(), 39);
    let mut found = settled(&open);
    found.sort();
    assert_eq!(found, [cells_of(MORNING_ANSWER), cells_of(MORNING_SECOND)]);
    assert_eq!(open.answers(3).len(), 2);
    let differing: Vec<usize> = (0..81)
        .filter(|&cell| found[0][cell] != found[1][cell])
        .collect();
    assert!(differing.contains(&2));

    // F1 as 7 clashes with no given and still leaves no answer.
    let seven = original.with(5, 7);
    assert!(!seven.givens_clash());
    assert_eq!(seven.answers(1), NO_BOARDS);
    assert_eq!(settled(&seven), NO_BOARDS);

    // A1 as 6 repeats the 6 beside it, which no budget is needed to see.
    let six = original.with(0, 6);
    assert!(six.givens_clash());
    for limit in [0, 1, DEFAULT_NODE_LIMIT] {
        assert_eq!(analyze(&six, limit).status, Status::None, "{limit}");
    }

    // Undoing each edit gives the original puzzle and its answer again.
    for undone in [open.with(2, 4), seven.with(5, 1), six.without(0)] {
        assert_eq!(undone.givens.len(), 40);
        assert_eq!(settled(&undone), [cells_of(MORNING_ANSWER)]);
    }
}

#[test]
fn hard_nine_by_nine_puzzles_are_settled_within_the_default_budget() {
    for text in HARD {
        let reference = Reference::written(9, true, text);
        assert!(reference.fill_single_candidates().contains(&0), "{text}");
        let expected = reference.answers(2);
        assert_eq!(expected.len(), 1, "{text}");
        assert_eq!(settled(&reference), expected, "{text}");

        // One given fewer leaves several answers or the same one, and a
        // wrong digit in an empty cell leaves none.
        let (first, _) = reference.givens[0];
        settled(&reference.without(first));
        let empty = (0..81)
            .find(|cell| reference.givens.iter().all(|(given, _)| given != cell))
            .expect("an empty cell");
        let wrong = expected[0][empty] % 9 + 1;
        assert!(settled(&reference.with(empty, wrong)).is_empty(), "{text}");
    }
}

#[test]
fn nine_by_nine_boards_without_boxes_are_settled() {
    // The classic puzzle has more answers once its boxes are gone.
    let plain = morning().without_boxes();
    let found = settled(&plain);
    assert_eq!(found.len(), 2);

    // A full board less a few cells has one answer by its rows and columns
    // alone, and two cells exchanged between two rows open a second.
    let full = cells_of(MORNING_ANSWER);
    let most: Vec<(usize, u8)> = (0..81)
        .filter(|cell| cell % 10 != 0)
        .map(|cell| (cell, full[cell]))
        .collect();
    assert_eq!(
        settled(&Reference::new(9, false, &most)),
        std::slice::from_ref(&full)
    );

    // Four cells at the corners of a rectangle that hold two digits
    // crosswise can exchange them, so freeing such corners leaves two
    // answers.
    let rectangle = (0..81_usize).find_map(|first| {
        (first + 1..81).find_map(|second| {
            let (row, column) = (first / 9, first % 9);
            let (other_row, other_column) = (second / 9, second % 9);
            let corners = [
                first,
                row * 9 + other_column,
                other_row * 9 + column,
                second,
            ];
            (row != other_row
                && column != other_column
                && full[corners[0]] == full[corners[3]]
                && full[corners[1]] == full[corners[2]])
                .then_some(corners)
        })
    });
    let corners = rectangle.expect("a board this size has such a rectangle");
    let rest: Vec<(usize, u8)> = (0..81)
        .filter(|cell| !corners.contains(cell))
        .map(|cell| (cell, full[cell]))
        .collect();
    let turned = Reference::new(9, false, &rest);
    assert_eq!(turned.answers(3).len(), 2);
    assert_eq!(settled(&turned).len(), 2);
}

#[test]
fn a_blank_nine_by_nine_is_inconclusive_on_a_very_small_budget() {
    for boxed in [true, false] {
        let blank = Reference::new(9, boxed, &[]);
        for limit in [0, 1, 2, 5] {
            let analysis = analyze(&blank, limit);
            assert_eq!(analysis.status, Status::Inconclusive, "{limit}");
        }
        let analysis = analyze(&blank, DEFAULT_NODE_LIMIT);
        assert_eq!(analysis.status, Status::Multiple);

        let response = request(&json!({ "op": "solve", "puzzle": blank.document(), "limit": 1 }));
        assert_eq!(response["status"], "inconclusive");
        assert!(response["solutions"].as_array().expect("a list").len() <= 1);
        let response = request(&json!({ "op": "solve", "puzzle": blank.document() }));
        assert_eq!(response["status"], "multiple");
    }
}

#[test]
fn a_budget_only_ever_turns_an_outcome_into_inconclusive() {
    let mut puzzles = vec![
        Reference::new(9, true, &[]),
        Reference::new(9, false, &[]),
        Reference::new(4, true, &[]),
        Reference::new(4, false, &[]),
        corners(),
        corners().without_boxes(),
        morning(),
        morning().without(2),
        morning().with(5, 7),
        morning().without_boxes(),
        // Too few givens to settle anything without choices.
        Reference::new(4, true, &[(0, 1), (5, 2)]),
        Reference::new(4, true, &[(0, 1), (5, 3), (10, 1)]),
    ];
    puzzles.extend(HARD.map(|text| Reference::written(9, true, text)));

    for reference in &puzzles {
        let full = analyze(reference, DEFAULT_NODE_LIMIT);
        assert_ne!(full.status, Status::Inconclusive, "{reference:?}");
        assert_eq!(status_name(full.status), reference.status());
        let limits = (0..40).chain([50, 75, 100, 150, 250, 400, 700, 1_000, 2_000, 5_000, 20_000]);
        let mut settled_at = None;
        for limit in limits {
            let analysis = analyze(reference, limit);
            if analysis.status == Status::Inconclusive {
                // What it found so far is real and is not yet two answers.
                assert!(settled_at.is_none(), "{reference:?} at {limit}");
                assert!(analysis.solutions.len() <= 1);
            } else {
                // More budget never changes a settled outcome.
                assert_eq!(analysis, full, "{reference:?} at {limit}");
                settled_at.get_or_insert(limit);
            }
        }
        assert!(settled_at.is_some(), "{reference:?}");
    }
}

#[test]
fn requests_use_the_same_operations_and_statuses() {
    let document = json!({
        "version": 11,
        "title": "Four corners",
        "width": 4,
        "height": 4,
        "givens": [[1, 2], [5, 4], [6, 1], [9, 1], [10, 2], [14, 4]],
        "rules": { "boxes": { "width": 2, "height": 2 } }
    });
    let answer = answer_document(&cells_of(CORNERS_ANSWER));
    assert_eq!(
        answer.to_string(),
        "{\"colors\":[],\"digits\":[[0,1],[1,2],[2,3],[3,4],[4,3],[5,4],[6,1],[7,2],[8,4],\
         [9,1],[10,2],[11,3],[12,2],[13,3],[14,4],[15,1]],\"edges\":[]}"
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document })),
        json!({ "status": "unique", "solutions": [answer] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        json!({ "status": "valid" })
    );

    let mut plain = document.clone();
    plain["rules"]["boxes"] = Value::Null;
    let response = request(&json!({ "op": "solve", "puzzle": plain, "limit": 1000 }));
    assert_eq!(response["status"], "multiple");
    let mut boards: Vec<Vec<u8>> = response["solutions"]
        .as_array()
        .expect("solutions")
        .iter()
        .map(board_of)
        .collect();
    boards.sort();
    assert_eq!(boards, [cells_of(CORNERS_ANSWER), cells_of(CORNERS_SECOND)]);
    for solution in response["solutions"].as_array().expect("solutions") {
        let fields: Vec<&String> = solution.as_object().expect("an object").keys().collect();
        assert_eq!(fields, ["colors", "digits", "edges"]);
        assert_eq!(solution["colors"], json!([]));
        assert_eq!(solution["edges"], json!([]));
    }

    let mut clashing = document.clone();
    clashing["givens"] = json!([[0, 1], [1, 1]]);
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": clashing, "limit": 1 })),
        json!({ "status": "none", "solutions": [] })
    );

    // The requests themselves are as strict as before.
    for bad in [
        json!({ "op": "solve", "puzzle": document, "limit": 0 }),
        json!({ "op": "solve", "puzzle": document, "answer": answer }),
        json!({ "op": "check", "puzzle": document }),
        json!({ "op": "check", "puzzle": document, "answer": answer, "limit": 5 }),
        json!({ "op": "count", "puzzle": document }),
    ] {
        assert_eq!(request(&bad)["status"], "error", "{bad}");
    }
}
