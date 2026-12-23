//! Works out whether an answer obeys the rules. It knows nothing about solving.
mod plain;

pub use plain::{Plain, PlainWeb};

use crate::form::{Answer, Areas, Entry, Layer, Links, Place, Puzzle};
use crate::grids::Spot;
use crate::walk::{Halt, Mode, Read, Result, Walker, Way};
use crate::watch::Watch;
use std::collections::BTreeMap;

/// What an answer breaks, with the places where.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Broken {
    pub what: What,
    /// None if a rule about the whole puzzle is broken.
    pub places: Vec<Place>,
}

/// The number is a position in the file.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum What {
    Rule(usize),
    /// This layer is not filled in, or holds something that it can't.
    Layer(usize),
    /// There is a wall inside of one of these areas.
    Areas(usize),
}

/// Why something could not be worked out, and in which rule that came up.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Halted {
    pub why: Halt,
    pub rule: Option<usize>,
}

/// Whether a place of a layer holds something that it can hold, and what is printed there.
fn fits(layer: &Layer, index: usize, entry: Option<Entry>) -> bool {
    if layer.known[index].is_some() {
        return entry == layer.known[index];
    }
    match (&layer.values, entry) {
        (None, Some(Entry::Truth(_))) => true,
        (Some(values), Some(Entry::Number(number))) => values.contains(&number),
        (Some(_), None) => layer.empty,
        _ => false,
    }
}

/// What an answer breaks. The answer has to hold the hidden layers too.
///
/// # Errors
/// When `stop` says so, or a rule gives numbers that are too large to work with.
pub fn check(
    puzzle: &Puzzle,
    answer: &Answer,
    stop: &dyn Fn() -> bool,
) -> std::result::Result<Vec<Broken>, Halted> {
    check_rules(puzzle, &puzzle.required(), answer, stop)
}

/// What an answer breaks when only these rules have to hold, by their position. Claims among them
/// have to hold as well.
///
/// # Errors
/// When `stop` says so, or a rule gives numbers that are too large to work with.
pub fn check_rules(
    puzzle: &Puzzle,
    rules: &[usize],
    answer: &Answer,
    stop: &dyn Fn() -> bool,
) -> std::result::Result<Vec<Broken>, Halted> {
    let mut broken = vec![];
    let mut add = |what, places: Vec<Place>| broken.push(Broken { what, places });
    for (k, layer) in puzzle.layers.iter().enumerate() {
        let wrong = |place: &Place| !fits(layer, place.index, answer.at(k, place.index));
        let places: Vec<_> = layer.places().filter(wrong).collect();
        if !places.is_empty() {
            add(What::Layer(k), places);
        }
    }
    let watch = Watch::new(stop);
    let plain = Plain::new(answer, &watch);
    let walker = Walker::new(puzzle, &plain);
    for (k, areas) in puzzle.areas.iter().enumerate() {
        let places = stray_walls(&walker, k, areas).map_err(|why| Halted { why, rule: None })?;
        if !places.is_empty() {
            add(What::Areas(k), places);
        }
    }
    for &k in rules {
        let cases = walker
            .cases(&puzzle.rules[k], Way::Required)
            .map_err(|why| Halted { why, rule: Some(k) })?;
        let wrong: Vec<_> = cases
            .into_iter()
            .filter(|case| case.on && !case.holds)
            .collect();
        if !wrong.is_empty() {
            add(
                What::Rule(k),
                wrong.into_iter().filter_map(|case| case.place).collect(),
            );
        }
    }
    Ok(broken)
}

/// Walls that don't lie between two different areas.
fn stray_walls(walker: &Walker<Plain>, k: usize, areas: &Areas) -> Result<Vec<Place>> {
    let Links::Walls(walls) = areas.links else {
        return Ok(vec![]);
    };
    let (mode, puzzle) = (walker.mode, walker.puzzle);
    let walls = &puzzle.layers[walls];
    let web = walker.web(k)?;
    let mut stray = vec![];
    for side in walls.places() {
        let beside = &puzzle.grid.at[Spot::Side][Spot::Cell][side.index];
        if matches!(mode.value(walls, side.index)?, Read::Truth(true))
            && mode.together(&web.web, beside[0], beside[1])?
        {
            stray.push(side);
        }
    }
    Ok(stray)
}

/// Every answer that a player could tell apart, by what they see of it. It is found by trying
/// everything, so this is only for tiny puzzles. It is the yardstick for everything else: it knows
/// the rules, and nothing about solving.
///
/// # Errors
/// When `stop` says so, or a rule gives numbers that are too large to work with.
pub fn every_answer(puzzle: &Puzzle, stop: &dyn Fn() -> bool) -> Result<BTreeMap<Answer, Answer>> {
    let watch = Watch::new(stop);
    let rules = puzzle.required();
    let mut answer = Answer::printed(puzzle);
    let mut open = vec![];
    for (k, layer) in puzzle.layers.iter().enumerate() {
        let options = layer.options();
        for place in layer
            .places()
            .filter(|place| layer.known[place.index].is_none())
        {
            open.push((k, place.index, options.clone(), 0));
        }
    }
    for (k, index, options, _) in &open {
        answer.0[*k][*index] = options[0];
    }
    let mut found = BTreeMap::new();
    loop {
        if obeys(puzzle, &rules, &answer, &watch)? {
            found
                .entry(answer.seen(puzzle))
                .or_insert_with(|| answer.clone());
        }
        // Counts on, with one digit for every open place.
        let next = open.iter_mut().find_map(|(k, index, options, now)| {
            *now = (*now + 1) % options.len();
            answer.0[*k][*index] = options[*now];
            (*now > 0).then_some(())
        });
        if next.is_none() {
            return Ok(found);
        }
    }
}

fn obeys(puzzle: &Puzzle, rules: &[usize], answer: &Answer, watch: &Watch) -> Result<bool> {
    let plain = Plain::new(answer, watch);
    let walker = Walker::new(puzzle, &plain);
    for (k, areas) in puzzle.areas.iter().enumerate() {
        if !stray_walls(&walker, k, areas)?.is_empty() {
            return Ok(false);
        }
    }
    for &rule in rules {
        if walker
            .cases(&puzzle.rules[rule], Way::Required)?
            .iter()
            .any(|case| case.on && !case.holds)
        {
            return Ok(false);
        }
    }
    Ok(true)
}
