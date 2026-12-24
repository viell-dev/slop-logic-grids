//! What rules read like in plain words.
use logic_grids_rules::Sentences;
use serde_json::{Value, json};

/// A board with something of every kind on it.
fn board(rest: &Value) -> Value {
    let mut file = json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 3 },
        "layers": {
            "digit": { "on": "cell", "from": 1, "to": 3 },
            "guess": { "on": "cell", "from": 1, "to": 3, "empty": true },
            "star": { "on": "cell" },
            "line": { "on": "inner side" },
            "total": { "on": "puzzle", "from": 1, "to": 9 },
        },
        "marks": {
            "dot": { "on": "side", "at": ["e:1,0,W"] },
            "clue": { "on": "cell", "at": { "f:0,0": 3 } },
        },
        "sets": { "cage": [{ "cells": ["f:0,0", "f:1,0"], "goal": 4 }] },
        "rules": [],
    });
    for (name, value) in rest.as_object().unwrap() {
        file[name] = value.clone();
    }
    file
}
fn say(rule: &Value) -> String {
    let read = Sentences::read(&board(&json!({ "rules": [rule] })).to_string());
    read.unwrap().rules.remove(0).to_string()
}
/// A rule about the whole puzzle.
fn must(tree: &Value) -> String {
    say(&json!({ "must": tree }))
}
/// A rule about every cell `c`.
fn each_cell(tree: &Value) -> String {
    say(&json!({ "each": ["c", ["every", "cell"]], "must": tree }))
}
fn digit(of: &str) -> Value {
    json!(["value", "digit", of])
}
fn star(of: &str) -> Value {
    json!(["value", "star", of])
}

#[test]
fn familiar_rules_sound_familiar() {
    for (each, tree, text) in [
        (
            json!(["lines", "row"]),
            json!(["distinct", "x", ["at", "p", "cell"], digit("x")]),
            "For every row, the digits of the cells in the row are all different.",
        ),
        (
            json!(["given", "cage"]),
            json!([
                "=",
                ["sum", "x", ["at", "p", "cell"], digit("x")],
                ["value", "goal", "p"]
            ]),
            "For every cage, the sum of the digits of the cells in the cage equals the goal \
             written on the cage.",
        ),
        (
            json!(["given", "dot"]),
            json!([
                "=",
                1,
                ["apart", digit_of("first", "p"), digit_of("last", "p")]
            ]),
            "For every dot, the difference between the digit of the first cell at the dot and the \
             digit of the last cell at the dot is 1.",
        ),
        (
            json!(["given", "clue"]),
            json!([
                "=",
                ["value", "clue", "p"],
                ["count", "x", ["at", "p", "cell"], star("x")]
            ]),
            "For every clue, the number on the clue equals the number of cells with star next to \
             the clue.",
        ),
        (
            json!(["where", "x", ["every", "cell"], star("x")]),
            json!([
                "not",
                [
                    "some",
                    "y",
                    ["at", "p", "cell", "by side or corner"],
                    star("y")
                ]
            ]),
            "For every cell with star, no cell touching a side or corner of the cell has star.",
        ),
        (
            json!(["every", "inner corner"]),
            json!(["not", ["all", "x", ["at", "p", "cell"], star("x")]]),
            "For every inner corner, not every cell at the inner corner has star.",
        ),
        (
            json!(["every", "cell"]),
            json!([
                "<=",
                [
                    "count",
                    "s",
                    ["at", "p", "inner side"],
                    ["value", "line", "s"]
                ],
                2
            ]),
            "For every cell, there are at most 2 inner sides with line at the cell.",
        ),
    ] {
        assert_eq!(say(&json!({ "each": ["p", each], "must": tree })), text);
    }
    assert_eq!(
        must(&json!(["connected", "x", ["every", "cell"], star("x")])),
        "The cells with star are in one piece."
    );
    assert_eq!(
        must(&json!([
            "=",
            1,
            ["count", "x", ["every", "cell"], star("x")]
        ])),
        "There is exactly 1 cell with star."
    );
}
fn digit_of(end: &str, place: &str) -> Value {
    json!(["value", "digit", [end, ["at", place, "cell"]]])
}

/// The file has numbers for them, which the author never sees.
#[test]
fn symbols_have_names() {
    let mut file = board(&json!({}));
    file["layers"]["sky"] = json!({ "on": "cell", "names": ["sun", "moon"] });
    file["layers"]["light"] = json!({ "on": "puzzle", "names": ["day", "night"] });
    let sky = json!(["value", "sky", "c"]);
    for (must, text) in [
        (json!(["=", sky, 2]), "the sky of the cell is moon."),
        (json!(["=", 1, sky]), "the sky of the cell is sun."),
        (json!(["=", ["value", "light"], 2]), "the light is night."),
        (json!(["=", sky, 3]), "the sky of the cell is 3."),
        (json!(["=", digit("c"), 2]), "the digit of the cell is 2."),
    ] {
        file["rules"] = json!([{ "each": ["c", ["every", "cell"]], "must": must }]);
        let said = Sentences::read(&file.to_string()).unwrap();
        assert_eq!(said.rules[0].to_string(), format!("For every cell, {text}"));
    }
}

/// Two places with the same word get letters, but only if they could be taken for each other.
#[test]
fn places_get_letters_when_they_need_them() {
    let near = json!(["at", "c", "cell"]);
    let larger = |a: &str, b: &str| json!([">", digit(a), digit(b)]);
    assert_eq!(
        each_cell(&json!(["all", "d", near, larger("c", "d")])),
        "For every cell A, for every cell B next to cell A, the digit of cell A is more than the \
         digit of cell B."
    );
    // The names in the file make no difference.
    assert_eq!(
        say(&json!({
            "each": ["zz", ["every", "cell"]],
            "must": ["all", "c", ["at", "zz", "cell"], larger("zz", "c")],
        })),
        each_cell(&json!(["all", "d", near, larger("c", "d")])),
    );
    let stars = |name: &str| json!(["count", name, ["every", "cell"], ["=", digit(name), 3]]);
    assert_eq!(
        must(&json!(["=", stars("a"), stars("b")])),
        "(The number of cells where the digit of the cell is 3) equals the number of cells where \
         the digit of the cell is 3."
    );
    let where_3 = json!(["where", "x", ["every", "cell"], ["=", digit("x"), 3]]);
    assert_eq!(
        must(&json!(["all", "y", where_3, larger("y", "y")])),
        "For every cell where the digit of the cell is 3, the digit of the cell is more than the \
         digit of the cell."
    );
}

/// An empty cell has no number, and then `=` and `!=` are both false.
#[test]
fn the_opposite_is_only_shortened_when_it_is_the_same() {
    let not = |tree: Value| each_cell(&json!(["not", tree]));
    let guess = json!(["value", "guess", "c"]);
    assert_eq!(
        not(json!(["=", digit("c"), 3])),
        "For every cell, the digit of the cell is not 3."
    );
    assert_eq!(
        not(json!(["=", guess, 3])),
        "For every cell, it is not so that the guess of the cell is 3."
    );
    assert_eq!(
        not(json!(["<", digit("c"), ["value", "total"]])),
        "For every cell, it is not so that the digit of the cell is less than the total."
    );
    assert_eq!(not(star("c")), "No cell has star.");
    assert_eq!(
        not(json!(["or", star("c"), ["has", "clue", "c"]])),
        "For every cell, the cell has no star, and the cell has no clue."
    );
    assert_eq!(
        not(json!(["and", ["=", guess, 3], star("c")])),
        "For every cell, it is not so that (the guess of the cell is 3, and the cell has star)."
    );
}

#[test]
fn areas_are_explained() {
    for (areas, text) in [
        (
            json!({ "walls": "line" }),
            "Neighbours without a line between them are in the same room.",
        ),
        (
            json!({ "same": ["c", digit("c")] }),
            "Neighbours with the same digit are in the same room.",
        ),
        (
            json!({ "same": ["c", star("c")] }),
            "Neighbours are in the same room if this is the same for both: whether the cell has \
             star.",
        ),
        (
            json!({ "join": ["s", ["value", "line", "s"]] }),
            "Neighbours are in the same room if the side between them has line.",
        ),
        (
            json!({ "of": ["c", star("c")] }),
            "Only cells with star are in rooms. Neighbours are in the same room.",
        ),
        (json!({}), "Neighbours ___ are in the same room."),
    ] {
        let file = board(&json!({ "areas": { "room": areas } }));
        let read = Sentences::read(&file.to_string()).unwrap();
        assert_eq!(read.areas, [("room".to_owned(), text.to_owned())]);
    }
}

#[test]
fn an_unfinished_rule_has_gaps() {
    for (rule, text) in [
        (json!({}), "___."),
        (json!(null), "___."),
        (json!({ "must": ["=", null, 3] }), "___ is 3."),
        (
            json!({ "each": [null, null], "must": ["=", ["sum", "x", null, ["value", "digit", "x"]], null] }),
            "For every ___, the sum of the digits of ___ equals ___.",
        ),
        (
            json!({ "each": ["c", ["every", "cell"]], "must": ["count", "x"] }),
            "For every cell, ___.",
        ),
        (
            json!({ "each": ["c", ["every", "cell"]], "must": ["=", ["value", "digit", "d"], ["nonsense"]] }),
            "For every cell, the digit of ___ equals ___.",
        ),
    ] {
        assert_eq!(say(&rule), text);
    }
    let error = Sentences::read("{\"version\": 1}").unwrap_err();
    assert_eq!(error.text, "The puzzle has no grid.");
}
#[test]
fn rules_can_speak_about_each_other() {
    let file = board(&json!({ "rules": [
        { "name": "goal", "claim": true, "each": ["g", ["given", "cage"]], "must": ["=", ["value", "goal", "g"], 3] },
        { "must": ["=", 1, ["count", "x", ["about", "goal"], ["not", ["holds", "goal", "x"]]]] },
        // These two ask about each other.
        { "name": "a", "each": ["x", ["about", "b"]], "must": ["holds", "b", "x"] },
        { "name": "b", "each": ["x", ["about", "a"]], "must": ["holds", "a", "x"] },
    ] }));
    let read = Sentences::read(&file.to_string()).unwrap();
    let said: Vec<_> = read.rules.iter().map(ToString::to_string).collect();
    assert_eq!(
        said,
        [
            "For every cage, the goal written on the cage is 3.",
            "There is exactly 1 cage that 'goal' is about where 'goal' does not hold for the cage.",
            "For every place that 'b' is about, 'b' holds for the place.",
            "For every place that 'a' is about, 'a' holds for the place.",
        ]
    );
}
/// Longer than any rule that can be read.
#[test]
fn a_rule_that_is_far_too_deep_ends_in_a_gap() {
    let mut tree = json!(true);
    for _ in 0..100 {
        tree = json!(["not", tree]);
    }
    assert!(must(&tree).contains("___"));
}
