//! Order, sight, paths and shapes. All numbers of answers were counted by hand, and trying every
//! answer has to give the same.
use super::{count, puzzle};
use serde_json::{Value, json};

fn cells() -> Value {
    json!(["every", "cell"])
}
fn digit(of: &str) -> Value {
    json!(["value", "digit", of])
}

/// The clues of one line: its cells, and the length and the tile of each run in order.
type Clues<'a> = (&'a [&'a str], &'a [(i32, i32)]);

/// How many ways there are to lay tiles from 1 to `tiles`. Runs of different tiles can touch.
fn runs(wide: i32, high: i32, tiles: i32, lines: &[Clues]) -> usize {
    let tile = |of: Value| json!(["value", "tile", of]);
    let line = json!(["at", "k", "cell"]);
    let before = json!(["last", ["before", "s", line]]);
    // The first cells of all runs in a line. An empty cell holds 0.
    let begins = json!([
        "and",
        ["!=", tile("s".into()), 0],
        ["not", ["=", tile("s".into()), tile(before)]]
    ]);
    let starts = json!(["where", "s", line, begins]);
    let same = json!(["=", tile("z".into()), tile("x".into())]);
    let long = json!([
        "+",
        1,
        ["count", "y", ["while", "z", ["after", "x", line], same]]
    ]);
    let run = json!([
        "and",
        ["=", ["position", "x", starts], ["value", "nth", "k"]],
        ["=", tile("x".into()), ["value", "tile of run", "k"]],
        ["=", ["value", "long", "k"], long]
    ]);
    let (mut run_clues, mut line_clues) = (vec![], vec![]);
    for (cells, list) in lines {
        for (k, (long, tile)) in list.iter().enumerate() {
            run_clues
                .push(json!({ "cells": cells, "nth": k + 1, "long": long, "tile of run": tile }));
        }
        line_clues.push(json!({ "cells": cells, "runs": list.len() }));
    }
    let rest = json!({
        "layers": { "tile": { "on": "cell", "from": 0, "to": tiles } },
        "sets": { "run": run_clues, "line": line_clues },
        "rules": [
            { "each": ["k", ["given", "run"]], "must": ["some", "x", starts, run] },
            { "each": ["k", ["given", "line"]], "must": ["=", ["count", "x", starts], ["value", "runs", "k"]] },
        ],
    });
    count(&puzzle(("square", wide, high), &rest))
}
#[test]
fn runs_tell_apart_tiles_with_the_same_inks() {
    // Solid white is 1, and 2 and 3 are the same two inks split along either diagonal. The answer is
    // 1 . 1 over 2 3 .
    let rows: [Clues; 2] = [
        (&["f:0,0", "f:1,0", "f:2,0"], &[(1, 1), (1, 1)]),
        (&["f:0,1", "f:1,1", "f:2,1"], &[(1, 2), (1, 3)]),
    ];
    let with_columns = |left, middle| {
        let [first, second] = rows;
        let left = [(1, 1), (1, left)];
        let middle = [(1, middle)];
        let columns: [Clues; 3] = [
            (&["f:0,0", "f:0,1"], &left),
            (&["f:1,0", "f:1,1"], &middle),
            (&["f:2,0", "f:2,1"], &[(1, 1)]),
        ];
        let [a, b, c] = columns;
        runs(3, 2, 3, &[first, second, a, b, c])
    };
    assert_eq!(runs(3, 2, 3, &rows), 3);
    assert_eq!(with_columns(2, 3), 1);
    assert_eq!(with_columns(3, 2), 0);
}
#[test]
fn equal_runs_stay_apart_and_others_can_touch() {
    let names = ["f:0,0", "f:1,0", "f:2,0", "f:3,0", "f:4,0"];
    let row = |wide: i32, tiles, list: &[(i32, i32)]| {
        let cells = &names[..usize::try_from(wide).unwrap()];
        runs(wide, 1, tiles, &[(cells, list)])
    };
    // Three cells and the gap between them leave one cell that can go to three places.
    assert_eq!(row(5, 1, &[(2, 1), (1, 1)]), 3);
    assert_eq!(row(4, 2, &[(2, 1), (1, 2)]), 3);
    assert_eq!(row(4, 2, &[(2, 1), (2, 2)]), 1);
    assert_eq!(row(4, 1, &[(2, 1), (2, 1)]), 0);
}

#[test]
fn higher_numbers_are_seen_over_lower_ones() {
    // Of the 24 orders of 1 to 4, these many have one, two, three and four numbers that are higher
    // than all before.
    let lower = json!([
        "all",
        "w",
        ["before", "x", cells()],
        ["<", digit("w"), digit("x")]
    ]);
    let orders = |seen: i32| {
        let rest = json!({
            "layers": { "digit": { "on": "cell", "from": 1, "to": 4 } },
            "rules": [
                { "must": ["distinct", "c", cells(), digit("c")] },
                { "must": ["=", seen, ["count", "x", cells(), lower]] },
            ],
        });
        count(&puzzle(("square", 4, 1), &rest))
    };
    assert_eq!([1, 2, 3, 4].map(orders), [6, 11, 6, 1]);
}

/// A path that starts in the first of four cells. From there three cells can follow in either way
/// around, and it can end early.
fn path(known: &Value, rule: &Value) -> usize {
    let links = |of: Value| json!(["count", "s", ["at", of, "side"], ["value", "line", "s"]]);
    let line = json!(["value", "line", "s"]);
    let rest = json!({
        "layers": { "line": { "on": "inner side" }, "digit": { "on": "cell", "from": 0, "to": 4 } },
        "marks": {
            "start": { "on": "cell", "at": ["f:0,0"] },
            "region": { "on": "cell", "at": { "f:0,0": 1, "f:1,0": 1, "f:0,1": 2, "f:1,1": 2 } },
        },
        "known": { "digit": known },
        "rules": [
            { "must": ["=", 1, links(json!(["first", ["given", "start"]]))] },
            { "each": ["c", cells()], "must": ["<=", links("c".into()), 2] },
            { "must": ["=", 2, ["count", "c", cells(), ["=", 1, links("c".into())]]] },
            { "must": ["connected", "s", ["every", "inner side"], line, "at a cell"] },
            rule,
        ],
    });
    count(&puzzle(("square", 2, 2), &rest))
}
#[test]
fn a_path_has_an_order() {
    let on_path = json!(["some", "s", ["at", "c", "side"], ["value", "line", "s"]]);
    let linked = |a: &str, b: &str| {
        json!([
            "some",
            "s",
            ["at", a, "side"],
            [
                "and",
                ["value", "line", "s"],
                ["in", b, ["at", "s", "cell"]]
            ]
        ])
    };
    let far = |to: &str| json!(["steps", "a", "b", ["given", "start"], linked("a", "b"), to]);
    let position = json!(["either", on_path, ["+", far("c"), 1], 0]);
    let numbered = json!({ "each": ["c", cells()], "must": ["=", digit("c"), position] });
    assert_eq!(path(&json!({}), &numbered), 6);

    // Another number is carried along, and starts anew in every region.
    let closer = json!(["and", linked("p", "c"), ["<", far("p"), far("c")]]);
    let region = |of: &str| json!(["value", "region", of]);
    let same = json!(["either", ["=", region("q"), region("c")], digit("q"), 0]);
    let one_more = json!([
        "+",
        1,
        [
            "sum",
            "q",
            ["where", "p", ["at", "c", "cell"], closer],
            same
        ]
    ]);
    let carried = json!(["either", on_path, one_more, 0]);
    let carries = json!({ "each": ["c", cells()], "must": ["=", digit("c"), carried] });
    assert_eq!(path(&json!({}), &carries), 6);
    let mut known = json!({ "f:0,0": 1, "f:1,0": 2, "f:1,1": 1, "f:0,1": 2 });
    assert_eq!(path(&known, &carries), 1);
    known["f:1,1"] = 3.into();
    assert_eq!(path(&known, &carries), 0);
}

/// Areas between walls that the player draws.
fn divisions(grid: (&str, i32, i32), marks: &Value, rules: &Value) -> usize {
    let rest = json!({
        "layers": { "wall": { "on": "inner side" } },
        "areas": { "area": { "walls": "wall" } },
        "marks": marks,
        "rules": rules,
    });
    count(&puzzle(grid, &rest))
}
#[test]
fn all_areas_can_have_the_same_shape() {
    // Two by two squares stay whole, or fall into two halves in two ways, or into four cells. Three
    // by two have three ways to make dominoes, and three to make halves of three cells. Two of those
    // halves are turned around.
    for (grid, moved, turned) in [
        (("square", 2, 2), 4, 4),
        (("square", 3, 2), 4, 8),
        // The triangle in the middle points the other way.
        (("triangle", 2, 2), 1, 2),
    ] {
        let ways = ["moved", "turned", "turned or flipped"].map(|how| {
            let same = json!(["same shape", ["at", "a", "cell"], ["at", "b", "cell"], how]);
            let areas = json!(["areas", "area"]);
            let rule = json!({ "each": ["a", areas], "must": ["all", "b", areas, same] });
            divisions(grid, &json!({}), &json!([rule]))
        });
        assert_eq!(ways, [moved, turned, turned], "{grid:?}");
    }
}
/// Every area has one star, and looks the same when it is turned by half around it. A star can lie
/// between two cells.
#[test]
fn an_area_can_look_the_same_when_turned() {
    let stars = |wide, high, on_cells: &[&str], on_sides: &[&str]| {
        let home = json!(["first", ["at", "p", "cell"]]);
        let area = |of: Value| json!(["area", "area", of]);
        let turned = |of: Value| {
            json!([
                "all",
                "x",
                area(of.clone()),
                ["in", ["opposite", "x", "p"], area(of)]
            ])
        };
        let inside = json!(["count", "x", area("c".into()), ["has", "star", "x"]]);
        let between = json!([
            "count",
            "p",
            ["given", "star between"],
            ["in", home, area("c".into())]
        ]);
        let marks = json!({
            "star": { "on": "cell", "at": on_cells },
            "star between": { "on": "side", "at": on_sides },
        });
        let rules = json!([
            { "each": ["c", cells()], "must": ["=", 1, ["+", inside, between]] },
            { "each": ["p", ["given", "star"]], "must": turned("p".into()) },
            { "each": ["p", ["given", "star between"]], "must": turned(home) },
        ]);
        divisions(("square", wide, high), &marks, &rules)
    };
    assert_eq!(stars(5, 1, &["f:1,0"], &["e:4,0,W"]), 1);
    assert_eq!(stars(5, 1, &["f:1,0"], &["e:3,0,W"]), 0);
    assert_eq!(stars(3, 3, &["f:1,1"], &[]), 1);
    assert_eq!(stars(3, 3, &["f:0,0", "f:1,1", "f:2,2"], &[]), 1);
    assert_eq!(stars(3, 3, &["f:0,0", "f:1,1"], &[]), 0);
}
