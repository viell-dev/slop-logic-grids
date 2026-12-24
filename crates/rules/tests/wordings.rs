//! How each piece reads in a sentence, and on its block. A wrong word can turn a rule into its
//! opposite for whoever reads it, so every line of the table was read against its rule.
use logic_grids_rules::{Build, Sentences};
use serde_json::{Value, json};

#[test]
fn every_piece_says_what_it_means() {
    let table: Vec<Value> = serde_json::from_str(include_str!("wordings.json")).unwrap();
    let mut file = json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 3 },
        "layers": {
            "digit": { "on": "cell", "from": 1, "to": 3 },
            "guess": { "on": "cell", "from": 1, "to": 3, "empty": true },
            "star": { "on": "cell" },
            "moon": { "on": "cell" },
            "wall": { "on": "side" },
            "total": { "on": "puzzle", "from": 1, "to": 9 },
            "rain": { "on": "puzzle" },
        },
        "marks": {
            "clue": { "on": "cell", "at": { "f:0,0": 3 } },
            "ring": { "on": "corner", "at": [] },
        },
        "sets": { "cage": [{ "cells": ["f:0,0", "f:1,0"], "goal": 4 }] },
        "areas": { "room": { "walls": "wall" } },
    });
    for one in table {
        let mut rule = one.as_object().unwrap().clone();
        let [says, shows] = ["says", "shows"].map(|key| rule.shift_remove(key).unwrap());
        file["rules"] = json!([
            rule,
            { "name": "calm", "must": ["value", "rain"] },
            { "name": "lit", "each": ["$x", ["given", "clue"]], "must": ["value", "star", "$x"] },
        ]);
        let text = file.to_string();
        let sentences = Sentences::read(&text).unwrap();
        assert_eq!(sentences.rules[0].to_string(), says.as_str().unwrap());
        let blocks = Build::read(&text, 0).unwrap().blocks();
        assert_eq!(blocks.text(&blocks.root, None), shows.as_str().unwrap());
    }
}
