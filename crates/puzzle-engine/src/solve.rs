//! Search for the answers to a puzzle.
//!
//! The current rules never relate a color to an edge: the color rule, the
//! color relations, the run clues, the count clues, and the path conditions
//! read only colors, and the region rules read only edges. The set of answers is therefore every valid coloring
//! paired with every valid way of drawing the borders, and the two halves are
//! found separately. Keeping them apart matters for the result as well as the
//! speed, because a puzzle with thousands of colorings and no valid borders is
//! then recognized as unsolvable instead of exhausting the search. A rule that
//! ties colors to borders will need a joint search.
//!
//! A half the puzzle's answers leave out has exactly one value, the empty one,
//! so it adds no answers and is never searched.
//!
//! Colorings are derived directly wherever no run clue, no count clue, and
//! no path condition leaves a choice. Where a run clue does, a bounded search
//! tries the ways of laying the clue's runs along its line. Where a count
//! clue does, the same search colors one cell at a time and follows each
//! count as far as it settles the cells it counts, as [`counts`] describes.
//! A path condition that needs every step to come out one way is a set of
//! ties between cells and takes no search; one that needs only some step to
//! is followed by the same search, as [`chains`] describes. Borders are found by a bounded search over partitions of the
//! board into regions. A required shape restricts the search to legal
//! placements of that shape. Filtering a few size-only answers could miss a
//! later partition that satisfies the shape rule. The numbers in marked cells
//! are applied while each region grows, for the same reason: a region that
//! takes in a marked cell is held to its number from then on, wherever in the
//! region the cell lies. So are the differences on shared sides: a region is
//! finished before the regions after it begin, so each finished region tells
//! the region across a marked side which sizes are left to it, and that
//! region is held to them while it grows.
//!
//! A shape in a marked cell leaves the region around that cell only the ways
//! of laying the shape over the cell, which are few and are listed before the
//! search begins. The search gives every marked cell its region before it
//! grows any other, wherever on the board the cell lies, so no region meets a
//! shape after it has begun to grow, and a shape with no room left is noticed
//! as soon as the room is gone. A shape also settles the size of its region,
//! so it joins the numbers in marked cells in everything they do.
//!
//! A puzzle with tile runs gives its cells tiles in place of the two colors.
//! Its fillings are found by the search [`tiles`] describes, which stands
//! where the search for colorings does: no border rule reads a tile, so the
//! answers are again every valid filling paired with every valid way of
//! drawing the borders, and the borders are found by the same search as for
//! any other puzzle.
//!
//! Both searches draw on one budget, and each stops as soon as the analysis
//! has what it needs from it: two answers are enough to call a puzzle
//! ambiguous, so a second coloring is looked for only when the borders can be
//! drawn in one way alone.
//!
//! Every search here is written once, over sets of cells of either width
//! [`sets`] describes: one machine word for a board that a document of
//! versions 1 to 10 can describe, and a wider set for a larger board. The
//! smaller boards are therefore searched exactly as they were before larger
//! ones existed, node for node, and the larger ones by the same rules and
//! not by a second solver that could come to disagree with the first.
//!
//! No search calls itself. A board of 625 cells can need a region for every
//! cell, each chosen inside the choice before it, and a search that kept
//! those choices on the call stack would run out of it where the stack is
//! small, as it is in a browser. Each search keeps its open choices in a
//! list of its own instead.
//!
//! The budget counts nodes. A node is one choice a search tries, and on a
//! board of at most 8 by 8 it is nothing else, as it has always been. On a
//! larger board, following one choice through the run clues or the tile
//! clues can mean reading most of fifty long lines several times over, so
//! there each look at a line takes a node as well. The search for regions
//! looks ahead at every choice, over all the cells still free, and on a
//! larger board it pays a node for every 64 cells it walks over doing so.
//! The budget then bounds the work of a search on every board, and a search
//! that cannot finish is reported as inconclusive after a comparable time
//! whatever the size.

mod chains;
mod counts;
mod sets;
mod tiles;

use std::cell::Cell;

use chains::{ClauseSet, Clauses};
use counts::{Tallies, TallySet};
use sets::{CellSet, indices};
use tiles::{Tiling, Tilings};

use crate::puzzle::{
    Answer, CellId, CellMask, Color, EdgeState, Grid, LEGACY_MAX_SIDE, MAX_SIDE, Puzzle,
    RegionShape, Relation, Runs, SHAPE_SIDE, Transformations,
};

/// The node budget [`protocol`](crate::protocol) uses when a request names
/// none. It is sized so that a search which cannot finish still gives up after
/// about a second in a browser on a board of up to 8 by 8 cells, and within
/// a few seconds on the largest board; most searches end long before it.
pub const DEFAULT_NODE_LIMIT: u64 = 1_000_000;

/// What an analysis established about a puzzle's answers.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// The puzzle has no answer.
    None,
    /// The puzzle has exactly one answer.
    Unique,
    /// The puzzle has at least two answers.
    Multiple,
    /// The search ran out of budget before it could tell. Fewer than two
    /// answers were found, and there may be more.
    Inconclusive,
}

/// The result of analyzing a puzzle.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Analysis {
    /// What the search established.
    pub status: Status,
    /// The answers found: none for [`Status::None`], one for
    /// [`Status::Unique`], two different ones for [`Status::Multiple`], and
    /// none or one for [`Status::Inconclusive`].
    pub solutions: Vec<Answer>,
}

/// Looks for an answer to `puzzle` and for a second, different one.
///
/// Answers are compared by the cell colors or tile values and the edge states
/// that the puzzle's [`AnswerMode`](crate::AnswerMode) includes, and by
/// nothing else. The search
/// visits at most `node_limit` nodes, counting the choices it tries for run
/// clues, for count clues, for path conditions, for tile clues, and for
/// regions together;
/// when that is not enough to settle the
/// question the result is [`Status::Inconclusive`], never a guess. A puzzle
/// whose clues contradict each other outright is recognized as unsolvable
/// whatever the budget, and colors need the budget only where a run clue
/// leaves a choice between ways of laying its runs, a count clue leaves a
/// choice between cells, or a path condition leaves a choice between steps.
///
/// A board of any supported size is searched by the same rules. On a board
/// of at most 8 by 8 cells a node is one choice and nothing else. On a
/// larger board, where one choice can lead through many long lines, each
/// look at a row or column with a run clue or a tile clue while a choice is
/// followed through takes a node too, and so does every 64 cells the search
/// for regions walks over when it looks ahead, so that the budget bounds
/// the time of the search there as it does on a small board. What follows
/// from the puzzle as it is given, before any choice, never takes a node.
#[must_use]
pub fn solve(puzzle: &Puzzle, node_limit: u64) -> Analysis {
    let grid = puzzle.grid();
    // The sets of a board the older documents can describe fit one word.
    if grid.width() <= LEGACY_MAX_SIDE && grid.height() <= LEGACY_MAX_SIDE {
        analyze::<u64>(puzzle, node_limit)
    } else {
        analyze::<CellMask>(puzzle, node_limit)
    }
}

/// [`solve`] for a board whose sets of cells are of the kind `S`.
fn analyze<S: CellSet>(puzzle: &Puzzle, node_limit: u64) -> Analysis {
    let mode = puzzle.answer_mode();
    let board = Board::<S>::new(puzzle);
    let mut budget = Budget {
        nodes_left: node_limit,
    };
    let none = || Analysis {
        status: Status::None,
        solutions: Vec::new(),
    };

    let mut fillings = match puzzle.tile_runs() {
        Some(tile_runs) => Fillings::Tiles(Box::new(Tilings::new(puzzle, tile_runs, board.cells))),
        None => Fillings::Colors(Box::new(Colorings::new(puzzle, &board))),
    };
    let (first, mut second) = match fillings.next(&mut budget) {
        Some((first, second)) => (Some(first), second),
        // Every filling is ruled out, however the borders are drawn.
        None if fillings.finished() => return none(),
        // The budget ran out first. The borders can still show that there is
        // no answer, when that takes no search.
        None => (None, None),
    };

    // A second filling already makes a second answer, so one way of drawing
    // the borders is then enough.
    let wanted = if second.is_some() { 1 } else { 2 };
    let (partitions, cut_short) = if mode.uses_borders() {
        board.partitions(puzzle, wanted, &mut budget)
    } else {
        (vec![Vec::new()], false)
    };
    if partitions.is_empty() && !cut_short {
        return none();
    }

    // If two partitions already work, there is no need to prove that the
    // first filling is unique.
    if first.is_some() && second.is_none() && partitions.len() == 1 {
        second = fillings.next(&mut budget).map(|(filling, _)| filling);
    }

    let (status, solutions) = match (first, second, partitions.as_slice()) {
        (Some(first), Some(second), [partition, ..]) => (
            Status::Multiple,
            vec![
                answer(puzzle, first, partition),
                answer(puzzle, second, partition),
            ],
        ),
        (Some(filling), None, [first, second, ..]) => (
            Status::Multiple,
            vec![
                answer(puzzle, filling.clone(), first),
                answer(puzzle, filling, second),
            ],
        ),
        (Some(filling), None, [partition]) => {
            // The one answer found is the only one when both searches ran to
            // their end.
            let status = if cut_short || !fillings.finished() {
                Status::Inconclusive
            } else {
                Status::Unique
            };
            (status, vec![answer(puzzle, filling, partition)])
        }
        // The budget ran out before a filling and a way of drawing the
        // borders were both found, and neither was ruled out.
        _ => (Status::Inconclusive, Vec::new()),
    };
    Analysis { status, solutions }
}

/// The nodes the searches of one analysis may still visit. The search for
/// colorings and the search for borders take their nodes from the same
/// budget, so the limit a caller sets bounds the whole analysis.
struct Budget {
    nodes_left: u64,
}

impl Budget {
    /// Takes one node from the budget, or says that none is left.
    fn spend(&mut self) -> bool {
        self.spend_all(1)
    }

    /// Takes `count` nodes from the budget, or takes none and says that
    /// fewer are left.
    fn spend_all(&mut self, count: u64) -> bool {
        if self.nodes_left < count {
            return false;
        }
        self.nodes_left -= count;
        true
    }

    /// Takes `count` nodes from the budget, or takes all that is left and
    /// says that it was not enough.
    fn spend_or_drain(&mut self, count: u64) -> bool {
        let enough = self.spend_all(count);
        if !enough {
            self.nodes_left = 0;
        }
        enough
    }

    /// A budget that never runs out, for what follows from a puzzle as it
    /// is given. That is bounded by the size of the board and is no part of
    /// the search.
    const fn unbounded() -> Self {
        Self {
            nodes_left: u64::MAX,
        }
    }
}

/// How following a choice through ended.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Followed {
    /// Everything that follows from the choice is noted, and no clue
    /// contradicts it yet.
    Through,
    /// A clue contradicts the choice.
    Refuted,
    /// The budget ran out on the way, so nothing is known about the choice.
    CutShort,
}

/// What an answer gives the cells: one of the two colors each, or a tile or
/// background each in a puzzle with tile runs.
#[derive(Clone)]
enum Filling<S> {
    Colors(Coloring<S>),
    Tiles(Tiling),
}

/// The search for the ways to fill the cells, of the kind the puzzle calls
/// for. Both kinds hand out fillings the same way.
enum Fillings<S: CellSet> {
    Colors(Box<Colorings<S>>),
    Tiles(Box<Tilings<S>>),
}

impl<S: CellSet> Fillings<S> {
    /// Whether every filling has been handed out or ruled out.
    fn finished(&self) -> bool {
        match self {
            Self::Colors(colorings) => colorings.finished(),
            Self::Tiles(tilings) => tilings.finished(),
        }
    }

    /// Looks for fillings not handed out before: one, and a second when it
    /// takes no further search.
    fn next(&mut self, budget: &mut Budget) -> Option<(Filling<S>, Option<Filling<S>>)> {
        match self {
            Self::Colors(colorings) => colorings
                .next(budget)
                .map(|(first, second)| (Filling::Colors(first), second.map(Filling::Colors))),
            Self::Tiles(tilings) => tilings
                .next(budget)
                .map(|(first, second)| (Filling::Tiles(first), second.map(Filling::Tiles))),
        }
    }
}

/// Every cell of `within` that can be reached from `start` by stepping between
/// cells related by `steps`, without leaving `within`.
fn flood<S: CellSet>(start: S, within: S, steps: &[S]) -> S {
    let mut reached = start & within;
    let mut pending = reached;
    while let Some(index) = pending.lowest() {
        pending &= !S::of(index);
        let fresh = steps[index] & within & !reached;
        reached |= fresh;
        pending |= fresh;
    }
    reached
}

/// The board as sets of cells, one bit per cell ID.
struct Board<S> {
    /// The active cells.
    cells: S,
    /// For each cell, the active cells sharing a side with it.
    adjacent: Vec<S>,
    /// For each cell, the neighbors it may share a region with: those not
    /// separated from it by a border clue or by a difference above zero,
    /// which only two different regions can have.
    link: Vec<S>,
    /// For each cell, the cells that open clues tie to it, itself included.
    /// These always end up in one region, so the search moves them together.
    class: Vec<S>,
    /// For each cell, the cells a border clue or a difference above zero
    /// separates from its class.
    foes: Vec<S>,
    /// For each cell, the cells outside its class that its class links to.
    reach: Vec<S>,
}

impl<S: CellSet> Board<S> {
    fn new(puzzle: &Puzzle) -> Self {
        let grid = puzzle.grid();
        let count = usize::from(grid.cell_count());
        let cells = grid
            .cells()
            .fold(S::EMPTY, |mask, cell| mask | S::of(usize::from(cell)));

        let mut adjacent = vec![S::EMPTY; count];
        for (low, high) in grid.adjacencies() {
            adjacent[usize::from(low)] |= S::of(usize::from(high));
            adjacent[usize::from(high)] |= S::of(usize::from(low));
        }

        let mut link = adjacent.clone();
        let mut tied = vec![S::EMPTY; count];
        let mut split = vec![S::EMPTY; count];
        let mut separate = |low: CellId, high: CellId| {
            let (low, high) = (usize::from(low), usize::from(high));
            link[low] &= !S::of(high);
            link[high] &= !S::of(low);
            split[low] |= S::of(high);
            split[high] |= S::of(low);
        };
        for &(low, high, state) in puzzle.edge_clues() {
            match state {
                EdgeState::Open => {
                    tied[usize::from(low)] |= S::of(usize::from(high));
                    tied[usize::from(high)] |= S::of(usize::from(low));
                }
                EdgeState::Border => separate(low, high),
            }
        }
        // Regions that differ in size are two regions, so a difference above
        // zero separates its cells exactly as a border clue does.
        for &(low, high, difference) in puzzle.difference_clues() {
            if difference > 0 {
                separate(low, high);
            }
        }

        let mut class = vec![S::EMPTY; count];
        let mut foes = vec![S::EMPTY; count];
        let mut reach = vec![S::EMPTY; count];
        for cell in indices(cells) {
            class[cell] = flood(S::of(cell), cells, &tied);
            for member in indices(class[cell]) {
                foes[cell] |= split[member];
                reach[cell] |= link[member];
            }
            reach[cell] &= !class[cell];
        }

        Self {
            cells,
            adjacent,
            link,
            class,
            foes,
            reach,
        }
    }

    /// Cells whose regions must have the same size. Start with cells tied
    /// by open sides. A zero links just the sizes, even across a border.
    fn equal_sizes(&self, puzzle: &Puzzle) -> Option<Vec<S>> {
        let mut equal = self.class.clone();
        for &(low, high, difference) in puzzle.difference_clues() {
            if difference == 0 {
                let joined = equal[usize::from(low)] | equal[usize::from(high)];
                for member in indices(joined) {
                    equal[member] = joined;
                }
            }
        }
        for &(low, high, difference) in puzzle.difference_clues() {
            if difference > 0 && equal[usize::from(low)].has(usize::from(high)) {
                return None;
            }
        }
        Some(equal)
    }

    /// Whether `region` could be a region of an answer as far as the board,
    /// the edge clues, and the differences above zero go: it lies on active
    /// cells, takes the cells that open clues tie together all or none, and
    /// holds no two cells that a clue separates.
    fn allows(&self, region: S) -> bool {
        region.within(self.cells)
            && indices(region)
                .all(|cell| self.class[cell].within(region) && !self.foes[cell].meets(region))
    }

    /// Finds up to `wanted` different ways of dividing the board into regions
    /// that respect the edge clues, the area clues, the difference clues, the
    /// shape clues, the region size, and the region shape of `puzzle`,
    /// visiting no more search
    /// nodes than `budget` has left. Returns them with whether the budget ran
    /// out before the search could finish.
    fn partitions(
        &self,
        puzzle: &Puzzle,
        wanted: usize,
        budget: &mut Budget,
    ) -> (Vec<Vec<S>>, bool) {
        let rules = puzzle.rules();
        let size = rules.region_size.map(u32::from);
        let shape = rules
            .region_shape
            .map(|shape| Placements::new(self, puzzle.grid(), shape));

        // Clues and rules that contradict each other wherever the regions fall
        // are settled here. The search would otherwise meet them again in
        // every branch and could run out of budget on a question with a plain
        // answer. A shape that fits nowhere, or nowhere that some cell needs
        // it, is settled the same way by the first call of `can_divide`, and
        // so is a number too large for the cells its region could take.
        let areas = Areas::new(self, puzzle);
        let contradiction = indices(self.cells).any(|cell| {
            let class = self.class[cell];
            class.meets(self.foes[cell]) || size.is_some_and(|size| class.count() > size)
        }) || shape
            .as_ref()
            .is_some_and(|shape| size.is_some_and(|size| size != shape.size));
        // Every region of the required shape has its number of cells.
        let size = shape.as_ref().map_or(size, |shape| Some(shape.size));
        // Where every region has one size, a number either repeats that size
        // and asks for nothing more, or contradicts it wherever the regions
        // fall. Only without such a size do the numbers steer the search.
        let areas = match (areas, size) {
            (Some(areas), None) => areas,
            (Some(areas), Some(size)) if areas.all_ask_for(size) => Areas::none(self),
            _ => return (Vec::new(), false),
        };
        // Regions of one size differ by nothing, in one region or in two. A
        // difference of zero then asks for nothing more, and any other
        // contradicts the size wherever the regions fall.
        let differences = match size {
            None => Differences::new(self, &areas, puzzle),
            Some(_) => puzzle
                .difference_clues()
                .iter()
                .all(|&(_, _, difference)| difference == 0)
                .then(Differences::none),
        };
        let Some(differences) = differences else {
            return (Vec::new(), false);
        };
        // Where every region has one shape, a shape in a marked cell either
        // repeats it and asks for nothing more, or contradicts it wherever
        // the regions fall. Only without such a shape do the marked cells
        // steer the search.
        let templates = match rules.region_shape {
            None => Templates::new(self, puzzle, &areas),
            Some(required) => {
                let required = turns(required);
                let clues = puzzle.shape_clues();
                if clues.iter().any(|&(_, shape)| turns(shape) != required) {
                    return (Vec::new(), false);
                }
                Templates::none()
            }
        };
        let mut search = Search {
            board: self,
            size,
            areas: &areas,
            differences: &differences,
            templates: &templates,
            allowed: vec![Sizes::Any; self.class.len()],
            narrowed: Vec::new(),
            shape: shape.as_ref(),
            wanted,
            budget,
            exhausted: false,
            walked: Cell::new(0),
            regions: Vec::new(),
            found: Vec::new(),
        };
        if !contradiction && search.can_divide(self.cells) {
            // Nothing has been chosen yet, so that look took no node.
            search.walked.set(0);
            search.divide(self.cells);
        }
        (search.found, search.exhausted)
    }
}

/// What the numbers in marked cells ask of the regions.
///
/// A number also applies to cells linked to it by open sides and zeros.
/// Only the open sides force membership in the same region. A shape in a
/// marked cell counts as the number of its cells here, since the region
/// around it has exactly that many.
struct Areas<S> {
    /// For each cell, the required size of its region, or 0 if unknown.
    demand: Vec<u32>,
    /// The cells with a known size, including those reached through zeros.
    marked: S,
    /// For each cell with a known size, the cells requiring a different size.
    rivals: Vec<S>,
}

impl<S: CellSet> Areas<S> {
    /// No numbers at all, which leaves a search exactly as it was without
    /// them.
    fn none(board: &Board<S>) -> Self {
        let count = board.class.len();
        Self {
            demand: vec![0; count],
            marked: S::EMPTY,
            rivals: vec![S::EMPTY; count],
        }
    }

    /// Propagates known sizes. Each group joined by open sides has to
    /// fit the size independently, even when a zero links several groups.
    fn new(board: &Board<S>, puzzle: &Puzzle) -> Option<Self> {
        let mut areas = Self::none(board);
        let equal = board.equal_sizes(puzzle)?;
        let numbers = puzzle.area_clues().iter().copied();
        let shapes = puzzle.shape_clues().iter();
        let shapes = shapes.map(|&(cell, shape)| (cell, shape.cell_count()));
        for (cell, size) in numbers.chain(shapes) {
            let peers = equal[usize::from(cell)];
            let size = u32::from(size);
            for member in indices(peers) {
                if board.class[member].count() > size
                    || (areas.demand[member] != 0 && areas.demand[member] != size)
                {
                    return None;
                }
                areas.demand[member] = size;
            }
            areas.marked |= peers;
        }
        for cell in indices(areas.marked) {
            areas.rivals[cell] = indices(areas.marked)
                .filter(|&other| areas.demand[other] != areas.demand[cell])
                .fold(S::EMPTY, |rivals, other| rivals | S::of(other));
        }
        Some(areas)
    }

    /// Whether every number is `size`.
    fn all_ask_for(&self, size: u32) -> bool {
        indices(self.marked).all(|cell| self.demand[cell] == size)
    }

    /// A lower bound on the space the remaining marked cells need. Four cells
    /// asking for threes need at least two regions of three. A region can
    /// never count toward two different sizes.
    fn minimum_cells(&self, mut marked: S) -> u32 {
        let mut minimum = 0;
        while let Some(cell) = marked.lowest() {
            let size = self.demand[cell];
            let same = marked & !self.rivals[cell];
            minimum += same.count().div_ceil(size) * size;
            marked &= !same;
        }
        minimum
    }

    /// The number of cells the region of `cell` must have, when its class is
    /// marked.
    fn demand(&self, cell: usize) -> Option<u32> {
        Some(self.demand[cell]).filter(|&demand| demand != 0)
    }
}

/// A set of region sizes: every size, or the at most two sizes a difference
/// clue leaves the region across its side from a finished one.
///
/// A region of the largest board can have 625 cells, and a difference adds
/// up to 63 to that, so the sizes are kept as numbers and not as one bit
/// each. No clue ever leaves more than two: a finished region of `n` cells
/// and a difference of `d` allow `n + d` and `n - d`, and a second clue can
/// only take some of those away.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Sizes {
    /// What a region may have while no difference clue has spoken.
    Any,
    /// These sizes alone, each at least 1. A zero stands for no size, and
    /// two zeros for no size at all.
    Of(u32, u32),
}

impl Sizes {
    /// The sizes a region may have when the region across a side has `size`
    /// cells and the side asks for `difference`.
    const fn across(size: u32, difference: u32) -> Self {
        let larger = size + difference;
        if size > difference {
            Self::Of(larger, size - difference)
        } else {
            Self::Of(larger, 0)
        }
    }

    /// Whether `size`, which is at least 1, is one of the sizes.
    const fn has(self, size: u32) -> bool {
        match self {
            Self::Any => true,
            Self::Of(first, second) => size == first || size == second,
        }
    }

    /// The sizes that are in both sets.
    const fn and(self, other: Self) -> Self {
        match (self, other) {
            (Self::Any, sizes) | (sizes, Self::Any) => sizes,
            (Self::Of(first, second), other) => Self::Of(
                if first != 0 && other.has(first) {
                    first
                } else {
                    0
                },
                if second != 0 && other.has(second) {
                    second
                } else {
                    0
                },
            ),
        }
    }

    /// Whether no size is left.
    const fn is_empty(self) -> bool {
        matches!(self, Self::Of(0, 0))
    }

    /// Whether some size from `least` to `most` is one of the sizes. There
    /// is none when `least` is the larger.
    fn any_within(self, least: u32, most: u32) -> bool {
        match self {
            Self::Any => least <= most,
            Self::Of(first, second) => {
                let listed = |size: u32| size != 0 && least <= size && size <= most;
                listed(first) || listed(second)
            }
        }
    }
}

/// What the differences on shared sides ask of the regions.
///
/// Only clues that take a search are kept. A difference above zero also
/// separates its two cells, which the [`Board`] sees to.
struct Differences<S> {
    /// The two cells of each clue and its difference. Open clues never tie
    /// the two together.
    clues: Vec<(usize, usize, u32)>,
    /// The cells beside a side that has a clue.
    ends: S,
}

impl<S: CellSet> Differences<S> {
    /// No clues at all, which leaves a search exactly as it was without
    /// them.
    const fn none() -> Self {
        Self {
            clues: Vec::new(),
            ends: S::EMPTY,
        }
    }

    /// Reads the difference clues of `puzzle` for a search without one size
    /// for every region, or returns nothing when one of them contradicts the
    /// other clues wherever the regions fall: no two sizes its cells could
    /// have, alone or with the numbers in marked cells, are as far apart as
    /// it asks.
    fn new(board: &Board<S>, areas: &Areas<S>, puzzle: &Puzzle) -> Option<Self> {
        let total = board.cells.count();
        // The fewest and the most cells the region of `cell` could have: its
        // class at least, and at most the cells it can reach without a cell
        // that must stay out. A number in the region settles it, if it lies
        // between the two.
        let bounds = |cell: usize| {
            let class = board.class[cell];
            let within = board.cells & !board.foes[cell] & !areas.rivals[cell];
            let room = flood(class, within, &board.link).count();
            match areas.demand(cell) {
                Some(demand) => (demand.max(class.count()), demand.min(room)),
                None => (class.count(), room),
            }
        };

        let mut differences = Self::none();
        for &(low, high, difference) in puzzle.difference_clues() {
            let (low, high, difference) =
                (usize::from(low), usize::from(high), u32::from(difference));
            let apart = (board.foes[low] | areas.rivals[low]).has(high);
            if difference == 0 && !apart {
                // One region may hold both cells, and it always does when
                // open clues tie them. Otherwise the search decides.
                if !board.class[low].has(high) {
                    differences.add(low, high, difference);
                }
                continue;
            }
            // The cells lie in two regions, which share no cell.
            let (low_bounds, high_bounds) = (bounds(low), bounds(high));
            let possible = (low_bounds.0..=low_bounds.1).any(|size| {
                Sizes::across(size, difference)
                    .any_within(high_bounds.0, high_bounds.1.min(total - size))
            });
            if !possible {
                return None;
            }
            differences.add(low, high, difference);
        }
        Some(differences)
    }

    fn add(&mut self, low: usize, high: usize, difference: u32) {
        self.clues.push((low, high, difference));
        self.ends |= S::of(low) | S::of(high);
    }
}

/// The most ways a shape can be turned: one for each quarter turn.
const TURNS: usize = 4;

/// The cells in the first row of a shape's grid, one bit per cell.
const SHAPE_FIRST_ROW: u64 = (1 << SHAPE_SIDE) - 1;

/// The regions of the required shape that the board and its edge clues allow.
///
/// A region is here when it is the shape, turned and moved, and
/// [`Board::allows`] it. Every region of every answer is one of these, and no
/// region is here twice, even when turning the shape leaves it looking the
/// same.
struct Placements<S> {
    /// The number of cells in the shape.
    size: u32,
    /// For each cell, the regions whose lowest cell it is. Each way of turning
    /// the shape gives at most one, and the entries left over are empty.
    starting_at: Vec<[S; TURNS]>,
}

impl<S: CellSet> Placements<S> {
    fn new(board: &Board<S>, grid: &Grid, shape: RegionShape) -> Self {
        let (width, height) = (usize::from(grid.width()), usize::from(grid.height()));
        let mut starting_at = vec![[S::EMPTY; TURNS]; board.class.len()];
        for (turn, outline) in turns(shape).into_iter().enumerate() {
            for top in 0..height {
                for left in 0..width {
                    if let Some(region) = laid::<S>(grid, outline, left, top)
                        && board.allows(region)
                        && let Some(lowest) = region.lowest()
                    {
                        starting_at[lowest][turn] = region;
                    }
                }
            }
        }
        Self {
            size: shape.bits().count_ones(),
            starting_at,
        }
    }

    /// Whether every cell of `free` lies in a region made of cells of `free`
    /// alone. Cells that fail this cannot be given a region at all.
    fn cover(&self, free: S) -> bool {
        let mut covered = S::EMPTY;
        for cell in indices(free) {
            for region in self.starting_at[cell] {
                if region.within(free) {
                    covered |= region;
                }
            }
        }
        covered == free
    }
}

/// The cells of a set of cells of a shape's grid, lowest first.
fn shape_cells(mut shape: u64) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if shape == 0 {
            return None;
        }
        let cell = shape.trailing_zeros() as usize;
        shape &= shape - 1;
        Some(cell)
    })
}

/// The cells of the board under a turned shape whose grid has its corner
/// `left` columns and `top` rows into the board, unless the shape would stick
/// out of the board.
fn laid<S: CellSet>(grid: &Grid, outline: u64, left: usize, top: usize) -> Option<S> {
    let side = usize::from(SHAPE_SIDE);
    let (width, height) = (usize::from(grid.width()), usize::from(grid.height()));
    shape_cells(outline).try_fold(S::EMPTY, |region, cell| {
        let (x, y) = (left + cell % side, top + cell / side);
        (x < width && y < height).then(|| region | S::of(y * width + x))
    })
}

/// What the shapes in marked cells ask of the regions, in a search without
/// one shape for every region.
///
/// The region around a marked cell is its shape, turned and moved so that
/// some cell of the shape lies on the marked one. A shape of `n` cells with
/// four different turns can be laid over a cell in at most `4n` ways, so the
/// regions are listed here once and the search only chooses among them.
struct Templates<S> {
    /// The cells that carry a shape.
    marked: S,
    /// The number of regions listed in `around`, for all the cells together.
    listed: u32,
    /// For each marked cell in ascending order, the regions that could hold
    /// it: copies of its shape over it that [`Board::allows`], that take in
    /// no cell asking for another size, and that take in no cell marked with
    /// another shape. No region is listed twice for one cell.
    around: Vec<(usize, Vec<S>)>,
}

impl<S: CellSet> Templates<S> {
    /// No shapes at all, which leaves a search exactly as it was without
    /// them.
    const fn none() -> Self {
        Self {
            marked: S::EMPTY,
            listed: 0,
            around: Vec::new(),
        }
    }

    /// Lists the regions for each shape clue of `puzzle`. `areas` holds the
    /// sizes the search works with, the sizes of these shapes among them.
    fn new(board: &Board<S>, puzzle: &Puzzle, areas: &Areas<S>) -> Self {
        let grid = puzzle.grid();
        let side = usize::from(SHAPE_SIDE);
        // Two shapes are the same to a region exactly when they turn into
        // the same outlines.
        let clues: Vec<(CellId, Vec<u64>)> = puzzle
            .shape_clues()
            .iter()
            .map(|&(cell, shape)| (cell, turns(shape)))
            .collect();

        let mut templates = Self::none();
        for (marked, outlines) in &clues {
            let (column, row) = (
                usize::from(grid.column(*marked)),
                usize::from(grid.row(*marked)),
            );
            let marked = usize::from(*marked);
            // A region that holds a cell marked with another shape would
            // have to match both.
            let others = clues
                .iter()
                .filter(|(_, other)| other != outlines)
                .fold(S::EMPTY, |others, &(other, _)| {
                    others | S::of(usize::from(other))
                });
            let barred = others | areas.rivals[marked];
            let mut regions = Vec::new();
            for &outline in outlines {
                // Each cell of the turned shape takes its turn on the marked
                // cell. Different cells move the shape to different places,
                // and different turns give different regions.
                for cell in shape_cells(outline) {
                    let corner = column
                        .checked_sub(cell % side)
                        .zip(row.checked_sub(cell / side));
                    if let Some((left, top)) = corner
                        && let Some(region) = laid::<S>(grid, outline, left, top)
                        && !region.meets(barred)
                        && board.allows(region)
                    {
                        regions.push(region);
                    }
                }
            }
            templates.marked |= S::of(marked);
            // A shape has at most 64 cells and four turns.
            templates.listed += u32::try_from(regions.len()).unwrap_or(u32::MAX);
            templates.around.push((marked, regions));
        }
        templates
    }

    /// Whether every marked cell of `free` still has a region made of cells
    /// of `free` alone.
    fn fit(&self, free: S) -> bool {
        self.around.iter().all(|(marked, regions)| {
            !free.has(*marked) || regions.iter().any(|region| region.within(free))
        })
    }

    /// Start with the marked cell that has the fewest placements left.
    /// Two forced shapes can clash even if each still fits on its own.
    /// Decide those before exploring unrelated parts of the board. The cell
    /// comes back as its place in `around`.
    fn most_constrained(&self, free: S) -> Option<usize> {
        self.around
            .iter()
            .enumerate()
            .filter(|(_, (marked, _))| free.has(*marked))
            .min_by_key(|(_, (_, regions))| {
                regions.iter().filter(|region| region.within(free)).count()
            })
            .map(|(place, _)| place)
    }
}

/// The shape after each turn its transformations allow, as cells of its own
/// grid pushed into the top left corner. A turn that looks the same as an
/// earlier one is left out. The order depends on the shape alone and not on
/// where or which way up it was drawn, so that two drawings of one shape are
/// searched alike and give the same answers.
fn turns(shape: RegionShape) -> Vec<u64> {
    let quarter_turns = match shape.transformations() {
        Transformations::Rotations => TURNS - 1,
    };
    let mut current = cornered(shape.bits());
    let mut turns = vec![current];
    for _ in 0..quarter_turns {
        current = cornered(quarter_turn(current));
        if !turns.contains(&current) {
            turns.push(current);
        }
    }
    turns.sort_unstable();
    turns
}

/// Turns a set of cells of a shape's grid a quarter turn clockwise about the
/// middle of the grid.
fn quarter_turn(shape: u64) -> u64 {
    let side = usize::from(SHAPE_SIDE);
    shape_cells(shape).fold(0, |turned, cell| {
        let (x, y) = (cell % side, cell / side);
        turned | 1 << (x * side + (side - 1 - y))
    })
}

/// Moves a set of cells of a shape's grid up and to the left as far as it
/// goes. The set has at least one cell, as every shape does.
fn cornered(shape: u64) -> u64 {
    let side = u32::from(SHAPE_SIDE);
    let raised = shape >> (shape.trailing_zeros() / side * side);
    // No row has a cell to the left of the leftmost column in use, so moving
    // that far carries nothing from one row into another.
    let columns = (0..side).fold(0, |columns, row| columns | raised >> (row * side));
    raised >> (columns & SHAPE_FIRST_ROW).trailing_zeros()
}

/// Combines one filling with one division into regions.
fn answer<S: CellSet>(puzzle: &Puzzle, filling: Filling<S>, partition: &[S]) -> Answer {
    let grid = puzzle.grid();
    let mode = puzzle.answer_mode();
    let (colors, tiles) = match filling {
        Filling::Tiles(tiles) => (Vec::new(), tiles),
        Filling::Colors(coloring) => {
            let colors = grid
                .cells()
                .filter(|_| mode.uses_colors())
                .map(|cell| {
                    let color = if coloring.yellow.has(usize::from(cell)) {
                        Color::Yellow
                    } else {
                        Color::Blue
                    };
                    (cell, color)
                })
                .collect();
            (colors, Vec::new())
        }
    };
    // The region of each cell, as its place in the partition. A cell is in
    // one region of a partition, so two cells share a region exactly when
    // their places are the same.
    let mut region_of = vec![usize::MAX; usize::from(grid.cell_count())];
    for (place, &region) in partition.iter().enumerate() {
        for cell in indices(region) {
            region_of[cell] = place;
        }
    }
    let edges = grid
        .adjacencies()
        .into_iter()
        .filter(|_| mode.uses_borders())
        .map(|(low, high)| {
            let together = region_of[usize::from(low)] == region_of[usize::from(high)];
            let state = if together {
                EdgeState::Open
            } else {
                EdgeState::Border
            };
            (low, high, state)
        })
        .collect();
    Answer {
        colors,
        edges,
        tiles,
    }
}

/// What the puzzle demands of the colors of each pair of cells, as sets of
/// cells with one bit per cell ID. A pair can be in both sets, which no
/// coloring satisfies.
struct Pairs<S> {
    /// For each cell, the cells that must have its color.
    same: Vec<S>,
    /// For each cell, the cells that must have the other color.
    different: Vec<S>,
}

impl<S: CellSet> Pairs<S> {
    fn new(puzzle: &Puzzle, board: &Board<S>) -> Self {
        // The alternating rule is a "different" relation on every shared side.
        let different = if puzzle.rules().alternate {
            board.adjacent.clone()
        } else {
            vec![S::EMPTY; board.adjacent.len()]
        };
        let mut pairs = Self {
            same: vec![S::EMPTY; board.adjacent.len()],
            different,
        };
        for &(low, high, relation) in puzzle.relations() {
            pairs.tie(
                usize::from(low),
                usize::from(high),
                relation == Relation::Different,
            );
        }
        pairs
    }

    /// Adds a tie between two cells: different colors, or the same.
    fn tie(&mut self, first: usize, second: usize, differ: bool) {
        let pairs = if differ {
            &mut self.different
        } else {
            &mut self.same
        };
        pairs[first] |= S::of(second);
        pairs[second] |= S::of(first);
    }

    /// For each cell, the cells whose color its own color settles directly.
    fn bound(&self) -> Vec<S> {
        let pairs = self.same.iter().zip(&self.different);
        pairs.map(|(&same, &different)| same | different).collect()
    }
}

/// A coloring, complete or still partial: the cells of each color.
#[derive(Clone, Copy)]
struct Coloring<S> {
    blue: S,
    yellow: S,
}

impl<S: CellSet> Coloring<S> {
    /// The coloring that colors no cell.
    const NONE: Self = Self {
        blue: S::EMPTY,
        yellow: S::EMPTY,
    };

    /// The cells that have a color.
    fn decided(&self) -> S {
        self.blue | self.yellow
    }

    /// Colors `cell` and everything whose color follows from it. Returns
    /// `false` when a cell would need both colors.
    fn paint(&mut self, cell: usize, color: Color, pairs: &Pairs<S>) -> bool {
        // The cells just asked to take each color. The search for run clues
        // comes here for every cell it settles, so they are kept as sets,
        // which take no memory of their own.
        let (mut blue, mut yellow) = match color {
            Color::Blue => (S::of(cell), S::EMPTY),
            Color::Yellow => (S::EMPTY, S::of(cell)),
        };
        loop {
            if blue.meets(yellow | self.yellow) || yellow.meets(self.blue) {
                return false;
            }
            // A cell asked for the color it has needs no second look.
            blue &= !self.blue;
            yellow &= !self.yellow;
            if (blue | yellow).is_empty() {
                return true;
            }
            self.blue |= blue;
            self.yellow |= yellow;
            let (mut same, mut other) = (S::EMPTY, S::EMPTY);
            for cell in indices(blue) {
                same |= pairs.same[cell];
                other |= pairs.different[cell];
            }
            let (next_blue, next_yellow) = (same, other);
            let (mut same, mut other) = (S::EMPTY, S::EMPTY);
            for cell in indices(yellow) {
                same |= pairs.same[cell];
                other |= pairs.different[cell];
            }
            (blue, yellow) = (next_blue | other, next_yellow | same);
        }
    }
}

/// The most places a line can have: a row or a column of the largest board.
const MAX_PLACES: usize = MAX_SIDE as usize;

/// The most states a [`Machine`] can have. A clue that fits a line of `n`
/// places has runs and gaps between them of at most `n` places together, and
/// its machine has one state more than that for the start and one for the
/// gap after the last run.
const MAX_STATES: usize = MAX_PLACES + 2;

/// The most layouts a line lists one by one. A line of up to
/// [`LEGACY_MAX_SIDE`] places never has more than 21, so every line of a
/// board the older documents can describe is listed, as it always was. A
/// longer line can have tens of thousands, and reads them off its
/// [`Machine`] instead.
const MAX_LISTED_LAYOUTS: u32 = 64;

/// One row or column that has a run clue.
struct Line {
    /// The cell at each place along the line, holes included.
    cells: Vec<usize>,
    /// The places that are cells, and not holes, one bit per place.
    open: u32,
    /// The ways of laying the clue's runs along the line.
    layouts: Layouts,
}

/// The ways of laying a clue's runs along its line, kept in whichever form
/// answers [`Line::fit`] faster. Both forms give the same answers.
enum Layouts {
    /// Every layout, each as the set of places that take ink. No two are the
    /// same.
    Listed(Vec<u32>),
    /// Too many layouts to list, read off the machine of the clue.
    Read(Machine),
}

/// What the layouts of a line that agree with a partial coloring have in
/// common.
#[derive(Debug, PartialEq, Eq)]
struct Fit {
    /// The number of layouts that agree.
    count: u32,
    /// The places that take ink in at least one of them.
    some: u32,
    /// The places that take ink in every one of them. It means nothing when
    /// no layout agrees.
    every: u32,
}

/// The machine that reads a line against its run clue, one place at a time.
///
/// State 0 is the start, before any run. Each run then has one state for
/// every cell of it read so far, the last of which means the run is complete,
/// followed by one state for the gap after the run. A place without ink,
/// background or hole alike, is read as a blank. Reading ink leads from a
/// state to the next one, and so does the blank that ends a complete run; a
/// blank in a gap changes nothing. The states of a machine are therefore in
/// the order a line passes through them, and a line that holds the runs of
/// the clue passes through them in exactly one way.
struct Machine {
    /// The number of states.
    states: usize,
    /// The states that can read ink: the gap before a run, and a run that is
    /// not complete yet. One bit per state.
    inked: u64,
    /// The states a blank leaves as they are: the start and the gaps.
    gaps: u64,
    /// The states a blank leads on from: the complete runs.
    complete: u64,
    /// The states in which the whole clue has been read.
    accepting: u64,
}

impl Machine {
    /// Builds the machine for a clue that could fit a line of `length`
    /// places if no place were a hole, or nothing for a clue too long for
    /// that, which no line of that length holds.
    fn new(clue: &[u8], length: usize) -> Option<Self> {
        let ink: usize = clue.iter().map(|&run| usize::from(run)).sum();
        if ink + clue.len().saturating_sub(1) > length {
            return None;
        }
        let mut machine = Self {
            states: 1,
            inked: 0,
            gaps: 1,
            complete: 0,
            accepting: 1,
        };
        // The gap before the run to come.
        let mut gap = 0;
        for &run in clue {
            let end = gap + usize::from(run);
            // The gap and every cell of the run but the last read ink.
            machine.inked |= ((1 << end) - 1) & !((1 << gap) - 1);
            machine.complete |= 1 << end;
            gap = end + 1;
            machine.gaps |= 1 << gap;
            machine.accepting = 1 << end | 1 << gap;
        }
        machine.states = gap + 1;
        Some(machine)
    }

    /// Where the machine can be after reading one more place from any of
    /// `states`, when the place can be read as ink, as a blank, or as both.
    const fn step(&self, states: u64, ink: bool, blank: bool) -> u64 {
        let mut next = 0;
        if ink {
            next |= (states & self.inked) << 1;
        }
        if blank {
            next |= states & self.gaps | (states & self.complete) << 1;
        }
        next
    }

    /// The states from which reading one more place can lead into `states`,
    /// when the place can be read as ink, as a blank, or as both.
    const fn step_back(&self, states: u64, ink: bool, blank: bool) -> u64 {
        let mut before = 0;
        if ink {
            before |= states >> 1 & self.inked;
        }
        if blank {
            before |= states & self.gaps | states >> 1 & self.complete;
        }
        before
    }

    /// Compares the layouts with the places already known to be ink and
    /// background, on a line of `length` places of which `open` are cells.
    fn fit(&self, length: usize, open: u32, ink: u32, background: u32) -> Fit {
        // What each place can be read as. A hole is a blank and nothing else.
        let can_ink = open & !background;
        let can_blank = !ink;
        let reads_ink = |place: usize| can_ink >> place & 1 == 1;
        let reads_blank = |place: usize| can_blank >> place & 1 == 1;
        let mut fit = Fit {
            count: 0,
            some: 0,
            every: 0,
        };

        // The states the machine can be in before each place and after the
        // last, and those of them from which the rest of the line can still
        // complete the clue.
        let mut open_states = [0_u64; MAX_PLACES + 1];
        open_states[0] = 1;
        for place in 0..length {
            open_states[place + 1] =
                self.step(open_states[place], reads_ink(place), reads_blank(place));
        }
        open_states[length] &= self.accepting;
        for place in (0..length).rev() {
            let live = self.step_back(open_states[place + 1], reads_ink(place), reads_blank(place));
            open_states[place] &= live;
        }
        if open_states[0] == 0 {
            return fit;
        }

        // A layout uses a place as ink or as a blank when the machine can be
        // there in a state that goes on to the end that way.
        for place in 0..length {
            let (here, next) = (open_states[place], open_states[place + 1]);
            let inked = reads_ink(place) && self.step(here, true, false) & next != 0;
            let blank = reads_blank(place) && self.step(here, false, true) & next != 0;
            if inked {
                fit.some |= 1 << place;
                if !blank {
                    fit.every |= 1 << place;
                }
            }
        }
        // Layouts that agree everywhere are one layout.
        if fit.some == fit.every {
            fit.count = 1;
            return fit;
        }

        // The number of ways of reading the places so far that leave the
        // machine in each state and can still complete the clue. No line has
        // more than 2^25 readings, so the numbers never overflow. A reading
        // moves on by one state or stays, so the states are taken from the
        // last down and each number is moved before it is overwritten.
        let mut ways = [0_u32; MAX_STATES + 1];
        ways[0] = 1;
        for place in 0..length {
            let next = open_states[place + 1];
            let (by_ink, by_blank) = (reads_ink(place), reads_blank(place));
            let mut here = open_states[place];
            while here != 0 {
                let state = 63 - here.leading_zeros() as usize;
                here &= !(1 << state);
                let found = std::mem::take(&mut ways[state]);
                let on = 1_u64 << state;
                let moves = (by_ink && self.inked & on != 0 || by_blank && self.complete & on != 0)
                    && next >> (state + 1) & 1 == 1;
                if moves {
                    ways[state + 1] += found;
                }
                if by_blank && self.gaps & on != 0 && next & on != 0 {
                    ways[state] = found;
                }
            }
        }
        fit.count = ways[..self.states].iter().sum();
        fit
    }
}

impl Line {
    /// The line through `cells`, which are its places in order.
    fn new(grid: &Grid, cells: impl Iterator<Item = CellId>, clue: &[u8]) -> Self {
        let mut open = 0;
        let cells: Vec<usize> = cells
            .enumerate()
            .map(|(place, cell)| {
                if grid.is_active(cell) {
                    open |= 1 << place;
                }
                usize::from(cell)
            })
            .collect();
        let length = cells.len();
        // A clue too long for its line has no layout at all.
        let layouts = match Machine::new(clue, length) {
            None => Layouts::Listed(Vec::new()),
            Some(machine) => {
                let count = machine.fit(length, open, 0, 0).count;
                if count <= MAX_LISTED_LAYOUTS {
                    let mut listed = Vec::new();
                    if count != 0 {
                        lay(clue, 0, open, length, 0, &mut listed);
                    }
                    Layouts::Listed(listed)
                } else {
                    Layouts::Read(machine)
                }
            }
        };
        Self {
            cells,
            open,
            layouts,
        }
    }

    /// Compares the layouts with the places already known to be ink and
    /// background.
    fn fit(&self, ink: u32, background: u32) -> Fit {
        match &self.layouts {
            Layouts::Read(machine) => machine.fit(self.cells.len(), self.open, ink, background),
            Layouts::Listed(layouts) => {
                let mut fit = Fit {
                    count: 0,
                    some: 0,
                    every: u32::MAX,
                };
                for &layout in layouts {
                    if layout & background == 0 && layout & ink == ink {
                        fit.count += 1;
                        fit.some |= layout;
                        fit.every &= layout;
                    }
                }
                fit
            }
        }
    }
}

/// Lays `runs` in order on places of `open` from `from` on, among the first
/// `length` places of a line, in every way that keeps them apart, and adds
/// each result to `found` together with the places already `laid`.
///
/// Runs that follow one another need a place between them that takes no ink.
/// A hole is such a place, and so is a background cell. A run is tried only
/// where the runs after it still have room behind it, so a clue with one
/// layout on a long line is not laid in every way that falls short.
fn lay(runs: &[u8], from: usize, open: u32, length: usize, laid: u32, found: &mut Vec<u32>) {
    let Some((&run, rest)) = runs.split_first() else {
        found.push(laid);
        return;
    };
    let run = usize::from(run);
    // The places this run and the runs after it take up at least, with a
    // place between each two. The clue fits the line, as the caller checks,
    // so a run is at most 25 cells long and no shift here loses a cell.
    let needed = run
        + rest
            .iter()
            .map(|&next| usize::from(next) + 1)
            .sum::<usize>();
    let cells = (1_u32 << run) - 1;
    for start in from..=length.saturating_sub(needed) {
        let placed = cells << start;
        if start + needed <= length && placed & !open == 0 {
            lay(rest, start + run + 1, open, length, laid | placed, found);
        }
    }
}

/// Rows, columns and any path through the entire board must agree on the
/// number of blue cells. A single mistyped clue can otherwise cost the
/// entire search budget even when the totals prove the contradiction.
fn totals_can_agree<S: CellSet>(
    grid: &Grid,
    runs: Option<&Runs>,
    tallies: &Tallies<S>,
    active: S,
) -> bool {
    let (width, height) = (grid.width(), grid.height());
    let yellow_ink = runs.is_some_and(|r| r.ink() == Color::Yellow);
    let bounds = |cells: S, clue: Option<&[u8]>| {
        let size = cells.count();
        let mut blue = tallies.blue_total(cells);
        if let Some(lengths) = clue {
            let ink = lengths.iter().map(|&n| u32::from(n)).sum();
            let total = if yellow_ink {
                size.checked_sub(ink)?
            } else {
                ink
            };
            if total > size || blue.is_some_and(|n| n != total) {
                return None;
            }
            blue = Some(total);
        }
        Some(blue.map_or((0, size), |n| (n, n)))
    };
    let sum = |(low, high): (u32, u32), line: Option<(u32, u32)>| {
        line.map(|(min, max)| (low + min, high + max))
    };
    let set = |cells: &mut dyn Iterator<Item = CellId>| {
        cells.fold(S::EMPTY, |mask, cell| mask | S::of(usize::from(cell)))
    };
    let mut rows = (0..height).map(|row| {
        let cells = set(&mut grid.row_cells(row));
        bounds(cells & active, runs.and_then(|r| r.row(row)))
    });
    let mut columns = (0..width).map(|col| {
        let cells = set(&mut grid.column_cells(col));
        bounds(cells & active, runs.and_then(|r| r.column(col)))
    });
    let Some((r_min, r_max)) = rows.try_fold((0, 0), sum) else {
        return false;
    };
    let Some((c_min, c_max)) = columns.try_fold((0, 0), sum) else {
        return false;
    };
    let least = r_min.max(c_min);
    let most = r_max.min(c_max);
    least <= most
        && tallies
            .blue_total(active)
            .is_none_or(|n| (least..=most).contains(&n))
}

/// A place on a line with a run clue.
#[derive(Clone, Copy)]
struct Crossing {
    /// Which of the lines with a clue it is.
    line: usize,
    /// The place along that line, as a set of one place.
    place: u32,
}

/// The lines with a run clue, the tallies of count clues, and the clauses of
/// path conditions that newly colored cells have touched, and that are still
/// to be looked at.
#[derive(Clone, Copy, Default)]
struct Pending {
    /// One bit per line. The largest board has 50.
    lines: u64,
    tallies: TallySet,
    clauses: ClauseSet,
}

/// What a partial coloring means to one line that has a run clue.
#[derive(Clone, Copy)]
pub(super) struct Known {
    /// The places known to take ink, one bit per place.
    ink: u32,
    /// The places known to be background.
    background: u32,
    /// The number of the line's layouts that agreed with the coloring when
    /// the line was last looked at.
    choices: u32,
}

impl Known {
    /// A line no cell of which has a color, before its first look.
    pub(super) const NOTHING: Self = Self {
        ink: 0,
        background: 0,
        choices: 0,
    };
}

/// A coloring of some of the cells, with what it means to each line that has
/// a run clue.
#[derive(Clone, Copy)]
struct Partial<S: CellSet> {
    colors: Coloring<S>,
    /// One entry for each line with a clue, in the order of the lines.
    lines: S::Lines,
}

/// The valid colorings of a puzzle, found a few at a time.
///
/// The alternating rule and the relations each tie the colors of two cells, so
/// one cell's color settles every cell tied to it, directly or through others.
/// Each such group of cells has no coloring when its ties or clues contradict
/// one another, one when a clue fixes it, and two mirror images otherwise. A
/// cell tied to nothing is a group of its own. Without run clues this settles
/// the colorings at once, and no search is needed.
///
/// A run clue allows its line only the layouts of its runs. Whatever all the
/// layouts still open to a line agree on is colored at once, together with
/// the cells tied to it, and that can close layouts of the lines it crosses.
/// When nothing more follows and some line still has several layouts open, the
/// search tries both colors on one of the cells they disagree on. Each such
/// choice takes one node from the budget. Following a choice through takes
/// none on a board of at most 8 by 8, and one for each look at a line on a
/// larger board, as [`CellSet::LINE_NODES`] explains.
///
/// A count clue is followed in the same way: whatever it settles is colored
/// at once, and where the count clues still leave a choice once every line
/// has its layout, the search tries both colors on a cell one of them
/// depends on, for a node each. Without count clues none of this happens,
/// and the search is what it was before they existed.
///
/// A path condition that needs every step to come out one way only adds ties
/// between cells. One that needs some step to is followed like a count clue:
/// its last open step is colored at once, and while no step of it holds the
/// search tries both colors on one of its cells, for a node each. Without
/// such conditions none of this happens either.
struct Colorings<S: CellSet> {
    /// The cells an answer colors: every cell of the board, or none at all
    /// when the puzzle's answers have no colors.
    cells: S,
    pairs: Pairs<S>,
    /// The color the run clues count. It means nothing without any.
    ink: Color,
    /// The rows and columns that have a run clue.
    lines: Vec<Line>,
    /// For each cell, its places on the row and on the column it lies on,
    /// where they have a clue.
    crossings: Vec<[Option<Crossing>; 2]>,
    /// What the count clues ask.
    tallies: Tallies<S>,
    /// What the path conditions ask beyond the ties they add to `pairs`.
    clauses: Clauses,
    /// Partial colorings still to look into. Everything that follows from
    /// each has been colored, no two of them share a coloring, and none of
    /// them shares one with a coloring already handed out.
    pending: Vec<Partial<S>>,
}

impl<S: CellSet> Colorings<S> {
    fn new(puzzle: &Puzzle, board: &Board<S>) -> Self {
        let grid = puzzle.grid();
        let (width, height) = (grid.width(), grid.height());
        let runs = puzzle.rules().runs.as_ref();
        let mut lines = Vec::new();
        if let Some(runs) = runs {
            for row in 0..height {
                if let Some(clue) = runs.row(row) {
                    lines.push(Line::new(grid, grid.row_cells(row), clue));
                }
            }
            for column in 0..width {
                if let Some(clue) = runs.column(column) {
                    lines.push(Line::new(grid, grid.column_cells(column), clue));
                }
            }
        }
        let count = board.adjacent.len();
        let mut crossings = vec![[None; 2]; count];
        for (index, line) in lines.iter().enumerate() {
            for (place, &cell) in line.cells.iter().enumerate() {
                if line.open >> place & 1 == 0 {
                    continue;
                }
                // A cell lies on one row and one column, so it has room for
                // both.
                let crossing = Crossing {
                    line: index,
                    place: 1 << place,
                };
                let places = &mut crossings[cell];
                places[usize::from(places[0].is_some())] = Some(crossing);
            }
        }

        // The path conditions come first: they add ties between cells, which
        // the count clues then read. Conditions that contradict one another
        // or the ties outright leave no coloring to look into, and neither do
        // count clues that do.
        let mut pairs = Pairs::new(puzzle, board);
        let clauses = Clauses::new(puzzle, &mut pairs);
        let tallies = Tallies::new(puzzle, &pairs);
        let possible = clauses.is_some() && tallies.is_some();
        let mut colorings = Self {
            // With no cell to color, the one coloring is the empty one.
            cells: if puzzle.answer_mode().uses_colors() {
                board.cells
            } else {
                S::EMPTY
            },
            pairs,
            ink: runs.map_or(Color::Blue, Runs::ink),
            lines,
            crossings,
            tallies: tallies.unwrap_or_else(|| Tallies::none(count)),
            clauses: clauses.unwrap_or_else(|| Clauses::none(count)),
            pending: Vec::new(),
        };
        if possible {
            colorings.pending.extend(colorings.start(puzzle));
        }
        colorings
    }

    /// The colors the puzzle gives with everything that follows from them, or
    /// nothing when the clues, the ties between cells, the run clues, the
    /// count clues, and the path conditions already contradict one another.
    fn start(&self, puzzle: &Puzzle) -> Option<Partial<S>> {
        let runs = puzzle.rules().runs.as_ref();
        if (runs.is_some() || !puzzle.counts().is_empty())
            && !totals_can_agree(puzzle.grid(), runs, &self.tallies, self.cells)
        {
            return None;
        }

        let mut given = Partial {
            colors: Coloring::NONE,
            lines: S::NO_LINES,
        };
        // Every line, every tally, and every clause is looked at once, clue
        // or no clue on its cells.
        let mut pending = Pending {
            lines: (1 << self.lines.len()) - 1,
            tallies: self.tallies.all(),
            clauses: self.clauses.all(),
        };
        for &(cell, color) in puzzle.color_clues() {
            if !self.assign(&mut given, usize::from(cell), color, &mut pending) {
                return None;
            }
        }

        // Painting a cell visits every tie of its whole group, so a group that
        // contradicts itself is found here whether or not a clue reaches it,
        // and before any search for the run clues begins.
        let mut trial = given.colors;
        for cell in indices(self.cells) {
            if !trial.decided().has(cell) && !trial.paint(cell, Color::Blue, &self.pairs) {
                return None;
            }
        }

        // Nothing has been chosen yet, so this takes no node.
        let followed = self.settle(&mut given, pending, &mut Budget::unbounded());
        (followed == Followed::Through).then_some(given)
    }

    /// Whether every coloring has been handed out or ruled out.
    fn finished(&self) -> bool {
        self.pending.is_empty()
    }

    /// Looks for colorings not handed out before: one, and a second when it
    /// takes no further search. Nothing comes back when there is no other
    /// coloring, which [`finished`](Self::finished) then confirms, or when
    /// `budget` runs out first.
    fn next(&mut self, budget: &mut Budget) -> Option<(Coloring<S>, Option<Coloring<S>>)> {
        while let Some(state) = self.pending.pop() {
            let Some((cell, first)) = self.open_cell(&state) else {
                match self.complete(state.colors) {
                    Some(found) => return Some(found),
                    None => continue,
                }
            };
            if !budget.spend() {
                self.pending.push(state);
                return None;
            }
            // The two choices share no coloring, since they differ on this
            // cell. The one pushed last is looked into first.
            let mark = self.pending.len();
            for color in [first.opposite(), first] {
                let mut choice = state;
                let mut pending = Pending::default();
                if !self.assign(&mut choice, cell, color, &mut pending) {
                    continue;
                }
                match self.settle(&mut choice, pending, budget) {
                    Followed::Through => self.pending.push(choice),
                    Followed::Refuted => {}
                    Followed::CutShort => {
                        // Both colors are followed through or neither is, so
                        // that a search cut short leaves nothing half looked
                        // into.
                        self.pending.truncate(mark);
                        self.pending.push(state);
                        return None;
                    }
                }
            }
        }
        None
    }

    /// The cells of a coloring that are ink and that are background.
    fn roles(&self, colors: &Coloring<S>) -> (S, S) {
        match self.ink {
            Color::Blue => (colors.blue, colors.yellow),
            Color::Yellow => (colors.yellow, colors.blue),
        }
    }

    /// Colors `cell` and everything whose color follows from it through the
    /// ties between cells, notes the newly colored cells on their lines, and
    /// marks those lines, the tallies that count the cells, and the clauses
    /// with a step at them in `pending`.
    /// Returns `false` when a cell would need both colors.
    fn assign(
        &self,
        state: &mut Partial<S>,
        cell: usize,
        color: Color,
        pending: &mut Pending,
    ) -> bool {
        let (old_ink, old_background) = self.roles(&state.colors);
        if !state.colors.paint(cell, color, &self.pairs) {
            return false;
        }
        let (ink, background) = self.roles(&state.colors);
        let lines = state.lines.as_mut();
        for (cells, inked) in [
            (ink & !old_ink, true),
            (background & !old_background, false),
        ] {
            for cell in indices(cells) {
                for crossing in self.crossings[cell].iter().flatten() {
                    let known = &mut lines[crossing.line];
                    if inked {
                        known.ink |= crossing.place;
                    } else {
                        known.background |= crossing.place;
                    }
                    pending.lines |= 1 << crossing.line;
                }
                pending.tallies |= self.tallies.counting(cell);
                pending.clauses |= self.clauses.touching(cell);
            }
        }
        true
    }

    /// Colors every cell that the remaining layouts of a pending line agree
    /// on and every cell a pending tally or clause settles, and goes on with
    /// the lines, tallies, and clauses this touches until nothing more
    /// follows. The choice is refuted when a line is left without a layout,
    /// a tally cannot reach its number, every step of a clause has failed,
    /// or a cell would need both colors.
    fn settle(
        &self,
        state: &mut Partial<S>,
        mut pending: Pending,
        budget: &mut Budget,
    ) -> Followed {
        loop {
            match self.settle_lines(state, &mut pending, budget) {
                Followed::Through => {}
                ended => return ended,
            }
            let settled = if pending.clauses != 0 {
                let index = pending.clauses.trailing_zeros() as usize;
                pending.clauses &= pending.clauses - 1;
                self.clauses.follow(index, &state.colors)
            } else if pending.tallies != 0 {
                let index = pending.tallies.trailing_zeros() as usize;
                pending.tallies &= pending.tallies - 1;
                self.tallies.follow(index, &state.colors)
            } else {
                return Followed::Through;
            };
            let Some((blue, yellow)) = settled else {
                return Followed::Refuted;
            };
            // Coloring these cells marks the tally or clause again, so it is
            // looked at once more with nothing left to settle before it is
            // put down.
            for (leads, color) in [(blue, Color::Blue), (yellow, Color::Yellow)] {
                for cell in indices(leads) {
                    if !self.assign(state, cell, color, &mut pending) {
                        return Followed::Refuted;
                    }
                }
            }
        }
    }

    /// Colors every cell that the remaining layouts of a pending line agree
    /// on, and goes on with the lines this touches until none is pending.
    /// The choice is refuted when a line is left without a layout or a cell
    /// would need both colors. Each look at a line takes what a look costs
    /// on a board of this size from `budget`.
    fn settle_lines(
        &self,
        state: &mut Partial<S>,
        pending: &mut Pending,
        budget: &mut Budget,
    ) -> Followed {
        while pending.lines != 0 {
            let index = pending.lines.trailing_zeros() as usize;
            pending.lines &= pending.lines - 1;
            if !budget.spend_all(S::LINE_NODES) {
                return Followed::CutShort;
            }
            let line = &self.lines[index];
            let Known {
                ink, background, ..
            } = state.lines.as_ref()[index];
            let fit = line.fit(ink, background);
            if fit.count == 0 {
                return Followed::Refuted;
            }
            state.lines.as_mut()[index].choices = fit.count;
            // Every open layout holds the ink known so far and none of the
            // background, so these are the places all of them agree on.
            let (inked, blank) = (fit.every, line.open & !fit.some);
            for (places, color) in [
                (inked & !ink, self.ink),
                (blank & !background, self.ink.opposite()),
            ] {
                for place in places_of(places) {
                    if !self.assign(state, line.cells[place], color, pending) {
                        return Followed::Refuted;
                    }
                }
            }
            // Coloring what the open layouts agree on closes none of them, so
            // the line needs no second look, unless the ties between cells
            // colored more of it than that.
            let known = state.lines.as_ref()[index];
            if known.ink == inked && known.background == blank {
                pending.lines &= !(1 << index);
            }
        }
        Followed::Through
    }

    /// A cell whose color the clues still leave open: one a line with a run
    /// clue has yet to settle, or else one a path condition still depends
    /// on, or else one a count clue does, with the color to look into
    /// first: ink, unless another color meets a path condition at once.
    /// Nothing comes back when every such clue is satisfied whatever colors
    /// the cells without one take.
    fn open_cell(&self, state: &Partial<S>) -> Option<(usize, Color)> {
        let first = |cell| (cell, self.ink);
        self.open_line_cell(state).map(first).or_else(|| {
            let clause = self.clauses.open_cell(&state.colors);
            clause
                .map(|(cell, color)| (cell, color.unwrap_or(self.ink)))
                .or_else(|| self.tallies.open_cell(&state.colors).map(first))
        })
    }

    /// A cell on which the layouts still open to some line disagree, taken
    /// from the line with the fewest open, or nothing when every line with a
    /// clue has its one layout. The partial coloring has been settled, so
    /// every count of open layouts is current and the cell has no color yet.
    fn open_line_cell(&self, state: &Partial<S>) -> Option<usize> {
        let known = &state.lines.as_ref()[..self.lines.len()];
        let (index, known) = known
            .iter()
            .enumerate()
            .filter(|(_, known)| known.choices > 1)
            .min_by_key(|(_, known)| known.choices)?;
        let line = &self.lines[index];
        let fit = line.fit(known.ink, known.background);
        let place = (fit.some & !fit.every).trailing_zeros() as usize;
        Some(line.cells[place])
    }

    /// Completes a partial coloring that leaves no line, no count clue, and
    /// no path condition a choice: one coloring, and a second when the first
    /// is not the only one. The cells still without a color lie on no line
    /// with a clue, every count clue that counts some of them has its number
    /// whichever colors they take, and every path condition with a step at
    /// some of them is met by a step between cells that have a color.
    fn complete(&self, state: Coloring<S>) -> Option<(Coloring<S>, Option<Coloring<S>>)> {
        let undecided = self.cells & !state.decided();
        let mut first = state;
        for cell in indices(undecided) {
            if !first.decided().has(cell) && !first.paint(cell, Color::Blue, &self.pairs) {
                return None;
            }
        }

        // Any cell left undecided can take the other color, along with the
        // cells whose colors follow from it. None of those had a color either,
        // or the undecided cell would have had one as well.
        let second = undecided.lowest().map(|free| {
            let group = flood(S::of(free), self.cells, &self.pairs.bound());
            Coloring {
                blue: (first.blue & !group) | (first.yellow & group),
                yellow: (first.yellow & !group) | (first.blue & group),
            }
        });
        Some((first, second))
    }
}

/// The places of a set of places of a line, lowest first.
fn places_of(mut places: u32) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if places == 0 {
            return None;
        }
        let place = places.trailing_zeros() as usize;
        places &= places - 1;
        Some(place)
    })
}

/// A region that is still growing, one cell of its rim at a time.
#[derive(Clone, Copy)]
struct Growth<S> {
    /// The cells without a region when the region began.
    free: S,
    /// The cells the region has taken so far.
    region: S,
    /// The cells that cannot join the region, because a border clue
    /// separates them from it or because they are marked with a number other
    /// than the region's.
    foes: S,
    /// The cells the region's members link to.
    reach: S,
    /// The cells of the rim the search has decided to leave out.
    barred: S,
    /// The number of the region's marked cells, when it has any.
    marked: Option<u32>,
}

/// One open choice of the search for regions: what is still to be tried once
/// everything above it in the list has been.
///
/// The choices are nested as calls would be, each begun inside the one
/// before, and kept in a list so that their depth, which can reach a few
/// times the number of cells, costs no call stack.
enum Step<S> {
    /// Divide these cells into regions in every possible way.
    Divide(S),
    /// Go on trying the regions around the marked cell at place `clue` of
    /// [`Templates::around`], from the region at `next`.
    Lay { free: S, clue: usize, next: usize },
    /// Go on trying the regions of the required shape whose lowest cell is
    /// `lowest`, from the way of turning the shape at `next`.
    Turn { free: S, lowest: usize, next: usize },
    /// Try every region that contains the growing one and none of the cells
    /// it has barred.
    Grow(Growth<S>),
    /// Go on deciding the cells on the rim of a growing region that has
    /// `count` cells, must reach `size` when it has one to reach, and is left
    /// `sizes` by the difference clues.
    Rim {
        growth: Growth<S>,
        size: Option<u32>,
        count: u32,
        sizes: Sizes,
    },
    /// Take back the region placed last, with the sizes it narrowed from
    /// place `narrowed` of [`Search::narrowed`] on.
    Unplace { narrowed: usize },
}

/// A depth-first search over divisions of the board into regions.
///
/// Each step takes one cell not yet in a region and tries every region that
/// could contain it. Since that cell belongs to exactly one region of any
/// division, every division is reached along exactly one path and no two
/// results are the same. Starting at a cell marked with a shape leaves only
/// the ways of laying that shape over it, and starting at a difference clue
/// lets us settle it before spending the budget dividing unrelated cells.
struct Search<'a, S> {
    board: &'a Board<S>,
    /// The number of cells every region must have, when the puzzle sets one.
    size: Option<u32>,
    /// What the numbers in marked cells ask. These are empty when `size` is
    /// set, since every number then agrees with it.
    areas: &'a Areas<S>,
    /// What the differences on shared sides ask. These are empty when `size`
    /// is set, since regions of one size differ by nothing.
    differences: &'a Differences<S>,
    /// What the shapes in marked cells ask. These are empty when the puzzle
    /// requires a shape, since every marked shape then agrees with it.
    templates: &'a Templates<S>,
    /// For each cell still without a region, the sizes its region may have
    /// as far as the regions chosen so far settle them through difference
    /// clues. A finished region leaves the region across each of its marked
    /// sides at most two sizes.
    allowed: Vec<Sizes>,
    /// The entries of `allowed` changed on the current path, each with the
    /// sizes it held before, latest last, so that leaving a region restores
    /// them.
    narrowed: Vec<(usize, Sizes)>,
    /// The regions to choose from when the puzzle requires a shape.
    shape: Option<&'a Placements<S>>,
    wanted: usize,
    budget: &'a mut Budget,
    exhausted: bool,
    /// The cells the look-aheads have walked over since the budget last
    /// paid for them. Only a large board keeps count, as
    /// [`CellSet::WALK_PER_NODE`] explains.
    walked: Cell<u64>,
    /// The regions chosen so far on the current path.
    regions: Vec<S>,
    found: Vec<Vec<S>>,
}

impl<S: CellSet> Search<'_, S> {
    fn finished(&self) -> bool {
        self.exhausted || self.found.len() >= self.wanted
    }

    /// Takes one node from the budget, or records that none is left.
    fn spend(&mut self) -> bool {
        if !self.budget.spend() {
            self.exhausted = true;
            return false;
        }
        true
    }

    /// Notes that a look-ahead walked over `cells` cells, or over as many
    /// regions it compared with the free cells.
    fn walk(&self, cells: u32) {
        if S::WALK_PER_NODE != 0 {
            self.walked.set(self.walked.get() + u64::from(cells));
        }
    }

    /// Pays for the cells walked over since the last payment, and records
    /// that the budget has run out when it cannot. What does not yet amount
    /// to a node is carried over.
    fn pay(&mut self) {
        if S::WALK_PER_NODE == 0 {
            return;
        }
        let walked = self.walked.get();
        self.walked.set(walked % S::WALK_PER_NODE);
        if !self.budget.spend_or_drain(walked / S::WALK_PER_NODE) {
            self.exhausted = true;
        }
    }

    /// Every free cell of `within` that the cells of `start` reach through
    /// sides that are not borders, as a look-ahead of the search.
    fn reach(&self, start: S, within: S) -> S {
        let reached = flood(start, within, &self.board.link);
        self.walk(reached.count());
        reached
    }

    /// Whether `free` could still be divided into regions of the required
    /// size and shape: every cell must have a region of the shape to lie in,
    /// each group of cells that can reach one another must hold a whole
    /// number of regions, every cell marked with a shape must still have
    /// room for it, every marked cell must still reach as many cells as its
    /// number asks for, and every cell across a marked side from a finished
    /// region must still be able to have a size that region left it.
    fn can_divide(&self, free: S) -> bool {
        if let Some(shape) = self.shape {
            self.walk(free.count());
            if !shape.cover(free) {
                return false;
            }
        }
        // A cell marked with a shape may lie far from the regions chosen so
        // far. Looking ahead here notices at once when they have taken the
        // room every copy of its shape needs.
        if free.meets(self.templates.marked) {
            self.walk(self.templates.listed);
            if !self.templates.fit(free) {
                return false;
            }
        }
        // A marked cell far from the cells the search fills first is reached
        // late. Looking ahead here keeps the search from dividing everything
        // before it in every way, only to find each time that it has been
        // left too little room.
        let mut marked = free & self.areas.marked;
        if !marked.is_empty() && self.areas.minimum_cells(marked) > free.count() {
            return false;
        }
        while let Some(cell) = marked.lowest() {
            let within = free & !self.board.foes[cell] & !self.areas.rivals[cell];
            let class = self.board.class[cell];
            if self.reach(class, within).count() < self.areas.demand[cell] {
                return false;
            }
            // The cells tied to this one have the same room.
            marked &= !class;
        }
        let ends = free & self.differences.ends;
        self.walk(ends.count());
        for cell in indices(ends) {
            let sizes = self.allowed[cell];
            if sizes == Sizes::Any {
                continue;
            }
            // A number here has been found to have room above.
            let possible = if let Some(demand) = self.areas.demand(cell) {
                sizes.has(demand)
            } else {
                let class = self.board.class[cell];
                let within = free & !self.board.foes[cell] & !self.areas.rivals[cell];
                let room = self.reach(class, within).count();
                sizes.any_within(class.count(), room)
            };
            if !possible {
                return false;
            }
        }
        let Some(size) = self.size else {
            return true;
        };
        let mut unvisited = free;
        while let Some(lowest) = unvisited.lowest() {
            let group = self.reach(S::of(lowest), free);
            if !group.count().is_multiple_of(size) {
                return false;
            }
            unvisited &= !group;
        }
        true
    }

    /// Divides the cells of `free` into regions in every possible way, until
    /// the search has what it wants or the budget runs out.
    ///
    /// Each kind of [`Step`] is one place a search written as calls would
    /// return to. Once the search is finished nothing more is tried, so the
    /// steps still open are dropped where they stand.
    fn divide(&mut self, free: S) {
        let mut open = vec![Step::Divide(free)];
        while let Some(step) = open.pop() {
            self.pay();
            if self.finished() {
                return;
            }
            match step {
                Step::Divide(free) => self.begin(free, &mut open),
                Step::Lay { free, clue, next } => self.lay(free, clue, next, &mut open),
                Step::Turn { free, lowest, next } => self.turn(free, lowest, next, &mut open),
                Step::Grow(growth) => self.grow(growth, &mut open),
                Step::Rim {
                    growth,
                    size,
                    count,
                    sizes,
                } => self.rim(growth, size, count, sizes, &mut open),
                Step::Unplace { narrowed } => {
                    self.regions.pop();
                    self.restore(narrowed);
                }
            }
        }
    }

    /// Takes the first step of dividing `free`: a division is found when no
    /// cell is left, and otherwise one cell is chosen to be given its region
    /// next.
    fn begin(&mut self, free: S, open: &mut Vec<Step<S>>) {
        let Some(lowest) = free.lowest() else {
            self.found.push(self.regions.clone());
            return;
        };
        if !self.spend() {
            return;
        }
        if self.shape.is_some() {
            // Regions of one shape have no differences to settle, so every
            // cell below the lowest free one is taken. That cell is then the
            // lowest of its region, which leaves one region to try for each
            // way of turning the shape.
            open.push(Step::Turn {
                free,
                lowest,
                next: 0,
            });
            return;
        }
        // A cell marked with a shape comes before any other, so that no
        // region grows cell by cell toward a shape it cannot know yet. The
        // cell lies in exactly one region, as any cell does, and its regions
        // are all different, so no division is found twice.
        if free.meets(self.templates.marked) {
            self.walk(self.templates.listed);
        }
        if let Some(clue) = self.templates.most_constrained(free) {
            open.push(Step::Lay {
                free,
                clue,
                next: 0,
            });
            return;
        }
        // Prefer a known size, then an end with at most two sizes left by a
        // finished region. Ties go to the lowest cell.
        let ends = free & self.differences.ends;
        self.walk(ends.count());
        let seed = indices(ends)
            .min_by_key(|&cell| {
                (
                    self.areas.demand(cell).is_none(),
                    self.allowed[cell] == Sizes::Any,
                )
            })
            .unwrap_or(lowest);
        open.push(Step::Grow(Growth {
            free,
            region: self.board.class[seed],
            foes: self.board.foes[seed] | self.areas.rivals[seed],
            reach: self.board.reach[seed],
            barred: S::EMPTY,
            marked: self.areas.demand(seed),
        }));
    }

    /// Tries the next region around a cell marked with a shape that lies on
    /// free cells alone. Each region tried takes a node, as each step of a
    /// growing region does.
    fn lay(&mut self, free: S, clue: usize, next: usize, open: &mut Vec<Step<S>>) {
        let templates = self.templates;
        let regions = &templates.around[clue].1;
        let fitting = (next..regions.len()).find(|&place| regions[place].within(free));
        let Some(place) = fitting else {
            return;
        };
        if !self.spend() {
            return;
        }
        open.push(Step::Lay {
            free,
            clue,
            next: place + 1,
        });
        self.place(free, regions[place], open);
    }

    /// Tries the next region of the required shape whose lowest cell is
    /// `lowest` that lies on free cells alone.
    fn turn(&mut self, free: S, lowest: usize, next: usize, open: &mut Vec<Step<S>>) {
        let Some(shape) = self.shape else {
            return;
        };
        let regions = &shape.starting_at[lowest];
        let fitting = (next..regions.len())
            .find(|&turn| !regions[turn].is_empty() && regions[turn].within(free));
        let Some(turn) = fitting else {
            return;
        };
        open.push(Step::Turn {
            free,
            lowest,
            next: turn + 1,
        });
        self.place(free, regions[turn], open);
    }

    /// Begins trying every region that contains the growing one and none of
    /// the cells it has barred: the region as it stands, when it may stop
    /// there, and then every region with one more cell of its rim.
    fn grow(&mut self, growth: Growth<S>, open: &mut Vec<Step<S>>) {
        // A region holding a marked cell must reach the cell's number, just
        // as every region must reach the size the puzzle sets.
        let size = self.size.or(growth.marked);
        let count = growth.region.count();
        // A region across a marked side from a finished one must reach a
        // size that region left it. It only grows, so sizes below the cells
        // it has are lost, and with them the region when it needs another.
        let sizes = self.sizes_left(growth.region);
        let reachable = match size {
            Some(size) => sizes.has(size),
            None => sizes.any_within(count, u32::MAX),
        };
        if !reachable {
            return;
        }
        let rim = Step::Rim {
            growth,
            size,
            count,
            sizes,
        };
        match size {
            Some(size) if count == size => self.place(growth.free, growth.region, open),
            Some(_) => open.push(rim),
            // Without a size to reach, the region may stop here or keep
            // growing. It can still take in a marked cell and be held to its
            // number from then on.
            None => {
                open.push(rim);
                self.place(growth.free, growth.region, open);
            }
        }
    }

    /// Decides one cell on the rim of a growing region: first every region
    /// with it, then every region without it.
    fn rim(
        &mut self,
        growth: Growth<S>,
        size: Option<u32>,
        count: u32,
        sizes: Sizes,
        open: &mut Vec<Step<S>>,
    ) {
        let Growth {
            free,
            region,
            foes,
            reach,
            barred,
            marked,
        } = growth;
        let within = free & !barred & !foes;
        if size.is_some() || sizes != Sizes::Any {
            let room = self.reach(region, within).count();
            // The region as it stands has been tried, so going on needs
            // a larger size within reach.
            if size.is_some_and(|size| room < size) || !sizes.any_within(count + 1, room) {
                return;
            }
        }
        if !self.leaves_room(free, region, within, size.is_some()) {
            return;
        }
        let Some(next) = (reach & within & !region).lowest() else {
            return;
        };
        if !self.spend() {
            return;
        }
        let class = self.board.class[next];
        let grown = region | class;
        // Every region without the cell comes after every region with it.
        open.push(Step::Rim {
            growth: Growth {
                barred: barred | class,
                ..growth
            },
            size,
            count,
            sizes,
        });
        // The cells joining may be the first marked ones. Marked cells
        // with a different number are among the foes.
        let marked = marked.or(self.areas.demand(next));
        let fits = self
            .size
            .or(marked)
            .is_none_or(|size| grown.count() <= size);
        if fits && !class.meets(foes) {
            open.push(Step::Grow(Growth {
                free,
                region: grown,
                foes: foes | self.board.foes[next] | self.areas.rivals[next],
                reach: reach | self.board.reach[next],
                barred,
                marked,
            }));
        }
    }

    /// Whether every marked cell outside the growing `region` could still get
    /// its number, however the region goes on to grow through `open`, the
    /// cells it may yet take.
    ///
    /// Such a cell ends up in this region or in another. This region will
    /// hold no more than the cells it can reach through `open`, and another
    /// lies among the cells this one has not taken. When neither leaves the
    /// marked cell as many cells as its number, nothing the region does from
    /// here on helps, since it only grows and `open` only shrinks. Without
    /// this the search would try every way of growing a region around a
    /// marked cell it has already cut off. `sized` says that the region's own
    /// size is settled, by a rule or by a marked cell of its own.
    fn leaves_room(&self, free: S, region: S, open: S, sized: bool) -> bool {
        let mut marked = free & self.areas.marked & !region;
        if marked.is_empty() {
            return true;
        }
        let within_reach = self.reach(region, open);
        while let Some(cell) = marked.lowest() {
            let class = self.board.class[cell];
            marked &= !class;
            let demand = self.areas.demand[cell];
            // Cells tied together join whole or not at all, and a region
            // whose size is settled takes only marked cells that agree with
            // it, since the others are kept out of `open`.
            let can_join = class.within(within_reach) && (sized || within_reach.count() >= demand);
            if can_join {
                continue;
            }
            let apart = free & !region & !self.board.foes[cell] & !self.areas.rivals[cell];
            if self.reach(class, apart).count() < demand {
                return false;
            }
        }
        true
    }

    /// The sizes the difference clues leave a region that holds `cells`, as
    /// far as the regions chosen so far settle them.
    fn sizes_left(&self, cells: S) -> Sizes {
        indices(cells & self.differences.ends)
            .fold(Sizes::Any, |sizes, cell| sizes.and(self.allowed[cell]))
    }

    /// Holds `region`, now finished, to its difference clues: it must have
    /// a size the regions before it left it, and it leaves the region across
    /// each of its marked sides the sizes that differ from its own as the
    /// side asks. Returns `false` when that cannot be, which may leave some
    /// of `allowed` narrowed for the caller to restore.
    ///
    /// A clue with both cells in the region is a difference of zero and
    /// holds, since cells with any other difference never share a region.
    fn settle_differences(&mut self, region: S, rest: S) -> bool {
        if !region.meets(self.differences.ends) {
            return true;
        }
        let count = region.count();
        if !self.sizes_left(region).has(count) {
            return false;
        }
        // Every clue is looked at, wherever its side lies. A puzzle has at
        // most one for each side of the board.
        self.walk(u32::try_from(self.differences.clues.len()).unwrap_or(u32::MAX));
        for &(low, high, difference) in &self.differences.clues {
            // A cell across a side whose region came earlier has already
            // had its say, in the sizes just looked at.
            let across = match (region.has(low), region.has(high)) {
                (true, false) => high,
                (false, true) => low,
                _ => continue,
            };
            if !rest.has(across) {
                continue;
            }
            let sizes = self.allowed[across];
            self.narrowed.push((across, sizes));
            self.allowed[across] = sizes.and(Sizes::across(count, difference));
            if self.allowed[across].is_empty() {
                return false;
            }
        }
        true
    }

    /// Gives back the sizes narrowed from place `narrowed` on, latest first.
    fn restore(&mut self, narrowed: usize) {
        for (cell, sizes) in self.narrowed.drain(narrowed..).rev() {
            self.allowed[cell] = sizes;
        }
    }

    /// Fixes `region` and leaves what is left to be divided, with the step
    /// that takes the region back once that has been done.
    fn place(&mut self, free: S, region: S, open: &mut Vec<Step<S>>) {
        let rest = free & !region;
        let narrowed = self.narrowed.len();
        if self.settle_differences(region, rest) && self.can_divide(rest) {
            self.regions.push(region);
            open.push(Step::Unplace { narrowed });
            open.push(Step::Divide(rest));
        } else {
            self.restore(narrowed);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Fit, Line, Machine, lay};
    use crate::puzzle::{CellMask, Grid, LEGACY_MAX_SIDE};

    /// What the layouts of `listed` that agree with a partial coloring have
    /// in common, found the plain way.
    fn fit_of(listed: &[u32], ink: u32, background: u32) -> Fit {
        let agreeing = listed
            .iter()
            .filter(|&&layout| layout & background == 0 && layout & ink == ink);
        let mut fit = Fit {
            count: 0,
            some: 0,
            every: u32::MAX,
        };
        for &layout in agreeing {
            fit.count += 1;
            fit.some |= layout;
            fit.every &= layout;
        }
        fit
    }

    /// Every way of laying `clue` on a line, found by trying every set of
    /// places and reading its runs.
    fn every_layout(clue: &[u8], length: usize, open: u32) -> Vec<u32> {
        (0..1_u32 << length)
            .filter(|&ink| ink & !open == 0)
            .filter(|&ink| {
                let mut runs = Vec::new();
                let mut current = 0_u8;
                for place in 0..=length {
                    if place < length && ink >> place & 1 == 1 {
                        current += 1;
                    } else if current > 0 {
                        runs.push(current);
                        current = 0;
                    }
                }
                runs == clue
            })
            .collect()
    }

    /// Every clue of up to `runs` runs whose lengths are at most `longest`.
    fn clues(runs: usize, longest: u8) -> Vec<Vec<u8>> {
        let mut clues = vec![Vec::new()];
        let mut last = clues.clone();
        for _ in 0..runs {
            last = last
                .iter()
                .flat_map(|clue| {
                    (1..=longest).map(move |run| {
                        let mut longer = clue.clone();
                        longer.push(run);
                        longer
                    })
                })
                .collect();
            clues.extend(last.iter().cloned());
        }
        clues
    }

    /// The machine of a clue and the list of its layouts say the same about
    /// every partial coloring of every line, holes included. A line keeps
    /// whichever is faster, so the two must never differ.
    #[test]
    fn the_machine_of_a_clue_agrees_with_its_listed_layouts() {
        for length in 1..=6_usize {
            let opens = [(1_u32 << length) - 1, 0b10_1011, 0b11_0110, 0b01_1101];
            for open in opens.map(|open| open & ((1 << length) - 1)) {
                for clue in clues(3, 4) {
                    let expected = every_layout(&clue, length, open);
                    let mut listed = Vec::new();
                    let machine = Machine::new(&clue, length);
                    assert_eq!(
                        machine.is_none(),
                        clue.iter().map(|&run| usize::from(run)).sum::<usize>()
                            + clue.len().saturating_sub(1)
                            > length
                    );
                    if !expected.is_empty() {
                        lay(&clue, 0, open, length, 0, &mut listed);
                    }
                    listed.sort_unstable();
                    assert_eq!(listed, expected, "{clue:?} on {length} places, {open:b}");
                    let Some(machine) = machine else {
                        assert_eq!(expected, Vec::<u32>::new());
                        continue;
                    };
                    // Every pair of known places that does not call one
                    // place both ink and background.
                    for ink in 0..1_u32 << length {
                        for background in 0..1_u32 << length {
                            if ink & background != 0 || (ink | background) & !open != 0 {
                                continue;
                            }
                            let read = machine.fit(length, open, ink, background);
                            let plain = fit_of(&expected, ink, background);
                            assert_eq!(read.count, plain.count);
                            if plain.count != 0 {
                                assert_eq!(
                                    read, plain,
                                    "{clue:?} on {length} places, open {open:b}, ink {ink:b}, \
                                     background {background:b}"
                                );
                            }
                        }
                    }
                }
            }
        }
    }

    /// Every line of a board the older documents can describe lists its
    /// layouts, as it did before longer lines existed, whatever its clue and
    /// its holes.
    #[test]
    fn every_line_of_an_older_board_lists_its_layouts() {
        let side = LEGACY_MAX_SIDE;
        let grid = Grid::new(side, 1, &CellMask::EMPTY);
        let mut most = 0;
        for clue in clues(4, side) {
            let line = Line::new(&grid, grid.row_cells(0), &clue);
            let super::Layouts::Listed(listed) = &line.layouts else {
                panic!("the line with {clue:?} does not list its layouts");
            };
            most = most.max(listed.len());
            assert_eq!(
                listed.len(),
                every_layout(&clue, usize::from(side), line.open).len()
            );
        }
        assert_eq!(most, 21);
    }

    /// A long line with many layouts reads them off its machine, and gets
    /// the count a formula gives: `k` runs with `t` cells between them lie
    /// on `n` places in as many ways as `k` things are chosen from
    /// `n - t + 1`.
    #[test]
    fn a_long_line_counts_its_layouts_without_listing_them() {
        let grid = Grid::new(25, 1, &CellMask::EMPTY);
        let choose = |from: u32, take: u32| -> u32 {
            (0..take).fold(1, |ways, step| ways * (from - step) / (step + 1))
        };
        for (clue, from, take) in [
            (vec![1_u8; 7], 19, 7),
            (vec![1; 8], 18, 8),
            (vec![2, 3, 4], 17, 3),
            (vec![1; 13], 13, 13),
            (vec![25], 1, 1),
            (vec![12, 12], 2, 2),
            (vec![], 26, 0),
        ] {
            let line = Line::new(&grid, grid.row_cells(0), &clue);
            let fit = line.fit(0, 0);
            assert_eq!(fit.count, choose(from, take), "{clue:?}");
            let listed = matches!(line.layouts, super::Layouts::Listed(_));
            assert_eq!(listed, fit.count <= super::MAX_LISTED_LAYOUTS, "{clue:?}");
        }
        // Thirteen runs of one fill every other place, and nothing else.
        let line = Line::new(&grid, grid.row_cells(0), &[1; 13]);
        let fit = line.fit(0, 0);
        assert_eq!((fit.some, fit.every), (0x0155_5555, 0x0155_5555));
        // Knowing one place of seven runs of one leaves fewer layouts, with
        // the place in all of them and its neighbors in none.
        let line = Line::new(&grid, grid.row_cells(0), &[1; 7]);
        let fit = line.fit(1 << 24, 0);
        assert_eq!(fit.count, choose(18, 6));
        assert_eq!(fit.every, 1 << 24);
        assert_eq!(fit.some & 1 << 23, 0);
        assert_eq!(line.fit(1 << 24 | 1 << 23, 0).count, 0);
        // A clue too long for the line has no layout.
        assert_eq!(
            Line::new(&grid, grid.row_cells(0), &[13, 12])
                .fit(0, 0)
                .count,
            0
        );
        assert_eq!(
            Line::new(&grid, grid.row_cells(0), &[1; 14])
                .fit(0, 0)
                .count,
            0
        );
        assert_eq!(
            Line::new(&grid, grid.row_cells(0), &[25; 25])
                .fit(0, 0)
                .count,
            0
        );
    }
}
