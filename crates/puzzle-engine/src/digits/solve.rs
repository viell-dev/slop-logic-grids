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

use super::{DigitAnswer, DigitPuzzle, MAX_DIGIT_CELLS};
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
/// Answers are compared by the digits of their cells and by nothing else.
/// The search tries at most `node_limit` digits in cells where the givens
/// leave a choice; when that is not enough to settle the question the result
/// is [`Status::Inconclusive`], never a guess. Whatever follows from the
/// givens without a choice costs nothing, so givens that repeat a digit in a
/// group are recognized as unsolvable whatever the budget, and so is a
/// puzzle that placing forced digits alone completes as having one answer.
#[must_use]
pub fn solve_digits(puzzle: &DigitPuzzle, node_limit: u64) -> DigitAnalysis {
    let mut search = Search::new(puzzle, node_limit, 2);
    search.run(puzzle.givens());

    let status = match search.found.len() {
        2.. => Status::Multiple,
        _ if search.exhausted => Status::Inconclusive,
        1 => Status::Unique,
        0 => Status::None,
    };
    let solutions = search
        .found
        .iter()
        .map(|digits| DigitAnswer {
            digits: (0..)
                .zip(digits[..puzzle.cell_count()].iter().copied())
                .collect(),
        })
        .collect();
    DigitAnalysis { status, solutions }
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
        Self {
            puzzle,
            peers,
            full,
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
                let peer = u8::try_from(peers.trailing_zeros()).unwrap_or(u8::MAX);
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

    /// Places every digit that has one cell left in a group that holds
    /// every digit, until no such group has such a digit. Returns whether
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
