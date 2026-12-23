//! The cells, sides and corners that a puzzle has, and what touches what.
//!
//! Everything here follows from a [`Pattern`] and a list of its cells. Nothing outside of this
//! module can tell squares from triangles.
mod moves;
mod pattern;
mod square;
mod triangle;

pub use moves::{How, Move};
pub use pattern::{Pattern, Stretch};

use moves::Moves;
use pattern::{At, Id};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::hash::Hash;
use std::ops::Index;
use std::sync::OnceLock;

/// Every pattern. Adding one takes its own file and one entry here.
pub static PATTERNS: [&dyn Pattern; 2] = [&square::Square, &triangle::Triangle];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Spot {
    Cell,
    Side,
    Corner,
}

impl Spot {
    pub const ALL: [Self; 3] = [Self::Cell, Self::Side, Self::Corner];

    #[must_use]
    pub fn word(self) -> &'static str {
        match self {
            Self::Cell => "cell",
            Self::Side => "side",
            Self::Corner => "corner",
        }
    }
    #[must_use]
    pub fn called(word: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|spot| spot.word() == word)
    }
}

/// Something for each of the three spots.
#[derive(Clone, Debug)]
pub struct BySpot<T>([T; 3]);

impl<T> BySpot<T> {
    fn new(of: impl FnMut(Spot) -> T) -> Self {
        Self(Spot::ALL.map(of))
    }
}
impl<T> Index<Spot> for BySpot<T> {
    type Output = T;
    fn index(&self, spot: Spot) -> &T {
        &self.0[spot as usize]
    }
}

/// Cells in a row, in their order.
#[derive(Debug)]
pub struct Line {
    pub family: &'static str,
    pub name: String,
    pub cells: Vec<usize>,
}

/// Where one step from every cell leads.
#[derive(Debug)]
pub struct Direction {
    pub name: &'static str,
    pub next: Vec<Option<usize>>,
}

/// Every list of places goes by number: `at[Cell][Side][3]` are the sides of cell 3.
type Touching = Vec<Vec<usize>>;

pub struct Grid {
    pub pattern: &'static dyn Pattern,
    pub names: BySpot<Vec<String>>,
    /// `at[Cell][Cell]` goes across a side, and `at[Corner][Corner]` along one.
    pub at: BySpot<BySpot<Touching>>,
    /// The cells that share at least a corner with a cell.
    pub near: Touching,
    /// The other sides of the cells at a side. A line that goes from cell to cell crosses them.
    pub crossed: Touching,
    /// A side with a cell on both sides, a corner with every cell that the pattern has there. Every
    /// cell is inner.
    pub inner: BySpot<Vec<bool>>,
    pub lines: Vec<Line>,
    pub directions: Vec<Direction>,
    numbers: BySpot<HashMap<String, usize>>,
    corners: BySpot<Vec<Vec<At>>>,
    by_corners: BySpot<HashMap<Vec<At>, usize>>,
    moves: OnceLock<Moves>,
}

/// The list without repetitions.
fn unique<T: Copy + Eq + Hash>(list: impl IntoIterator<Item = T>) -> Vec<T> {
    let mut seen = HashSet::new();
    list.into_iter().filter(|&one| seen.insert(one)).collect()
}

/// The position of everything in a list of different things.
fn numbered<T: Clone + Eq + Hash>(list: &[T]) -> HashMap<T, usize> {
    let positions = list.iter().cloned().enumerate();
    positions.map(|(i, one)| (one, i)).collect()
}

/// Where the corners of a place lie, in one order for all.
fn corners_of(pattern: &dyn Pattern, spot: Spot, id: Id) -> Vec<At> {
    let corners = match spot {
        Spot::Cell => pattern.corners(id),
        Spot::Side => pattern.ends(id).into(),
        Spot::Corner => vec![id],
    };
    let mut at: Vec<_> = corners
        .into_iter()
        .map(|corner| pattern.at(corner))
        .collect();
    at.sort_unstable();
    at
}

impl Grid {
    /// The cells have to be different ones.
    pub(crate) fn new(pattern: &'static dyn Pattern, cells: Vec<Id>) -> Self {
        let sides = unique(cells.iter().flat_map(|&cell| pattern.sides(cell)));
        let corners = unique(cells.iter().flat_map(|&cell| pattern.corners(cell)));
        let ids = BySpot([cells, sides, corners]);
        let numbers = BySpot::new(|spot| numbered(&ids[spot]));
        let known = |spot: Spot, list: Vec<Id>| -> Vec<usize> {
            list.iter()
                .filter_map(|id| numbers[spot].get(id).copied())
                .collect()
        };
        let each = |spot: Spot, of: &dyn Fn(Id) -> Vec<usize>| -> Touching {
            ids[spot].iter().map(|&id| of(id)).collect()
        };
        let cell_side = each(Spot::Cell, &|id| known(Spot::Side, pattern.sides(id)));
        let cell_corner = each(Spot::Cell, &|id| known(Spot::Corner, pattern.corners(id)));
        let side_cell = each(Spot::Side, &|id| {
            known(Spot::Cell, pattern.beside(id).into())
        });
        let side_corner = each(Spot::Side, &|id| {
            known(Spot::Corner, pattern.ends(id).into())
        });
        let corner_cell = each(Spot::Corner, &|id| known(Spot::Cell, pattern.around(id)));
        let mut corner_side = vec![vec![]; ids[Spot::Corner].len()];
        for (side, ends) in side_corner.iter().enumerate() {
            for &corner in ends {
                corner_side[corner].push(side);
            }
        }
        // From every place over what lies at it to the others of its own.
        let over = |there: &Touching, back: &Touching| -> Touching {
            let others = |(i, list): (usize, &Vec<usize>)| {
                let all = list.iter().flat_map(|&one| back[one].iter().copied());
                unique(all.filter(|&other| other != i))
            };
            there.iter().enumerate().map(others).collect()
        };
        let inner = |found: &Touching, all: &dyn Fn(Id) -> usize, spot: Spot| -> Vec<bool> {
            ids[spot]
                .iter()
                .zip(found)
                .map(|(&id, cells)| cells.len() == all(id))
                .collect()
        };
        let own = BySpot::new(|spot| -> Vec<Vec<At>> {
            let corners = |&id: &Id| corners_of(pattern, spot, id);
            ids[spot].iter().map(corners).collect()
        });
        let names = BySpot::new(|spot| -> Vec<String> {
            ids[spot]
                .iter()
                .map(|&id| pattern.spell(spot, id))
                .collect()
        });
        let (lines, directions) = lines(pattern, &ids[Spot::Cell]);
        Self {
            pattern,
            near: over(&cell_corner, &corner_cell),
            crossed: over(&side_cell, &cell_side),
            inner: BySpot([
                vec![true; ids[Spot::Cell].len()],
                inner(&side_cell, &|side| pattern.beside(side).len(), Spot::Side),
                inner(
                    &corner_cell,
                    &|corner| pattern.around(corner).len(),
                    Spot::Corner,
                ),
            ]),
            lines,
            directions,
            numbers: BySpot::new(|spot| numbered(&names[spot])),
            by_corners: BySpot::new(|spot| numbered(&own[spot])),
            names,
            corners: own,
            moves: OnceLock::new(),
            at: BySpot([
                BySpot([over(&cell_side, &side_cell), cell_side, cell_corner]),
                BySpot([
                    side_cell,
                    over(&side_corner, &corner_side),
                    side_corner.clone(),
                ]),
                BySpot([
                    corner_cell,
                    corner_side.clone(),
                    over(&corner_side, &side_corner),
                ]),
            ]),
        }
    }

    /// The number of a place, if the grid has it.
    pub fn find(&self, spot: Spot, name: &str) -> Option<usize> {
        self.numbers[spot].get(name).copied()
    }
    pub fn families(&self) -> impl Iterator<Item = &'static str> {
        self.pattern.axes().iter().map(|axis| axis.family)
    }

    /// Whether the pattern looks the same when it is turned by half around the middle of such a
    /// place. It doesn't around the middle of a triangle.
    pub fn has_opposites(&self, around: Spot) -> bool {
        self.corners[around]
            .first()
            .is_some_and(|corners| twice_the_middle(corners).is_some())
    }
    /// The place that a place lands on when everything is turned by half around another one.
    pub fn opposite(&self, spot: Spot, one: usize, around: Spot, middle: usize) -> Option<usize> {
        let by = twice_the_middle(&self.corners[around][middle])?;
        let turned = self.corners[spot][one]
            .iter()
            .map(|at| [by[0] - at[0], by[1] - at[1]]);
        let mut turned: Vec<At> = turned.collect();
        turned.sort_unstable();
        self.by_corners[spot].get(&turned).copied()
    }

    fn moving(&self) -> &Moves {
        self.moves
            .get_or_init(|| Moves::new(self.pattern, &self.corners[Spot::Cell]))
    }
    /// The moves that bring one cell onto another.
    pub fn moves(&self, how: How, from: usize, to: usize) -> Vec<Move> {
        self.moving().between(how, from, to)
    }
    /// Where every cell lies after each turn that counts, and its form. A shift can only bring a cell
    /// onto one of the same form, such as a triangle that points up. In the first list, nothing is
    /// turned.
    #[must_use]
    pub fn turned(&self, how: How) -> Vec<Vec<([i32; 2], usize)>> {
        self.moving().turned(how)
    }
    /// Where a cell comes to lie. The grid may end before that.
    pub fn land(&self, by: Move, cell: usize) -> Option<usize> {
        self.moving().land(by, cell)
    }
}

fn twice_the_middle(corners: &[At]) -> Option<At> {
    let count = i32::try_from(corners.len()).ok()?;
    let sum = |k: usize| 2 * corners.iter().map(|at| at[k]).sum::<i32>();
    let [x, y] = [sum(0), sum(1)];
    (x % count == 0 && y % count == 0).then(|| [x / count, y / count])
}

fn lines(pattern: &dyn Pattern, cells: &[Id]) -> (Vec<Line>, Vec<Direction>) {
    let mut lines = vec![];
    let mut directions = vec![];
    for axis in pattern.axes() {
        let mut by_lane = BTreeMap::<i32, Vec<usize>>::new();
        for (number, &cell) in cells.iter().enumerate() {
            by_lane.entry((axis.lane)(cell)).or_default().push(number);
        }
        let mut ahead = vec![None; cells.len()];
        let mut back = ahead.clone();
        for (k, mut own) in by_lane.into_values().enumerate() {
            let along = |cell: usize| (axis.along)(cells[cell]);
            own.sort_by_key(|&cell| along(cell));
            // A line goes on behind a hole. A step from cell to cell doesn't.
            for pair in own.windows(2) {
                if along(pair[1]) == along(pair[0]) + 1 {
                    ahead[pair[0]] = Some(pair[1]);
                    back[pair[1]] = Some(pair[0]);
                }
            }
            let name = format!("{} {}", axis.family, k + 1);
            lines.push(Line {
                family: axis.family,
                name,
                cells: own,
            });
        }
        directions.push(Direction {
            name: axis.ahead,
            next: ahead,
        });
        directions.push(Direction {
            name: axis.back,
            next: back,
        });
    }
    (lines, directions)
}

#[cfg(test)]
mod tests;
