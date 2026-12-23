//! What a kind of grid has to supply.
use super::Spot;

/// The numbers that tell a place from the others of its spot.
pub type Id = [i32; 3];
/// Where a corner lies.
pub type At = [i32; 2];
/// What becomes of a corner: every row gives one of its new numbers, as a sum of the old ones.
pub type Table = [[i32; 2]; 2];
/// Cells next to each other, as the designer writes them: the line, and the first and last cell.
pub type Stretch = [i32; 3];

/// An endless pattern of cells, which knows their shape. Which of its cells a puzzle has is kept in
/// the grid.
pub trait Pattern: Sync {
    fn name(&self) -> &'static str;
    /// The name of a place in a file. It's the same as in the drawings of the designer.
    fn spell(&self, spot: Spot, id: Id) -> String;

    /// Clockwise around the cell.
    fn corners(&self, cell: Id) -> Vec<Id>;
    /// Clockwise as well. Each one begins at the corner with the same position.
    fn sides(&self, cell: Id) -> Vec<Id>;
    fn ends(&self, side: Id) -> [Id; 2];
    /// The cells on both sides of a side, whether or not the puzzle has them.
    fn beside(&self, side: Id) -> [Id; 2];
    /// Every cell at a corner, whether or not the puzzle has it.
    fn around(&self, corner: Id) -> Vec<Id>;

    /// The ways in which cells form lines.
    fn axes(&self) -> &'static [Axis];
    /// Corners lie at whole numbers, so that every way to turn or flip the pattern onto itself is a
    /// table of whole numbers.
    fn at(&self, corner: Id) -> At;
    /// The smallest turn.
    fn turn(&self) -> Table;
    /// One way to flip it. All others follow from the turns.
    fn flip(&self) -> Table;

    /// The cell at a position of a line.
    fn cell(&self, line: i32, at: i32) -> Id;
    /// A board of the usual form.
    fn board(&self, wide: i32, high: i32) -> Vec<Stretch>;
}

pub struct Axis {
    /// What a rule calls its lines, such as `row`.
    pub family: &'static str,
    /// What its two directions are called.
    pub ahead: &'static str,
    pub back: &'static str,
    /// Which line a cell lies on, and how far along.
    pub lane: fn(Id) -> i32,
    pub along: fn(Id) -> i32,
}
