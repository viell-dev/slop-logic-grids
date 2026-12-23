//! A few of the long tests, so that every change gets some of them.
use logic_grids_engine::rules::Piece;
use logic_grids_trials::Outcome;
use logic_grids_trials::boards::{ORDINARY, planted_puzzle, random_puzzle, read};
use logic_grids_trials::every::compare;
use serde_json::Value;
use std::collections::BTreeSet;

#[test]
fn random_puzzles_get_the_verdict_that_trying_every_answer_gives() {
    let outcomes: BTreeSet<_> = (0..300)
        .map(|seed| compare(seed).unwrap_or_else(|text| panic!("{seed}: {text}")))
        .collect();
    for outcome in [Outcome::None, Outcome::One, Outcome::More] {
        assert!(outcomes.contains(&outcome), "{outcome:?}");
    }
    assert!(!outcomes.contains(&Outcome::TooSlow));
}
#[test]
fn a_seed_gives_the_same_puzzle_again() {
    assert_eq!(random_puzzle(7), random_puzzle(7));
    assert_ne!(random_puzzle(7), random_puzzle(8));
}
#[test]
fn every_piece_comes_up() {
    fn names(tree: &Value, found: &mut BTreeSet<String>) {
        if let Value::Array(list) = tree {
            found.extend(list.first().and_then(Value::as_str).map(Into::into));
            for part in list {
                names(part, found);
            }
        }
    }
    let mut found = BTreeSet::new();
    for seed in 0..600 {
        for rule in random_puzzle(seed)["rules"].as_array().unwrap() {
            names(&rule["must"], &mut found);
            names(&rule["each"][1], &mut found);
        }
    }
    let missing = Piece::ALL.iter().filter(|one| !found.contains(one.name()));
    assert_eq!(missing.collect::<Vec<_>>(), Vec::<&Piece>::new());
}
#[test]
fn larger_boards_can_be_read() {
    for seed in 0..50 {
        let (file, answer) = planted_puzzle(seed, &ORDINARY);
        assert_eq!(answer.0.len(), read(&file).layers().len());
    }
}
