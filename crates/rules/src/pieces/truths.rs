//! Pieces that give a yes or no.
use super::Meaning;
use super::numbers::{WITH_VALUES, over, read_where};
use super::touching::{TOUCH, fits, touching};
use crate::form::{Given, Kind, Named, Node, Place, Slot, Sort, Thing};
use crate::walk::{Comparison, Mode, Read, Result, Value, ValueOf, Walker, Way, WebLink, bind};
use std::collections::HashMap;

type Gives = std::result::Result<Sort, String>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Compare(pub Comparison);
impl Meaning for Compare {
    const TAKES: &'static [Slot] = &[Slot::VALUE, Slot::VALUE];
    fn name(self) -> &'static str {
        match self.0 {
            Comparison::Equal => "=",
            Comparison::Unequal => "!=",
            Comparison::Less => "<",
            Comparison::AtMost => "<=",
            Comparison::More => ">",
            Comparison::AtLeast => ">=",
        }
    }
    fn say(self) -> &'static str {
        match self.0 {
            Comparison::Equal => "{0} is {1}",
            Comparison::Unequal => "{0} is not {1}",
            Comparison::Less => "{0} is less than {1}",
            Comparison::AtMost => "{0} is at most {1}",
            Comparison::More => "{0} is more than {1}",
            Comparison::AtLeast => "{0} is at least {1}",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        let truths = [0, 1].iter().all(|&k| given.sort(k) == Some(Sort::Truth));
        if truths && !matches!(self.0, Comparison::Equal | Comparison::Unequal) {
            return Err(
                "A yes or no is neither more nor less than another. Compare them with = or !=."
                    .into(),
            );
        }
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let (left, right) = (node.tree(0), node.tree(1));
        if left.sort == Sort::Truth && right.sort == Sort::Truth {
            let left = walker.truth(left, env, Way::Asked)?;
            let same = mode.same(left, walker.truth(right, env, Way::Asked)?)?;
            return Ok(Value::Truth(if self.0 == Comparison::Equal {
                same
            } else {
                mode.not(same)
            }));
        }
        let left = walker.number(left, env)?;
        Ok(Value::Truth(mode.compare(
            self.0,
            &left,
            &walker.number(right, env)?,
        )?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Join {
    And,
    Or,
}
impl Meaning for Join {
    const TAKES: &'static [Slot] = &[Slot::TRUTH, Slot::TRUTH.many()];
    fn name(self) -> &'static str {
        match self {
            Self::And => "and",
            Self::Or => "or",
        }
    }
    fn say(self) -> &'static str {
        match self {
            Self::And => "{0} and {1}",
            Self::Or => "{0} or {1}",
        }
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        way: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let mut list = vec![];
        for k in 0..node.parts().len() {
            let part = walker.truth(node.tree(k), env, way)?;
            // What settles it ends it at once, and nothing is asked of the parts behind.
            if mode.known(&part) == Some(self == Self::Or) {
                return Ok(Value::Truth(part));
            }
            list.push(part);
        }
        Ok(Value::Truth(match self {
            Self::And => mode.and(&list)?,
            Self::Or => mode.or(&list)?,
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Not;
impl Meaning for Not {
    const TAKES: &'static [Slot] = &[Slot::TRUTH];
    fn name(self) -> &'static str {
        "not"
    }
    fn say(self) -> &'static str {
        "not: {0}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        way: Way,
    ) -> Result<ValueOf<M>> {
        let truth = walker.truth(node.tree(0), env, way.opposite())?;
        Ok(Value::Truth(walker.mode.not(truth)))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct If;
impl Meaning for If {
    const TAKES: &'static [Slot] = &[Slot::TRUTH, Slot::TRUTH];
    fn name(self) -> &'static str {
        "if"
    }
    fn say(self) -> &'static str {
        "if {0} then {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        way: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let when = walker.truth(node.tree(0), env, way.opposite())?;
        if mode.known(&when) == Some(false) {
            return Ok(Value::Truth(mode.truth(true)));
        }
        let then = walker.truth(node.tree(1), env, way)?;
        Ok(Value::Truth(mode.or(&[mode.not(when), then])?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum All {
    All,
    Some,
}
impl Meaning for All {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH];
    fn name(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Some => "some",
        }
    }
    fn say(self) -> &'static str {
        match self {
            Self::All => "for every {0} in {1}: {2}",
            Self::Some => "for at least one {0} in {1}: {2}",
        }
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        way: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let says = node.tree(2);
        let list = walker.each(
            node.tree(1),
            node.new_name(0),
            env,
            Some(says),
            |member, inside| {
                let holds = walker.truth(says, inside, way)?;
                let on = member.on.clone();
                match self {
                    Self::All => mode.or(&[mode.not(on), holds]),
                    Self::Some => mode.and(&[on, holds]),
                }
            },
        )?;
        Ok(Value::Truth(match self {
            Self::All => mode.and(&list)?,
            Self::Some => mode.or(&list)?,
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Distinct;
impl Meaning for Distinct {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::NUMBER];
    fn name(self) -> &'static str {
        "distinct"
    }
    fn say(self) -> &'static str {
        "{2} differs for all {0} in {1}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let list = over(walker, node, env, false)?;
        Ok(Value::Truth(walker.mode.distinct(&list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Connected;
impl Meaning for Connected {
    const TAKES: &'static [Slot] = &[
        Slot::new_name(1),
        Slot::AMONG,
        Slot::TRUTH.optional(),
        TOUCH,
    ];
    fn name(self) -> &'static str {
        "connected"
    }
    fn say(self) -> &'static str {
        "all {0} in {1}{2: where } hang together{3: }"
    }
    fn gives(self, given: &Given) -> Gives {
        fits(given.kind(1), given.word(3)).map(|()| Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        way: Way,
    ) -> Result<ValueOf<M>> {
        let (mode, grid) = (walker.mode, &walker.puzzle.grid);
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
                Ok((member.place, on))
            },
        )?;
        let Some(&(
            Place {
                kind: Kind::Spot(spot),
                ..
            },
            _,
        )) = list.first()
        else {
            return Ok(Value::Truth(mode.truth(true)));
        };
        let next = touching(grid, spot, node.word(3));
        let position: HashMap<usize, usize> = list
            .iter()
            .enumerate()
            .map(|(k, (at, _))| (at.index, k))
            .collect();
        let mut links = vec![];
        for (k, (at, _)) in list.iter().enumerate() {
            let others = next[at.index]
                .iter()
                .filter_map(|other| position.get(other));
            links.extend(others.filter(|&&to| to > k).map(|&to| WebLink {
                a: k,
                b: to,
                joined: mode.truth(true),
            }));
        }
        let on: Vec<_> = list.into_iter().map(|(_, on)| on).collect();
        let web = mode.web(&on, links, true)?;
        Ok(Value::Truth(mode.connected(&web, way)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Has;
impl Meaning for Has {
    const TAKES: &'static [Slot] = &[WITH_VALUES, Slot::PLACE];
    fn name(self) -> &'static str {
        "has"
    }
    fn say(self) -> &'static str {
        "{1} has a {0}"
    }
    fn gives(self, given: &Given) -> Gives {
        read_where(given)?;
        match given.named(0) {
            Named::Layer(layer) if given.puzzle.layers[*layer].values.is_none() => {
                let name = &given.puzzle.layers[*layer].name;
                Err(format!("'{name}' is a yes or no already. Use 'value'."))
            }
            _ => Ok(Sort::Truth),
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
        let at = walker.place(node.tree(1), env)?;
        Ok(Value::Truth(match node.named(0) {
            Named::Layer(layer) => match mode.value(&puzzle.layers[*layer], at.index)? {
                Read::Number(number) => mode.is_there(&number),
                Read::Truth(_) => unreachable!("the reader has made sure that it holds numbers"),
            },
            Named::Mark(mark) => mode.truth(puzzle.marks[*mark].at.contains_key(&at.index)),
            Named::Field(field) => mode.truth(puzzle.field(at, field).is_some()),
            _ => unreachable!("this part names something that can be read"),
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct In;
impl Meaning for In {
    const TAKES: &'static [Slot] = &[Slot::PLACE, Slot::PLACES];
    fn name(self) -> &'static str {
        "in"
    }
    fn say(self) -> &'static str {
        "{0} is one of {1}"
    }
    fn gives(self, given: &Given) -> Gives {
        given.same_kind(0, 1).map(|()| Sort::Truth)
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let at = walker.place(node.tree(0), env)?;
        let members = walker.places(node.tree(1), env)?.into_iter();
        let same: Vec<_> = members
            .filter(|member| member.place == at)
            .map(|member| member.on)
            .collect();
        Ok(Value::Truth(walker.mode.or(&same)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Holds;
impl Meaning for Holds {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Rule]), Slot::PLACE.optional()];
    fn name(self) -> &'static str {
        "holds"
    }
    fn say(self) -> &'static str {
        "'{0}' holds{1: for }"
    }
    fn gives(self, given: &Given) -> Gives {
        let name = given.other().name;
        let Some(about) = given.other().about else {
            return match given.sort(1) {
                None => Ok(Sort::Truth),
                Some(_) => Err(format!(
                    "'{name}' speaks about the whole puzzle, not about one place."
                )),
            };
        };
        let places = about.describe(given.puzzle);
        match given.sort(1) {
            None => Err(format!(
                "'{name}' speaks about {places}. Say for which one."
            )),
            Some(at) if at.kind() == about.kind() => Ok(Sort::Truth),
            Some(at) => {
                let at = at.describe(given.puzzle);
                Err(format!("'{name}' speaks about {places}, not about {at}."))
            }
        }
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let rule = walker.rule(node, 0);
        let inside = match node.maybe(1) {
            None => vec![],
            Some(at) => bind(&[], 0, walker.place(at, env)?),
        };
        Ok(Value::Truth(walker.truth(
            &rule.must,
            &inside,
            Way::Asked,
        )?))
    }
}
