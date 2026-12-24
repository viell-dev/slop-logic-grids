//! The cells, sides and corners that a puzzle has, and what touches what.
//!
//! Everything here follows from a [`Pattern`] and a list of its cells. Nothing outside of this
//! module can tell squares from triangles.
mod hexagon;
mod moves;
mod pattern;
mod pile;
mod square;
mod triangle;

pub use moves::{How, Move};
pub use pattern::{Pattern, Stretch};
pub use pile::{At, Pile, Put};

use moves::Moves;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::hash::Hash;
use std::ops::Index;
use std::sync::OnceLock;

/// Every pattern. Adding one takes its own file and one entry here.
pub static PATTERNS: [&dyn Pattern; 3] = [&square::Square, &triangle::Triangle, &hexagon::Hexagon];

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
    /// The cells that share a side or a corner with a cell.
    pub near: Touching,
    /// Whether the pattern has cells that share a corner and no side.
    pub has_only_by_corner: bool,
    /// The other sides of the cells at a side. A line that goes from cell to cell crosses them.
    pub crossed: Touching,
    /// A side with a cell on both sides, a corner with every cell that the pattern has there. Every
    /// cell is inner.
    pub inner: BySpot<Vec<bool>>,
    pub lines: Vec<Line>,
    pub directions: Vec<Direction>,
    numbers: BySpot<HashMap<String, usize>>,
    outlines: BySpot<Vec<Vec<At>>>,
    by_outline: BySpot<HashMap<Vec<At>, usize>>,
    opposites: BySpot<bool>,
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

impl Grid {
    /// The cells have to be different ones.
    pub(crate) fn new(pile: Pile, cells: Vec<Put>) -> Self {
        let sides = unique(cells.iter().flat_map(|&cell| pile.sides(cell)));
        let corners = unique(cells.iter().flat_map(|&cell| pile.corners(cell)));
        let ids = BySpot([cells, sides, corners]);
        let numbers = BySpot::new(|spot| numbered(&ids[spot]));
        let known = |spot: Spot, list: Vec<Put>| -> Vec<usize> {
            list.iter()
                .filter_map(|id| numbers[spot].get(id).copied())
                .collect()
        };
        let each = |spot: Spot, of: &dyn Fn(Put) -> Vec<usize>| -> Touching {
            ids[spot].iter().map(|&id| of(id)).collect()
        };
        let cell_side = each(Spot::Cell, &|id| known(Spot::Side, pile.sides(id)));
        let cell_corner = each(Spot::Cell, &|id| known(Spot::Corner, pile.corners(id)));
        let side_cell = each(Spot::Side, &|id| known(Spot::Cell, pile.beside(id)));
        let side_corner = each(Spot::Side, &|id| known(Spot::Corner, pile.ends(id)));
        let corner_cell = each(Spot::Corner, &|id| known(Spot::Cell, pile.around(id)));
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
        let inner = |found: &Touching, all: &dyn Fn(Put) -> usize, spot: Spot| -> Vec<bool> {
            ids[spot]
                .iter()
                .zip(found)
                .map(|(&id, cells)| cells.len() == all(id))
                .collect()
        };
        let outlines = BySpot::new(|spot| -> Vec<Vec<At>> {
            ids[spot].iter().map(|&id| pile.outline(spot, id)).collect()
        });
        let names = BySpot::new(|spot| -> Vec<String> {
            ids[spot].iter().map(|&id| pile.spell(spot, id)).collect()
        });
        let (lines, directions) = lines(pile, &ids[Spot::Cell]);
        let has_only_by_corner = {
            let one = ids[Spot::Cell][0];
            let sides = pile.sides(one).into_iter();
            let beside: Vec<_> = sides.flat_map(|side| pile.beside(side)).collect();
            let corners = pile.corners(one).into_iter();
            let mut near = corners.flat_map(|corner| pile.around(corner));
            near.any(|cell| !beside.contains(&cell))
        };
        let cell_cell = over(&cell_side, &side_cell);
        let near = over(&cell_corner, &corner_cell).into_iter().zip(&cell_cell);
        Self {
            has_only_by_corner,
            pattern: pile.pattern,
            near: near
                .map(|(near, beside)| unique(near.into_iter().chain(beside.iter().copied())))
                .collect(),
            crossed: over(&side_cell, &cell_side),
            inner: BySpot([
                vec![true; ids[Spot::Cell].len()],
                inner(&side_cell, &|side| pile.beside(side).len(), Spot::Side),
                inner(
                    &corner_cell,
                    &|corner| pile.around(corner).len(),
                    Spot::Corner,
                ),
            ]),
            lines,
            directions,
            numbers: BySpot::new(|spot| numbered(&names[spot])),
            by_outline: BySpot::new(|spot| numbered(&outlines[spot])),
            opposites: BySpot::new(|spot| turns_onto_itself(pile, spot, ids[spot][0])),
            names,
            outlines,
            moves: OnceLock::new(),
            at: BySpot([
                BySpot([cell_cell, cell_side, cell_corner]),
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
        unique(self.lines.iter().map(|line| line.family)).into_iter()
    }
    /// The word for a line of any family, such as `row or column`. A strip is one in each direction.
    pub fn any_line(&self) -> String {
        let nouns = self
            .families()
            .filter_map(|family| family.split(' ').next_back());
        match &unique(nouns)[..] {
            [] => "line".into(),
            [only] => (*only).into(),
            [first @ .., last] => format!("{} or {last}", first.join(", ")),
        }
    }

    /// Whether the pattern looks the same when it is turned by half around the middle of such a
    /// place. It doesn't around the middle of a triangle.
    pub fn has_opposites(&self, around: Spot) -> bool {
        self.opposites[around]
    }
    /// The place that a place lands on when everything is turned by half around another one.
    pub fn opposite(&self, spot: Spot, one: usize, around: Spot, middle: usize) -> Option<usize> {
        if !self.has_opposites(around) {
            return None;
        }
        let across = across(&self.outlines[spot][one], &self.outlines[around][middle])?;
        self.by_outline[spot].get(&across).copied()
    }

    fn moving(&self) -> &Moves {
        self.moves
            .get_or_init(|| Moves::new(self.pattern, &self.outlines[Spot::Cell]))
    }
    /// The moves that bring one cell onto another.
    pub fn moves(&self, how: How, from: usize, to: usize) -> Vec<Move> {
        self.moving().between(how, from, to)
    }
    /// Where every cell lies after each turn that counts, and its form. A shift can only bring a cell
    /// onto one of the same form, such as a triangle that points up. In the first list, nothing is
    /// turned.
    #[must_use]
    pub fn turned(&self, how: How) -> Vec<Vec<(At, usize)>> {
        self.moving().turned(how)
    }
    /// How far a place has to move to lie where another one does.
    pub fn step(&self, spot: Spot, from: usize, to: usize) -> At {
        let [from, to] = [from, to].map(|one| self.outlines[spot][one][0]);
        [0, 1, 2].map(|k| to[k] - from[k])
    }
    /// The place where another one comes to lie when it moves so far, if there is one of its form.
    pub fn shifted(&self, spot: Spot, one: usize, step: At) -> Option<usize> {
        let corners = self.outlines[spot][one].iter();
        let there: Vec<At> = corners
            .map(|at| [0, 1, 2].map(|k| at[k] + step[k]))
            .collect();
        self.by_outline[spot].get(&there).copied()
    }
    /// Cells of the grid that have a certain shape, if it lies anywhere. The shape is given by the
    /// [outlines](Pile::outline) of its cells.
    pub fn lay(&self, how: How, shape: &[Vec<At>]) -> Option<Vec<usize>> {
        self.moving().lay(how, shape)
    }
    /// Where a cell comes to lie. The grid may end before that.
    pub fn land(&self, by: Move, cell: usize) -> Option<usize> {
        self.moving().land(by, cell)
    }
}

/// Where the corners of a place come to lie when it is turned by half around the middle of another
/// place. The side between two levels swaps them instead, and turns nothing.
fn across(corners: &[At], around: &[At]) -> Option<Vec<At>> {
    let level = around[0][2];
    let other = around.iter().map(|at| at[2]).find(|&other| other != level);
    let mut across: Vec<At> = if let Some(other) = other {
        let swapped = |&[x, y, own]: &At| [x, y, level + other - own];
        corners.iter().map(swapped).collect()
    } else {
        let count = i32::try_from(around.len()).ok()?;
        let twice = [0, 1, 2].map(|k| 2 * around.iter().map(|at| at[k]).sum::<i32>());
        if twice.iter().any(|sum| sum % count != 0) {
            return None;
        }
        let turned = |at: &At| [0, 1, 2].map(|k| twice[k] / count - at[k]);
        corners.iter().map(turned).collect()
    };
    across.sort_unstable();
    Some(across)
}
/// Whether each of the cells at a place has another one, or itself, straight across it.
fn turns_onto_itself(pile: Pile, spot: Spot, one: Put) -> bool {
    let cells = match spot {
        Spot::Cell => vec![one],
        Spot::Side => pile.beside(one),
        Spot::Corner => pile.around(one),
    };
    let cells: Vec<_> = cells
        .into_iter()
        .map(|cell| pile.outline(Spot::Cell, cell))
        .collect();
    let around = pile.outline(spot, one);
    let is_there = |cell: &Vec<At>| across(cell, &around).is_some_and(|cell| cells.contains(&cell));
    cells.iter().all(is_there)
}

/// One way in which cells form lines.
struct Way<'a> {
    family: &'static str,
    ahead: &'static str,
    back: &'static str,
    /// The level comes first.
    lane: &'a dyn Fn(Put) -> (i32, i32),
    along: &'a dyn Fn(Put) -> i32,
}

fn lines(pile: Pile, cells: &[Put]) -> (Vec<Line>, Vec<Direction>) {
    let mut lines = vec![];
    let mut directions = vec![];
    for axis in pile.pattern.axes() {
        let way = Way {
            family: axis.family,
            ahead: axis.ahead,
            back: axis.back,
            lane: &|cell| (cell.level, (axis.lane)(cell.id)),
            along: &|cell| (axis.along)(cell.id),
        };
        add_lines(&way, cells, &mut lines, &mut directions);
    }
    if pile.levels > 1 {
        // In the order of the board.
        let ids = unique(cells.iter().map(|cell| cell.id));
        let numbers: HashMap<_, _> = (0..).zip(ids).map(|(k, id)| (id, k)).collect();
        let way = Way {
            family: "pillar",
            ahead: "below",
            back: "above",
            lane: &|cell| (0, numbers[&cell.id]),
            along: &|cell| cell.level,
        };
        add_lines(&way, cells, &mut lines, &mut directions);
        for line in &mut lines {
            if line.family != way.family {
                let level = cells[line.cells[0]].level;
                line.name = format!("{} on level {level}", line.name);
            }
        }
    }
    (lines, directions)
}

fn add_lines(way: &Way, cells: &[Put], lines: &mut Vec<Line>, directions: &mut Vec<Direction>) {
    let mut by_lane = BTreeMap::<_, Vec<usize>>::new();
    for (number, &cell) in cells.iter().enumerate() {
        by_lane.entry((way.lane)(cell)).or_default().push(number);
    }
    let mut ahead = vec![None; cells.len()];
    let mut back = ahead.clone();
    let mut last = (0, 0);
    for ((level, _), mut own) in by_lane {
        // The lines of every level are counted from 1.
        last = (level, if level == last.0 { last.1 + 1 } else { 1 });
        let along = |cell: usize| (way.along)(cells[cell]);
        own.sort_by_key(|&cell| along(cell));
        // A line goes on behind a hole. A step from cell to cell doesn't.
        for pair in own.windows(2) {
            if along(pair[1]) == along(pair[0]) + 1 {
                ahead[pair[0]] = Some(pair[1]);
                back[pair[1]] = Some(pair[0]);
            }
        }
        lines.push(Line {
            family: way.family,
            name: format!("{} {}", way.family, last.1),
            cells: own,
        });
    }
    directions.push(Direction {
        name: way.ahead,
        next: ahead,
    });
    directions.push(Direction {
        name: way.back,
        next: back,
    });
}

#[cfg(test)]
mod tests;
