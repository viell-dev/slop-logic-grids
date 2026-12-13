//! Decoding of puzzles, answers, and requests, and the wording of the errors
//! an author or a host sees when one is malformed.

use puzzle_engine::protocol::{MAX_REQUEST_BYTES, respond};
use puzzle_engine::{
    Answer, AnswerMode, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Relation, Rules,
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
        puzzle.rules(),
        Rules {
            alternate: false,
            region_size: None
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
        "puzzle.version: unsupported puzzle version 99; this engine reads versions 1 and 2"
    );
    assert_eq!(
        puzzle_error("/width", json!(9)),
        "puzzle.width: expected a whole number from 1 to 8, found 9"
    );
    assert_eq!(
        puzzle_error("/height", json!(1.5)),
        "puzzle.height: expected a whole number from 0 to 9007199254740991, found 1.5"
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
        request(&json!({ "op": "hint", "puzzle": document() })),
        error("op: unknown operation \"hint\"; expected \"solve\" or \"check\"")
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
        message.ends_with("is too long; the limit is 262144"),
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
