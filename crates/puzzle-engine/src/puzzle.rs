//! The validated puzzle model shared by the checker and the solver.

/// The largest supported board width and height.
pub const MAX_SIDE: u8 = 8;

/// The largest number of cells a board can have, holes included.
pub const MAX_CELLS: usize = 64;

/// The largest number of Unicode scalar values in a puzzle title.
pub const MAX_TITLE_CHARS: usize = 100;

/// A cell's position on the board, counted from zero in row-major order.
///
/// IDs name places on the full rectangle, so a hole keeps its ID and the cells
/// after it are not renumbered.
pub type CellId = u8;

/// One of the two colors a cell can take.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Color {
    /// The first color.
    Blue,
    /// The second color.
    Yellow,
}

impl Color {
    /// The name used for this color in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Blue => "blue",
            Self::Yellow => "yellow",
        }
    }

    /// The other color.
    #[must_use]
    pub const fn opposite(self) -> Self {
        match self {
            Self::Blue => Self::Yellow,
            Self::Yellow => Self::Blue,
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "blue" => Some(Self::Blue),
            "yellow" => Some(Self::Yellow),
            _ => None,
        }
    }
}

/// Whether the edge shared by two cells joins or separates them.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum EdgeState {
    /// The two cells belong to the same region.
    Open,
    /// A border separates the two cells, which belong to different regions.
    Border,
}

impl EdgeState {
    /// The name used for this state in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Border => "border",
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "open" => Some(Self::Open),
            "border" => Some(Self::Border),
            _ => None,
        }
    }
}

/// Which kinds of variables an answer to a puzzle assigns.
///
/// A kind that is left out contributes nothing to an answer: it adds no
/// choices to count, and an answer that assigns it anyway is malformed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum AnswerMode {
    /// Cell colors alone. The puzzle has no edge clues and no region size.
    Colors,
    /// Edge states alone. The puzzle has no color clues, no relations, and no
    /// alternating rule.
    Borders,
    /// Cell colors and edge states, as in every version 1 puzzle.
    Both,
}

impl AnswerMode {
    /// The name used for this mode in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Colors => "colors",
            Self::Borders => "borders",
            Self::Both => "both",
        }
    }

    /// Whether an answer colors the cells.
    #[must_use]
    pub const fn uses_colors(self) -> bool {
        !matches!(self, Self::Borders)
    }

    /// Whether an answer gives the shared edges a state.
    #[must_use]
    pub const fn uses_borders(self) -> bool {
        !matches!(self, Self::Colors)
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "colors" => Some(Self::Colors),
            "borders" => Some(Self::Borders),
            "both" => Some(Self::Both),
            _ => None,
        }
    }
}

/// How the colors of two cells sharing a side must compare.
///
/// A relation reads colors only. It says nothing about the state of the edge
/// it is attached to, which may carry an edge clue of its own.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Relation {
    /// The two cells have the same color.
    Same,
    /// The two cells have different colors.
    Different,
}

impl Relation {
    /// The name used for this relation in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Same => "same",
            Self::Different => "different",
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "same" => Some(Self::Same),
            "different" => Some(Self::Different),
            _ => None,
        }
    }
}

/// The rules an author can switch on for a puzzle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Rules {
    /// Cells sharing a side must have different colors.
    pub alternate: bool,
    /// Every region must have exactly this many cells, from 1 to 64.
    pub region_size: Option<u8>,
}

/// The cells of a board and the sides they share.
///
/// Connectivity comes from here and nowhere else: two cells are connected only
/// when both are active and share a side, so removing a cell removes its
/// connections with it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Grid {
    width: u8,
    height: u8,
    /// One bit per cell ID, set for active cells.
    active: u64,
}

impl Grid {
    /// Builds a grid from dimensions the decoder has already bounded.
    pub(crate) fn new(width: u8, height: u8, active: u64) -> Self {
        Self {
            width,
            height,
            active,
        }
    }

    /// The number of columns.
    #[must_use]
    pub const fn width(&self) -> u8 {
        self.width
    }

    /// The number of rows.
    #[must_use]
    pub const fn height(&self) -> u8 {
        self.height
    }

    /// The number of cell IDs on the rectangle, holes included.
    #[must_use]
    pub fn cell_count(&self) -> u8 {
        self.width * self.height
    }

    /// Whether `cell` is on the board and is not a hole.
    #[must_use]
    pub fn is_active(&self, cell: CellId) -> bool {
        cell < self.cell_count() && self.active & (1 << cell) != 0
    }

    /// The active cells in ascending order.
    pub fn cells(&self) -> impl Iterator<Item = CellId> + '_ {
        (0..self.cell_count()).filter(|&cell| self.is_active(cell))
    }

    /// Whether `low` and `high` are active cells sharing a side, with the lower
    /// ID first.
    #[must_use]
    pub fn are_adjacent(&self, low: CellId, high: CellId) -> bool {
        if low >= high || !self.is_active(low) || !self.is_active(high) {
            return false;
        }
        let beside = high - low == 1 && !high.is_multiple_of(self.width);
        let below = high - low == self.width;
        beside || below
    }

    /// Every side shared by two active cells, lower ID first, in ascending
    /// order.
    #[must_use]
    pub fn adjacencies(&self) -> Vec<(CellId, CellId)> {
        let mut adjacencies = Vec::new();
        for low in self.cells() {
            // The neighbor to the right has the smaller ID of the two, so this
            // order is already ascending. On a board one cell wide both names
            // refer to the cell below.
            let beside = low + 1;
            let below = low + self.width;
            if self.are_adjacent(low, beside) {
                adjacencies.push((low, beside));
            }
            if below != beside && self.are_adjacent(low, below) {
                adjacencies.push((low, below));
            }
        }
        adjacencies
    }
}

/// A validated puzzle definition: the board, the clues, and the rules.
///
/// A puzzle holds no player state and no solution. Construct one with
/// [`Puzzle::from_json`] or [`Puzzle::from_value`], which reject anything the
/// rest of the crate could not interpret. That includes clues and rules about
/// a kind of variable the [`AnswerMode`] leaves out, so the checker and the
/// solver never meet one.
///
/// A version 1 document decodes to the same puzzle as the version 2 document
/// with [`AnswerMode::Both`] and no relations.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Puzzle {
    pub(crate) title: String,
    pub(crate) grid: Grid,
    pub(crate) answer_mode: AnswerMode,
    /// Sorted by cell, one entry per cell at most.
    pub(crate) color_clues: Vec<(CellId, Color)>,
    /// Sorted by edge, one entry per edge at most.
    pub(crate) edge_clues: Vec<(CellId, CellId, EdgeState)>,
    /// Sorted by edge, one entry per edge at most.
    pub(crate) relations: Vec<(CellId, CellId, Relation)>,
    pub(crate) rules: Rules,
}

impl Puzzle {
    /// The title the author gave the puzzle.
    #[must_use]
    pub fn title(&self) -> &str {
        &self.title
    }

    /// The board's cells and shared sides.
    #[must_use]
    pub const fn grid(&self) -> &Grid {
        &self.grid
    }

    /// The kinds of variables an answer assigns.
    #[must_use]
    pub const fn answer_mode(&self) -> AnswerMode {
        self.answer_mode
    }

    /// The cells whose color the puzzle fixes, in ascending order.
    #[must_use]
    pub fn color_clues(&self) -> &[(CellId, Color)] {
        &self.color_clues
    }

    /// The edges whose state the puzzle fixes, in ascending order.
    #[must_use]
    pub fn edge_clues(&self) -> &[(CellId, CellId, EdgeState)] {
        &self.edge_clues
    }

    /// The pairs of neighboring cells whose colors the puzzle relates, lower
    /// cell ID first, in ascending order.
    #[must_use]
    pub fn relations(&self) -> &[(CellId, CellId, Relation)] {
        &self.relations
    }

    /// The enabled rules.
    #[must_use]
    pub const fn rules(&self) -> Rules {
        self.rules
    }
}

/// A complete assignment of the answer variables of a puzzle.
///
/// An answer from [`solve`](crate::solve) lists every active cell and every
/// shared edge once, in ascending order, clues included. The list for a kind
/// of variable the puzzle's [`AnswerMode`] leaves out is empty.
/// [`check`](crate::check) accepts any value and rejects one that is
/// incomplete, assigns a variable the puzzle leaves out, or refers to
/// something the puzzle does not have.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct Answer {
    /// The color of each cell, or nothing when the puzzle's answers have no
    /// colors.
    pub colors: Vec<(CellId, Color)>,
    /// The state of each shared edge, lower cell ID first, or nothing when the
    /// puzzle's answers have no borders.
    pub edges: Vec<(CellId, CellId, EdgeState)>,
}
