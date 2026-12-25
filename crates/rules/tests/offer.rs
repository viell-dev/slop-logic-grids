//! Which ready-made rules are offered for a thing in a puzzle.
use logic_grids_rules::{About, Filling, Fit, Offer, Puzzle, Sentences};
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;

fn board() -> Value {
    json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 3 },
        "layers": {
            "digit": { "on": "cell", "from": 1, "to": 3 },
            "star": { "on": "cell" },
            "line": { "on": "inner side" },
            "wall": { "on": "inner side" },
            "fence": { "on": "side" },
            "symbol": { "on": "cell", "names": ["sun", "moon"] },
            "secret": { "on": "cell", "from": 1, "to": 2, "hidden": true },
        },
        "marks": {
            "dot": { "on": "side", "at": ["e:1,0,W"] },
            "clue": { "on": "cell", "at": { "f:0,0": 3 } },
            "circle": { "on": "cell", "at": ["f:1,1"] },
            "tile": { "on": "cell", "at": ["f:1,1"], "shape": [[0, 0, 1]] },
            "corner": { "on": "corner", "at": ["v:1,1"] },
            "total": { "on": "corner", "at": { "v:1,1": 9 } },
        },
        "sets": {
            "cage": [{ "cells": ["f:0,0", "f:1,0"], "goal": 4 }],
            "arrow": [{ "cells": ["f:0,1", "f:1,1"] }],
            "long arrow": [{ "cells": ["f:0,1", "f:1,1", "f:2,1"], "number of start cells": 2 }],
            "gate": [{ "sides": ["e:1,0,W"] }],
            "run": [{ "cells": ["f:0,0", "f:1,0", "f:2,0"], "number": 2, "run number": 1, "number of runs": 1 }],
            "coloured run": [{ "cells": ["f:0,0", "f:1,0", "f:2,0"], "number": 2, "run number": 1, "number of runs": 1, "clue colour": 1 }],
        },
        "areas": { "room": { "walls": "wall" } },
        // These are not looked at.
        "rules": [{ "must": ["nonsense"] }],
    })
}
fn about(name: &str) -> About<'_> {
    About {
        name: Some(name),
        ordered: true,
    }
}
fn offers(board: &Value, about: About) -> Vec<Offer> {
    Offer::all(&board.to_string(), about).unwrap()
}
fn names(offers: &[Offer]) -> Vec<&str> {
    let mut names: Vec<_> = offers.iter().map(|one| one.name).collect();
    names.dedup();
    names
}

#[test]
fn only_rules_that_can_be_about_it_are_offered() {
    let board = board();
    for (thing, rules) in [
        (
            "dot",
            "differ by, at least apart, so many times, two add up, never uses, shapes on both sides",
        ),
        (
            "circle",
            "even or odd, passes, ends at, turns or not, turns beside, one in each",
        ),
        (
            "tile",
            "even or odd, passes, ends at, turns or not, turns beside, shape of the area, one in each",
        ),
        (
            "clue",
            "even or odd, count around, cells in sight, passes, ends at, turns or not, turns beside, \
            count the sides, size of the area, one in each",
        ),
        ("total", "add up around, count beside"),
        (
            "arrow",
            "no repeats, all the same, as often as, first is the sum, in order, points to, \
            far apart, between the ends, same both ways, without a gap, so many in each, none in it",
        ),
        (
            "room",
            "no repeats, all the same, as often as, without a gap, so many in each, rectangles, \
            every size, neighbours differ in size",
        ),
        ("corner", ""),
        ("gate", ""),
    ] {
        assert_eq!(
            names(&offers(&board, about(thing))).join(", "),
            rules,
            "{thing}"
        );
    }
}

#[test]
fn an_offer_is_filled_in() {
    let board = board();
    let dot = offers(&board, about("dot"));
    let said: Vec<_> = dot.iter().map(|one| one.says.to_string()).collect();
    assert_eq!(
        said,
        [
            "Where there is a dot between two cells, their digits differ by 1.",
            "Where there is a dot between two cells, their digits are at least 2 apart.",
            "Where there is a dot between two cells, one digit is 2 times the other.",
            "Where there is a dot between two cells, their digits add up to ___.",
            "The line never uses a side with a dot.",
            "The fence never uses a side with a dot.",
            "Every dot lies between two rooms that have the same shape, however they are turned or flipped.",
        ]
    );
    assert_eq!(
        Value::from(dot[3].with.clone()),
        json!({ "where": "where", "dot": "dot", "digit": "digit" })
    );
    let cage = offers(&board, about("cage"));
    let add_up = cage.iter().find(|one| one.name == "add up").unwrap();
    assert_eq!(add_up.with["group"], json!(["given", "cage"]));
    assert_eq!(add_up.with["sum"], "goal");
}

/// It says more than one number, and only its length can be anything else.
#[test]
fn a_clue_for_a_run_is_not_like_other_numbers() {
    let run = offers(&board(), about("coloured run"));
    let sums = run.iter().filter(|one| one.name == "add up");
    let sums: Vec<_> = sums.map(|one| &one.with["sum"]).collect();
    assert_eq!(sums, ["number"]);
    assert!(names(&run).contains(&"runs") && names(&run).contains(&"coloured runs"));
    let run = offers(&board(), about("run"));
    assert!(names(&run).contains(&"runs") && !names(&run).contains(&"coloured runs"));
}

/// How many cells its start has isn't a clue.
#[test]
fn a_line_can_begin_with_several_cells() {
    let long = offers(&board(), about("long arrow"));
    assert_eq!(
        names(&long).join(", "),
        "no repeats, all the same, as often as, start is the sum, first is the sum, in order, far apart, \
        between the ends, same both ways, without a gap, so many in each, none in it"
    );
    let sum = long.iter().find(|one| one.name == "start is the sum");
    assert_eq!(
        sum.unwrap().says.to_string(),
        "The number at the start of a long arrow is the sum of the digits after it."
    );
}

#[test]
fn the_order_of_cells_only_matters_if_it_means_something() {
    let ordered = About {
        ordered: false,
        ..about("cage")
    };
    let offered = offers(&board(), ordered);
    assert_eq!(
        names(&offered).join(", "),
        "no repeats, add up, multiply, all the same, as often as, without a gap, count in it, \
            so many in each, count the visits"
    );
    let more = offers(&board(), about("cage"));
    let more = names(&more);
    assert!(more.contains(&"in order") && more.contains(&"add up"));
}

#[test]
fn rules_about_the_answer_need_no_thing() {
    let everywhere = offers(&board(), About::default());
    let said: BTreeSet<_> = everywhere.iter().map(|one| one.says.to_string()).collect();
    for text in [
        "No digit repeats in a row or column.",
        "No digit repeats in a room.",
        "Two cells with star never touch by side.",
        "The line is one loop from cell to cell.",
        "The fence is one loop along the sides of cells.",
        "The line passes through every cell.",
    ] {
        assert!(said.contains(text), "{text} in {said:?}");
    }
    let is_printed = |text: &&String| {
        let others = [
            "dot", "clue", "circle", "tile", "cage", "arrow", "secret", "wall",
        ];
        others.iter().any(|name| text.contains(name))
    };
    assert_eq!(said.iter().find(is_printed), None);
}

/// Every rule is offered for something, fits its puzzle, and says the same as in a file.
#[test]
fn every_ready_made_rule_can_be_offered() {
    let ready: Map<String, Value> =
        serde_json::from_str(include_str!("../src/ready.json")).unwrap();
    let mut board = board();
    board["layers"]["digit"]["empty"] = true.into();
    let mut seen = BTreeSet::new();
    let things = [
        "dot",
        "clue",
        "circle",
        "tile",
        "total",
        "cage",
        "arrow",
        "long arrow",
        "coloured run",
        "room",
    ];
    let things = things.map(about);
    for about in things.into_iter().chain([About::default()]) {
        let offers = offers(&board, about);
        let rules = offers
            .iter()
            .map(|one| json!({ "use": one.name, "with": one.with }));
        board["rules"] = rules.collect();
        let file = board.to_string();
        let problems = Puzzle::read(&file).err().unwrap_or_default();
        assert!(problems.iter().all(|one| one.gap), "{problems:?}");
        let said = Sentences::read(&file).unwrap().rules;
        assert!(said.iter().eq(offers.iter().map(|one| &one.says)));
        seen.extend(names(&offers).into_iter().map(str::to_owned));
    }
    let all: BTreeSet<_> = ready.keys().cloned().collect();
    assert_eq!(seen, all);
}

#[test]
fn a_grid_can_lack_what_a_rule_needs() {
    let mut board = json!({
        "version": 1,
        "grid": { "kind": "triangle", "wide": 5, "high": 3 },
        "layers": { "line": { "on": "inner side" } },
        "marks": { "circle": { "on": "cell", "at": [] } },
    });
    let turns = |board: &Value| names(&offers(board, about("circle"))).contains(&"turns or not");
    assert!(!turns(&board));
    board["grid"]["kind"] = "square".into();
    assert!(turns(&board));
}

#[test]
fn without_an_offer_it_says_why() {
    let error = |board: &Value, name| Offer::all(&board.to_string(), about(name)).unwrap_err();
    assert_eq!(
        error(&board(), "dots").text,
        "There are no marks, sets or areas called 'dots'."
    );
    let mut twice = board();
    twice["areas"]["dot"] = json!({ "walls": "wall" });
    assert_eq!(
        error(&twice, "cage").text,
        "Two things are called 'dot'. Give one of them another name."
    );
    // Unfinished areas are no reason to offer nothing.
    let mut unfinished = board();
    unfinished["areas"]["room"] = json!({});
    assert!(names(&offers(&unfinished, about("cage"))).contains(&"add up"));
}

/// Every row is a Latin square's, moved along by one.
const DIGITS: [[u32; 4]; 4] = [[1, 2, 3, 4], [2, 3, 4, 1], [3, 4, 1, 2], [4, 1, 2, 3]];

/// The first rows of it that the author has filled in, and nothing in the others yet.
fn digits(rows: usize) -> Value {
    let cells = (0..4).flat_map(|y| (0..4).map(move |x| (x, y)));
    let entry = |(x, y): (usize, usize)| {
        let digit = (y < rows).then(|| DIGITS[y][x]);
        (format!("f:{x},{y}"), json!(digit))
    };
    json!({ "digit": cells.map(entry).collect::<Map<_, _>>() })
}
fn latin(marks: &Value, sets: &Value) -> Value {
    json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 4, "high": 4 },
        "layers": { "digit": { "on": "cell", "from": 1, "to": 4 } },
        "marks": marks,
        "sets": sets,
        "rules": [],
    })
}
fn weighed(board: &Value, about: About, answer: &Value) -> Vec<Offer> {
    Offer::weighed(&board.to_string(), about, &answer.to_string(), &|| false).unwrap()
}
fn fit<'a>(offers: &'a [Offer], name: &str) -> &'a Fit {
    let offer = offers.iter().find(|one| one.name == name);
    offer.unwrap().fit.as_ref().unwrap()
}

#[test]
fn the_answer_tells_which_numbers_go_into_a_rule() {
    // Between 1 and 2, 2 and 4, and 4 and 2.
    let dots = json!({ "dot": { "on": "side", "at": ["e:1,0,W", "e:2,1,W", "e:3,2,W"] } });
    let mut answer = digits(4);
    for (cell, digit) in [("f:1,1", 2), ("f:2,1", 4), ("f:2,2", 4)] {
        answer["digit"][cell] = digit.into();
    }
    let offers = weighed(&latin(&dots, &json!({})), about("dot"), &answer);
    assert_eq!(
        offers[0].says.to_string(),
        "Where there is a dot between two cells, one digit is 2 times the other."
    );
    let Fit {
        obeyed,
        broken,
        open,
        places,
        elsewhere,
    } = fit(&offers, "so many times");
    assert_eq!((*obeyed, *broken, *open, &places[..]), (3, 0, 0, &[][..]));
    // The other 21 inner sides.
    let elsewhere = elsewhere.unwrap();
    assert_eq!(elsewhere.obeyed + elsewhere.broken, 21);
    // The digits differ by 1, 2 and 2. The number that comes nearest tells where it fails.
    let nearest = fit(&offers, "differ by");
    assert_eq!((nearest.obeyed, nearest.broken), (2, 1));
    assert_eq!(nearest.places, ["e:1,0,W"]);
    let fails: Vec<_> = offers
        .iter()
        .map(|one| one.fit.as_ref().unwrap().is_broken())
        .collect();
    assert!(
        fails.is_sorted(),
        "those that are broken come last: {fails:?}"
    );
}

#[test]
fn a_rule_that_would_be_obeyed_anywhere_comes_after_one_that_would_not() {
    // Each of the pairs adds up to its number. No digit repeats in them either, but it never does
    // side by side.
    let pair = |cells: [&str; 2], sum: u32| json!({ "cells": cells, "sum": sum });
    let cages = json!({ "cage": [
        pair(["f:0,0", "f:1,0"], 3), pair(["f:2,1", "f:3,1"], 5), pair(["f:0,3", "f:1,3"], 5),
    ] });
    let cage = About {
        ordered: false,
        ..about("cage")
    };
    let offers = weighed(&latin(&json!({}), &cages), cage, &digits(4));
    assert_eq!(offers[0].name, "add up");
    let none = fit(&offers, "no repeats").elsewhere.unwrap();
    assert_eq!(none.broken, 0);
    assert!(fit(&offers, "add up").elsewhere.unwrap().broken > 10);
}

#[test]
fn a_rule_that_nothing_could_break_does_not_come_first() {
    // Nothing lies between the ends of a line of two cells, whatever the answer turns out to be.
    let line = |cells: [&str; 2]| json!({ "cells": cells });
    let lines = json!({ "line": [line(["f:0,0", "f:1,0"]), line(["f:2,1", "f:3,1"])] });
    let board = latin(&json!({}), &lines);
    let usual = offers(&board, about("line"));
    let empty = weighed(&board, about("line"), &digits(0));
    let between = fit(&empty, "between the ends");
    assert_eq!((between.obeyed, between.elsewhere.unwrap().broken), (2, 0));
    assert_eq!(names(&empty), names(&usual));
}

#[test]
fn what_the_answer_leaves_open_is_neither_right_nor_wrong() {
    let dots = json!({ "dot": { "on": "side", "at": ["e:1,0,W", "e:1,1,W", "e:1,3,W"] } });
    let board = latin(&dots, &json!({}));
    let half = weighed(&board, about("dot"), &digits(2));
    let differ = fit(&half, "differ by");
    assert_eq!((differ.obeyed, differ.broken, differ.open), (2, 0, 1));
    assert!(differ.is_told());

    // Nothing is filled in yet, so every rule comes with what is usual.
    let empty = weighed(&board, about("dot"), &digits(0));
    let said: Vec<_> = empty.iter().map(|one| &one.says).collect();
    let usual = offers(&board, about("dot"));
    assert_eq!(said, usual.iter().map(|one| &one.says).collect::<Vec<_>>());
    assert!(empty.iter().all(|one| !one.fit.as_ref().unwrap().is_told()));
}

#[test]
fn nobody_can_weigh_after_the_time_is_up() {
    let dots = json!({ "dot": { "on": "side", "at": ["e:1,0,W"] } });
    let board = latin(&dots, &json!({}));
    let text = digits(4).to_string();
    let hurried = Offer::weighed(&board.to_string(), about("dot"), &text, &|| true).unwrap();
    assert!(hurried.iter().all(|one| one.fit.is_none()));
    let usual = offers(&board, about("dot"));
    assert!(
        hurried
            .iter()
            .map(|one| &one.says)
            .eq(usual.iter().map(|one| &one.says))
    );
    let wrong = Offer::weighed(
        &board.to_string(),
        about("dot"),
        "{\"digits\": {}}",
        &|| false,
    );
    assert!(wrong.unwrap_err().text.contains("digits"));
}

#[test]
fn a_sentence_tells_where_its_blanks_are() {
    let offers = offers(&board(), about("dot"));
    let times = &offers[2].says.0;
    let parts: Vec<_> = times.iter().map(|one| &one.text[..]).collect();
    assert_eq!(
        parts,
        [
            "Where",
            " there is a ",
            "dot",
            " between two cells, one ",
            "digit",
            " is ",
            "2",
            " times the other",
            "."
        ]
    );
    let blank = |k: usize| times[k].blank.clone();
    assert_eq!(
        blank(0),
        Some(Filling {
            blank: "where",
            choices: vec!["where", "exactly where"],
            number: false
        })
    );
    assert_eq!(blank(1), None);
    let number = blank(6).unwrap();
    assert!(number.number && number.blank == "times" && number.choices.is_empty());
}
