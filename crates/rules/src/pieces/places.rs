//! Pieces that give places.
use super::Meaning;
use super::touching::{BY_SIDE, BY_SIDE_OR_CORNER};
use crate::form::{
    Given, Gives, Kind, Named, Node, Place, Puzzle, Slot, Sort, Thing, Words, wrong,
};
use crate::grids::Spot;
use crate::say::{Frame, GAP, Many, Noun, One, Parts, Said, words};
use crate::walk::{Ask, Member, Mode, Result, Value, ValueOf, Walker, Way, bind};

/// `inner` leaves out the sides and corners on the rim.
const KIND: Slot = Slot::word(
    "kind of place",
    Words::These(&[
        "cell",
        "side",
        "corner",
        "inner side",
        "inner corner",
        "direction",
    ]),
);
const ONLY_BY_CORNER: &str = "only by corner";

/// The kind that such a word means, and whether only the inner ones are meant.
pub fn read_kind(word: Option<&str>) -> (Kind, bool) {
    let word = word.unwrap_or_default();
    let inner = word.strip_prefix("inner ");
    let spot = Spot::called(inner.unwrap_or(word));
    (spot.map_or(Kind::Direction, Kind::Spot), inner.is_some())
}
/// Places that are there without any doubt.
fn certain<M: Mode>(walker: &Walker<M>, places: impl Iterator<Item = Place>) -> ValueOf<M> {
    let member = |place| Member {
        place,
        on: walker.mode.truth(true),
    };
    Value::Places(places.map(member).collect())
}
fn is_inner(puzzle: &Puzzle, place: Place) -> bool {
    match place.kind {
        Kind::Spot(spot) => puzzle.grid.inner[spot][place.index],
        _ => true,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Every;
impl Meaning for Every {
    const TAKES: &'static [Slot] = &[KIND];
    fn name(self) -> &'static str {
        "every"
    }
    fn say(self, of: &Parts) -> Said {
        let (kind, _) = read_kind(Some(of.word(0)));
        Said::Many(Many::new(Noun::of(of.word(0)), Some(kind)))
    }
    fn block(self, _: &Parts) -> Frame {
        "all {many 0}".into()
    }
    fn help(self) -> &'static str {
        "Every place of one kind."
    }
    fn gives(self, given: &Given) -> Gives {
        Ok(Sort::Places(read_kind(given.word(0)).0))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { walker, node, .. } = ask;
        let puzzle = walker.puzzle;
        let (kind, inner) = read_kind(node.word(0));
        let all = puzzle
            .every(kind)
            .filter(|&one| !inner || is_inner(puzzle, one));
        Ok(certain(walker, all))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Lines;
impl Meaning for Lines {
    const TAKES: &'static [Slot] = &[Slot::word(
        "kind of line",
        Words::Of(|grid| grid.families().chain(["any"]).collect()),
    )];
    fn name(self) -> &'static str {
        "lines"
    }
    fn say(self, of: &Parts) -> Said {
        let noun = match of.word(0) {
            "any" => Noun::of(&of.grid().any_line()),
            family => Noun::of(family),
        };
        Said::Many(Many::new(noun, Some(Kind::Line)))
    }
    fn block(self, _: &Parts) -> Frame {
        "all {many 0}".into()
    }
    fn help(self) -> &'static str {
        "Every line of one kind, such as every row."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Places(Kind::Line))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { walker, node, .. } = ask;
        let family = node.word(0).filter(|&word| word != "any");
        let of = |line: &Place| walker.puzzle.grid.lines[line.index].family;
        let all = walker.puzzle.every(Kind::Line);
        Ok(certain(
            walker,
            all.filter(|line| family.is_none_or(|family| family == of(line))),
        ))
    }
}

/// The places of a mark, or the items of a set. In a file it is called `given`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct GivenAll;
impl Meaning for GivenAll {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Mark, Thing::Set])];
    fn name(self) -> &'static str {
        "given"
    }
    fn say(self, of: &Parts) -> Said {
        Said::Many(Many::new(Noun::of(of.word(0)), of.kind_given(0)))
    }
    fn block(self, _: &Parts) -> Frame {
        "all {many 0}".into()
    }
    fn help(self) -> &'static str {
        "Everything of one kind that is printed, such as every cage."
    }
    fn gives(self, given: &Given) -> Gives {
        Ok(Sort::Places(match given.named(0) {
            Named::Mark(mark) => Kind::Spot(given.puzzle.marks[*mark].on),
            Named::Set(set) => Kind::Item(*set),
            _ => unreachable!("this part names a mark or a set"),
        }))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { walker, node, .. } = ask;
        let puzzle = walker.puzzle;
        Ok(match node.named(0) {
            Named::Mark(mark) => {
                let mark = &puzzle.marks[*mark];
                let place = |&index: &usize| Place {
                    kind: Kind::Spot(mark.on),
                    index,
                };
                certain(walker, mark.places.iter().map(place))
            }
            Named::Set(set) => certain(walker, puzzle.every(Kind::Item(*set))),
            _ => unreachable!("this part names a mark or a set"),
        })
    }
}

/// The places that lie at another one, or belong to it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct At;
impl At {
    /// Whether such a place has places of that kind lying at it.
    fn has(kind: Kind, what: Kind, puzzle: &Puzzle) -> bool {
        match kind {
            Kind::Line | Kind::Area(_) => what == Kind::CELL,
            Kind::Item(set) => {
                let mut items = puzzle.sets[set].items.iter();
                items.all(|item| item.holds.iter().any(|(kind, _)| *kind == what))
            }
            Kind::Spot(_) => what != Kind::Direction,
            Kind::Direction | Kind::Puzzle => false,
        }
    }
}
impl Meaning for At {
    const TAKES: &'static [Slot] = &[
        Slot::PLACE,
        KIND,
        Slot::word(
            "way to touch",
            Words::These(&[BY_SIDE, BY_SIDE_OR_CORNER, ONLY_BY_CORNER]),
        )
        .optional(),
    ];
    fn name(self) -> &'static str {
        "at"
    }
    fn say(self, of: &Parts) -> Said {
        let from = of.one(0);
        let (what, _) = read_kind(Some(of.word(1)));
        let lie = match (from.kind, what) {
            (Some(Kind::Spot(Spot::Cell)), Kind::Spot(Spot::Cell)) => {
                match (of.is_left_out(2), of.word(2)) {
                    (true, _) | (_, BY_SIDE) => " next to ",
                    (_, ONLY_BY_CORNER) => " touching only a corner of ",
                    (_, GAP) => " touching ___ of ",
                    _ => " touching a side or corner of ",
                }
            }
            (Some(Kind::Line | Kind::Item(_) | Kind::Area(_)), _) => " in ",
            (Some(Kind::Spot(Spot::Side)), Kind::Spot(Spot::Side)) => " meeting ",
            (Some(Kind::Spot(Spot::Side)), Kind::Spot(Spot::Corner)) => " at the ends of ",
            (Some(Kind::Spot(Spot::Corner)), Kind::Spot(Spot::Corner)) => " next to ",
            _ => " at ",
        };
        let many = Many::new(Noun::of(of.word(1)), Some(what));
        Said::Many(many.with_tail(words![lie, &from.is.words], from.is.loose))
    }
    fn block(self, of: &Parts) -> Frame {
        let kind = |spot| Some(Kind::Spot(spot));
        let (what, _) = read_kind(Some(of.word(1)));
        match (of.one(0).kind, Some(what)) {
            (Some(Kind::CELL), Some(Kind::CELL)) => "{many 1} touching {0}[ {2}]",
            (Some(Kind::Line | Kind::Item(_) | Kind::Area(_)), _) => "{many 1} in {0}",
            (from, what) if from == kind(Spot::Side) && what == from => "{many 1} meeting {0}",
            (from, what) if from == kind(Spot::Side) && what == kind(Spot::Corner) => {
                "{many 1} at the ends of {0}"
            }
            (from, what) if from == kind(Spot::Corner) && what == from => "{many 1} next to {0}",
            _ => "{many 1} at {0}",
        }
        .into()
    }
    fn help(self) -> &'static str {
        "The cells, sides or corners that touch a place or belong to it."
    }
    fn gives(self, given: &Given) -> Gives {
        let (from, puzzle) = (given.kind(0), given.puzzle);
        let (what, _) = read_kind(given.word(1));
        if !Self::has(from, what, puzzle) {
            return wrong(format!(
                "A {} has no {}s.",
                from.word(puzzle),
                what.word(puzzle)
            ));
        }
        match given.word(2) {
            Some(how) if (from, what) != (Kind::CELL, Kind::CELL) => {
                wrong(format!("'{how}' only goes with the cells at a cell."))
            }
            Some(ONLY_BY_CORNER) if !puzzle.grid.has_only_by_corner => {
                let pattern = puzzle.grid.pattern.name();
                wrong(format!(
                    "No two cells touch only by a corner in a grid of kind '{pattern}'."
                ))
            }
            _ => Ok(Sort::Places(what)),
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { walker, node, .. } = ask;
        let puzzle = walker.puzzle;
        if let Some((areas, cell)) = self.area(ask)? {
            return walker.area(areas, cell);
        }
        let from = ask.place(0)?;
        let (kind, inner) = read_kind(node.word(1));
        let beside = puzzle.at(from, kind).unwrap_or_default();
        let list = match node.word(2) {
            None | Some(BY_SIDE) => beside,
            Some(_) => &puzzle.grid.near[from.index],
        };
        let only_by_corner = node.word(2) == Some(ONLY_BY_CORNER);
        let list = list
            .iter()
            .filter(|one| !only_by_corner || !beside.contains(one));
        let list = list.map(|&index| Place { kind, index });
        Ok(certain(
            walker,
            list.filter(|&one| !inner || is_inner(puzzle, one)),
        ))
    }
    fn area<M: Mode>(self, ask: &Ask<M>) -> Result<Option<(usize, usize)>> {
        let from = ask.place(0)?;
        Ok(match from.kind {
            Kind::Area(areas) => Some((areas, from.index)),
            _ => None,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Where;
impl Meaning for Where {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH];
    fn name(self) -> &'static str {
        "where"
    }
    fn say(self, of: &Parts) -> Said {
        Said::Many(of.many(1).for_which(of.name(0), &of.truth(2)))
    }
    fn block(self, _: &Parts) -> Frame {
        "those {many 0} among {1} where {2}".into()
    }
    fn help(self) -> &'static str {
        "Only those places for which something holds."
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
        let members = ask.places(1)?.into_iter().map(|Member { place, on }| {
            let holds = walker.truth(
                node.tree(2),
                &bind(env, node.new_name(0), place),
                Way::Asked,
            )?;
            let on = mode.and(&[on, holds])?;
            Ok(Member { place, on })
        });
        Ok(Value::Places(members.collect::<Result<_>>()?))
    }
    fn loose<M: Mode>(self, ask: &Ask<M>) -> Result<Option<Vec<Member<M::Truth>>>> {
        let &Ask {
            walker, mode, node, ..
        } = ask;
        let says = node.tree(2);
        let members = ask.each(Some(says), |member, inside| {
            let holds = walker.truth(says, inside, Way::Asked)?;
            let on = mode.and(&[member.on.clone(), holds])?;
            Ok(Member {
                place: member.place,
                on,
            })
        });
        members.map(Some)
    }
}

fn areas(node: &Node) -> usize {
    match node.named(0) {
        Named::Areas(areas) => *areas,
        _ => unreachable!("this part names areas"),
    }
}

/// Every area, by the first of its cells. In a file it is called `areas`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AreasAll;
impl Meaning for AreasAll {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Areas])];
    fn name(self) -> &'static str {
        "areas"
    }
    fn say(self, of: &Parts) -> Said {
        Said::Many(Many::new(Noun::of(of.word(0)), Some(Kind::Area(0))))
    }
    fn block(self, _: &Parts) -> Frame {
        "all {many 0}".into()
    }
    fn help(self) -> &'static str {
        "Every one of these areas."
    }
    fn gives(self, given: &Given) -> Gives {
        match given.named(0) {
            Named::Areas(areas) => Ok(Sort::Places(Kind::Area(*areas))),
            _ => unreachable!("this part names areas"),
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker, mode, node, ..
        } = ask;
        let areas = areas(node);
        let web = walker.web(areas)?;
        let members = walker.puzzle.every(Kind::Area(areas)).map(|place| {
            let on = mode.first(&web.web, place.index)?;
            Ok(Member { place, on })
        });
        Ok(Value::Places(members.collect::<Result<_>>()?))
    }
    fn loose<M: Mode>(self, ask: &Ask<M>) -> Result<Option<Vec<Member<M::Truth>>>> {
        let &Ask { walker, node, .. } = ask;
        let areas = areas(node);
        let web = walker.web(areas)?;
        let members = walker.puzzle.every(Kind::Area(areas)).map(|place| Member {
            place,
            on: web.on[place.index].clone(),
        });
        Ok(Some(members.collect()))
    }
}

/// The cells in the area of a cell. In a file it is called `area`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AreaOf;
impl Meaning for AreaOf {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Areas]), Slot::PLACE];
    fn name(self) -> &'static str {
        "area"
    }
    fn say(self, of: &Parts) -> Said {
        let cell = of.one(1);
        let tail = words![" in the ", of.word(0), " of ", &cell.is.words];
        let cells = Many::new(Noun::of("cell"), Some(Kind::CELL));
        Said::Many(cells.with_tail(tail, cell.is.loose))
    }
    fn block(self, _: &Parts) -> Frame {
        "cells in the {0} of {1}".into()
    }
    fn help(self) -> &'static str {
        "The cells that lie in the same area as one of them."
    }
    fn gives(self, given: &Given) -> Gives {
        match given.named(0) {
            Named::Areas(areas) if given.kind(1) != Kind::CELL => {
                let (name, at) = (&given.puzzle.areas[*areas].name, given.describe(1));
                wrong(format!("Only a cell lies in a {name}, not {at}."))
            }
            _ => Ok(Sort::Places(Kind::CELL)),
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        ask.walker.area(areas(ask.node), ask.place(1)?.index)
    }
    fn area<M: Mode>(self, ask: &Ask<M>) -> Result<Option<(usize, usize)>> {
        Ok(Some((areas(ask.node), ask.place(1)?.index)))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct About;
impl Meaning for About {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Rule])];
    fn name(self) -> &'static str {
        "about"
    }
    fn say(self, of: &Parts) -> Said {
        let tail = words![" that '", of.word(0), "' is about"];
        Said::Many(of.about(0).with_tail(tail, false))
    }
    fn block(self, _: &Parts) -> Frame {
        "those that {0} is about".into()
    }
    fn help(self) -> &'static str {
        "The places that another rule speaks about."
    }
    fn gives(self, given: &Given) -> Gives {
        let other = given.other();
        let whole = || {
            let name = other.name;
            wrong(format!(
                "'{name}' speaks about the whole puzzle, not about places in it."
            ))
        };
        other.about.map_or_else(whole, Ok)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { walker, node, .. } = ask;
        let each = walker.rule(node, 0).each.as_ref();
        walker.value(
            each.expect("this rule speaks about places"),
            &[],
            Way::Asked,
        )
    }
}

/// The first or last one of places.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum End {
    First,
    Last,
}
impl Meaning for End {
    const TAKES: &'static [Slot] = &[Slot::PLACES];
    fn name(self) -> &'static str {
        match self {
            Self::First => "first",
            Self::Last => "last",
        }
    }
    fn say(self, of: &Parts) -> Said {
        let which = match self {
            Self::First => "the first ",
            Self::Last => "the last ",
        };
        let among = of.many(0);
        let (noun, kind) = (among.noun.clone(), among.kind);
        Said::One(One::new(
            words![which, among.each(None)],
            among.loose,
            noun,
            kind,
        ))
    }
    fn block(self, _: &Parts) -> Frame {
        let which = match self {
            Self::First => "first",
            Self::Last => "last",
        };
        format!("the {{={which}}} of {{0}}").into()
    }
    fn help(self) -> &'static str {
        match self {
            Self::First => {
                "The first place of a list. Around a corner, the cells go clockwise, on squares from the upper left one."
            }
            Self::Last => "The last place of a list.",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        if given.is_open(0) {
            let (which, position) = match self {
                Self::First => ("first", "is 1"),
                Self::Last => ("last", "is their 'count'"),
            };
            return wrong(format!(
                "Which one is {which} depends on the answer here. Take the places 'where' the 'position' among them {position}."
            ));
        }
        Ok(Sort::Place(given.kind(0)))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let list = ask.places(0)?;
        let one = match self {
            Self::First => list.first(),
            Self::Last => list.last(),
        };
        Ok(Value::Place(one.map(|member| member.place)))
    }
}
