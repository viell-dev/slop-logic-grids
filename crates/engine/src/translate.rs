//! Says a puzzle in plain conditions that a solver understands.
mod builder;
mod open;
mod pairs;
mod shapes;
mod simplify;
#[cfg(test)]
mod tests;
mod webs;

use builder::{Builder, NO, YES};
use logic_grids_rules::{Answer, Entry, Halted, Links, Mode, Puzzle, Result, Walker, Watch, Way};
use logic_grids_solver::{Condition, Literal, Model};
use open::{Held, Open};

/// A puzzle as the solver sees it.
pub struct Translation<'a> {
    /// What the solver is asked. What the player enters tells two of its answers apart.
    pub model: Model,
    puzzle: &'a Puzzle,
    held: Vec<Vec<Option<Held>>>,
}

/// Says a puzzle in conditions. With `short`, rules about few places get shorter ones. Otherwise
/// they go the same way as all others, which the tests compare.
///
/// # Errors
/// When `stop` says so, or a rule can't be said.
pub fn translate<'a>(
    puzzle: &'a Puzzle,
    short: bool,
    stop: &dyn Fn() -> bool,
) -> std::result::Result<Translation<'a>, Halted> {
    translate_rules(puzzle, &puzzle.required(), None, short, stop)
}

/// The same for only some of the rules, by their position. With `broken`, at least one of those must
/// not hold.
///
/// # Errors
/// When `stop` says so, or a rule can't be said.
pub fn translate_rules<'a>(
    puzzle: &'a Puzzle,
    hold: &[usize],
    broken: Option<&[usize]>,
    short: bool,
    stop: &dyn Fn() -> bool,
) -> std::result::Result<Translation<'a>, Halted> {
    let watch = Watch::new(stop);
    let open = Open::new(puzzle, Builder::new(&watch), short);
    let open = open.map_err(|why| Halted { why, rule: None })?;
    let walker = Walker::new(puzzle, &open);
    // A wall inside of an area is an error, whether or not a rule asks about the areas.
    for (k, areas) in puzzle.areas().iter().enumerate() {
        if matches!(areas.links, Links::Walls(_)) {
            let exact = walker.web(k).and_then(|web| web.web.say_exact(&open.model));
            exact.map_err(|why| Halted { why, rule: None })?;
        }
    }
    for &k in hold {
        let require = || -> Result<()> {
            for case in walker.cases(&puzzle.rules()[k], Way::Required)? {
                open.require(&case.on, &case.holds)?;
            }
            Ok(())
        };
        require().map_err(|why| Halted { why, rule: Some(k) })?;
    }
    if let Some(broken) = broken {
        let mut breaks = vec![];
        for &k in broken {
            let mut look = || -> Result<()> {
                for case in walker.cases(&puzzle.rules()[k], Way::Refused)? {
                    breaks.push(open.and(&[case.on, open.not(case.holds)])?);
                }
                Ok(())
            };
            look().map_err(|why| Halted { why, rule: Some(k) })?;
        }
        let any = open.or(&breaks);
        any.and_then(|any| open.require(&open.truth(true), &any))
            .map_err(|why| Halted { why, rule: None })?;
    }
    drop(walker);
    let Open { model, held, .. } = open;
    Ok(Translation {
        model: simplify::finish(model),
        puzzle,
        held,
    })
}

impl Translation<'_> {
    /// Reads an answer of the solver, with the hidden layers.
    #[must_use]
    pub fn read(&self, found: &logic_grids_solver::Answer) -> Answer {
        let entry = |held: &Option<Held>| match held.as_ref()? {
            Held::Printed(entry) => Some(*entry),
            Held::Truth(lit) => Some(Entry::Truth(found.holds(*lit))),
            Held::Number { int, there, .. } => {
                found.holds(*there).then(|| Entry::Number(found.ints[*int]))
            }
        };
        Answer(
            self.held
                .iter()
                .map(|list| list.iter().map(entry).collect())
                .collect(),
        )
    }

    /// The same question, with the solution fixed to an answer. Only its hidden layers are still
    /// open.
    #[must_use]
    pub fn fixed(&self, answer: &Answer) -> Model {
        let mut model = self.model.clone();
        for (layer, held) in self.puzzle.layers().iter().zip(&self.held) {
            if layer.hidden {
                continue;
            }
            for (k, held) in held.iter().enumerate() {
                let Some(held) = held else { continue };
                let says = says(layer.values.as_deref(), held, answer.at(layer.index, k));
                model
                    .conditions
                    .extend(says.into_iter().map(|lit| Condition::Or(vec![lit])));
            }
        }
        model
    }
}

/// What holds when this stands on a place.
fn says(numbers: Option<&[i32]>, held: &Held, entry: Option<Entry>) -> Vec<Literal> {
    match (held, entry) {
        (Held::Printed(printed), _) if entry == Some(*printed) => vec![YES],
        (Held::Truth(lit), Some(Entry::Truth(yes))) => vec![if yes { *lit } else { -lit }],
        (Held::Number { there, .. }, None) => vec![-there],
        (Held::Number { there, values, .. }, Some(Entry::Number(number))) => {
            let k = numbers
                .unwrap_or_default()
                .iter()
                .position(|&own| own == number);
            vec![*there, k.map_or(NO, |k| values[k])]
        }
        _ => vec![NO],
    }
}
