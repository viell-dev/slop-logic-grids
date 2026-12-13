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

mod chains;
mod counts;
mod tiles;

use chains::{ClauseSet, Clauses};
use counts::{Tallies, TallySet};
use tiles::{Tiling, Tilings};

use crate::puzzle::{
    Answer, CellId, Color, EdgeState, Grid, MAX_CELLS, MAX_SIDE, Puzzle, RegionShape, Relation,
    Runs, SHAPE_SIDE, Transformations,
};

/// The node budget [`protocol`](crate::protocol) uses when a request names
/// none. It is sized so that a search which cannot finish still gives up after
/// about a second in a browser; most searches end long before it.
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
#[must_use]
pub fn solve(puzzle: &Puzzle, node_limit: u64) -> Analysis {
    let mode = puzzle.answer_mode();
    let board = Board::new(puzzle);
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
}

/// What an answer gives the cells: one of the two colors each, or a tile or
/// background each in a puzzle with tile runs.
#[derive(Clone)]
enum Filling {
    Colors(Coloring),
    Tiles(Tiling),
}

/// The search for the ways to fill the cells, of the kind the puzzle calls
/// for. Both kinds hand out fillings the same way.
enum Fillings {
    Colors(Box<Colorings>),
    Tiles(Box<Tilings>),
}

impl Fillings {
    /// Whether every filling has been handed out or ruled out.
    fn finished(&self) -> bool {
        match self {
            Self::Colors(colorings) => colorings.finished(),
            Self::Tiles(tilings) => tilings.finished(),
        }
    }

    /// Looks for fillings not handed out before: one, and a second when it
    /// takes no further search.
    fn next(&mut self, budget: &mut Budget) -> Option<(Filling, Option<Filling>)> {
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

const fn bit(cell: CellId) -> u64 {
    1 << cell
}

/// The cells of `mask`, lowest first, as array indices.
fn indices(mut mask: u64) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if mask == 0 {
            return None;
        }
        let index = mask.trailing_zeros() as usize;
        mask &= mask - 1;
        Some(index)
    })
}

/// Every cell of `within` that can be reached from `start` by stepping between
/// cells related by `steps`, without leaving `within`.
fn flood(start: u64, within: u64, steps: &[u64; MAX_CELLS]) -> u64 {
    let mut reached = start & within;
    let mut pending = reached;
    while pending != 0 {
        let index = pending.trailing_zeros() as usize;
        pending &= pending - 1;
        let fresh = steps[index] & within & !reached;
        reached |= fresh;
        pending |= fresh;
    }
    reached
}

/// The board as sets of cells, one bit per cell ID.
struct Board {
    /// The active cells.
    cells: u64,
    /// For each cell, the active cells sharing a side with it.
    adjacent: [u64; MAX_CELLS],
    /// For each cell, the neighbors it may share a region with: those not
    /// separated from it by a border clue or by a difference above zero,
    /// which only two different regions can have.
    link: [u64; MAX_CELLS],
    /// For each cell, the cells that open clues tie to it, itself included.
    /// These always end up in one region, so the search moves them together.
    class: [u64; MAX_CELLS],
    /// For each cell, the cells a border clue or a difference above zero
    /// separates from its class.
    foes: [u64; MAX_CELLS],
    /// For each cell, the cells outside its class that its class links to.
    reach: [u64; MAX_CELLS],
}

impl Board {
    fn new(puzzle: &Puzzle) -> Self {
        let grid = puzzle.grid();
        let cells = grid.cells().fold(0, |mask, cell| mask | bit(cell));

        let mut adjacent = [0; MAX_CELLS];
        for (low, high) in grid.adjacencies() {
            adjacent[usize::from(low)] |= bit(high);
            adjacent[usize::from(high)] |= bit(low);
        }

        let mut link = adjacent;
        let mut tied = [0; MAX_CELLS];
        let mut split = [0; MAX_CELLS];
        let mut separate = |low: CellId, high: CellId| {
            link[usize::from(low)] &= !bit(high);
            link[usize::from(high)] &= !bit(low);
            split[usize::from(low)] |= bit(high);
            split[usize::from(high)] |= bit(low);
        };
        for &(low, high, state) in puzzle.edge_clues() {
            match state {
                EdgeState::Open => {
                    tied[usize::from(low)] |= bit(high);
                    tied[usize::from(high)] |= bit(low);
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

        let mut class = [0; MAX_CELLS];
        let mut foes = [0; MAX_CELLS];
        let mut reach = [0; MAX_CELLS];
        for cell in indices(cells) {
            class[cell] = flood(1 << cell, cells, &tied);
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
    fn equal_sizes(&self, puzzle: &Puzzle) -> Option<[u64; MAX_CELLS]> {
        let mut equal = self.class;
        for &(low, high, difference) in puzzle.difference_clues() {
            if difference == 0 {
                let joined = equal[usize::from(low)] | equal[usize::from(high)];
                for member in indices(joined) {
                    equal[member] = joined;
                }
            }
        }
        for &(low, high, difference) in puzzle.difference_clues() {
            if difference > 0 && equal[usize::from(low)] & bit(high) != 0 {
                return None;
            }
        }
        Some(equal)
    }

    /// Whether `region` could be a region of an answer as far as the board,
    /// the edge clues, and the differences above zero go: it lies on active
    /// cells, takes the cells that open clues tie together all or none, and
    /// holds no two cells that a clue separates.
    fn allows(&self, region: u64) -> bool {
        region & !self.cells == 0
            && indices(region)
                .all(|cell| self.class[cell] & !region == 0 && self.foes[cell] & region == 0)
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
    ) -> (Vec<Vec<u64>>, bool) {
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
            class & self.foes[cell] != 0 || size.is_some_and(|size| class.count_ones() > size)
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
            (Some(areas), Some(size)) if areas.all_ask_for(size) => Areas::none(),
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
            allowed: [ANY_SIZE; MAX_CELLS],
            narrowed: Vec::new(),
            shape: shape.as_ref(),
            wanted,
            budget,
            exhausted: false,
            regions: Vec::new(),
            found: Vec::new(),
        };
        if !contradiction && search.can_divide(self.cells) {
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
struct Areas {
    /// For each cell, the required size of its region, or 0 if unknown.
    demand: [u32; MAX_CELLS],
    /// The cells with a known size, including those reached through zeros.
    marked: u64,
    /// For each cell with a known size, the cells requiring a different size.
    rivals: [u64; MAX_CELLS],
}

impl Areas {
    /// No numbers at all, which leaves a search exactly as it was without
    /// them.
    const fn none() -> Self {
        Self {
            demand: [0; MAX_CELLS],
            marked: 0,
            rivals: [0; MAX_CELLS],
        }
    }

    /// Propagates known sizes. Each group joined by open sides has to
    /// fit the size independently, even when a zero links several groups.
    fn new(board: &Board, puzzle: &Puzzle) -> Option<Self> {
        let mut areas = Self::none();
        let equal = board.equal_sizes(puzzle)?;
        let numbers = puzzle.area_clues().iter().copied();
        let shapes = puzzle.shape_clues().iter();
        let shapes = shapes.map(|&(cell, shape)| (cell, shape.cell_count()));
        for (cell, size) in numbers.chain(shapes) {
            let peers = equal[usize::from(cell)];
            let size = u32::from(size);
            for member in indices(peers) {
                if board.class[member].count_ones() > size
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
                .fold(0, |rivals, other| rivals | 1 << other);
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
    fn minimum_cells(&self, mut marked: u64) -> u32 {
        let mut minimum = 0;
        while marked != 0 {
            let cell = marked.trailing_zeros() as usize;
            let size = self.demand[cell];
            let same = marked & !self.rivals[cell];
            minimum += same.count_ones().div_ceil(size) * size;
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

/// A set of region sizes, one bit per number of cells. A region has at most
/// 64 cells and a difference is at most 63, so every size a clue can ask for
/// has a bit, reachable or not.
type Sizes = u128;

/// Every size: what a region may have while no difference clue has spoken.
const ANY_SIZE: Sizes = Sizes::MAX;

/// The sizes from `least` to `most`, which is none when `least` is the
/// larger. Neither is above 65.
const fn sizes_between(least: u32, most: u32) -> Sizes {
    if least > most {
        return 0;
    }
    (ANY_SIZE << least) & (ANY_SIZE >> (Sizes::BITS - 1 - most))
}

/// The sizes a region may have when the region across a side has `size`
/// cells and the side asks for `difference`.
const fn sizes_across(size: u32, difference: u32) -> Sizes {
    let larger = 1 << (size + difference);
    if size > difference {
        larger | 1 << (size - difference)
    } else {
        larger
    }
}

/// What the differences on shared sides ask of the regions.
///
/// Only clues that take a search are kept. A difference above zero also
/// separates its two cells, which the [`Board`] sees to.
struct Differences {
    /// The two cells of each clue and its difference. Open clues never tie
    /// the two together.
    clues: Vec<(usize, usize, u32)>,
    /// The cells beside a side that has a clue.
    ends: u64,
}

impl Differences {
    /// No clues at all, which leaves a search exactly as it was without
    /// them.
    const fn none() -> Self {
        Self {
            clues: Vec::new(),
            ends: 0,
        }
    }

    /// Reads the difference clues of `puzzle` for a search without one size
    /// for every region, or returns nothing when one of them contradicts the
    /// other clues wherever the regions fall: no two sizes its cells could
    /// have, alone or with the numbers in marked cells, are as far apart as
    /// it asks.
    fn new(board: &Board, areas: &Areas, puzzle: &Puzzle) -> Option<Self> {
        let total = board.cells.count_ones();
        // The fewest and the most cells the region of `cell` could have: its
        // class at least, and at most the cells it can reach without a cell
        // that must stay out. A number in the region settles it, if it lies
        // between the two.
        let bounds = |cell: usize| {
            let class = board.class[cell];
            let within = board.cells & !board.foes[cell] & !areas.rivals[cell];
            let room = flood(class, within, &board.link).count_ones();
            match areas.demand(cell) {
                Some(demand) => (demand.max(class.count_ones()), demand.min(room)),
                None => (class.count_ones(), room),
            }
        };

        let mut differences = Self::none();
        for &(low, high, difference) in puzzle.difference_clues() {
            let (low, high, difference) =
                (usize::from(low), usize::from(high), u32::from(difference));
            let apart = (board.foes[low] | areas.rivals[low]) & (1 << high) != 0;
            if difference == 0 && !apart {
                // One region may hold both cells, and it always does when
                // open clues tie them. Otherwise the search decides.
                if board.class[low] & (1 << high) == 0 {
                    differences.add(low, high, difference);
                }
                continue;
            }
            // The cells lie in two regions, which share no cell.
            let (low_bounds, high_bounds) = (bounds(low), bounds(high));
            let possible = (low_bounds.0..=low_bounds.1).any(|size| {
                let across = sizes_across(size, difference)
                    & sizes_between(high_bounds.0, high_bounds.1.min(total - size));
                across != 0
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
        self.ends |= 1 << low | 1 << high;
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
struct Placements {
    /// The number of cells in the shape.
    size: u32,
    /// For each cell, the regions whose lowest cell it is. Each way of turning
    /// the shape gives at most one, and the entries left over are empty.
    starting_at: [[u64; TURNS]; MAX_CELLS],
}

impl Placements {
    fn new(board: &Board, grid: &Grid, shape: RegionShape) -> Self {
        let (width, height) = (usize::from(grid.width()), usize::from(grid.height()));
        let mut starting_at = [[0; TURNS]; MAX_CELLS];
        for (turn, outline) in turns(shape).into_iter().enumerate() {
            for top in 0..height {
                for left in 0..width {
                    if let Some(region) = laid(grid, outline, left, top)
                        && board.allows(region)
                    {
                        starting_at[region.trailing_zeros() as usize][turn] = region;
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
    fn cover(&self, free: u64) -> bool {
        let mut covered = 0;
        for cell in indices(free) {
            for region in self.starting_at[cell] {
                if region & !free == 0 {
                    covered |= region;
                }
            }
        }
        covered == free
    }
}

/// The cells of the board under a turned shape whose grid has its corner
/// `left` columns and `top` rows into the board, unless the shape would stick
/// out of the board.
fn laid(grid: &Grid, outline: u64, left: usize, top: usize) -> Option<u64> {
    let side = usize::from(SHAPE_SIDE);
    let (width, height) = (usize::from(grid.width()), usize::from(grid.height()));
    indices(outline).try_fold(0_u64, |region, cell| {
        let (x, y) = (left + cell % side, top + cell / side);
        (x < width && y < height).then(|| region | 1 << (y * width + x))
    })
}

/// What the shapes in marked cells ask of the regions, in a search without
/// one shape for every region.
///
/// The region around a marked cell is its shape, turned and moved so that
/// some cell of the shape lies on the marked one. A shape of `n` cells with
/// four different turns can be laid over a cell in at most `4n` ways, so the
/// regions are listed here once and the search only chooses among them.
struct Templates {
    /// The cells that carry a shape.
    marked: u64,
    /// For each marked cell in ascending order, the regions that could hold
    /// it: copies of its shape over it that [`Board::allows`], that take in
    /// no cell asking for another size, and that take in no cell marked with
    /// another shape. No region is listed twice for one cell.
    around: Vec<(usize, Vec<u64>)>,
}

impl Templates {
    /// No shapes at all, which leaves a search exactly as it was without
    /// them.
    const fn none() -> Self {
        Self {
            marked: 0,
            around: Vec::new(),
        }
    }

    /// Lists the regions for each shape clue of `puzzle`. `areas` holds the
    /// sizes the search works with, the sizes of these shapes among them.
    fn new(board: &Board, puzzle: &Puzzle, areas: &Areas) -> Self {
        let grid = puzzle.grid();
        let width = usize::from(grid.width());
        let side = usize::from(SHAPE_SIDE);
        // Two shapes are the same to a region exactly when they turn into
        // the same outlines.
        let clues: Vec<(usize, Vec<u64>)> = puzzle
            .shape_clues()
            .iter()
            .map(|&(cell, shape)| (usize::from(cell), turns(shape)))
            .collect();

        let mut templates = Self::none();
        for (marked, outlines) in &clues {
            let (marked, column, row) = (*marked, marked % width, marked / width);
            // A region that holds a cell marked with another shape would
            // have to match both.
            let others = clues
                .iter()
                .filter(|(_, other)| other != outlines)
                .fold(0_u64, |others, &(other, _)| others | 1 << other);
            let barred = others | areas.rivals[marked];
            let mut regions = Vec::new();
            for &outline in outlines {
                // Each cell of the turned shape takes its turn on the marked
                // cell. Different cells move the shape to different places,
                // and different turns give different regions.
                for cell in indices(outline) {
                    let corner = column
                        .checked_sub(cell % side)
                        .zip(row.checked_sub(cell / side));
                    if let Some((left, top)) = corner
                        && let Some(region) = laid(grid, outline, left, top)
                        && region & barred == 0
                        && board.allows(region)
                    {
                        regions.push(region);
                    }
                }
            }
            templates.marked |= 1 << marked;
            templates.around.push((marked, regions));
        }
        templates
    }

    /// Whether every marked cell of `free` still has a region made of cells
    /// of `free` alone.
    fn fit(&self, free: u64) -> bool {
        self.around.iter().all(|(marked, regions)| {
            free >> marked & 1 == 0 || regions.iter().any(|region| region & !free == 0)
        })
    }

    /// Start with the marked cell that has the fewest placements left.
    /// Two forced shapes can clash even if each still fits on its own.
    /// Decide those before exploring unrelated parts of the board.
    fn most_constrained(&self, free: u64) -> Option<&[u64]> {
        self.around
            .iter()
            .filter(|(marked, _)| free >> marked & 1 == 1)
            .map(|(_, regions)| regions.as_slice())
            .min_by_key(|regions| {
                regions
                    .iter()
                    .filter(|&&region| region & !free == 0)
                    .count()
            })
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
    indices(shape).fold(0, |turned, cell| {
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
fn answer(puzzle: &Puzzle, filling: Filling, partition: &[u64]) -> Answer {
    let grid = puzzle.grid();
    let mode = puzzle.answer_mode();
    let (colors, tiles) = match filling {
        Filling::Tiles(tiles) => (Vec::new(), tiles),
        Filling::Colors(coloring) => {
            let colors = grid
                .cells()
                .filter(|_| mode.uses_colors())
                .map(|cell| {
                    let color = if coloring.yellow & bit(cell) == 0 {
                        Color::Blue
                    } else {
                        Color::Yellow
                    };
                    (cell, color)
                })
                .collect();
            (colors, Vec::new())
        }
    };
    let edges = grid
        .adjacencies()
        .into_iter()
        .filter(|_| mode.uses_borders())
        .map(|(low, high)| {
            let ends = bit(low) | bit(high);
            let together = partition.iter().any(|region| region & ends == ends);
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
struct Pairs {
    /// For each cell, the cells that must have its color.
    same: [u64; MAX_CELLS],
    /// For each cell, the cells that must have the other color.
    different: [u64; MAX_CELLS],
}

impl Pairs {
    fn new(puzzle: &Puzzle, board: &Board) -> Self {
        // The alternating rule is a "different" relation on every shared side.
        let different = if puzzle.rules().alternate {
            board.adjacent
        } else {
            [0; MAX_CELLS]
        };
        let mut pairs = Self {
            same: [0; MAX_CELLS],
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
        pairs[first] |= 1 << second;
        pairs[second] |= 1 << first;
    }

    /// For each cell, the cells whose color its own color settles directly.
    fn bound(&self) -> [u64; MAX_CELLS] {
        std::array::from_fn(|cell| self.same[cell] | self.different[cell])
    }
}

/// A coloring, complete or still partial: the cells of each color.
#[derive(Clone, Copy)]
struct Coloring {
    blue: u64,
    yellow: u64,
}

impl Coloring {
    /// Colors `cell` and everything whose color follows from it. Returns
    /// `false` when a cell would need both colors.
    fn paint(&mut self, cell: usize, color: Color, pairs: &Pairs) -> bool {
        // The cells just asked to take each color. The search for run clues
        // comes here for every cell it settles, so they are kept as sets,
        // which take no memory of their own.
        let (mut blue, mut yellow) = match color {
            Color::Blue => (1 << cell, 0),
            Color::Yellow => (0, 1 << cell),
        };
        loop {
            if blue & (yellow | self.yellow) != 0 || yellow & self.blue != 0 {
                return false;
            }
            // A cell asked for the color it has needs no second look.
            blue &= !self.blue;
            yellow &= !self.yellow;
            if blue | yellow == 0 {
                return true;
            }
            self.blue |= blue;
            self.yellow |= yellow;
            let (mut same, mut other) = (0, 0);
            for cell in indices(blue) {
                same |= pairs.same[cell];
                other |= pairs.different[cell];
            }
            let (next_blue, next_yellow) = (same, other);
            let (mut same, mut other) = (0, 0);
            for cell in indices(yellow) {
                same |= pairs.same[cell];
                other |= pairs.different[cell];
            }
            (blue, yellow) = (next_blue | other, next_yellow | same);
        }
    }
}

/// One row or column that has a run clue.
struct Line {
    /// The cell at each place along the line, holes included, followed by
    /// zeros.
    cells: [CellId; MAX_SIDE as usize],
    /// The places that are cells, and not holes, one bit per place.
    open: u8,
    /// Every way of laying the clue's runs along the line, each as the set of
    /// places that take ink. No two are the same.
    layouts: Vec<u8>,
}

/// What the layouts of a line that agree with a partial coloring have in
/// common.
struct Fit {
    /// The number of layouts that agree. A line has far fewer than 255.
    count: u8,
    /// The places that take ink in at least one of them.
    some: u8,
    /// The places that take ink in every one of them.
    every: u8,
}

impl Line {
    /// The line of `length` places that begins at the cell `start`, where
    /// each place is `step` cells after the one before.
    fn new(grid: &Grid, start: u8, step: u8, length: u8, clue: &[u8]) -> Self {
        let mut cells = [0; MAX_SIDE as usize];
        let mut open = 0;
        for (cell, place) in cells.iter_mut().zip(0..length) {
            *cell = start + step * place;
            if grid.is_active(*cell) {
                open |= 1 << place;
            }
        }
        let mut layouts = Vec::new();
        lay(clue, 0, open, length, 0, &mut layouts);
        Self {
            cells,
            open,
            layouts,
        }
    }

    /// Compares the layouts with the places already known to be ink and
    /// background.
    fn fit(&self, ink: u8, background: u8) -> Fit {
        let mut fit = Fit {
            count: 0,
            some: 0,
            every: u8::MAX,
        };
        for &layout in &self.layouts {
            if layout & background == 0 && layout & ink == ink {
                fit.count = fit.count.saturating_add(1);
                fit.some |= layout;
                fit.every &= layout;
            }
        }
        fit
    }
}

/// Lays `runs` in order on places of `open` from `from` on, among the first
/// `length` places of a line, in every way that keeps them apart, and adds
/// each result to `found` together with the places already `laid`.
///
/// Runs that follow one another need a place between them that takes no ink.
/// A hole is such a place, and so is a background cell. Nothing is found for a
/// run with no room left, which is how a clue too long for its line comes to
/// have no layout at all.
fn lay(runs: &[u8], from: u8, open: u8, length: u8, laid: u8, found: &mut Vec<u8>) {
    let Some((&run, rest)) = runs.split_first() else {
        found.push(laid);
        return;
    };
    // A run is 1 to 8 cells long, as the decoder checks, and is tried only
    // where it ends within the line, so no shift here loses a cell.
    let cells = u8::MAX >> (MAX_SIDE - run);
    for start in from..=length.saturating_sub(run) {
        let placed = cells << start;
        if start + run <= length && placed & !open == 0 {
            lay(rest, start + run + 1, open, length, laid | placed, found);
        }
    }
}

/// Rows, columns and any path through the entire board must agree on the
/// number of blue cells. A single mistyped clue can otherwise cost the
/// entire search budget even when the totals prove the contradiction.
fn totals_can_agree(grid: &Grid, runs: Option<&Runs>, tallies: &Tallies, active: u64) -> bool {
    let (width, height) = (grid.width(), grid.height());
    let yellow_ink = runs.is_some_and(|r| r.ink() == Color::Yellow);
    let bounds = |cells: u64, clue: Option<&[u8]>| {
        let size = cells.count_ones();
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
    let mut rows = (0..height).map(|row| {
        let cells = (0..width).fold(0, |mask, col| mask | bit(row * width + col));
        bounds(cells & active, runs.and_then(|r| r.row(row)))
    });
    let mut columns = (0..width).map(|col| {
        let cells = (0..height).fold(0, |mask, row| mask | bit(row * width + col));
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

/// The most rows and columns that can have a run clue: all those of the
/// largest board.
const MAX_LINES: usize = 2 * MAX_SIDE as usize;

/// A place on a line with a run clue.
#[derive(Clone, Copy)]
struct Crossing {
    /// Which of the lines with a clue it is.
    line: usize,
    /// The place along that line, as a set of one place.
    place: u8,
}

/// The lines with a run clue, the tallies of count clues, and the clauses of
/// path conditions that newly colored cells have touched, and that are still
/// to be looked at.
#[derive(Clone, Copy, Default)]
struct Pending {
    /// One bit per line.
    lines: u32,
    tallies: TallySet,
    clauses: ClauseSet,
}

/// A coloring of some of the cells, with what it means to each line that has
/// a run clue.
#[derive(Clone, Copy)]
struct Partial {
    colors: Coloring,
    /// For each line, the places known to take ink, one bit per place.
    ink: [u8; MAX_LINES],
    /// For each line, the places known to be background.
    background: [u8; MAX_LINES],
    /// For each line, the number of its layouts that agreed with the coloring
    /// when the line was last looked at.
    choices: [u8; MAX_LINES],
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
/// choice takes one node from the budget; following a choice through takes
/// none.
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
struct Colorings {
    /// The cells an answer colors: every cell of the board, or none at all
    /// when the puzzle's answers have no colors.
    cells: u64,
    pairs: Pairs,
    /// The color the run clues count. It means nothing without any.
    ink: Color,
    /// The rows and columns that have a run clue.
    lines: Vec<Line>,
    /// For each cell, its places on the row and on the column it lies on,
    /// where they have a clue.
    crossings: [[Option<Crossing>; 2]; MAX_CELLS],
    /// What the count clues ask.
    tallies: Tallies,
    /// What the path conditions ask beyond the ties they add to `pairs`.
    clauses: Clauses,
    /// Partial colorings still to look into. Everything that follows from
    /// each has been colored, no two of them share a coloring, and none of
    /// them shares one with a coloring already handed out.
    pending: Vec<Partial>,
}

impl Colorings {
    fn new(puzzle: &Puzzle, board: &Board) -> Self {
        let grid = puzzle.grid();
        let (width, height) = (grid.width(), grid.height());
        let runs = puzzle.rules().runs;
        let mut lines = Vec::new();
        if let Some(runs) = &runs {
            for row in 0..height {
                if let Some(clue) = runs.row(row) {
                    lines.push(Line::new(grid, row * width, 1, width, clue));
                }
            }
            for column in 0..width {
                if let Some(clue) = runs.column(column) {
                    lines.push(Line::new(grid, column, width, height, clue));
                }
            }
        }
        let mut crossings = [[None; 2]; MAX_CELLS];
        for (index, line) in lines.iter().enumerate() {
            for place in indices(u64::from(line.open)) {
                // A cell lies on one row and one column, so it has room for
                // both.
                let crossing = Crossing {
                    line: index,
                    place: 1 << place,
                };
                let places = &mut crossings[usize::from(line.cells[place])];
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
                0
            },
            pairs,
            ink: runs.map_or(Color::Blue, |runs| runs.ink()),
            lines,
            crossings,
            tallies: tallies.unwrap_or_else(Tallies::none),
            clauses: clauses.unwrap_or_else(Clauses::none),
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
    fn start(&self, puzzle: &Puzzle) -> Option<Partial> {
        let runs = puzzle.rules().runs;
        if (runs.is_some() || !puzzle.counts().is_empty())
            && !totals_can_agree(puzzle.grid(), runs.as_ref(), &self.tallies, self.cells)
        {
            return None;
        }

        let mut given = Partial {
            colors: Coloring { blue: 0, yellow: 0 },
            ink: [0; MAX_LINES],
            background: [0; MAX_LINES],
            choices: [0; MAX_LINES],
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
            if (trial.blue | trial.yellow) & (1 << cell) == 0
                && !trial.paint(cell, Color::Blue, &self.pairs)
            {
                return None;
            }
        }

        self.settle(&mut given, pending).then_some(given)
    }

    /// Whether every coloring has been handed out or ruled out.
    fn finished(&self) -> bool {
        self.pending.is_empty()
    }

    /// Looks for colorings not handed out before: one, and a second when it
    /// takes no further search. Nothing comes back when there is no other
    /// coloring, which [`finished`](Self::finished) then confirms, or when
    /// `budget` runs out first.
    fn next(&mut self, budget: &mut Budget) -> Option<(Coloring, Option<Coloring>)> {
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
            for color in [first.opposite(), first] {
                let mut choice = state;
                let mut pending = Pending::default();
                if self.assign(&mut choice, cell, color, &mut pending)
                    && self.settle(&mut choice, pending)
                {
                    self.pending.push(choice);
                }
            }
        }
        None
    }

    /// The cells of a coloring that are ink and that are background.
    fn roles(&self, colors: &Coloring) -> (u64, u64) {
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
        state: &mut Partial,
        cell: usize,
        color: Color,
        pending: &mut Pending,
    ) -> bool {
        let (old_ink, old_background) = self.roles(&state.colors);
        if !state.colors.paint(cell, color, &self.pairs) {
            return false;
        }
        let (ink, background) = self.roles(&state.colors);
        let fresh = [
            (ink & !old_ink, &mut state.ink),
            (background & !old_background, &mut state.background),
        ];
        for (cells, known) in fresh {
            for cell in indices(cells) {
                for crossing in self.crossings[cell].iter().flatten() {
                    known[crossing.line] |= crossing.place;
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
    /// follows. Returns `false` when a line is left without a layout, a
    /// tally cannot reach its number, every step of a clause has failed, or
    /// a cell would need both colors.
    fn settle(&self, state: &mut Partial, mut pending: Pending) -> bool {
        loop {
            if !self.settle_lines(state, &mut pending) {
                return false;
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
                return true;
            };
            let Some((blue, yellow)) = settled else {
                return false;
            };
            // Coloring these cells marks the tally or clause again, so it is
            // looked at once more with nothing left to settle before it is
            // put down.
            for (leads, color) in [(blue, Color::Blue), (yellow, Color::Yellow)] {
                for cell in indices(leads) {
                    if !self.assign(state, cell, color, &mut pending) {
                        return false;
                    }
                }
            }
        }
    }

    /// Colors every cell that the remaining layouts of a pending line agree
    /// on, and goes on with the lines this touches until none is pending.
    /// Returns `false` when a line is left without a layout or a cell would
    /// need both colors.
    fn settle_lines(&self, state: &mut Partial, pending: &mut Pending) -> bool {
        while pending.lines != 0 {
            let index = pending.lines.trailing_zeros() as usize;
            pending.lines &= pending.lines - 1;
            let line = &self.lines[index];
            let (ink, background) = (state.ink[index], state.background[index]);
            let fit = line.fit(ink, background);
            if fit.count == 0 {
                return false;
            }
            state.choices[index] = fit.count;
            // Every open layout holds the ink known so far and none of the
            // background, so these are the places all of them agree on.
            let (inked, blank) = (fit.every, line.open & !fit.some);
            for (places, color) in [
                (inked & !ink, self.ink),
                (blank & !background, self.ink.opposite()),
            ] {
                for place in indices(u64::from(places)) {
                    let cell = usize::from(line.cells[place]);
                    if !self.assign(state, cell, color, pending) {
                        return false;
                    }
                }
            }
            // Coloring what the open layouts agree on closes none of them, so
            // the line needs no second look, unless the ties between cells
            // colored more of it than that.
            if state.ink[index] == inked && state.background[index] == blank {
                pending.lines &= !(1 << index);
            }
        }
        true
    }

    /// A cell whose color the clues still leave open: one a line with a run
    /// clue has yet to settle, or else one a path condition still depends
    /// on, or else one a count clue does, with the color to look into
    /// first: ink, unless another color meets a path condition at once.
    /// Nothing comes back when every such clue is satisfied whatever colors
    /// the cells without one take.
    fn open_cell(&self, state: &Partial) -> Option<(usize, Color)> {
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
    fn open_line_cell(&self, state: &Partial) -> Option<usize> {
        let counts = state.choices[..self.lines.len()].iter().enumerate();
        let (index, _) = counts
            .filter(|&(_, &count)| count > 1)
            .min_by_key(|&(_, &count)| count)?;
        let line = &self.lines[index];
        let fit = line.fit(state.ink[index], state.background[index]);
        let place = (fit.some & !fit.every).trailing_zeros() as usize;
        Some(usize::from(line.cells[place]))
    }

    /// Completes a partial coloring that leaves no line, no count clue, and
    /// no path condition a choice: one coloring, and a second when the first
    /// is not the only one. The cells still without a color lie on no line
    /// with a clue, every count clue that counts some of them has its number
    /// whichever colors they take, and every path condition with a step at
    /// some of them is met by a step between cells that have a color.
    fn complete(&self, state: Coloring) -> Option<(Coloring, Option<Coloring>)> {
        let undecided = self.cells & !(state.blue | state.yellow);
        let mut first = state;
        for cell in indices(undecided) {
            if (first.blue | first.yellow) & (1 << cell) == 0
                && !first.paint(cell, Color::Blue, &self.pairs)
            {
                return None;
            }
        }

        // Any cell left undecided can take the other color, along with the
        // cells whose colors follow from it. None of those had a color either,
        // or the undecided cell would have had one as well.
        let second = indices(undecided).next().map(|free| {
            let group = flood(1 << free, self.cells, &self.pairs.bound());
            Coloring {
                blue: (first.blue & !group) | (first.yellow & group),
                yellow: (first.yellow & !group) | (first.blue & group),
            }
        });
        Some((first, second))
    }
}

/// A depth-first search over divisions of the board into regions.
///
/// Each step takes one cell not yet in a region and tries every region that
/// could contain it. Since that cell belongs to exactly one region of any
/// division, every division is reached along exactly one path and no two
/// results are the same. Starting at a cell marked with a shape leaves only
/// the ways of laying that shape over it, and starting at a difference clue
/// lets us settle it before spending the budget dividing unrelated cells.
struct Search<'a> {
    board: &'a Board,
    /// The number of cells every region must have, when the puzzle sets one.
    size: Option<u32>,
    /// What the numbers in marked cells ask. These are empty when `size` is
    /// set, since every number then agrees with it.
    areas: &'a Areas,
    /// What the differences on shared sides ask. These are empty when `size`
    /// is set, since regions of one size differ by nothing.
    differences: &'a Differences,
    /// What the shapes in marked cells ask. These are empty when the puzzle
    /// requires a shape, since every marked shape then agrees with it.
    templates: &'a Templates,
    /// For each cell still without a region, the sizes its region may have
    /// as far as the regions chosen so far settle them through difference
    /// clues. A finished region leaves the region across each of its marked
    /// sides at most two sizes.
    allowed: [Sizes; MAX_CELLS],
    /// The entries of `allowed` changed on the current path, each with the
    /// sizes it held before, latest last, so that leaving a region restores
    /// them.
    narrowed: Vec<(usize, Sizes)>,
    /// The regions to choose from when the puzzle requires a shape.
    shape: Option<&'a Placements>,
    wanted: usize,
    budget: &'a mut Budget,
    exhausted: bool,
    /// The regions chosen so far on the current path.
    regions: Vec<u64>,
    found: Vec<Vec<u64>>,
}

impl Search<'_> {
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

    /// Whether `free` could still be divided into regions of the required
    /// size and shape: every cell must have a region of the shape to lie in,
    /// each group of cells that can reach one another must hold a whole
    /// number of regions, every cell marked with a shape must still have
    /// room for it, every marked cell must still reach as many cells as its
    /// number asks for, and every cell across a marked side from a finished
    /// region must still be able to have a size that region left it.
    fn can_divide(&self, free: u64) -> bool {
        if self.shape.is_some_and(|shape| !shape.cover(free)) {
            return false;
        }
        // A cell marked with a shape may lie far from the regions chosen so
        // far. Looking ahead here notices at once when they have taken the
        // room every copy of its shape needs.
        if free & self.templates.marked != 0 && !self.templates.fit(free) {
            return false;
        }
        // A marked cell far from the cells the search fills first is reached
        // late. Looking ahead here keeps the search from dividing everything
        // before it in every way, only to find each time that it has been
        // left too little room.
        let mut marked = free & self.areas.marked;
        if marked != 0 && self.areas.minimum_cells(marked) > free.count_ones() {
            return false;
        }
        while marked != 0 {
            let cell = marked.trailing_zeros() as usize;
            let within = free & !self.board.foes[cell] & !self.areas.rivals[cell];
            let class = self.board.class[cell];
            if flood(class, within, &self.board.link).count_ones() < self.areas.demand[cell] {
                return false;
            }
            // The cells tied to this one have the same room.
            marked &= !class;
        }
        for cell in indices(free & self.differences.ends) {
            let sizes = self.allowed[cell];
            if sizes == ANY_SIZE {
                continue;
            }
            // A number here has been found to have room above.
            let possible = if let Some(demand) = self.areas.demand(cell) {
                sizes_between(demand, demand)
            } else {
                let class = self.board.class[cell];
                let within = free & !self.board.foes[cell] & !self.areas.rivals[cell];
                let room = flood(class, within, &self.board.link).count_ones();
                sizes_between(class.count_ones(), room)
            };
            if sizes & possible == 0 {
                return false;
            }
        }
        let Some(size) = self.size else {
            return true;
        };
        let mut unvisited = free;
        while unvisited != 0 {
            let group = flood(unvisited.isolate_lowest_one(), free, &self.board.link);
            if !group.count_ones().is_multiple_of(size) {
                return false;
            }
            unvisited &= !group;
        }
        true
    }

    /// Divides the cells of `free` into regions in every possible way.
    fn divide(&mut self, free: u64) {
        if free == 0 {
            self.found.push(self.regions.clone());
            return;
        }
        if !self.spend() {
            return;
        }
        let lowest = free.trailing_zeros() as usize;
        let Some(shape) = self.shape else {
            // A cell marked with a shape comes before any other, so that no
            // region grows cell by cell toward a shape it cannot know yet.
            // The cell lies in exactly one region, as any cell does, and its
            // regions are all different, so no division is found twice. Each
            // region tried takes a node, as each step of a growing region
            // does.
            let templates = self.templates;
            if let Some(regions) = templates.most_constrained(free) {
                for &region in regions {
                    if region & !free == 0 {
                        if !self.spend() {
                            return;
                        }
                        self.place(free, region);
                        if self.finished() {
                            return;
                        }
                    }
                }
                return;
            }
            // Prefer a known size, then an end with at most two sizes
            // left by a finished region. Ties go to the lowest cell.
            let seed = indices(free & self.differences.ends)
                .min_by_key(|&cell| {
                    (
                        self.areas.demand(cell).is_none(),
                        self.allowed[cell] == ANY_SIZE,
                    )
                })
                .unwrap_or(lowest);
            self.grow(
                free,
                self.board.class[seed],
                self.board.foes[seed] | self.areas.rivals[seed],
                self.board.reach[seed],
                0,
                self.areas.demand(seed),
            );
            return;
        };
        // Regions of one shape have no differences to settle, so every cell
        // below the lowest free one is taken. That cell is then the lowest of
        // its region, which leaves one region to try for each way of turning
        // the shape.
        for region in shape.starting_at[lowest] {
            if region != 0 && region & !free == 0 {
                self.place(free, region);
                if self.finished() {
                    return;
                }
            }
        }
    }

    /// Tries every region that contains `region` and none of `barred`.
    ///
    /// `foes` holds the cells that cannot join the region, because a border
    /// clue separates them from it or because they are marked with a number
    /// other than the region's, and `reach` the cells its members link to.
    /// `marked` is the number of the region's marked cells, when it has any.
    /// Each step decides one cell on the region's rim: first every region
    /// with it, then every region without it.
    fn grow(
        &mut self,
        free: u64,
        region: u64,
        foes: u64,
        reach: u64,
        mut barred: u64,
        marked: Option<u32>,
    ) {
        // A region holding a marked cell must reach the cell's number, just
        // as every region must reach the size the puzzle sets.
        let size = self.size.or(marked);
        let count = region.count_ones();
        // A region across a marked side from a finished one must reach a
        // size that region left it. It only grows, so sizes below the cells
        // it has are lost, and with them the region when it needs another.
        let sizes = self.sizes_left(region);
        let reachable = size.map_or(ANY_SIZE << count, |size| sizes_between(size, size));
        if sizes & reachable == 0 {
            return;
        }
        match size {
            Some(size) if count == size => {
                self.place(free, region);
                return;
            }
            Some(_) => {}
            // Without a size to reach, the region may stop here or keep
            // growing. It can still take in a marked cell and be held to its
            // number from then on.
            None => {
                self.place(free, region);
                if self.finished() {
                    return;
                }
            }
        }
        loop {
            let open = free & !barred & !foes;
            if size.is_some() || sizes != ANY_SIZE {
                let room = flood(region, open, &self.board.link).count_ones();
                // The region as it stands has been tried, so going on needs
                // a larger size within reach.
                if size.is_some_and(|size| room < size)
                    || sizes & sizes_between(count + 1, room) == 0
                {
                    return;
                }
            }
            if !self.leaves_room(free, region, open, size.is_some()) {
                return;
            }
            let rim = reach & open & !region;
            if rim == 0 || !self.spend() {
                return;
            }
            let next = rim.trailing_zeros() as usize;
            let class = self.board.class[next];
            let grown = region | class;
            // The cells joining may be the first marked ones. Marked cells
            // with a different number are among the foes.
            let marked = marked.or(self.areas.demand(next));
            let fits = self
                .size
                .or(marked)
                .is_none_or(|size| grown.count_ones() <= size);
            if fits && class & foes == 0 {
                self.grow(
                    free,
                    grown,
                    foes | self.board.foes[next] | self.areas.rivals[next],
                    reach | self.board.reach[next],
                    barred,
                    marked,
                );
                if self.finished() {
                    return;
                }
            }
            barred |= class;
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
    fn leaves_room(&self, free: u64, region: u64, open: u64, sized: bool) -> bool {
        let mut marked = free & self.areas.marked & !region;
        if marked == 0 {
            return true;
        }
        let within_reach = flood(region, open, &self.board.link);
        while marked != 0 {
            let cell = marked.trailing_zeros() as usize;
            let class = self.board.class[cell];
            marked &= !class;
            let demand = self.areas.demand[cell];
            // Cells tied together join whole or not at all, and a region
            // whose size is settled takes only marked cells that agree with
            // it, since the others are kept out of `open`.
            let can_join =
                class & !within_reach == 0 && (sized || within_reach.count_ones() >= demand);
            if can_join {
                continue;
            }
            let apart = free & !region & !self.board.foes[cell] & !self.areas.rivals[cell];
            if flood(class, apart, &self.board.link).count_ones() < demand {
                return false;
            }
        }
        true
    }

    /// The sizes the difference clues leave a region that holds `cells`, as
    /// far as the regions chosen so far settle them.
    fn sizes_left(&self, cells: u64) -> Sizes {
        indices(cells & self.differences.ends)
            .fold(ANY_SIZE, |sizes, cell| sizes & self.allowed[cell])
    }

    /// Holds `region`, now finished, to its difference clues: it must have
    /// a size the regions before it left it, and it leaves the region across
    /// each of its marked sides the sizes that differ from its own as the
    /// side asks. Returns `false` when that cannot be, which may leave some
    /// of `allowed` narrowed for the caller to restore.
    ///
    /// A clue with both cells in the region is a difference of zero and
    /// holds, since cells with any other difference never share a region.
    fn settle_differences(&mut self, region: u64, rest: u64) -> bool {
        if region & self.differences.ends == 0 {
            return true;
        }
        let count = region.count_ones();
        if self.sizes_left(region) & sizes_between(count, count) == 0 {
            return false;
        }
        for &(low, high, difference) in &self.differences.clues {
            // A cell across a side whose region came earlier has already
            // had its say, in the sizes just looked at.
            let across = match (region >> low & 1, region >> high & 1) {
                (1, 0) => high,
                (0, 1) => low,
                _ => continue,
            };
            if rest >> across & 1 == 0 {
                continue;
            }
            let sizes = self.allowed[across];
            self.narrowed.push((across, sizes));
            self.allowed[across] = sizes & sizes_across(count, difference);
            if self.allowed[across] == 0 {
                return false;
            }
        }
        true
    }

    /// Fixes `region` and divides what is left.
    fn place(&mut self, free: u64, region: u64) {
        let rest = free & !region;
        let narrowed = self.narrowed.len();
        if self.settle_differences(region, rest) && self.can_divide(rest) {
            self.regions.push(region);
            self.divide(rest);
            self.regions.pop();
        }
        for (cell, sizes) in self.narrowed.drain(narrowed..).rev() {
            self.allowed[cell] = sizes;
        }
    }
}
