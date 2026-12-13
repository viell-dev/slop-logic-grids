//! Search for the answers to a puzzle.
//!
//! The current rules never relate a color to an edge: the color rule and the
//! color relations read only colors, and the region rules read only edges. The
//! set of answers is therefore every valid coloring paired with every valid way
//! of drawing the borders, and the two halves are found separately. Keeping
//! them apart matters for the result as well as the speed, because a puzzle
//! with thousands of colorings and no valid borders is then recognized as
//! unsolvable instead of exhausting the search. A rule that ties colors to
//! borders will need a joint search.
//!
//! A half the puzzle's answers leave out has exactly one value, the empty one,
//! so it adds no answers and is never searched.
//!
//! Colorings are derived directly. Borders are found by a bounded search over
//! partitions of the board into regions. A required shape restricts the
//! search to legal placements of that shape. Filtering a few size-only
//! answers could miss a later partition that satisfies the shape rule.

use crate::puzzle::{
    Answer, CellId, Color, EdgeState, Grid, MAX_CELLS, Puzzle, RegionShape, Relation, SHAPE_SIDE,
    Transformations,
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
/// Answers are compared by the cell colors and edge states that the puzzle's
/// [`AnswerMode`](crate::AnswerMode) includes, and by nothing else. The search
/// visits at most `node_limit` nodes; when that is not enough to settle the
/// question the result is [`Status::Inconclusive`], never a guess. A puzzle
/// whose clues contradict each other outright is recognized as unsolvable
/// whatever the budget, and colors never need the budget at all.
#[must_use]
pub fn solve(puzzle: &Puzzle, node_limit: u64) -> Analysis {
    let mode = puzzle.answer_mode();
    let board = Board::new(puzzle);
    let colorings = if mode.uses_colors() {
        colorings(puzzle, &board)
    } else {
        vec![Coloring { blue: 0, yellow: 0 }]
    };
    let Some(coloring) = colorings.first() else {
        return Analysis {
            status: Status::None,
            solutions: Vec::new(),
        };
    };

    // A second coloring already makes a second answer, so one way of drawing
    // the borders is then enough.
    let wanted = if colorings.len() > 1 { 1 } else { 2 };
    let (partitions, exhausted) = if mode.uses_borders() {
        board.partitions(puzzle, wanted, node_limit)
    } else {
        (vec![Vec::new()], false)
    };

    let answer = |coloring: &Coloring, partition: &[u64]| answer(puzzle, coloring, partition);
    let (status, solutions) = match (colorings.as_slice(), partitions.as_slice()) {
        (_, []) if exhausted => (Status::Inconclusive, Vec::new()),
        (_, []) => (Status::None, Vec::new()),
        ([first, second, ..], [partition, ..]) => (
            Status::Multiple,
            vec![answer(first, partition), answer(second, partition)],
        ),
        (_, [first, second, ..]) => (
            Status::Multiple,
            vec![answer(coloring, first), answer(coloring, second)],
        ),
        (_, [partition]) if exhausted => (Status::Inconclusive, vec![answer(coloring, partition)]),
        (_, [partition]) => (Status::Unique, vec![answer(coloring, partition)]),
    };
    Analysis { status, solutions }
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
    /// separated from it by a border clue.
    link: [u64; MAX_CELLS],
    /// For each cell, the cells that open clues tie to it, itself included.
    /// These always end up in one region, so the search moves them together.
    class: [u64; MAX_CELLS],
    /// For each cell, the cells a border clue separates from its class.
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
        for &(low, high, state) in puzzle.edge_clues() {
            let (low_index, high_index) = (usize::from(low), usize::from(high));
            match state {
                EdgeState::Open => {
                    tied[low_index] |= bit(high);
                    tied[high_index] |= bit(low);
                }
                EdgeState::Border => {
                    link[low_index] &= !bit(high);
                    link[high_index] &= !bit(low);
                    split[low_index] |= bit(high);
                    split[high_index] |= bit(low);
                }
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

    /// Whether `region` could be a region of an answer as far as the board
    /// and the edge clues go: it lies on active cells, takes the cells that
    /// open clues tie together all or none, and holds no two cells that a
    /// border clue separates.
    fn allows(&self, region: u64) -> bool {
        region & !self.cells == 0
            && indices(region)
                .all(|cell| self.class[cell] & !region == 0 && self.foes[cell] & region == 0)
    }

    /// Finds up to `wanted` different ways of dividing the board into regions
    /// that respect the edge clues, the region size, and the region shape of
    /// `puzzle`, visiting at most `node_limit` search nodes. Returns them with
    /// whether the budget ran out before the search could finish.
    fn partitions(&self, puzzle: &Puzzle, wanted: usize, node_limit: u64) -> (Vec<Vec<u64>>, bool) {
        let rules = puzzle.rules();
        let size = rules.region_size.map(u32::from);
        let shape = rules
            .region_shape
            .map(|shape| Placements::new(self, puzzle.grid(), shape));

        // Clues and rules that contradict each other wherever the regions fall
        // are settled here. The search would otherwise meet them again in
        // every branch and could run out of budget on a question with a plain
        // answer. A shape that fits nowhere, or nowhere that some cell needs
        // it, is settled the same way by the first call of `can_divide`.
        let contradiction = indices(self.cells).any(|cell| {
            let class = self.class[cell];
            class & self.foes[cell] != 0 || size.is_some_and(|size| class.count_ones() > size)
        }) || shape
            .as_ref()
            .is_some_and(|shape| size.is_some_and(|size| size != shape.size));
        let mut search = Search {
            board: self,
            // Every region of the required shape has its number of cells.
            size: shape.as_ref().map_or(size, |shape| Some(shape.size)),
            shape: shape.as_ref(),
            wanted,
            nodes_left: node_limit,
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
        let side = usize::from(SHAPE_SIDE);
        let (width, height) = (usize::from(grid.width()), usize::from(grid.height()));
        let mut starting_at = [[0; TURNS]; MAX_CELLS];
        for (turn, outline) in turns(shape).into_iter().enumerate() {
            for top in 0..height {
                for left in 0..width {
                    // The turned shape with its corner on this cell, unless it
                    // would stick out of the board.
                    let region = indices(outline).try_fold(0_u64, |region, cell| {
                        let (x, y) = (left + cell % side, top + cell / side);
                        (x < width && y < height).then(|| region | 1 << (y * width + x))
                    });
                    if let Some(region) = region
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

/// Combines a coloring and a division into regions into an answer, keeping
/// only the kinds of variable the puzzle's answers have.
fn answer(puzzle: &Puzzle, coloring: &Coloring, partition: &[u64]) -> Answer {
    let grid = puzzle.grid();
    let mode = puzzle.answer_mode();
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
    Answer { colors, edges }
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
        let mut same = [0; MAX_CELLS];
        // The alternating rule is a "different" relation on every shared side.
        let mut different = if puzzle.rules().alternate {
            board.adjacent
        } else {
            [0; MAX_CELLS]
        };
        for &(low, high, relation) in puzzle.relations() {
            let pairs = match relation {
                Relation::Same => &mut same,
                Relation::Different => &mut different,
            };
            pairs[usize::from(low)] |= bit(high);
            pairs[usize::from(high)] |= bit(low);
        }
        Self { same, different }
    }

    /// For each cell, the cells whose color its own color settles directly.
    fn bound(&self) -> [u64; MAX_CELLS] {
        std::array::from_fn(|cell| self.same[cell] | self.different[cell])
    }
}

/// A complete coloring: the cells of each color.
#[derive(Clone, Copy)]
struct Coloring {
    blue: u64,
    yellow: u64,
}

impl Coloring {
    /// Colors `cell` and everything whose color follows from it. Returns
    /// `false` when a cell would need both colors.
    fn paint(&mut self, cell: usize, color: Color, pairs: &Pairs) -> bool {
        let mut pending = vec![(cell, color)];
        while let Some((cell, color)) = pending.pop() {
            let (mine, other) = match color {
                Color::Blue => (&mut self.blue, self.yellow),
                Color::Yellow => (&mut self.yellow, self.blue),
            };
            if other & (1 << cell) != 0 {
                return false;
            }
            if *mine & (1 << cell) != 0 {
                continue;
            }
            *mine |= 1 << cell;
            pending.extend(indices(pairs.same[cell]).map(|next| (next, color)));
            pending.extend(indices(pairs.different[cell]).map(|next| (next, color.opposite())));
        }
        true
    }
}

/// Finds a valid coloring and, when there is more than one, a second.
///
/// The alternating rule and the relations each tie the colors of two cells, so
/// one cell's color settles every cell tied to it, directly or through others.
/// Each such group of cells has no coloring when its ties or clues contradict
/// one another, one when a clue fixes it, and two mirror images otherwise. A
/// cell tied to nothing is a group of its own. No search is needed.
fn colorings(puzzle: &Puzzle, board: &Board) -> Vec<Coloring> {
    let pairs = Pairs::new(puzzle, board);
    let mut given = Coloring { blue: 0, yellow: 0 };
    for &(cell, color) in puzzle.color_clues() {
        if !given.paint(usize::from(cell), color, &pairs) {
            return Vec::new();
        }
    }

    // Painting a cell visits every tie of its whole group, so a group that
    // contradicts itself is found here whether or not a clue reaches it.
    let mut first = given;
    for cell in indices(board.cells) {
        if (first.blue | first.yellow) & (1 << cell) == 0 && !first.paint(cell, Color::Blue, &pairs)
        {
            return Vec::new();
        }
    }

    // Any cell the clues leave undecided can take the other color, along with
    // the cells whose colors follow from it.
    let undecided = board.cells & !(given.blue | given.yellow);
    let Some(free) = indices(undecided).next() else {
        return vec![first];
    };
    let group = flood(1 << free, board.cells, &pairs.bound());
    let second = Coloring {
        blue: (first.blue & !group) | (first.yellow & group),
        yellow: (first.yellow & !group) | (first.blue & group),
    };
    vec![first, second]
}

/// A depth-first search over divisions of the board into regions.
///
/// Each step takes the lowest cell not yet in a region and tries every region
/// that could contain it. Since that cell belongs to exactly one region of any
/// division, every division is reached along exactly one path and no two
/// results are the same.
struct Search<'a> {
    board: &'a Board,
    size: Option<u32>,
    /// The regions to choose from when the puzzle requires a shape.
    shape: Option<&'a Placements>,
    wanted: usize,
    nodes_left: u64,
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
        if self.nodes_left == 0 {
            self.exhausted = true;
            return false;
        }
        self.nodes_left -= 1;
        true
    }

    /// Whether `free` could still be divided into regions of the required
    /// size and shape: every cell must have a region of the shape to lie in,
    /// and each group of cells that can reach one another must hold a whole
    /// number of regions.
    fn can_divide(&self, free: u64) -> bool {
        if self.shape.is_some_and(|shape| !shape.cover(free)) {
            return false;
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
        let seed = free.trailing_zeros() as usize;
        let Some(shape) = self.shape else {
            self.grow(
                free,
                self.board.class[seed],
                self.board.foes[seed],
                self.board.reach[seed],
                0,
            );
            return;
        };
        // Every cell below the seed is taken, so the seed is the lowest cell
        // of its region, which leaves one region to try for each way of
        // turning the shape.
        for region in shape.starting_at[seed] {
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
    /// `foes` holds the cells a border clue separates from the region and
    /// `reach` the cells its members link to. Each step decides one cell on the
    /// region's rim: first every region with it, then every region without it.
    fn grow(&mut self, free: u64, region: u64, foes: u64, reach: u64, mut barred: u64) {
        match self.size {
            Some(size) if region.count_ones() == size => {
                self.place(free, region);
                return;
            }
            Some(_) => {}
            // Without a size rule the region may stop here or keep growing.
            None => {
                self.place(free, region);
                if self.finished() {
                    return;
                }
            }
        }
        loop {
            let open = free & !barred & !foes;
            if let Some(size) = self.size
                && flood(region, open, &self.board.link).count_ones() < size
            {
                return;
            }
            let rim = reach & open & !region;
            if rim == 0 || !self.spend() {
                return;
            }
            let next = rim.trailing_zeros() as usize;
            let class = self.board.class[next];
            let grown = region | class;
            let fits = self.size.is_none_or(|size| grown.count_ones() <= size);
            if fits && class & foes == 0 {
                self.grow(
                    free,
                    grown,
                    foes | self.board.foes[next],
                    reach | self.board.reach[next],
                    barred,
                );
                if self.finished() {
                    return;
                }
            }
            barred |= class;
        }
    }

    /// Fixes `region` and divides what is left.
    fn place(&mut self, free: u64, region: u64) {
        let rest = free & !region;
        if self.can_divide(rest) {
            self.regions.push(region);
            self.divide(rest);
            self.regions.pop();
        }
    }
}
