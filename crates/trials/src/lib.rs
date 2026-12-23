//! Tries the engine on puzzles that a program makes up, and compares it with something that works in
//! another way: trying every answer, or the solvers of other people.
pub mod boards;
mod chances;
pub mod every;
pub mod judge;
mod minizinc;
pub mod speed;
mod writer;

use logic_grids_engine::Verdict;
use logic_grids_engine::rules::{Entry, Halt};
use serde_json::Value;
use std::time::{Duration, Instant};

/// How many answers there are, or why nobody can tell.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Outcome {
    None,
    One,
    More,
    /// A rule needs more than the engine can count.
    CannotSay,
    TooSlow,
}

impl Outcome {
    fn of(count: usize) -> Self {
        match count {
            0 => Self::None,
            1 => Self::One,
            _ => Self::More,
        }
    }
    fn is_unknown(self) -> bool {
        matches!(self, Self::CannotSay | Self::TooSlow)
    }
}
impl From<&Verdict> for Outcome {
    fn from(verdict: &Verdict) -> Self {
        match verdict {
            Verdict::None => Self::None,
            Verdict::One(_) => Self::One,
            Verdict::More(..) => Self::More,
            Verdict::Unknown { why, .. } => match why.why {
                Halt::CannotSay(_) => Self::CannotSay,
                _ => Self::TooSlow,
            },
        }
    }
}

/// Stops after some seconds.
pub fn within(seconds: u64) -> impl Fn() -> bool {
    let until = Instant::now() + Duration::from_secs(seconds);
    move || Instant::now() > until
}
fn demand(holds: bool, text: impl FnOnce() -> String) -> Result<(), String> {
    if holds { Ok(()) } else { Err(text()) }
}
/// Prints something in the file of a puzzle.
fn print(file: &mut Value, layer: &str, place: &str, entry: Entry) {
    file["known"][layer][place] = match entry {
        Entry::Truth(yes) => yes.into(),
        Entry::Number(number) => number.into(),
    };
}
