//! Proves how many answers a puzzle has.
pub mod json;
mod prove;
mod translate;

pub use logic_grids_rules as rules;
pub use logic_grids_solver as solver;
pub use prove::{Judgement, Verdict, judge, prove};
pub use translate::{Translation, translate};
