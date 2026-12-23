//! What the solver is asked.
use std::collections::HashSet;
use std::fmt;

/// A yes-or-no value, counted from 1. The negative number means the opposite.
pub type Literal = i32;
/// The position of a number in [`Model::ints`], counted from 0.
pub type Integer = usize;
/// Two positions, and the literal that belongs to the link between them.
pub type Link = (usize, usize, Literal);

/// Values to find, and the conditions that they must obey.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Model {
    /// How many yes-or-no values there are. The literals 1 to `bools` name them.
    pub bools: i32,
    /// The least and the greatest value of each number. Every step between them costs memory.
    pub ints: Vec<(i32, i32)>,
    /// The yes-or-no values that tell two answers apart. To tell them apart by a number, give its
    /// values a literal each with [`Condition::Is`].
    pub show: Vec<Literal>,
    pub conditions: Vec<Condition>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Op {
    Equal,
    AtMost,
    AtLeast,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Comparison {
    pub op: Op,
    pub target: i32,
    /// It is only asked for where this literal holds. Without one it always is.
    pub when: Option<Literal>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Condition {
    /// At least one of them holds.
    Or(Vec<Literal>),
    /// Compares how many of them hold. One that comes twice counts twice.
    Count(Vec<Literal>, Comparison),
    /// Compares a sum of literals, which count as 1 or 0, and numbers, each times its factor.
    Sum(Vec<(i32, Literal)>, Vec<(i32, Integer)>, Comparison),
    /// The literal holds exactly when the number has this value.
    Is(Literal, Integer, i32),
    /// No two of the numbers have the same value.
    Different(Vec<Integer>),
    /// Reads the literals in order, going from state to state, and must end in an accepted one.
    Machine {
        of: Vec<Literal>,
        /// Where each state leads on a no and on a yes. `None` fails.
        next: Vec<[Option<usize>; 2]>,
        start: usize,
        accept: Vec<usize>,
    },
    /// The places whose literal holds hang together through the links, or there are none.
    Connected {
        places: Vec<Literal>,
        links: Vec<(usize, usize)>,
    },
    /// The links whose literal holds form one loop. There is at least one.
    Loop { points: usize, links: Vec<Link> },
    /// The links are walls where their literal holds, and join two places elsewhere. A wall must
    /// lie between two different areas. A size equals the number of places in the area.
    Areas {
        walls: Vec<Link>,
        sizes: Vec<Option<Integer>>,
    },
    /// Each total equals the sum of the amounts in its area. Needs an [`Condition::Areas`] with the
    /// same walls beside it.
    Totals {
        walls: Vec<Link>,
        amounts: Vec<Integer>,
        totals: Vec<Option<Integer>>,
    },
    /// Each literal of a pair holds exactly when its two places lie in one area. Needs an
    /// [`Condition::Areas`] with the same walls beside it.
    Together {
        walls: Vec<Link>,
        pairs: Vec<Link>,
        /// How many places there are.
        places: usize,
    },
    /// Compares the shapes of areas. Needs an [`Condition::Areas`] with the same walls beside it.
    Shapes {
        walls: Vec<Link>,
        /// Where every place lies, once for each way to turn the whole. In the first way nothing is
        /// turned. One turn after another has to be one of the ways too. A place that lies nowhere
        /// doesn't belong to the shape of its area.
        looks: Vec<Vec<Option<Spot>>>,
        /// Each literal holds exactly when the area of the place has the same shape as the other:
        /// a shift brings one of them, turned in some way, onto the other.
        same: Vec<(usize, Other, Literal)>,
    },
}

const NO_WAY: &str = "a shape without a way to lie";

fn check_shape(turned: &[Vec<Spot>]) -> Checked {
    let first = turned.first().ok_or(NO_WAY)?;
    let alike = turned.iter().all(|one| one.len() == first.len());
    ensure(alike, "a shape that changes its size")?;
    check_spots(turned.iter().flatten())
}
fn check_looks(looks: &[Vec<Option<Spot>>]) -> Checked {
    let first = looks.first().ok_or(NO_WAY)?;
    let lie = |look: &[Option<Spot>]| look.iter().map(Option::is_some).collect::<Vec<_>>();
    let alike = looks.iter().all(|look| lie(look) == lie(first));
    ensure(alike, "a place that lies nowhere only after a turn")?;
    let different: HashSet<_> = first.iter().flatten().collect();
    ensure(
        different.len() == first.iter().flatten().count(),
        "two places at the same spot",
    )?;
    check_spots(looks.iter().flatten().flatten())
}
fn check_spots<'a>(mut spots: impl Iterator<Item = &'a Spot>) -> Checked {
    ensure(
        spots.all(|spot| spot.at.unsigned_abs() < 1 << 60),
        "a spot that is too far away",
    )
}

/// Where a place lies, for shapes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Spot {
    /// Only places of one kind can come to lie on each other without a turn, such as triangles that
    /// point up.
    pub kind: usize,
    /// The position as one number. A shift adds the same to all.
    pub at: i64,
}

/// What the shape of an area is compared with.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Other {
    /// The area of this place.
    Area(usize),
    /// A shape that is known, as it lies in each of the ways.
    Shape(Vec<Vec<Spot>>),
}

/// The model contradicts itself, such as by naming a value that it doesn't have.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Invalid {
    /// The position of the condition, or `None` for the rest of the model.
    pub condition: Option<usize>,
    pub reason: &'static str,
}

impl fmt::Display for Invalid {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self.condition {
            Some(i) => write!(f, "condition {i}: {}", self.reason),
            None => f.write_str(self.reason),
        }
    }
}
impl std::error::Error for Invalid {}

type Checked = Result<(), &'static str>;

fn ensure(fine: bool, reason: &'static str) -> Checked {
    if fine { Ok(()) } else { Err(reason) }
}

impl Model {
    /// Looks for a value, a number, a place or a state that doesn't exist.
    ///
    /// # Errors
    /// Names the first one that it finds.
    pub fn check(&self) -> Result<(), Invalid> {
        let about =
            |condition, checked: Checked| checked.map_err(|reason| Invalid { condition, reason });
        about(None, self.check_values())?;
        for (i, condition) in self.conditions.iter().enumerate() {
            about(Some(i), self.check_condition(condition))?;
        }
        Ok(())
    }

    fn check_values(&self) -> Checked {
        ensure(self.bools >= 0, "a negative number of yes-or-no values")?;
        // Every step of a number becomes a yes-or-no value too, and there must be room for helpers.
        let mut size = i64::from(self.bools);
        for &(low, high) in &self.ints {
            ensure(low <= high, "a number without a value")?;
            size += i64::from(high) - i64::from(low);
        }
        ensure(size < 1 << 28, "more values than the solver can name")?;
        ensure(
            self.show.iter().all(|&p| p > 0 && p <= self.bools),
            "show names a yes-or-no value that doesn't exist",
        )
    }

    #[expect(clippy::too_many_lines, reason = "one arm for every condition")]
    fn check_condition(&self, condition: &Condition) -> Checked {
        let literal = |p: Literal| {
            ensure(
                p != 0 && p.unsigned_abs() <= self.bools as u32,
                "a literal that doesn't exist",
            )
        };
        let literals = |ps: &[Literal]| ps.iter().try_for_each(|&p| literal(p));
        let integer = |i: Integer| ensure(i < self.ints.len(), "a number that doesn't exist");
        let place = |i, size| ensure(i < size, "a place that doesn't exist");
        let links = |links: &[Link], size| {
            links.iter().try_for_each(|&(a, b, p)| {
                place(a, size)?;
                place(b, size)?;
                literal(p)
            })
        };
        let optional = |ids: &[Option<Integer>]| ids.iter().flatten().try_for_each(|&i| integer(i));
        match condition {
            Condition::Or(ps) => literals(ps),
            Condition::Count(ps, compare) => {
                literals(ps)?;
                compare.when.map_or(Ok(()), literal)
            }
            Condition::Sum(bits, numbers, compare) => {
                bits.iter().try_for_each(|&(_, p)| literal(p))?;
                numbers.iter().try_for_each(|&(_, i)| integer(i))?;
                compare.when.map_or(Ok(()), literal)
            }
            &Condition::Is(p, i, _) => {
                literal(p)?;
                integer(i)
            }
            Condition::Different(ids) => ids.iter().try_for_each(|&i| integer(i)),
            Condition::Machine {
                of,
                next,
                start,
                accept,
            } => {
                literals(of)?;
                let state = |s| ensure(s < next.len(), "a state that doesn't exist");
                next.iter()
                    .flatten()
                    .flatten()
                    .chain([start])
                    .chain(accept)
                    .try_for_each(|&s| state(s))
            }
            Condition::Connected {
                places,
                links: joined,
            } => {
                literals(places)?;
                joined.iter().try_for_each(|&(a, b)| {
                    place(a, places.len())?;
                    place(b, places.len())
                })
            }
            Condition::Loop {
                points,
                links: drawn,
            } => links(drawn, *points),
            Condition::Areas { walls, sizes } => {
                links(walls, sizes.len())?;
                optional(sizes)
            }
            Condition::Totals {
                walls,
                amounts,
                totals,
            } => {
                ensure(
                    amounts.len() == totals.len(),
                    "not every place has an amount and a total",
                )?;
                links(walls, totals.len())?;
                amounts.iter().try_for_each(|&i| integer(i))?;
                optional(totals)
            }
            Condition::Together {
                walls,
                pairs,
                places,
            } => {
                links(walls, *places)?;
                links(pairs, *places)
            }
            Condition::Shapes { walls, looks, same } => {
                let size = looks.first().map_or(0, Vec::len);
                links(walls, size)?;
                same.iter().try_for_each(|&(one, ref other, p)| {
                    literal(p)?;
                    place(one, size)?;
                    match other {
                        &Other::Area(other) => place(other, size),
                        Other::Shape(turned) => check_shape(turned),
                    }
                })?;
                check_looks(looks)
            }
        }
    }
}
