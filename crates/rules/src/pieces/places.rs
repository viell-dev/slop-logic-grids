//! Pieces that give places.
use super::Meaning;
use crate::form::{Given, Kind, Named, Node, Place, Puzzle, Slot, Sort, Thing, Words};
use crate::grids::Spot;
use crate::walk::{Member, Mode, Result, Value, ValueOf, Walker, Way, bind};

type Gives = std::result::Result<Sort, String>;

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
fn read_kind(word: Option<&str>) -> (Kind, bool) {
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
    fn say(self) -> &'static str {
        "every {0}"
    }
    fn gives(self, given: &Given) -> Gives {
        Ok(Sort::Places(read_kind(given.word(0)).0))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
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
    fn say(self) -> &'static str {
        "every line ({0})"
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Places(Kind::Line))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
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
    fn say(self) -> &'static str {
        "every {0}"
    }
    fn gives(self, given: &Given) -> Gives {
        Ok(Sort::Places(match given.named(0) {
            Named::Mark(mark) => Kind::Spot(given.puzzle.marks[*mark].on),
            Named::Set(set) => Kind::Item(*set),
            _ => unreachable!("this part names a mark or a set"),
        }))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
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
            Words::These(&["by side or corner", ONLY_BY_CORNER]),
        )
        .optional(),
    ];
    fn name(self) -> &'static str {
        "at"
    }
    fn say(self) -> &'static str {
        "the {1}s at {0}{2:, }"
    }
    fn gives(self, given: &Given) -> Gives {
        let (from, puzzle) = (given.kind(0), given.puzzle);
        let (what, _) = read_kind(given.word(1));
        if !Self::has(from, what, puzzle) {
            return Err(format!(
                "A {} has no {}s.",
                from.word(puzzle),
                what.word(puzzle)
            ));
        }
        match given.word(2) {
            Some(how) if (from, what) != (Kind::CELL, Kind::CELL) => {
                Err(format!("'{how}' only goes with the cells at a cell."))
            }
            _ => Ok(Sort::Places(what)),
        }
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let puzzle = walker.puzzle;
        let from = walker.place(node.tree(0), env)?;
        if let Kind::Area(areas) = from.kind {
            return walker.area(areas, from.index);
        }
        let (kind, inner) = read_kind(node.word(1));
        let beside = puzzle.at(from, kind).unwrap_or_default();
        let list = match node.word(2) {
            None => beside,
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
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Where;
impl Meaning for Where {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH];
    fn name(self) -> &'static str {
        "where"
    }
    fn say(self) -> &'static str {
        "those {0} of {1} where {2}"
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
        let members = walker
            .places(node.tree(1), env)?
            .into_iter()
            .map(|Member { place, on }| {
                let holds = walker.truth(
                    node.tree(2),
                    &bind(env, node.new_name(0), place),
                    Way::Asked,
                )?;
                let on = walker.mode.and(&[on, holds])?;
                Ok(Member { place, on })
            });
        Ok(Value::Places(members.collect::<Result<_>>()?))
    }
    fn loose<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
    ) -> Result<Option<Vec<Member<M::Truth>>>> {
        let says = node.tree(2);
        let members = walker.each(
            node.tree(1),
            node.new_name(0),
            env,
            Some(says),
            |member, inside| {
                let holds = walker.truth(says, inside, Way::Asked)?;
                let on = walker.mode.and(&[member.on.clone(), holds])?;
                Ok(Member {
                    place: member.place,
                    on,
                })
            },
        );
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
    fn say(self) -> &'static str {
        "every {0}"
    }
    fn gives(self, given: &Given) -> Gives {
        match given.named(0) {
            Named::Areas(areas) => Ok(Sort::Places(Kind::Area(*areas))),
            _ => unreachable!("this part names areas"),
        }
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let areas = areas(node);
        let web = walker.web(areas)?;
        let members = walker.puzzle.every(Kind::Area(areas)).map(|place| {
            let on = walker.mode.first(&web.web, place.index)?;
            Ok(Member { place, on })
        });
        Ok(Value::Places(members.collect::<Result<_>>()?))
    }
    fn loose<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
    ) -> Result<Option<Vec<Member<M::Truth>>>> {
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
    fn say(self) -> &'static str {
        "the cells of the {0} of {1}"
    }
    fn gives(self, given: &Given) -> Gives {
        match given.named(0) {
            Named::Areas(areas) if given.kind(1) != Kind::CELL => {
                let (name, at) = (&given.puzzle.areas[*areas].name, given.describe(1));
                Err(format!("Only a cell lies in a {name}, not {at}."))
            }
            _ => Ok(Sort::Places(Kind::CELL)),
        }
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let at = walker.place(node.tree(1), env)?;
        walker.area(areas(node), at.index)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct About;
impl Meaning for About {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Rule])];
    fn name(self) -> &'static str {
        "about"
    }
    fn say(self) -> &'static str {
        "everything that '{0}' speaks about"
    }
    fn gives(self, given: &Given) -> Gives {
        let other = given.other();
        other.about.ok_or_else(|| {
            let name = other.name;
            format!("'{name}' speaks about the whole puzzle, not about places in it.")
        })
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        _: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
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
    fn say(self) -> &'static str {
        match self {
            Self::First => "the first of {0}",
            Self::Last => "the last of {0}",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        if given.is_open(0) {
            let which = self.name();
            return Err(format!(
                "Which one is {which} depends on the answer here. Take those 'where' the 'position' is the one you want."
            ));
        }
        Ok(Sort::Place(given.kind(0)))
    }
    fn mean<M: Mode>(
        self,
        walker: &Walker<M>,
        node: &Node,
        env: &[Place],
        _: Way,
    ) -> Result<ValueOf<M>> {
        let list = walker.places(node.tree(0), env)?;
        let one = match self {
            Self::First => list.first(),
            Self::Last => list.last(),
        };
        Ok(Value::Place(one.map(|member| member.place)))
    }
}
