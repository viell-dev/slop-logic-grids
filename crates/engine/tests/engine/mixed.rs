//! Pieces put together in ways that hardly any puzzle does. Every way to fill in a small board is
//! judged twice, by trying and by the conditions.
use super::{agree, puzzle};
use serde_json::{Value, json};
use std::collections::BTreeSet;

fn cells() -> Value {
    json!(["every", "cell"])
}
fn area(cell: &Value) -> Value {
    json!(["area", "area", cell])
}
/// Areas between the walls that the player draws.
fn walls(grid: (&str, i32, i32), layer: &Value, rules: &Value) -> usize {
    let rest = json!({
        "layers": { "wall": { "on": "inner side" }, "own": layer },
        "marks": { "dot": { "on": "side", "at": ["e:0,0,N"] } },
        "areas": { "area": { "walls": "wall" } },
        "rules": rules,
    });
    agree(&puzzle(grid, &rest))
}

#[test]
fn cells_in_one_area_and_other_things_at_once() {
    let first = json!(["first", cells()]);
    let second = json!(["first", ["after", first, cells()]]);
    let last = json!(["last", cells()]);
    let near = |a: &Value, b: &Value| json!(["in", b, area(a)]);
    let parts = [
        json!(["value", "own", ["first", ["given", "dot"]]]),
        near(&first, &last),
        near(&first, &first),
        near(&first, &second),
        near(&last, &second),
    ];
    let either_way = |part: &Value| [part.clone(), json!(["not", part])];
    let mut counts = BTreeSet::new();
    for (k, a) in parts.iter().enumerate() {
        for b in &parts[..k] {
            for a in either_way(a) {
                for b in either_way(b) {
                    for piece in ["and", "or", "if", "="] {
                        let rules = json!([{ "must": [piece, a, b] }]);
                        let yes_or_no = json!({ "on": { "given": "dot" } });
                        counts.insert(walls(("square", 2, 2), &yes_or_no, &rules));
                    }
                }
            }
        }
    }
    assert!(counts.len() > 10, "{counts:?}");
}
#[test]
fn a_wall_never_ends_inside_of_an_area() {
    // A single wall between four cells is the only thing that can go wrong, in four ways.
    let yes_or_no = json!({ "on": { "given": "dot" } });
    assert_eq!(walls(("square", 2, 2), &yes_or_no, &json!([])), 2 * 12);
}
#[test]
fn numbers_below_zero_add_up_over_an_area() {
    let sum = json!(["sum", "x", area(&json!("c")), ["value", "own", "x"]]);
    let mut counts = BTreeSet::new();
    for values in [[-2, -1], [-2, 0], [-1, 2], [0, 1], [1, 2]] {
        for (compare, to) in [("=", -3), ("<=", -2), (">", 1), ("!=", 1)] {
            let rules = json!([{ "each": ["c", cells()], "must": [compare, sum, to] }]);
            let numbers = json!({ "on": "cell", "values": values });
            counts.insert(walls(("square", 3, 1), &numbers, &rules));
        }
    }
    assert!(counts.len() > 5, "{counts:?}");
}

/// Four cells in a row, and some of them can stay empty.
fn row(rule: &Value) -> usize {
    let rest = json!({
        "layers": {
            "number": { "on": "cell", "from": 1, "to": 3, "empty": true },
        },
        "rules": [{ "must": rule }],
    });
    agree(&puzzle(("square", 4, 1), &rest))
}
#[test]
fn a_number_that_is_one_or_another() {
    let own = |cell: &str| json!(["value", "number", [cell, cells()]]);
    let after = json!(["+", own("last"), 1]);
    let is_one = json!(["=", 1, own("first")]);
    for (then, other, ways) in [
        // The first cell is a 1 and the last a 2, or it is anything else and the last a 1.
        (own("last"), after.clone(), 1 + 3),
        (after, own("last"), 1 + 3),
    ] {
        // The cells between them hold one of three numbers, or none.
        let rule = json!(["=", 2, ["either", is_one, then, other]]);
        assert_eq!(row(&rule), ways * 16, "{rule}");
    }
}

#[test]
fn two_limits_for_the_same_difference() {
    let [first, last] = ["first", "last"].map(|cell| json!(["value", "number", [cell, cells()]]));
    let ahead = json!(["<", ["+", first, 1], last]);
    let rule = json!(["and", ["<=", first, last], ["not", ahead]]);
    // The last number is the same or one more, and the two cells between them hold anything.
    assert_eq!(row(&rule), 5 * 16);
}
#[test]
fn the_least_and_the_most_of_printed_numbers() {
    for (which, value) in [("least", 1), ("most", 3)] {
        let printed = json!([which, "x", ["given", "clue"], ["value", "clue", "x"]]);
        let rest = json!({
            "layers": { "number": { "on": "cell", "from": 1, "to": 3 } },
            "marks": { "clue": { "on": "cell", "at": { "f:0,0": 2, "f:1,0": value, "f:0,1": 2 } } },
            "rules": [{ "must": ["=", printed, ["value", "number", ["first", cells()]]] }],
            "known": { "number": { "f:0,0": value } },
        });
        assert_eq!(agree(&puzzle(("square", 2, 2), &rest)), 27, "{which}");
    }
}

#[test]
fn numbers_that_are_all_different() {
    let own = json!(["value", "number", "c"]);
    let position = json!(["position", "c", cells()]);
    let numbers = [
        own.clone(),
        // The solver looks at every value of a few, but not of many.
        json!(["*", 100, own]),
        // As the diagonals of queens.
        json!(["+", own, position]),
        json!(["-", own, position]),
        json!(["either", ["=", position, 1], 2, own]),
    ];
    let filled = json!(["where", "c", cells(), ["has", "number", "c"]]);
    let halves = json!(["where", "c", cells(), ["<=", position, 2]]);
    let mut counts = BTreeSet::new();
    for number in &numbers {
        for places in [&cells(), &filled, &halves] {
            counts.insert(row(&json!(["distinct", "c", places, number])));
            for many in [2, 3] {
                let different = json!(["different", "c", places, number]);
                counts.insert(row(&json!(["=", many, different])));
            }
        }
    }
    assert!(counts.len() > 10, "{counts:?}");
}
