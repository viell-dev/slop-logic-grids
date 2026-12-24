//! Pieces about how places lie to each other on the grid.
use super::Meaning;
use crate::form::{Given, Gives, Kind, Place, Slot, Sort, Words, wrong};
use crate::grids::{Grid, How, Move};
use crate::say::{Frame, GAP, Noun, One, Parts, Said, Truth, words};
use crate::walk::{Ask, Comparison, Member, Mode, Result, Term, Value, ValueOf};
use std::collections::{HashMap, HashSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Opposite;
impl Meaning for Opposite {
    const TAKES: &'static [Slot] = &[Slot::PLACE, Slot::PLACE];
    fn name(self) -> &'static str {
        "opposite"
    }
    fn say(self, of: &Parts) -> Said {
        let (from, around) = (of.one(0), of.one(1));
        let kind_noun = match from.kind {
            Some(Kind::Spot(spot)) => spot.word(),
            _ => GAP,
        };
        let words = words![
            "the ",
            kind_noun,
            " opposite to ",
            from.is.tight(),
            " across ",
            &around.is.words
        ];
        Said::One(One::new(
            words,
            around.is.loose,
            Noun::of(kind_noun),
            from.kind,
        ))
    }
    fn block(self, _: &Parts) -> Frame {
        "what lies opposite to {0} across {1}".into()
    }
    fn help(self) -> &'static str {
        "The place straight across a cell, a side or a corner."
    }
    fn gives(self, given: &Given) -> Gives {
        let (Kind::Spot(_), Kind::Spot(around)) = (given.kind(0), given.kind(1)) else {
            let other = usize::from(matches!(given.kind(0), Kind::Spot(_)));
            let other = given.describe(other);
            return wrong(format!(
                "Only cells, sides and corners lie opposite to each other, not {other}."
            ));
        };
        let grid = &given.puzzle.grid;
        if !grid.has_opposites(around) {
            let (around, pattern) = (around.word(), grid.pattern.name());
            return wrong(format!(
                "Nothing lies straight across a {around} in a grid of kind '{pattern}'."
            ));
        }
        Ok(Sort::Place(given.kind(0)))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let walker = ask.walker;
        let from = ask.place(0)?;
        let around = ask.place(1)?;
        let (Kind::Spot(spot), Kind::Spot(middle)) = (from.kind, around.kind) else {
            unreachable!("the reader has made sure that something lies opposite here");
        };
        let to = walker
            .puzzle
            .grid
            .opposite(spot, from.index, middle, around.index);
        Ok(Value::Place(to.map(|index| Place {
            kind: from.kind,
            index,
        })))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SameShape;
impl Meaning for SameShape {
    const TAKES: &'static [Slot] = &[
        Slot::PLACES,
        Slot::PLACES,
        Slot::word("way to compare shapes", Words::These(How::WORDS)),
    ];
    fn name(self) -> &'static str {
        "same shape"
    }
    fn say(self, of: &Parts) -> Said {
        let [one, other] = [0, 1].map(|k| of.many(k).tight());
        let how = match of.word(2) {
            "moved" => String::new(),
            how => format!(" when {how}"),
        };
        let say = |have: &str| words![&one, " and ", &other, have, &how[..]];
        Said::Truth(
            Truth::new(say(" have the same shape"), false)
                .or_no(say(" do not have the same shape")),
        )
    }
    fn block(self, _: &Parts) -> Frame {
        "{0} and {1} have the same shape when {2}".into()
    }
    fn help(self) -> &'static str {
        "Whether two groups of cells look the same."
    }
    fn gives(self, given: &Given) -> Gives {
        match (0..2).find(|&k| given.kind(k) != Kind::CELL) {
            Some(other) => wrong(format!(
                "Only groups of cells have a shape, not {}.",
                given.describe(other)
            )),
            None => Ok(Sort::Truth),
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker, mode, node, ..
        } = ask;
        let grid = &walker.puzzle.grid;
        let how = How::called(node.word(2).unwrap_or_default());
        let [first, second] = [ask.places(0)?, ask.places(1)?];
        if let Some(truth) = mode.same_shape(grid, how, [&first, &second])? {
            return Ok(Value::Truth(truth));
        }
        let first = Group::new(mode, first)?;
        let second = Group::new(mode, second)?;
        let swap = second.cells.len() < first.cells.len();
        let (few, many) = if swap {
            (second, first)
        } else {
            (first, second)
        };
        // Every cell of the group with fewer candidates has to land on a cell of the other one,
        // which has as many cells.
        let on: Vec<_> = few.cells.iter().map(|(_, on)| on.clone()).collect();
        let mut ways = vec![mode.not(mode.or(&on)?)];
        for one in moves_between(mode, grid, how, &few, &many)? {
            let lands = few.cells.iter().map(|(cell, on)| {
                let there = grid.land(one, *cell).and_then(|cell| many.on(cell));
                mode.or(&[
                    mode.not(on.clone()),
                    there.unwrap_or_else(|| mode.truth(false)),
                ])
            });
            ways.push(mode.and(&lands.collect::<Result<Vec<_>>>()?)?);
        }
        let size = few.size(mode)?;
        let as_many = mode.compare(Comparison::Equal, &size, &many.size(mode)?)?;
        Ok(Value::Truth(mode.and(&[as_many, mode.or(&ways)?])?))
    }
}

/// Cells that may belong to a shape, each of them once.
struct Group<T> {
    cells: Vec<(usize, T)>,
    positions: HashMap<usize, usize>,
}
impl<T: Clone> Group<T> {
    fn new<M: Mode<Truth = T>>(mode: &M, members: Vec<Member<T>>) -> Result<Self> {
        let mut cells: Vec<(usize, T)> = vec![];
        let mut positions = HashMap::new();
        for Member { place, on } in members {
            if let Some(&k) = positions.get(&place.index) {
                let both: &mut (usize, T) = &mut cells[k];
                both.1 = mode.or(&[both.1.clone(), on])?;
            } else {
                positions.insert(place.index, cells.len());
                cells.push((place.index, on));
            }
        }
        Ok(Self { cells, positions })
    }
    fn on(&self, cell: usize) -> Option<T> {
        self.positions.get(&cell).map(|&k| self.cells[k].1.clone())
    }
    fn size<M: Mode<Truth = T>>(&self, mode: &M) -> Result<M::Number> {
        let one = |(_, on): &(usize, T)| Term {
            on: on.clone(),
            times: 1,
            is: mode.number(Some(1)),
        };
        mode.total(&self.cells.iter().map(one).collect::<Vec<_>>())
    }
    /// The first cell that is in the group without any doubt.
    fn certain<M: Mode<Truth = T>>(&self, mode: &M) -> Option<usize> {
        let mut certain = self
            .cells
            .iter()
            .filter(|(_, on)| mode.known(on) == Some(true));
        certain.next().map(|&(cell, _)| cell)
    }
    fn all(&self) -> Vec<usize> {
        self.cells.iter().map(|&(cell, _)| cell).collect()
    }
}

/// The moves that can bring one group onto the other one, each of them once. A cell that is
/// certainly in a group leaves few of them.
fn moves_between<M: Mode>(
    mode: &M,
    grid: &Grid,
    how: How,
    few: &Group<M::Truth>,
    many: &Group<M::Truth>,
) -> Result<Vec<Move>> {
    let (from, to) = match (many.certain(mode), few.certain(mode)) {
        (Some(to), _) => (few.all(), vec![to]),
        (None, Some(from)) => (vec![from], many.all()),
        (None, None) => (few.all(), many.all()),
    };
    let mut seen = HashSet::new();
    let mut all = vec![];
    for &from in &from {
        for &to in &to {
            mode.step()?;
            let moves = grid.moves(how, from, to).into_iter();
            all.extend(moves.filter(|&one| seen.insert(one)));
        }
    }
    Ok(all)
}
