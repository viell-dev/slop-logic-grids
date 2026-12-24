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
            "fence": { "on": "side" },
            "secret": { "on": "cell", "from": 1, "to": 2, "hidden": true },
        },
        "marks": {
            "dot": { "on": "side", "at": ["e:1,0,W"] },
            "clue": { "on": "cell", "at": { "f:0,0": 3 } },
            "circle": { "on": "cell", "at": ["f:1,1"] },
            "corner": { "on": "corner", "at": ["v:1,1"] },
        },
        "sets": {
            "cage": [{ "cells": ["f:0,0", "f:1,0"], "goal": 4 }],
            "arrow": [{ "cells": ["f:0,1", "f:1,1"] }],
            "wall": [{ "sides": ["e:1,0,W"] }],
        },
        "areas": { "room": { "walls": "line" } },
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
    let offered = |thing| offers(&board, about(thing));
    let dot = offered("dot");
    assert_eq!(names(&dot), ["differ by", "so many times", "two add up"]);
    let said: Vec<_> = dot.iter().map(|one| one.says.to_string()).collect();
    assert_eq!(
        said,
        [
            "Where there is a dot between two cells, their digits differ by 1.",
            "Where there is a dot between two cells, one digit is 2 times the other.",
            "Where there is a dot between two cells, their digits add up to ___.",
        ]
    );
    assert_eq!(
        Value::from(dot[2].with.clone()),
        json!({ "where": "where", "dot": "dot", "digit": "digit" })
    );
    assert_eq!(
        names(&offered("circle")),
        ["even or odd", "passes", "turns or not", "one in each"]
    );
    assert_eq!(
        names(&offered("clue")),
        [
            "even or odd",
            "count around",
            "cells in sight",
            "passes",
            "turns or not",
            "size of the area",
            "one in each",
        ]
    );
    assert_eq!(
        names(&offered("room")),
        [
            "no repeats",
            "without a gap",
            "so many in each",
            "every size",
            "neighbours differ in size"
        ]
    );
    for nothing in ["corner", "wall"] {
        assert_eq!(names(&offered(nothing)), [""; 0], "{nothing}");
    }

    let cage = offered("cage");
    let add_up = cage.iter().find(|one| one.name == "add up").unwrap();
    assert_eq!(add_up.with["group"], json!(["given", "cage"]));
    assert_eq!(add_up.with["sum"], "goal");
    // It has no numbers.
    assert!(!names(&offered("arrow")).contains(&"add up"));
}

#[test]
fn the_order_of_cells_only_matters_if_it_means_something() {
    let ordered = About {
        ordered: false,
        ..about("cage")
    };
    let offered = offers(&board(), ordered);
    assert_eq!(
        names(&offered),
        [
            "no repeats",
            "add up",
            "without a gap",
            "count in it",
            "so many in each"
        ]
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
        let printed = ["dot", "clue", "circle", "cage", "arrow", "secret"];
        printed.iter().any(|name| text.contains(name))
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
    let things = ["dot", "clue", "circle", "cage", "arrow", "room"].map(about);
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
    twice["areas"]["dot"] = json!({ "walls": "line" });
    assert_eq!(
        error(&twice, "cage").text,
        "Two things are called 'dot'. Give one of them another name."
    );
    // Unfinished areas are no reason to offer nothing.
    let mut unfinished = board();
    unfinished["areas"]["room"] = json!({});
    assert_eq!(
        offers(&unfinished, about("dot")).len(),
        offers(&board(), about("dot")).len()
    );
}

#[test]
fn a_sentence_tells_where_its_blanks_are() {
    let offers = offers(&board(), about("dot"));
    let times = &offers[1].says.0;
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
