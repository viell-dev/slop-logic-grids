//! What is wrong where an answer breaks a rule, in words.
use super::puzzle;
use super::ready::{board, list, parse};
use logic_grids_engine::json::check;
use serde_json::{Value, json};

/// Four cells in a row. The cage has the first three, and the line goes through all of them. Between
/// the first two there is a dot.
fn told(rule: &Value, answer: &Value) -> Value {
    let cells = ["f:0,0", "f:1,0", "f:2,0", "f:3,0"];
    let rest = json!({
        "layers": {
            "digit": { "on": "cell", "from": 0, "to": 9 },
            "star": { "on": "cell" },
            "paint": { "on": "cell", "names": ["red", "blue"], "empty": true },
        },
        "marks": { "dot": { "on": "side", "at": ["e:1,0,W"] }, "clue": { "on": "cell", "at": { "f:0,0": 2 } } },
        "sets": {
            "cage": [{ "cells": cells[..3], "goal": 10 }],
            "line": [{ "cells": cells }],
        },
        "rules": [rule],
    });
    let layers = answer.as_object().unwrap().iter().map(|(name, all)| {
        let there: serde_json::Map<_, _> = cells
            .iter()
            .zip(list(all))
            .filter(|(_, one)| **one != json!("nothing"))
            .map(|(cell, one)| ((*cell).to_string(), one.clone()))
            .collect();
        (name.clone(), Value::from(there))
    });
    let answer: Value = layers.collect();
    check(
        &puzzle(("square", 4, 1), &rest).to_string(),
        &answer.to_string(),
        &|| false,
    )
}
/// The first reason, and its places.
fn why(rule: &Value, answer: &Value) -> Value {
    let told = told(rule, answer);
    let broken = list(&told["broken"]).find(|one| one["rule"] == 0);
    let broken = broken.unwrap_or_else(|| panic!("{rule} isn't broken: {told}"));
    let first = &broken["why"][0];
    json!([first["text"], first["places"]])
}
fn digits(digits: [i32; 4]) -> Value {
    json!({ "digit": digits })
}
fn stars(stars: [i32; 4]) -> Value {
    let stars = stars.map(|one| one == 1);
    json!({ "digit": [1, 2, 3, 4], "star": stars })
}

#[test]
fn a_ready_made_rule_has_words_for_it() {
    let cage = json!(["given", "cage"]);
    let line = json!(["given", "line"]);
    let given = |name: &str, with: Value| json!({ "use": name, "with": with });
    let add_up = given(
        "add up",
        json!({ "digit": "digit", "group": cage, "sum": "goal" }),
    );
    let in_order = given("in order", json!({ "digit": "digit", "line": line }));
    let differ = given(
        "differ by",
        json!({ "digit": "digit", "dot": "dot", "where": "exactly where" }),
    );
    let often = given(
        "as often as",
        json!({ "digit": "digit", "group": ["lines", "row"] }),
    );
    let alike = |digit: &str| given("no repeats", json!({ "digit": digit, "group": cage }));
    let around = given("count around", json!({ "clue": "clue", "star": "star" }));
    let paints = json!({ "digit": [1, 2, 3, 4], "paint": [1, 2, 1, "nothing"] });
    for (rule, answer, text, places) in [
        (
            &add_up,
            digits([1, 2, 3, 4]),
            "They add up to 6, not 10.",
            json!([]),
        ),
        (
            &in_order,
            digits([1, 3, 2, 4]),
            "3 comes before 2.",
            json!(["f:1,0", "f:2,0"]),
        ),
        (
            &differ,
            digits([1, 3, 5, 7]),
            "They differ by 2, not 1.",
            json!([]),
        ),
        (
            &differ,
            digits([1, 2, 5, 6]),
            "There is no dot, but they differ by 1.",
            json!([]),
        ),
        (
            &often,
            digits([0, 1, 1, 5]),
            "0 is there once, but 1 is there twice.",
            json!([]),
        ),
        (
            &alike("digit"),
            digits([4, 2, 4, 4]),
            "There is more than one 4.",
            json!(["f:0,0", "f:2,0"]),
        ),
        (
            &alike("paint"),
            paints,
            "There is more than one red.",
            json!(["f:0,0", "f:2,0"]),
        ),
        (
            &around,
            stars([0, 1, 0, 0]),
            "There is 1, not 2.",
            json!([]),
        ),
        (
            &around,
            stars([0, 0, 1, 0]),
            "There are 0, not 2.",
            json!([]),
        ),
    ] {
        assert_eq!(why(rule, &answer), json!([text, places]), "{rule}");
    }
}

fn in_cage(must: &Value) -> Value {
    json!({ "each": ["g", ["given", "cage"]], "must": must })
}
fn everywhere(must: &Value) -> Value {
    json!({ "each": ["c", ["every", "cell"]], "must": must })
}

#[test]
fn a_comparison_is_told_with_its_numbers() {
    let sum = json!(["sum", "x", ["at", "g", "cell"], ["value", "digit", "x"]]);
    let first = json!(["value", "digit", ["first", ["at", "g", "cell"]]]);
    let ones = digits([1, 1, 1, 2]);
    for (must, text) in [
        // What the answer can't change comes last.
        (
            json!(["=", ["value", "goal", "g"], sum]),
            "The sum of the digits of the cells in the cage is 3 instead of 10.",
        ),
        (
            json!(["<", 5, sum]),
            "The sum of the digits of the cells in the cage is 3 instead of more than 5.",
        ),
        (
            json!(["!=", sum, 3]),
            "The sum of the digits of the cells in the cage is 3.",
        ),
        (
            json!(["=", first, sum]),
            "The digit of the first cell in the cage is 1, and the sum of the digits of the cells in the cage is 3.",
        ),
    ] {
        assert_eq!(why(&in_cage(&must), &ones), json!([text, []]));
    }
    let count = json!(["count", "x", ["every", "cell"], ["value", "star", "x"]]);
    let two = json!({ "must": [">=", count, 2] });
    let text = "There is 1 instead of at least 2 cells with star.";
    assert_eq!(why(&two, &stars([1, 0, 0, 0])), json!([text, []]));

    let blue = everywhere(&json!(["=", ["value", "paint", "c"], 2]));
    let red = json!({ "digit": [1, 1, 1, 1], "paint": [1, 1, 1, 1] });
    assert_eq!(
        why(&blue, &red)[0],
        "The paint of the cell is red instead of blue."
    );
    assert_eq!(why(&blue, &ones)[0], "The paint of the cell is missing.");
}

#[test]
fn only_the_part_that_fails_is_told() {
    let digit = json!(["value", "digit", "c"]);
    let star = json!(["value", "star", "c"]);
    let two = json!(["=", digit, 2]);
    for (must, answer, text) in [
        (
            json!(["and", [">", digit, 0], ["if", two, star]]),
            [0, 0, 1, 0],
            "The cell has no star.",
        ),
        // Inside of a "not", it is the other way round.
        (
            json!(["not", two]),
            [0, 0, 0, 0],
            "The digit of the cell is 2.",
        ),
        (
            json!(["not", ["and", star, ["<", digit, 5]]]),
            [0, 0, 1, 0],
            "The cell has star, and the digit of the cell is less than 5.",
        ),
        // Two conditions that don't go together.
        (
            json!(["=", star, two]),
            [0, 0, 0, 0],
            "The digit of the cell is 2, but the cell has no star.",
        ),
    ] {
        assert_eq!(why(&everywhere(&must), &stars(answer)), json!([text, []]));
    }
}

#[test]
fn the_places_show_where_it_fails() {
    let within = json!(["at", "g", "cell"]);
    let all = in_cage(&json!(["all", "x", within, ["value", "star", "x"]]));
    let told = why(&all, &stars([1, 1, 0, 0]));
    assert_eq!(told, json!(["The cell has no star.", ["f:2,0"]]));

    let distinct = in_cage(&json!(["distinct", "x", within, ["value", "digit", "x"]]));
    let told = why(&distinct, &digits([1, 1, 1, 2]));
    let text = "1 comes more than once among the digits of the cells in the cage.";
    assert_eq!(told, json!([text, ["f:0,0", "f:1,0", "f:2,0"]]));
}

#[test]
fn there_is_no_reason_that_only_turns_the_whole_rule_round() {
    let must = json!(["connected", "x", ["every", "cell"], ["value", "star", "x"]]);
    let told = told(&json!({ "must": must }), &stars([1, 0, 1, 0]));
    let broken = json!([{ "rule": 0, "places": [] }]);
    assert_eq!(told, json!({ "verdict": "wrong", "broken": broken }));
}

#[test]
fn an_unfinished_answer_only_hears_what_is_certain() {
    let sum = json!(["sum", "x", ["at", "g", "cell"], ["value", "digit", "x"]]);
    let rule = json!({ "each": ["g", ["given", "cage"]], "must": ["and", ["=", sum, 10], ["=", 1, ["value", "digit", ["first", ["at", "g", "cell"]]]]] });
    // The sum could still be right.
    let started = digits([2, 3, 0, 0]);
    let mut open = started.clone();
    open["digit"][2] = json!(null);
    open["digit"][3] = json!(null);
    assert_eq!(
        why(&rule, &started)[0],
        "The sum of the digits of the cells in the cage is 5 instead of 10."
    );
    assert_eq!(
        why(&rule, &open)[0],
        "The digit of the first cell in the cage is 2 instead of 1."
    );
}

#[test]
fn reasons_are_told_for_the_first_places_only() {
    let rule =
        json!({ "each": ["c", ["every", "cell"]], "must": ["=", ["value", "digit", "c"], 1] });
    let rest =
        json!({ "layers": { "digit": { "on": "cell", "from": 1, "to": 2 } }, "rules": [rule] });
    let cells = (0..9).map(|k| (format!("f:{},{}", k % 3, k / 3), json!(2)));
    let answer = json!({ "digit": cells.collect::<Value>() });
    let told = check(
        &puzzle(("square", 3, 3), &rest).to_string(),
        &answer.to_string(),
        &|| false,
    );
    let broken = &told["broken"][0];
    assert_eq!(
        [
            list(&broken["places"]).count(),
            list(&broken["why"]).count()
        ],
        [9, 6]
    );
}

/// Whatever the ready-made rules have words for can be found in them, with all of its blanks.
#[test]
fn no_words_of_a_ready_made_rule_have_a_gap() {
    let ready = parse(include_str!("../../../rules/src/ready.json"));
    let count = |tree: &Value| tree.to_string().matches("\"fails\"").count();
    assert!(
        ready
            .values()
            .map(|rule| count(&rule["must"]))
            .sum::<usize>()
            > 40
    );
    let mut said = 0;
    for (name, examples) in &parse(include_str!("ready.json")) {
        for example in list(examples) {
            let mut file = board(name, example, &example["grids"][0]);
            file["rules"] = json!([file["rules"][0]]);
            for answer in ["{}"] {
                let told = check(&file.to_string(), answer, &|| false);
                for why in list(&told["broken"])
                    .flat_map(|one| list(&one["why"]))
                    .filter(|why| !why.is_null())
                {
                    let text = why["text"].as_str().unwrap();
                    assert!(
                        !text.contains(['{', '}', '_']) && text.ends_with('.'),
                        "{name}: {text}"
                    );
                    said += 1;
                }
            }
        }
    }
    assert!(said > 10, "{said}");
}
