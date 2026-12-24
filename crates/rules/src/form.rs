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
pub use read::{names, quote, read_board, read_text, read_things, rules_of, whole};
pub use read_rules::read_rules;
pub use read_tree::Sample;
pub use slot::{Given, Gives, Slot, Takes, Thing, Words, missing_part, wrong};
pub use sort::{Kind, Sort};
pub use spell::Spellings;
pub use tree::{Is, Named, Node, Part};
