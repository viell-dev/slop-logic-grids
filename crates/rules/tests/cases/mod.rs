//! What each piece gives on one filled-in board. Every sentence here was worked out by hand from this
//! picture, not by the engine.
//!
//! ```text
//! digit     shade
//! 1 2 2     # . #
//! 3 . 1     # . .
//! ```
//!
//! The digit of the middle cell below is missing. A dot lies between the two upper cells on the left,
//! and one between the two on the right. A clue 3 is printed in the first cell, and a clue 0 in the
//! last. The clue shows an L of three cells, and the dot four in a row. A fence runs between the two rows. The shades make three patches, the dots join the upper
//! row into one string, and four plots have a digit each.
use logic_grids_rules::{Answer, Entry, Puzzle, Spot};
use serde_json::{Value, json};

/// The board without rules.
pub fn board() -> Value {
    json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 2 },
        "layers": {
            "digit": { "on": "cell", "from": 0, "to": 3, "empty": true },
            "shade": { "on": "cell" },
            "fence": { "on": "inner side" },
            "total": { "on": "puzzle", "from": 0, "to": 20 },
        },
        "marks": {
            "dot": { "on": "side", "at": ["e:1,0,W", "e:2,0,W"], "shape": [[0, 0, 3]] },
            "clue": {
                "on": "cell",
                "at": { "f:0,0": 3, "f:2,1": 0 },
                "shape": [[5, 5, 6], [6, 5, 5]],
            },
        },
        "areas": {
            "patch": { "same": ["c", ["value", "shade", "c"]] },
            "string": { "join": ["s", ["has", "dot", "s"]] },
            "yard": { "walls": "fence" },
            "plot": { "same": ["c", digit("c")], "of": ["c", ["has", "digit", "c"]] },
        },
        "sets": {
            "cage": [
                { "cells": ["f:0,0", "f:1,0"], "sum": 3 },
                { "cells": ["f:2,0", "f:1,1"], "sum": 5 },
            ],
            "ring": [{ "cells": ["f:0,0", "f:1,0", "f:0,0"] }],
            "arrow": [{ "cells": ["f:0,1"], "directions": ["right"] }],
        },
    })
}

/// What stands on the board. The layers come in the order of the file.
pub fn answer(puzzle: &Puzzle) -> Answer {
    let sides = ["e:0,1,N", "e:1,1,N", "e:2,1,N"];
    let sides = sides.map(|name| puzzle.grid().find(Spot::Side, name).unwrap());
    let digits = [Some(1), Some(2), Some(2), Some(3), None, Some(1)];
    let shades = [true, false, true, true, false, false];
    let fences = puzzle.layers()[2].lies.iter().enumerate();
    let fences = fences.map(|(k, lies)| lies.then_some(Entry::Truth(sides.contains(&k))));
    Answer(vec![
        digits
            .iter()
            .map(|digit| digit.map(Entry::Number))
            .collect(),
        shades
            .iter()
            .map(|&shade| Some(Entry::Truth(shade)))
            .collect(),
        fences.collect(),
        vec![Some(Entry::Number(9))],
    ])
}

pub fn cells() -> Value {
    json!(["every", "cell"])
}
pub fn first() -> Value {
    json!(["first", cells()])
}
pub fn last() -> Value {
    json!(["last", cells()])
}
pub fn digits() -> Value {
    json!(["where", "w", cells(), ["has", "digit", "w"]])
}
fn without() -> Value {
    json!(["where", "w", cells(), ["not", ["has", "digit", "w"]]])
}
pub fn digit(of: impl Into<Value>) -> Value {
    json!(["value", "digit", of.into()])
}
fn shaded(of: impl Into<Value>) -> Value {
    json!(["value", "shade", of.into()])
}
fn size(area: &str) -> Value {
    json!(["count", "x", ["at", area, "cell"]])
}
/// The rows with so many shaded cells.
fn row(shades: i32) -> Value {
    json!([
        "where",
        "l",
        ["lines", "row"],
        [
            "=",
            ["count", "x", ["at", "l", "cell"], shaded("x")],
            shades
        ]
    ])
}
fn look(from: impl Into<Value>, way: &str) -> Value {
    look_for(from, way, "cell")
}
fn look_for(from: impl Into<Value>, way: &str, kind: &str) -> Value {
    json!(["ray", from.into(), ["direction", way], kind])
}
fn reach(from: impl Into<Value>, step: impl Into<Value>) -> Value {
    json!(["reach", "a", "b", from.into(), step.into()])
}
fn reach_by(from: impl Into<Value>, step: impl Into<Value>, how: &str) -> Value {
    json!(["reach", "a", "b", from.into(), step.into(), how])
}
pub fn steps(from: impl Into<Value>, step: impl Into<Value>, to: impl Into<Value>) -> Value {
    json!(["steps", "a", "b", from.into(), step.into(), to.into()])
}
fn steps_by(
    from: impl Into<Value>,
    step: impl Into<Value>,
    to: impl Into<Value>,
    how: &str,
) -> Value {
    json!(["steps", "a", "b", from.into(), step.into(), to.into(), how])
}
/// The two cells at every dot lie in the same yard.
fn alike() -> Value {
    let yard = json!(["area", "yard", ["last", ["at", "s", "cell"]]]);
    json!([
        "all",
        "s",
        ["given", "dot"],
        ["in", ["first", ["at", "s", "cell"]], yard]
    ])
}
/// An L of four cells, and its mirror image.
fn letter() -> Value {
    json!([
        "where",
        "w",
        cells(),
        ["or", shaded("w"), ["=", digit("w"), 2]]
    ])
}
fn mirrored() -> Value {
    json!(["where", "w", cells(), ["<", digit("w"), 3]])
}

/// What a piece gives, if that is a number.
#[rustfmt::skip]
#[expect(clippy::too_many_lines, reason = "it is a list")]
pub fn numbers() -> Vec<(Value, i32)> {
    vec![
        (json!(["value", "total"]), 9),
        (json!(["count", "c", cells()]), 6),
        (json!(["count", "c", cells(), ["value", "shade", "c"]]), 3),
        (json!(["count", "s", ["every", "side"]]), 17),
        (json!(["count", "s", ["every", "inner side"]]), 7),
        (json!(["count", "v", ["every", "corner"]]), 12),
        (json!(["count", "v", ["every", "inner corner"]]), 2),
        (json!(["count", "d", ["every", "direction"]]), 4),
        (json!(["count", "l", ["lines", "row"]]), 2),
        (json!(["count", "l", ["lines", "any"]]), 5),
        (json!(["count", "s", ["given", "dot"]]), 2),
        (json!(["count", "c", ["given", "clue"]]), 2),
        (json!(["count", "g", ["given", "cage"]]), 2),
        (json!(["sum", "c", digits(), digit("c")]), 9),
        (json!(["sum", "c", ["given", "clue"], ["value", "clue", "c"]]), 3),
        (json!(["sum", "g", ["given", "cage"], ["value", "sum", "g"]]), 8),
        (json!(["sum", "c", cells(), ["value", "shade", "c"]]), 3),
        (json!(["sum", "c", ["where", "w", cells(), false], digit("c")]), 0),
        (json!(["least", "c", digits(), digit("c")]), 1),
        (json!(["most", "c", digits(), digit("c")]), 3),
        // Every one of these remainders is the same.
        (json!(["least", "c", cells(), ["rest", 7, 3]]), 1),
        (json!(["most", "c", cells(), ["rest", 7, 3]]), 1),
        (json!(["+", 1, 2, 3]), 6),
        (json!(["+", ["value", "total"]]), 9),
        (json!(["-", 1, 3]), -2),
        (json!(["*", ["value", "total"], -2]), -18),
        (json!(["product", "c", digits(), digit("c")]), 12),
        (json!(["product", "c", ["where", "w", cells(), false], digit("c")]), 1),
        (json!(["different", "c", digits(), digit("c")]), 3),
        (json!(["digits", "c", digits(), digit("c")]), 12231),
        (json!(["digits", "c", ["where", "w", digits(), ["value", "shade", "w"]], digit("c")]), 123),
        (json!(["apart", 3, ["value", "total"]]), 6),
        (json!(["apart", ["value", "total"], 3]), 6),
        (json!(["whole", ["value", "total"], 4]), 2),
        (json!(["rest", ["value", "total"], 4]), 1),
        (json!(["whole", ["value", "total"], 3]), 3),
        (json!(["+", ["rest", ["value", "total"], 4], ["rest", ["value", "total"], 3]]), 1),
        (json!(["whole", -1, 4]), -1),
        (json!(["rest", -1, 4]), 3),
        (json!(["either", false, 1, 2]), 2),
        (json!(["sum", "c", cells(), ["either", ["value", "shade", "c"], 10, 1]]), 33),
        (json!(["value", "clue", ["first", cells()]]), 3),
        (json!(["value", "clue", ["last", ["given", "clue"]]]), 0),
        (json!(["sum", "c", ["given", "clue"], ["position", "c", cells()]]), 7),
        // The 3 is the fourth digit in reading order, and the third shaded cell.
        (json!(["sum", "c", ["where", "w", cells(), ["=", digit("w"), 3]], ["position", "c", digits()]]), 4),
        (json!(["sum", "c", ["where", "w", cells(), ["=", digit("w"), 3]], ["position", "c", ["where", "v", cells(), ["value", "shade", "v"]]]]), 3),
        // Of the seven inner sides, one lies between two shaded cells.
        (json!(["count", "s", ["every", "inner side"], ["all", "c", ["at", "s", "cell"], ["value", "shade", "c"]]]), 1),
        // Nine pairs of cells have the same digit. That is worked out once for both clues.
        (json!(["sum", "a", digits(), ["sum", "b", digits(), ["count", "z", ["given", "clue"], ["some", "x", cells(), ["and", ["=", digit("x"), digit("a")], ["=", digit("x"), digit("b")]]]]]]), 18),
        // The first cell touches two others with a side, and one more with its corner.
        (json!(["sum", "c", ["given", "clue"], ["count", "d", ["at", "c", "cell"]]]), 4),
        (json!(["sum", "c", ["given", "clue"], ["count", "d", ["at", "c", "cell", "by side or corner"]]]), 6),
        (json!(["sum", "c", ["given", "clue"], ["count", "d", ["at", "c", "cell", "only by corner"]]]), 2),
        (json!(["sum", "s", ["given", "dot"], ["count", "v", ["at", "s", "corner"]]]), 4),
        (json!(["sum", "s", ["given", "dot"], ["count", "v", ["at", "s", "inner corner"]]]), 2),
        (json!(["sum", "v", ["every", "corner"], ["count", "c", ["at", "v", "cell"]]]), 24),
        // The lower row has one shaded cell, and its two digits sum to 4.
        (json!(["sum", "r", row(1), ["sum", "c", ["where", "d", ["at", "r", "cell"], ["has", "digit", "d"]], digit("c")]]), 4),
        (json!(["count", "a", ["areas", "patch"]]), 3),
        (json!(["count", "a", ["areas", "string"]]), 4),
        (json!(["count", "a", ["areas", "yard"]]), 2),
        (json!(["count", "a", ["areas", "plot"]]), 4),
        (json!(["sum", "a", ["areas", "patch"], ["*", size("a"), size("a")]]), 14),
        (json!(["most", "a", ["areas", "yard"], ["sum", "c", ["where", "w", ["at", "a", "cell"], ["has", "digit", "w"]], digit("c")]]), 5),
        (json!(["least", "a", ["areas", "plot"], ["sum", "c", ["at", "a", "cell"], digit("c")]]), 1),
        // The first cell lies in a patch of two cells, and the last one in a patch of three.
        (json!(["sum", "c", ["given", "clue"], ["count", "x", ["area", "patch", "c"]]]), 5),
        (json!(["sum", "c", ["given", "clue"], ["sum", "x", ["area", "patch", "c"], 2]]), 10),
        (json!(["sum", "c", ["given", "clue"], ["count", "x", ["area", "patch", "c"], ["has", "clue", "x"]]]), 2),
        (json!(["sum", "c", ["given", "clue"], ["count", "x", ["area", "patch", "c"], ["=", digit("x"), 1]]]), 2),
        (json!(["sum", "c", ["given", "clue"], ["count", "x", cells(), ["not", ["in", "x", ["area", "patch", "c"]]]]]), 7),
        (json!(["sum", "a", ["areas", "yard"], ["count", "x", ["at", "a", "cell"], ["has", "clue", "x"]]]), 2),
        (json!(["most", "a", ["areas", "patch"], ["position", "a", ["areas", "patch"]]]), 3),
        (json!(["different", "a", ["areas", "patch"], size("a")]), 3),
        (json!(["different", "a", ["areas", "plot"], ["sum", "c", ["at", "a", "cell"], digit("c")]]), 3),
        // The first cell lies on the ring twice.
        (json!(["sum", "g", ["given", "ring"], ["count", "x", ["at", "g", "cell"], ["in", "x", ["area", "patch", ["first", cells()]]]]]), 2),
        // The cell without a digit lies in no plot.
        (json!(["sum", "c", cells(), ["count", "x", ["area", "plot", "c"]]]), 7),
        (json!(["count", "c", cells(), ["in", "c", ["area", "plot", "c"]]]), 5),
        (json!(["count", "c", cells(), ["some", "x", ["area", "plot", "c"], true]]), 5),
        (json!(["count", "c", cells(), ["some", "x", ["area", "plot", "c"], ["=", digit("x"), 1]]]), 2),
        (json!(["count", "x", reach(json!(["first", cells()]), json!(["and", shaded("a"), shaded("b")]))]), 2),
        // Upwards from both ones: to the 2 and the 3 beside the first, and to the 2 above the last.
        (json!(["count", "x", reach(json!(["given", "clue"]), json!(["<", digit("a"), digit("b")]))]), 5),
        (json!(["count", "x", reach(json!(["given", "clue"]), json!([">", digit("a"), digit("b")]))]), 2),
        (json!(["count", "x", reach(json!(["where", "w", cells(), ["=", digit("w"), 1]]), json!(["<", digit("a"), digit("b")]))]), 5),
        // Changing colour at every step, from the first cell.
        (json!(["count", "x", reach(json!(["first", cells()]), json!(["!=", shaded("a"), shaded("b")]))]), 4),
        (json!(["count", "x", reach_by(json!(["first", cells()]), json!(["!=", shaded("a"), shaded("b")]), "by side or corner")]), 6),
        // Both dots lie at the cell between them, but they have no corner in common.
        (json!(["count", "x", reach_by(json!(["first", ["given", "dot"]]), json!(["has", "dot", "b"]), "at a cell")]), 2),
        (json!(["count", "x", reach_by(json!(["first", ["given", "dot"]]), json!(["has", "dot", "b"]), "at a corner")]), 1),
        (json!(["count", "x", reach(json!(["first", ["every", "corner"]]), true)]), 12),
        (json!(["count", "x", reach(json!(["where", "w", cells(), false]), true)]), 0),
        (json!(["count", "x", ["before", last(), cells()]]), 5),
        (json!(["sum", "c", ["given", "clue"], ["count", "x", ["after", "c", cells()]]]), 5),
        (json!(["sum", "x", ["before", last(), digits()], digit("x")]), 8),
        (json!(["count", "x", ["after", first(), ["where", "w", cells(), shaded("w")]]]), 2),
        // The cell without a digit is not in the list.
        (json!(["sum", "m", without(), ["count", "x", ["before", "m", digits()]]]), 0),
        (json!(["count", "x", ["while", "w", cells(), ["<", digit("w"), 3]]]), 3),
        // Among the odd digits 1, 3 and 1, the first two are shaded. What is not in the list does not end it.
        (json!(["count", "x", ["while", "w", ["where", "v", cells(), ["=", 1, ["rest", digit("v"), 2]]], shaded("w")]]), 2),
        (json!(["count", "x", ["while", "w", cells(), ["not", shaded("w")]]]), 0),
        (json!(["sum", "x", look(first(), "right"), digit("x")]), 4),
        (json!(["sum", "d", ["every", "direction"], ["count", "x", ["ray", last(), "d", "cell"]]]), 3),
        (digit(json!(["last", look(last(), "left")])), 3),
        (json!(["count", "s", look_for(first(), "down", "side"), ["value", "fence", "s"]]), 1),
        (json!(["count", "s", look_for(first(), "right", "side"), ["has", "dot", "s"]]), 2),
        (json!(["sum", "k", ["given", "arrow"], ["sum", "d", ["at", "k", "direction"], ["count", "x", ["ray", ["first", ["at", "k", "cell"]], "d", "cell"]]]]), 2),
        // The fence runs straight on at both inner corners, and ends at the rim.
        (json!(["count", "v", ["every", "corner"], ["some", "s", ["at", "v", "side"], ["and", ["value", "fence", "s"], ["value", "fence", ["opposite", "s", "v"]]]]]), 2),
        (steps(first(), true, last()), 3),
        (steps_by(first(), true, last(), "by side or corner"), 2),
        (steps(first(), json!(["!=", shaded("a"), shaded("b")]), last()), 3),
        (steps(first(), true, first()), 0),
        (json!(["sum", "c", cells(), steps(first(), true, "c")]), 9),
        (json!(["sum", "c", cells(), steps(json!(["given", "clue"]), true, "c")]), 4),
        (json!(["sum", "c", cells(), steps(json!(["where", "w", cells(), ["=", digit("w"), 1]]), true, "c")]), 4),
        (steps_by(json!(["first", ["given", "dot"]]), true, json!(["last", ["given", "dot"]]), "at a cell"), 1),
        (steps_by(json!(["first", ["given", "dot"]]), true, json!(["last", ["given", "dot"]]), "at a corner"), 2),
    ]
}

/// What a piece gives, if that is a yes or no.
#[rustfmt::skip]
pub fn truths() -> Vec<(Value, bool)> {
    vec![
        (json!(["=", ["value", "total"], 9]), true),
        (json!(["!=", ["value", "total"], 9]), false),
        (json!(["<", ["value", "total"], 9]), false),
        (json!(["<=", ["value", "total"], 9]), true),
        (json!([">", ["value", "total"], 8]), true),
        (json!([">=", ["value", "total"], 10]), false),
        (json!(["=", true, false]), false),
        (json!(["!=", true, false]), true),
        // Next to a number, a yes counts as 1.
        (json!(["=", true, 1]), true),
        (json!(["=", 2, true]), false),
        (json!(["and", true, true, false]), false),
        (json!(["or", false, false, true]), true),
        (json!(["not", false]), true),
        (json!(["if", false, false]), true),
        (json!(["if", true, false]), false),
        (json!(["if", true, true]), true),
        (json!(["all", "c", cells(), ["or", ["value", "shade", "c"], ["not", ["value", "shade", "c"]]]]), true),
        (json!(["all", "c", cells(), ["has", "digit", "c"]]), false),
        (json!(["some", "c", cells(), ["=", digit("c"), 3]]), true),
        (json!(["some", "c", cells(), ["=", digit("c"), 0]]), false),
        (json!(["all", "c", ["where", "w", cells(), false], false]), true),
        (json!(["some", "c", ["where", "w", cells(), false], true]), false),
        (json!(["distinct", "c", ["where", "w", digits(), ["value", "shade", "w"]], digit("c")]), true),
        (json!(["distinct", "c", digits(), digit("c")]), false),
        // The three shaded cells do not hang together: the one on the right touches no other.
        (json!(["connected", "c", cells(), ["value", "shade", "c"]]), false),
        (json!(["connected", "c", cells(), ["not", ["value", "shade", "c"]]]), true),
        (json!(["in", ["first", cells()], ["given", "clue"]]), true),
        (json!(["all", "g", ["given", "cage"], ["has", "sum", "g"]]), true),
        (json!(["in", ["last", cells()], ["where", "w", cells(), ["value", "shade", "w"]]]), false),
        (json!(["connected", "c", cells(), false]), true),
        (json!(["connected", "c", cells(), [">", digit("c"), 1]]), false),
        (json!(["connected", "c", cells(), [">", digit("c"), 1], "by side or corner"]), true),
        (json!(["connected", "s", ["given", "dot"], true, "at a cell"]), true),
        (json!(["connected", "s", ["given", "dot"], true, "at a corner"]), false),
        (json!(["connected", "s", ["every", "side"], true, "at a corner"]), true),
        // They need not hang together where something else holds instead.
        (json!(["or", shaded(json!(["first", cells()])), ["connected", "c", cells(), shaded("c")]]), true),
        (json!(["or", shaded(json!(["last", cells()])), ["connected", "c", cells(), shaded("c")]]), false),
        (json!(["or", ["and", alike(), shaded(json!(["first", cells()]))], ["and", alike(), shaded(json!(["last", cells()]))]]), true),
        (json!(["in", ["last", cells()], ["area", "string", ["first", cells()]]]), false),
        (json!(["in", ["last", cells()], ["area", "patch", ["last", cells()]]]), true),
        (json!(["all", "a", ["areas", "yard"], ["=", 3, size("a")]]), true),
        (json!(["all", "a", ["areas", "yard"], ["in", "a", ["areas", "yard"]]]), true),
        (json!(["some", "a", ["areas", "patch"], ["and", ["=", 3, size("a")], ["in", ["last", cells()], ["at", "a", "cell"]]]]), true),
        (json!(["some", "a", ["areas", "patch"], ["and", ["=", 2, size("a")], ["in", ["last", cells()], ["at", "a", "cell"]]]]), false),
        (json!(["all", "a", ["areas", "patch"], ["=", 3, size("a")]]), false),
        (json!(["connected", "v", ["every", "inner corner"]]), true),
        (json!(["connected", "c", ["given", "clue"]]), false),
        // Both groups are empty, or only one of them.
        (json!(["same shape", ["where", "w", cells(), false], ["where", "w", cells(), ["=", digit("w"), 0]], "moved"]), true),
        (json!(["same shape", ["where", "w", cells(), ["=", digit("w"), 0]], ["where", "w", cells(), ["=", digit("w"), 0]], "moved"]), true),
        (json!(["same shape", first(), ["where", "w", cells(), ["=", digit("w"), 0]], "moved"]), false),
        // The patch of the first cell stands, and the two cells of the first cage lie.
        (json!(["same shape", ["area", "patch", first()], ["at", ["first", ["given", "cage"]], "cell"], "moved"]), false),
        (json!(["same shape", ["area", "patch", first()], ["at", ["first", ["given", "cage"]], "cell"], "turned"]), true),
        (json!(["same shape", ["at", ["first", ["given", "cage"]], "cell"], ["area", "patch", last()], "turned or flipped"]), false),
        (json!(["same shape", ["area", "yard", first()], ["area", "yard", last()], "moved"]), true),
        (json!(["same shape", ["area", "patch", first()], ["area", "patch", last()], "turned"]), false),
        // An L of four cells, and its mirror image.
        (json!(["same shape", mirrored(), letter(), "turned"]), false),
        (json!(["same shape", mirrored(), letter(), "turned or flipped"]), true),
        (json!(["same shape", letter(), letter(), "moved"]), true),
        // The patch of the last cell is that L, turned. Four cells in a row don't fit on the board.
        (json!(["shape on", ["area", "patch", last()], "clue", "turned"]), true),
        (json!(["shape on", ["area", "patch", last()], "clue", "moved"]), false),
        (json!(["shape on", ["area", "patch", first()], "clue", "turned or flipped"]), false),
        (json!(["shape on", ["where", "w", cells(), false], "clue", "moved"]), false),
        (json!(["shape on", ["where", "w", cells(), ["<", digit("w"), 2]], "dot", "turned"]), false),
        (json!(["in", ["opposite", first(), ["first", look_for(json!(["first", look(first(), "right")]), "down", "side")]], last()]), true),
        (json!(["in", ["opposite", ["first", ["given", "dot"]], ["first", look(first(), "right")]], ["last", ["given", "dot"]]]), true),
        (json!(["in", ["opposite", ["first", ["given", "dot"]], first()], ["every", "inner side"]]), false),
        (json!(["=", steps(first(), json!(["=", shaded("a"), shaded("b")]), last()), 3]), false),
        (json!(["=", steps(first(), json!(["=", shaded("a"), shaded("b")]), last()), steps(first(), json!(["=", shaded("a"), shaded("b")]), last())]), false),
    ]
}

/// A missing number is not a zero. Nothing can be said about it, except that it is not there. The cell
/// without a digit is called `m` here.
#[rustfmt::skip]
pub fn missing() -> Vec<(Value, bool)> {
    vec![
        (json!(["=", digit("m"), 0]), false),
        (json!(["!=", digit("m"), 0]), false),
        (json!(["<", digit("m"), 5]), false),
        (json!([">=", digit("m"), 0]), false),
        (json!(["=", digit("m"), digit("m")]), false),
        (json!(["not", ["=", digit("m"), 0]]), true),
        (json!(["=", ["+", digit("m"), 1], 1]), false),
        (json!(["=", ["*", digit("m"), 0], 0]), false),
        (json!(["=", ["sum", "c", ["at", "m", "cell"], digit("c")], 6]), true),
        (json!(["=", ["value", "clue", "m"], 0]), false),
        (json!(["=", ["position", "m", digits()], 1]), false),
        (json!(["=", ["either", true, digit("m"), 1], 1]), false),
        (json!(["=", ["either", false, digit("m"), 1], 1]), true),
        (json!(["=", ["rest", digit("m"), 1], 0]), false),
        (json!(["=", ["rest", 5, 0], 0]), false),
        (json!(["=", ["digits", "c", ["given", "clue"], 10], 1010]), false),
        (json!(["has", "clue", "m"]), false),
    ]
}
