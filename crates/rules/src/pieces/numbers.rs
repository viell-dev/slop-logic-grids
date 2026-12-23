//! Pieces that give a number.
use super::Meaning;
use crate::form::{Given, Kind, Named, Node, Place, Slot, Sort, Thing};
use crate::walk::{
    Comparison, Counted, Extreme, Mode, Read, Result, Term, Value, ValueOf, Walker, Way,
};

type Gives = std::result::Result<Sort, String>;

/// Something with a value for each of its places, or a number written on an item.
pub const WITH_VALUES: Slot = Slot::named(&[Thing::Layer, Thing::Mark, Thing::Field]);

/// Goes through places, with a number for each.
const OVER: &[Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::NUMBER];

/// The numbers of a piece that goes through places. It can make no difference to it that a place
/// comes several times.
pub fn over<M: Mode>(
    walker: &Walker<M>,
    node: &Node,
    env: &[Place],
    can_repeat: bool,
) -> Result<Vec<Counted<M::Truth, M::Number>>> {
    let number = node.tree(2);
    walker.each(
        node.tree(1),
        node.new_name(0),
        env,
        can_repeat.then_some(number),
        |member, inside| {
            Ok(Counted {
                on: member.on.clone(),
                is: walker.number(number, inside)?,
            })
        },
    )
}

/// Complains when what the first part names has no value at the place of the second one.
pub fn read_where(given: &Given) -> std::result::Result<(), String> {
    let puzzle = given.puzzle;
    let (name, on) = match given.named(0) {
        Named::Layer(layer) => (&puzzle.layers[*layer].name, puzzle.layers[*layer].on),
        Named::Mark(mark) => (
            &puzzle.marks[*mark].name,
            Kind::Spot(puzzle.marks[*mark].on),
        ),
        Named::Field(field) => return written_there(given, field),
        _ => unreachable!("this part names something that can be read"),
    };
    let places = Sort::Places(on).describe(puzzle);
    match given.sort(1) {
        None if on == Kind::Puzzle => Ok(()),
        None => Err(format!("'{name}' lies on {places}. Say on which one.")),
        Some(at) if at.kind() == Some(on) => Ok(()),
        Some(at) => Err(format!(
            "'{name}' lies on {places}, not on {}.",
            at.describe(puzzle)
        )),
    }
}
fn written_there(given: &Given, field: &str) -> std::result::Result<(), String> {
    let sets = &given.puzzle.sets;
    let has = |field: &str, set: usize| sets[set].fields.iter().any(|own| own == field);
    // While a set has no items, they could have any number.
    if let Kind::Item(set) = given.kind(1)
        && (sets[set].items.is_empty() || has(field, set))
    {
        return Ok(());
    }
    let owners = (0..sets.len()).filter(|&set| has(field, set));
    let owners: Vec<_> = owners
        .map(|set| format!("every {}", sets[set].name))
        .collect();
    let here = given.describe(1);
    Err(if owners.is_empty() {
        format!("Nothing called '{field}' is written on {here}.")
    } else {
        format!(
            "'{field}' is written on {}, not on {here}.",
            owners.join(" and ")
        )
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reading;
impl Meaning for Reading {
    const TAKES: &'static [Slot] = &[WITH_VALUES, Slot::PLACE.optional()];
    fn name(self) -> &'static str {
        "value"
    }
    fn say(self) -> &'static str {
        "the {0}{1: of }"
    }
    fn gives(self, given: &Given) -> Gives {
        read_where(given)?;
        match given.named(0) {
            Named::Layer(layer) if given.puzzle.layers[*layer].values.is_none() => Ok(Sort::Truth),
            Named::Mark(mark) if !given.puzzle.marks[*mark].numbered => {
                let name = &given.puzzle.marks[*mark].name;
                Err(format!(
                    "'{name}' is a mark without a number. Use 'has' to ask whether it is there."
                ))
            }
            _ => Ok(Sort::Number),
        }
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let (mode, puzzle) = (walker.mode, walker.puzzle);
        let whole = Place {
            kind: Kind::Puzzle,
            index: 0,
        };
        let at = node
            .maybe(1)
            .map_or(Ok(whole), |at| walker.place(at, env))?;
        Ok(match node.named(0) {
            Named::Layer(layer) => match mode.value(&puzzle.layers[*layer], at.index)? {
                Read::Truth(truth) => Value::Truth(truth),
                Read::Number(number) => Value::Number(number),
            },
            Named::Mark(mark) => {
                let number = puzzle.marks[*mark].at.get(&at.index).copied().flatten();
                Value::Number(mode.number(number))
            }
            Named::Field(field) => Value::Number(mode.number(puzzle.field(at, field))),
            _ => unreachable!("this part names something that can be read"),
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Count;
impl Meaning for Count {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH.optional()];
    fn name(self) -> &'static str {
        "count"
    }
    fn say(self) -> &'static str {
        "the number of {0} in {1}{2: where }"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let list = walker.each(
            node.tree(1),
            node.new_name(0),
            env,
            None,
            |member, inside| {
                let on = member.on.clone();
                let on = match node.maybe(2) {
                    None => on,
                    Some(says) => mode.and(&[on, walker.truth(says, inside, Way::Asked)?])?,
                };
                Ok(once(on, mode.number(Some(1))))
            },
        )?;
        Ok(Value::Number(mode.total(&list)?))
    }
}

fn once<T, N>(on: T, is: N) -> Term<T, N> {
    Term { on, times: 1, is }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Sum;
impl Meaning for Sum {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "sum"
    }
    fn say(self) -> &'static str {
        "the sum of {2} over {0} in {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let list = over(walker, node, env, false)?.into_iter();
        let list: Vec<_> = list.map(|one| once(one.on, one.is)).collect();
        Ok(Value::Number(walker.mode.total(&list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Product;
impl Meaning for Product {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "product"
    }
    fn say(self) -> &'static str {
        "the product of {2} over {0} in {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let number = node.tree(2);
        let list = walker.each(
            node.tree(1),
            node.new_name(0),
            env,
            None,
            |member, inside| {
                let is = walker.number(number, inside)?;
                mode.either(member.on.clone(), is, mode.number(Some(1)))
            },
        )?;
        let mut all = mode.number(Some(1));
        for one in &list {
            all = mode.times(&all, one)?;
        }
        Ok(Value::Number(all))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Different;
impl Meaning for Different {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "different"
    }
    fn say(self) -> &'static str {
        "how many different {2} there are over {0} in {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let list = over(walker, node, env, true)?;
        Ok(Value::Number(walker.mode.different(&list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Digits;
impl Meaning for Digits {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "digits"
    }
    fn say(self) -> &'static str {
        "{2} over {0} in {1}, read as one number"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let mut all = mode.number(Some(0));
        for Counted { on, is } in over(walker, node, env, false)? {
            let is_digit = mode.and(&[
                mode.compare(Comparison::AtLeast, &is, &mode.number(Some(0)))?,
                mode.compare(Comparison::AtMost, &is, &mode.number(Some(9)))?,
            ])?;
            let longer = mode.total(&[
                Term {
                    on: mode.truth(true),
                    times: 10,
                    is: all.clone(),
                },
                once(
                    mode.truth(true),
                    mode.either(is_digit, is, mode.number(None))?,
                ),
            ])?;
            all = mode.either(on, longer, all)?;
        }
        Ok(Value::Number(all))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Least(pub Extreme);
impl Meaning for Least {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        match self.0 {
            Extreme::Least => "least",
            Extreme::Most => "most",
        }
    }
    fn say(self) -> &'static str {
        match self.0 {
            Extreme::Least => "the smallest {2} over {0} in {1}",
            Extreme::Most => "the largest {2} over {0} in {1}",
        }
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let list = over(walker, node, env, true)?;
        Ok(Value::Number(walker.mode.extreme(self.0, &list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Plus;
impl Meaning for Plus {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER.many()];
    fn name(self) -> &'static str {
        "+"
    }
    fn say(self) -> &'static str {
        "{0} plus {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let parts = 0..node.parts().len();
        let list = parts.map(|k| Ok(once(mode.truth(true), walker.number(node.tree(k), env)?)));
        Ok(Value::Number(
            mode.total(&list.collect::<Result<Vec<_>>>()?)?,
        ))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Minus;
impl Meaning for Minus {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "-"
    }
    fn say(self) -> &'static str {
        "{0} minus {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let from = walker.number(node.tree(0), env)?;
        let away = walker.number(node.tree(1), env)?;
        Ok(Value::Number(minus(walker.mode, &from, &away)?))
    }
}
fn minus<M: Mode>(mode: &M, from: &M::Number, away: &M::Number) -> Result<M::Number> {
    let on = mode.truth(true);
    mode.total(&[
        once(on.clone(), from.clone()),
        Term {
            on,
            times: -1,
            is: away.clone(),
        },
    ])
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Times;
impl Meaning for Times {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "*"
    }
    fn say(self) -> &'static str {
        "{0} times {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let first = walker.number(node.tree(0), env)?;
        let second = walker.number(node.tree(1), env)?;
        Ok(Value::Number(walker.mode.times(&first, &second)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Apart;
impl Meaning for Apart {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "apart"
    }
    fn say(self) -> &'static str {
        "how far {0} and {1} are apart"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let first = walker.number(node.tree(0), env)?;
        let second = walker.number(node.tree(1), env)?;
        let both = [(&first, &second), (&second, &first)].map(|(from, away)| {
            Ok(Counted {
                on: mode.truth(true),
                is: minus(mode, from, away)?,
            })
        });
        let both = both.into_iter().collect::<Result<Vec<_>>>()?;
        Ok(Value::Number(mode.extreme(Extreme::Most, &both)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Divide {
    Whole,
    Rest,
}
impl Meaning for Divide {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        match self {
            Self::Whole => "whole",
            Self::Rest => "rest",
        }
    }
    fn say(self) -> &'static str {
        match self {
            Self::Whole => "how often {1} goes into {0}",
            Self::Rest => "the rest of {0} divided by {1}",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        if given.is_open(1) {
            return Err("What it is divided by has to be printed or fixed, and cannot depend on the answer.".into());
        }
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let by = mode.printed(&walker.number(node.tree(1), env)?);
        let Some(by) = by.filter(|&by| by >= 1) else {
            return Ok(Value::Number(mode.number(None)));
        };
        let (whole, rest) = mode.divide(&walker.number(node.tree(0), env)?, by)?;
        Ok(Value::Number(match self {
            Self::Whole => whole,
            Self::Rest => rest,
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Either;
impl Meaning for Either {
    const TAKES: &'static [Slot] = &[Slot::TRUTH, Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "either"
    }
    fn say(self) -> &'static str {
        "{1} if {0}, otherwise {2}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let when = walker.truth(node.tree(0), env, Way::Asked)?;
        let number = |k: usize| walker.number(node.tree(k), env);
        Ok(Value::Number(match mode.known(&when) {
            Some(true) => number(1)?,
            Some(false) => number(2)?,
            None => mode.either(when, number(1)?, number(2)?)?,
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Position;
impl Meaning for Position {
    const TAKES: &'static [Slot] = &[Slot::PLACE, Slot::PLACES];
    fn name(self) -> &'static str {
        "position"
    }
    fn say(self) -> &'static str {
        "the position of {0} in {1}"
    }
    fn gives(self, given: &Given) -> Gives {
        given.same_kind(0, 1).map(|()| Sort::Number)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let at = walker.place(node.tree(0), env)?;
        let list = walker.places(node.tree(1), env)?;
        let Some(k) = list.iter().position(|member| member.place == at) else {
            return Ok(Value::Number(mode.number(None)));
        };
        let before = list[..=k]
            .iter()
            .map(|member| once(member.on.clone(), mode.number(Some(1))));
        let before = mode.total(&before.collect::<Vec<_>>())?;
        Ok(Value::Number(mode.either(
            list[k].on.clone(),
            before,
            mode.number(None),
        )?))
    }
}
