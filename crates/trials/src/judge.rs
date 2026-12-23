//! Compares the engine with MiniZinc, on boards too large to try every answer.
use crate::boards::{ORDINARY, planted_puzzle, read};
use crate::chances::Chances;
use crate::minizinc::{self, Opinion};
use crate::{Outcome, demand, print, within};
use logic_grids_engine::rules::{Answer, Layer, Place, Puzzle, check};
use logic_grids_engine::{Verdict, prove};
use serde_json::Value;

const OUR_SECONDS: u64 = 5;
const THEIR_SECONDS: u64 = 10;

/// A place that isn't printed yet, and what the planted answer has there.
struct Open<'a> {
    layer: &'a Layer,
    place: Place,
}

/// Makes a puzzle with an answer, and prints more of that answer until no other is left, always
/// where the last two answers differ from it. The puzzle is compared just before and just after
/// that, and with one place printed falsely. `tell` hears how each comparison ended.
///
/// # Errors
/// When the two don't agree.
///
/// # Panics
/// When this program or the engine has a mistake.
pub fn narrow(
    seed: u64,
    solver: &str,
    stop: &dyn Fn() -> bool,
    tell: &mut dyn FnMut(&str),
) -> Result<(), String> {
    let mut by = Chances::new(!seed);
    let (mut file, planted) = planted_puzzle(seed, &ORDINARY);
    let mut before = None;
    while !stop() {
        let puzzle = read(&file);
        let verdict = prove(&puzzle, &within(OUR_SECONDS));
        let outcome = Outcome::from(&verdict);
        let (one, other) = match verdict {
            Verdict::Unknown { .. } => {
                tell(&format!("{outcome:?} for us"));
                return Ok(());
            }
            Verdict::None => return Err(format!("no answer with {}", file["known"])),
            Verdict::One(_) => {
                compare(&file, outcome, solver, tell)?;
                if let Some((file, outcome)) = before {
                    compare(&file, outcome, solver, tell)?;
                }
                return lie(file, &mut by, solver, tell);
            }
            Verdict::More(one, other) => (one, other),
        };
        let differs = |open: &Open| {
            let own = |answer: &Answer| answer.at(open.layer.index, open.place.index);
            own(&planted).is_some()
                && [&one, &other]
                    .iter()
                    .any(|found| own(found) != own(&planted))
        };
        let differs: Vec<_> = open(&puzzle).filter(differs).collect();
        // An empty place can't be printed as one, so some puzzles never get there.
        if differs.is_empty() {
            return compare(&file, outcome, solver, tell);
        }
        before = Some((file.clone(), outcome));
        for _ in 0..=by.below(3) {
            let Open { layer, place } = by.pick(&differs);
            let entry = planted
                .at(layer.index, place.index)
                .expect("only such places were picked");
            print(&mut file, &layer.name, &puzzle.name(*place), entry);
        }
    }
    Ok(())
}

/// The places that a player still has to fill in.
fn open(puzzle: &Puzzle) -> impl Iterator<Item = Open<'_>> {
    let seen = puzzle.layers().iter().filter(|layer| !layer.hidden);
    seen.flat_map(|layer| {
        let places = layer.places().map(move |place| Open { layer, place });
        places.filter(|open| open.layer.known[open.place.index].is_none())
    })
}

/// Prints anything at all on one more place of a puzzle with one answer.
fn lie(
    mut file: Value,
    by: &mut Chances,
    solver: &str,
    tell: &mut dyn FnMut(&str),
) -> Result<(), String> {
    let puzzle = read(&file);
    let open: Vec<_> = open(&puzzle).collect();
    if open.is_empty() {
        return Ok(());
    }
    let Open { layer, place } = by.pick(&open);
    let options: Vec<_> = layer.options().into_iter().flatten().collect();
    let name = puzzle.name(*place);
    print(&mut file, &layer.name, &name, *by.pick(&options));
    let ours = Outcome::from(&prove(&read(&file), &within(OUR_SECONDS)));
    compare(&file, ours, solver, tell)
}

fn compare(
    file: &Value,
    ours: Outcome,
    solver: &str,
    tell: &mut dyn FnMut(&str),
) -> Result<(), String> {
    if ours.is_unknown() {
        tell(&format!("{ours:?} for us"));
        return Ok(());
    }
    let puzzle = read(file);
    let Opinion { outcome, found } = match minizinc::ask(&puzzle, solver, THEIR_SECONDS) {
        Ok(opinion) => opinion,
        Err(text) => {
            let first = text.lines().next().unwrap_or_default();
            tell(&format!("MiniZinc failed: {first}"));
            return Ok(());
        }
    };
    for answer in &found {
        let broken = check(&puzzle, answer, &|| false).map_err(|halt| format!("{halt:?}"))?;
        demand(broken.is_empty(), || {
            format!("the checker refuses an answer of MiniZinc: {broken:?}")
        })?;
    }
    if outcome.is_unknown() {
        tell(&format!("{outcome:?} for MiniZinc"));
        return Ok(());
    }
    demand(outcome == ours, || {
        format!(
            "we say {ours:?}, and MiniZinc {outcome:?}, with {}",
            file["known"]
        )
    })?;
    tell(&format!("{ours:?}"));
    Ok(())
}
