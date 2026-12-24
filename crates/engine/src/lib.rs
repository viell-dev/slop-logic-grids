//! Proves how many answers a puzzle has, which rules can't hold together, and whether two rules mean
//! the same.
mod clash;
mod compare;
pub mod json;
mod prove;
mod recognise;
mod translate;

pub use clash::{Blame, clash};
pub use compare::{Difference, Found, Wordings, compare};
pub use logic_grids_rules as rules;
pub use logic_grids_solver as solver;
pub use prove::{Judgement, Verdict, judge, prove};
pub use recognise::{Likeness, recognise};
pub use translate::{Translation, translate, translate_rules};
