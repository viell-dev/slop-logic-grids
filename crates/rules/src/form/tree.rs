//! A rule that has been read: a tree whose parts fit together.
use super::sort::Sort;
use super::spell::Spelled;
use crate::pieces::Piece;

#[derive(Debug)]
pub struct Node {
    pub is: Is,
    pub sort: Sort,
    /// The names from outside of it that it speaks about.
    pub about: Vec<usize>,
    /// Whether it depends on the answer.
    pub open: bool,
}

/// Names stand for places. They go by number, and the outermost one is 0.
#[derive(Debug)]
pub enum Is {
    Number(i32),
    Truth(bool),
    Name(usize),
    Piece {
        piece: Piece,
        parts: Vec<Part>,
        /// What it reads like, if it is worth keeping what it gives.
        spelled: Option<Spelled>,
    },
}

#[derive(Debug)]
pub enum Part {
    Tree(Node),
    /// One of the words that the piece knows.
    Word(&'static str),
    Named(Named),
    /// A new name.
    New(usize),
    LeftOut,
}

/// Something in the puzzle that has a name, by its position.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Named {
    Layer(usize),
    Mark(usize),
    Set(usize),
    /// A number written on the items of a set, such as the total of a cage.
    Field(String),
    Areas(usize),
    Rule(usize),
}

/// The reader has made sure that every part is what its piece takes.
impl Node {
    #[must_use]
    pub fn parts(&self) -> &[Part] {
        match &self.is {
            Is::Piece { parts, .. } => parts,
            _ => &[],
        }
    }
    #[must_use]
    pub fn piece(&self) -> Option<Piece> {
        match self.is {
            Is::Piece { piece, .. } => Some(piece),
            _ => None,
        }
    }
    /// The tree at this part, if there is one.
    #[must_use]
    pub fn maybe(&self, k: usize) -> Option<&Node> {
        match self.parts().get(k) {
            Some(Part::Tree(node)) => Some(node),
            _ => None,
        }
    }
    #[must_use]
    pub fn tree(&self, k: usize) -> &Node {
        match self.maybe(k) {
            Some(node) => node,
            None => unreachable!("this part is a tree"),
        }
    }
    /// The word at this part, if it was not left out.
    #[must_use]
    pub fn word(&self, k: usize) -> Option<&'static str> {
        match self.parts().get(k) {
            Some(Part::Word(word)) => Some(word),
            _ => None,
        }
    }
    #[must_use]
    pub fn named(&self, k: usize) -> &Named {
        match self.parts().get(k) {
            Some(Part::Named(named)) => named,
            _ => unreachable!("this part names something"),
        }
    }
    #[must_use]
    pub fn new_name(&self, k: usize) -> usize {
        match self.parts().get(k) {
            Some(Part::New(name)) => *name,
            _ => unreachable!("this part is a new name"),
        }
    }
}
