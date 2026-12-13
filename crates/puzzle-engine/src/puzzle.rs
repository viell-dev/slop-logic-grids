//! The validated puzzle model shared by the checker and the solver.

use std::fmt;

/// The largest supported board width and height, which a version 14 document
/// can ask for.
pub const MAX_SIDE: u8 = 25;

/// The largest board width and height of a document of versions 1 to 10,
/// which keep the limit they were written with.
pub const LEGACY_MAX_SIDE: u8 = 8;

/// The largest number of cells a board can have, holes included: every cell
/// of a board of [`MAX_SIDE`] columns and rows.
pub const MAX_CELLS: usize = MAX_SIDE as usize * MAX_SIDE as usize;

/// The largest number of cells a board of versions 1 to 10 can have, holes
/// included.
pub const LEGACY_MAX_CELLS: usize = LEGACY_MAX_SIDE as usize * LEGACY_MAX_SIDE as usize;

/// The largest number of Unicode scalar values in a puzzle title.
pub const MAX_TITLE_CHARS: usize = 100;

/// The largest number of written hints a puzzle of either family can carry in
/// `authorHints`. A puzzle with hints has at least one.
pub const MAX_AUTHOR_HINTS: usize = 16;

/// The largest number of Unicode scalar values in one written hint. A hint
/// has at least one.
pub const MAX_AUTHOR_HINT_CHARS: usize = 500;

/// The width and height of the grid a [`RegionShape`] is drawn on. That grid
/// is the shape's own and has nothing to do with the size of a board.
pub const SHAPE_SIDE: u8 = 8;

/// The largest number of runs the clue for one row or column can list in a
/// version 14 document.
pub const MAX_RUNS_PER_LINE: usize = 25;

/// The longest run a clue of a version 14 document can name. Like
/// [`MAX_RUNS_PER_LINE`], it is the same for every board of its version, so
/// a clue too long for its line is still a clue.
pub const MAX_RUN_LENGTH: u8 = 25;

/// The largest number of runs the clue for one row or column can list in a
/// document of versions 4 to 10.
pub const LEGACY_MAX_RUNS_PER_LINE: usize = 8;

/// The longest run a clue of a document of versions 4 to 10 can name.
pub const LEGACY_MAX_RUN_LENGTH: u8 = 8;

/// The largest number of cells a region size rule or an area clue can ask
/// for. It is the same for every board and every version, so a number the
/// board cannot reach is still a rule or a clue, and a region of a large
/// board may hold more cells than any of them can name.
pub const MAX_REGION_SIZE: u8 = 64;

/// The largest difference a clue can ask for between the sizes of two
/// regions. It is the same for every board and every version, so a
/// difference no two regions of the board can have is still a clue.
pub const MAX_DIFFERENCE: u8 = 63;

/// The largest number of count clues a puzzle can have.
pub const MAX_COUNTS: usize = 64;

/// The largest number a count clue can ask for: every cell of the longest
/// path. It is the same for every board, every version and every target, so
/// a count larger than its target is still a clue.
pub const MAX_COUNT: u8 = 64;

/// The fewest cells a path can name, for a count clue and for a path
/// condition alike.
pub const MIN_PATH_CELLS: usize = 2;

/// The most cells a path can name, for a count clue and for a path condition
/// alike, whatever the size of the board.
pub const MAX_PATH_CELLS: usize = 64;

/// The largest number of path conditions a puzzle can have, beside its count
/// clues.
pub const MAX_CHAINS: usize = 64;

/// The largest number of inks a tile palette can list. Ink IDs run from 1 to
/// this number.
pub const MAX_INKS: u8 = 8;

/// The largest number of tiles a palette can list: one for each uppercase
/// ASCII letter.
pub const MAX_TILES: usize = 26;

/// A cell's position on the board, counted from zero in row-major order.
///
/// IDs name places on the full rectangle, so a hole keeps its ID and the cells
/// after it are not renumbered. The largest board has [`MAX_CELLS`] of them,
/// from 0 to 624.
pub type CellId = u16;

/// The number of 64-bit words that hold one bit for every cell ID.
const MASK_WORDS: usize = MAX_CELLS.div_ceil(64);

/// A set of cells of a board of any supported size, one bit per cell ID.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(crate) struct CellMask {
    pub(crate) words: [u64; MASK_WORDS],
}

impl CellMask {
    /// The set without any cell.
    pub(crate) const EMPTY: Self = Self {
        words: [0; MASK_WORDS],
    };

    /// Whether the set holds `cell`. An ID past the last bit is in no set.
    pub(crate) fn contains(&self, cell: usize) -> bool {
        self.words
            .get(cell / 64)
            .is_some_and(|word| word >> (cell % 64) & 1 == 1)
    }

    /// Adds `cell` to the set. An ID past the last bit is left out.
    pub(crate) fn insert(&mut self, cell: usize) {
        if let Some(word) = self.words.get_mut(cell / 64) {
            *word |= 1 << (cell % 64);
        }
    }
}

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
    /// Cell colors alone. The puzzle has no edge clues, no area clues, no
    /// difference clues, no shape clues, no region size, and no region
    /// shape.
    Colors,
    /// Edge states alone. The puzzle has no color clues, no relations, no
    /// count clues, no path conditions, no alternating rule, and no run
    /// clues.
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

/// The ways a region may be turned and still match a [`RegionShape`]. Moving
/// the shape to another place on the board is always allowed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Transformations {
    /// Any number of quarter turns. The mirror image of a shape matches only
    /// when a turn of the shape looks the same.
    Rotations,
}

impl Transformations {
    /// The name used for these transformations in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Rotations => "rotations",
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        (name == "rotations").then_some(Self::Rotations)
    }
}

/// A template that regions must match: every region of a puzzle as
/// [`Rules::region_shape`], or the region around one marked cell as a
/// [shape clue](Puzzle::shape_clues).
///
/// The template is a set of 1 to 64 cells on its own grid of [`SHAPE_SIDE`]
/// columns and rows, joined into one piece through shared sides. Its position
/// on that grid means nothing, and it may enclose cells it does not include. A
/// region matches when its cells are the template's, moved anywhere on the
/// board and turned as the [`Transformations`] allow.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
pub struct RegionShape {
    /// One bit per cell of the template grid, numbered in row-major order.
    /// At least one is set.
    cells: u64,
    transformations: Transformations,
}

impl RegionShape {
    /// Builds a shape from cells the decoder has already found to be one
    /// piece.
    pub(crate) fn new(cells: u64, transformations: Transformations) -> Self {
        Self {
            cells,
            transformations,
        }
    }

    /// The template as a set of cells of its grid, one bit per cell in
    /// row-major order.
    pub(crate) const fn bits(self) -> u64 {
        self.cells
    }

    /// The template's cells as `(x, y)`, counted from zero rightwards and
    /// downwards on the template's own grid, row by row.
    pub fn cells(&self) -> impl Iterator<Item = (u8, u8)> + '_ {
        (0..SHAPE_SIDE)
            .flat_map(|y| (0..SHAPE_SIDE).map(move |x| (x, y)))
            .filter(|&(x, y)| self.cells & (1 << (y * SHAPE_SIDE + x)) != 0)
    }

    /// The number of cells in the template, and so in every matching region.
    #[must_use]
    pub fn cell_count(&self) -> u8 {
        // A 64-bit set holds at most 64 cells.
        u8::try_from(self.cells.count_ones()).unwrap_or(u8::MAX)
    }

    /// The ways a region may be turned to match the template.
    #[must_use]
    pub const fn transformations(&self) -> Transformations {
        self.transformations
    }
}

impl fmt::Debug for RegionShape {
    /// Lists the cells by their coordinates, which is how documents and
    /// failing tests name them.
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("RegionShape")
            .field("cells", &self.cells().collect::<Vec<_>>())
            .field("transformations", &self.transformations)
            .finish()
    }
}

/// Clues that count the cells of one color along the rows and columns.
///
/// The counted color is the *ink* and the other one is the background. A
/// *run* is a stretch of ink cells next to one another in a row or column,
/// with background, a hole, or the end of the line on both sides. A clue lists
/// the lengths of every run of its line in order: left to right for a row and
/// top to bottom for a column. A line without a clue may hold any runs, and a
/// clue that lists none leaves its line without ink.
///
/// A clue can list up to [`MAX_RUNS_PER_LINE`] runs of up to
/// [`MAX_RUN_LENGTH`] cells whatever the size of the board, or up to
/// [`LEGACY_MAX_RUNS_PER_LINE`] runs of up to [`LEGACY_MAX_RUN_LENGTH`] cells
/// in a document of versions 4 to 10. One that its line cannot hold leaves
/// the puzzle without answers.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Runs {
    ink: Color,
    /// One entry per row of the board from the top.
    rows: Vec<Option<Vec<u8>>>,
    /// One entry per column of the board from the left.
    columns: Vec<Option<Vec<u8>>>,
}

impl Runs {
    /// Builds the clues from lines the decoder has already matched to the
    /// rows and columns of the board.
    pub(crate) fn new(
        ink: Color,
        rows: Vec<Option<Vec<u8>>>,
        columns: Vec<Option<Vec<u8>>>,
    ) -> Self {
        Self { ink, rows, columns }
    }

    /// The color the clues count. The other color is the background.
    #[must_use]
    pub const fn ink(&self) -> Color {
        self.ink
    }

    /// The clue for a row, counted from zero downwards: the lengths of its
    /// runs from left to right, or nothing when the row has no clue. An empty
    /// list is a clue, and asks for a row without ink.
    #[must_use]
    pub fn row(&self, row: u8) -> Option<&[u8]> {
        Self::line(&self.rows, row)
    }

    /// The clue for a column, counted from zero rightwards: the lengths of
    /// its runs from top to bottom, or nothing when the column has no clue.
    #[must_use]
    pub fn column(&self, column: u8) -> Option<&[u8]> {
        Self::line(&self.columns, column)
    }

    fn line(lines: &[Option<Vec<u8>>], index: u8) -> Option<&[u8]> {
        lines.get(usize::from(index))?.as_deref()
    }
}

/// The cells a [`CountClue`] counts.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub enum CountTarget {
    /// Every active cell of a row, counted from zero downwards. A row of
    /// holes has no cells to count.
    Row(u8),
    /// Every active cell of a column, counted from zero rightwards.
    Column(u8),
    /// The cells of a path in the order the author drew them: from
    /// [`MIN_PATH_CELLS`] to [`MAX_PATH_CELLS`] different active cells, each sharing a side
    /// with the one before. The order is kept for drawing and changes nothing
    /// about what is counted.
    Path(Vec<CellId>),
}

/// How a [`CountClue`] is drawn. It never changes what the clue counts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum CountDisplay {
    /// The number of a row or column stands at its start: left of a row or
    /// above a column.
    Start,
    /// The number of a row or column stands at its end: right of a row or
    /// below a column.
    End,
    /// A path is drawn as a solid line.
    Solid,
    /// A path is drawn as a dashed line.
    Dashed,
}

impl CountDisplay {
    /// The name used for this display in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Start => "start",
            Self::End => "end",
            Self::Solid => "solid",
            Self::Dashed => "dashed",
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "start" => Some(Self::Start),
            "end" => Some(Self::End),
            "solid" => Some(Self::Solid),
            "dashed" => Some(Self::Dashed),
            _ => None,
        }
    }

    /// Whether this display belongs to a path, and not to a row or column.
    pub(crate) const fn is_stroke(self) -> bool {
        matches!(self, Self::Solid | Self::Dashed)
    }
}

/// A clue that counts the cells of one color in a row, in a column, or along
/// a path: exactly [`count`](Self::count) cells of the
/// [`target`](Self::target) have the [`color`](Self::color).
///
/// Only the colors of an answer are counted. Fixed colors, relations, runs,
/// borders, and other count clues on the same cells play no part, and a path
/// that crosses a side says nothing about that side.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct CountClue {
    pub(crate) color: Color,
    pub(crate) count: u8,
    pub(crate) target: CountTarget,
    pub(crate) display: CountDisplay,
}

impl CountClue {
    /// The color the clue counts.
    #[must_use]
    pub const fn color(&self) -> Color {
        self.color
    }

    /// The number of cells of the target that have the color, from 0 to
    /// [`MAX_COUNT`]. A number above the cells of the target leaves the
    /// puzzle without answers.
    #[must_use]
    pub const fn count(&self) -> u8 {
        self.count
    }

    /// The cells the clue counts.
    #[must_use]
    pub const fn target(&self) -> &CountTarget {
        &self.target
    }

    /// How the clue is drawn: [`CountDisplay::Start`] or [`CountDisplay::End`]
    /// for a row or column, and [`CountDisplay::Solid`] or
    /// [`CountDisplay::Dashed`] for a path.
    #[must_use]
    pub const fn display(&self) -> CountDisplay {
        self.display
    }
}

/// How a [`ChainClue`] joins the results of its steps into one statement.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ChainJoin {
    /// Every step matches its comparison.
    All,
    /// At least one step matches its comparison.
    Any,
}

impl ChainJoin {
    /// The name used for this join in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Any => "any",
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "all" => Some(Self::All),
            "any" => Some(Self::Any),
            _ => None,
        }
    }
}

/// How the path of a [`ChainClue`] is drawn. It never changes what the clue
/// asks.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ChainDisplay {
    /// A solid line.
    Solid,
    /// A dashed line.
    Dashed,
}

impl ChainDisplay {
    /// The name used for this display in documents.
    #[must_use]
    pub const fn name(self) -> &'static str {
        match self {
            Self::Solid => "solid",
            Self::Dashed => "dashed",
        }
    }

    pub(crate) fn from_name(name: &str) -> Option<Self> {
        match name {
            "solid" => Some(Self::Solid),
            "dashed" => Some(Self::Dashed),
            _ => None,
        }
    }
}

/// A path condition: a statement about how the colors compare at each step
/// of a drawn path, which an answer must make true or, when
/// [negated](Self::negate), false.
///
/// A path visits between [`MIN_PATH_CELLS`] and [`MAX_PATH_CELLS`] distinct
/// active cells.
/// Each step compares the colors of two consecutive cells sharing a side.
/// [`Self::join`] combines the comparisons before [`Self::negate`] applies
/// to the whole statement. Negating [`ChainJoin::All`] requires at least
/// one mismatch. Negating [`ChainJoin::Any`] requires every step to miss.
///
/// Side clues still apply independently wherever the path crosses them.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct ChainClue {
    pub(crate) cells: Vec<CellId>,
    pub(crate) steps: Vec<Relation>,
    pub(crate) join: ChainJoin,
    pub(crate) negate: bool,
    pub(crate) display: ChainDisplay,
}

impl ChainClue {
    /// The cells of the path in the order the author drew them.
    #[must_use]
    pub fn cells(&self) -> &[CellId] {
        &self.cells
    }

    /// The comparison at each step, one fewer than the cells: the first
    /// compares the first two cells, and so on along the path.
    #[must_use]
    pub fn steps(&self) -> &[Relation] {
        &self.steps
    }

    /// How the results of the steps make one statement.
    #[must_use]
    pub const fn join(&self) -> ChainJoin {
        self.join
    }

    /// Whether the statement must be false instead of true.
    #[must_use]
    pub const fn negate(&self) -> bool {
        self.negate
    }

    /// How the path is drawn.
    #[must_use]
    pub const fn display(&self) -> ChainDisplay {
        self.display
    }
}

/// The value an answer gives a cell of a puzzle with [`TileRuns`].
///
/// Confirmed background is a value of its own. It is neither a white tile
/// nor a hole, and an answer says it outright for every cell that takes no
/// tile.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum TileValue {
    /// No tile. Written as `"."` in documents.
    Background,
    /// The tile with this ID, one uppercase ASCII letter.
    Tile(char),
}

impl TileValue {
    /// The spelling used for this value in documents: `.` for background, or
    /// the tile's letter.
    #[must_use]
    pub const fn symbol(self) -> char {
        match self {
            Self::Background => '.',
            Self::Tile(id) => id,
        }
    }
}

impl fmt::Display for TileValue {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}", self.symbol())
    }
}

/// One ink of a tile palette. Its color is appearance only: two inks that
/// look alike are still two inks, and repainting one changes no answer.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Ink {
    pub(crate) id: u8,
    pub(crate) color: String,
}

impl Ink {
    /// The ink's identity, from 1 to [`MAX_INKS`].
    #[must_use]
    pub const fn id(&self) -> u8 {
        self.id
    }

    /// The ink's color as the document spells it: `#` and six hex digits.
    #[must_use]
    pub fn color(&self) -> &str {
        &self.color
    }
}

/// How a tile is filled. Every kind is one whole-cell value; the halves of a
/// split tile are never answer variables of their own.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum TileKind {
    /// One ink over the whole square.
    Solid {
        /// The ID of the ink.
        ink: u8,
    },
    /// Split along the `/` diagonal, with `top` at the upper left.
    Rising {
        /// The ID of the ink at the upper left.
        top: u8,
        /// The ID of the ink at the lower right.
        bottom: u8,
    },
    /// Split along the `\` diagonal, with `top` at the upper right.
    Falling {
        /// The ID of the ink at the upper right.
        top: u8,
        /// The ID of the ink at the lower left.
        bottom: u8,
    },
}

/// One tile of a palette: its identity and how it is filled. Only the
/// identity matters to the rules.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Tile {
    pub(crate) id: char,
    pub(crate) kind: TileKind,
}

impl Tile {
    /// The tile's identity, one uppercase ASCII letter.
    #[must_use]
    pub const fn id(&self) -> char {
        self.id
    }

    /// How the tile is filled.
    #[must_use]
    pub const fn kind(&self) -> TileKind {
        self.kind
    }
}

/// One run of a tile clue: its length and the ID of its tile.
pub type TileRun = (u8, char);

/// A palette of tiles, with clues that list the runs of tiles along the rows
/// and columns. A puzzle that has these takes a [`TileValue`] for every cell
/// in place of one of the two colors.
///
/// A *run* is a stretch of cells holding one tile next to one another in a
/// row or column. Background, a hole, the end of the line, and a cell of
/// another tile each end it, so two runs of the same tile have at least one
/// background cell or hole between them, while runs of different tiles may
/// touch. A clue lists every run of its line in order with its length and
/// tile: left to right for a row and top to bottom for a column. A line
/// without a clue may hold anything, and a clue that lists no runs leaves its
/// line without tiles.
///
/// A clue can list up to [`MAX_RUNS_PER_LINE`] runs of up to
/// [`MAX_RUN_LENGTH`] cells whatever the size of the board, or up to
/// [`LEGACY_MAX_RUNS_PER_LINE`] runs of up to [`LEGACY_MAX_RUN_LENGTH`] cells
/// in a version 10 document. One that its line cannot hold leaves the puzzle
/// without answers.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct TileRuns {
    pub(crate) background: String,
    /// In the order of the document, with distinct IDs.
    pub(crate) inks: Vec<Ink>,
    /// In the order of the document, with distinct IDs.
    pub(crate) tiles: Vec<Tile>,
    /// Sorted by cell, one entry per cell at most.
    pub(crate) fixed: Vec<(CellId, TileValue)>,
    /// One entry per row of the board from the top.
    pub(crate) rows: Vec<Option<Vec<TileRun>>>,
    /// One entry per column of the board from the left.
    pub(crate) columns: Vec<Option<Vec<TileRun>>>,
}

impl TileRuns {
    /// The color drawn behind the cells, as the document spells it. It is
    /// appearance only.
    #[must_use]
    pub fn background(&self) -> &str {
        &self.background
    }

    /// The inks in the order the author listed them.
    #[must_use]
    pub fn inks(&self) -> &[Ink] {
        &self.inks
    }

    /// The tiles in the order the author listed them. The order changes no
    /// value.
    #[must_use]
    pub fn tiles(&self) -> &[Tile] {
        &self.tiles
    }

    /// Whether the palette has a tile with this ID.
    #[must_use]
    pub fn has_tile(&self, id: char) -> bool {
        self.tiles.iter().any(|tile| tile.id == id)
    }

    /// The cells whose value the puzzle fixes, in ascending order.
    #[must_use]
    pub fn fixed(&self) -> &[(CellId, TileValue)] {
        &self.fixed
    }

    /// The clue for a row, counted from zero downwards: its runs from left
    /// to right, or nothing when the row has no clue. An empty list is a
    /// clue, and asks for a row without tiles.
    #[must_use]
    pub fn row(&self, row: u8) -> Option<&[TileRun]> {
        self.rows.get(usize::from(row))?.as_deref()
    }

    /// The clue for a column, counted from zero rightwards: its runs from
    /// top to bottom, or nothing when the column has no clue.
    #[must_use]
    pub fn column(&self, column: u8) -> Option<&[TileRun]> {
        self.columns.get(usize::from(column))?.as_deref()
    }
}

/// The rules an author can switch on for a puzzle.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rules {
    /// Cells sharing a side must have different colors.
    pub alternate: bool,
    /// Every region must have exactly this many cells, from 1 to
    /// [`MAX_REGION_SIZE`].
    pub region_size: Option<u8>,
    /// Every region must match this shape. The rule stands beside
    /// [`region_size`](Self::region_size): a puzzle may set either or both,
    /// and a size the shape does not have leaves the puzzle without answers.
    pub region_shape: Option<RegionShape>,
    /// Every row and column with a clue must hold exactly the runs of ink its
    /// clue lists.
    pub runs: Option<Runs>,
}

/// The cells of a board and the sides they share.
///
/// Connectivity comes from here and nowhere else: two cells are connected only
/// when both are active and share a side, so removing a cell removes its
/// connections with it. Coordinates come from here as well: a cell's column
/// and row, the cell at a column and row, and the cells along a row or a
/// column are all asked of the grid, so that no rule works them out from a
/// cell ID by itself.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Grid {
    width: u8,
    height: u8,
    /// The active cells.
    active: CellMask,
}

impl Grid {
    /// Builds a grid from dimensions the decoder has already bounded, with
    /// the cells of `holes` cut out.
    pub(crate) fn new(width: u8, height: u8, holes: &CellMask) -> Self {
        let mut grid = Self {
            width,
            height,
            active: CellMask::EMPTY,
        };
        for cell in 0..grid.cell_count() {
            if !holes.contains(usize::from(cell)) {
                grid.active.insert(usize::from(cell));
            }
        }
        grid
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
    pub fn cell_count(&self) -> CellId {
        CellId::from(self.width) * CellId::from(self.height)
    }

    /// Whether `cell` is on the board and is not a hole.
    #[must_use]
    pub fn is_active(&self, cell: CellId) -> bool {
        cell < self.cell_count() && self.active.contains(usize::from(cell))
    }

    /// The active cells in ascending order.
    pub fn cells(&self) -> impl Iterator<Item = CellId> + '_ {
        (0..self.cell_count()).filter(|&cell| self.is_active(cell))
    }

    /// The column of the place `cell` names, counted from zero rightwards.
    /// The answer means nothing for an ID the rectangle does not have.
    #[must_use]
    pub fn column(&self, cell: CellId) -> u8 {
        // A column is below the width, which fits.
        u8::try_from(cell % CellId::from(self.width)).unwrap_or(u8::MAX)
    }

    /// The row of the place `cell` names, counted from zero downwards. An ID
    /// the rectangle does not have gives a row the board does not have.
    #[must_use]
    pub fn row(&self, cell: CellId) -> u8 {
        u8::try_from(cell / CellId::from(self.width)).unwrap_or(u8::MAX)
    }

    /// The ID of the place at `column` and `row`, hole or not, or nothing
    /// when the rectangle has no such place.
    #[must_use]
    pub fn cell_at(&self, column: u8, row: u8) -> Option<CellId> {
        (column < self.width && row < self.height)
            .then(|| CellId::from(row) * CellId::from(self.width) + CellId::from(column))
    }

    /// The places of a row from left to right, holes included. A row the
    /// board does not have has none.
    pub fn row_cells(&self, row: u8) -> impl Iterator<Item = CellId> + use<> {
        let (width, height) = (self.width, self.height);
        let first = CellId::from(row) * CellId::from(width);
        (0..CellId::from(width))
            .filter(move |_| row < height)
            .map(move |column| first + column)
    }

    /// The places of a column from top to bottom, holes included. A column
    /// the board does not have has none.
    pub fn column_cells(&self, column: u8) -> impl Iterator<Item = CellId> + use<> {
        let (width, height) = (self.width, self.height);
        (0..CellId::from(height))
            .filter(move |_| column < width)
            .map(move |row| row * CellId::from(width) + CellId::from(column))
    }

    /// Whether `low` and `high` are active cells sharing a side, with the lower
    /// ID first.
    #[must_use]
    pub fn are_adjacent(&self, low: CellId, high: CellId) -> bool {
        if low >= high || !self.is_active(low) || !self.is_active(high) {
            return false;
        }
        let width = CellId::from(self.width);
        let beside = high - low == 1 && !high.is_multiple_of(width);
        let below = high - low == width;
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
            let below = low + CellId::from(self.width);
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
/// The decoder fills in defaults for features introduced after the file's
/// version. For example, version 1 uses [`AnswerMode::Both`] and version 8
/// has no path conditions. Writing out those defaults in a newer document
/// gives the same puzzle.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Puzzle {
    pub(crate) title: String,
    /// In the order of the document, repeats included, each as written.
    pub(crate) author_hints: Vec<String>,
    pub(crate) grid: Grid,
    pub(crate) answer_mode: AnswerMode,
    /// Sorted by cell, one entry per cell at most.
    pub(crate) color_clues: Vec<(CellId, Color)>,
    /// Sorted by edge, one entry per edge at most.
    pub(crate) edge_clues: Vec<(CellId, CellId, EdgeState)>,
    /// Sorted by edge, one entry per edge at most.
    pub(crate) relations: Vec<(CellId, CellId, Relation)>,
    /// Sorted by cell, one entry per cell at most.
    pub(crate) area_clues: Vec<(CellId, u8)>,
    /// Sorted by edge, one entry per edge at most.
    pub(crate) difference_clues: Vec<(CellId, CellId, u8)>,
    /// Sorted by cell, one entry per cell at most.
    pub(crate) shape_clues: Vec<(CellId, RegionShape)>,
    /// In the order of the document, repeats included.
    pub(crate) counts: Vec<CountClue>,
    /// In the order of the document, repeats included.
    pub(crate) chains: Vec<ChainClue>,
    /// The tile palette and its clues, which replace the two colors.
    pub(crate) tile_runs: Option<TileRuns>,
    pub(crate) rules: Rules,
}

impl Puzzle {
    /// The title the author gave the puzzle.
    #[must_use]
    pub fn title(&self) -> &str {
        &self.title
    }

    /// The advice the author wrote for players, from the `authorHints` field
    /// a document of any version may have: at most [`MAX_AUTHOR_HINTS`], in
    /// the author's order, or none for a document without the field.
    ///
    /// Each hint is the text of the document exactly, with its white space,
    /// its markup as plain characters, and any repeat of another hint. It is
    /// words for a person and nothing else: [`check`](crate::check) and
    /// [`solve`](crate::solve) never read it, so it changes no verdict, no
    /// answer, no message, and no use of a node budget, and nothing verifies
    /// that the advice is true of the puzzle.
    #[must_use]
    pub fn author_hints(&self) -> &[String] {
        &self.author_hints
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

    /// The cells that carry a number, each with its number, in ascending
    /// order. The region containing such a cell must have exactly that many
    /// cells, from 1 to [`MAX_REGION_SIZE`], the marked cell included. A region may hold
    /// several marked cells or none, and a number no region of the board can
    /// reach leaves the puzzle without answers.
    #[must_use]
    pub fn area_clues(&self) -> &[(CellId, u8)] {
        &self.area_clues
    }

    /// The shared sides that carry a difference, each with its two cells,
    /// lower cell ID first, and its number, in ascending order. The regions
    /// containing the two cells must differ in their number of cells by
    /// exactly that much, from 0 to [`MAX_DIFFERENCE`].
    ///
    /// A difference above zero therefore puts the two cells in different
    /// regions. Zero allows one region holding both cells as well as two
    /// regions of the same size; an edge clue on the same side says which. A
    /// difference no two regions of the board can have leaves the puzzle
    /// without answers.
    #[must_use]
    pub fn difference_clues(&self) -> &[(CellId, CellId, u8)] {
        &self.difference_clues
    }

    /// The cells that carry a shape, each with its shape, in ascending
    /// order. The region containing such a cell must match the shape, moved
    /// anywhere and turned as its [`Transformations`] allow. The marked cell
    /// may be any cell of the region: it says nothing about where the shape
    /// lies or which way it is turned.
    ///
    /// A region may hold several marked cells or none. Marked cells whose
    /// shapes differ never share a region, and a shape that fits nowhere
    /// around its cell leaves the puzzle without answers.
    #[must_use]
    pub fn shape_clues(&self) -> &[(CellId, RegionShape)] {
        &self.shape_clues
    }

    /// The count clues in the order the author listed them, at most
    /// [`MAX_COUNTS`]. Every clue must hold on its own. Clues may share
    /// cells, repeat one another, or ask for totals that cannot all be met,
    /// which leaves the puzzle without answers.
    #[must_use]
    pub fn counts(&self) -> &[CountClue] {
        &self.counts
    }

    /// The path conditions in the order the author listed them, at most
    /// [`MAX_CHAINS`]. Every one must hold on its own. They may share cells
    /// and steps, cross, repeat one another, or contradict one another,
    /// which leaves the puzzle without answers.
    #[must_use]
    pub fn chains(&self) -> &[ChainClue] {
        &self.chains
    }

    /// The tile palette and its run clues, when the puzzle has them. They
    /// replace the two-color layer: such a puzzle has no color clues,
    /// relations, count clues, path conditions, alternating rule, or
    /// two-color run clues, and its answers give every cell a [`TileValue`]
    /// and no color. Border clues and rules stand beside them unchanged.
    #[must_use]
    pub const fn tile_runs(&self) -> Option<&TileRuns> {
        self.tile_runs.as_ref()
    }

    /// The enabled rules.
    #[must_use]
    pub const fn rules(&self) -> &Rules {
        &self.rules
    }
}

/// A complete assignment of the answer variables of a puzzle.
///
/// An answer from [`solve`](crate::solve) lists every active cell and every
/// shared edge once, in ascending order, clues included. The list for a kind
/// of variable the puzzle's [`AnswerMode`] leaves out is empty. An answer to
/// a puzzle with [`TileRuns`] lists a [`TileValue`] for every active cell in
/// `tiles` and no colors; every other answer has no tiles.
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
    /// The value of each cell of a puzzle with [`TileRuns`], background
    /// included, or nothing for any other puzzle.
    pub tiles: Vec<(CellId, TileValue)>,
}
