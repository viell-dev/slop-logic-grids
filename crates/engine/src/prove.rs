//! Asks the solver, and lets the checker confirm what it says.
use crate::translate::translate;
use logic_grids_rules::{Answer, Halt, Halted, Puzzle, check};
use logic_grids_solver::{Invalid, Literal, Model, Outcome, solve, solve_any, solve_one};

/// How many answers a puzzle has. Answers that differ only in what the player doesn't see are one
/// answer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Verdict {
    /// Proven: there is no answer.
    None,
    /// Proven: there is no other answer.
    One(Answer),
    /// Two of them.
    More(Answer, Answer),
    /// It could not be told.
    Unknown {
        why: Halted,
        /// One answer, if any was found. There can be more.
        found: Option<Answer>,
    },
}

/// Whether an answer is right.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Judgement {
    Right,
    Wrong,
    /// It could not be told.
    Unknown(Halted),
}

pub const STOPPED: Halted = Halted {
    why: Halt::Stopped,
    rule: None,
};

/// Tells how many answers a puzzle has. `stop` is asked often. It can look at a clock, at the
/// memory in use, or at anything else.
///
/// # Panics
/// When there is a mistake in the engine: the solver and the checker don't agree.
pub fn prove(puzzle: &Puzzle, stop: &dyn Fn() -> bool) -> Verdict {
    let unknown = |why, found| Verdict::Unknown { why, found };
    let translation = match translate(puzzle, true, stop) {
        Ok(translation) => translation,
        Err(why) => return unknown(why, None),
    };
    let Outcome { answers, stopped } = ask(&translation.model, stop);
    let mut found = vec![];
    for answer in &answers {
        match confirmed(puzzle, translation.read(answer), stop) {
            Ok(answer) => found.push(answer),
            Err(why) => return unknown(why, found.pop()),
        }
    }
    let mut found = found.into_iter();
    match (found.next(), found.next()) {
        (Some(one), Some(other)) => {
            assert!(
                one.seen(puzzle) != other.seen(puzzle),
                "the solver found the same answer twice"
            );
            Verdict::More(one, other)
        }
        (found, _) if stopped => unknown(STOPPED, found),
        (Some(one), None) => Verdict::One(one),
        (None, _) => Verdict::None,
    }
}

/// Tells whether an answer that somebody made is right. When the rules need a hidden choice, the
/// solver looks for one that goes with it.
///
/// # Panics
/// When there is a mistake in the engine: the solver and the checker don't agree.
pub fn judge(puzzle: &Puzzle, answer: &Answer, stop: &dyn Fn() -> bool) -> Judgement {
    if !puzzle.layers().iter().any(|layer| layer.hidden) {
        return match check(puzzle, answer, stop) {
            Ok(broken) if broken.is_empty() => Judgement::Right,
            Ok(_) => Judgement::Wrong,
            Err(why) => Judgement::Unknown(why),
        };
    }
    let translation = match translate(puzzle, true, stop) {
        Ok(translation) => translation,
        Err(why) => return Judgement::Unknown(why),
    };
    let Outcome { answers, stopped } = ask_one(&translation.fixed(answer), stop);
    match answers.first() {
        Some(found) => match confirmed(puzzle, translation.read(found), stop) {
            Ok(_) => Judgement::Right,
            Err(why) => Judgement::Unknown(why),
        },
        None if stopped => Judgement::Unknown(STOPPED),
        None => Judgement::Wrong,
    }
}

fn ask(model: &Model, stop: &dyn Fn() -> bool) -> Outcome {
    makes_sense(solve(model, stop))
}
pub fn ask_one(model: &Model, stop: &dyn Fn() -> bool) -> Outcome {
    makes_sense(solve_one(model, stop))
}
/// Asks for an answer in which one of these holds.
pub fn ask_any(model: &Model, any_of: &[Literal], stop: &dyn Fn() -> bool) -> Outcome {
    makes_sense(solve_any(model, any_of, stop))
}
pub fn makes_sense<T>(outcome: Result<T, Invalid>) -> T {
    outcome.unwrap_or_else(|invalid| panic!("the solver was asked nonsense: {invalid}"))
}

/// An answer that the solver found, seen by the checker, which knows nothing of the conditions. If
/// they don't agree, one of the two is wrong, and no verdict can be trusted.
pub fn confirmed(
    puzzle: &Puzzle,
    answer: Answer,
    stop: &dyn Fn() -> bool,
) -> Result<Answer, Halted> {
    let broken = check(puzzle, &answer, stop)?;
    let what: Vec<_> = broken.iter().map(|one| one.what).collect();
    assert!(
        what.is_empty(),
        "the solver found an answer that breaks {what:?}"
    );
    Ok(answer)
}
