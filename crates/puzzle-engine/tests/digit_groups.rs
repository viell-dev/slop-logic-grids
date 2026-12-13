//! Digit puzzles with custom groups, version 12: the document, the order it
//! keeps, the checker's words, the search and its budget, and the request
//! format, beside version 11 documents that must behave as they did.
//!
//! Every count and answer comes from `common::digits`, which reads the rules
//! on its own, or from the issue that defines the groups. A 4 by 4 puzzle is
//! counted among every full board written out, one board at a time. Nothing
//! here takes the engine's word for what a puzzle means.

mod common;

use std::sync::LazyLock;

use common::digits::{Reference, answer_document, board_of, cells_of, full_four_by_four};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    DEFAULT_NODE_LIMIT, DIGIT_GROUPS_VERSION, DIGIT_VERSION, DigitAnalysis, DigitAnswer,
    DigitGroupKind, DigitPuzzle, MAX_DIGIT_GROUPS, MIN_DIGIT_GROUP_CELLS, Puzzle, Status,
    check_digits, solve_digits,
};
use serde_json::{Value, json};

const THREE_AND_TWO: &str = "......12...3....";
const THREE_AND_TWO_ANSWER: &str = "1234431221433421";
const FOUR_HOOKS: &str = ".....24.3.2.....";
const FOUR_HOOKS_ANSWER: &str = "2431124331244312";
const HOOKS: [&[usize]; 4] = [
    &[0, 1, 2, 4],
    &[3, 5, 6, 7],
    &[8, 9, 10, 12],
    &[11, 13, 14, 15],
];
const CROSSING_NINE: &str = "
    ...78..6.
    78..6.43.
    2..13..8.
    .9......3
    .2.....9.
    4......1.
    .4..23..8
    .78.5..24
    .3..78...";
const CROSSING_NINE_ANSWER: &str =
    "314785269785269431269134587697512843821346795453897612546923178978651324132478956";
const FALLING: &[usize] = &[0, 10, 20, 30, 40, 50, 60, 70, 80];
const RISING: &[usize] = &[8, 16, 24, 32, 40, 48, 56, 64, 72];
/// A full 9 by 9 board with boxes and the givens of a puzzle it answers.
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

/// Every full 4 by 4 board that obeys its rows and columns.
static FOUR_BY_FOUR: LazyLock<Vec<[u8; 16]>> = LazyLock::new(|| full_four_by_four(false));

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

fn status_of(count: usize) -> &'static str {
    match count {
        0 => "none",
        1 => "unique",
        _ => "multiple",
    }
}

/// Every answer of a puzzle, up to a thousand on a 9 by 9 board. On a 4 by 4
/// board they are picked out of every full board, and the reference's own
/// search must then find the same ones.
fn answers(reference: &Reference) -> Vec<Vec<u8>> {
    let mut searched = reference.answers(1_000);
    assert!(searched.len() < 1_000, "too many answers to count");
    if reference.side == 4 {
        let mut picked: Vec<Vec<u8>> = FOUR_BY_FOUR
            .iter()
            .filter(|board| reference.accepts(*board))
            .map(|board| board.to_vec())
            .collect();
        picked.sort();
        searched.sort();
        assert_eq!(picked, searched, "{reference:?}");
    }
    for answer in &searched {
        assert!(reference.accepts(answer));
    }
    searched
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

/// Counts the answers of a puzzle without the engine, then holds the engine
/// and a solve request to that count with the default budget. Returns the
/// count.
fn counted(reference: &Reference) -> usize {
    let truth = answers(reference);
    let analysis = analyze(reference, DEFAULT_NODE_LIMIT);
    assert_eq!(
        status_name(analysis.status),
        status_of(truth.len()),
        "{reference:?}"
    );
    let found: Vec<Vec<u8>> = analysis.solutions.iter().map(board).collect();
    if truth.len() == 1 {
        assert_eq!(found, truth, "{reference:?}");
    }
    for answer in &found {
        assert!(truth.contains(answer), "{reference:?}");
    }
    let solutions: Vec<Value> = analysis
        .solutions
        .iter()
        .map(DigitAnswer::to_value)
        .collect();
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": reference.document() })),
        json!({ "status": status_of(truth.len()), "solutions": solutions }),
        "{reference:?}"
    );
    truth.len()
}

/// Holds the engine to the truth under small budgets: an outcome is either
/// the one the default budget gives or inconclusive, never another, and it
/// stays once it is reached.
fn sound_under_budgets(reference: &Reference, limits: impl IntoIterator<Item = u64>) {
    let truth = status_of(answers(reference).len());
    let full = analyze(reference, DEFAULT_NODE_LIMIT);
    assert_eq!(status_name(full.status), truth, "{reference:?}");
    let mut settled = false;
    for limit in limits {
        let analysis = analyze(reference, limit);
        if analysis.status == Status::Inconclusive {
            assert!(!settled, "{reference:?} at {limit}");
            assert!(analysis.solutions.len() <= 1);
        } else {
            assert_eq!(analysis, full, "{reference:?} at {limit}");
            settled = true;
        }
    }
}

/// A small repeatable source of numbers for picking cases.
struct Sequence(u64);

impl Sequence {
    fn next(&mut self, below: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        usize::try_from((self.0 >> 33) % u64::try_from(below).expect("small")).expect("small")
    }

    /// Some different cells of a board, in the order they were drawn.
    fn cells(&mut self, count: usize, board: usize) -> Vec<usize> {
        let mut cells = Vec::new();
        while cells.len() < count {
            let cell = self.next(board);
            if !cells.contains(&cell) {
                cells.push(cell);
            }
        }
        cells
    }
}

fn three_and_two() -> Reference {
    Reference::written(4, true, THREE_AND_TWO)
}

fn four_hooks() -> Reference {
    Reference::written(4, false, FOUR_HOOKS)
}

fn crossing_nine() -> Reference {
    Reference::written(9, true, CROSSING_NINE)
}

#[test]
fn the_limits_are_those_of_the_format() {
    assert_eq!(DIGIT_VERSION, 11);
    assert_eq!(DIGIT_GROUPS_VERSION, 12);
    assert_eq!(MAX_DIGIT_GROUPS, 64);
    assert_eq!(MIN_DIGIT_GROUP_CELLS, 2);
}

#[test]
fn three_and_two_has_the_counts_of_its_issue() {
    let base = three_and_two();
    assert_eq!(counted(&base), 6);
    assert_eq!(counted(&base.grouped(&[])), 6);
    assert_eq!(counted(&base.grouped(&[&[5, 9, 14]])), 2);
    assert_eq!(counted(&base.grouped(&[&[5, 10]])), 4);
    let both = base.grouped(&[&[5, 9, 14], &[5, 10]]);
    assert_eq!(answers(&both), [cells_of(THREE_AND_TWO_ANSWER)]);
    assert_eq!(counted(&both), 1);
    assert_eq!(counted(&base.grouped(&[&[5, 9, 14], &[5, 12]])), 0);

    // The other full board obeys Group 1 and breaks Group 2 alone.
    let near = cells_of("1234341221434321");
    assert!(base.grouped(&[&[5, 9, 14]]).accepts(&near));
    assert!(!base.grouped(&[&[5, 10]]).accepts(&near));
    let puzzle = decode(&both.document());
    assert_eq!(
        check_digits(&puzzle, &answer_of(&near)),
        Err("Group 2 has 4 in both B2 and C3.".to_owned())
    );
    assert_eq!(
        request(&json!({
            "op": "check", "puzzle": both.document(), "answer": answer_document(&near),
        })),
        json!({ "status": "invalid", "message": "Group 2 has 4 in both B2 and C3." })
    );
    let first_only = decode(&base.grouped(&[&[5, 9, 14]]).document());
    assert_eq!(check_digits(&first_only, &answer_of(&near)), Ok(()));
}

#[test]
fn four_hooks_has_the_counts_of_its_issue() {
    let base = four_hooks();
    assert_eq!(counted(&base), 6);
    let hooked = base.grouped(&HOOKS);
    assert_eq!(answers(&hooked), [cells_of(FOUR_HOOKS_ANSWER)]);
    assert_eq!(counted(&hooked), 1);

    let mut boxed = hooked.clone();
    boxed.boxed = true;
    assert_eq!(counted(&boxed), 0);
    let mut boxes_alone = base.clone();
    boxes_alone.boxed = true;
    assert_eq!(counted(&boxes_alone), 2);
    assert_eq!(counted(&boxes_alone.grouped(&[])), 2);

    let blank = Reference::new(4, false, &[]).grouped(&HOOKS);
    assert_eq!(counted(&blank), 144);
}

#[test]
fn crossing_nine_has_the_counts_of_its_issue() {
    let base = crossing_nine();
    assert_eq!(counted(&base), 217);
    assert_eq!(counted(&base.grouped(&[])), 217);
    assert_eq!(counted(&base.grouped(&[FALLING])), 2);
    assert_eq!(counted(&base.grouped(&[RISING])), 14);
    let crossed = base.grouped(&[FALLING, RISING]);
    assert_eq!(answers(&crossed), [cells_of(CROSSING_NINE_ANSWER)]);
    assert_eq!(counted(&crossed), 1);
    // The diagonals meet at E5, which both groups list.
    let puzzle = decode(&crossed.document());
    assert_eq!(puzzle.coordinate(40), "E5");
    for group in puzzle.custom_groups() {
        assert!(group.cells().contains(&40));
        assert!(puzzle.is_full(group));
    }
}

#[test]
fn a_document_keeps_its_version_its_groups_and_their_order() {
    let document = json!({
        "version": 12,
        "title": "Kept as written",
        "width": 4,
        "height": 4,
        "givens": [[14, 4], [1, 2]],
        "rules": {
            "boxes": { "width": 2, "height": 2 },
            "groups": [[15, 0, 10, 5], [3, 12], [15, 0, 10, 5], [0, 1, 2, 3], [9, 6, 3]]
        }
    });
    let puzzle = decode(&document);
    assert_eq!(puzzle.version(), 12);
    assert_eq!(puzzle.to_value(), document);
    assert_eq!(decode(&puzzle.to_value()), puzzle);
    let text = puzzle.to_value().to_string();
    assert_eq!(DigitPuzzle::from_json(&text).expect("its own text"), puzzle);
    assert!(text.contains(r#""groups":[[15,0,10,5],[3,12],[15,0,10,5],[0,1,2,3],[9,6,3]]"#));
    assert_eq!(puzzle.givens(), [(14, 4), (1, 2)]);

    // The rows, columns and boxes come first as they always did, and the
    // custom groups follow in the order of the document, repeats included.
    assert_eq!(puzzle.groups().len(), 12 + 5);
    assert_eq!(&puzzle.groups()[12..], puzzle.custom_groups());
    let custom: Vec<(DigitGroupKind, u8, &[u16], bool)> = puzzle
        .custom_groups()
        .iter()
        .map(|group| {
            (
                group.kind(),
                group.index(),
                group.cells(),
                puzzle.is_full(group),
            )
        })
        .collect();
    let kind = DigitGroupKind::Custom;
    assert_eq!(
        custom,
        [
            (kind, 0, &[15, 0, 10, 5][..], true),
            (kind, 1, &[3, 12][..], false),
            (kind, 2, &[15, 0, 10, 5][..], true),
            (kind, 3, &[0, 1, 2, 3][..], true),
            (kind, 4, &[9, 6, 3][..], false),
        ]
    );
    for group in &puzzle.groups()[..12] {
        assert_ne!(group.kind(), kind);
        assert!(puzzle.is_full(group));
    }

    // A puzzle with other groups, or the same in another order, is another
    // puzzle, and so is the same board in the other version.
    let mut reordered = document.clone();
    reordered["rules"]["groups"] = json!([
        [3, 12],
        [15, 0, 10, 5],
        [15, 0, 10, 5],
        [0, 1, 2, 3],
        [9, 6, 3]
    ]);
    assert_ne!(decode(&reordered), puzzle);
    assert_eq!(decode(&reordered).to_value(), reordered);

    let mut empty = document.clone();
    empty["rules"]["groups"] = json!([]);
    let without = decode(&empty);
    assert_eq!(without.version(), 12);
    assert_eq!(without.custom_groups(), []);
    assert_eq!(without.to_value(), empty);

    let mut older = empty.clone();
    older["version"] = json!(11);
    older["rules"]
        .as_object_mut()
        .expect("rules")
        .remove("groups");
    let eleven = decode(&older);
    assert_eq!(eleven.version(), 11);
    assert_eq!(eleven.custom_groups(), []);
    assert_eq!(eleven.to_value(), older);
    assert!(eleven.to_value()["rules"].get("groups").is_none());
    assert_ne!(eleven, without);
    assert_eq!(eleven.groups(), without.groups());
}

#[test]
fn the_most_and_the_longest_groups_are_read() {
    for (side, cells) in [(4_usize, 16_usize), (9, 81)] {
        let mut sequence = Sequence(7);
        let groups: Vec<Vec<usize>> = (0..64).map(|_| sequence.cells(side, cells)).collect();
        let slices: Vec<&[usize]> = groups.iter().map(Vec::as_slice).collect();
        let reference = Reference::new(side, true, &[]).grouped(&slices);
        let puzzle = decode(&reference.document());
        assert_eq!(puzzle.custom_groups().len(), 64);
        assert_eq!(puzzle.to_value(), reference.document());
        for (group, listed) in puzzle.custom_groups().iter().zip(&groups) {
            let cells: Vec<usize> = group
                .cells()
                .iter()
                .map(|&cell| usize::from(cell))
                .collect();
            assert_eq!(&cells, listed);
        }
    }
}

/// That many groups of two cells.
fn many(count: usize) -> Value {
    Value::Array(vec![json!([0, 5]); count])
}

/// Changes to the groups of a well-formed version 12 document that make it
/// malformed: the board's side, the place changed below `/rules/groups`, its
/// new value, and the place the error must name below `puzzle.rules.groups`.
fn malformed_groups() -> Vec<(usize, &'static str, Value, &'static str)> {
    vec![
        (4, "", json!(null), ""),
        (4, "", json!({}), ""),
        (4, "", json!("0,5"), ""),
        (4, "", many(65), ""),
        (4, "", many(200), ""),
        (4, "/0", json!([]), "[0]"),
        (4, "/0", json!([3]), "[0]"),
        (4, "/1", json!([0, 1, 2, 3, 4]), "[1]"),
        (9, "/0", json!([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), "[0]"),
        (4, "/1", json!(null), "[1]"),
        (4, "/1", json!(5), "[1]"),
        (4, "/1", json!({ "cells": [0, 5] }), "[1]"),
        (4, "/1", json!("0,5"), "[1]"),
        (4, "/1", json!([1, 2, 1]), "[1][2]"),
        (4, "/0", json!([7, 7]), "[0][1]"),
        (4, "/0", json!([0, 16]), "[0][1]"),
        (9, "/0", json!([81, 0]), "[0][0]"),
        (9, "/0", json!([0, 300]), "[0][1]"),
        (4, "/0", json!([0, -1]), "[0][1]"),
        (4, "/0", json!([0.5, 1]), "[0][0]"),
        (4, "/0", json!(["0", 1]), "[0][0]"),
        (4, "/0", json!([0, null]), "[0][1]"),
        (4, "/0", json!([[0, 1], [2, 3]]), "[0][0]"),
        (4, "/0", json!([[0, 1], 2]), "[0][0]"),
    ]
}

#[test]
fn malformed_groups_are_refused_with_the_place_of_the_problem() {
    let four = Reference::new(4, true, &[]).grouped(&[&[0, 5], &[1, 2, 3]]);
    let nine = Reference::new(9, true, &[]).grouped(&[&[0, 80]]);
    decode(&four.document());
    decode(&nine.document());
    let mut changes: Vec<(usize, String, Value, String)> = malformed_groups()
        .into_iter()
        .map(|(side, place, value, path)| {
            let place = format!("/rules/groups{place}");
            (side, place, value, format!("puzzle.rules.groups{path}"))
        })
        .collect();
    let rules = [
        json!({ "boxes": null, "groups": [], "diagonals": true }),
        json!({ "boxes": null }),
        json!({ "groups": [] }),
    ];
    for value in rules {
        changes.push((4, "/rules".to_owned(), value, "puzzle.rules".to_owned()));
    }
    // Version 11 has no such field, version 13 needs its shading beside
    // it, and no other version reads it.
    let versions = [
        (json!(11), "puzzle.rules"),
        (json!(10), "puzzle.version"),
        (json!(13), "puzzle.rules"),
        (json!(14), "puzzle.version"),
        (json!("12"), "puzzle.version"),
        (json!(12.5), "puzzle.version"),
    ];
    for (value, path) in versions {
        changes.push((4, "/version".to_owned(), value, path.to_owned()));
    }
    for (side, place, value, path) in changes {
        let base = if side == 4 { &four } else { &nine };
        let mut document = base.document();
        *document.pointer_mut(&place).expect("the place exists") = value;
        let error = DigitPuzzle::from_value(&document).expect_err(&format!("{document}"));
        assert_eq!(error.path(), path, "{error}");
        assert!(!error.problem().is_empty(), "{error}");
        assert!(Puzzle::from_value(&document).is_err(), "{document}");
        let answer = answer_document(&cells_of(THREE_AND_TWO_ANSWER));
        for response in [
            request(&json!({ "op": "solve", "puzzle": document })),
            request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        ] {
            assert_eq!(response["status"], "error", "{document}: {response}");
            assert!(response["message"].is_string(), "{response}");
        }
    }

    // The same lists at the edge of what the format allows are read.
    for (place, value) in [
        ("/rules/groups", many(64)),
        ("/rules/groups", many(0)),
        ("/rules/groups/1", json!([3, 2, 1, 0])),
        ("/rules/groups/1", json!([15, 0])),
    ] {
        let mut document = four.document();
        *document.pointer_mut(place).expect("the place exists") = value;
        assert_eq!(decode(&document).to_value(), document);
    }
}

#[test]
fn group_errors_say_what_is_wrong() {
    let four = Reference::new(4, false, &[]).grouped(&[&[0, 5], &[1, 2, 3]]);
    let error = |place: &str, value: Value| {
        let mut document = four.document();
        *document.pointer_mut(place).expect("the place exists") = value;
        DigitPuzzle::from_value(&document)
            .expect_err("malformed")
            .to_string()
    };
    assert_eq!(
        error("/rules/groups", Value::Array(vec![json!([0, 5]); 65])),
        "puzzle.rules.groups: expected at most 64 groups, found 65"
    );
    assert_eq!(
        error("/rules/groups/1", json!([9])),
        "puzzle.rules.groups[1]: expected 2 to 4 cells in a group of a 4x4 grid, found 1"
    );
    assert_eq!(
        error("/rules/groups/1", json!([0, 1, 2, 3, 4])),
        "puzzle.rules.groups[1]: expected 2 to 4 cells in a group of a 4x4 grid, found 5"
    );
    assert_eq!(
        error("/rules/groups/1", json!([1, 2, 1])),
        "puzzle.rules.groups[1][2]: cell 1 is listed more than once in the group"
    );
    assert_eq!(
        error("/rules/groups/0", json!([0, 16])),
        "puzzle.rules.groups[0][1]: cell 16 is outside the 4x4 grid, whose cell IDs run from 0 \
         to 15"
    );
    assert_eq!(
        error("/version", json!(11)),
        "puzzle.rules: unknown field \"groups\""
    );
    assert_eq!(
        error("/rules", json!({ "boxes": null })),
        "puzzle.rules: missing field \"groups\""
    );
}

#[test]
fn every_version_gets_an_accurate_explanation() {
    let twelve = Reference::new(4, true, &[]).grouped(&[&[0, 5]]).document();
    let eleven = Reference::new(4, true, &[]).document();

    // Both digit versions are read, by the digit decoder and by a request.
    assert_eq!(decode(&twelve).version(), 12);
    assert_eq!(decode(&eleven).version(), 11);
    for document in [&twelve, &eleven] {
        let response = request(&json!({ "op": "solve", "puzzle": document }));
        assert_eq!(response["status"], "multiple", "{response}");
        // The color and region decoder says what it was handed.
        assert_eq!(
            Puzzle::from_value(document)
                .expect_err("a digit document")
                .to_string(),
            "puzzle.version: expected a color or region puzzle, found a digit puzzle"
        );
    }

    // Version 14 is a color and region document, and no version after it is
    // read. The explanation lists those that are.
    for version in [0_u64, 15, 16, 99] {
        let mut unknown = twelve.clone();
        unknown["version"] = json!(version);
        let expected = format!(
            "puzzle.version: unsupported puzzle version {version}; this engine reads versions 1 \
             to 10 and 14 for colors and regions and 11 to 13 for digits"
        );
        assert_eq!(
            Puzzle::from_value(&unknown)
                .expect_err("unknown")
                .to_string(),
            expected
        );
        for response in [
            request(&json!({ "op": "solve", "puzzle": unknown })),
            request(&json!({ "op": "check", "puzzle": unknown, "answer": {} })),
        ] {
            assert_eq!(
                response,
                json!({ "status": "error", "message": expected }),
                "{version}"
            );
        }
        assert_eq!(
            DigitPuzzle::from_value(&unknown)
                .expect_err("unknown")
                .to_string(),
            format!(
                "puzzle.version: expected version 11, 12 or 13 for a digit puzzle, found \
                 {version}"
            )
        );
    }

    // An earlier version does not gain the field.
    let mut legacy = json!({
        "version": 10, "title": "", "width": 1, "height": 1, "holes": [],
        "colors": [], "edges": [], "answerMode": "colors", "relations": [], "areas": [],
        "differences": [], "shapes": [], "counts": [], "chains": [], "tileRuns": null,
        "rules": { "alternate": false, "regionSize": null, "regionShape": null, "runs": null },
    });
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": legacy }))["status"],
        "multiple"
    );
    legacy["rules"]["groups"] = json!([]);
    let response = request(&json!({ "op": "solve", "puzzle": legacy }));
    assert_eq!(response["status"], "error");
    assert!(
        response["message"]
            .as_str()
            .is_some_and(|message| message.contains("groups")),
        "{response}"
    );
}

#[test]
fn a_short_group_keeps_digits_apart_and_asks_for_no_digit() {
    // Three cells of the falling diagonal, without the fourth.
    let short = Reference::new(4, false, &[]).grouped(&[&[0, 5, 10]]);
    let full = Reference::new(4, false, &[]).grouped(&[&[0, 5, 10, 15]]);

    // The three cells may hold 1, 2 and 4, with no 3 among them.
    let lacking = short.with(0, 1).with(5, 2).with(10, 4);
    let boards = answers(&lacking);
    assert_ne!(boards.len(), 0);
    assert_eq!(counted(&lacking), boards.len());
    for board in &boards {
        assert_eq!([board[0], board[5], board[10]], [1, 2, 4]);
    }
    // Every digit the first two leave is open to the third, and to it alone
    // the group says anything.
    for digit in [3, 4] {
        assert!(counted(&short.with(0, 1).with(5, 2).with(10, digit)) > 0);
    }
    assert_eq!(counted(&short.with(0, 1).with(5, 2).with(10, 1)), 0);
    assert_eq!(counted(&short.with(0, 1).with(5, 1)), 0);
    // A cell outside the short group is free of it; in the full group it is
    // not.
    assert!(counted(&short.with(0, 1).with(15, 1)) > 0);
    assert_eq!(counted(&full.with(0, 1).with(15, 1)), 0);

    // Ones at B1 and D3 leave no cell of the diagonal for a 1. The full
    // group needs one and so has no answer, which takes no budget to see.
    // The short group needs none.
    let barred_full = full.with(1, 1).with(11, 1);
    let barred_short = short.with(1, 1).with(11, 1);
    assert_eq!(counted(&barred_full), 0);
    assert_eq!(analyze(&barred_full, 0).status, Status::None);
    let open = counted(&barred_short);
    assert!(open > 1);
    for limit in 0..30 {
        let analysis = analyze(&barred_short, limit);
        assert!(
            matches!(analysis.status, Status::Inconclusive | Status::Multiple),
            "{limit}: {analysis:?}"
        );
    }
    for board in answers(&barred_short) {
        assert!(
            [board[0], board[5], board[10]]
                .iter()
                .all(|&digit| digit != 1)
        );
    }

    // A 1 at B1 and one at A3 leave D4 as the only cell of the full diagonal
    // for a 1, so every answer has it there; the short group leaves D4 free.
    let pointed = full.with(1, 1).with(8, 1);
    assert!(counted(&pointed) > 0);
    assert!(answers(&pointed).iter().all(|board| board[15] == 1));
    let loose = short.with(1, 1).with(8, 1);
    assert!(answers(&loose).iter().any(|board| board[15] != 1));
    assert!(counted(&loose.with(15, 2)) > 0);
    assert_eq!(counted(&pointed.with(15, 2)), 0);

    // Every way of filling a short group on its own: any three different
    // digits, in any order.
    let mut fillings = Vec::new();
    for board in answers(&Reference::new(4, false, &[(1, 1)]).grouped(&[&[0, 5, 10]])) {
        let filling = [board[0], board[5], board[10]];
        if !fillings.contains(&filling) {
            fillings.push(filling);
        }
    }
    for filling in &fillings {
        let given = short
            .with(1, 1)
            .with(0, filling[0])
            .with(5, filling[1])
            .with(10, filling[2]);
        assert!(counted(&given) > 0, "{filling:?}");
    }
    assert!(fillings.iter().any(|filling| !filling.contains(&3)));
}

#[test]
fn repeating_or_reordering_groups_changes_no_answer() {
    let cases: Vec<(Reference, Vec<Vec<usize>>)> = vec![
        (three_and_two(), vec![vec![5, 9, 14], vec![5, 10]]),
        (three_and_two(), vec![vec![5, 9, 14]]),
        (
            four_hooks(),
            HOOKS.iter().map(|hook| hook.to_vec()).collect(),
        ),
        (
            Reference::new(4, false, &[]),
            HOOKS.iter().map(|hook| hook.to_vec()).collect(),
        ),
        (crossing_nine(), vec![FALLING.to_vec(), RISING.to_vec()]),
        (crossing_nine(), vec![FALLING.to_vec()]),
        (crossing_nine(), vec![RISING.to_vec()]),
    ];
    let limits = [0, 1, 2, 3, 5, 8, 13, 40, 200, DEFAULT_NODE_LIMIT];
    for (base, groups) in cases {
        let with = |groups: &[Vec<usize>]| {
            let slices: Vec<&[usize]> = groups.iter().map(Vec::as_slice).collect();
            base.grouped(&slices)
        };
        let original = with(&groups);
        let truth = answers(&original);

        let reversed_cells: Vec<Vec<usize>> = groups
            .iter()
            .map(|group| group.iter().rev().copied().collect())
            .collect();
        let rotated_cells: Vec<Vec<usize>> = groups
            .iter()
            .map(|group| {
                let mut group = group.clone();
                group.rotate_left(1);
                group
            })
            .collect();
        let reversed_groups: Vec<Vec<usize>> = groups.iter().rev().cloned().collect();
        let doubled: Vec<Vec<usize>> = groups.iter().chain(&groups).cloned().collect();
        let mut tripled_first = groups.clone();
        tripled_first.insert(0, groups[0].clone());
        tripled_first.push(groups[0].iter().rev().copied().collect());
        // The first row, the last column, and the first box when there is
        // one, written out as groups.
        let side = base.side;
        let mut built_in = groups.clone();
        built_in.push((0..side).collect());
        built_in.insert(
            0,
            (0..side).map(|row| row * side + side - 1).rev().collect(),
        );
        if base.boxed {
            let part = if side == 4 { 2 } else { 3 };
            built_in.push(
                (0..part)
                    .flat_map(|row| (0..part).map(move |column| row * side + column))
                    .collect(),
            );
        }

        for variant in [
            reversed_cells,
            rotated_cells,
            reversed_groups,
            doubled,
            tripled_first,
            built_in,
        ] {
            let changed = with(&variant);
            assert_eq!(decode(&changed.document()).to_value(), changed.document());
            assert_eq!(answers(&changed), truth, "{variant:?}");
            // The search goes the same way at every budget.
            for limit in limits {
                assert_eq!(
                    analyze(&changed, limit),
                    analyze(&original, limit),
                    "{variant:?} at {limit}"
                );
            }
        }
    }
}

#[test]
fn a_puzzle_without_custom_groups_is_searched_as_before() {
    let mut puzzles = vec![
        three_and_two(),
        four_hooks(),
        crossing_nine(),
        Reference::written(9, true, MORNING),
        Reference::written(9, true, MORNING).without_boxes(),
        Reference::new(4, true, &[]),
        Reference::new(4, false, &[]),
        Reference::new(9, true, &[]),
        Reference::new(9, false, &[]),
    ];
    let mut boxes_alone = four_hooks();
    boxes_alone.boxed = true;
    puzzles.push(boxes_alone);
    let limits = (0..30).chain([50, 100, 400, 2_000, DEFAULT_NODE_LIMIT]);
    for reference in &puzzles {
        assert!(reference.groups.is_none());
        let eleven = decode(&reference.document());
        let twelve = decode(&reference.grouped(&[]).document());
        assert_eq!((eleven.version(), twelve.version()), (11, 12));
        assert_eq!(eleven.groups(), twelve.groups());
        for limit in limits.clone() {
            assert_eq!(
                solve_digits(&eleven, limit),
                solve_digits(&twelve, limit),
                "{reference:?} at {limit}"
            );
        }
    }
}

#[test]
fn the_acceptance_puzzles_are_never_settled_wrongly_on_a_small_budget() {
    let limits = || (0..40).chain([60, 100, 250, 1_000, 5_000, 50_000]);
    let hooks = four_hooks().grouped(&HOOKS);
    let mut hooks_boxed = hooks.clone();
    hooks_boxed.boxed = true;
    let puzzles = [
        three_and_two().grouped(&[&[5, 9, 14], &[5, 10]]),
        three_and_two().grouped(&[&[5, 9, 14]]),
        three_and_two().grouped(&[&[5, 10]]),
        three_and_two().grouped(&[&[5, 9, 14], &[5, 12]]),
        hooks,
        hooks_boxed,
        Reference::new(4, false, &[]).grouped(&HOOKS),
        crossing_nine().grouped(&[FALLING, RISING]),
        crossing_nine().grouped(&[FALLING]),
        crossing_nine().grouped(&[RISING]),
        crossing_nine().grouped(&[]),
        // Givens that repeat a digit in a custom group alone.
        Reference::new(9, true, &[(0, 5), (80, 5)]).grouped(&[FALLING]),
        Reference::new(9, true, &[(0, 5), (40, 5)]).grouped(&[&[0, 40]]),
    ];
    for reference in &puzzles {
        sound_under_budgets(reference, limits());
    }

    // Givens that repeat a digit in a group leave no answer whatever the
    // budget, as in a row.
    for reference in &puzzles[puzzles.len() - 2..] {
        assert_eq!(analyze(reference, 0).status, Status::None);
        let response = request(&json!({
            "op": "solve", "puzzle": reference.document(), "limit": 1,
        }));
        assert_eq!(response, json!({ "status": "none", "solutions": [] }));
    }

    // A blank board with both diagonals has many answers, and too small a
    // budget says so by being inconclusive.
    let blank = Reference::new(9, true, &[]).grouped(&[FALLING, RISING]);
    for limit in [0, 1, 2, 5] {
        assert_eq!(
            analyze(&blank, limit).status,
            Status::Inconclusive,
            "{limit}"
        );
    }
    let response = request(&json!({ "op": "solve", "puzzle": blank.document(), "limit": 1 }));
    assert_eq!(response["status"], "inconclusive");
    assert_eq!(analyze(&blank, DEFAULT_NODE_LIMIT).status, Status::Multiple);
}

/// Sixty-four groups of nine cells that a full board obeys: each takes one
/// cell for every digit, wherever on the board it lies.
fn dense_groups(full: &[u8], sequence: &mut Sequence) -> Vec<Vec<usize>> {
    (0..64)
        .map(|_| {
            let mut group: Vec<usize> = (1..=9)
                .map(|digit| {
                    let holders: Vec<usize> = (0..81).filter(|&cell| full[cell] == digit).collect();
                    holders[sequence.next(holders.len())]
                })
                .collect();
            // In no particular order.
            let turn = sequence.next(9);
            group.rotate_left(turn);
            group
        })
        .collect()
}

#[test]
fn sixty_four_full_groups_are_searched_within_the_budget() {
    let full = cells_of(MORNING_ANSWER);
    let mut sequence = Sequence(64);
    let groups = dense_groups(&full, &mut sequence);
    let slices: Vec<&[usize]> = groups.iter().map(Vec::as_slice).collect();
    for group in &groups {
        let mut digits: Vec<u8> = group.iter().map(|&cell| full[cell]).collect();
        digits.sort_unstable();
        assert_eq!(digits, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    }

    // Without its boxes the puzzle has many answers; the groups keep the
    // one they were taken from, with the boxes and without.
    let morning = Reference::written(9, true, MORNING);
    assert_eq!(counted(&morning), 1);
    assert_eq!(counted(&morning.without_boxes()), 87);
    let dense = morning.grouped(&slices);
    assert_eq!(decode(&dense.document()).custom_groups().len(), 64);
    for reference in [&dense, &dense.without_boxes()] {
        assert_eq!(answers(reference), std::slice::from_ref(&full));
        assert_eq!(counted(reference), 1);
        sound_under_budgets(reference, (0..20).chain([100, 1_000]));
    }

    // A wrong digit in an empty cell leaves none.
    let empty = (0..81)
        .find(|cell| dense.givens.iter().all(|(given, _)| given != cell))
        .expect("an empty cell");
    assert_eq!(counted(&dense.with(empty, full[empty] % 9 + 1)), 0);

    // The same groups on a blank board: whatever a budget settles is
    // confirmed, and a small one settles nothing.
    let blank = Reference::new(9, true, &[]).grouped(&slices);
    assert!(blank.accepts(&full));
    for limit in [0, 1, 3, 10, 100, 2_000, 20_000] {
        let analysis = analyze(&blank, limit);
        assert_ne!(analysis.status, Status::None, "{limit}");
        if limit < 3 {
            assert_eq!(analysis.status, Status::Inconclusive, "{limit}");
        }
    }

    // Sixty-four times the same group, and sixty-four rows written again.
    let same = vec![FALLING; 64];
    assert_eq!(counted(&crossing_nine().grouped(&same)), 2);
    let rows: Vec<Vec<usize>> = (0..64)
        .map(|index| (0..9).map(|column| index % 9 * 9 + column).collect())
        .collect();
    let rows: Vec<&[usize]> = rows.iter().map(Vec::as_slice).collect();
    assert_eq!(counted(&crossing_nine().grouped(&rows)), 217);
}

#[test]
fn tiny_boards_with_random_groups_match_every_board_written_out() {
    let mut sequence = Sequence(40);
    let mut outcomes = [0_usize; 3];
    let (mut short, mut full_size, mut most) = (0, 0, 0);
    for round in 0..600 {
        let boxed = sequence.next(2) == 0;
        // Givens from a full board, so that many puzzles have answers, with
        // now and then one changed.
        let source = FOUR_BY_FOUR[sequence.next(FOUR_BY_FOUR.len())];
        let given_count = sequence.next(7);
        let mut givens: Vec<(usize, u8)> = sequence
            .cells(given_count, 16)
            .into_iter()
            .map(|cell| (cell, source[cell]))
            .collect();
        if sequence.next(4) == 0
            && let Some(given) = givens.first_mut()
        {
            given.1 = given.1 % 4 + 1;
        }
        let group_count = if round % 50 == 0 {
            64
        } else {
            sequence.next(7)
        };
        let groups: Vec<Vec<usize>> = (0..group_count)
            .map(|_| {
                let length = 2 + sequence.next(3);
                // Often a group the source board obeys, so that groups cut
                // answers down without always leaving none.
                loop {
                    let cells = sequence.cells(length, 16);
                    let mut digits: Vec<u8> = cells.iter().map(|&cell| source[cell]).collect();
                    digits.sort_unstable();
                    digits.dedup();
                    if digits.len() == length || sequence.next(5) == 0 {
                        return cells;
                    }
                }
            })
            .collect();
        short += groups.iter().filter(|group| group.len() < 4).count();
        full_size += groups.iter().filter(|group| group.len() == 4).count();
        most += usize::from(group_count == 64);
        let slices: Vec<&[usize]> = groups.iter().map(Vec::as_slice).collect();
        let reference = Reference::new(4, boxed, &givens).grouped(&slices);

        // Every full board, one at a time, against the rules as written.
        let truth: Vec<&[u8; 16]> = FOUR_BY_FOUR
            .iter()
            .filter(|board| {
                let digit = |cell: usize| board[cell];
                givens.iter().all(|&(cell, given)| digit(cell) == given)
                    && groups.iter().all(|group| {
                        group.iter().enumerate().all(|(position, &first)| {
                            group[position + 1..]
                                .iter()
                                .all(|&second| digit(first) != digit(second))
                        })
                    })
                    && (!boxed
                        || [0, 2, 8, 10].iter().all(|&corner| {
                            let mut held = [corner, corner + 1, corner + 4, corner + 5].map(digit);
                            held.sort_unstable();
                            held == [1, 2, 3, 4]
                        }))
            })
            .collect();
        assert_eq!(counted(&reference), truth.len(), "{reference:?}");
        outcomes[truth.len().min(2)] += 1;

        let puzzle = decode(&reference.document());
        let full = solve_digits(&puzzle, DEFAULT_NODE_LIMIT);
        for answer in &full.solutions {
            let found = board(answer);
            assert!(truth.iter().any(|board| board[..] == found[..]));
        }
        // The checker agrees with the count on every full board.
        let accepted = FOUR_BY_FOUR
            .iter()
            .filter(|board| check_digits(&puzzle, &answer_of(*board)).is_ok())
            .count();
        assert_eq!(accepted, truth.len(), "{reference:?}");

        let mut settled = false;
        for limit in 0..12 {
            let analysis = solve_digits(&puzzle, limit);
            if analysis.status == Status::Inconclusive {
                assert!(!settled, "{reference:?} at {limit}");
                assert!(analysis.solutions.len() <= 1);
                for answer in &analysis.solutions {
                    assert!(reference.accepts(&board(answer)));
                }
            } else {
                assert_eq!(analysis, full, "{reference:?} at {limit}");
                settled = true;
            }
        }
    }
    // The cases reach every outcome and both kinds of group.
    assert!(outcomes.iter().all(|&count| count >= 30), "{outcomes:?}");
    assert!(short > 500 && full_size > 300, "{short} and {full_size}");
    assert_eq!(most, 12);
}

#[test]
fn a_repeat_names_the_group_by_its_number_and_the_cells() {
    // A full board that obeys its rows, columns and boxes.
    let full = cells_of("1234341221434321");
    let rules = Reference::new(4, true, &[]);
    assert!(rules.accepts(&full));
    let message = |groups: &[&[usize]]| {
        let reference = rules.grouped(groups);
        let puzzle = decode(&reference.document());
        let verdict = check_digits(&puzzle, &answer_of(&full));
        assert_eq!(verdict.is_ok(), reference.accepts(&full));
        let response = request(&json!({
            "op": "check", "puzzle": reference.document(), "answer": answer_document(&full),
        }));
        match &verdict {
            Ok(()) => assert_eq!(response, json!({ "status": "valid" })),
            Err(message) => {
                assert_eq!(response, json!({ "status": "invalid", "message": message }));
            }
        }
        verdict.err().unwrap_or_default()
    };

    // A1 and C2 both hold 1, and B2 and C3 both hold 4.
    assert_eq!(message(&[&[0, 6]]), "Group 1 has 1 in both A1 and C2.");
    assert_eq!(message(&[&[6, 0]]), "Group 1 has 1 in both A1 and C2.");
    assert_eq!(
        message(&[&[0, 5], &[5, 10]]),
        "Group 2 has 4 in both B2 and C3."
    );
    assert_eq!(
        message(&[&[0, 5], &[0, 5], &[2, 10, 5]]),
        "Group 3 has 4 in both B2 and C3."
    );
    // The first group in the document that repeats a digit is the one named.
    assert_eq!(
        message(&[&[10, 5], &[0, 6]]),
        "Group 1 has 4 in both B2 and C3."
    );
    // Groups without a repeat say nothing, short or full, whatever digits
    // they leave out.
    assert_eq!(message(&[&[0, 5], &[0, 1, 10], &[0, 5, 14, 11]]), "");
    assert_eq!([full[0], full[1], full[10]], [1, 2, 4]);
    assert_eq!(message(&[&[10, 0, 1]]), "");

    // Rows, columns and boxes are read before the custom groups.
    let mut broken = full.clone();
    broken[1] = 1;
    let puzzle = decode(&rules.grouped(&[&[0, 6]]).document());
    assert_eq!(
        check_digits(&puzzle, &answer_of(&broken)),
        Err("Row 1 has 1 in both A1 and B1.".to_owned())
    );
    // And the givens before any group.
    let given = decode(&rules.with(0, 2).grouped(&[&[0, 6]]).document());
    assert_eq!(
        check_digits(&given, &answer_of(&full)),
        Err("A1 holds 1. The puzzle gives it as 2.".to_owned())
    );

    // The last group a document can list, on the larger board.
    let nine = cells_of(MORNING_ANSWER);
    let (first, second) = (0..81_usize)
        .flat_map(|first| (first + 1..81).map(move |second| (first, second)))
        .find(|&(first, second)| {
            nine[first] == nine[second]
                && !Reference::new(9, true, &[]).see_each_other(first, second)
        })
        .expect("two cells apart that hold one digit");
    let mut groups: Vec<Vec<usize>> = vec![vec![0, 1]; 63];
    groups.push(vec![second, first]);
    let slices: Vec<&[usize]> = groups.iter().map(Vec::as_slice).collect();
    let reference = Reference::written(9, true, MORNING).grouped(&slices);
    let puzzle = decode(&reference.document());
    let name = |cell: usize| puzzle.coordinate(u16::try_from(cell).expect("small"));
    assert_eq!(
        check_digits(&puzzle, &answer_of(&nine)),
        Err(format!(
            "Group 64 has {} in both {} and {}.",
            nine[first],
            name(first),
            name(second)
        ))
    );
    // That group rules out the one answer the puzzle had.
    assert_eq!(counted(&reference), 0);
}

#[test]
fn requests_take_version_12_with_the_same_operations_and_statuses() {
    let document = json!({
        "version": 12,
        "title": "Three and two",
        "width": 4,
        "height": 4,
        "givens": [[6, 1], [7, 2], [11, 3]],
        "rules": { "boxes": { "width": 2, "height": 2 }, "groups": [[5, 9, 14], [5, 10]] }
    });
    assert_eq!(document, {
        let mut written = three_and_two().grouped(&[&[5, 9, 14], &[5, 10]]).document();
        written["title"] = json!("Three and two");
        written
    });
    let answer = answer_document(&cells_of(THREE_AND_TWO_ANSWER));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document })),
        json!({ "status": "unique", "solutions": [answer] })
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document, "limit": 9_007_199_254_740_991_u64 })),
        json!({ "status": "unique", "solutions": [answer] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        json!({ "status": "valid" })
    );
    let fields: Vec<&String> = answer.as_object().expect("an object").keys().collect();
    assert_eq!(fields, ["colors", "digits", "edges"]);

    // Without Group 2 there are two answers, told apart by digits alone.
    let mut one = document.clone();
    one["rules"]["groups"] = json!([[5, 9, 14]]);
    let response = request(&json!({ "op": "solve", "puzzle": one }));
    assert_eq!(response["status"], "multiple");
    let boards: Vec<Vec<u8>> = response["solutions"]
        .as_array()
        .expect("solutions")
        .iter()
        .map(board_of)
        .collect();
    assert_eq!(boards.len(), 2);
    assert_ne!(boards[0], boards[1]);
    let truth = answers(&three_and_two().grouped(&[&[5, 9, 14]]));
    assert!(boards.iter().all(|board| truth.contains(board)));

    let mut none = document.clone();
    none["rules"]["groups"][1] = json!([5, 12]);
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": none })),
        json!({ "status": "none", "solutions": [] })
    );

    // The answer format is that of version 11, and as strict.
    let mut partial = answer.clone();
    partial["digits"].as_array_mut().expect("digits").pop();
    let mut tiled = answer.clone();
    tiled["tiles"] = json!([]);
    for bad in [
        json!({ "op": "check", "puzzle": document, "answer": partial }),
        json!({ "op": "check", "puzzle": document, "answer": tiled }),
        json!({ "op": "check", "puzzle": document }),
        json!({ "op": "solve", "puzzle": document, "limit": 0 }),
        json!({ "op": "solve", "puzzle": document, "answer": answer }),
        json!({ "op": "count", "puzzle": document }),
    ] {
        assert_eq!(request(&bad)["status"], "error", "{bad}");
    }
}
