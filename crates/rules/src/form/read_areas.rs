//! Reads what makes some areas.
use super::problem::{Problem, Report, step};
use super::puzzle::{Areas, Links, Puzzle};
use super::read::quote;
use super::read_tree::TreeReader;
use super::slot::Slot;
use super::sort::{Kind, Sort};
use super::spell::Spellings;
use super::tree::Node;
use crate::grids::Spot;
use serde_json::{Map, Value};
use std::cell::RefCell;

/// Collects everything that doesn't fit. What it gives is only of use if nothing did.
pub fn read_areas(
    puzzle: &Puzzle,
    name: &str,
    file: &Map<String, Value>,
    problems: &RefCell<Vec<Problem>>,
    spellings: &Spellings,
) -> Areas {
    let report = Report {
        problems,
        rule: None,
        areas: Some(name),
        filled: None,
    };
    let fail = |text: &str, path: &[_]| report.fail::<()>(text, path);
    let known = ["walls", "same", "join", "of"];
    for key in file.keys().filter(|key| !known.contains(&&key[..])) {
        fail(&format!("Areas have no '{key}'."), &[key[..].into()]);
    }
    let given = known.map(|key| file.contains_key(key));
    if given[..3].iter().filter(|&&given| given).count() > 1 {
        fail(
            "Take only one of 'walls', 'same' and 'join' for the same areas.",
            &[],
        );
    }
    if !given.contains(&true) {
        fail(
            "Say what makes these areas: 'walls', 'same', 'join' or 'of'.",
            &[],
        );
    }

    let trees = TreeReader {
        puzzle,
        report: &report,
        spellings,
        others: None,
        samples: &[],
    };
    let read = |key: &str, spot: Spot, want: Slot| -> Option<Node> {
        let needs = match want.is {
            super::slot::Takes::Value => "what is the same",
            _ => "what has to hold",
        };
        let complaint = format!(
            "'{key}' needs a new name for a {}, and {needs} for it.",
            spot.word()
        );
        let path = [key.into()];
        let (own, tree) = trees.read_named(file.get(key)?, &path, &complaint)?;
        let scope = vec![(own?.into(), Some(Sort::Place(Kind::Spot(spot))))];
        trees.read(Some(tree), &want, &scope, &step(&path, 1))
    };
    let walls = file
        .get("walls")
        .and_then(|walls| read_walls(puzzle, walls, &report));
    let same = read("same", Spot::Cell, Slot::VALUE);
    let join = read("join", Spot::Side, Slot::TRUTH);
    let of = read("of", Spot::Cell, Slot::TRUTH);
    let is_open = |node: &Option<Node>| node.as_ref().is_some_and(|node| node.open);
    Areas {
        name: name.into(),
        open: walls.is_some() || [&same, &join, &of].into_iter().any(is_open),
        links: match (walls, same, join) {
            (Some(walls), ..) => Links::Walls(walls),
            (_, Some(same), _) => Links::Same(same),
            (.., Some(join)) => Links::Join(join),
            _ => Links::All,
        },
        of,
    }
}

fn read_walls(puzzle: &Puzzle, walls: &Value, report: &Report) -> Option<usize> {
    let path = ["walls".into()];
    if walls.is_null() {
        return report.gap("a layer", &path);
    }
    let Some(layer) = puzzle.layers.iter().find(|layer| walls == &layer.name) else {
        return report.fail(
            format!("The puzzle has no layer called {}.", quote(Some(walls))),
            &path,
        );
    };
    let is_inner = |place: super::puzzle::Place| puzzle.grid.inner[Spot::Side][place.index];
    if layer.values.is_some() || layer.on != Kind::SIDE || !layer.places().all(is_inner) {
        let name = &layer.name;
        let text = format!(
            "'{name}' cannot be the walls of areas. They have to be a yes or no on inner sides."
        );
        return report.fail(text, &path);
    }
    Some(layer.index)
}
