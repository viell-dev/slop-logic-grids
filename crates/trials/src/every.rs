//! Compares the engine with trying every answer.
use crate::boards::{TINY, planted_puzzle, random_puzzle, read};
use crate::chances::Chances;
use crate::{Outcome, demand, print, within};
use logic_grids_engine::rules::{Answer, Halt, Puzzle, every_answer};
use logic_grids_engine::solver::{Model, solve};
use logic_grids_engine::{Judgement, Verdict, judge, prove, translate};
use serde_json::Value;
use std::collections::BTreeMap;

/// What the checker finds by trying everything: what the player sees, with the whole answer.
type Every = BTreeMap<Answer, Answer>;

/// So many answers are tried at most.
const MOST: usize = 2_000;
/// The solver has far more time than such puzzles take.
const SECONDS: u64 = 20;

/// Compares the verdict on a random puzzle with what trying every answer gives, and then asks about
/// single answers.
///
/// # Errors
/// When they don't agree.
pub fn compare(seed: u64) -> Result<Outcome, String> {
    let mut file = if seed.is_multiple_of(3) {
        random_puzzle(seed)
    } else {
        planted_puzzle(seed, &TINY).0
    };
    let mut by = Chances::new(!seed);
    let (outcome, mut every) = compare_file(&file, &mut by)?;
    // Rules without any answer tell little, so the last one goes until there is one.
    while every == Some(0)
        && file["rules"]
            .as_array()
            .is_some_and(|rules| rules.len() > 1)
    {
        file["rules"].as_array_mut().and_then(Vec::pop);
        every = compare_file(&file, &mut by)?.1;
    }
    Ok(outcome)
}

/// Gives the outcome, and how many answers there are if the engine could tell.
fn compare_file(file: &Value, by: &mut Chances) -> Result<(Outcome, Option<usize>), String> {
    let mut file = file.clone();
    print_some(&mut file, by);
    let puzzle = read(&file);
    let every = match every_answer(&puzzle, &|| false) {
        Ok(every) => every,
        Err(Halt::CannotSay(_)) => return Ok((Outcome::CannotSay, None)),
        Err(halt) => return Err(format!("the checker gave up: {halt:?}")),
    };
    let right = Outcome::of(every.len());
    let verdict = prove(&puzzle, &within(SECONDS));
    let outcome = Outcome::from(&verdict);
    if outcome.is_unknown() {
        return Ok((outcome, None));
    }
    demand(outcome == right, || {
        format!("{} answers, but the verdict is {outcome:?}", every.len())
    })?;
    if let Verdict::One(one) | Verdict::More(one, _) = &verdict {
        demand(every.contains_key(&one.seen(&puzzle)), || {
            format!("{one:?} is no answer")
        })?;
    }
    said_the_long_way(&puzzle, every.len())?;
    if every.is_empty() {
        return Ok((outcome, Some(0)));
    }
    single_answers(&puzzle, &every, by)?;
    if every.len() > 1 {
        return Ok((print_answer(file, &puzzle, &every, by)?, Some(every.len())));
    }
    Ok((outcome, Some(1)))
}

/// Prints something at random until few enough answers are left to try them all.
fn print_some(file: &mut Value, by: &mut Chances) {
    let puzzle = read(file);
    let mut open = vec![];
    for layer in puzzle.layers() {
        let options = layer.options();
        open.extend(layer.places().map(|place| (layer, place, options.clone())));
    }
    let ways = |open: &[(_, _, Vec<_>)]| {
        let count = open.iter().map(|(.., options)| options.len());
        count.fold(1, usize::saturating_mul)
    };
    while ways(&open) > MOST {
        let (layer, place, options) = open.swap_remove(by.below(open.len()));
        let printable: Vec<_> = options.into_iter().flatten().collect();
        let entry = *by.pick(&printable);
        print(file, &layer.name, &puzzle.name(place), entry);
    }
}
/// The answers that are left, up to two, or nothing when that takes too long.
fn solutions(model: &Model) -> Result<Option<usize>, String> {
    let found = solve(model, &within(SECONDS)).map_err(|invalid| invalid.to_string())?;
    Ok((!found.stopped).then_some(found.answers.len()))
}
/// Rules about few places have to mean the same when they are said like all others.
fn said_the_long_way(puzzle: &Puzzle, count: usize) -> Result<(), String> {
    let Ok(translation) = translate(puzzle, false, &within(SECONDS)) else {
        return Ok(());
    };
    let found = solutions(&translation.model)?;
    demand(found.is_none_or(|found| found == count.min(2)), || {
        format!("{count} answers, but {found:?} without shorter ways")
    })
}

/// Asks about some right answers, and about those that differ from them in one place.
fn single_answers(puzzle: &Puzzle, every: &Every, by: &mut Chances) -> Result<(), String> {
    let Ok(translation) = translate(puzzle, true, &within(SECONDS)) else {
        return Ok(());
    };
    let right: Vec<_> = every.values().collect();
    let seen = puzzle.layers().iter().filter(|layer| !layer.hidden);
    let open = seen.flat_map(|layer| {
        let places = layer.places().map(|place| place.index);
        let open = places.filter(|&index| layer.known[index].is_none());
        open.map(move |index| (layer, index))
    });
    let open: Vec<_> = open.collect();
    for k in 0..4 {
        let mut answer = (*by.pick(&right)).clone();
        if k > 0 && !open.is_empty() {
            let &(layer, index) = by.pick(&open);
            answer.0[layer.index][index] = *by.pick(&layer.options());
        }
        let expected = every.contains_key(&answer.seen(puzzle));
        let judged = judge(puzzle, &answer, &within(SECONDS));
        let right = match judged {
            Judgement::Right => Some(true),
            Judgement::Wrong => Some(false),
            Judgement::Unknown(_) => None,
        };
        demand(right.is_none_or(|right| right == expected), || {
            format!("{judged:?}, but {expected} is right for {answer:?}")
        })?;
        let found = solutions(&translation.fixed(&answer))?;
        demand(found.is_none_or(|found| (found == 1) == expected), || {
            format!("the conditions find {found:?}, but {expected} is right for {answer:?}")
        })?;
    }
    Ok(())
}

/// With one answer printed in part, others go away, until a single one is left at some point.
fn print_answer(
    mut file: Value,
    puzzle: &Puzzle,
    every: &Every,
    by: &mut Chances,
) -> Result<Outcome, String> {
    let answers: Vec<_> = every.values().collect();
    let answer = *by.pick(&answers);
    for layer in puzzle.layers().iter().filter(|layer| !layer.hidden) {
        for place in layer.places() {
            if let Some(entry) = answer.at(layer.index, place.index)
                && by.percent(60)
            {
                print(&mut file, &layer.name, &puzzle.name(place), entry);
            }
        }
    }
    let printed = read(&file);
    let left = every_answer(&printed, &|| false).map_err(|halt| format!("{halt:?}"))?;
    let outcome = Outcome::from(&prove(&printed, &within(SECONDS)));
    let agree = outcome.is_unknown() || outcome == Outcome::of(left.len());
    demand(agree && !left.is_empty(), || {
        let known = &file["known"];
        format!(
            "{} answers with {known}, but the verdict is {outcome:?}",
            left.len()
        )
    })?;
    Ok(outcome)
}
