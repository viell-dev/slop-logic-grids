//! Makes up boards, with rules that may or may not fit together.
use crate::chances::Chances;
use crate::writer::{Scope, Writer};
use logic_grids_engine::rules::{
    Answer, Entry, Halt, Layer, Links, Plain, Puzzle, Spot, Walker, Watch, check,
};
use serde_json::{Value, json};

/// A kind of grid, how wide and high it is, and how many levels it has.
pub type Size = (&'static str, i32, i32, i32);

/// Small enough to try every answer.
pub const TINY: [Size; 9] = [
    ("square", 2, 2, 1),
    ("square", 3, 1, 1),
    ("square", 3, 2, 1),
    ("triangle", 2, 2, 1),
    ("triangle", 3, 1, 1),
    ("hexagon", 2, 2, 1),
    ("hexagon", 2, 3, 1),
    ("square", 2, 1, 2),
    ("hexagon", 2, 1, 2),
];
/// Too large for that.
pub const ORDINARY: [Size; 8] = [
    ("square", 5, 5, 1),
    ("square", 6, 6, 1),
    ("square", 8, 8, 1),
    ("triangle", 5, 5, 1),
    ("triangle", 7, 7, 1),
    ("hexagon", 5, 5, 1),
    ("hexagon", 7, 7, 1),
    ("square", 3, 3, 3),
];

/// A mistake in a file that a program made up is a mistake in that program.
///
/// # Panics
/// When the puzzle has any problem.
#[must_use]
pub fn read(file: &Value) -> Puzzle {
    Puzzle::read(&file.to_string()).unwrap_or_else(|problems| panic!("{file}: {problems:?}"))
}
fn with_rules(board: &Value, rules: &[Value]) -> Value {
    let mut file = board.clone();
    file["rules"] = rules.into();
    file
}

/// A board with a few layers, and what is printed on it.
fn random_board(by: &mut Chances, sizes: &[Size]) -> Value {
    let &(kind, wide, high, levels) = by.pick(sizes);
    let mut layers = json!({});
    if by.percent(75) {
        layers["digit"] = if by.percent(15) {
            // Numbers far apart become other conditions than those that are close together.
            json!({ "on": "cell", "values": by.pick(&[vec![0, 50], vec![-45, 1, 30]]) })
        } else {
            let from = by.pick(&[-1, 0, 1]);
            json!({ "on": "cell", "from": from, "to": from + by.pick(&[1, 2]) })
        };
        if by.percent(40) {
            layers["digit"]["empty"] = true.into();
        }
    }
    if by.percent(50) || layers == json!({}) {
        layers["shade"] = json!({ "on": "cell" });
    }
    if by.percent(35) {
        layers["wall"] = json!({ "on": by.pick(&["side", "inner side"]) });
    }
    if by.percent(30) {
        layers["secret"] = if by.percent(60) {
            json!({ "on": "cell", "hidden": true })
        } else {
            json!({ "on": "inner side", "from": 1, "to": 2, "hidden": true })
        };
    }
    let mut board = json!({
        "version": 1,
        "grid": { "kind": kind, "wide": wide, "high": high, "levels": levels },
        "layers": layers,
        "rules": [],
    });
    let empty = read(&board);
    let names = &empty.grid().names;
    let clues = by.some(&names[Spot::Cell], 40).into_iter();
    let clues: Value = clues.map(|cell| (cell, Value::from(by.below(4)))).collect();
    let count = by.below(3);
    let group = |_| json!({ "cells": by.some(&names[Spot::Cell], 60), "size": by.below(4) });
    let groups: Vec<_> = (0..count).map(group).collect();
    board["marks"] = json!({
        "dot": { "on": "side", "at": by.some(&names[Spot::Side], 30) },
        "clue": { "on": "cell", "at": clues },
        "tile": { "on": "cell", "at": [], "shape": random_shape(by) },
    });
    board["sets"] = json!({ "group": groups });
    board
}
/// Up to six cells, which may lie apart.
fn random_shape(by: &mut Chances) -> Vec<[usize; 3]> {
    let lines = 0..1 + by.below(2);
    let stretch = |line| {
        let first = by.below(3);
        [line, first, first + by.below(3)]
    };
    lines.map(stretch).collect()
}
/// Adds areas to every other board.
fn add_areas(board: &mut Value, writer: &mut Writer) {
    if writer.by.percent(50) {
        let walls = board["layers"]["wall"]["on"] == "inner side";
        board["areas"] = writer.areas(walls);
    }
}

/// A tiny puzzle with any rules at all. Many contradict each other, or say nothing.
#[must_use]
pub fn random_puzzle(seed: u64) -> Value {
    let mut by = Chances::new(seed);
    let mut board = random_board(&mut by, &TINY);
    let empty = read(&board);
    let mut writer = Writer::new(by, &empty);
    add_areas(&mut board, &mut writer);
    let claims = usize::from(writer.by.percent(30));
    let all = claims + 1 + writer.by.below(3);
    let rule = |k: usize| {
        let deep = 1 + writer.by.below(3);
        writer.rule(deep, k < claims)
    };
    let rules: Vec<_> = (0..all).map(rule).collect();
    with_rules(&board, &rules)
}

/// A puzzle whose rules all hold for one random answer, so that it has at least that one.
///
/// # Panics
/// When this program or the engine has a mistake.
#[must_use]
pub fn planted_puzzle(seed: u64, sizes: &[Size]) -> (Value, Answer) {
    let mut by = Chances::new(seed);
    let mut board = random_board(&mut by, sizes);
    let empty = read(&board);
    let mut writer = Writer::new(by, &empty);
    add_areas(&mut board, &mut writer);
    let answer = random_answer(&mut writer.by, &read(&board));

    let mut rules: Vec<Value> = vec![];
    for _ in 0..12 {
        if rules.len() >= 3 {
            break;
        }
        let deep = 1 + writer.by.below(3);
        let last = rules.len();
        if writer.by.percent(50) {
            let tree = writer.number(&Scope::default(), deep);
            rules.push(json!({ "must": ["=", tree, 0] }));
            let value = first_number(&read(&with_rules(&board, &rules)), &answer);
            rules.pop();
            let how = *writer.by.pick(&["=", "=", "=", "=", "<=", ">="]);
            // A larger number can't be written into a rule.
            rules.extend(
                value
                    .filter(|value| value.abs() <= 1_000_000)
                    .map(|value| json!({ "must": [how, tree, value] })),
            );
            continue;
        }
        rules.push(writer.rule(deep, false));
        let broken = check(&read(&with_rules(&board, &rules)), &answer, &|| false);
        if broken.as_ref().is_ok_and(Vec::is_empty) {
            continue;
        }
        writer.forget(&rules[last]);
        let rule = rules.pop().expect("it was added");
        if broken.is_ok() && rule["each"].is_null() {
            rules.push(json!({ "must": ["not", rule["must"]] }));
        }
    }
    (with_rules(&board, &rules), answer)
}

/// The number that the last rule compares first.
fn first_number(puzzle: &Puzzle, answer: &Answer) -> Option<i64> {
    let watch = Watch::new(&|| false);
    let plain = Plain::new(answer, &watch);
    let must = &puzzle.rules().last()?.must;
    match Walker::new(puzzle, &plain).number(must.tree(0), &[]) {
        Ok(number) => number,
        Err(Halt::CannotSay(_)) => None,
        Err(halt) => unreachable!("nothing stops this: {halt:?}"),
    }
}

fn random_answer(by: &mut Chances, puzzle: &Puzzle) -> Answer {
    let mut fill = |layer: &Layer| {
        let options = layer.options();
        let places = layer.lies.iter();
        places
            .map(|&lies| lies.then(|| *by.pick(&options)).flatten())
            .collect()
    };
    let mut answer = Answer(puzzle.layers().iter().map(&mut fill).collect());
    // Walls that are drawn at random end somewhere inside of an area, so they go around cells of two
    // colours instead.
    for areas in puzzle.areas() {
        let Links::Walls(walls) = areas.links else {
            continue;
        };
        let grid = puzzle.grid();
        let colours: Vec<_> = grid.names[Spot::Cell]
            .iter()
            .map(|_| by.percent(50))
            .collect();
        for side in puzzle.layers()[walls].places() {
            let cells = &grid.at[Spot::Side][Spot::Cell][side.index];
            let wall = colours[cells[0]] != colours[cells[1]];
            answer.0[walls][side.index] = Some(Entry::Truth(wall));
        }
    }
    answer
}
