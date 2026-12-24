//! Finds a few rules that can't all hold together, when a puzzle has no answer.
use crate::prove::STOPPED;
use crate::translate::{Said, translate_apart};
use logic_grids_rules::{Broken, Halted, Puzzle, What};
use logic_grids_solver::Clash;

/// Why a puzzle has no answer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Blame {
    /// It has one.
    Nobody,
    Rules {
        /// Rules that can't all hold together, with the places where they get in each other's way.
        /// A rule about areas names none, because there are no areas without an answer. No rules are
        /// left if there would be no answer even without them.
        rules: Vec<Broken>,
        /// Whether all of them are needed for that, and every place. Otherwise the search was
        /// stopped.
        least: bool,
    },
    /// It could not be told.
    Unknown(Halted),
}

/// Looks for a few rules that can't all hold together. What is printed of the solution counts.
/// `stop` is asked often. What was found until then still holds, but can be more than it takes.
///
/// # Panics
/// When there is a mistake in the engine.
#[must_use]
pub fn clash(puzzle: &Puzzle, stop: &dyn Fn() -> bool) -> Blame {
    let rules = puzzle.required();
    let (translation, said) = match translate_apart(puzzle, &rules, stop) {
        Ok(translated) => translated,
        Err(why) => return Blame::Unknown(why),
    };
    let about = |rule: usize| said.iter().filter(move |one| one.rule == rule);
    let wishes: Vec<Vec<_>> = rules
        .iter()
        .map(|&rule| about(rule).map(|one| one.when).collect())
        .collect();
    let found = logic_grids_solver::clash(&translation.model, &wishes, stop);
    match found.unwrap_or_else(|invalid| panic!("the solver was asked nonsense: {invalid}")) {
        Clash::Nothing => Blame::Nobody,
        Clash::Unknown => Blame::Unknown(STOPPED),
        Clash::Between { literals, least } => {
            let blamed = |rule: usize| {
                let said = about(rule).filter(|Said { when, .. }| literals.contains(when));
                let places: Vec<_> = said.map(|one| one.place).collect();
                (!places.is_empty()).then(|| Broken {
                    what: What::Rule(rule),
                    places: places.into_iter().flatten().collect(),
                })
            };
            Blame::Rules {
                rules: rules.iter().copied().filter_map(blamed).collect(),
                least,
            }
        }
    }
}
