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

use crate::form::{Given, Node, Place, Slot, Sort};
use crate::walk::{Comparison, Extreme, Member, Mode, Result, ValueOf, Walker, Way};
use numbers::{
    Apart, Count, Different, Digits, Divide, Either, Least, Minus, Plus, Position, Product,
    Reading, Sum, Times,
};
use order::{Beside, Look, Ray, While};
use places::{About, AreaOf, AreasAll, At, End, Every, GivenAll, Lines, Where};
use reach::{Reach, Steps};
use shapes::{Opposite, SameShape};
use truths::{All, Compare, Connected, Distinct, Has, Holds, If, In, Join, Not};

/// What a piece is made of. The parts of a node are what the piece takes. The reader has made sure
/// of that before it asks for the meaning.
trait Meaning: Copy {
    const TAKES: &'static [Slot];

    /// What it is called in a file.
    fn name(self) -> &'static str;
    /// Its words. `{0}` stands for the first part, and `{2: where }` puts words before a part that
    /// can be left out.
    fn say(self) -> &'static str;
    /// The error is a complaint about its parts, in whole sentences.
    fn gives(self, given: &Given) -> std::result::Result<Sort, String>;
    /// A part that doesn't matter for what is kept about it.
    fn leaves_out(self) -> Option<usize> {
        None
    }

    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        way: Way,
    ) -> Result<ValueOf<M>>;
    /// Areas once for each of their cells, if it makes no difference that the same area comes
    /// several times.
    fn loose<M: Mode>(
        self,
        _walker: &Walker<M>,
        _node: &Node,
        _env: &[Place],
    ) -> Result<Option<Vec<Member<M::Truth>>>> {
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
            /// Its words. `{0}` stands for the first part, and `{2: where }` puts words before a
            /// part that can be left out.
            #[must_use]
            pub fn say(self) -> &'static str {
                match self { $(Self::$piece(own) => own.say()),+ }
            }
            pub(crate) fn takes(self) -> &'static [Slot] {
                match self { $(Self::$piece(_) => $piece::TAKES),+ }
            }
            pub(crate) fn gives(self, given: &Given) -> std::result::Result<Sort, String> {
                match self { $(Self::$piece(own) => own.gives(given)),+ }
            }
            pub(crate) fn leaves_out(self) -> Option<usize> {
                match self { $(Self::$piece(own) => own.leaves_out()),+ }
            }
            pub(crate) fn mean<M: Mode>(
                self,
                walker: &Walker<M>,
                node: &Node,
                env: &[Place],
                way: Way,
            ) -> Result<ValueOf<M>> {
                match self { $(Self::$piece(own) => own.mean(walker, node, env, way)),+ }
            }
            pub(crate) fn loose<M: Mode>(
                self,
                walker: &Walker<M>,
                node: &Node,
                env: &[Place],
            ) -> Result<Option<Vec<Member<M::Truth>>>> {
                match self { $(Self::$piece(own) => own.loose(walker, node, env)),+ }
            }
        }
    };
}

pieces! {
    Every: [Every],
    Lines: [Lines],
    GivenAll: [GivenAll],
    At: [At],
    Where: [Where],
    AreasAll: [AreasAll],
    AreaOf: [AreaOf],
    About: [About],
    End: [End::First, End::Last],
    Beside: [Beside::Before, Beside::After],
    While: [While],
    Look: [Look],
    Ray: [Ray],
    Reach: [Reach],
    Steps: [Steps],
    Opposite: [Opposite],
    SameShape: [SameShape],
    Reading: [Reading],
    Count: [Count],
    Sum: [Sum],
    Product: [Product],
    Different: [Different],
    Digits: [Digits],
    Least: [Least(Extreme::Least), Least(Extreme::Most)],
    Plus: [Plus],
    Minus: [Minus],
    Times: [Times],
    Apart: [Apart],
    Divide: [Divide::Whole, Divide::Rest],
    Either: [Either],
    Position: [Position],
    Compare: [
        Compare(Comparison::Equal),
        Compare(Comparison::Unequal),
        Compare(Comparison::Less),
        Compare(Comparison::AtMost),
        Compare(Comparison::More),
        Compare(Comparison::AtLeast)
    ],
    Join: [Join::And, Join::Or],
    Not: [Not],
    If: [If],
    All: [All::All, All::Some],
    Distinct: [Distinct],
    Connected: [Connected],
    Has: [Has],
    In: [In],
    Holds: [Holds],
}

impl Piece {
    pub(crate) fn called(name: &str) -> Option<Self> {
        Self::ALL.iter().copied().find(|piece| piece.name() == name)
    }
}
