//! Every piece that a rule can be built from: what it takes, what it gives, its words and its
//! meaning. Each is written once. The checker and the translation to conditions share that meaning,
//! and differ only in their [`Mode`].
mod numbers;
mod order;
mod places;
mod reach;
mod shapes;
mod touching;
mod truths;

use crate::form::{Given, Gives, Slot};
use crate::say::{Frame, Parts, Said};
use crate::walk::{Ask, Comparison, Extreme, Member, Mode, Result, ValueOf};
use numbers::{
    Apart, Count, Different, Digits, Divide, Either, Least, Minus, Plus, Position, Product,
    Reading, Sum, Times,
};
use order::{Beside, Look, Ray, While};
use places::{About, AreaOf, AreasAll, At, End, Every, GivenAll, Lines, Where};
use reach::{Reach, Steps};
use shapes::{Opposite, SameShape, ShapeOn};
pub use truths::{All, Join};
use truths::{Compare, Connected, Distinct, Has, Holds, If, In, Not};

/// What a piece is made of. The parts of a node are what the piece takes. The reader has made sure
/// of that before it asks for the meaning.
trait Meaning: Copy {
    const TAKES: &'static [Slot];

    /// What it is called in a file.
    fn name(self) -> &'static str;
    /// Its words around those of its parts.
    fn say(self, of: &Parts) -> Said;
    /// The words on its block, with a gap for each of its parts.
    fn block(self, of: &Parts) -> Frame;
    /// What it is for, in one sentence. There is none for those that one gets by exchanging a word
    /// on the block of another piece.
    fn help(self) -> &'static str;
    fn gives(self, given: &Given) -> Gives;
    /// A part that doesn't matter for what is kept about it.
    fn leaves_out(self) -> Option<usize> {
        None
    }

    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>>;
    /// If it gives the cells in the area of one cell: the areas by their number, and that cell.
    fn area<M: Mode>(self, _: &Ask<M>) -> Result<Option<(usize, usize)>> {
        Ok(None)
    }
    /// Areas once for each of their cells, if it makes no difference that the same area comes
    /// several times.
    fn loose<M: Mode>(self, _: &Ask<M>) -> Result<Option<Vec<Member<M::Truth>>>> {
        Ok(None)
    }
}

macro_rules! pieces {
    ($($piece:ident: [$($one:expr),+]),+ $(,)?) => {
        /// A piece that rules are built from.
        #[derive(Clone, Copy, Debug, PartialEq, Eq)]
        pub enum Piece {
            $($piece($piece)),+
        }

        impl Piece {
            pub const ALL: &'static [Self] = &[$($(Self::$piece($one)),+),+];

            /// What it is called in a file.
            #[must_use]
            pub fn name(self) -> &'static str {
                match self { $(Self::$piece(own) => own.name()),+ }
            }
            pub(crate) fn say(self, of: &Parts) -> Said {
                match self { $(Self::$piece(own) => own.say(of)),+ }
            }
            pub(crate) fn block(self, of: &Parts) -> Frame {
                match self { $(Self::$piece(own) => own.block(of)),+ }
            }
            pub(crate) fn help(self) -> &'static str {
                match self { $(Self::$piece(own) => own.help()),+ }
            }
            /// Those that can be exchanged for it on its block, and itself.
            pub(crate) fn alike(self) -> &'static [Self] {
                match self { $(Self::$piece(_) => &[$(Self::$piece($one)),+]),+ }
            }
            pub(crate) fn takes(self) -> &'static [Slot] {
                match self { $(Self::$piece(_) => $piece::TAKES),+ }
            }
            pub(crate) fn gives(self, given: &Given) -> Gives {
                match self { $(Self::$piece(own) => own.gives(given)),+ }
            }
            pub(crate) fn leaves_out(self) -> Option<usize> {
                match self { $(Self::$piece(own) => own.leaves_out()),+ }
            }
            pub(crate) fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
                match self { $(Self::$piece(own) => own.mean(ask)),+ }
            }
            pub(crate) fn area<M: Mode>(self, ask: &Ask<M>) -> Result<Option<(usize, usize)>> {
                match self { $(Self::$piece(own) => own.area(ask)),+ }
            }
            pub(crate) fn loose<M: Mode>(
                self,
                ask: &Ask<M>,
            ) -> Result<Option<Vec<Member<M::Truth>>>> {
                match self { $(Self::$piece(own) => own.loose(ask)),+ }
            }
        }
    };
}

// Those that fit into a gap are listed in this order, so what rules need most often comes first.
pieces! {
    Every: [Every],
    Lines: [Lines],
    GivenAll: [GivenAll],
    AreasAll: [AreasAll],
    At: [At],
    AreaOf: [AreaOf],
    Where: [Where],
    End: [End::First, End::Last],
    Beside: [Beside::Before, Beside::After],
    While: [While],
    Ray: [Ray],
    Look: [Look],
    Opposite: [Opposite],
    Reach: [Reach],
    About: [About],
    Reading: [Reading],
    Count: [Count],
    Sum: [Sum],
    Least: [Least(Extreme::Least), Least(Extreme::Most)],
    Different: [Different],
    Position: [Position],
    Apart: [Apart],
    Plus: [Plus],
    Minus: [Minus],
    Times: [Times],
    Divide: [Divide::Whole, Divide::Rest],
    Either: [Either],
    Product: [Product],
    Digits: [Digits],
    Steps: [Steps],
    Compare: [
        Compare(Comparison::Equal),
        Compare(Comparison::Unequal),
        Compare(Comparison::Less),
        Compare(Comparison::AtMost),
        Compare(Comparison::More),
        Compare(Comparison::AtLeast)
    ],
    Distinct: [Distinct],
    All: [All::All, All::Some],
    Join: [Join::And, Join::Or],
    Not: [Not],
    If: [If],
    In: [In],
    Has: [Has],
    Connected: [Connected],
    SameShape: [SameShape],
    ShapeOn: [ShapeOn],
    Holds: [Holds],
}

impl Piece {
    pub(crate) fn called(name: &str) -> Option<Self> {
        Self::ALL.iter().copied().find(|piece| piece.name() == name)
    }
}
