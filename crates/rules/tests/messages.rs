//! What a person reads when something is wrong with a file, word for word. Each entry of the table
//! changes one thing in a file that is in order.
use logic_grids_rules::{Problem, Puzzle};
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
fn read(file: &str) -> Vec<Problem> {
    Puzzle::read(file).err().unwrap_or_default()
}
/// The way through the file to what is wrong.
fn way(problem: &Problem) -> String {
    let rule = problem.rule.map(|rule| format!("rules/{rule}"));
    let areas = problem.areas.iter().map(|areas| format!("areas/{areas}"));
    let steps = problem.path.iter().map(ToString::to_string);
    let way: Vec<_> = rule.into_iter().chain(areas).chain(steps).collect();
    way.join("/")
}

#[test]
fn every_message_says_what_is_wrong_and_where() {
    assert_eq!(read(&board().to_string()), []);
    let table: Vec<Value> = serde_json::from_str(include_str!("messages.json")).unwrap();
    for entry in table {
        let mut file = board();
        for (name, value) in entry["file"].as_object().unwrap() {
            file[name] = value.clone();
        }
        let told: Vec<_> = read(&file.to_string())
            .iter()
            .map(|problem| json!([way(problem), problem.text]))
            .collect();
        assert_eq!(
            told,
            [json!([entry["at"], entry["text"]])],
            "{}",
            entry["file"]
        );
    }
}

#[test]
fn a_text_that_is_no_puzzle_is_refused() {
    let text = |file: &str| read(file)[0].text.clone();
    assert_eq!(text("[]"), "This is not a puzzle.");
    let cut_off = text("{ \"version\": 1");
    assert!(
        cut_off.starts_with("This is not a puzzle. EOF"),
        "{cut_off}"
    );
}
