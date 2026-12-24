//! What a puzzle and its rules are made of, and reading them from a file.
mod answer;
mod note;
mod problem;
mod puzzle;
mod read;
mod read_areas;
mod read_rules;
mod read_tree;
mod slot;
mod sort;
mod spell;
mod tree;

pub use answer::Draft;
pub use note::Note;
pub use problem::{Problem, Report, Step, missing, step};
pub use puzzle::{Answer, Areas, Entry, Item, Layer, Links, Mark, Place, Puzzle, Rule, Set};
pub use read::{names, quote, read_board, read_text, whole};
pub use slot::{Given, Slot, Takes, Thing, Words};
pub use sort::{Kind, Sort};
pub use tree::{Is, Named, Node, Part};
