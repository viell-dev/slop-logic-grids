//! Rule semantics for Logic Grids puzzles.
//!
//! This crate is the single implementation of what a puzzle means. It reads the
//! versioned puzzle document, checks a submitted answer against the clues and
//! rules, and searches for answers to tell an author whether a puzzle has none,
//! exactly one, or several. It has no user interface, storage, or networking,
//! so native tools and the browser build share the same behavior.
//!
//! # Puzzle semantics
//!
//! A board is a rectangle of cells, numbered from zero in row-major order.
//! Its width and its height are chosen separately: each is at most
//! [`LEGACY_MAX_SIDE`] in a document of versions 1 to 10 and at most
//! [`MAX_SIDE`] in one of version 14. A hole removes its cell and every
//! connection the cell had. The remaining cells are the *active* cells.
//! [`Grid`] turns a cell ID into its column and row and back, and lists the
//! cells of a row or a column, so nothing else needs to know how the cells
//! are numbered.
//!
//! The puzzle's [`AnswerMode`] determines which values distinguish solutions.
//! A coloring assigns a [`Color`] to every active cell. A partition assigns an
//! [`EdgeState`] to every shared side. Version 1 requires both. Version 2 can
//! also ask for a coloring or a partition alone. Version 3 can also require
//! every region to match a shape. Version 4 can also give rows and columns
//! clues that list their runs of one color. Version 5 can also mark cells
//! with the size of the region that contains them. Version 6 can also give
//! a shared side the difference between the sizes of the regions beside it.
//! Version 7 can also mark cells with the shape of the region that contains
//! them. Version 8 can also count the cells of one color in a row, in a
//! column, or along a path. Version 9 can also state how the colors compare
//! at the steps of a path, and ask for that statement to hold or to fail.
//! Version 10 can also replace the two colors with a palette of tiles and
//! give rows and columns clues that list their runs of tiles. An answer then
//! assigns a [`TileValue`] to every active cell in place of a color.
//! Version 14 has the fields and the meaning of version 10 on a larger
//! board: up to 25 columns and 25 rows, and so cell IDs up to 624, with up
//! to [`MAX_RUNS_PER_LINE`] runs of up to [`MAX_RUN_LENGTH`] cells in the
//! clue of a line, tile clues included. Every other limit is the one the
//! older versions have: a shape is still drawn on a grid of [`SHAPE_SIDE`]
//! by [`SHAPE_SIDE`], a region size and a marked area are at most
//! [`MAX_REGION_SIZE`], a difference is at most [`MAX_DIFFERENCE`], a count
//! is at most [`MAX_COUNT`], and a path has at most [`MAX_PATH_CELLS`]
//! cells. A version 14 board may be small, and a document of versions 1 to
//! 10 reads exactly as it did before version 14 existed.
//!
//! A disabled variable contributes no choices, so a coloring alone never
//! gains extra solutions from possible borders. The puzzle cannot include
//! clues or rules for disabled variables, and the answer must leave their
//! list empty.
//!
//! Cells joined through open edges form a region. Valid answers satisfy all
//! applicable constraints.
//!
//! - Every fixed color and edge clue must hold.
//! - A [`Relation`] requires the colors of two neighboring cells to match or
//!   differ, independently of any edge clue on the same side.
//! - Every border must separate different regions.
//! - With [`Rules::alternate`], cells sharing a side have different colors,
//!   even across a border.
//! - With [`Rules::region_size`], every region has exactly that many cells.
//! - With [`Rules::region_shape`], every region is a copy of that
//!   [`RegionShape`], moved anywhere on the board and turned by any number of
//!   quarter turns. A mirror image is not a copy.
//! - A cell marked with a number lies in a region of exactly that many cells,
//!   itself included. A region may hold several marked cells or none, and
//!   regions beside each other may have the same size. See
//!   [`Puzzle::area_clues`].
//! - A side marked with a difference has regions on its two sides whose
//!   numbers of cells differ by exactly that much. One region holding both
//!   cells differs from itself by zero. Colors play no part in it, and
//!   neither does a relation on the same side. See
//!   [`Puzzle::difference_clues`].
//! - A cell marked with a shape lies in a region that is a copy of that
//!   [`RegionShape`], moved and turned as for [`Rules::region_shape`]. The
//!   cell may be any cell of the region. Regions without such a cell are
//!   free of the clue, and several marked cells may share a region when
//!   their shapes agree. See [`Puzzle::shape_clues`].
//! - With [`Rules::runs`], each row and column that has a clue holds exactly
//!   the runs its clue lists, in order. A run is a stretch of cells of the
//!   clues' color with none of that color beside it along the line, so a cell
//!   of the other color, a hole, and the end of the line each end one. Holes
//!   are never colored. See [`Runs`].
//! - A [`CountClue`] has exactly its number of cells of its color among the
//!   active cells of its row or column, or among the cells of its path. The
//!   order of a path, the way a clue is drawn, and the sides a path crosses
//!   play no part, and each clue holds on its own when clues share cells. See
//!   [`Puzzle::counts`].
//! - A [`ChainClue`] compares the colors at each step of its path with the
//!   [`Relation`] the step carries, joins the results into one statement
//!   that all of them match or that at least one does, and has that
//!   statement true, or false when the clue is negated. The statement is
//!   negated once and as a whole. Reversing the cells and the steps together
//!   changes nothing, the way a clue is drawn plays no part, a step says
//!   nothing about the side it crosses or a relation there, and each clue
//!   holds on its own when clues share cells or steps. See
//!   [`Puzzle::chains`].
//!
//! - With [`TileRuns`], every cell holds one tile of the palette or
//!   background, each fixed cell holds its fixed value, and each row and
//!   column that has a clue holds exactly the runs its clue lists, in order,
//!   each with its length and its tile. A run is a stretch of cells holding
//!   one tile, so background, a hole, the end of the line, and a cell of
//!   another tile each end one: two runs of one tile need a gap between
//!   them, and runs of different tiles may touch. Tiles are told apart by
//!   their IDs alone, never by how they are drawn. See
//!   [`Puzzle::tile_runs`].
//!
//! A well-formed puzzle can have conflicting clues or rules, such as a region
//! size the region shape does not have, a shape too large for the board, a
//! run longer than its line, a marked cell whose number differs from the
//! region size, a difference above zero on a side fixed open, a marked cell
//! whose shape differs from the region shape, a count above the cells of
//! its target, or a path condition that fails wherever a relation holds. Such a puzzle has no solution.
//!
//! # Digit puzzles
//!
//! A [`DigitPuzzle`] is a separate document, version 11, 12 or 13, on a square
//! board of 4 by 4 or 9 by 9 cells. Every cell takes a digit from 1 to the
//! side of the board, and the cells of each [`DigitGroup`] hold different
//! digits: each row, each column, and each box when the puzzle has boxes,
//! which therefore hold every digit once. Version 12 adds up to
//! [`MAX_DIGIT_GROUPS`] custom groups of any two or more cells, at most as
//! many as the side. A custom group as long as the side holds every digit
//! once too; a shorter one only keeps its digits apart and may leave any
//! digit out. Givens fix digits, and givens that repeat a digit in a group
//! leave no answer. Only the digits distinguish answers, so listing a group
//! again or its cells in another order changes none. Version 13 adds a
//! [`DigitShading`]: run clues for rows and columns, read against cells that
//! are shaded or not. A row or column with a clue holds exactly the runs of
//! shaded cells the clue lists, in order, with at least one unshaded cell
//! between two runs. Either a set of digits decides the shading, a cell
//! being shaded exactly when it holds one of them, so that the clues narrow
//! the digits and the digits remain the whole answer; or the shading is a
//! second answer value of every cell, and answers that differ in it are
//! different answers. [`DigitPuzzle`] describes all three versions of the
//! document. The limits and semantics above
//! belong to the color and region puzzles of versions 1 to 10 and 14 and
//! are unchanged by it; see the [`DigitPuzzle`] type for its own entry points,
//! [`check_digits`] and
//! [`solve_digits`]. [`hint_digits`] gives a player one digit that follows
//! from the givens and the digits entered so far, with the reasoning in
//! sentences, and never reads an answer to do so. It reads no run clue, so
//! a puzzle with shading gets no automatic hints.
//!
//! # Written hints
//!
//! A document of either family and of any version, 1 to 14, may carry
//! `authorHints` at its top level: advice the author wrote for players, to
//! be shown one piece at a time. The field belongs to no version, so adding
//! or removing it leaves a document's version as it was. When it is there it
//! is a list of 1 to [`MAX_AUTHOR_HINTS`] strings, each of 1 to
//! [`MAX_AUTHOR_HINT_CHARS`] Unicode scalar values, at least one of which
//! neither has the Unicode `White_Space` property nor is U+FEFF. A puzzle
//! without hints leaves the field out; `null` and an empty list are
//! malformed, and so is half of a surrogate pair, which is not text. One
//! reader checks the list for both families and names a faulty hint by its
//! place, as in `puzzle.authorHints[2]`, without repeating its text.
//!
//! [`Puzzle::author_hints`] and [`DigitPuzzle::author_hints`] return the
//! hints as written: white space, order, repeats, and markup as plain
//! characters. [`DigitPuzzle::to_value`] writes them back the same. They are
//! words for a person and no part of the puzzle's rules. Nothing in this
//! crate reads them after decoding, so a puzzle with hints gets the verdicts,
//! answers, hints, and messages of the same puzzle without them, at every
//! node budget, and no response repeats their text. They are unrelated to a
//! [`DigitHint`], which the engine proves from the board.
//!
//! # Entry points
//!
//! [`Puzzle::from_json`] and [`Answer::from_json`] decode documents and report
//! where a malformed one goes wrong. [`check`] validates one answer and
//! [`solve`] analyzes a puzzle. [`protocol::respond`] wraps them and the
//! digit hints in the JSON request and response format used by the browser
//! build.

mod check;
mod digits;
mod document;
pub mod protocol;
mod puzzle;
mod solve;

pub use check::check;
pub use digits::{
    DIGIT_GROUPS_VERSION, DIGIT_SHADING_VERSION, DIGIT_VERSION, DigitAnalysis, DigitAnswer,
    DigitGroup, DigitGroupKind, DigitHint, DigitPuzzle, DigitShading, DigitTechnique,
    MAX_DIGIT_CELLS, MAX_DIGIT_GROUPS, MAX_DIGIT_SIDE, MAX_HINT_FORCED_STEPS,
    MIN_DIGIT_GROUP_CELLS, NoHintReason, RunLine, check_digits, hint_digits, solve_digits,
};
pub use document::InputError;
pub use puzzle::{
    Answer, AnswerMode, CellId, ChainClue, ChainDisplay, ChainJoin, Color, CountClue, CountDisplay,
    CountTarget, EdgeState, Grid, Ink, LEGACY_MAX_CELLS, LEGACY_MAX_RUN_LENGTH,
    LEGACY_MAX_RUNS_PER_LINE, LEGACY_MAX_SIDE, MAX_AUTHOR_HINT_CHARS, MAX_AUTHOR_HINTS, MAX_CELLS,
    MAX_CHAINS, MAX_COUNT, MAX_COUNTS, MAX_DIFFERENCE, MAX_INKS, MAX_PATH_CELLS, MAX_REGION_SIZE,
    MAX_RUN_LENGTH, MAX_RUNS_PER_LINE, MAX_SIDE, MAX_TILES, MAX_TITLE_CHARS, MIN_PATH_CELLS,
    Puzzle, RegionShape, Relation, Rules, Runs, SHAPE_SIDE, Tile, TileKind, TileRun, TileRuns,
    TileValue, Transformations,
};
pub use solve::{Analysis, DEFAULT_NODE_LIMIT, Status, solve};
