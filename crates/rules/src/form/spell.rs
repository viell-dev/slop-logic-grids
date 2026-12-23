//! Spells out pieces, so that what one gives is worked out once for all that read the same.
use super::sort::Sort;
use super::tree::{Is, Named, Node, Part};
use crate::pieces::Piece;
use std::cell::RefCell;
use std::collections::HashMap;
use std::fmt::Write;

/// What a piece reads like. New names are left out of it, so that the same rule reads the same
/// wherever it stands.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Spelled {
    /// The same number for all pieces that read the same.
    pub text: usize,
    /// The names from outside, in the order in which they come up.
    pub outside: Vec<usize>,
}

#[derive(Default)]
pub struct Spellings(RefCell<HashMap<String, usize>>);

impl Spellings {
    pub fn spell(&self, piece: Piece, parts: &[Part]) -> Spelled {
        let mut writer = Writer::default();
        writer.piece(piece, parts, piece.leaves_out());
        let mut known = self.0.borrow_mut();
        let next = known.len();
        Spelled {
            text: *known.entry(writer.text).or_insert(next),
            outside: writer.outside,
        }
    }
}

#[derive(Default)]
struct Writer {
    text: String,
    /// The names that were given inside of the piece.
    own: Vec<usize>,
    outside: Vec<usize>,
}

impl Writer {
    fn piece(&mut self, piece: Piece, parts: &[Part], leave_out: Option<usize>) {
        let before = self.own.len();
        self.own.extend(parts.iter().filter_map(|part| match part {
            Part::New(name) => Some(*name),
            _ => None,
        }));
        self.add(format_args!("[{}", piece.name()));
        for (k, part) in parts.iter().enumerate() {
            self.add(format_args!(" "));
            if leave_out != Some(k) {
                self.part(part);
            }
        }
        self.add(format_args!("]"));
        self.own.truncate(before);
    }

    fn part(&mut self, part: &Part) {
        match part {
            Part::Tree(node) => self.node(node),
            Part::Word(word) => self.add(format_args!("{word:?}")),
            Part::Named(Named::Field(field)) => self.add(format_args!("field {field:?}")),
            Part::Named(named) => self.add(format_args!("{named:?}")),
            Part::New(_) => self.add(format_args!("new")),
            Part::LeftOut => self.add(format_args!("-")),
        }
    }

    fn node(&mut self, node: &Node) {
        match &node.is {
            Is::Number(number) => self.add(format_args!("{number}")),
            Is::Truth(truth) => self.add(format_args!("{truth}")),
            Is::Name(name) => self.name(*name, node.sort),
            Is::Piece { piece, parts, .. } => self.piece(*piece, parts, None),
        }
    }

    fn name(&mut self, name: usize, sort: Sort) {
        if let Some(k) = self.own.iter().position(|&own| own == name) {
            return self.add(format_args!("own {k}"));
        }
        let known = self.outside.iter().position(|&one| one == name);
        let k = known.unwrap_or_else(|| {
            self.outside.push(name);
            self.outside.len() - 1
        });
        self.add(format_args!("outside {k} {sort:?}"));
    }

    fn add(&mut self, text: std::fmt::Arguments) {
        self.text.write_fmt(text).expect("a string takes any text");
    }
}
