//! What a piece says about its parts.
use super::puzzle::Puzzle;
use super::sort::{Kind, Sort};
use super::tree::{Named, Part};
use crate::grids::Grid;

/// One part that a piece takes.
#[derive(Clone, Copy, Debug)]
pub struct Slot {
    pub is: Takes,
    /// Whether it can't use the new names of its piece, such as the places that a name goes through.
    pub outside: bool,
    /// Whether it can be left out, or be `null`. The piece itself says when it can't.
    pub optional: bool,
    /// Only for the last part: it can come any number of times.
    pub many: bool,
}

#[derive(Clone, Copy, Debug)]
pub enum Takes {
    /// A new name for "the one we look at". The part at `from` gives the places it goes through.
    New {
        from: usize,
    },
    Place,
    Places,
    Number,
    Truth,
    /// A number, or a yes or no.
    Value,
    /// A fixed word, and what such a word is.
    Word(&'static str, Words),
    /// The name of something in the puzzle.
    Name(&'static [Thing]),
}

#[derive(Clone, Copy, Debug)]
pub enum Words {
    These(&'static [&'static str]),
    /// The grid knows them.
    Of(fn(&Grid) -> Vec<&'static str>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Thing {
    Layer,
    Mark,
    /// A mark that shows a shape.
    Shape,
    Set,
    Field,
    Areas,
    Rule,
}

const fn slot(is: Takes) -> Slot {
    Slot {
        is,
        outside: false,
        optional: false,
        many: false,
    }
}

impl Slot {
    pub const PLACE: Self = slot(Takes::Place);
    pub const PLACES: Self = slot(Takes::Places);
    pub const NUMBER: Self = slot(Takes::Number);
    pub const TRUTH: Self = slot(Takes::Truth);
    pub const VALUE: Self = slot(Takes::Value);
    /// The places that a new name goes through.
    pub const AMONG: Self = Self::PLACES.outside();

    pub const fn new_name(from: usize) -> Self {
        slot(Takes::New { from })
    }
    pub const fn word(what: &'static str, words: Words) -> Self {
        slot(Takes::Word(what, words))
    }
    pub const fn named(things: &'static [Thing]) -> Self {
        slot(Takes::Name(things))
    }
    #[must_use]
    pub const fn outside(self) -> Self {
        Self {
            outside: true,
            ..self
        }
    }
    #[must_use]
    pub const fn optional(self) -> Self {
        Self {
            optional: true,
            ..self
        }
    }
    #[must_use]
    pub const fn many(self) -> Self {
        Self { many: true, ..self }
    }

    pub fn accepts(&self, sort: Sort) -> bool {
        match self.is {
            Takes::Place => matches!(sort, Sort::Place(_)),
            Takes::Places => sort.kind().is_some(),
            // A yes counts as 1, and a no as 0.
            Takes::Number | Takes::Value => sort.kind().is_none(),
            Takes::Truth => sort == Sort::Truth,
            Takes::New { .. } | Takes::Word(..) | Takes::Name(_) => false,
        }
    }

    pub fn describe(&self) -> String {
        match self.is {
            Takes::Place => "a place".into(),
            Takes::Places => "places".into(),
            Takes::Number => "a number".into(),
            Takes::Truth => "a condition".into(),
            Takes::Value => "a number or a condition".into(),
            Takes::New { .. } => "a new name".into(),
            Takes::Word(what, _) => format!("a {what}"),
            Takes::Name([Thing::Areas]) => "the name of areas".into(),
            Takes::Name(things) => format!("a {}", Thing::list(things)),
        }
    }
}

impl Words {
    pub fn all(self, grid: &Grid) -> Vec<&'static str> {
        match self {
            Self::These(words) => words.to_vec(),
            Self::Of(words) => words(grid),
        }
    }
}

impl Thing {
    /// `layer or mark`. The numbers of items are left out, because nobody calls them anything.
    pub fn list(things: &[Self]) -> String {
        let word = |thing: &Self| match thing {
            Self::Layer => Some("layer"),
            Self::Mark => Some("mark"),
            Self::Shape => Some("mark with a shape"),
            Self::Set => Some("set"),
            Self::Areas => Some("areas"),
            Self::Rule => Some("rule"),
            Self::Field => None,
        };
        let words: Vec<_> = things.iter().filter_map(word).collect();
        words.join(" or ")
    }
}

/// What a piece says when it can't do with its parts.
pub struct Wrong {
    /// Whole sentences.
    pub text: String,
    /// The position of a part that is only optional in other cases.
    pub missing: Option<usize>,
}
pub type Gives<T = Sort> = Result<T, Wrong>;

pub fn wrong<T>(text: impl Into<String>) -> Gives<T> {
    Err(Wrong {
        text: text.into(),
        missing: None,
    })
}
pub fn missing_part<T>(at: usize, text: String) -> Gives<T> {
    Err(Wrong {
        text,
        missing: Some(at),
    })
}

/// The parts of a piece, for the piece to look at. Each of them is what it takes.
pub struct Given<'a> {
    pub puzzle: &'a Puzzle,
    pub parts: &'a [Part],
    /// The other rule that one of the parts names.
    pub other: Option<Other<'a>>,
}

pub struct Other<'a> {
    pub name: &'a str,
    /// What it speaks about. Nothing if that's the whole puzzle.
    pub about: Option<Sort>,
}

impl<'a> Given<'a> {
    pub fn sort(&self, k: usize) -> Option<Sort> {
        match self.parts.get(k) {
            Some(Part::Tree(node)) => Some(node.sort),
            _ => None,
        }
    }
    /// The kind of the places at this part. The whole puzzle is meant if there is none.
    pub fn kind(&self, k: usize) -> Kind {
        self.sort(k).and_then(Sort::kind).unwrap_or(Kind::Puzzle)
    }
    pub fn describe(&self, k: usize) -> String {
        self.sort(k)
            .unwrap_or(Sort::Place(Kind::Puzzle))
            .describe(self.puzzle)
    }
    pub fn is_open(&self, k: usize) -> bool {
        matches!(self.parts.get(k), Some(Part::Tree(node)) if node.open)
    }
    pub fn word(&self, k: usize) -> Option<&'static str> {
        match self.parts.get(k) {
            Some(Part::Word(word)) => Some(word),
            _ => None,
        }
    }
    pub fn other(&self) -> &Other<'a> {
        match &self.other {
            Some(other) => other,
            None => unreachable!("no part names a rule"),
        }
    }
    pub fn named(&self, k: usize) -> &'a Named {
        match self.parts.get(k) {
            Some(Part::Named(named)) => named,
            _ => unreachable!("this part names something"),
        }
    }

    /// Complains when one place can never be among others.
    pub fn same_kind(&self, one: usize, among: usize) -> Gives<()> {
        if self.kind(one) == self.kind(among) {
            return Ok(());
        }
        let (one, among) = (self.describe(one), self.describe(among));
        wrong(format!("There is never {one} among {among}."))
    }
}
