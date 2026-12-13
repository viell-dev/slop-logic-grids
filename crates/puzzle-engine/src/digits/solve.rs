//! The search for answers to a digit puzzle.
//!
//! Every cell keeps the set of digits it can still hold. Placing a digit
//! removes it from the cells that share a group with its cell, a cell left
//! with one digit takes it, and a digit left with one cell in a group that
//! holds every digit goes there. Those steps need no choice and no budget.
//! Where they stop, the search picks the open cell with the fewest digits
//! left and tries each in turn, counting one node per digit tried.
//!
//! Only a group with as many cells as the puzzle has digits holds every
//! digit. A shorter group keeps its digits apart and asks for nothing more,
//! so no digit is ever placed because such a group lacks it. Custom groups
//! add to the cells a cell shares a group with and, when full, to the groups
//! searched for a digit's last cell; a group listed again, or one with the
//! cells of a row, column or box, adds nothing. A puzzle without custom
//! groups is searched exactly as before they existed.
//!
//! # Run clues
//!
//! Where a set of digits decides the shading, the run clues are part of the
//! same search. A cell whose remaining digits all shade is shaded, one with
//! none that shades is unshaded, and any other is undecided. Each clued line
//! keeps the shadings of its cells that hold its runs; those the decided
//! cells still allow say which undecided cells are shaded in all of them or
//! in none, and such a cell loses the digits that would shade it otherwise.
//! That needs no choice and no budget, runs with the steps above until none
//! of them changes anything, and so reaches every digit tried: a board is
//! never completed first and compared with the clues afterwards. A complete
//! board has every cell decided, so each clued line holds exactly its runs.
//!
//! Where no digit decides the shading, the digits and the shading share no
//! rule. An answer is then any answer of the digits beside any shading that
//! holds the runs, so the two are searched one after the other within the
//! one budget, the shading with the same line reasoning over cells that are
//! shaded, unshaded, or undecided, and one node per value tried in an
//! undecided cell. The puzzle has no answer when either has none, one when
//! both have one, and several otherwise.
//!
//! A puzzle without shading is searched exactly as before shading existed.

use super::{DigitAnswer, DigitPuzzle, DigitShading, MAX_DIGIT_CELLS, RunLine};
use crate::puzzle::CellId;
use crate::solve::Status;

/// The result of analyzing a digit puzzle.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DigitAnalysis {
    /// What the search established.
    pub status: Status,
    /// The answers found: none for [`Status::None`], one for
    /// [`Status::Unique`], two different ones for [`Status::Multiple`], and
    /// none or one for [`Status::Inconclusive`].
    pub solutions: Vec<DigitAnswer>,
}

/// Looks for an answer to `puzzle` and for a second, different one.
///
/// Answers are compared by the digits of their cells, and by which cells
/// are shaded where the shading is an answer value of its own
/// ([`DigitPuzzle::has_independent_shading`]), and by nothing else. The
/// search tries at most `node_limit` digits in cells where the givens
/// leave a choice; when that is not enough to settle the question the result
/// is [`Status::Inconclusive`], never a guess. Whatever follows from the
/// givens without a choice costs nothing, so givens that repeat a digit in a
/// group are recognized as unsolvable whatever the budget, and so is a
/// puzzle that placing forced digits alone completes as having one answer.
///
/// Run clues of a puzzle with shading narrow the search as it goes and are
/// never applied to finished boards alone. What follows from them without a
/// choice costs nothing either, so a clue no line can hold is recognized
/// whatever the budget. Shading that is an answer value of its own costs
/// one node per value tried in a cell the clues leave undecided, out of the
/// same budget, after the digits.
#[must_use]
pub fn solve_digits(puzzle: &DigitPuzzle, node_limit: u64) -> DigitAnalysis {
    if let Some(shading) = puzzle.shading()
        && !totals_agree(puzzle.side(), shading)
    {
        return DigitAnalysis {
            status: Status::None,
            solutions: Vec::new(),
        };
    }
    let mut search = Search::new(puzzle, node_limit, 2);
    search.run(puzzle.givens());
    let boards: Vec<Vec<(CellId, u8)>> = search
        .found
        .iter()
        .map(|digits| {
            (0..)
                .zip(digits[..puzzle.cell_count()].iter().copied())
                .collect()
        })
        .collect();

    let independent = puzzle.shading().filter(|shading| shading.is_independent());
    let Some(shading) = independent else {
        let status = match boards.len() {
            2.. => Status::Multiple,
            _ if search.exhausted => Status::Inconclusive,
            1 => Status::Unique,
            0 => Status::None,
        };
        let solutions = boards
            .into_iter()
            .map(|digits| DigitAnswer {
                digits,
                shaded: None,
            })
            .collect();
        return DigitAnalysis { status, solutions };
    };

    // The shading shares no rule with the digits, so the answers are every
    // board of digits beside every shading that holds the runs.
    let mut layer = ShadeSearch::new(puzzle.side(), shading, search.nodes_left, 2);
    layer.run();
    let shadings: Vec<Vec<CellId>> = layer.found.iter().map(|&shaded| cells_of(shaded)).collect();
    let pair = |board: usize, shading: usize| DigitAnswer {
        digits: boards[board].clone(),
        shaded: Some(shadings[shading].clone()),
    };
    let none = |found: usize, exhausted: bool| found == 0 && !exhausted;
    let (status, solutions) =
        if none(boards.len(), search.exhausted) || none(shadings.len(), layer.exhausted) {
            (Status::None, Vec::new())
        } else if boards.is_empty() || shadings.is_empty() {
            (Status::Inconclusive, Vec::new())
        } else if boards.len() + shadings.len() > 2 {
            // A second board makes a second answer with the first shading, and
            // so the same one whether or not the budget reached a second
            // shading. Only one board leaves the second shading to tell them
            // apart.
            let second = if boards.len() > 1 {
                pair(1, 0)
            } else {
                pair(0, 1)
            };
            (Status::Multiple, vec![pair(0, 0), second])
        } else if search.exhausted || layer.exhausted {
            (Status::Inconclusive, vec![pair(0, 0)])
        } else {
            (Status::Unique, vec![pair(0, 0)])
        };
    DigitAnalysis { status, solutions }
}

/// The cells of a set, in ascending order.
fn cells_of(mut set: u128) -> Vec<CellId> {
    let mut cells = Vec::new();
    while set != 0 {
        // A board has at most 81 cells.
        cells.push(CellId::try_from(set.trailing_zeros()).unwrap_or(CellId::MAX));
        set &= set - 1;
    }
    cells
}

/// A row or column with a run clue.
struct Line {
    /// The cells of the line in order, the first of them at bit 0 of every
    /// pattern.
    cells: Vec<CellId>,
    /// Every way of shading the cells that holds exactly the runs of the
    /// clue, one bit per cell.
    patterns: Vec<u16>,
}

/// Every row and column contains each digit once. A linked line must therefore
/// shade exactly as many cells as there are selected digits, even when the
/// clue would fit on an independent line. Independent rows and columns still
/// have to agree on the total shaded area, allowing for unspecified lines.
fn totals_agree(side: u8, shading: &DigitShading) -> bool {
    let rows = shading.rows();
    let columns = shading.columns();
    let total = |runs: &[u8]| runs.iter().copied().map(usize::from).sum::<usize>();
    if let Some(digits) = shading.digits() {
        return rows
            .iter()
            .chain(columns)
            .flatten()
            .all(|runs| total(runs) == digits.len());
    }
    let range = |lines: &[RunLine]| {
        let min: usize = lines.iter().flatten().map(|runs| total(runs)).sum();
        let unknown = lines.iter().filter(|line| line.is_none()).count();
        (min, min + unknown * usize::from(side))
    };
    let (row_min, row_max) = range(rows);
    let (column_min, column_max) = range(columns);
    row_min <= column_max && column_min <= row_max
}

/// The rows and then the columns of a board that have a run clue.
fn clued_lines(side: u8, shading: &DigitShading) -> Vec<Line> {
    let rows = (0..side).zip(shading.rows()).map(|(row, clue)| {
        let cells = (0..side).map(|column| CellId::from(row * side + column));
        (cells.collect(), clue)
    });
    let columns = (0..side).zip(shading.columns()).map(|(column, clue)| {
        let cells = (0..side).map(|row| CellId::from(row * side + column));
        (cells.collect(), clue)
    });
    rows.chain(columns)
        .filter_map(|(cells, clue): (Vec<CellId>, &RunLine)| {
            let clue = clue.as_ref()?;
            let patterns = (0..1_u16 << side)
                .filter(|&pattern| holds_runs(pattern, side, clue))
                .collect();
            Some(Line { cells, patterns })
        })
        .collect()
}

/// Whether a way of shading a line of `side` cells holds exactly the runs
/// listed, in order.
fn holds_runs(pattern: u16, side: u8, clue: &[u8]) -> bool {
    let mut expected = clue.iter();
    let mut length = 0_u8;
    // One step past the end closes a run that reaches it.
    for position in 0..=side {
        if position < side && pattern >> position & 1 == 1 {
            length += 1;
        } else if length > 0 {
            if expected.next() != Some(&length) {
                return false;
            }
            length = 0;
        }
    }
    expected.next().is_none()
}

/// The cells of a line that are shaded in every pattern that keeps the
/// decided cells as they are, and those shaded in at least one, as
/// `(every, some)` with one bit per cell of the line. Nothing when no
/// pattern keeps them.
fn agreed(line: &Line, shaded: u16, unshaded: u16) -> Option<(u16, u16)> {
    let (mut every, mut some, mut fits) = (u16::MAX, 0_u16, false);
    for &pattern in &line.patterns {
        if pattern & shaded == shaded && pattern & unshaded == 0 {
            every &= pattern;
            some |= pattern;
            fits = true;
        }
    }
    fits.then_some((every, some))
}

/// The search for shadings that hold the run clues, where no digit decides
/// which cells are shaded.
struct ShadeSearch {
    lines: Vec<Line>,
    /// Every cell of the board, one bit per cell.
    board: u128,
    /// The cells of the clued lines.
    clued: u128,
    nodes_left: u64,
    /// Whether the budget ran out with part of the search unseen.
    exhausted: bool,
    /// How many shadings end the search.
    wanted: usize,
    /// The shaded cells of each shading found, at most as many as wanted.
    found: Vec<u128>,
}

impl ShadeSearch {
    fn new(side: u8, shading: &DigitShading, node_limit: u64, wanted: usize) -> Self {
        let lines = clued_lines(side, shading);
        let clued = lines
            .iter()
            .flat_map(|line| &line.cells)
            .fold(0_u128, |cells, &cell| cells | 1 << cell);
        Self {
            lines,
            board: (1_u128 << (u32::from(side) * u32::from(side))) - 1,
            clued,
            nodes_left: node_limit,
            exhausted: false,
            wanted,
            found: Vec::new(),
        }
    }

    fn run(&mut self) {
        self.explore(0, 0);
    }

    /// Decides every cell the clues decide, given the cells already shaded
    /// and unshaded. Returns whether every clued line can still hold its
    /// runs.
    fn settle(&self, shaded: &mut u128, unshaded: &mut u128) -> bool {
        loop {
            let before = (*shaded, *unshaded);
            for line in &self.lines {
                let (mut on, mut off) = (0_u16, 0_u16);
                for (position, &cell) in line.cells.iter().enumerate() {
                    on |= u16::from(*shaded >> cell & 1 == 1) << position;
                    off |= u16::from(*unshaded >> cell & 1 == 1) << position;
                }
                let Some((every, some)) = agreed(line, on, off) else {
                    return false;
                };
                for (position, &cell) in line.cells.iter().enumerate() {
                    if every >> position & 1 == 1 {
                        *shaded |= 1 << cell;
                    } else if some >> position & 1 == 0 {
                        *unshaded |= 1 << cell;
                    }
                }
            }
            if before == (*shaded, *unshaded) {
                return true;
            }
        }
    }

    /// Completes a shading in every way the budget allows, stopping at the
    /// last one wanted. Returns whether the search should go on.
    fn explore(&mut self, mut shaded: u128, mut unshaded: u128) -> bool {
        if !self.settle(&mut shaded, &mut unshaded) {
            return true;
        }
        let open = self.board & !(shaded | unshaded);
        if open == 0 {
            self.found.push(shaded);
            return self.found.len() < self.wanted;
        }
        // A cell of a clued line first: the cells of no clued line are free
        // and cannot end in a contradiction.
        let choice = if open & self.clued == 0 {
            open
        } else {
            open & self.clued
        };
        let cell = 1_u128 << choice.trailing_zeros();
        for (with, without) in [(cell, 0), (0, cell)] {
            if self.nodes_left == 0 {
                self.exhausted = true;
                return false;
            }
            self.nodes_left -= 1;
            if !self.explore(shaded | with, unshaded | without) {
                return false;
            }
        }
        true
    }
}

/// Whether a board can be completed, as far as a budget could tell.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Completion {
    /// At least one answer keeps every digit on the board.
    Exists,
    /// No answer keeps every digit on the board.
    None,
    /// The budget ran out before an answer was found or ruled out.
    Unknown,
}

/// Looks for one answer to `puzzle` that also keeps `entries`, digits in
/// cells without a given, and stops at the first.
///
/// The search is that of [`solve_digits`] with the entries placed after the
/// givens, so it costs nothing where no choice is left and one node per digit
/// tried otherwise. Returns what it established with the part of
/// `node_limit` it did not use.
pub(super) fn find_completion(
    puzzle: &DigitPuzzle,
    entries: &[(CellId, u8)],
    node_limit: u64,
) -> (Completion, u64) {
    let mut search = Search::new(puzzle, node_limit, 1);
    search.run(puzzle.givens().iter().chain(entries));
    let completion = if !search.found.is_empty() {
        Completion::Exists
    } else if search.exhausted {
        Completion::Unknown
    } else {
        Completion::None
    };
    (completion, search.nodes_left)
}

/// The digits placed so far and those each cell can still hold.
#[derive(Clone)]
struct State {
    /// The digit of each cell, or zero while it is open.
    digits: [u8; MAX_DIGIT_CELLS],
    /// The digits each cell can hold, one bit per digit from bit 0 for 1. A
    /// filled cell keeps the bit of its digit alone.
    options: [u16; MAX_DIGIT_CELLS],
    /// The number of open cells.
    open: usize,
}

impl State {
    fn new(puzzle: &DigitPuzzle) -> Self {
        let every = (1_u16 << puzzle.side()) - 1;
        let mut options = [0; MAX_DIGIT_CELLS];
        options[..puzzle.cell_count()].fill(every);
        Self {
            digits: [0; MAX_DIGIT_CELLS],
            options,
            open: puzzle.cell_count(),
        }
    }
}

/// The digit a set of one option stands for.
pub(super) fn only_digit(options: u16) -> u8 {
    // A set of digits has at most nine bits.
    u8::try_from(options.trailing_zeros()).unwrap_or(u8::MAX) + 1
}

struct Search<'a> {
    puzzle: &'a DigitPuzzle,
    /// For each cell, the other cells of its groups, one bit per cell.
    peers: Vec<u128>,
    /// The cells of each different group that holds every digit: the rows,
    /// columns, and boxes, then the full custom groups that repeat none.
    full: Vec<&'a [CellId]>,
    /// The digits whose cells are shaded, one bit per digit as in
    /// [`State::options`], where a set of digits decides the shading.
    shades: u16,
    /// The clued rows and columns, where a set of digits decides the
    /// shading. None otherwise.
    lines: Vec<Line>,
    nodes_left: u64,
    /// Whether the budget ran out with part of the search unseen.
    exhausted: bool,
    /// How many complete boards end the search.
    wanted: usize,
    /// The complete boards found, at most as many as are wanted.
    found: Vec<[u8; MAX_DIGIT_CELLS]>,
    /// Cells waiting to take the one digit left to them. Empty between
    /// calls; kept here to be reused.
    forced: Vec<(CellId, u8)>,
}

impl<'a> Search<'a> {
    fn new(puzzle: &'a DigitPuzzle, node_limit: u64, wanted: usize) -> Self {
        let mut peers = vec![0_u128; puzzle.cell_count()];
        let mut full = Vec::new();
        let mut full_members = Vec::new();
        for group in puzzle.groups() {
            let members = group
                .cells()
                .iter()
                .fold(0_u128, |members, &cell| members | 1 << cell);
            for &cell in group.cells() {
                peers[usize::from(cell)] |= members & !(1 << cell);
            }
            if puzzle.is_full(group) && !full_members.contains(&members) {
                full_members.push(members);
                full.push(group.cells());
            }
        }
        let linked = puzzle
            .shading()
            .and_then(|shading| Some((shading, shading.digits()?)));
        let (shades, lines) = linked.map_or((0, Vec::new()), |(shading, digits)| {
            let shades = digits
                .iter()
                .fold(0_u16, |set, digit| set | 1 << (digit - 1));
            (shades, clued_lines(puzzle.side(), shading))
        });
        Self {
            puzzle,
            peers,
            full,
            shades,
            lines,
            nodes_left: node_limit,
            exhausted: false,
            wanted,
            found: Vec::new(),
            forced: Vec::new(),
        }
    }

    /// Places the digits listed on an empty board and completes it in every
    /// way the budget allows, until as many boards are found as are wanted.
    fn run<'b>(&mut self, placed: impl IntoIterator<Item = &'b (CellId, u8)>) {
        let mut state = State::new(self.puzzle);
        let consistent = placed
            .into_iter()
            .all(|&(cell, digit)| self.place(&mut state, cell, digit))
            && self.settle(&mut state);
        if consistent {
            self.explore(&state);
        }
    }

    /// Puts `digit` in `cell` and follows every cell that is left with one
    /// digit by it. Returns whether the board is still free of
    /// contradictions; the state is of no further use when it is not.
    fn place(&mut self, state: &mut State, cell: CellId, digit: u8) -> bool {
        self.forced.clear();
        self.forced.push((cell, digit));
        while let Some((cell, digit)) = self.forced.pop() {
            let at = usize::from(cell);
            let bit = 1_u16 << (digit - 1);
            if state.digits[at] == digit {
                continue;
            }
            if state.digits[at] != 0 || state.options[at] & bit == 0 {
                return false;
            }
            state.digits[at] = digit;
            state.options[at] = bit;
            state.open -= 1;

            let mut peers = self.peers[at];
            while peers != 0 {
                // A board has at most 81 cells.
                let peer = CellId::try_from(peers.trailing_zeros()).unwrap_or(CellId::MAX);
                peers &= peers - 1;
                let options = &mut state.options[usize::from(peer)];
                if *options & bit == 0 {
                    continue;
                }
                *options &= !bit;
                match options.count_ones() {
                    // The peer held the digit itself or has none left.
                    0 => return false,
                    1 => self.forced.push((peer, only_digit(*options))),
                    _ => {}
                }
            }
        }
        true
    }

    /// Narrows the cells of every clued line to the digits its run clue
    /// still allows them. A cell shaded in every way of shading the line
    /// that the decided cells allow keeps only digits that shade, and a
    /// cell shaded in none of them keeps only the others. Returns whether
    /// the board is still free of contradictions, and sets `changed` when a
    /// cell lost a digit.
    fn shade_lines(&mut self, state: &mut State, changed: &mut bool) -> bool {
        let shades = self.shades;
        for index in 0..self.lines.len() {
            let line = &self.lines[index];
            let (mut on, mut off) = (0_u16, 0_u16);
            for (position, &cell) in line.cells.iter().enumerate() {
                let options = state.options[usize::from(cell)];
                on |= u16::from(options & !shades == 0) << position;
                off |= u16::from(options & shades == 0) << position;
            }
            let Some((every, some)) = agreed(line, on, off) else {
                return false;
            };
            for position in 0..self.lines[index].cells.len() {
                let keep = if every >> position & 1 == 1 {
                    shades
                } else if some >> position & 1 == 0 {
                    !shades
                } else {
                    continue;
                };
                let cell = self.lines[index].cells[position];
                let options = state.options[usize::from(cell)];
                let kept = options & keep;
                if kept == options {
                    continue;
                }
                if kept == 0 {
                    return false;
                }
                // Only an open cell has a digit to lose.
                *changed = true;
                state.options[usize::from(cell)] = kept;
                // One bit is one digit left, which the cell takes.
                if kept.is_power_of_two() && !self.place(state, cell, only_digit(kept)) {
                    return false;
                }
            }
        }
        true
    }

    /// Places every digit that has one cell left in a group that holds
    /// every digit, and narrows the cells of every clued line to the digits
    /// its run clue allows, until neither changes anything. Returns whether
    /// the board is still free of contradictions.
    fn settle(&mut self, state: &mut State) -> bool {
        let side = self.puzzle.side();
        loop {
            let mut changed = false;
            for index in 0..self.full.len() {
                let cells = self.full[index];
                for digit in 1..=side {
                    let bit = 1_u16 << (digit - 1);
                    let mut places = cells
                        .iter()
                        .filter(|&&cell| state.options[usize::from(cell)] & bit != 0);
                    match (places.next(), places.next()) {
                        (None, _) => return false,
                        (Some(&cell), None) if state.digits[usize::from(cell)] == 0 => {
                            if !self.place(state, cell, digit) {
                                return false;
                            }
                            changed = true;
                        }
                        _ => {}
                    }
                }
            }
            if !self.shade_lines(state, &mut changed) {
                return false;
            }
            if !changed {
                return true;
            }
        }
    }

    /// Completes `state` in every way the budget allows, stopping at the
    /// last complete board wanted. Returns whether the search should go on.
    fn explore(&mut self, state: &State) -> bool {
        if state.open == 0 {
            self.found.push(state.digits);
            return self.found.len() < self.wanted;
        }
        // Every open cell has at least two digits left, since a cell with
        // one has taken it.
        let cells = 0..self.puzzle.cell_count();
        let Some(at) = cells
            .filter(|&at| state.digits[at] == 0)
            .min_by_key(|&at| state.options[at].count_ones())
        else {
            return true;
        };
        // A board has at most 81 cells.
        let cell = CellId::try_from(at).unwrap_or(CellId::MAX);
        let mut options = state.options[at];
        while options != 0 {
            let digit = only_digit(options);
            options &= options - 1;
            if self.nodes_left == 0 {
                self.exhausted = true;
                return false;
            }
            self.nodes_left -= 1;
            let mut next = state.clone();
            if self.place(&mut next, cell, digit) && self.settle(&mut next) && !self.explore(&next)
            {
                return false;
            }
        }
        true
    }
}
