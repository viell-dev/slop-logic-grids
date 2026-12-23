//! What a rule can be worked out in.
use super::apart::Part;
use super::walker::Member;
use super::web::WebLink;
use crate::form::{Layer, Node, Place};
use crate::grids::{Grid, How};

/// Why something could not be worked out.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Halt {
    /// The caller wanted to stop.
    Stopped,
    /// It depends on more places of the solution than anyone wants to look at.
    TooManyPlaces,
    /// It can't be asked, and this sentence says why.
    CannotSay(&'static str),
}

impl Halt {
    pub const TOO_LARGE: Self = Self::CannotSay("The numbers in this rule can get too large.");
}

pub type Result<T> = std::result::Result<T, Halt>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Comparison {
    Equal,
    Unequal,
    Less,
    AtMost,
    More,
    AtLeast,
}

impl Comparison {
    /// The same comparison, with its two sides swapped.
    #[must_use]
    pub fn swapped(self) -> Self {
        match self {
            Self::Equal | Self::Unequal => self,
            Self::Less => Self::More,
            Self::AtMost => Self::AtLeast,
            Self::More => Self::Less,
            Self::AtLeast => Self::AtMost,
        }
    }
    /// The one that holds between two numbers whenever this one doesn't.
    #[must_use]
    pub fn opposite(self) -> Self {
        match self {
            Self::Equal => Self::Unequal,
            Self::Unequal => Self::Equal,
            Self::Less => Self::AtLeast,
            Self::AtMost => Self::More,
            Self::More => Self::AtMost,
            Self::AtLeast => Self::Less,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Extreme {
    Least,
    Most,
}

/// What a truth is needed for. The solver takes some things more easily when they are required.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Way {
    Required,
    /// Its opposite is required.
    Refused,
    Asked,
}

impl Way {
    #[must_use]
    pub fn opposite(self) -> Self {
        match self {
            Self::Required => Self::Refused,
            Self::Refused => Self::Required,
            Self::Asked => Self::Asked,
        }
    }
}

/// A number that counts if it is `on`.
#[derive(Clone, Debug)]
pub struct Counted<T, N> {
    pub on: T,
    pub is: N,
}
/// A number that counts so many times if it is `on`.
#[derive(Clone, Debug)]
pub struct Term<T, N> {
    pub on: T,
    pub times: i32,
    pub is: N,
}
/// A step from one place to another, and whether it can be taken.
#[derive(Clone, Debug)]
pub struct Step<T> {
    pub from: usize,
    pub to: usize,
    pub holds: T,
}
/// What stands on a place.
#[derive(Clone, Debug)]
pub enum Read<T, N> {
    Truth(T),
    Number(N),
}

/// What a yes or no and a number are, and how to work with them. For the checker they are plain
/// values. For the translation they stand for something that the solver has yet to find.
///
/// A number can be missing, as on an empty cell. What is worked out from a missing number is missing
/// too, and no comparison with it holds, not even "is not".
///
/// Whatever a mode takes down, it does behind `&self`. The meaning of a piece can then be written as
/// one expression.
pub trait Mode {
    type Truth: Clone;
    type Number: Clone;
    /// Places that may hang together, as this mode keeps them. A part is everything that can be
    /// reached through links that are joined.
    type Web;

    /// Whether the same area may come several times where that makes no difference.
    const LOOSE: bool = false;

    /// Counts one piece that is worked out.
    fn step(&self) -> Result<()>;
    /// A shorter way to a yes or no that depends on the answer.
    fn short(&self, _node: &Node, _env: &[Place]) -> Result<Option<Self::Truth>> {
        Ok(None)
    }

    /// For everything that is asked about all areas: the cells, if it is as wanted for every area
    /// that has none of them.
    fn enough(&self, asked: &[Part<Self::Truth>]) -> Result<Vec<Option<Vec<usize>>>> {
        Ok(vec![None; asked.len()])
    }

    /// Whether every part of one web certainly lies in one part of the other. Not to know it is no
    /// mistake, but takes a longer way.
    fn splits(&self, _one: &Self::Web, _larger: &Self::Web) -> Result<bool> {
        Ok(false)
    }

    /// A shorter way to tell whether two groups of cells have the same shape.
    fn same_shape(
        &self,
        _grid: &Grid,
        _how: How,
        _groups: [&[Member<Self::Truth>]; 2],
    ) -> Result<Option<Self::Truth>> {
        Ok(None)
    }

    fn truth(&self, value: bool) -> Self::Truth;
    /// What is certain already.
    fn known(&self, truth: &Self::Truth) -> Option<bool>;
    fn not(&self, truth: Self::Truth) -> Self::Truth;
    fn and(&self, list: &[Self::Truth]) -> Result<Self::Truth>;
    fn or(&self, list: &[Self::Truth]) -> Result<Self::Truth>;
    fn same(&self, a: Self::Truth, b: Self::Truth) -> Result<Self::Truth>;

    fn number(&self, value: Option<i32>) -> Self::Number;
    /// The number, if it doesn't depend on the answer.
    fn printed(&self, number: &Self::Number) -> Option<i64>;
    /// 1 for yes, 0 for no.
    fn as_number(&self, truth: Self::Truth) -> Result<Self::Number>;
    fn is_there(&self, number: &Self::Number) -> Self::Truth;
    fn total(&self, list: &[Term<Self::Truth, Self::Number>]) -> Result<Self::Number>;
    fn times(&self, a: &Self::Number, b: &Self::Number) -> Result<Self::Number>;
    /// The first number where `when` holds, and the second elsewhere.
    fn either(
        &self,
        when: Self::Truth,
        then: Self::Number,
        other: Self::Number,
    ) -> Result<Self::Number>;
    /// How often `by` goes into a number, and what is left. The rest is never negative. `by` is at
    /// least 1.
    fn divide(&self, number: &Self::Number, by: i64) -> Result<(Self::Number, Self::Number)>;
    /// Missing when none is `on`.
    fn extreme(
        &self,
        which: Extreme,
        list: &[Counted<Self::Truth, Self::Number>],
    ) -> Result<Self::Number>;
    /// How many different numbers there are. Missing when one of them is.
    fn different(&self, list: &[Counted<Self::Truth, Self::Number>]) -> Result<Self::Number>;
    fn compare(&self, op: Comparison, a: &Self::Number, b: &Self::Number) -> Result<Self::Truth>;
    /// Whether they are all there, and no two the same.
    fn distinct(&self, list: &[Counted<Self::Truth, Self::Number>]) -> Result<Self::Truth>;

    /// What stands on a place where the layer lies, or could stand there.
    fn value(&self, layer: &Layer, index: usize) -> Result<Read<Self::Truth, Self::Number>>;

    /// `exact` tells that two linked places are in one part only when their own link is joined. It
    /// is an error otherwise, or can't happen.
    fn web(
        &self,
        on: &[Self::Truth],
        links: Vec<WebLink<Self::Truth>>,
        exact: bool,
    ) -> Result<Self::Web>;
    /// Whether two places are both on, and in the same part.
    fn together(&self, web: &Self::Web, a: usize, b: usize) -> Result<Self::Truth>;
    /// Whether a place is the first of its part.
    fn first(&self, web: &Self::Web, place: usize) -> Result<Self::Truth>;
    /// Whether there is at most one part.
    fn connected(&self, web: &Self::Web, way: Way) -> Result<Self::Truth>;
    /// For every place, whether it can be reached from those at the start in some steps, or in none.
    fn reached(
        &self,
        start: &[Self::Truth],
        steps: &[Step<Self::Truth>],
    ) -> Result<Vec<Self::Truth>>;
    /// The fewest steps to every place, 0 at the start. Missing where no steps lead.
    fn distances(
        &self,
        start: &[Self::Truth],
        steps: &[Step<Self::Truth>],
    ) -> Result<Vec<Self::Number>>;
}
