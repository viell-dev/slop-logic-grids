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
//! The puzzle's [`AnswerMode`] determines which values distinguish solutions.
//! A coloring assigns a [`Color`] to every active cell. A partition assigns an
//! [`EdgeState`] to every shared side. Version 1 requires both. Version 2 can
//! also ask for a coloring or a partition alone. Version 3 can also require
//! every region to match a shape.
//!
//! A disabled variable contributes no choices, so a coloring alone never
//! gains extra solutions from possible borders. The puzzle cannot include
//! clues or rules for disabled variables, and the answer must leave their
//! list empty.
//!
//! Cells joined through open edges form a region. Valid answers satisfy all
//! applicable constraints.
//!
//! - Every fixed color and edge clue must hold.
//! - A [`Relation`] requires the colors of two neighboring cells to match or
//!   differ, independently of any edge clue on the same side.
//! - Every border must separate different regions.
//! - With [`Rules::alternate`], cells sharing a side have different colors,
//!   even across a border.
//! - With [`Rules::region_size`], every region has exactly that many cells.
//! - With [`Rules::region_shape`], every region is a copy of that
//!   [`RegionShape`], moved anywhere on the board and turned by any number of
//!   quarter turns. A mirror image is not a copy.
//!
//! A well-formed puzzle can have conflicting clues or rules, such as a region
//! size the region shape does not have, or a shape too large for the board.
//! Such a puzzle has no solution.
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
    Answer, AnswerMode, CellId, Color, EdgeState, Grid, MAX_CELLS, MAX_SIDE, MAX_TITLE_CHARS,
    Puzzle, RegionShape, Relation, Rules, SHAPE_SIDE, Transformations,
};
pub use solve::{Analysis, DEFAULT_NODE_LIMIT, Status, solve};
