//! Finds out whether two rules mean the same.
use crate::prove::{STOPPED, ask_any, ask_one};
use crate::translate::translate_rules;
use logic_grids_rules::{Answer, Halted, Puzzle, What, check_rules};

/// Two ways to say something, each with one or more rules of a puzzle. The rules go by their
/// position, and it makes no difference whether they are claims.
#[derive(Clone, Copy, Debug)]
pub struct Wordings<'a> {
    pub one: &'a [usize],
    pub other: &'a [usize],
    /// Rules that hold in any case, such as one that says what a hidden layer stands for. All rules
    /// that are not named here are left out.
    pub granted: &'a [usize],
}

/// How two wordings differ.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Difference {
    /// What obeys the first wording and not the other one.
    pub only_one: Found,
    /// What obeys the other wording and not the first one.
    pub only_other: Found,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Found {
    /// Proven: there is no such answer.
    Nothing,
    Example(Answer),
    /// It could not be told.
    Unknown(Halted),
}

impl Difference {
    /// Whether both wordings mean the same in this puzzle. The error says why nobody can tell.
    ///
    /// # Errors
    /// When one search came to no end, and the other found nothing.
    pub fn is_none(&self) -> Result<bool, Halted> {
        match [&self.only_one, &self.only_other] {
            [Found::Example(_), _] | [_, Found::Example(_)] => Ok(false),
            [Found::Unknown(why), _] | [_, Found::Unknown(why)] => Err(*why),
            [Found::Nothing, Found::Nothing] => Ok(true),
        }
    }
}

/// Looks for an answer that obeys one wording and breaks the other, in both directions. `stop` is
/// asked often.
///
/// What is printed of the solution counts, so it can hide a difference. [`Puzzle::unprinted`] takes
/// it away. A hidden layer counts like any other here, because nobody can tell whether another
/// choice would do.
///
/// # Panics
/// When there is a mistake in the engine: the solver and the checker don't agree.
pub fn compare(puzzle: &Puzzle, wordings: Wordings, stop: &dyn Fn() -> bool) -> Difference {
    let Wordings {
        one,
        other,
        granted,
    } = wordings;
    Difference {
        only_one: only(puzzle, one, other, granted, stop),
        only_other: only(puzzle, other, one, granted, stop),
    }
}

fn only(
    puzzle: &Puzzle,
    holds: &[usize],
    broken: &[usize],
    granted: &[usize],
    stop: &dyn Fn() -> bool,
) -> Found {
    let holds = [granted, holds].concat();
    // A rule that has to hold can't be the broken one, and the solver takes long to find that out.
    let broken: Vec<_> = broken
        .iter()
        .copied()
        .filter(|k| !holds.contains(k))
        .collect();
    look_for(puzzle, &holds, Some(&broken), stop)
}

/// Looks for an answer that obeys some rules. With `broken`, it has to break one of those.
pub fn look_for(
    puzzle: &Puzzle,
    holds: &[usize],
    broken: Option<&[usize]>,
    stop: &dyn Fn() -> bool,
) -> Found {
    let look = || -> Result<Found, Halted> {
        let asked = translate_rules(puzzle, holds, broken, true, stop)?;
        let outcome = if asked.breaks.is_empty() {
            ask_one(&asked.model, stop)
        } else {
            ask_any(&asked.model, &asked.breaks, stop)
        };
        let Some(found) = outcome.answers.first() else {
            return if outcome.stopped {
                Err(STOPPED)
            } else {
                Ok(Found::Nothing)
            };
        };
        let answer = asked.read(found);
        let wrong = check_rules(puzzle, holds, &answer, stop)?;
        assert!(
            wrong.is_empty(),
            "the solver found an answer that breaks {wrong:?}"
        );
        if let Some(broken) = broken {
            let wrong = check_rules(puzzle, broken, &answer, stop)?;
            assert!(
                wrong.iter().any(|one| matches!(one.what, What::Rule(_))),
                "the solver found an answer that breaks none of {broken:?}"
            );
        }
        Ok(Found::Example(answer))
    };
    look().unwrap_or_else(Found::Unknown)
}
