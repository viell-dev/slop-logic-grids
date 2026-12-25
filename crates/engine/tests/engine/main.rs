//! What the engine says about puzzles that were worked out by hand, or by trying every answer.
mod areas;
mod build;
#[path = "../../../rules/tests/cases/mod.rs"]
mod cases;
mod clash;
mod compare;
mod json;
mod mixed;
mod offers;
mod order;
mod pieces;
mod possible;
mod prove;
mod puzzles;
mod ready;
mod recognise;
mod together;
mod why;

use logic_grids_engine::rules::{Answer, Puzzle, every_answer};
use logic_grids_engine::solver::{Model, solve};
use logic_grids_engine::{Translation, Verdict, prove, translate};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

fn read(file: &Value) -> Puzzle {
    Puzzle::read(&file.to_string()).unwrap_or_else(|problems| panic!("{file}: {problems:?}"))
}
/// A puzzle on some grid, with whatever else the file holds.
fn puzzle(grid: (&str, i32, i32), rest: &Value) -> Value {
    let (kind, wide, high) = grid;
    let mut file = json!({ "version": 1, "grid": { "kind": kind, "wide": wide, "high": high } });
    for (name, value) in rest.as_object().unwrap() {
        file[name] = value.clone();
    }
    file
}

/// Gives up after far more time than anything here takes.
fn within(seconds: u64) -> impl Fn() -> bool {
    let until = Instant::now() + Duration::from_secs(seconds);
    move || Instant::now() > until
}
fn verdict(file: &Value) -> Verdict {
    prove(&read(file), &within(60))
}
/// How many answers the solver finds, up to two.
fn solutions(model: &Model) -> usize {
    let outcome = solve(model, &within(60)).unwrap();
    assert!(!outcome.stopped);
    outcome.answers.len()
}
/// A puzzle in conditions, with and without the shorter ways to say rules about few places.
fn conditions(puzzle: &Puzzle) -> [Translation<'_>; 2] {
    [true, false].map(|short| translate(puzzle, short, &|| false).unwrap())
}
/// Whether the conditions hold for an answer. Both ways to say them have to agree.
fn fit(conditions: &[Translation; 2], answer: &Answer) -> bool {
    let [short, long] = conditions
        .each_ref()
        .map(|one| solutions(&one.fixed(answer)) == 1);
    assert_eq!(short, long, "with and without shorter ways: {answer:?}");
    short
}

/// How many answers there are, by trying them all. The verdict has to be the same.
fn count(file: &Value) -> usize {
    let every = every_answer(&read(file), &|| false).unwrap();
    match verdict(file) {
        Verdict::None => assert_eq!(every.len(), 0),
        Verdict::One(_) => assert_eq!(every.len(), 1),
        Verdict::More(..) => assert!(every.len() > 1),
        Verdict::Unknown { why, .. } => panic!("{why:?}"),
    }
    every.len()
}
/// The same, but every way to fill in the board is also held against the conditions, right or not.
fn agree(file: &Value) -> usize {
    let puzzle = read(file);
    let said = conditions(&puzzle);
    let right = every_answer(&puzzle, &|| false).unwrap();
    let mut free = file.clone();
    free["rules"] = json!([]);
    free["areas"] = json!({});
    for answer in every_answer(&read(&free), &|| false).unwrap().keys() {
        let is_right = right.contains_key(answer);
        assert_eq!(fit(&said, answer), is_right, "{answer:?} in {file}");
    }
    count(file)
}
