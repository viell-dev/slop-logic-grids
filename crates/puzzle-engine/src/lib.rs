//! Rule semantics for Logic Grids puzzles.
//!
//! This crate is the single implementation of what a puzzle means. It reads the
//! versioned puzzle document, checks a submitted answer against the clues and
//! rules, and searches for answers to tell an author whether a puzzle has none,
//! exactly one, or several. It has no user interface, storage, or networking,
//! so native tools and the browser build share the same behavior.
//!
//! # Puzzle semantics
//!
//! A board is a rectangle of at most 8 by 8 cells, numbered from zero in
//! row-major order. A hole removes its cell and every connection the cell had.
//! The remaining cells are the *active* cells.
//!
//! An answer assigns a [`Color`] to every active cell and an [`EdgeState`] to
//! every edge shared by two active cells. Both are answer variables whichever
//! rules are enabled, so two answers that differ only in one border are
//! different answers.
//!
//! Cells joined through open edges form a region. An answer is valid when:
//!
//! - it agrees with every color and edge clue of the puzzle;
//! - every border has different regions on its two sides, so a border drawn
//!   inside a region is an error;
//! - with [`Rules::alternate`], cells sharing a side have different colors,
//!   whether or not a border lies between them;
//! - with [`Rules::region_size`], every region has exactly that many cells.
//!
//! # Entry points
//!
//! [`Puzzle::from_json`] and [`Answer::from_json`] decode documents and report
//! where a malformed one goes wrong. [`check`] validates one answer and
//! [`solve`] analyzes a puzzle. [`protocol::respond`] wraps both in the JSON
//! request and response format used by the browser build.

mod check;
mod document;
pub mod protocol;
mod puzzle;
mod solve;

pub use check::check;
pub use document::InputError;
pub use puzzle::{
    Answer, CellId, Color, EdgeState, Grid, MAX_CELLS, MAX_SIDE, MAX_TITLE_CHARS, Puzzle, Rules,
};
pub use solve::{Analysis, DEFAULT_NODE_LIMIT, Status, solve};
