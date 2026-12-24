//! What is wrong with a file, and where.
use logic_grids_rules::{Note, Piece, Problem, Puzzle, Spot};
use serde_json::{Value, json};

fn board() -> Value {
    json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 3 },
        "layers": {
            "digit": { "on": "cell", "from": 1, "to": 3 },
            "shade": { "on": "cell" },
            "wall": { "on": "inner side" },
        },
        "marks": {
            "dot": { "on": "side", "at": ["e:1,0,W"] },
            "clue": { "on": "cell", "at": { "f:0,0": 2 } },
        },
        "sets": { "cage": [{ "cells": ["f:0,0", "f:1,0"], "sum": 3 }] },
        "rules": [],
    })
}
fn problems(change: &Value) -> Vec<Problem> {
    let mut file = board();
    for (name, value) in change.as_object().unwrap() {
        file[name] = value.clone();
    }
    Puzzle::read(&file.to_string()).err().unwrap_or_default()
}
/// The notes on some rules, which are all fine.
fn notes(rules: &Value, change: &Value) -> Vec<Note> {
    let mut file = board();
    file["rules"] = rules.clone();
    for (name, value) in change.as_object().unwrap() {
        file[name] = value.clone();
    }
    Puzzle::read(&file.to_string()).unwrap().notes()
}
fn path(problem: &Problem) -> String {
    let steps: Vec<_> = problem.path.iter().map(ToString::to_string).collect();
    steps.join("/")
}
/// What is said about a single rule, with the way to it.
fn told(rule: &Value) -> Vec<String> {
    let told = |one: &Problem| format!("{}: {}", path(one), one.text);
    problems(&json!({ "rules": [rule] }))
        .iter()
        .map(told)
        .collect()
}
fn must(tree: &Value) -> Vec<String> {
    told(&json!({ "must": tree }))
}

#[test]
fn one_kind_of_place_is_never_taken_for_another() {
    let sides = json!(["s", ["every", "side"]]);
    let cells = json!(["c", ["every", "cell"]]);
    let cages = json!(["g", ["given", "cage"]]);
    for (each, must, text) in [
        (
            &sides,
            json!(["value", "shade", "s"]),
            "must: 'shade' lies on cells, not on a side.",
        ),
        (
            &cells,
            json!(["value", "wall", "c"]),
            "must: 'wall' lies on sides, not on a cell.",
        ),
        (
            &cells,
            json!(["=", 1, ["value", "sum", "c"]]),
            "must/2: 'sum' is written on every cage, not on a cell.",
        ),
        (
            &cages,
            json!(["=", 1, ["value", "total", "g"]]),
            "must/2/1: The puzzle has no layer or mark called 'total', and no item has a number of that name.",
        ),
    ] {
        assert_eq!(told(&json!({ "each": each, "must": must })), [text]);
    }
}
#[test]
fn a_number_is_no_yes_or_no_and_places_are_not_one_place() {
    let number = "This is a number, but a yes or no is needed here.";
    assert_eq!(
        must(&json!(["count", "c", ["every", "cell"]])),
        [format!("must: {number}")]
    );
    assert_eq!(must(&json!(["not", 3])), [format!("must/1: {number}")]);
    let places = "must/2: This is cells, but a place is needed here.";
    assert_eq!(
        must(&json!(["value", "shade", ["every", "cell"]])),
        [places]
    );
    assert_eq!(must(&json!(["<", true, false])).len(), 1);
}
#[test]
fn what_does_not_exist_is_named() {
    for (tree, text) in [
        (
            json!(["frobnicate", 1]),
            "must: There is no piece called 'frobnicate'.",
        ),
        (json!(["not", "x"]), "must/1: Nothing is called 'x' here."),
        (
            json!(["all", "c", ["every", "cell"], ["value", "shade", "x"]]),
            "must/3/2: Nothing is called 'x' here. Known names: c.",
        ),
        (
            json!(["all", "c", ["given", "cog"], true]),
            "must/2/1: The puzzle has no mark or set called 'cog'.",
        ),
        (
            json!(["all", "l", ["lines", "falling strip"], true]),
            "must/2/1: 'falling strip' is not a kind of line here. There are: row, column, any.",
        ),
        (
            json!(["not", true, false]),
            "must: 'not' takes 1 parts, not 2.",
        ),
        (
            json!(["=", 1, 1.5]),
            "must/2: 1.5 is not a whole number up to a million.",
        ),
        (
            json!(["=", 1, 1_000_001]),
            "must/2: 1000001 is not a whole number up to a million.",
        ),
        (json!({}), "must: {} is not a piece of a rule."),
        (
            json!(["=", 1, ["value", "digit"]]),
            "must/2/2: 'digit' lies on cells. Say on which one.",
        ),
        (
            json!([
                "all",
                "s",
                ["given", "dot"],
                ["=", 1, ["value", "dot", "s"]]
            ]),
            "must/3/2: 'dot' is a mark without a number. Use 'has' to ask whether it is there.",
        ),
        (
            json!(["all", "c", ["every", "cell"], ["has", "shade", "c"]]),
            "must/3: 'shade' holds yes or no, and no numbers. Use 'value' to ask for that.",
        ),
        (
            json!([
                "all",
                "s",
                ["given", "dot"],
                ["in", "s", ["at", "s", "side", "by side or corner"]]
            ]),
            "must/3/2: 'by side or corner' only goes with the cells at a cell.",
        ),
    ] {
        assert_eq!(must(&tree), [text]);
    }
}
#[test]
fn two_things_never_have_one_name() {
    let cells = json!(["c", ["every", "cell"]]);
    assert_eq!(
        told(&json!({ "each": cells, "must": ["all", "c", ["every", "cell"], true] })),
        ["must/1: 'c' already stands for something else here. Take another name."]
    );
    let rule = json!({ "name": "a", "must": true });
    assert_eq!(problems(&json!({ "rules": [rule, rule] })).len(), 1);
    let digit = json!({ "digit": { "on": "cell", "at": [] } });
    assert_eq!(problems(&json!({ "marks": digit })).len(), 1);
    // Nobody could tell which number of a cage is meant.
    let cage = json!({ "cage": [{ "cells": [], "digit": 1 }] });
    assert_eq!(problems(&json!({ "sets": cage })).len(), 1);
}
#[test]
fn everything_that_is_wrong_is_told_at_once() {
    let found = problems(&json!({ "rules": [
        { "must": ["and", ["value", "wall", 1], ["frobnicate"], ["=", 1, "x"]] },
        { "must": ["not", 1] },
        { "each": ["c", ["every", "house"]], "must": ["value", "shade", "nobody"] },
    ] }));
    let mut found: Vec<_> = found
        .iter()
        .map(|one| (one.rule.unwrap(), path(one)))
        .collect();
    found.sort();
    let expected = [
        (0, "must/1/2"),
        (0, "must/2"),
        (0, "must/3/2"),
        (1, "must/1"),
        (2, "each/1/1"),
        (2, "must/2"),
    ];
    assert_eq!(found, expected.map(|(rule, path)| (rule, path.to_string())));
}

#[test]
fn a_rule_cannot_ask_about_itself() {
    let texts = |rules: Value| {
        let found = problems(&json!({ "rules": rules }));
        found.into_iter().map(|one| one.text).collect::<Vec<_>>()
    };
    let itself = "This rule asks about itself.";
    assert_eq!(
        texts(json!([{ "name": "a", "must": ["holds", "a"] }])),
        [itself]
    );
    let around = json!([
        { "name": "a", "must": ["holds", "b"] },
        { "name": "b", "must": ["not", ["holds", "a"]] },
    ]);
    assert_eq!(texts(around), [itself; 2]);
    // The first one only asks about those that go in circles.
    let beside = json!([
        { "must": ["holds", "a"] },
        { "name": "a", "must": ["holds", "b"] },
        { "name": "b", "must": ["not", ["holds", "a"]] },
    ]);
    assert_eq!(texts(beside), [itself; 2]);
}
#[test]
fn a_rule_can_ask_about_a_later_one_also_for_its_own_places() {
    let wrong = json!({
        "name": "wrong", "claim": true,
        "each": ["k", ["where", "g", ["about", "cage"], ["not", ["holds", "cage", "g"]]]],
        "must": true,
    });
    let cage = json!({
        "name": "cage", "claim": true, "each": ["g", ["given", "cage"]],
        "must": ["value", "shade", ["first", ["at", "g", "cell"]]],
    });
    assert_eq!(problems(&json!({ "rules": [wrong, cage] })), []);
    let mut own = wrong.clone();
    own["name"] = "cage".into();
    let found = problems(&json!({ "rules": [own] }));
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].text, "This rule asks about itself.");
    let mut cog = cage;
    cog["each"] = json!(["g", ["given", "cog"]]);
    assert_eq!(problems(&json!({ "rules": [wrong, cog] })).len(), 1);
}
#[test]
fn a_rule_is_asked_for_the_place_that_it_speaks_about() {
    let cage =
        json!({ "name": "cage", "claim": true, "each": ["g", ["given", "cage"]], "must": true });
    let say = |rule: Value| {
        let found = problems(&json!({ "rules": [cage, rule] })).into_iter();
        found.map(|one| one.text).collect::<Vec<_>>()
    };
    let which = ["'cage' speaks about every cage. Say for which one."];
    assert_eq!(say(json!({ "must": ["holds", "cage"] })), which);
    let cells = json!(["c", ["every", "cell"]]);
    assert_eq!(
        say(json!({ "each": cells, "must": ["holds", "cage", "c"] })),
        ["'cage' speaks about every cage, not about a cell."]
    );
    let cages = json!(["g", ["given", "cage"]]);
    let fine = json!({ "each": cages, "must": ["holds", "cage", "g"] });
    assert_eq!(say(fine), [""; 0]);
}
#[test]
fn a_chain_of_rules_has_an_end() {
    // Each rule asks for its own places about the one behind it.
    let chain = |length: usize| {
        let rule = |k: usize| {
            let next = format!("r{}", k + 1);
            let cells = if k + 1 == length {
                json!(["every", "cell"])
            } else {
                json!(["about", next])
            };
            json!({ "name": format!("r{k}"), "each": ["c", cells], "must": true })
        };
        problems(&json!({ "rules": (0..length).map(rule).collect::<Vec<_>>() }))
    };
    let long = "Too many rules ask about each other in a chain here.";
    // Every one of them asks at the depth of 2, and together they can be 60 deep.
    assert_eq!(chain(31), []);
    assert_eq!(chain(32)[0].text, long);
    assert_eq!(chain(2_000)[0].text, long);
}

fn areas(room: &Value) -> Vec<String> {
    let told = |one: &Problem| {
        assert_eq!(one.areas.as_deref(), Some("room"));
        format!("{}: {}", path(one), one.text)
    };
    let rule = json!({ "name": "a", "claim": true, "must": true });
    let found = problems(&json!({ "areas": { "room": room }, "rules": [rule] }));
    found.iter().map(told).collect()
}
#[test]
fn areas_come_from_walls_a_value_or_what_joins_two_cells() {
    let shaded = json!(["c", ["value", "shade", "c"]]);
    for room in [
        json!({ "walls": "wall" }),
        json!({ "same": ["c", ["value", "digit", "c"]] }),
        json!({ "join": ["s", ["not", ["value", "wall", "s"]]] }),
        json!({ "of": shaded }),
        json!({ "walls": "wall", "of": shaded }),
    ] {
        assert!(areas(&room).is_empty(), "{room}");
    }
    let digit = json!(["c", ["value", "digit", "c"]]);
    for (room, text) in [
        (
            json!({ "walls": "wall", "same": digit }),
            ": Take only one of 'walls', 'same' and 'join' for the same areas.",
        ),
        (
            json!({}),
            ": Say what makes these areas: 'walls', 'same', 'join' or 'of'.",
        ),
        (
            json!({ "wall": "wall", "walls": "wall" }),
            "wall: Areas have no 'wall'.",
        ),
        (
            json!({ "walls": "fence" }),
            "walls: The puzzle has no layer called 'fence'.",
        ),
        (
            json!({ "walls": "shade" }),
            "walls: 'shade' cannot be the walls of areas. They have to be a yes or no on inner sides.",
        ),
        (
            json!({ "join": ["s", ["value", "shade", "s"]] }),
            "join/1: 'shade' lies on cells, not on a side.",
        ),
        (
            json!({ "of": digit }),
            "of/1: This is a number, but a yes or no is needed here.",
        ),
        (
            json!({ "walls": null }),
            "walls: Something is missing here: a layer.",
        ),
        (
            json!({ "same": ["c", null] }),
            "same/1: Something is missing here: a number or a yes or no.",
        ),
    ] {
        assert_eq!(areas(&room), [text]);
    }
    for (room, text) in [
        (
            json!({ "same": "digit" }),
            "same: 'same' needs a new name for a cell, and what is the same for it.",
        ),
        (
            json!({ "join": ["s"] }),
            "join: 'join' needs a new name for a side, and what has to hold for it.",
        ),
    ] {
        assert_eq!(areas(&room), [text]);
    }
}
#[test]
fn walls_are_a_yes_or_no_on_inner_sides() {
    for layer in [
        json!({ "on": "side" }),
        json!({ "on": "inner corner" }),
        json!({ "on": "inner side", "from": 0, "to": 1 }),
    ] {
        let change =
            json!({ "layers": { "fence": layer }, "areas": { "room": { "walls": "fence" } } });
        let found = problems(&change);
        assert_eq!(found.len(), 1, "{layer}");
        assert!(
            found[0]
                .text
                .starts_with("'fence' cannot be the walls of areas.")
        );
    }
}
#[test]
fn areas_depend_neither_on_rules_nor_on_other_areas() {
    for tree in [
        json!(["holds", "a"]),
        json!(["some", "x", ["area", "room", "c"], true]),
    ] {
        assert_eq!(areas(&json!({ "of": ["c", tree] })).len(), 1);
    }
}
#[test]
fn an_area_has_cells_and_nothing_else() {
    let say = |each: Value, must: Value| {
        let change = json!({
            "areas": { "room": { "walls": "wall" } },
            "rules": [{ "each": ["a", each], "must": must }],
        });
        let found = problems(&change).into_iter().map(|one| one.text);
        found.collect::<Vec<_>>()
    };
    let rooms = json!(["areas", "room"]);
    let shaded = json!(["some", "c", ["at", "a", "cell"], ["value", "shade", "c"]]);
    assert_eq!(say(rooms.clone(), shaded), [""; 0]);
    let sides = json!(["some", "s", ["at", "a", "side"], true]);
    assert_eq!(say(rooms.clone(), sides), ["A room has no sides."]);
    assert_eq!(say(rooms.clone(), json!(["value", "shade", "a"])).len(), 1);
    let first = json!(["value", "shade", ["first", ["at", "a", "cell"]]]);
    assert!(say(rooms, first)[0].contains("depends on the answer"));
    let none = ["The puzzle has no areas called 'rooms'."];
    assert_eq!(say(json!(["areas", "rooms"]), json!(true)), none);
}

#[test]
fn only_places_on_the_grid_touch() {
    for (places, what) in [
        (json!(["every", "direction"]), "directions"),
        (json!(["lines", "row"]), "lines"),
        (json!(["given", "cage"]), "items"),
        (json!(["areas", "room"]), "areas"),
    ] {
        let found = problems(&json!({
            "areas": { "room": { "walls": "wall" } },
            "rules": [{ "must": ["connected", "x", places] }],
        }));
        let text = format!("Only cells, sides and corners touch each other, not {what}.");
        assert_eq!(
            found.iter().map(|one| &one.text).collect::<Vec<_>>(),
            [&text]
        );
    }
}
#[test]
fn nothing_lies_straight_across_a_triangle() {
    let sides = json!(["at", "c", "side"]);
    let across = json!(["in", ["opposite", "s", "c"], sides]);
    let rule = json!({ "each": ["c", ["every", "cell"]], "must": ["all", "s", sides, across] });
    let say = |kind: &str| {
        let puzzle = json!({
            "version": 1,
            "grid": { "kind": kind, "wide": 2, "high": 2 },
            "layers": { "x": { "on": "cell" } },
            "rules": [rule],
        });
        let problems = Puzzle::read(&puzzle.to_string()).err().unwrap_or_default();
        let told = problems
            .iter()
            .map(|one| format!("{}: {}", path(one), one.text));
        told.collect::<Vec<_>>()
    };
    assert_eq!(say("square"), [""; 0]);
    assert_eq!(say("hexagon"), [""; 0]);
    let nothing = "must/3/1: Nothing lies straight across a cell in a grid of kind 'triangle'.";
    assert_eq!(say("triangle"), [nothing]);
}
#[test]
fn hexagons_have_nothing_only_by_a_corner() {
    let found = |kind: &str, how: &str| {
        let near = json!(["at", "c", "cell", how]);
        let apart = json!(["all", "d", near, ["not", ["value", "x", "d"]]]);
        let puzzle = json!({
            "version": 1,
            "grid": { "kind": kind, "wide": 3, "high": 3 },
            "layers": { "x": { "on": "cell" } },
            "rules": [{ "each": ["c", ["every", "cell"]], "must": apart }],
        });
        let problems = Puzzle::read(&puzzle.to_string()).err().unwrap_or_default();
        let text = problems.into_iter().map(|one| one.text);
        text.collect::<Vec<_>>()
    };
    assert_eq!(found("hexagon", "by side or corner"), [""; 0]);
    assert_eq!(found("triangle", "only by corner"), [""; 0]);
    assert_eq!(
        found("hexagon", "only by corner"),
        ["No two cells touch only by a corner in a grid of kind 'hexagon'."]
    );
}
#[test]
fn hexagons_make_a_large_hexagon() {
    let rows = |wide: i32, high: i32| {
        let puzzle = json!({
            "version": 1,
            "grid": { "kind": "hexagon", "wide": wide, "high": high },
            "layers": { "x": { "on": "cell" } },
            "rules": [],
        });
        let puzzle = Puzzle::read(&puzzle.to_string()).unwrap();
        let mut rows = std::collections::BTreeMap::new();
        for name in &puzzle.grid().names[Spot::Cell] {
            let (_, row) = name.split_once(',').unwrap();
            *rows.entry(row.to_owned()).or_insert(0) += 1;
        }
        rows.into_values().collect::<Vec<_>>()
    };
    assert_eq!(rows(5, 5), [3, 4, 5, 4, 3]);
    assert_eq!(rows(4, 7), [1, 2, 3, 4, 3, 2, 1]);
    // No row is empty, however high it is.
    assert_eq!(rows(2, 9), [1, 2, 1]);
    assert_eq!(rows(1, 4), [1]);
}
#[test]
fn only_a_grid_with_levels_has_pillars() {
    let found = |levels: i32| {
        let puzzle = json!({
            "version": 1,
            "grid": { "kind": "hexagon", "wide": 2, "high": 2, "levels": levels, "cut": ["f:0,0/1"] },
            "layers": { "digit": { "on": "cell", "from": 1, "to": 3 } },
            "rules": [{
                "each": ["p", ["lines", "pillar"]],
                "must": ["distinct", "c", ["at", "p", "cell"], ["value", "digit", "c"]],
            }],
        });
        Puzzle::read(&puzzle.to_string()).map(|puzzle| puzzle.grid().names[Spot::Cell].clone())
    };
    assert_eq!(
        found(2).unwrap(),
        ["f:0,0/0", "f:1,0/0", "f:0,1/0", "f:1,0/1", "f:0,1/1"]
    );
    assert_eq!(found(1).unwrap_err().len(), 1);
}
#[test]
fn what_another_rule_says_can_depend_on_the_answer() {
    let cells = json!(["every", "cell"]);
    let shaded = json!(["where", "w", cells, ["value", "shade", "w"]]);
    let say = |must: Value| {
        let found = problems(&json!({ "rules": [
            { "name": "all", "claim": true, "each": ["c", cells], "must": true },
            { "name": "shaded", "claim": true, "each": ["c", shaded], "must": true },
            { "name": "yes", "claim": true, "must": true },
            { "must": must },
        ] }));
        found.into_iter().map(|one| one.text).collect::<Vec<_>>()
    };
    let first = |rule: &str| json!(["value", "shade", ["first", ["about", rule]]]);
    assert_eq!(say(first("all")), [""; 0]);
    assert!(say(first("shaded"))[0].starts_with("Which one is first depends on the answer here."));
    // Even if the other rule turns out to hold in any case.
    let by = json!(["=", 1, ["whole", 5, ["either", ["holds", "yes"], 1, 2]]]);
    assert!(say(by)[0].starts_with("What it is divided by has to be printed or fixed"));
}

#[test]
fn an_unfinished_rule_has_gaps() {
    for (tree, at) in [
        (json!(null), "must"),
        (json!(["not", null]), "must/1"),
        (json!(["not"]), "must/1"),
        (json!(["=", 1, ["count", "c", null, null]]), "must/2/2"),
        (json!(["=", 1]), "must/2"),
        (json!(["=", 1, ["+"]]), "must/2/1"),
        (json!(["and"]), "must/1"),
        (json!(["all", null, ["every", "cell"], true]), "must/1"),
        (json!(["value", null, null]), "must/1"),
        (json!(["every", null]), "must/1"),
        (json!([]), "must"),
        (json!([null, 1]), "must"),
    ] {
        let found = problems(&json!({ "rules": [{ "must": tree }] }));
        assert!(found.iter().all(|one| one.gap), "{tree}: {found:?}");
        assert!(found.iter().any(|one| path(one) == at), "{tree}: {found:?}");
    }
    let each = json!({ "each": [null, ["every", "cell"]], "must": true });
    let found = problems(&json!({ "rules": [each] }));
    assert_eq!((path(&found[0]), found[0].gap), ("each/0".into(), true));
    // Without its places, the rest is still read.
    let found = problems(&json!({ "rules": [
        { "each": ["c", null], "must": ["and", ["value", "shade", "c"], null] },
    ] }));
    let found: Vec<_> = found.iter().map(|one| (path(one), one.gap)).collect();
    assert_eq!(found, [("each/1".into(), true), ("must/2".into(), true)]);
}

/// What is said about a puzzle with this layer, and with the rule that all its numbers are 1.
fn layer(layer: &Value, known: &Value, places: &Value) -> Vec<String> {
    let rule = json!({ "each": ["p", places], "must": ["=", 1, ["value", "x", "p"]] });
    let change = json!({ "layers": { "x": layer }, "known": { "x": known }, "rules": [rule] });
    problems(&change).into_iter().map(|one| one.text).collect()
}
#[test]
fn a_layer_can_lie_on_whatever_is_given() {
    for (on, place, places) in [
        (json!("cell"), "f:1,0", json!(["every", "cell"])),
        (
            json!("inner side"),
            "e:1,0,W",
            json!(["every", "inner side"]),
        ),
        (
            json!({ "given": "clue" }),
            "f:0,0",
            json!(["given", "clue"]),
        ),
        (
            json!({ "given": "dot" }),
            "e:1,0,W",
            json!(["given", "dot"]),
        ),
        (
            json!({ "given": "cage" }),
            "cage 1",
            json!(["given", "cage"]),
        ),
    ] {
        let digits = json!({ "on": on, "from": 0, "to": 3 });
        assert_eq!(
            layer(&digits, &json!({ place: 1 }), &places),
            [""; 0],
            "{on}"
        );
        let nowhere = ["'known' holds 'cage 2' for 'x', but 'x' does not lie there."];
        assert_eq!(layer(&digits, &json!({ "cage 2": 1 }), &places), nowhere);
    }
    let cells = json!(["every", "cell"]);
    for on in [json!("inner cell"), json!({ "given": "cog" }), json!(3)] {
        let digits = json!({ "on": on, "from": 0, "to": 3 });
        assert!(layer(&digits, &json!({}), &cells)[0].starts_with("The layer 'x' has to lie on"));
    }
}
#[test]
fn a_layer_has_different_whole_numbers_or_none() {
    let cells = json!(["every", "cell"]);
    let say = |numbers: Value| {
        let mut digits = numbers;
        digits["on"] = "cell".into();
        layer(&digits, &json!({ "f:0,0": 3 }), &cells)
    };
    for numbers in [
        json!({ "values": [3, -1] }),
        json!({ "from": 3, "to": 3 }),
        json!({ "from": 1, "to": 1_000 }),
    ] {
        assert_eq!(say(numbers), [""; 0]);
    }
    for numbers in [
        json!({ "values": [1, 2] }),
        json!({ "from": 4, "to": 5 }),
        json!({}),
    ] {
        let cannot = "'known' says 3 for 'x' on 'f:0,0', which it cannot be.";
        assert_eq!(say(numbers), [cannot]);
    }
    for values in [json!([]), json!([1, 1]), json!(["a"]), json!(3)] {
        let different = "The values of the layer 'x' have to be different whole numbers.";
        assert_eq!(say(json!({ "values": values })), [different]);
    }
    for numbers in [
        json!({ "from": 0 }),
        json!({ "to": 3 }),
        json!({ "from": 3, "to": 2 }),
        json!({ "from": 0, "to": 1_000 }),
    ] {
        let range = "The layer 'x' needs whole numbers 'from' and 'to', at most 1000 of them.";
        assert_eq!(say(numbers), [range]);
    }
}
#[test]
fn an_item_can_hold_places_of_several_kinds() {
    let item = json!({ "sides": ["e:1,0,W"], "corners": ["v:0,0"], "directions": ["up"] });
    for kind in ["side", "corner", "direction", "cell"] {
        let has = json!(["some", "x", ["at", "g", kind], true]);
        let rule = json!({ "each": ["g", ["given", "group"]], "must": has });
        let found = problems(&json!({ "sets": { "group": [item] }, "rules": [rule] }));
        let expected = usize::from(kind == "cell");
        assert_eq!(found.len(), expected, "{kind}");
    }
}

#[test]
fn a_file_that_is_no_puzzle() {
    for change in [
        json!({ "version": 2 }),
        json!({ "grid": null }),
        json!({ "grid": { "kind": "octagon", "wide": 2, "high": 2 } }),
        json!({ "grid": { "kind": "square", "wide": 2, "high": 2, "levels": 0 } }),
        json!({ "grid": { "kind": "square", "wide": 2, "high": 2, "levels": "two" } }),
        json!({ "grid": { "kind": "square", "wide": 50, "high": 50, "levels": 5 } }),
        json!({ "grid": { "kind": "square", "wide": 1_000_000, "high": 1_000_000 } }),
        json!({ "grid": { "kind": "square", "wide": i64::MAX, "high": 1 } }),
        json!({ "grid": { "kind": "square", "cells": [[0, 0, 1_000_000]] } }),
        json!({ "grid": { "kind": "square", "cells": [[0, 0, 1], [0, 1, 2]] } }),
        json!({ "grid": { "kind": "square", "cells": [[0, 2, 1]] } }),
        json!({ "grid": { "kind": "square", "wide": 101, "high": 100 } }),
        json!({ "layers": {} }),
        json!({ "sets": { "cage": [{ "sum": "x" }] } }),
        json!({ "marks": { "dot": { "on": "cell", "at": ["f:9,9"] } } }),
        json!({ "marks": { "dot": { "on": "cell", "at": ["e:0,0,N"] } } }),
        json!({ "known": { "digit": { "f:0,0": 7 } } }),
        json!({ "known": { "digits": { "f:0,0": 1 } } }),
        json!({ "rules": null }),
    ] {
        let found = problems(&change);
        assert_eq!(found.len(), 1, "{change}");
        assert!(found[0].text.ends_with('.'), "{}", found[0].text);
    }
    for text in ["", "null", "[]", "{", "{\"version\": 1}", "\u{0}"] {
        assert_eq!(
            Puzzle::read(text).err().map(|found| found.len()),
            Some(1),
            "{text}"
        );
    }
}

#[test]
fn numbers_and_grids_have_a_largest_size() {
    for number in [json!(-1_000_000), json!(1_000_000), json!(3.0), json!(1e6)] {
        assert_eq!(must(&json!(["=", number, 1])), [""; 0], "{number}");
    }
    for number in [json!(-1_000_001), json!(1_000_001.0), json!(1e300)] {
        assert_eq!(must(&json!(["=", number, 1])).len(), 1, "{number}");
    }
    let cells = |last: i32| {
        json!({
            "version": 1,
            "grid": { "kind": "square", "cells": [[0, 5, 5], [1, 1, last]] },
            "layers": { "digit": { "on": "cell", "from": 1, "to": 3 } },
            "rules": [],
        })
    };
    let mut full = cells(1);
    full["grid"] = json!({ "kind": "square", "wide": 100, "high": 100 });
    assert!(Puzzle::read(&full.to_string()).is_ok());
    assert!(Puzzle::read(&cells(9_999).to_string()).is_ok());
    assert!(Puzzle::read(&cells(10_000).to_string()).is_err());
}

/// Whoever reads or checks a file may have little room on the stack, as a thread in a browser does.
#[test]
fn a_deep_file_is_refused_in_time() {
    let small = std::thread::Builder::new().stack_size(1 << 20);
    let run = small.spawn(|| {
        for depth in [30, 60, 100, 100_000] {
            let nots = "[\"not\", ".repeat(depth);
            let ends = "]".repeat(depth);
            let rules = format!("[{{ \"must\": {nots}true{ends} }}]");
            let text = board()
                .to_string()
                .replace("\"rules\":[]", &format!("\"rules\":{rules}"));
            let told = Puzzle::read(&text).err();
            let told = told.map(|problems| problems[0].text.clone());
            let refused = match depth {
                30 => None,
                100_000 => Some("This is not a puzzle. recursion limit exceeded at"),
                _ => Some("The pieces lie too deep in each other here."),
            };
            let as_told = |refused| told.as_ref().is_some_and(|told| told.starts_with(refused));
            assert!(refused.map_or(told.is_none(), as_told), "{depth}: {told:?}");
        }
    });
    run.unwrap().join().unwrap();
}

#[test]
fn the_page_about_the_file_is_up_to_date() {
    let page = include_str!("../FILE.md");
    for piece in Piece::ALL {
        let name = piece.name();
        let used = [format!("[\"{name}\""), format!("`{name}`")];
        assert!(
            used.iter().any(|used| page.contains(used)),
            "'{name}' is missing"
        );
    }
    let example = page.split("```").nth(1).unwrap().trim_start_matches("json");
    assert!(Puzzle::read(example).is_ok());
}

/// Everything on the board that some rules don't speak about, in words.
fn unspoken(rules: &Value) -> Vec<String> {
    notes(rules, &json!({}))
        .iter()
        .map(ToString::to_string)
        .collect()
}
fn unused(names: &[&str]) -> Vec<String> {
    let names = names.iter();
    names
        .map(|name| format!("No rule speaks about '{name}'."))
        .collect()
}

#[test]
fn notes_name_what_no_rule_speaks_about() {
    let all = ["digit", "shade", "wall", "dot", "clue", "cage"];
    assert_eq!(unspoken(&json!([])), unused(&all));

    let digit = json!(["value", "digit", ["first", ["at", "s", "cell"]]]);
    let dots = json!({ "each": ["s", ["given", "dot"]], "must": [">", digit, 1] });
    let walls = json!({ "must": ["=", 3, ["count", "s", ["every", "inner side"], ["value", "wall", "s"]]] });
    assert_eq!(
        unspoken(&json!([dots, walls])),
        unused(&["shade", "clue", "cage"])
    );

    // Something that is only there for a claim is spoken about once a rule asks for the claim.
    let mut claim = dots.clone();
    claim["claim"] = json!(true);
    claim["name"] = json!("larger");
    let mut left = vec!["No other rule asks about this claim, so it changes nothing.".into()];
    left.extend(unused(&["digit", "shade", "dot", "clue", "cage"]));
    assert_eq!(unspoken(&json!([claim, walls])), left);
    let asks = json!({ "each": ["s", ["given", "dot"]], "must": ["holds", "larger", "s"] });
    assert_eq!(
        unspoken(&json!([claim, walls, asks])),
        unused(&["shade", "clue", "cage"])
    );
}

#[test]
fn notes_go_through_areas_and_layers() {
    let digits = json!({ "on": { "given": "clue" }, "from": 1, "to": 3 });
    let change = json!({
        "layers": { "digit": digits, "shade": { "on": "cell" }, "wall": { "on": "inner side" } },
        "areas": { "room": { "walls": "wall", "of": ["c", ["not", ["value", "shade", "c"]]] } },
    });
    let large = json!({ "each": ["a", ["areas", "room"]], "must": [">", ["count", "c", ["at", "a", "cell"]], 1] });
    // The clues are where the digits go, so they are of use without a rule.
    let told = |rules: Value| -> Vec<_> {
        let notes = notes(&rules, &change);
        let unused = notes
            .iter()
            .filter(|one| matches!(one, Note::Unused { .. }));
        unused.map(ToString::to_string).collect()
    };
    assert_eq!(told(json!([large])), unused(&["digit", "dot", "cage"]));
    assert_eq!(
        told(json!([])),
        unused(&["digit", "shade", "wall", "dot", "cage", "room"])
    );
}

#[test]
fn notes_name_numbers_that_no_rule_reads() {
    let empty =
        json!({ "each": ["c", ["given", "clue"]], "must": ["not", ["value", "shade", "c"]] });
    let cage = json!({
        "each": ["g", ["given", "cage"]],
        "must": ["distinct", "c", ["at", "g", "cell"], ["value", "digit", "c"]],
    });
    let mut left = unused(&["wall", "dot"]);
    left.push("No rule reads the number on 'clue'.".into());
    left.push("No rule reads the number 'sum' on 'cage'.".into());
    assert_eq!(unspoken(&json!([empty, cage])), left);

    let reads = json!([
        { "each": ["c", ["given", "clue"]], "must": ["=", ["value", "clue", "c"], ["value", "digit", "c"]] },
        { "use": "add up", "with": { "digit": "digit", "group": ["given", "cage"], "sum": "sum" } },
    ]);
    assert_eq!(unspoken(&reads), unused(&["shade", "wall", "dot"]));
    // To ask whether there is a number isn't to read it.
    let has = json!({ "each": ["g", ["where", "h", ["given", "cage"], ["has", "sum", "h"]]], "must": true });
    assert!(unspoken(&json!([has])).contains(&left[3]));
}

#[test]
fn notes_name_the_items_that_a_rule_leaves_out() {
    let cage = |sum: Value| json!({ "cells": ["f:0,0", "f:1,0"], "sum": sum });
    let add_up = json!({ "use": "add up", "with": { "digit": "digit", "group": ["given", "cage"], "sum": "sum" } });
    let told = |cages: Value, rule: &Value| {
        let notes = notes(&json!([rule]), &json!({ "sets": { "cage": cages } }));
        let left_out = notes
            .into_iter()
            .filter(|one| matches!(one, Note::LeftOut { .. }));
        left_out.map(|one| one.to_string()).collect::<Vec<_>>()
    };
    let three = |sums: [Value; 3]| json!(sums.map(cage));
    let none: [&str; 0] = [];
    assert_eq!(told(three([json!(3), json!(4), json!(5)]), &add_up), none);
    assert_eq!(
        told(three([json!(3), Value::Null, json!(5)]), &add_up),
        ["1 of 3 cages has no sum, and this rule leaves it out."]
    );
    assert_eq!(
        told(three([Value::Null, Value::Null, json!(5)]), &add_up),
        ["2 of 3 cages have no sum, and this rule leaves them out."]
    );
    let nothing = json!({ "each": ["g", ["given", "cage"]], "must": true });
    assert_eq!(
        told(three([json!(3), Value::Null, json!(5)]), &nothing),
        none
    );
}
