//! Pieces about what comes first in a list of places, such as the cells of a line.
use super::Meaning;
use super::places::read_kind;
use crate::form::{Given, Gives, Kind, Place, Slot, Sort, Words, wrong};
use crate::grids::Spot;
use crate::say::{Frame, Many, Noun, One, Parts, Said, words};
use crate::walk::{Ask, Member, Mode, Result, Value, ValueOf, Way, bind};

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
    fn say(self, of: &Parts) -> Said {
        let lies = match self {
            Self::Before => " before ",
            Self::After => " after ",
        };
        Said::Many(of.many(1).that(&words![lies, of.one(0).is.tight()]))
    }
    fn block(self, _: &Parts) -> Frame {
        let which = match self {
            Self::Before => "before",
            Self::After => "after",
        };
        format!("those {{={which}}} {{0}} among {{1}}").into()
    }
    fn help(self) -> &'static str {
        match self {
            Self::Before => "The part of a list that comes before one of its places.",
            Self::After => "The part of a list that comes after one of its places.",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        given.same_kind(0, 1).map(|()| Sort::Places(given.kind(1)))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let at = ask.place(0)?;
        let list = ask.places(1)?;
        // Nothing comes before or after a place that isn't in the list itself.
        let Some(k) = list.iter().position(|member| member.place == at) else {
            return Ok(Value::Places([].into()));
        };
        let part = match self {
            Self::Before => &list[..k],
            Self::After => &list[k + 1..],
        };
        let members = part.iter().map(|member| {
            let on = mode.and(&[list[k].on.clone(), member.on.clone()])?;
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
    fn say(self, of: &Parts) -> Said {
        let (among, holds) = (of.many(1), of.truth(2));
        let among = Many {
            name: of.name(0),
            ..among
        };
        let tail = words![
            &among.tail,
            ", from the first one on, as long as ",
            &holds.yes.words
        ];
        Said::Many(among.with_tail(tail, true))
    }
    fn block(self, _: &Parts) -> Frame {
        "the first {many 0} among {1}, as long as {2}".into()
    }
    fn help(self) -> &'static str {
        "The first places of a list, up to where something no longer holds."
    }
    fn gives(self, given: &Given) -> Gives {
        Ok(Sort::Places(given.kind(1)))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            env,
            ..
        } = ask;
        let mut members = vec![];
        let mut going = mode.truth(true);
        for Member { place, on } in ask.places(1)? {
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
    fn say(self, of: &Parts) -> Said {
        let noun = Noun::of("direction");
        Said::One(One {
            fixed: true,
            ..One::new(of.word(0), false, noun, Some(Kind::Direction))
        })
    }
    fn block(self, _: &Parts) -> Frame {
        "{0}".into()
    }
    fn help(self) -> &'static str {
        "One direction."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Place(Kind::Direction))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { walker, node, .. } = ask;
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
    fn say(self, of: &Parts) -> Said {
        let (from, to) = (of.one(0), of.one(1));
        let to = if to.fixed {
            to.is.words
        } else {
            words!["in ", to.is.tight()]
        };
        let (kind, _) = read_kind(Some(of.word(2)));
        let tail = words![" passed when looking ", to, " from ", from.is.tight()];
        Said::Many(Many::new(Noun::of(of.word(2)), Some(kind)).with_tail(tail, false))
    }
    fn block(self, of: &Parts) -> Frame {
        if of.one(1).name.is_some() {
            "{many 2} passed when looking in {1} from {0}".into()
        } else {
            "{many 2} passed when looking {1} from {0}".into()
        }
    }
    fn help(self) -> &'static str {
        "What one passes when looking from a cell, the nearest first. The cell itself isn't one of them."
    }
    fn gives(self, given: &Given) -> Gives {
        if given.kind(0) != Kind::CELL {
            let from = given.describe(0);
            return wrong(format!(
                "Only from a cell one can look along a line, not from {from}."
            ));
        }
        if given.kind(1) != Kind::Direction {
            return wrong(format!(
                "A direction is needed here, not {}.",
                given.describe(1)
            ));
        }
        Ok(Sort::Places(seen(given.word(2))))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker, mode, node, ..
        } = ask;
        let grid = &walker.puzzle.grid;
        let kind = seen(node.word(2));
        let next = &grid.directions[ask.place(1)?.index].next;
        let sides = &grid.at[Spot::Cell][Spot::Side];
        let mut from = ask.place(0)?.index;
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
                on: mode.truth(true),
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
