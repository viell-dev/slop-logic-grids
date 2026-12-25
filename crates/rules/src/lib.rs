//! Reads a puzzle with its rules, and works out whether an answer obeys them.
//!
//! [`Puzzle::read`] takes the text of a file. It gives a puzzle whose rules fit together, or every
//! problem in it, with the way to the piece where it is. [`Puzzle::notes`] tells what could be a slip.
//! [`check`] tells what an answer breaks.
//!
//! A rule is a tree of pieces. What each [`Piece`] means is written once, for any [`Mode`]. The
//! checker is one mode. The `engine` crate adds another one, which turns rules into conditions for a
//! solver.
mod build;
mod check;
mod form;
mod grids;
mod offer;
mod pieces;
mod random;
mod ready;
mod say;
#[expect(
    clippy::missing_errors_doc,
    reason = "whatever goes wrong here is a `Halt`, which says why"
)]
mod walk;
mod watch;

pub use build::{Build, Fill, Fills, Of};
pub use check::{
    Broken, Halted, Plain, PlainWeb, SoFar, What, check, check_draft, check_rules, every_answer,
};
pub use form::{
    Answer, Areas, Draft, Entry, Is, Kind, Layer, Links, Named, Node, Note, Part, Place, Problem,
    Puzzle, Rule, Sort, Step as PathStep,
};
pub use grids::{At, Grid, How, Spot};
pub use offer::{About, Elsewhere, Fit, Lookalikes, Offer};
pub use pieces::Piece;
pub use random::Random;
pub use say::{
    Bit, Block, Blocks, Choice, Filling, Named as BlockName, Phrased, Reason, Sentence, Sentences,
    Shows, reasons,
};
pub use walk::{
    Ask, Asked, Case, Comparison, Count, Counted, ELSEWHERE, Extreme, Fault, Halt, Member, Mode,
    Part as AskedPart, Read, Reads, Result, Seen, Step, Term, Value, ValueOf, Walker, Way, WebLink,
    bind, firsts,
};
pub use watch::Watch;
