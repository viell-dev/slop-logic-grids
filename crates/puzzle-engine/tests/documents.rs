//! Decoding of puzzles, answers, and requests, and the wording of the errors
//! an author or a host sees when one is malformed.

use puzzle_engine::protocol::{MAX_REQUEST_BYTES, respond};
use puzzle_engine::{
    Answer, AnswerMode, Color, DEFAULT_NODE_LIMIT, EdgeState, LEGACY_MAX_RUN_LENGTH,
    LEGACY_MAX_RUNS_PER_LINE, Puzzle, Relation, Rules, Transformations,
};
use serde_json::{Value, json};

/// The second case of the prototype's acceptance example.
fn document() -> Value {
    json!({
        "version": 1,
        "title": "One answer",
        "width": 3,
        "height": 2,
        "holes": [],
        "colors": [[0, "blue"]],
        "edges": [[0, 1, "open"], [0, 3, "open"]],
        "rules": { "alternate": true, "regionSize": 3 },
    })
}

fn answer() -> Value {
    json!({
        "colors": [[0, "blue"], [1, "yellow"], [2, "blue"], [3, "yellow"], [4, "blue"], [5, "yellow"]],
        "edges": [
            [0, 1, "open"], [0, 3, "open"], [1, 2, "border"], [1, 4, "border"],
            [2, 5, "open"], [3, 4, "border"], [4, 5, "open"],
        ],
    })
}

/// The same puzzle written as a version 2 document.
fn document_v2() -> Value {
    let mut document = document();
    document["version"] = json!(2);
    document["answerMode"] = json!("both");
    document["relations"] = json!([]);
    document
}

/// Two cells that must have the same color, answered with colors alone.
fn colors_only() -> Value {
    json!({
        "version": 2,
        "title": "Colors",
        "width": 2,
        "height": 1,
        "holes": [],
        "answerMode": "colors",
        "colors": [[0, "blue"]],
        "edges": [],
        "relations": [[0, 1, "same"]],
        "rules": { "alternate": false, "regionSize": null },
    })
}

/// Two cells that must form one region, answered with borders alone.
fn borders_only() -> Value {
    json!({
        "version": 2,
        "title": "Borders",
        "width": 2,
        "height": 1,
        "holes": [],
        "answerMode": "borders",
        "colors": [],
        "edges": [],
        "relations": [],
        "rules": { "alternate": false, "regionSize": 2 },
    })
}

/// A board of six cells to divide into two corners of three, written as a
/// version 3 document. Joining the first two cells leaves one way to do it.
fn shaped() -> Value {
    json!({
        "version": 3,
        "title": "Corners",
        "width": 3,
        "height": 2,
        "holes": [],
        "answerMode": "borders",
        "colors": [],
        "edges": [[0, 1, "open"]],
        "relations": [],
        "rules": {
            "alternate": false,
            "regionSize": null,
            "regionShape": { "cells": [[0, 0], [0, 1], [1, 1]], "transformations": "rotations" },
        },
    })
}

/// The one answer to [`shaped`].
fn shaped_answer() -> Value {
    json!({
        "colors": [],
        "edges": [
            [0, 1, "open"], [0, 3, "open"], [1, 2, "border"], [1, 4, "border"],
            [2, 5, "open"], [3, 4, "border"], [4, 5, "open"],
        ],
    })
}

fn shaped_error(pointer: &str, value: Value) -> String {
    decode_error(&changed(shaped(), pointer, value))
}

/// A board of six cells to color so that its rows and columns hold the runs
/// of blue their clues list, written as a version 4 document. The last
/// column has a clue that asks for no blue at all.
fn clued() -> Value {
    json!({
        "version": 4,
        "title": "Step",
        "width": 3,
        "height": 2,
        "holes": [],
        "answerMode": "colors",
        "colors": [],
        "edges": [],
        "relations": [],
        "rules": {
            "alternate": false,
            "regionSize": null,
            "regionShape": null,
            "runs": { "ink": "blue", "rows": [[2], [1]], "columns": [[2], null, []] },
        },
    })
}

fn clued_error(pointer: &str, value: Value) -> String {
    decode_error(&changed(clued(), pointer, value))
}

/// The document with one place changed, addressed by JSON pointer.
fn changed(mut document: Value, pointer: &str, value: Value) -> Value {
    *document
        .pointer_mut(pointer)
        .unwrap_or_else(|| panic!("the document has no {pointer}")) = value;
    document
}

/// The document without one of its top-level fields.
fn without(mut document: Value, name: &str) -> Value {
    document
        .as_object_mut()
        .expect("the document is an object")
        .remove(name)
        .unwrap_or_else(|| panic!("the document has no {name}"));
    document
}

fn decode_error(document: &Value) -> String {
    Puzzle::from_value(document)
        .expect_err("the document should not decode")
        .to_string()
}

fn puzzle_error(pointer: &str, value: Value) -> String {
    decode_error(&changed(document(), pointer, value))
}

fn puzzle_v2_error(pointer: &str, value: Value) -> String {
    decode_error(&changed(document_v2(), pointer, value))
}

/// The error for `answer` given to the puzzle in `document`.
fn answer_error_for(document: &Value, answer: &Value) -> String {
    let puzzle = Puzzle::from_value(document).expect("the document is valid");
    Answer::from_value(answer, &puzzle)
        .expect_err("the answer should not decode")
        .to_string()
}

fn answer_error(pointer: &str, value: Value) -> String {
    let puzzle = Puzzle::from_value(&document()).expect("the document is valid");
    Answer::from_value(&changed(answer(), pointer, value), &puzzle)
        .expect_err("the changed answer should not decode")
        .to_string()
}

fn request(request: &Value) -> Value {
    respond_to(request.to_string().as_bytes())
}

fn respond_to(request: &[u8]) -> Value {
    serde_json::from_slice(&respond(request)).expect("responses are JSON")
}

fn error(message: &str) -> Value {
    json!({ "status": "error", "message": message })
}

#[test]
fn a_puzzle_decodes_into_its_board_clues_and_rules() {
    let unsorted = json!({
        "version": 1,
        "title": "Unsorted",
        "width": 3,
        "height": 3,
        "holes": [8, 4],
        "colors": [[7, "blue"], [0, "yellow"]],
        "edges": [[3, 6, "border"], [0, 1, "open"]],
        "rules": { "alternate": false, "regionSize": null },
    });
    let puzzle = Puzzle::from_json(&unsorted.to_string()).expect("the document is valid");

    assert_eq!(puzzle.title(), "Unsorted");
    assert_eq!((puzzle.grid().width(), puzzle.grid().height()), (3, 3));
    assert_eq!(
        puzzle.grid().cells().collect::<Vec<_>>(),
        [0, 1, 2, 3, 5, 6, 7]
    );
    // A hole takes its connections with it: nothing touches cells 4 or 8.
    assert_eq!(
        puzzle.grid().adjacencies(),
        [(0, 1), (0, 3), (1, 2), (2, 5), (3, 6), (6, 7)]
    );
    // Clues come back in ascending order however they were written.
    assert_eq!(puzzle.color_clues(), [(0, Color::Yellow), (7, Color::Blue)]);
    assert_eq!(
        puzzle.edge_clues(),
        [(0, 1, EdgeState::Open), (3, 6, EdgeState::Border)]
    );
    assert_eq!(
        *puzzle.rules(),
        Rules {
            alternate: false,
            region_size: None,
            region_shape: None,
            runs: None,
        }
    );
}

#[test]
fn a_column_board_connects_each_cell_to_the_one_below() {
    let column = changed(
        changed(changed(document(), "/width", json!(1)), "/height", json!(4)),
        "/edges",
        json!([[2, 3, "open"]]),
    );
    let puzzle = Puzzle::from_value(&column).expect("the document is valid");
    assert_eq!(puzzle.grid().adjacencies(), [(0, 1), (1, 2), (2, 3)]);
}

#[test]
fn whole_numbers_may_be_written_with_a_zero_fraction() {
    // A JavaScript host reads 3.0 as the integer 3, so this decoder does too.
    let text = document()
        .to_string()
        .replace("\"width\":3", "\"width\":3.0");
    assert!(text.contains("3.0"));
    let puzzle = Puzzle::from_json(&text).expect("the document is valid");
    assert_eq!(puzzle.grid().width(), 3);
}

#[test]
fn puzzle_errors_name_the_place_and_the_problem() {
    assert_eq!(
        Puzzle::from_json("{").expect_err("not JSON").to_string(),
        "puzzle: not valid JSON: EOF while parsing an object at line 1 column 1"
    );
    assert_eq!(
        Puzzle::from_value(&json!([]))
            .expect_err("not an object")
            .to_string(),
        "puzzle: expected an object, found an array"
    );
    assert_eq!(
        puzzle_error("/version", json!(99)),
        "puzzle.version: unsupported puzzle version 99; this engine reads versions 1 to 10 and \
         14 for colors and regions and 11 to 13 for digits"
    );
    assert_eq!(
        puzzle_error("/width", json!(9)),
        "puzzle.width: expected a whole number from 1 to 8, found 9"
    );
    assert_eq!(
        puzzle_error("/height", json!(1.5)),
        "puzzle.height: expected a whole number from 1 to 8, found 1.5"
    );
    assert_eq!(
        puzzle_error("/height", json!("2")),
        "puzzle.height: expected a whole number, found a string"
    );
    assert_eq!(
        puzzle_error("/title", json!("x".repeat(101))),
        "puzzle.title: the title has 101 characters; the limit is 100"
    );
    assert_eq!(
        puzzle_error("/holes", json!([5, 6])),
        "puzzle.holes[1]: cell 6 is outside the 3x2 grid, whose cell IDs run from 0 to 5"
    );
    assert_eq!(
        puzzle_error("/holes", json!([5, 5])),
        "puzzle.holes[1]: cell 5 is listed more than once"
    );
    assert_eq!(
        puzzle_error("/holes", json!([0, 1, 2, 3, 4, 5])),
        "puzzle.holes: every cell is a hole; a puzzle needs at least one cell"
    );
    assert_eq!(
        puzzle_error("/holes", json!([0])),
        "puzzle.colors[0][0]: cell 0 is a hole"
    );
    assert_eq!(
        puzzle_error("/colors", json!([[0, "blue"], [0, "yellow"]])),
        "puzzle.colors[1]: cell 0 already has a color clue"
    );
    assert_eq!(
        puzzle_error("/colors/0/1", json!("red")),
        "puzzle.colors[0][1]: expected \"blue\" or \"yellow\", found \"red\""
    );
    assert_eq!(
        puzzle_error("/colors/0", json!([0, "blue", "open"])),
        "puzzle.colors[0]: expected an array of 2 items, found 3"
    );
    assert_eq!(
        puzzle_error("/edges/0", json!([1, 0, "open"])),
        "puzzle.edges[0]: write the lower cell ID first: [0, 1, ...]"
    );
    assert_eq!(
        puzzle_error("/edges/0", json!([2, 3, "open"])),
        "puzzle.edges[0]: cells 2 and 3 do not share a side"
    );
    assert_eq!(
        puzzle_error("/edges/0", json!([0, 4, "open"])),
        "puzzle.edges[0]: cells 0 and 4 do not share a side"
    );
    assert_eq!(
        puzzle_error("/edges/0", json!([3, 3, "open"])),
        "puzzle.edges[0]: an edge joins two cells, not cell 3 twice"
    );
    assert_eq!(
        puzzle_error("/edges/1/2", json!("closed")),
        "puzzle.edges[1][2]: expected \"open\" or \"border\", found \"closed\""
    );
    assert_eq!(
        puzzle_error("/rules/regionSize", json!(65)),
        "puzzle.rules.regionSize: expected a whole number from 1 to 64, found 65"
    );
    assert_eq!(
        puzzle_error("/rules/alternate", json!(1)),
        "puzzle.rules.alternate: expected true or false, found a number"
    );
    assert_eq!(
        puzzle_error("/rules", json!({ "alternate": true })),
        "puzzle.rules: missing field \"regionSize\""
    );
    assert_eq!(
        puzzle_error(
            "/rules",
            json!({ "alternate": true, "regionSize": 3, "diagonal": true })
        ),
        "puzzle.rules: unknown field \"diagonal\""
    );
}

#[test]
fn one_edge_cannot_be_given_two_states() {
    // An edge has one spelling, lower ID first, so a second clue for it is
    // recognized as a repeat instead of quietly overriding the first.
    assert_eq!(
        puzzle_error("/edges", json!([[0, 1, "open"], [0, 1, "border"]])),
        "puzzle.edges[1]: the edge between cells 0 and 1 already has a clue"
    );
    assert_eq!(
        puzzle_error("/edges", json!([[0, 1, "open"], [1, 0, "border"]])),
        "puzzle.edges[1]: write the lower cell ID first: [0, 1, ...]"
    );
}

#[test]
fn version_2_adds_an_answer_mode_and_relations() {
    let unsorted = changed(
        document_v2(),
        "/relations",
        json!([[4, 5, "different"], [0, 1, "same"]]),
    );
    let puzzle = Puzzle::from_json(&unsorted.to_string()).expect("the document is valid");

    assert_eq!(puzzle.answer_mode(), AnswerMode::Both);
    // Relations come back in ascending order however they were written.
    assert_eq!(
        puzzle.relations(),
        [(0, 1, Relation::Same), (4, 5, Relation::Different)]
    );
    // The side between cells 0 and 1 has an edge clue as well.
    assert_eq!(puzzle.edge_clues()[0], (0, 1, EdgeState::Open));

    for (name, mode) in [
        ("colors", AnswerMode::Colors),
        ("borders", AnswerMode::Borders),
    ] {
        let document = json!({
            "version": 2,
            "title": "",
            "width": 2,
            "height": 2,
            "holes": [],
            "answerMode": name,
            "colors": [],
            "edges": [],
            "relations": [],
            "rules": { "alternate": false, "regionSize": null },
        });
        let puzzle = Puzzle::from_value(&document).expect("the document is valid");
        assert_eq!(puzzle.answer_mode(), mode);
        assert_eq!(mode.name(), name);
    }
}

#[test]
fn a_version_1_puzzle_has_both_kinds_of_answer_and_no_relations() {
    let puzzle = Puzzle::from_value(&document()).expect("the document is valid");
    assert_eq!(puzzle.answer_mode(), AnswerMode::Both);
    assert_eq!(puzzle.relations(), []);
    assert_eq!(Ok(puzzle), Puzzle::from_value(&document_v2()));
}

#[test]
fn each_document_version_requires_exactly_the_features_available_then() {
    let expected = Puzzle::from_value(&document()).expect("valid original puzzle");
    let additions = [
        (2, "answerMode", json!("both")),
        (2, "relations", json!([])),
        (3, "regionShape", Value::Null),
        (4, "runs", Value::Null),
        (5, "areas", json!([])),
        (6, "differences", json!([])),
        (7, "shapes", json!([])),
        (8, "counts", json!([])),
        (9, "chains", json!([])),
    ];
    for version in 1..=9 {
        let mut file = document();
        file["version"] = json!(version);
        for &(since, name, ref value) in &additions {
            if since <= version {
                if matches!(name, "regionShape" | "runs") {
                    file["rules"][name] = value.clone();
                } else {
                    file[name] = value.clone();
                }
            }
        }
        assert_eq!(Puzzle::from_value(&file).as_ref(), Ok(&expected));
        for &(since, name, ref value) in &additions {
            let mut changed = file.clone();
            let location = if matches!(name, "regionShape" | "runs") {
                &mut changed["rules"]
            } else {
                &mut changed
            };
            let error = if since > version {
                location[name] = value.clone();
                "unknown"
            } else {
                location.as_object_mut().unwrap().remove(name);
                "missing"
            };
            assert!(
                decode_error(&changed).ends_with(&format!("{error} field {name:?}")),
                "version {version}, {name}"
            );
        }
    }
}

#[test]
fn the_version_decides_which_fields_a_puzzle_has() {
    for name in ["answerMode", "relations"] {
        // Version 2 requires both of its fields.
        assert_eq!(
            decode_error(&without(document_v2(), name)),
            format!("puzzle: missing field {name:?}")
        );
        // Version 1 has neither, so one of them is not quietly ignored.
        let mut mixed = document();
        mixed[name] = document_v2()[name].clone();
        assert_eq!(
            decode_error(&mixed),
            format!("puzzle: unknown field {name:?}")
        );
    }
    // A version 1 document cannot be relabeled without becoming version 2.
    assert_eq!(
        puzzle_error("/version", json!(2)),
        "puzzle: missing field \"answerMode\""
    );
    assert_eq!(
        puzzle_error("/version", json!("1")),
        "puzzle.version: expected a whole number, found a string"
    );
}

#[test]
fn version_2_errors_name_the_place_and_the_problem() {
    assert_eq!(
        puzzle_v2_error("/answerMode", json!("neither")),
        "puzzle.answerMode: expected \"colors\", \"borders\", or \"both\", found \"neither\""
    );
    assert_eq!(
        puzzle_v2_error("/answerMode", json!(null)),
        "puzzle.answerMode: expected a string, found null"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!({})),
        "puzzle.relations: expected an array, found an object"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[0, 1]])),
        "puzzle.relations[0]: expected an array of 3 items, found 2"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[1, 0, "same"]])),
        "puzzle.relations[0]: write the lower cell ID first: [0, 1, ...]"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[0, 4, "same"]])),
        "puzzle.relations[0]: cells 0 and 4 do not share a side"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[2, 3, "same"]])),
        "puzzle.relations[0]: cells 2 and 3 do not share a side"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[3, 3, "same"]])),
        "puzzle.relations[0]: an edge joins two cells, not cell 3 twice"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[2, 6, "same"]])),
        "puzzle.relations[0][1]: cell 6 is outside the 3x2 grid, whose cell IDs run from 0 to 5"
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[0, 1, "same"], [1, 2, "equal"]])),
        "puzzle.relations[1][2]: expected \"same\" or \"different\", found \"equal\""
    );
    assert_eq!(
        puzzle_v2_error("/relations", json!([[0, 1, "same"], [1, 2, 0]])),
        "puzzle.relations[1][2]: expected a string, found a number"
    );

    // A hole has no sides to relate.
    let holed = changed(document_v2(), "/holes", json!([5]));
    assert_eq!(
        decode_error(&changed(holed, "/relations", json!([[4, 5, "same"]]))),
        "puzzle.relations[0][1]: cell 5 is a hole"
    );
}

#[test]
fn one_side_cannot_be_given_two_relations() {
    for second in ["same", "different"] {
        assert_eq!(
            puzzle_v2_error("/relations", json!([[0, 1, "same"], [0, 1, second]])),
            "puzzle.relations[1]: the edge between cells 0 and 1 already has a relation"
        );
    }
    // An edge clue and a relation on one side are not repeats of each other.
    let both = changed(document_v2(), "/relations", json!([[0, 1, "different"]]));
    assert_eq!(both["edges"][0], json!([0, 1, "open"]));
    Puzzle::from_value(&both).expect("the document is valid");
}

#[test]
fn a_puzzle_says_nothing_about_what_its_answers_leave_out() {
    Puzzle::from_value(&colors_only()).expect("the document is valid");
    assert_eq!(
        decode_error(&changed(colors_only(), "/edges", json!([[0, 1, "open"]]))),
        "puzzle.edges: expected no edge clues because answerMode is \"colors\", found 1"
    );
    assert_eq!(
        decode_error(&changed(colors_only(), "/rules/regionSize", json!(2))),
        "puzzle.rules.regionSize: expected null because answerMode is \"colors\", found 2"
    );

    Puzzle::from_value(&borders_only()).expect("the document is valid");
    assert_eq!(
        decode_error(&changed(
            borders_only(),
            "/colors",
            json!([[0, "blue"], [1, "blue"]])
        )),
        "puzzle.colors: expected no color clues because answerMode is \"borders\", found 2"
    );
    assert_eq!(
        decode_error(&changed(
            borders_only(),
            "/relations",
            json!([[0, 1, "same"]])
        )),
        "puzzle.relations: expected no relations because answerMode is \"borders\", found 1"
    );
    assert_eq!(
        decode_error(&changed(borders_only(), "/rules/alternate", json!(true))),
        "puzzle.rules.alternate: expected false because answerMode is \"borders\", found true"
    );

    // Everything refused above is allowed together when answers have both.
    let both = json!({
        "version": 2,
        "title": "",
        "width": 2,
        "height": 1,
        "holes": [],
        "answerMode": "both",
        "colors": [[0, "blue"], [1, "blue"]],
        "edges": [[0, 1, "open"]],
        "relations": [[0, 1, "same"]],
        "rules": { "alternate": true, "regionSize": 2 },
    });
    Puzzle::from_value(&both).expect("the document is valid");
}

#[test]
fn version_3_adds_a_region_shape() {
    let puzzle = Puzzle::from_json(&shaped().to_string()).expect("the document is valid");
    let shape = puzzle.rules().region_shape.expect("the puzzle has a shape");
    assert_eq!(shape.cells().collect::<Vec<_>>(), [(0, 0), (0, 1), (1, 1)]);
    assert_eq!(shape.cell_count(), 3);
    assert_eq!(shape.transformations(), Transformations::Rotations);
    assert_eq!(shape.transformations().name(), "rotations");
    // The size rule is a separate one, and stays off unless it is asked for.
    assert_eq!(puzzle.rules().region_size, None);

    // The cells come back row by row however they were written, so the order
    // of the list means nothing.
    let reordered = changed(
        shaped(),
        "/rules/regionShape/cells",
        json!([[1, 1], [0, 0], [0, 1]]),
    );
    assert_eq!(Ok(puzzle.clone()), Puzzle::from_value(&reordered));

    // A shape keeps the place it was drawn at. Matching ignores it, as the
    // tests of the rule show.
    let moved = changed(
        shaped(),
        "/rules/regionShape/cells",
        json!([[6, 6], [6, 7], [7, 7]]),
    );
    let moved = Puzzle::from_value(&moved).expect("the document is valid");
    let shape = moved.rules().region_shape.expect("the puzzle has a shape");
    assert_eq!(shape.cells().collect::<Vec<_>>(), [(6, 6), (6, 7), (7, 7)]);
    assert_ne!(moved, puzzle);

    // A shape may fill its whole grid, and may be a single cell.
    let every: Vec<_> = (0..8)
        .flat_map(|y| (0..8).map(move |x| json!([x, y])))
        .collect();
    let full = changed(shaped(), "/rules/regionShape/cells", json!(every));
    let full = Puzzle::from_value(&full).expect("the document is valid");
    assert_eq!(
        full.rules().region_shape.map(|shape| shape.cell_count()),
        Some(64)
    );
    let single = changed(shaped(), "/rules/regionShape/cells", json!([[7, 0]]));
    let single = Puzzle::from_value(&single).expect("the document is valid");
    assert_eq!(
        single.rules().region_shape.map(|shape| shape.cell_count()),
        Some(1)
    );

    // Cells that touch only at their sides in a ring, around one left out.
    let ring = json!([
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1],
        [2, 1],
        [0, 2],
        [1, 2],
        [2, 2]
    ]);
    let ring = changed(shaped(), "/rules/regionShape/cells", ring);
    Puzzle::from_value(&ring).expect("the document is valid");

    // Whole numbers may be written with a zero fraction here too.
    let text = shaped().to_string().replace("[1,1]", "[1.0,1.0]");
    assert!(text.contains("[1.0,1.0]"));
    assert_eq!(Ok(puzzle), Puzzle::from_json(&text));
}

#[test]
fn a_version_3_puzzle_may_ask_for_no_shape() {
    let unshaped = changed(shaped(), "/rules/regionShape", json!(null));
    let puzzle = Puzzle::from_value(&unshaped).expect("the document is valid");
    assert_eq!(
        *puzzle.rules(),
        Rules {
            alternate: false,
            region_size: None,
            region_shape: None,
            runs: None,
        }
    );

    // It is then the version 2 puzzle with the same fields.
    let mut older = unshaped;
    older["version"] = json!(2);
    older["rules"] = json!({ "alternate": false, "regionSize": null });
    assert_eq!(Ok(puzzle), Puzzle::from_value(&older));

    // The size and the shape can be asked for together, whether or not they
    // agree. A shape of three cells with a size of four is a valid puzzle
    // that has no answer.
    for size in [3, 4] {
        let sized = changed(shaped(), "/rules/regionSize", json!(size));
        let puzzle = Puzzle::from_value(&sized).expect("the document is valid");
        assert_eq!(puzzle.rules().region_size, Some(size));
        assert!(puzzle.rules().region_shape.is_some());
    }
}

#[test]
fn the_version_decides_whether_a_puzzle_has_a_region_shape() {
    // Version 3 requires the field, even to say there is no shape.
    assert_eq!(
        shaped_error("/rules", json!({ "alternate": false, "regionSize": null })),
        "puzzle.rules: missing field \"regionShape\""
    );
    // It keeps the fields version 2 added.
    for name in ["answerMode", "relations"] {
        assert_eq!(
            decode_error(&without(shaped(), name)),
            format!("puzzle: missing field {name:?}")
        );
    }

    // The earlier versions have no such rule, so it is not quietly ignored,
    // whether it holds a shape or not.
    let shape = shaped()["rules"]["regionShape"].clone();
    for older in [document(), document_v2()] {
        for value in [shape.clone(), json!(null)] {
            let mut rules = older["rules"].clone();
            rules["regionShape"] = value;
            assert_eq!(
                decode_error(&changed(older.clone(), "/rules", rules)),
                "puzzle.rules: unknown field \"regionShape\""
            );
        }
    }
    // A version 2 document cannot be relabeled without becoming version 3.
    assert_eq!(
        puzzle_v2_error("/version", json!(3)),
        "puzzle.rules: missing field \"regionShape\""
    );
    // Nor can a version 3 document be relabeled as the next version.
    assert_eq!(
        shaped_error("/version", json!(4)),
        "puzzle.rules: missing field \"runs\""
    );
}

#[test]
fn region_shape_errors_name_the_place_and_the_problem() {
    assert_eq!(
        shaped_error("/rules/regionShape", json!("corner")),
        "puzzle.rules.regionShape: expected an object, found a string"
    );
    assert_eq!(
        shaped_error("/rules/regionShape", json!([[0, 0]])),
        "puzzle.rules.regionShape: expected an object, found an array"
    );
    assert_eq!(
        shaped_error(
            "/rules/regionShape",
            json!({ "cells": [[0, 0]], "transformations": "rotations", "mirror": true })
        ),
        "puzzle.rules.regionShape: unknown field \"mirror\""
    );
    assert_eq!(
        shaped_error("/rules/regionShape", json!({ "cells": [[0, 0]] })),
        "puzzle.rules.regionShape: missing field \"transformations\""
    );
    assert_eq!(
        shaped_error(
            "/rules/regionShape",
            json!({ "transformations": "rotations" })
        ),
        "puzzle.rules.regionShape: missing field \"cells\""
    );
    assert_eq!(
        shaped_error(
            "/rules",
            json!({ "alternate": false, "regionSize": null, "regionShape": null, "regionCount": 2 })
        ),
        "puzzle.rules: unknown field \"regionCount\""
    );

    // Turning is the only transformation there is. A mirror image is not
    // allowed under any name, and neither is forbidding the turns.
    for name in ["reflections", "all", "none", "Rotations", ""] {
        assert_eq!(
            shaped_error("/rules/regionShape/transformations", json!(name)),
            format!(
                "puzzle.rules.regionShape.transformations: expected \"rotations\", found {name:?}"
            )
        );
    }
    assert_eq!(
        shaped_error("/rules/regionShape/transformations", json!(["rotations"])),
        "puzzle.rules.regionShape.transformations: expected a string, found an array"
    );

    let cells_error = |cells: Value| shaped_error("/rules/regionShape/cells", cells);
    assert_eq!(
        cells_error(json!({})),
        "puzzle.rules.regionShape.cells: expected an array, found an object"
    );
    assert_eq!(
        cells_error(json!([])),
        "puzzle.rules.regionShape.cells: a region shape needs at least one cell"
    );
    assert_eq!(
        cells_error(json!([[0, 0], 1])),
        "puzzle.rules.regionShape.cells[1]: expected an array, found a number"
    );
    assert_eq!(
        cells_error(json!([[0, 0], [0, 1, 0]])),
        "puzzle.rules.regionShape.cells[1]: expected an array of 2 items, found 3"
    );
    assert_eq!(
        cells_error(json!([[0, 0], [1]])),
        "puzzle.rules.regionShape.cells[1]: expected an array of 2 items, found 1"
    );
    assert_eq!(
        cells_error(json!([[8, 0]])),
        "puzzle.rules.regionShape.cells[0][0]: expected a whole number from 0 to 7, found 8"
    );
    assert_eq!(
        cells_error(json!([[0, 0], [0, 8]])),
        "puzzle.rules.regionShape.cells[1][1]: expected a whole number from 0 to 7, found 8"
    );
    assert_eq!(
        cells_error(json!([[0, -1]])),
        "puzzle.rules.regionShape.cells[0][1]: expected a whole number from 0 to 7, found -1"
    );
    assert_eq!(
        cells_error(json!([[0.5, 0]])),
        "puzzle.rules.regionShape.cells[0][0]: expected a whole number from 0 to 7, found 0.5"
    );
    assert_eq!(
        cells_error(json!([["0", 0]])),
        "puzzle.rules.regionShape.cells[0][0]: expected a whole number, found a string"
    );
    assert_eq!(
        cells_error(json!([[0, 0], [0, 1], [0, 0]])),
        "puzzle.rules.regionShape.cells[2]: shape cell [0, 0] is listed more than once"
    );
    // Sixty-five entries cannot all be different cells of the grid.
    let mut crowded: Vec<_> = (0..8)
        .flat_map(|y| (0..8).map(move |x| json!([x, y])))
        .collect();
    crowded.push(json!([3, 4]));
    assert_eq!(
        cells_error(json!(crowded)),
        "puzzle.rules.regionShape.cells[64]: shape cell [3, 4] is listed more than once"
    );
}

#[test]
fn the_cells_of_a_region_shape_form_one_piece() {
    let cells_error = |cells: Value| shaped_error("/rules/regionShape/cells", cells);
    // Touching at a corner does not join two cells.
    assert_eq!(
        cells_error(json!([[0, 0], [1, 1]])),
        "puzzle.rules.regionShape.cells: the cells of a shape must join into one piece through \
         shared sides; cell [1, 1] is not joined to cell [0, 0]"
    );
    assert_eq!(
        cells_error(json!([[5, 2], [0, 0], [1, 0], [3, 0]])),
        "puzzle.rules.regionShape.cells: the cells of a shape must join into one piece through \
         shared sides; cell [3, 0] is not joined to cell [0, 0]"
    );
    // The end of one row is not beside the start of the next.
    assert_eq!(
        cells_error(json!([[7, 0], [0, 1]])),
        "puzzle.rules.regionShape.cells: the cells of a shape must join into one piece through \
         shared sides; cell [0, 1] is not joined to cell [7, 0]"
    );
    // Two cells joined through a third are one piece, in any order.
    for cells in [
        json!([[0, 0], [2, 0], [1, 0]]),
        json!([
            [7, 0],
            [7, 1],
            [6, 1],
            [0, 1],
            [1, 1],
            [2, 1],
            [3, 1],
            [4, 1],
            [5, 1]
        ]),
    ] {
        let joined = changed(shaped(), "/rules/regionShape/cells", cells);
        Puzzle::from_value(&joined).expect("the document is valid");
    }
}

#[test]
fn a_colors_only_puzzle_has_no_region_shape() {
    let mut colors = colors_only();
    colors["version"] = json!(3);
    colors["rules"]["regionShape"] = json!(null);
    Puzzle::from_value(&colors).expect("the document is valid");

    let shape = shaped()["rules"]["regionShape"].clone();
    assert_eq!(
        decode_error(&changed(colors, "/rules/regionShape", shape.clone())),
        "puzzle.rules.regionShape: expected null because answerMode is \"colors\", found a shape"
    );

    // Answers with borders have regions, with colors or without.
    for mode in ["borders", "both"] {
        let mut bordered = borders_only();
        bordered["version"] = json!(3);
        bordered["answerMode"] = json!(mode);
        bordered["rules"]["regionShape"] = shape.clone();
        Puzzle::from_value(&bordered).expect("the document is valid");
    }
}

#[test]
fn version_4_adds_run_clues() {
    let puzzle = Puzzle::from_json(&clued().to_string()).expect("the document is valid");
    let runs = puzzle.rules().runs.clone();
    let runs = runs.expect("the puzzle has run clues");
    assert_eq!(runs.ink(), Color::Blue);
    assert_eq!(runs.row(0), Some(&[2][..]));
    assert_eq!(runs.row(1), Some(&[1][..]));
    // A line without a clue and a clue without runs are different things.
    assert_eq!(runs.column(0), Some(&[2][..]));
    assert_eq!(runs.column(1), None);
    assert_eq!(runs.column(2), Some(&[][..]));
    // Lines the board does not have hold nothing.
    assert_eq!(runs.row(2), None);
    assert_eq!(runs.column(3), None);
    assert_eq!(runs.row(u8::MAX), None);
    // The other rules stay off unless they are asked for.
    assert_eq!(
        *puzzle.rules(),
        Rules {
            alternate: false,
            region_size: None,
            region_shape: None,
            runs: Some(runs.clone()),
        }
    );

    // Either color can be the ink.
    let yellow = changed(clued(), "/rules/runs/ink", json!("yellow"));
    let yellow = Puzzle::from_value(&yellow).expect("the document is valid");
    assert_eq!(
        yellow.rules().runs.as_ref().map(puzzle_engine::Runs::ink),
        Some(Color::Yellow)
    );
    assert_ne!(yellow, puzzle);

    // The order of a clue's runs is part of it, and so is the line a clue
    // belongs to.
    let ordered = changed(clued(), "/rules/runs/rows/0", json!([1, 2]));
    let ordered = Puzzle::from_value(&ordered).expect("the document is valid");
    let reversed = changed(clued(), "/rules/runs/rows/0", json!([2, 1]));
    let reversed = Puzzle::from_value(&reversed).expect("the document is valid");
    assert_eq!(
        ordered
            .rules()
            .runs
            .as_ref()
            .and_then(|runs| runs.row(0).map(<[u8]>::to_vec)),
        Some(vec![1, 2])
    );
    assert_ne!(ordered, reversed);
    let swapped = changed(clued(), "/rules/runs/rows", json!([[1], [2]]));
    assert_ne!(Ok(puzzle.clone()), Puzzle::from_value(&swapped));

    // A clue is read whether or not its line can hold it. The longest one
    // lists eight runs of eight cells, on any board.
    let longest = vec![LEGACY_MAX_RUN_LENGTH; LEGACY_MAX_RUNS_PER_LINE];
    assert_eq!(longest, [8; 8]);
    let overfull = changed(clued(), "/rules/runs/columns/1", json!(longest));
    let overfull = Puzzle::from_value(&overfull).expect("the document is valid");
    assert_eq!(
        overfull
            .rules()
            .runs
            .as_ref()
            .and_then(|runs| runs.column(1).map(<[u8]>::to_vec)),
        Some(longest)
    );
    let single = changed(clued(), "/rules/runs/rows/1", json!([8]));
    Puzzle::from_value(&single).expect("the document is valid");

    // Holes change what a line can hold and not what its clue may say.
    let cut = changed(clued(), "/holes", json!([0, 3]));
    let cut = Puzzle::from_value(&cut).expect("the document is valid");
    assert_eq!(cut.rules().runs, Some(runs));

    // Every line may be left without a clue. The clues are then still there,
    // with their ink.
    let free = json!({ "ink": "yellow", "rows": [null, null], "columns": [null, null, null] });
    let free =
        Puzzle::from_value(&changed(clued(), "/rules/runs", free)).expect("the document is valid");
    let free = free.rules().runs.as_ref();
    let free = free.expect("the puzzle has run clues");
    assert_eq!(free.ink(), Color::Yellow);
    assert!((0..8).all(|line| free.row(line).is_none() && free.column(line).is_none()));

    // Whole numbers may be written with a zero fraction here too.
    let text = clued().to_string().replace("[[2],[1]]", "[[2.0],[1.0]]");
    assert!(text.contains("[[2.0],[1.0]]"));
    assert_eq!(Ok(puzzle), Puzzle::from_json(&text));
}

#[test]
fn a_version_4_puzzle_may_have_no_run_clues() {
    let plain = changed(clued(), "/rules/runs", json!(null));
    let puzzle = Puzzle::from_value(&plain).expect("the document is valid");
    assert_eq!(
        *puzzle.rules(),
        Rules {
            alternate: false,
            region_size: None,
            region_shape: None,
            runs: None,
        }
    );

    // It is then the version 3 puzzle with the same fields.
    let mut older = plain;
    older["version"] = json!(3);
    older["rules"] = json!({ "alternate": false, "regionSize": null, "regionShape": null });
    assert_eq!(Ok(puzzle), Puzzle::from_value(&older));

    // Run clues sit beside every older rule.
    let mut full = shaped();
    full["version"] = json!(4);
    full["answerMode"] = json!("both");
    full["rules"]["alternate"] = json!(true);
    full["rules"]["regionSize"] = json!(3);
    full["rules"]["runs"] = clued()["rules"]["runs"].clone();
    let full = Puzzle::from_value(&full).expect("the document is valid");
    assert!(full.rules().alternate);
    assert_eq!(full.rules().region_size, Some(3));
    assert!(full.rules().region_shape.is_some());
    assert!(full.rules().runs.is_some());
}

#[test]
fn the_version_decides_whether_a_puzzle_has_run_clues() {
    // Version 4 requires the field, even to say there are no clues.
    assert_eq!(
        clued_error(
            "/rules",
            json!({ "alternate": false, "regionSize": null, "regionShape": null })
        ),
        "puzzle.rules: missing field \"runs\""
    );
    // It keeps the fields the versions before it added.
    assert_eq!(
        clued_error(
            "/rules",
            json!({ "alternate": false, "regionSize": null, "runs": null })
        ),
        "puzzle.rules: missing field \"regionShape\""
    );
    for name in ["answerMode", "relations"] {
        assert_eq!(
            decode_error(&without(clued(), name)),
            format!("puzzle: missing field {name:?}")
        );
    }
    assert_eq!(
        clued_error(
            "/rules",
            json!({
                "alternate": false, "regionSize": null, "regionShape": null, "runs": null,
                "lines": [],
            })
        ),
        "puzzle.rules: unknown field \"lines\""
    );

    // The earlier versions have no such rule, so it is not quietly ignored,
    // whether it holds clues or not.
    let runs = clued()["rules"]["runs"].clone();
    for older in [document(), document_v2(), shaped()] {
        for value in [runs.clone(), json!(null)] {
            let mut rules = older["rules"].clone();
            rules["runs"] = value;
            assert_eq!(
                decode_error(&changed(older.clone(), "/rules", rules)),
                "puzzle.rules: unknown field \"runs\""
            );
        }
    }
    // A version 4 document cannot be relabeled as an older or a newer one.
    assert_eq!(
        clued_error("/version", json!(3)),
        "puzzle.rules: unknown field \"runs\""
    );
    assert_eq!(
        clued_error("/version", json!(5)),
        "puzzle: missing field \"areas\""
    );
    assert_eq!(
        clued_error("/version", json!(6)),
        "puzzle: missing field \"areas\""
    );
    assert_eq!(
        clued_error("/version", json!(7)),
        "puzzle: missing field \"areas\""
    );
    assert_eq!(
        clued_error("/version", json!(8)),
        "puzzle: missing field \"areas\""
    );
    assert_eq!(
        clued_error("/version", json!(11)),
        "puzzle.version: expected a color or region puzzle, found a digit puzzle"
    );
}

#[test]
fn run_clue_errors_name_the_place_and_the_problem() {
    // The clues are an object or nothing.
    assert_eq!(
        clued_error("/rules/runs", json!("2 1")),
        "puzzle.rules.runs: expected an object, found a string"
    );
    assert_eq!(
        clued_error("/rules/runs", json!([[2], [1]])),
        "puzzle.rules.runs: expected an object, found an array"
    );
    assert_eq!(
        clued_error("/rules/runs", json!(false)),
        "puzzle.rules.runs: expected an object, found a boolean"
    );
    let runs = |ink: Value, rows: Value, columns: Value| json!({ "ink": ink, "rows": rows, "columns": columns });
    let (rows, columns) = (json!([[2], [1]]), json!([[2], null, []]));
    for name in ["ink", "rows", "columns"] {
        let mut partial = runs(json!("blue"), rows.clone(), columns.clone());
        partial
            .as_object_mut()
            .expect("the clues are an object")
            .remove(name);
        assert_eq!(
            clued_error("/rules/runs", partial),
            format!("puzzle.rules.runs: missing field {name:?}")
        );
    }
    let mut extended = runs(json!("blue"), rows.clone(), columns.clone());
    extended["diagonals"] = json!([]);
    assert_eq!(
        clued_error("/rules/runs", extended),
        "puzzle.rules.runs: unknown field \"diagonals\""
    );

    // The ink is one of the two colors.
    assert_eq!(
        clued_error("/rules/runs/ink", json!("black")),
        "puzzle.rules.runs.ink: expected \"blue\" or \"yellow\", found \"black\""
    );
    assert_eq!(
        clued_error("/rules/runs/ink", json!(null)),
        "puzzle.rules.runs.ink: expected a string, found null"
    );

    // Every row and every column has an entry, so that no clue can land on
    // the wrong line.
    assert_eq!(
        clued_error("/rules/runs/rows", json!([[2]])),
        "puzzle.rules.runs.rows: expected one clue for each row of the 3x2 grid, 2 in all, \
         found 1"
    );
    assert_eq!(
        clued_error("/rules/runs/rows", json!([[2], [1], null])),
        "puzzle.rules.runs.rows: expected one clue for each row of the 3x2 grid, 2 in all, \
         found 3"
    );
    assert_eq!(
        clued_error("/rules/runs/columns", json!([])),
        "puzzle.rules.runs.columns: expected one clue for each column of the 3x2 grid, 3 in \
         all, found 0"
    );
    // The rows are not the columns: these are the clues of a board turned on
    // its side.
    assert_eq!(
        clued_error("/rules/runs", runs(json!("blue"), columns, rows)),
        "puzzle.rules.runs.rows: expected one clue for each row of the 3x2 grid, 2 in all, \
         found 3"
    );
    assert_eq!(
        clued_error("/rules/runs/rows", json!(null)),
        "puzzle.rules.runs.rows: expected an array, found null"
    );
    assert_eq!(
        clued_error("/rules/runs/columns", json!({ "A": [2] })),
        "puzzle.rules.runs.columns: expected an array, found an object"
    );

    // A line has a list of runs or no clue.
    assert_eq!(
        clued_error("/rules/runs/rows/0", json!(2)),
        "puzzle.rules.runs.rows[0]: expected null or an array of run lengths, found a number"
    );
    assert_eq!(
        clued_error("/rules/runs/columns/2", json!("")),
        "puzzle.rules.runs.columns[2]: expected null or an array of run lengths, found a string"
    );
    assert_eq!(
        clued_error("/rules/runs/columns/1", json!({ "runs": [1] })),
        "puzzle.rules.runs.columns[1]: expected null or an array of run lengths, found an object"
    );
    assert_eq!(
        clued_error("/rules/runs/columns/1", json!([1, 1, 1, 1, 1, 1, 1, 1, 1])),
        "puzzle.rules.runs.columns[1]: a clue lists at most 8 runs, found 9"
    );

    // A run has from one to eight cells, on any board.
    for (length, problem) in [
        (json!(0), "expected a whole number from 1 to 8, found 0"),
        (json!(9), "expected a whole number from 1 to 8, found 9"),
        (json!(-1), "expected a whole number from 1 to 8, found -1"),
        (json!(1.5), "expected a whole number from 1 to 8, found 1.5"),
        (json!("1"), "expected a whole number, found a string"),
        (json!(null), "expected a whole number, found null"),
        (json!([1]), "expected a whole number, found an array"),
    ] {
        assert_eq!(
            clued_error("/rules/runs/rows/1", json!([1, length])),
            format!("puzzle.rules.runs.rows[1][1]: {problem}")
        );
    }
}

#[test]
fn a_borders_only_puzzle_has_no_run_clues() {
    let mut borders = borders_only();
    borders["version"] = json!(4);
    borders["rules"]["regionShape"] = json!(null);
    borders["rules"]["runs"] = json!(null);
    Puzzle::from_value(&borders).expect("the document is valid");

    // Run clues count colors, which these answers leave out, even when every
    // line is left without a clue.
    let runs = json!({ "ink": "blue", "rows": [[1]], "columns": [null, null] });
    let free = json!({ "ink": "blue", "rows": [null], "columns": [null, null] });
    for runs in [runs.clone(), free] {
        assert_eq!(
            decode_error(&changed(borders.clone(), "/rules/runs", runs)),
            "puzzle.rules.runs: expected null because answerMode is \"borders\", found run clues"
        );
    }

    // Answers with colors can have them, with borders or without.
    for mode in ["colors", "both"] {
        let mut colored = borders.clone();
        colored["answerMode"] = json!(mode);
        if mode == "colors" {
            colored["edges"] = json!([]);
            colored["rules"]["regionSize"] = json!(null);
        }
        colored["rules"]["runs"] = runs.clone();
        Puzzle::from_value(&colored).expect("the document is valid");
    }
}

#[test]
fn an_answer_assigns_nothing_to_what_the_puzzle_leaves_out() {
    let puzzle = Puzzle::from_value(&colors_only()).expect("the document is valid");
    let colored = json!({ "colors": [[0, "blue"], [1, "blue"]], "edges": [] });
    let decoded = Answer::from_value(&colored, &puzzle).expect("the answer is valid");
    assert_eq!(decoded.edges, []);
    assert_eq!(decoded.to_value(), colored);

    assert_eq!(
        answer_error_for(
            &colors_only(),
            &changed(colored.clone(), "/edges", json!([[0, 1, "open"]]))
        ),
        "answer.edges: expected no edges because the puzzle's answerMode is \"colors\", found 1"
    );
    // The list is left empty, not left out.
    assert_eq!(
        answer_error_for(&colors_only(), &without(colored.clone(), "edges")),
        "answer: missing field \"edges\""
    );
    assert_eq!(
        answer_error_for(
            &colors_only(),
            &changed(colored.clone(), "/edges", json!(null))
        ),
        "answer.edges: expected an array, found null"
    );
    assert_eq!(
        answer_error_for(&colors_only(), &changed(colored, "/colors", json!([]))),
        "answer.colors: cell 0 is missing; an answer colors every cell"
    );

    let puzzle = Puzzle::from_value(&borders_only()).expect("the document is valid");
    let joined = json!({ "colors": [], "edges": [[0, 1, "open"]] });
    let decoded = Answer::from_value(&joined, &puzzle).expect("the answer is valid");
    assert_eq!(decoded.colors, []);
    assert_eq!(decoded.to_value(), joined);

    assert_eq!(
        answer_error_for(
            &borders_only(),
            &changed(joined.clone(), "/colors", json!([[0, "blue"], [1, "blue"]]))
        ),
        "answer.colors: expected no colors because the puzzle's answerMode is \"borders\", found 2"
    );
    assert_eq!(
        answer_error_for(&borders_only(), &without(joined.clone(), "colors")),
        "answer: missing field \"colors\""
    );
    assert_eq!(
        answer_error_for(&borders_only(), &changed(joined, "/edges", json!([]))),
        "answer.edges: the edge between cells 0 and 1 is missing; an answer gives every shared \
         edge a state"
    );
}

#[test]
fn answer_errors_name_the_place_and_the_problem() {
    let puzzle = Puzzle::from_value(&document()).expect("the document is valid");
    let decoded = Answer::from_json(&answer().to_string(), &puzzle).expect("the answer is valid");
    assert_eq!(decoded.to_value(), answer());

    assert_eq!(
        answer_error("/colors/5", json!([6, "blue"])),
        "answer.colors[5][0]: cell 6 is outside the 3x2 grid, whose cell IDs run from 0 to 5"
    );
    assert_eq!(
        answer_error("/colors/1", json!([0, "yellow"])),
        "answer.colors[1]: list each cell once in ascending order; cell 0 follows cell 0"
    );
    assert_eq!(
        answer_error("/colors", json!([[1, "yellow"], [0, "blue"]])),
        "answer.colors[1]: list each cell once in ascending order; cell 0 follows cell 1"
    );
    assert_eq!(
        answer_error(
            "/colors",
            json!([[0, "blue"], [1, "yellow"], [3, "yellow"]])
        ),
        "answer.colors: cell 2 is missing; an answer colors every cell"
    );
    assert_eq!(
        answer_error("/edges/2", json!([0, 3, "open"])),
        "answer.edges[2]: list each edge once in ascending order; [0, 3] follows [0, 3]"
    );
    assert_eq!(
        answer_error("/edges/2", json!([1, 5, "open"])),
        "answer.edges[2]: cells 1 and 5 do not share a side"
    );
    assert_eq!(
        answer_error("/edges", json!([[0, 1, "open"]])),
        "answer.edges: the edge between cells 0 and 3 is missing; an answer gives every shared \
         edge a state"
    );
    let mut extra = answer();
    extra["note"] = json!("");
    assert_eq!(
        Answer::from_value(&extra, &puzzle)
            .expect_err("unknown field")
            .to_string(),
        "answer: unknown field \"note\""
    );
}

#[test]
fn requests_are_answered_in_the_agreed_shape() {
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document() })),
        json!({ "status": "unique", "solutions": [answer()] })
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document(), "limit": DEFAULT_NODE_LIMIT })),
        json!({ "status": "unique", "solutions": [answer()] })
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document(), "limit": 1 })),
        json!({ "status": "inconclusive", "solutions": [] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document(), "answer": answer() })),
        json!({ "status": "valid" })
    );
    assert_eq!(
        request(&json!({
            "op": "check",
            "puzzle": document(),
            "answer": changed(answer(), "/colors/5/1", json!("blue")),
        })),
        json!({
            "status": "invalid",
            "message": "cells 2 and 5 share a side and are both blue",
        })
    );
}

#[test]
fn requests_about_version_2_puzzles_keep_the_agreed_shape() {
    let colored = json!({ "colors": [[0, "blue"], [1, "blue"]], "edges": [] });
    // Colors are settled without a search, so the smallest budget is enough.
    for limit in [1, DEFAULT_NODE_LIMIT] {
        assert_eq!(
            request(&json!({ "op": "solve", "puzzle": colors_only(), "limit": limit })),
            json!({ "status": "unique", "solutions": [colored] })
        );
    }
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": colors_only(), "answer": colored })),
        json!({ "status": "valid" })
    );
    assert_eq!(
        request(&json!({
            "op": "check",
            "puzzle": colors_only(),
            "answer": changed(colored.clone(), "/colors/1/1", json!("yellow")),
        })),
        json!({
            "status": "invalid",
            "message": "cells 0 and 1 must have the same color, as the puzzle gives it",
        })
    );
    // An answer that assigns what the puzzle leaves out is malformed, not
    // merely wrong.
    assert_eq!(
        request(&json!({
            "op": "check",
            "puzzle": colors_only(),
            "answer": changed(colored, "/edges", json!([[0, 1, "border"]])),
        })),
        error(
            "answer.edges: expected no edges because the puzzle's answerMode is \"colors\", \
             found 1"
        )
    );

    let joined = json!({ "colors": [], "edges": [[0, 1, "open"]] });
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": borders_only() })),
        json!({ "status": "unique", "solutions": [joined] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": borders_only(), "answer": joined })),
        json!({ "status": "valid" })
    );
    assert_eq!(
        request(&json!({
            "op": "check",
            "puzzle": borders_only(),
            "answer": changed(joined, "/edges/0/2", json!("border")),
        })),
        json!({
            "status": "invalid",
            "message": "the region containing cell 0 has 1 cell, but every region needs 2 cells",
        })
    );
}

#[test]
fn requests_about_version_3_puzzles_keep_the_agreed_shape() {
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": shaped() })),
        json!({ "status": "unique", "solutions": [shaped_answer()] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": shaped(), "answer": shaped_answer() })),
        json!({ "status": "valid" })
    );

    // Without the clue the board divides into corners in two ways, and the
    // two rows of three cells are not among them.
    let free = changed(shaped(), "/edges", json!([]));
    let response = request(&json!({ "op": "solve", "puzzle": free }));
    assert_eq!(response["status"], "multiple");
    let solutions = response["solutions"]
        .as_array()
        .expect("solutions are a list");
    assert_eq!(solutions.len(), 2);
    assert!(solutions.contains(&shaped_answer()), "{response}");
    let rows = json!({
        "colors": [],
        "edges": [
            [0, 1, "open"], [0, 3, "border"], [1, 2, "open"], [1, 4, "border"],
            [2, 5, "border"], [3, 4, "open"], [4, 5, "open"],
        ],
    });
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": free, "answer": rows })),
        json!({
            "status": "invalid",
            "message": "the region containing cell 0 does not match the required shape, which \
                        may be turned but not flipped",
        })
    );

    // A search that cannot finish says so, and one the clues settle does not
    // need to start.
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": free, "limit": 1 })),
        json!({ "status": "inconclusive", "solutions": [] })
    );
    let straight = changed(shaped(), "/edges", json!([[0, 1, "open"], [1, 2, "open"]]));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": straight, "limit": 1 })),
        json!({ "status": "none", "solutions": [] })
    );

    // A malformed shape makes the request an error, in either operation.
    let mirrored = changed(
        shaped(),
        "/rules/regionShape/transformations",
        json!("reflections"),
    );
    let message =
        "puzzle.rules.regionShape.transformations: expected \"rotations\", found \"reflections\"";
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": mirrored })),
        error(message)
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": mirrored, "answer": shaped_answer() })),
        error(message)
    );
}

#[test]
fn malformed_requests_get_an_error_response() {
    assert_eq!(
        respond_to(b""),
        error("request: not valid JSON: EOF while parsing a value at line 1 column 0")
    );
    assert_eq!(
        respond_to(b"\xff"),
        error("request: not valid JSON: expected value at line 1 column 1")
    );
    assert_eq!(
        respond_to(b"null"),
        error("request: expected an object, found null")
    );
    assert_eq!(
        request(&json!({ "puzzle": document() })),
        error("request: missing field \"op\"")
    );
    assert_eq!(
        request(&json!({ "op": "count", "puzzle": document() })),
        error("op: unknown operation \"count\"; expected \"solve\", \"check\", or \"hint\"")
    );
    assert_eq!(
        request(&json!({ "op": "solve" })),
        error("request: missing field \"puzzle\"")
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document() })),
        error("request: missing field \"answer\"")
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document(), "answer": answer() })),
        error("request: unknown field \"answer\"")
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document(), "answer": answer(), "limit": 5 })),
        error("request: unknown field \"limit\"")
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": changed(document(), "/width", json!(0)) })),
        error("puzzle.width: expected a whole number from 1 to 8, found 0")
    );
    assert_eq!(
        request(&json!({
            "op": "check",
            "puzzle": document(),
            "answer": changed(answer(), "/edges/0/2", json!("shut")),
        })),
        error("answer.edges[0][2]: expected \"open\" or \"border\", found \"shut\"")
    );
    for (limit, found) in [(json!(0), "0"), (json!(-1), "-1"), (json!(2.5), "2.5")] {
        let response = request(&json!({ "op": "solve", "puzzle": document(), "limit": limit }));
        assert_eq!(response["status"], "error", "{response}");
        let message = response["message"]
            .as_str()
            .expect("errors carry a message");
        assert!(
            message.starts_with("limit: expected a whole number"),
            "{message}"
        );
        assert!(message.ends_with(&format!("found {found}")), "{message}");
    }
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document(), "limit": null })),
        error("limit: expected a whole number, found null")
    );
}

#[test]
fn an_oversized_request_is_refused_before_it_is_parsed() {
    let padding = " ".repeat(MAX_REQUEST_BYTES);
    let request = format!(
        "{padding}{}",
        json!({ "op": "solve", "puzzle": document() })
    );
    let response = respond_to(request.as_bytes());
    assert_eq!(response["status"], "error");
    let message = response["message"]
        .as_str()
        .expect("errors carry a message");
    assert!(message.starts_with("request: "), "{message}");
    assert!(
        message.ends_with("is too long; the limit is 1048576"),
        "{message}"
    );

    // The same request fits once the padding leaves room for it.
    let fitting = &request[request.len() - MAX_REQUEST_BYTES..];
    assert_eq!(respond_to(fitting.as_bytes())["status"], "unique");
}

#[test]
fn deeply_nested_input_is_an_error_not_a_crash() {
    let nested = format!("{}{}", "[".repeat(100_000), "]".repeat(100_000));
    let response = respond_to(nested.as_bytes());
    assert_eq!(response["status"], "error");
}
