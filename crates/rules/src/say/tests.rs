use super::*;
use serde_json::json;

fn say(board: &Puzzle, tree: &Value) -> String {
    let teller = Teller::new(board, &[]);
    let words = match teller.tree(tree, &vec![], 1) {
        Said::Number(number) => number.is.words,
        Said::Truth(truth) => truth.yes.words,
        Said::One(one) => one.is.words,
        Said::Many(many) => many.the(),
        Said::Nothing => GAP.into(),
    };
    teller.finish(&words)
}

/// Whoever reads a rule has to see all of its parts, and where one is missing.
#[test]
fn the_words_of_a_piece_show_all_its_parts() {
    let file = json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 2, "high": 2 },
        "layers": { "digit": { "on": "cell", "from": 1, "to": 3 } },
        "marks": {
            "dot": { "on": "cell", "at": [] },
            "bend": { "on": "cell", "at": [], "shape": [[0, 0, 1], [1, 0, 0]] },
        },
        "sets": { "cage": [{ "cells": ["f:0,0"], "goal": 4 }] },
    });
    let board = read_board(file.as_object().unwrap()).unwrap();
    let example = |slot: &Slot| match slot.is {
        Takes::New { .. } => json!("x"),
        Takes::Place => json!(["first", ["every", "cell"]]),
        Takes::Places => json!(["every", "side"]),
        Takes::Number | Takes::Value => json!(7),
        Takes::Truth => json!(true),
        Takes::Word(_, words) => {
            let words = words.all(&board.grid);
            // The first one can be what is meant without a word.
            json!(words[if slot.optional { words.len() - 1 } else { 0 }])
        }
        Takes::Name(things) => json!(match things[0] {
            Thing::Layer => "digit",
            Thing::Mark => "dot",
            Thing::Shape => "bend",
            Thing::Set => "cage",
            Thing::Field => "goal",
            Thing::Areas => "room",
            Thing::Rule => "other",
        }),
    };
    for piece in Piece::ALL {
        let takes = piece.takes();
        let mut full = vec![json!(piece.name())];
        full.extend(takes.iter().map(example));
        let all = say(&board, &json!(full));
        assert!(!all.contains(GAP), "{all}");
        for (k, slot) in takes.iter().enumerate() {
            if matches!(slot.is, Takes::New { .. }) {
                continue;
            }
            let mut gap = full.clone();
            gap[k + 1] = Value::Null;
            let gap = say(&board, &json!(gap));
            // One that can be left out says nothing then.
            assert!(gap.contains(GAP) != slot.optional, "{gap}");
            if slot.optional {
                let without = say(&board, &json!(full[..=k]));
                assert!(!without.contains(GAP) && without != all, "{without}");
            }
        }
    }
}

#[test]
fn several_of_a_thing_have_their_own_word() {
    for (one, many) in [
        ("cell", "cells"),
        ("box", "boxes"),
        ("guess", "guesses"),
        ("branch", "branches"),
        ("diary", "diaries"),
        ("key", "keys"),
        ("y", "ys"),
        ("row or column", "rows and columns"),
        ("row, column or box", "rows, columns and boxes"),
        ("clue in a ring", "clues in a ring"),
        ("line without a clue", "lines without a clue"),
        ("berry (2)", "berries (2)"),
    ] {
        assert_eq!(plural(one), many);
    }
}
