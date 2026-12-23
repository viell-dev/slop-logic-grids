use super::Spot;
use super::pattern::{self, Id, Pattern, Stretch};

/// Where a corner lies on its board, and on which level.
pub type At = [i32; 3];

/// A place on one of the levels.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Put {
    pub level: i32,
    pub id: Id,
    /// The side where the cell with this id touches the one above it. No line can run along it.
    above: bool,
}

/// Boards of one pattern, each right below the one before. Most puzzles have only one.
#[derive(Clone, Copy)]
pub struct Pile {
    pub pattern: &'static dyn Pattern,
    pub levels: i32,
}

impl Pile {
    /// The name of a place in a file. The level comes last, if there is more than one.
    pub fn spell(&self, spot: Spot, put: Put) -> String {
        let name = if put.above {
            let cell = self.pattern.spell(Spot::Cell, put.id);
            format!("e:{},U", cell.trim_start_matches("f:"))
        } else {
            self.pattern.spell(spot, put.id)
        };
        if self.levels == 1 {
            name
        } else {
            format!("{name}/{}", put.level)
        }
    }

    /// The cells of the stretches, on every level.
    pub fn cells(self, stretches: &[Stretch]) -> impl Iterator<Item = Put> {
        let ids = stretches.iter().flat_map(move |&[line, first, last]| {
            (first..=last).map(move |at| self.pattern.cell(line, at))
        });
        (0..self.levels).flat_map(move |level| ids.clone().map(move |id| Self::on(level, id)))
    }
    fn on(level: i32, id: Id) -> Put {
        Put {
            level,
            id,
            above: false,
        }
    }
    fn all_on(level: i32, ids: impl IntoIterator<Item = Id>) -> Vec<Put> {
        ids.into_iter().map(|id| Self::on(level, id)).collect()
    }

    /// Clockwise around the cell.
    pub fn corners(&self, cell: Put) -> Vec<Put> {
        Self::all_on(cell.level, self.pattern.corners(cell.id))
    }
    /// Clockwise as well. Then come those to the cells above and below.
    pub fn sides(&self, cell: Put) -> Vec<Put> {
        let mut sides = Self::all_on(cell.level, self.pattern.sides(cell.id));
        let between = [cell.level, cell.level + 1].into_iter();
        let between = between.filter(|level| (1..self.levels).contains(level));
        sides.extend(between.map(|level| Put {
            level,
            above: true,
            ..cell
        }));
        sides
    }
    pub fn ends(&self, side: Put) -> Vec<Put> {
        if side.above {
            return vec![];
        }
        Self::all_on(side.level, self.pattern.ends(side.id))
    }
    /// The cells on both sides of a side, whether or not the puzzle has them.
    pub fn beside(&self, side: Put) -> Vec<Put> {
        if side.above {
            return [side.level - 1, side.level]
                .map(|level| Self::on(level, side.id))
                .into();
        }
        Self::all_on(side.level, self.pattern.beside(side.id))
    }
    /// Every cell at a corner, whether or not the puzzle has it.
    pub fn around(&self, corner: Put) -> Vec<Put> {
        Self::all_on(corner.level, self.pattern.around(corner.id))
    }

    /// The corners that tell a place from all others of its spot, in one order for all.
    pub fn outline(&self, spot: Spot, put: Put) -> Vec<At> {
        let corners = match spot {
            Spot::Cell => self.corners(put),
            Spot::Side if put.above => {
                let cells = self.beside(put).into_iter();
                cells.flat_map(|cell| self.corners(cell)).collect()
            }
            Spot::Side => self.ends(put),
            Spot::Corner => vec![put],
        };
        let at = |corner: Put| {
            let [x, y]: pattern::At = self.pattern.at(corner.id);
            [x, y, corner.level]
        };
        let mut at: Vec<_> = corners.into_iter().map(at).collect();
        at.sort_unstable();
        at
    }
}
