//! Which ready-made rules are offered for a thing in a puzzle.
use logic_grids_rules::{About, Filling, Offer, Puzzle, Sentences};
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
            "corner": { "on": "corner", "at": ["v:1,1"] },
            "total": { "on": "corner", "at": { "v:1,1": 9 } },
        },
        "sets": {
            "cage": [{ "cells": ["f:0,0", "f:1,0"], "goal": 4 }],
            "arrow": [{ "cells": ["f:0,1", "f:1,1"] }],
            "gate": [{ "sides": ["e:1,0,W"] }],
            "run": [{ "cells": ["f:0,0", "f:1,0", "f:2,0"], "number": 2, "nth": 1, "of": 1 }],
            "coloured run": [{ "cells": ["f:0,0", "f:1,0", "f:2,0"], "number": 2, "nth": 1, "of": 1, "kind": 1 }],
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
            "differ by, at least apart, so many times, two add up, never uses",
        ),
        (
            "circle",
            "even or odd, passes, turns or not, turns beside, one in each",
        ),
        (
            "clue",
            "even or odd, count around, cells in sight, passes, turns or not, turns beside, \
            count the sides, size of the area, one in each",
        ),
        ("total", "add up around"),
        (
            "arrow",
            "no repeats, all the same, as often as, first is the sum, in order, points to, \
            far apart, between the ends, same both ways, without a gap, so many in each",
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
            so many in each"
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
        "No digit repeats in a line.",
        "No digit repeats in a room.",
        "Two cells with star never touch by side.",
        "The line is one loop from cell to cell.",
        "The fence is one loop along the sides of cells.",
        "The line passes through every cell.",
    ] {
        assert!(said.contains(text), "{text} in {said:?}");
    }
    let is_printed = |text: &&String| {
        let others = ["dot", "clue", "circle", "cage", "arrow", "secret", "wall"];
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
        "total",
        "cage",
        "arrow",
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
    assert_eq!(
        offers(&unfinished, about("cage")).len(),
        offers(&board(), about("cage")).len()
    );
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
