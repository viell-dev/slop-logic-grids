//! Goes through a rule and works out what it means, in one of several modes.
mod apart;
mod fault;
mod meet;
mod mode;
mod reads;
mod walker;
mod web;

pub use apart::{Asked, ELSEWHERE, Part};
pub use fault::{Fault, Seen};
pub use mode::{Comparison, Counted, Extreme, Halt, Mode, Read, Result, Step, Term, Way};
pub use reads::{Count, Reads};
pub use walker::{Ask, Case, Member, Value, ValueOf, Walker, bind};
pub use web::{WebLink, firsts};
