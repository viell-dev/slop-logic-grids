//! Pieces about what comes first in a list of places, such as the cells of a line.
use super::Meaning;
use crate::form::{Given, Kind, Node, Place, Slot, Sort, Words};
use crate::grids::Spot;
use crate::walk::{Member, Mode, Result, Value, ValueOf, Walker, Way, bind};

type Gives = std::result::Result<Sort, String>;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Beside {
    Before,
    After,
}
impl Meaning for Beside {
    const TAKES: &'static [Slot] = &[Slot::PLACE, Slot::PLACES];
    fn name(self) -> &'static str {
        match self {
            Self::Before => "before",
            Self::After => "after",
        }
    }
    fn say(self) -> &'static str {
        match self {
            Self::Before => "what comes before {0} in {1}",
            Self::After => "what comes after {0} in {1}",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        given.same_kind(0, 1).map(|()| Sort::Places(given.kind(1)))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let at = walker.place(node.tree(0), env)?;
        let list = walker.places(node.tree(1), env)?;
        // Nothing comes before or after a place that isn't in the list itself.
        let Some(k) = list.iter().position(|member| member.place == at) else {
            return Ok(Value::Places([].into()));
        };
        let part = match self {
            Self::Before => &list[..k],
            Self::After => &list[k + 1..],
        };
        let members = part.iter().map(|member| {
            let on = walker.mode.and(&[list[k].on.clone(), member.on.clone()])?;
            Ok(Member {
                place: member.place,
                on,
            })
        });
        Ok(Value::Places(members.collect::<Result<_>>()?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct While;
impl Meaning for While {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH];
    fn name(self) -> &'static str {
        "while"
    }
    fn say(self) -> &'static str {
        "{0} from the start of {1}, as long as {2}"
    }
    fn gives(self, given: &Given) -> Gives {
        Ok(Sort::Places(given.kind(1)))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mode = walker.mode;
        let mut members = vec![];
        let mut going = mode.truth(true);
        for Member { place, on } in walker.places(node.tree(1), env)? {
            let inside = bind(env, node.new_name(0), place);
            let left_out = mode.not(on.clone());
            let holds = walker.truth(node.tree(2), &inside, Way::Asked)?;
            going = mode.and(&[going, mode.or(&[left_out, holds])?])?;
            if mode.known(&going) == Some(false) {
                break;
            }
            let on = mode.and(&[on, going.clone()])?;
            members.push(Member { place, on });
        }
        Ok(Value::Places(members.into()))
    }
}

/// A direction by its name. In a file it is called `direction`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Look;
impl Meaning for Look {
    const TAKES: &'static [Slot] = &[Slot::word(
        "direction",
        Words::Of(|grid| grid.directions.iter().map(|one| one.name).collect()),
    )];
    fn name(self) -> &'static str {
        "direction"
    }
    fn say(self) -> &'static str {
        "{0}"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Place(Kind::Direction))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let mut all = walker.puzzle.grid.directions.iter();
        let index = all.position(|one| Some(one.name) == node.word(0));
        Ok(Value::Place(index.map(|index| Place {
            kind: Kind::Direction,
            index,
        })))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Ray;
impl Meaning for Ray {
    const TAKES: &'static [Slot] = &[
        Slot::PLACE,
        Slot::PLACE,
        Slot::word("kind of place", Words::These(&["cell", "side"])),
    ];
    fn name(self) -> &'static str {
        "ray"
    }
    fn say(self) -> &'static str {
        "every {2} from {0} on, looking {1}"
    }
    fn gives(self, given: &Given) -> Gives {
        if given.kind(0) != Kind::CELL {
            let from = given.describe(0);
            return Err(format!(
                "Only from a cell one can look along a line, not from {from}."
            ));
        }
        if given.kind(1) != Kind::Direction {
            return Err(format!(
                "A direction is needed here, not {}.",
                given.describe(1)
            ));
        }
        Ok(Sort::Places(seen(given.word(2))))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let grid = &walker.puzzle.grid;
        let kind = seen(node.word(2));
        let next = &grid.directions[walker.place(node.tree(1), env)?.index].next;
        let sides = &grid.at[Spot::Cell][Spot::Side];
        let mut from = walker.place(node.tree(0), env)?.index;
        let mut members = vec![];
        while let Some(to) = next[from] {
            let crossed = sides[from].iter().find(|&side| sides[to].contains(side));
            let index = if kind == Kind::CELL {
                Some(to)
            } else {
                crossed.copied()
            };
            members.extend(index.map(|index| Member {
                place: Place { kind, index },
                on: walker.mode.truth(true),
            }));
            from = to;
        }
        Ok(Value::Places(members.into()))
    }
}
fn seen(word: Option<&str>) -> Kind {
    if word == Some("side") {
        Kind::SIDE
    } else {
        Kind::CELL
    }
}
