//! Order, sight, paths and shapes. All numbers of answers were counted by hand, and trying every
//! answer has to give the same.
use super::{agree, count, puzzle, verdict};
use logic_grids_engine::Verdict;
use serde_json::{Value, json};
use std::collections::BTreeSet;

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
    piled_divisions(1, grid, marks, rules)
}
fn piled_divisions(
    levels: i32,
    (kind, wide, high): (&str, i32, i32),
    marks: &Value,
    rules: &Value,
) -> usize {
    let grid = json!({ "kind": kind, "wide": wide, "high": high, "levels": levels });
    let rest = json!({
        "grid": grid,
        "layers": { "wall": { "on": "inner side" } },
        "areas": { "area": { "walls": "wall" } },
        "marks": marks,
        "rules": rules,
    });
    count(&puzzle((kind, wide, high), &rest))
}
#[test]
fn all_areas_can_have_the_same_shape() {
    // Two by two squares stay whole, or fall into two halves in two ways, or into four cells. Three
    // by two have three ways to make dominoes, and three to make halves of three cells. Two of those
    // halves are turned around.
    for (levels, grid, moved, turned) in [
        (1, ("square", 2, 2), 4, 4),
        (1, ("square", 3, 2), 4, 8),
        // The triangle in the middle points the other way.
        (1, ("triangle", 2, 2), 1, 2),
        (1, ("hexagon", 2, 2), 2, 2),
        // Nothing turns over, so that what lay on another level comes to lie beside it.
        (2, ("square", 3, 1), 4, 4),
    ] {
        let ways = ["moved", "turned", "turned or flipped"].map(|how| {
            let same = json!(["same shape", ["at", "a", "cell"], ["at", "b", "cell"], how]);
            let areas = json!(["areas", "area"]);
            let rule = json!({ "each": ["a", areas], "must": ["all", "b", areas, same] });
            piled_divisions(levels, grid, &json!({}), &json!([rule]))
        });
        assert_eq!(ways, [moved, turned, turned], "{levels} {grid:?}");
    }
}
#[test]
fn an_area_can_have_the_shape_on_a_mark() {
    let ways = |grid: (&str, i32, i32), shape: &Value| {
        ["moved", "turned", "turned or flipped"].map(|how| {
            let count = |must: &Value| {
                let rest = json!({
                    "layers": { "wall": { "on": "inner side" } },
                    "areas": { "area": { "walls": "wall" } },
                    "marks": { "tile": { "on": "cell", "at": [], "shape": shape } },
                    "rules": [{ "each": ["a", ["areas", "area"]], "must": must }],
                });
                agree(&puzzle(grid, &rest))
            };
            let is_so = json!(["shape on", ["at", "a", "cell"], "tile", how]);
            [count(&is_so), count(&json!(["not", is_so]))]
        })
    };
    // How many divisions have only areas with the shape, and how many have none of them. For squares,
    // another program has counted them.
    for (grid, shape, expected) in [
        // A domino.
        (
            ("square", 3, 2),
            json!([[7, 7, 8]]),
            [[0, 48], [3, 31], [3, 31]],
        ),
        // An L of three cells, and one of four that is another one when it is turned over.
        (
            ("square", 3, 2),
            json!([[0, 0, 1], [1, 0, 0]]),
            [[0, 68], [2, 52], [2, 52]],
        ),
        (
            ("square", 4, 2),
            json!([[0, 0, 2], [1, 0, 0]]),
            [[0, 444], [1, 433], [2, 410]],
        ),
        // Four in a row need a larger board.
        (("square", 3, 2), json!([[0, 0, 3]]), [[0, 74]; 3]),
        // One triangle that points down, like the one in the middle, or up, like those around it.
        (
            ("triangle", 2, 2),
            json!([[0, 0, 0]]),
            [[0, 7], [1, 1], [1, 1]],
        ),
        (
            ("triangle", 2, 2),
            json!([[0, 1, 1]]),
            [[0, 1], [1, 1], [1, 1]],
        ),
        // Three hexagons at a corner. There are two ways for them to lie.
        (
            ("hexagon", 2, 2),
            json!([[0, 0, 1], [1, 0, 0]]),
            [[1, 4]; 3],
        ),
        (
            ("hexagon", 2, 2),
            json!([[0, 1, 1], [1, 0, 1]]),
            [[0, 5], [1, 4], [1, 4]],
        ),
    ] {
        assert_eq!(ways(grid, &shape), expected, "{grid:?} {shape}");
    }
}
/// Three cells down is not one to the side and three up, also when there are many rows.
#[test]
fn shapes_can_be_told_apart_on_a_high_board() {
    let area = json!(["area", "area", ["first", ["every", "cell"]]]);
    let dotted = json!(["where", "x", area, ["has", "dot", "x"]]);
    let bank = json!(["at", ["first", ["given", "bank"]], "cell"]);
    let ways = |bank_holds: Value| {
        let rest = json!({
            "layers": { "shade": { "on": "cell" } },
            "marks": { "dot": { "on": "cell", "at": ["f:0,0", "f:0,3"] } },
            "sets": { "bank": [{ "cells": bank_holds }] },
            "areas": { "area": { "same": ["c", ["value", "shade", "c"]] } },
            "rules": [{ "must": ["same shape", dotted, bank, "moved"] }],
        });
        agree(&puzzle(("square", 2, 4), &rest))
    };
    assert!(ways(json!(["f:1,0", "f:1,3"])) > 0);
    assert_eq!(ways(json!(["f:0,3", "f:1,0"])), 0);
}

/// An area of one cell isn't the same as none.
#[test]
fn an_area_that_is_not_there_has_no_shape() {
    let own = |cell: &str| json!(["area", "area", [cell, ["every", "cell"]]]);
    let ways = |a: &str, b: &str| {
        let rest = json!({
            "layers": { "shade": { "on": "cell" } },
            "marks": { "dot": { "on": "cell", "at": ["f:0,0"] } },
            // The first cell is always in one, and the last cell may be in none.
            "areas": { "area": { "of": ["c", ["or", ["has", "dot", "c"], ["value", "shade", "c"]]] } },
            "rules": [{ "must": ["same shape", own(a), own(b), "moved"] }],
        });
        agree(&puzzle(("square", 3, 1), &rest))
    };
    // The last cell is in one area with the others or has one of its own, like the first. Whether the
    // first is shaded makes no difference.
    assert_eq!(ways("first", "last"), 4);
    assert_eq!(ways("last", "first"), 4);

    // Here it is printed that the last cell is in none.
    let ways = |how_many: usize| {
        let bank = ["f:0,0", "f:1,0", "f:2,0"][..how_many].iter();
        let fixed = json!(["at", ["first", ["given", "bank"]], "cell"]);
        let rest = json!({
            "layers": { "wall": { "on": "inner side" } },
            "marks": { "dot": { "on": "cell", "at": ["f:0,0"] } },
            "sets": { "bank": [{ "cells": bank.collect::<Vec<_>>() }] },
            "areas": { "area": { "walls": "wall", "of": ["c", ["has", "dot", "c"]] } },
            "rules": [{ "must": ["not", ["same shape", fixed, own("last"), "moved"]] }],
        });
        agree(&puzzle(("square", 3, 1), &rest))
    };
    assert_eq!(ways(1), 4);
    assert_eq!(ways(2), 4);
}

/// The solver compares the shapes of areas itself. So every kind of area comes up here, and only some
/// of its cells may count.
#[test]
fn shapes_can_be_told_apart_by_what_is_known() {
    let alike = |a: Value, b: Value| json!(["same shape", a, b, "turned or flipped"]);
    let own = |cell: &str| json!(["area", "area", [cell, ["every", "cell"]]]);
    let bank = json!(["at", ["first", ["given", "bank"]], "cell"]);
    let dotted = |cell: &str| json!(["where", "x", own(cell), ["has", "dot", "x"]]);
    let nowhere = json!(["where", "x", ["every", "cell"], false]);
    // These are not simply the cells of one area.
    let with = |holds: Value| json!(["where", "x", ["every", "cell"], holds]);
    let has_dot = json!(["has", "dot", "x"]);
    let in_own = json!(["in", "x", own("first")]);
    let in_other = json!(["in", "x", ["area", "other", ["first", ["every", "cell"]]]]);
    let beside = json!(["last", ["at", "x", "cell"]]);
    let mixed = [
        json!(["or", in_own, has_dot]),
        json!(["in", beside, own("first")]),
        json!(["in", "x", ["area", "area", beside]]),
        json!([
            "or",
            ["and", has_dot, in_own],
            ["and", ["not", has_dot], in_other]
        ]),
    ];
    let mixed = mixed.map(|holds| {
        [
            alike(with(holds.clone()), bank.clone()),
            alike(with(holds), own("last")),
        ]
    });
    let rules = [
        alike(own("first"), own("last")),
        json!(["not", alike(own("first"), own("last"))]),
        alike(own("first"), bank.clone()),
        json!(["not", alike(bank.clone(), own("last"))]),
        alike(dotted("first"), bank.clone()),
        alike(dotted("first"), dotted("last")),
        alike(dotted("first"), nowhere.clone()),
        alike(own("last"), nowhere),
        // Only the second of them has all of its cells, or it comes from other areas.
        alike(dotted("first"), own("last")),
        alike(
            own("first"),
            json!(["area", "other", ["last", ["every", "cell"]]]),
        ),
    ];
    let rules: Vec<_> = rules
        .into_iter()
        .chain(mixed.into_iter().flatten())
        .collect();
    let shaded = json!(["value", "shade", "c"]);
    let bare = json!(["not", ["value", "shade", ["first", ["at", "s", "cell"]]]]);
    let mut seen = BTreeSet::new();
    for areas in [
        json!({ "same": ["c", shaded] }),
        json!({ "of": ["c", shaded] }),
        // Two cells can be in one area although the side between them doesn't join them.
        json!({ "join": ["s", bare] }),
    ] {
        for (kind, bank) in [
            ("square", ["f:0,0", "f:0,1", "f:1,1"]),
            ("triangle", ["f:0,2,R", "f:1,2,L", "f:1,2,R"]),
        ] {
            for rule in &rules {
                let rest = json!({
                    "layers": { "shade": { "on": "cell" } },
                    "marks": { "dot": { "on": "cell", "at": bank } },
                    "sets": { "bank": [{ "cells": bank }] },
                    "areas": { "area": areas, "other": { "same": ["c", shaded] } },
                    "rules": [{ "must": rule }],
                });
                seen.insert(agree(&puzzle((kind, 3, 2), &rest)));
            }
        }
    }
    assert!(seen.len() > 10, "{seen:?}");
}
/// The board is far too large to list every way to move one area onto another.
#[test]
fn many_areas_can_be_compared() {
    let alike = json!([
        "same shape",
        ["at", "a", "cell"],
        ["at", "b", "cell"],
        "turned or flipped"
    ]);
    let areas = json!(["areas", "area"]);
    let four =
        json!({ "each": ["a", areas], "must": ["=", 4, ["count", "c", ["at", "a", "cell"]]] });
    let pairs = |must: Value| json!({ "each": ["a", areas], "must": ["all", "b", ["after", "a", areas], must] });
    let answers = |rule: Value| {
        let rest = json!({
            "layers": { "wall": { "on": "inner side" } },
            "areas": { "area": { "walls": "wall" } },
            "rules": [four, rule],
        });
        verdict(&puzzle(("square", 6, 6), &rest))
    };
    // Only squares fill the board alone. There are five shapes of four cells, but nine areas.
    assert!(matches!(answers(pairs(alike.clone())), Verdict::One(_)));
    assert!(matches!(
        answers(pairs(json!(["not", alike]))),
        Verdict::None
    ));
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
