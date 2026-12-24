//! What a rule asks about every area. Every way to fill in a small board is judged by trying, and by
//! the conditions with and without shorter ways to say them.
use super::{agree, puzzle, verdict};
use logic_grids_engine::Verdict;
use serde_json::{Value, json};
use std::collections::BTreeSet;

fn areas() -> Value {
    json!(["areas", "area"])
}
fn cells() -> Value {
    json!(["every", "cell"])
}
/// The cells of an area.
fn of(area: &str) -> Value {
    json!(["at", area, "cell"])
}
/// Areas between the walls that the player draws, on a board with two dots.
fn walls(grid: (&str, i32, i32), rules: &Value) -> usize {
    let dots = if grid.0 == "square" {
        ["f:0,0", "f:1,1"]
    } else {
        ["f:0,1,R", "f:1,1,L"]
    };
    let rest = json!({
        "layers": { "wall": { "on": "inner side" } },
        "marks": { "dot": { "on": "cell", "at": dots } },
        "areas": { "area": { "walls": "wall" } },
        "rules": rules,
    });
    agree(&puzzle(grid, &rest))
}

/// How many of the cells around a corner lie in an area.
fn around_corner() -> Value {
    json!(["count", "x", ["at", "v", "cell"], ["in", "x", of("a")]])
}
/// As many as there are ways to cut a board into rectangles.
#[test]
fn areas_that_are_rectangles() {
    let corners = json!(["every", "corner"]);
    let rule = |must: Value| json!([{ "each": ["a", areas()], "must": must }]);
    let count = around_corner();
    let three = json!(["=", 3, count]);
    let same = [
        json!(["all", "v", corners, ["!=", 3, count]]),
        json!(["not", ["some", "v", corners, three]]),
        json!(["=", 0, ["count", "v", corners, three]]),
    ];
    for must in same {
        assert_eq!(walls(("square", 2, 2), &rule(must.clone())), 8);
        assert_eq!(walls(("square", 3, 2), &rule(must)), 34);
    }
}

#[test]
fn what_is_asked_about_every_area() {
    let dot = |x: &str| json!(["has", "dot", x]);
    let dotted = json!(["some", "x", of("a"), dot("x")]);
    let first = json!(["in", ["first", cells()], of("a")]);
    let corners = json!(["every", "corner"]);
    let full = json!(["=", around_corner(), ["count", "x", ["at", "v", "cell"]]]);
    let parts = [
        dotted.clone(),
        first.clone(),
        json!(["all", "x", of("a"), dot("x")]),
        json!(["<=", ["count", "x", of("a")], 2]),
        json!(["some", "v", corners, full]),
        json!([
            "some",
            "x",
            of("a"),
            ["not", ["in", "x", ["area", "area", ["last", cells()]]]]
        ]),
        json!([
            "all",
            "x",
            of("a"),
            ["all", "y", of("a"), ["or", dot("x"), ["not", dot("y")]]]
        ]),
        json!([
            "all",
            "s",
            ["every", "inner side"],
            [
                "if",
                ["value", "wall", "s"],
                ["some", "x", ["at", "s", "cell"], ["in", "x", of("a")]]
            ]
        ]),
    ];
    let mut counts = BTreeSet::new();
    let mut try_out = |must: &Value| {
        for quantifier in ["all", "some"] {
            for among in [
                areas(),
                json!(["where", "b", areas(), ["some", "x", of("b"), dot("x")]]),
            ] {
                let whole = json!([quantifier, "a", among, must]);
                for grid in [("square", 2, 2), ("triangle", 2, 1)] {
                    counts.insert(walls(grid, &json!([{ "must": whole }])));
                    counts.insert(walls(grid, &json!([{ "must": ["not", whole] }])));
                }
            }
        }
    };
    for (k, one) in parts.iter().enumerate() {
        try_out(one);
        for other in &parts[..k] {
            try_out(&json!(["and", one, ["not", other]]));
            try_out(&json!(["or", other, one]));
            try_out(&json!(["if", one, other]));
        }
    }
    assert!(counts.len() > 8, "{counts:?}");
}

/// An area falls into parts: cells that are all shaded, or all not. So a part never leaves its area,
/// and many questions about its cells have the same answer for each.
#[test]
fn what_is_asked_about_parts_of_areas() {
    let first = json!(["first", cells()]);
    let area = |cell: &Value| json!(["area", "area", cell]);
    let part = |cell: &Value| json!(["area", "part", cell]);
    let parts = json!(["areas", "part"]);
    let x = json!("x");
    let common = json!(["some", "x", of("p"), ["in", "x", of("a")]]);
    let dot = json!(["some", "y", area(&x), ["has", "dot", "y"]]);
    let small = json!(["<=", ["count", "y", area(&x)], 2]);
    let pieces = |among: &Value, how: &str, many: i32| json!({ "each": ["a", among], "must": [how, many, ["count", "p", parts, common]] });
    let mut rules = vec![];
    for many in 0..=3 {
        rules.push(pieces(&areas(), "=", many));
        rules.push(pieces(&areas(), "<", many));
        // As many for a part as for the area that it lies in, which is 1.
        rules.push(pieces(&parts, "=", many));
    }
    for quantifier in ["all", "some"] {
        for says in [&dot, &small, &json!(["and", dot, ["not", small]])] {
            rules.push(json!({ "each": ["p", parts], "must": [quantifier, "x", of("p"), says] }));
        }
        // An area can leave a part, so here the cells differ.
        for says in [
            json!(["in", first, part(&x)]),
            json!(["in", "x", part(&first)]),
        ] {
            rules.push(json!({ "each": ["a", areas()], "must": [quantifier, "x", of("a"), says] }));
            rules.push(json!({ "must": [quantifier, "x", area(&first), ["not", says]] }));
        }
        let next = json!(["last", ["at", "x", "cell"]]);
        for says in [
            json!(["in", "x", part(&json!("c"))]),
            // Which area is asked for differs from cell to cell.
            json!(["in", "x", part(&x)]),
            json!(["in", first, area(&next)]),
        ] {
            let holds = json!([quantifier, "x", area(&first), says]);
            rules.push(json!({ "each": ["c", cells()], "must": holds }));
        }
        let inside = json!([
            quantifier,
            "x",
            part(&first),
            ["in", "x", area(&json!("c"))]
        ]);
        rules.push(json!({ "each": ["c", cells()], "must": inside }));
    }
    let alike = json!([
        "=",
        ["value", "shade", ["first", ["at", "s", "cell"]]],
        ["value", "shade", ["last", ["at", "s", "cell"]]]
    ]);
    let mut counts = BTreeSet::new();
    for grid in [("square", 2, 2), ("triangle", 2, 1)] {
        for shaded in [
            json!({}),
            json!({ "of": ["c", ["or", ["value", "shade", "c"], ["has", "dot", "c"]]] }),
        ] {
            let mut part = shaded.clone();
            part["join"] = json!(["s", ["and", ["not", ["value", "wall", "s"]], alike]]);
            let mut area = shaded;
            area["walls"] = json!("wall");
            for rule in &rules {
                let rest = json!({
                    "layers": { "wall": { "on": "inner side" }, "shade": { "on": "cell" } },
                    "marks": { "dot": { "on": "cell", "at": [if grid.0 == "square" { "f:1,0" } else { "f:0,1,R" }] } },
                    "areas": { "area": area, "part": part },
                    "rules": [rule],
                });
                counts.insert(agree(&puzzle(grid, &rest)));
            }
        }
    }
    assert!(counts.len() > 10, "{counts:?}");
}

/// The solver has a quick condition for one piece, but it can't say that there are several.
#[test]
fn an_area_can_be_kept_in_several_pieces() {
    let shaded = json!(["and", ["in", "x", of("a")], ["value", "shade", "x"]]);
    let whole = json!(["connected", "x", cells(), shaded, "by side"]);
    let mut counts = BTreeSet::new();
    for must in [
        json!(["not", whole]),
        json!([
            "and",
            ["not", whole],
            ["some", "x", of("a"), ["has", "dot", "x"]]
        ]),
        json!(["if", whole, ["=", 1, ["count", "x", of("a")]]]),
        whole.clone(),
    ] {
        for quantifier in ["all", "some"] {
            let rest = json!({
                "layers": { "wall": { "on": "inner side" }, "shade": { "on": "cell" } },
                "marks": { "dot": { "on": "cell", "at": ["f:0,0"] } },
                "areas": { "area": { "walls": "wall" } },
                "rules": [{ "must": [quantifier, "a", areas(), must] }],
            });
            counts.insert(agree(&puzzle(("square", 2, 2), &rest)));
            counts.insert(agree(&puzzle(("square", 3, 1), &rest)));
        }
    }
    assert!(counts.len() > 5, "{counts:?}");
}

/// The first two of three sides never keep cells apart, but the third one does.
#[test]
fn a_part_can_be_larger_than_an_area() {
    let part = json!(["area", "part", ["first", cells()]]);
    let within = json!(["in", "x", ["area", "area", "c"]]);
    let mut counts = BTreeSet::new();
    for around in ["all", "some"] {
        for inside in ["all", "some"] {
            let must = json!([around, "c", cells(), [inside, "x", part, within]]);
            let rest = json!({
                "layers": { "wall": { "on": "inner side" } },
                "marks": { "dot": { "on": "side", "at": ["e:1,0,W", "e:2,0,W"] } },
                "areas": { "area": { "join": ["s", ["has", "dot", "s"]] }, "part": { "walls": "wall" } },
                "rules": [{ "must": must }],
            });
            counts.insert(agree(&puzzle(("square", 4, 1), &rest)));
        }
    }
    assert!(counts.len() > 1, "{counts:?}");
}

/// The first area has one cell, the next one has two, and so on.
#[test]
fn areas_come_in_the_order_of_their_first_cells() {
    let position = json!(["position", "a", areas()]);
    let size = json!(["count", "x", of("a"), true]);
    let rule = json!([{ "each": ["a", areas()], "must": ["=", size, position] }]);
    // Four cells aren't enough for a third area, and six are.
    assert_eq!(walls(("square", 2, 2), &rule), 0);
    assert_eq!(walls(("square", 3, 2), &rule), 1);
}

#[test]
fn a_rule_can_join_two_cells_or_none() {
    let open = json!(["not", ["value", "wall", "s"]]);
    let rest = json!({
        "layers": { "wall": { "on": "inner side" }, "shade": { "on": "cell" } },
        "areas": { "area": { "join": ["s", open] } },
        "rules": [{ "each": ["a", areas()], "must": ["=", 1, ["count", "x", of("a"), ["value", "shade", "x"]]] }],
    });
    assert_eq!(agree(&puzzle(("square", 1, 1), &rest)), 1);
    // Both are shaded with a wall between them, or one is shaded and there is no wall.
    assert_eq!(agree(&puzzle(("square", 2, 1), &rest)), 1 + 2);
}

#[test]
fn a_cell_that_is_left_out_has_no_area() {
    let shaded = json!(["value", "shade", "c"]);
    let own = json!(["in", "x", ["area", "area", "x"]]);
    let without = json!(["count", "x", ["where", "x", cells(), ["not", own]]]);
    let ways = [1, 4, 6, 4, 1];
    for (many, ways) in ways.into_iter().enumerate() {
        let rest = json!({
            "layers": { "shade": { "on": "cell" } },
            "areas": { "area": { "of": ["c", shaded] } },
            "rules": [{ "must": ["=", many, without] }],
        });
        assert_eq!(agree(&puzzle(("square", 2, 2), &rest)), ways);
    }
}

/// Only the areas of these cells can count, so nobody has to look for the others.
#[test]
fn areas_are_counted_where_they_meet() {
    let corner = json!(["first", ["every", "inner corner"]]);
    let around = json!(["some", "x", ["at", corner, "cell"], ["in", "x", of("a")]]);
    let ends = json!([
        "or",
        ["in", ["first", cells()], of("a")],
        ["in", ["last", cells()], of("a")]
    ]);
    let large = json!(["<", 1, ["count", "x", of("a")]]);
    let dotted = json!([
        "where",
        "b",
        areas(),
        ["some", "x", of("b"), ["has", "dot", "x"]]
    ]);
    let mut counts = BTreeSet::new();
    for among in [areas(), dotted] {
        for says in [
            around.clone(),
            ends.clone(),
            json!(["and", around, large]),
            // These also hold for areas far away, or for all.
            json!(["not", ends]),
            large.clone(),
            json!(["or", ends, large]),
        ] {
            for many in 0..=3 {
                let rule = json!({ "must": ["=", many, ["count", "a", among, says]] });
                for grid in [("square", 3, 2), ("triangle", 2, 2)] {
                    counts.insert(walls(grid, &json!([rule])));
                }
            }
        }
    }
    assert!(counts.len() > 15, "{counts:?}");

    // A position isn't about the cells of an area.
    let second = json!(["=", 2, ["position", "a", areas()]]);
    let count = json!(["count", "a", areas(), second]);
    let whole = walls(("square", 2, 2), &json!([{ "must": ["=", 0, count] }]));
    assert_eq!(whole, 1);
}

/// The solver is asked about single places up to some number of them, and adds up over the whole
/// area beyond that.
#[test]
fn few_and_many_places_add_up_alike() {
    let dots: Vec<_> = (0..11).map(|x| format!("f:{x},0")).collect();
    let mut counts = BTreeSet::new();
    for many in [3, 7, 8, 9, 10, 11] {
        for at in ["f:0,0", "f:10,0"] {
            let count = json!(["count", "x", ["area", "area", "c"], ["has", "dot", "x"]]);
            let rest = json!({
                "layers": { "shade": { "on": "cell" } },
                "marks": {
                    "dot": { "on": "cell", "at": dots[..many] },
                    "clue": { "on": "cell", "at": { at: 3 } },
                },
                // A cell that isn't shaded is in no area.
                "areas": { "area": { "of": ["c", ["value", "shade", "c"]] } },
                "rules": [{ "each": ["c", ["given", "clue"]], "must": ["=", ["value", "clue", "c"], count] }],
            });
            counts.insert(agree(&puzzle(("square", 11, 1), &rest)));
        }
    }
    assert!(counts.len() > 3, "{counts:?}");
}

/// The rule about corners asks the same about every area and every corner. It would take very long
/// to ask it about all pairs of them.
#[test]
fn a_large_board_falls_into_rectangles() {
    let board = |own: &[(&str, i32)]| {
        let mut clues = json!({
            "f:3,1": 6, "f:6,1": 15, "f:9,2": 5, "f:3,3": 12, "f:6,3": 9, "f:8,4": 4, "f:0,4": 4,
            "f:9,7": 3, "f:1,7": 6, "f:5,6": 4, "f:6,6": 2, "f:7,6": 4, "f:2,7": 9, "f:8,7": 3,
            "f:6,9": 2, "f:1,9": 2,
        });
        for &(cell, clue) in own {
            clues[cell] = clue.into();
        }
        let around = json!(["!=", 3, around_corner()]);
        let hold = json!(["count", "x", of("a"), ["has", "clue", "x"]]);
        let size = json!(["count", "x", ["area", "area", "c"]]);
        let rest = json!({
            "layers": { "wall": { "on": "inner side" } },
            "marks": { "clue": { "on": "cell", "at": clues } },
            "areas": { "area": { "walls": "wall" } },
            "rules": [
                { "each": ["a", areas()], "must": ["all", "v", ["every", "corner"], around] },
                { "each": ["a", areas()], "must": ["=", 1, hold] },
                { "each": ["c", ["given", "clue"]], "must": ["=", ["value", "clue", "c"], size] },
            ],
        });
        verdict(&puzzle(("square", 10, 10), &rest))
    };
    assert!(matches!(
        board(&[("f:0,0", 8), ("f:9,9", 2)]),
        Verdict::One(_)
    ));
    assert!(matches!(
        board(&[("f:0,0", 7), ("f:9,9", 3)]),
        Verdict::None
    ));
}
