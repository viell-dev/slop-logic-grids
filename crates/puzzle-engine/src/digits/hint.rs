//! One explained digit that follows from the board a player sees.
//!
//! The board is the givens and the digits the player has entered. Pencil
//! marks play no part. A cell can hold a digit while no cell it shares a
//! group with holds it, and nothing else narrows a cell down, so every step
//! can be checked against the digits on the board alone.
//!
//! A hint is given only for a board that can still be completed, which the
//! search of [`solve_digits`](super::solve_digits) establishes by finding one
//! answer that keeps every digit on the board. That answer is never read:
//! the digit of a hint comes from one of three proofs, tried in this order.
//!
//! 1. A *naked single*: every digit but one is held by a cell that shares a
//!    group with the cell.
//! 2. A *hidden single*: in a group that holds every digit once, one cell
//!    alone can still hold the digit. A group shorter than the side of the
//!    board asks for no digit and never gives one, though it rules digits
//!    out of its cells like any other.
//! 3. A *contradiction*: a cell can hold two digits, and putting one of them
//!    there forces naked and hidden singles, at most
//!    [`MAX_HINT_FORCED_STEPS`] of them, until a cell has no digit left or a
//!    group that holds every digit has no cell left for one. The cell
//!    therefore holds the other digit.
//!
//! None of them relies on the puzzle having one answer, and none compares
//! answers: a puzzle with several answers gets a hint wherever one of the
//! proofs applies, and none where they do not.
//!
//! None of them reads a run clue either, so a puzzle with shading gets no
//! hint at all rather than one that ignores part of its rules.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::solve::{Completion, find_completion, only_digit};
use super::{DigitPuzzle, MAX_DIGIT_CELLS, NO_HINTS_WITH_RUN_CLUES, group_name};
use crate::document::{Decoded, InputError, fail};
use crate::puzzle::CellId;

/// The most naked and hidden singles a contradiction follows from its
/// assumption before giving the assumption up.
pub const MAX_HINT_FORCED_STEPS: usize = 8;

/// The proof behind the digit of a hint.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum DigitTechnique {
    /// The cell can hold no other digit.
    NakedSingle,
    /// No other cell of a group that holds every digit can hold the digit.
    HiddenSingle,
    /// The only other digit the cell can hold leads to a contradiction.
    Contradiction,
}

impl DigitTechnique {
    /// The name of the technique in a response: `naked-single`,
    /// `hidden-single`, or `contradiction`.
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::NakedSingle => "naked-single",
            Self::HiddenSingle => "hidden-single",
            Self::Contradiction => "contradiction",
        }
    }
}

/// Why a board gets no hint.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum NoHintReason {
    /// Every cell holds a digit and no group repeats one.
    Complete,
    /// Two cells of a group hold the same digit.
    Conflict,
    /// No group repeats a digit, and still no answer keeps every digit on
    /// the board.
    Impossible,
    /// The board can be completed, and none of the three proofs gives a
    /// digit. Other reasoning may.
    Stuck,
    /// The budget ran out before the board was shown to have a completion,
    /// or before every contradiction was tried.
    Limit,
}

impl NoHintReason {
    /// The name of the reason in a response: `complete`, `conflict`,
    /// `impossible`, `stuck`, or `limit`.
    #[must_use]
    pub fn name(self) -> &'static str {
        match self {
            Self::Complete => "complete",
            Self::Conflict => "conflict",
            Self::Impossible => "impossible",
            Self::Stuck => "stuck",
            Self::Limit => "limit",
        }
    }
}

/// What [`hint_digits`] found for a board.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DigitHint {
    /// One digit that follows from the board.
    Step {
        /// The empty cell the digit belongs in.
        cell: CellId,
        /// The digit.
        digit: u8,
        /// The proof that gave it.
        technique: DigitTechnique,
        /// The proof in sentences, naming the cells by the column letters
        /// and row numbers shown on the board.
        message: String,
    },
    /// No digit, and why.
    NoHint {
        /// What stands in the way.
        reason: NoHintReason,
        /// The reason in sentences.
        message: String,
    },
}

impl DigitHint {
    /// Encodes the hint as a response of the request format:
    /// `{"status":"hint","cell":C,"digit":D,"technique":T,"message":M}` or
    /// `{"status":"no-hint","reason":R,"message":M}`.
    #[must_use]
    pub fn to_value(&self) -> Value {
        match self {
            Self::Step {
                cell,
                digit,
                technique,
                message,
            } => json!({
                "status": "hint",
                "cell": cell,
                "digit": digit,
                "technique": technique.name(),
                "message": message,
            }),
            Self::NoHint { reason, message } => json!({
                "status": "no-hint",
                "reason": reason.name(),
                "message": message,
            }),
        }
    }
}

/// Looks for one digit that follows from the givens of `puzzle` and from
/// `entries`, the digits a player has put in other cells as `(cell, digit)`
/// in any order.
///
/// The outcome is decided in a fixed order, so the same board always gets
/// the same hint, whatever the order of the entries:
///
/// 1. Two cells of a group holding one digit are a
///    [`NoHintReason::Conflict`], and a full board without one is
///    [`NoHintReason::Complete`].
/// 2. A board no answer keeps is [`NoHintReason::Impossible`]. Finding one
///    answer that keeps it is enough to go on, and costs what
///    [`solve_digits`](super::solve_digits) charges: nothing where no choice
///    is left and one node of `node_limit` per digit tried otherwise. A
///    budget too small to tell is a [`NoHintReason::Limit`].
/// 3. The first cell in the order of the board with one digit left is a
///    naked single.
/// 4. Otherwise the hidden single that leaves the fewest cells to rule out,
///    the first of them in the order of [`DigitPuzzle::groups`] and then of
///    the digits.
/// 5. Otherwise each digit of each cell with two digits left is assumed in
///    turn, in the order of the board and of the digits, for one node of
///    what is left of the budget each. The contradiction with the fewest
///    forced steps to explain wins, the first of them tried. When the budget
///    ends first, a contradiction already found is still given, and without
///    one the outcome is a [`NoHintReason::Limit`].
/// 6. Anything else is [`NoHintReason::Stuck`].
///
/// # Errors
///
/// Returns that hints are unavailable for a puzzle with shading, whose run
/// clues none of the proofs reads. Otherwise returns the first entry that
/// names a cell or a digit the board does not have, a cell listed before, or
/// the cell of a given.
pub fn hint_digits(
    puzzle: &DigitPuzzle,
    entries: &[(CellId, u8)],
    node_limit: u64,
) -> Result<DigitHint, InputError> {
    if puzzle.shading().is_some() {
        return fail("puzzle.rules.shading", NO_HINTS_WITH_RUN_CLUES);
    }
    let digits = board_digits(puzzle, entries)?;
    let layout = Layout::new(puzzle);
    let no_hint = |reason, message| Ok(DigitHint::NoHint { reason, message });
    if let Some(message) = layout.conflict(&digits) {
        return no_hint(NoHintReason::Conflict, message);
    }
    let board = Board::new(&layout, &digits);
    if board.empty().next().is_none() {
        let message = "Every cell holds a digit and no digit repeats, so nothing is left to place.";
        return no_hint(NoHintReason::Complete, message.to_owned());
    }

    let (completion, nodes_left) = find_completion(puzzle, entries, node_limit);
    match completion {
        Completion::Exists => {}
        Completion::None => {
            let detail = board.dead_end().map_or_else(
                || "Every way to fill the empty cells ends in a repeated digit.".to_owned(),
                |dead_end| layout.dead_end(&dead_end, ""),
            );
            let advice = if entries.is_empty() {
                "Check the givens and rules in Design."
            } else {
                "Check your entries. If the starting grid also has no solution, check the givens and rules in Design."
            };
            let message = format!(
                "The grid has no solution, even though no digit repeats yet. {detail} {advice}"
            );
            return no_hint(NoHintReason::Impossible, message);
        }
        Completion::Unknown => {
            let message = format!(
                "The search stopped at its limit of {node_limit} before it could tell whether \
                 this board can be completed, so no digit was placed."
            );
            return no_hint(NoHintReason::Limit, message);
        }
    }

    let step = |forced: &Forced, technique| {
        Ok(DigitHint::Step {
            cell: forced.cell,
            digit: forced.digit,
            technique,
            message: layout.forced(forced, ""),
        })
    };
    if let Some(forced) = board.naked_single() {
        return step(&forced, DigitTechnique::NakedSingle);
    }
    if let Some(forced) = board.hidden_single() {
        return step(&forced, DigitTechnique::HiddenSingle);
    }
    match board.contradiction(nodes_left) {
        (Some(proof), _) => Ok(DigitHint::Step {
            cell: proof.cell,
            digit: proof.digit,
            technique: DigitTechnique::Contradiction,
            message: layout.contradiction(&board, &proof),
        }),
        (None, true) => no_hint(
            NoHintReason::Limit,
            format!(
                "This board can be completed, and no cell is down to one digit and no digit to \
                 one cell. The search stopped at its limit of {node_limit} before it had tried \
                 every short contradiction."
            ),
        ),
        (None, false) => no_hint(
            NoHintReason::Stuck,
            "The grid has at least one solution. Neither singles nor a short contradiction \
             proved a move."
                .to_owned(),
        ),
    }
}

/// The digits of the board, zero for an empty cell: the givens and the
/// entries, each entry checked against the puzzle.
fn board_digits(puzzle: &DigitPuzzle, entries: &[(CellId, u8)]) -> Decoded<[u8; MAX_DIGIT_CELLS]> {
    let side = puzzle.side();
    let mut digits = [0; MAX_DIGIT_CELLS];
    for &(cell, digit) in puzzle.givens() {
        digits[usize::from(cell)] = digit;
    }
    let mut entered = [false; MAX_DIGIT_CELLS];
    for (index, &(cell, digit)) in entries.iter().enumerate() {
        let path = format!("entries[{index}]");
        let at = usize::from(cell);
        if at >= puzzle.cell_count() {
            return fail(
                &format!("{path}[0]"),
                format!("cell {cell} is outside the {side}x{side} grid"),
            );
        }
        if !(1..=side).contains(&digit) {
            return fail(
                &format!("{path}[1]"),
                format!("expected a digit from 1 to {side}, found {digit}"),
            );
        }
        if std::mem::replace(&mut entered[at], true) {
            return fail(&path, format!("cell {cell} is listed more than once"));
        }
        if digits[at] != 0 {
            return fail(
                &path,
                format!(
                    "cell {cell} holds a given of the puzzle; list only the digits a player \
                     entered"
                ),
            );
        }
        digits[at] = digit;
    }
    Ok(digits)
}

/// A cell holding a digit that keeps it out of another cell, and the group
/// the two cells share.
#[derive(Clone, Copy)]
struct Blocker {
    /// The place of the group in [`DigitPuzzle::groups`].
    group: usize,
    holder: CellId,
}

/// Why a cell must hold a digit.
enum Reason {
    /// Every other digit is held by a cell that shares a group with the
    /// cell: each digit with what holds it.
    Naked(Vec<(u8, Blocker)>),
    /// No other empty cell of a group that holds every digit can hold the
    /// digit: each of them with what keeps the digit out.
    Hidden {
        group: usize,
        blocked: Vec<(CellId, Blocker)>,
    },
}

/// A digit that follows for an empty cell.
struct Forced {
    cell: CellId,
    digit: u8,
    reason: Reason,
}

/// What no answer can get past.
enum DeadEnd {
    /// An empty cell every digit is kept out of: each digit with what holds
    /// it.
    Cell {
        cell: CellId,
        held: Vec<(u8, Blocker)>,
    },
    /// A group that holds every digit, and a digit every empty cell of it is
    /// kept out of: each of them with what keeps the digit out.
    Digit {
        group: usize,
        digit: u8,
        blocked: Vec<(CellId, Blocker)>,
    },
}

/// Where a digit a group does not hold yet can go in it.
struct Places {
    /// The empty cells of the group that can hold the digit.
    open: Vec<CellId>,
    /// The other empty cells of the group, each with what keeps the digit
    /// out of it.
    blocked: Vec<(CellId, Blocker)>,
}

/// A cell with two digits left, one of which leads to a dead end.
struct Proof {
    cell: CellId,
    /// The digit the cell must hold.
    digit: u8,
    /// The digit that leads to the dead end.
    assumed: u8,
    /// The forced steps the dead end depends on, in the order they follow.
    steps: Vec<Forced>,
    dead_end: DeadEnd,
}

/// The parts of a puzzle a hint reads, arranged by cell.
struct Layout<'a> {
    puzzle: &'a DigitPuzzle,
    /// For each cell, the places of its groups in [`DigitPuzzle::groups`].
    memberships: Vec<Vec<usize>>,
    /// For each cell, the other cells of its groups, one bit per cell.
    peers: Vec<u128>,
    /// The place of each different group that holds every digit.
    full: Vec<usize>,
}

impl<'a> Layout<'a> {
    fn new(puzzle: &'a DigitPuzzle) -> Self {
        let mut memberships = vec![Vec::new(); puzzle.cell_count()];
        let mut peers = vec![0_u128; puzzle.cell_count()];
        let mut full = Vec::new();
        let mut full_members = Vec::new();
        for (index, group) in puzzle.groups().iter().enumerate() {
            let members = group
                .cells()
                .iter()
                .fold(0_u128, |members, &cell| members | 1 << cell);
            for &cell in group.cells() {
                memberships[usize::from(cell)].push(index);
                peers[usize::from(cell)] |= members & !(1 << cell);
            }
            if puzzle.is_full(group) && !full_members.contains(&members) {
                full_members.push(members);
                full.push(index);
            }
        }
        Self {
            puzzle,
            memberships,
            peers,
            full,
        }
    }

    /// The cells of the board in its order.
    fn cells(&self) -> impl Iterator<Item = CellId> + use<> {
        let side = CellId::from(self.puzzle.side());
        0..side * side
    }

    fn group_cells(&self, group: usize) -> &'a [CellId] {
        self.puzzle.groups()[group].cells()
    }

    /// The first two cells of a group that hold the same digit, in the
    /// order of [`DigitPuzzle::groups`], as a sentence for the player.
    fn conflict(&self, digits: &[u8; MAX_DIGIT_CELLS]) -> Option<String> {
        let given = |cell: CellId| self.puzzle.givens().iter().any(|&(at, _)| at == cell);
        for (index, group) in self.puzzle.groups().iter().enumerate() {
            // The first cell found holding each digit, by the digit.
            let mut holders = [None; 10];
            for &cell in group.cells() {
                let digit = digits[usize::from(cell)];
                if digit == 0 {
                    continue;
                }
                let Some(earlier) = holders[usize::from(digit)].replace(cell) else {
                    continue;
                };
                let (first, second) = (earlier.min(cell), earlier.max(cell));
                let advice = if given(first) && given(second) {
                    "Both are givens, so the puzzle itself has no answer."
                } else {
                    "Change one of them before asking for a hint."
                };
                return Some(format!(
                    "{} has {digit} in both {} and {}. {advice}",
                    self.name(index),
                    self.at(first),
                    self.at(second)
                ));
            }
        }
        None
    }

    fn at(&self, cell: CellId) -> String {
        self.puzzle.coordinate(cell)
    }

    /// The name of a group at the start of a sentence.
    fn name(&self, group: usize) -> String {
        group_name(self.puzzle, &self.puzzle.groups()[group])
    }

    /// The name of a group inside a sentence.
    fn inner_name(&self, group: usize) -> String {
        let name = self.name(group);
        let mut letters = name.chars();
        letters.next().map_or_else(String::new, |first| {
            first.to_lowercase().chain(letters).collect()
        })
    }

    /// Sentences naming the cells that hold digits, one for each group they
    /// share with the cell the digits are kept out of.
    fn held(&self, held: &[(u8, Blocker)]) -> String {
        let mut by_group: BTreeMap<usize, Vec<String>> = BTreeMap::new();
        for &(digit, blocker) in held {
            let place = format!("{digit} in {}", self.at(blocker.holder));
            by_group.entry(blocker.group).or_default().push(place);
        }
        let sentences: Vec<String> = by_group
            .iter()
            .map(|(&group, places)| format!("{} has {}.", self.name(group), list(places)))
            .collect();
        sentences.join(" ")
    }

    /// Sentences naming the cells one digit is kept out of, one for each
    /// cell that holds the digit and group it does so through.
    fn ruled_out(&self, digit: u8, blocked: &[(CellId, Blocker)]) -> String {
        let mut by_holder: BTreeMap<(usize, CellId), Vec<String>> = BTreeMap::new();
        for &(cell, blocker) in blocked {
            let key = (blocker.group, blocker.holder);
            by_holder.entry(key).or_default().push(self.at(cell));
        }
        let sentences: Vec<String> = by_holder
            .iter()
            .map(|(&(group, holder), cells)| {
                format!(
                    "{} has {digit} in {}, which rules out {}.",
                    self.name(group),
                    self.at(holder),
                    list(cells)
                )
            })
            .collect();
        sentences.join(" ")
    }

    /// A forced digit and its reason, after `opening`.
    fn forced(&self, forced: &Forced, opening: &str) -> String {
        let (cell, digit) = (self.at(forced.cell), forced.digit);
        match &forced.reason {
            Reason::Naked(held) => format!(
                "{opening}{cell} must be {digit}, the only digit it can still hold. {}",
                self.held(held)
            ),
            Reason::Hidden { group, blocked } => format!(
                "{opening}{cell} must be {digit}. {} holds every digit once, and {cell} is its \
                 only cell that can still hold {digit}. {}",
                self.name(*group),
                self.ruled_out(digit, blocked)
            ),
        }
    }

    /// A dead end and its reason, after `opening`.
    fn dead_end(&self, dead_end: &DeadEnd, opening: &str) -> String {
        match dead_end {
            DeadEnd::Cell { cell, held } => format!(
                "{opening}{} has no digit left. {}",
                self.at(*cell),
                self.held(held)
            ),
            DeadEnd::Digit {
                group,
                digit,
                blocked,
            } => {
                let name = if opening.is_empty() {
                    self.name(*group)
                } else {
                    self.inner_name(*group)
                };
                format!(
                    "{opening}{name} has no cell left for {digit}. {}",
                    self.ruled_out(*digit, blocked)
                )
            }
        }
    }

    /// A contradiction as the player can follow it: why the cell has two
    /// digits left, the one assumed, what it forces, and where that ends.
    fn contradiction(&self, board: &Board, proof: &Proof) -> String {
        let cell = self.at(proof.cell);
        let (digit, assumed) = (proof.digit, proof.assumed);
        let mut steps = vec![
            format!(
                "{cell} can hold only {} or {}. {}",
                digit.min(assumed),
                digit.max(assumed),
                self.held(&board.held(proof.cell))
            ),
            format!("Suppose {cell} held {assumed}."),
        ];
        steps.extend(proof.steps.iter().map(|step| self.forced(step, "Then ")));
        steps.push(self.dead_end(&proof.dead_end, "Now "));
        steps.push(format!(
            "So {cell} cannot be {assumed}. It must be {digit}."
        ));
        steps.join("\n")
    }
}

/// The items of a list as a sentence has them: `a`, `a and b`, or
/// `a, b and c`.
fn list(items: &[String]) -> String {
    match items {
        [] => String::new(),
        [only] => only.clone(),
        [first @ .., last] => format!("{} and {last}", first.join(", ")),
    }
}

/// The digits on a board, and for each cell the digits no cell it shares a
/// group with holds.
#[derive(Clone)]
struct Board<'a> {
    layout: &'a Layout<'a>,
    /// The digit of each cell, or zero while it is empty.
    digits: [u8; MAX_DIGIT_CELLS],
    /// The digits each cell can hold, one bit per digit from bit 0 for 1.
    options: [u16; MAX_DIGIT_CELLS],
    /// When each digit was placed: zero for a digit of the board itself,
    /// one for the assumption of a contradiction, and from two for the
    /// steps it forces, in their order.
    placed: [u8; MAX_DIGIT_CELLS],
}

impl<'a> Board<'a> {
    fn new(layout: &'a Layout<'a>, digits: &[u8; MAX_DIGIT_CELLS]) -> Self {
        let every = (1_u16 << layout.puzzle.side()) - 1;
        let mut board = Self {
            layout,
            digits: [0; MAX_DIGIT_CELLS],
            options: [every; MAX_DIGIT_CELLS],
            placed: [0; MAX_DIGIT_CELLS],
        };
        for cell in layout.cells() {
            let digit = digits[usize::from(cell)];
            if digit != 0 {
                board.place(cell, digit, 0);
            }
        }
        board
    }

    /// Puts `digit` in `cell` and takes it from the cells that share a
    /// group with the cell.
    fn place(&mut self, cell: CellId, digit: u8, order: u8) {
        let at = usize::from(cell);
        self.digits[at] = digit;
        self.placed[at] = order;
        let bit = 1_u16 << (digit - 1);
        let mut peers = self.layout.peers[at];
        while peers != 0 {
            // A board has at most 81 cells.
            let peer = usize::try_from(peers.trailing_zeros()).unwrap_or(usize::MAX);
            peers &= peers - 1;
            self.options[peer] &= !bit;
        }
    }

    /// The empty cells in the order of the board.
    fn empty(&self) -> impl Iterator<Item = CellId> + '_ {
        self.layout
            .cells()
            .filter(|&cell| self.digits[usize::from(cell)] == 0)
    }

    fn can_hold(&self, cell: CellId, digit: u8) -> bool {
        self.options[usize::from(cell)] & (1 << (digit - 1)) != 0
    }

    /// A cell that holds `digit` in a group with `cell`. A digit of the
    /// board itself is preferred to one a contradiction placed, then the
    /// earlier of those, so that a proof leans on as little as it can; among
    /// equals the first group of [`DigitPuzzle::groups`] wins.
    fn blocker(&self, cell: CellId, digit: u8) -> Option<Blocker> {
        self.layout.memberships[usize::from(cell)]
            .iter()
            .flat_map(|&group| {
                let cells = self.layout.group_cells(group).iter();
                cells
                    .filter(|&&holder| holder != cell && self.digits[usize::from(holder)] == digit)
                    .map(move |&holder| Blocker { group, holder })
            })
            .min_by_key(|blocker| (self.placed[usize::from(blocker.holder)], blocker.group))
    }

    /// Every digit a cell cannot hold, with a cell that holds it.
    fn held(&self, cell: CellId) -> Vec<(u8, Blocker)> {
        (1..=self.layout.puzzle.side())
            .filter_map(|digit| Some((digit, self.blocker(cell, digit)?)))
            .collect()
    }

    /// Where a digit can still go in a group, or nothing for a group that
    /// holds the digit.
    fn places(&self, group: usize, digit: u8) -> Option<Places> {
        let cells = self.layout.group_cells(group);
        if cells
            .iter()
            .any(|&cell| self.digits[usize::from(cell)] == digit)
        {
            return None;
        }
        let mut places = Places {
            open: Vec::new(),
            blocked: Vec::new(),
        };
        for &cell in cells {
            if self.digits[usize::from(cell)] != 0 {
                continue;
            }
            match self.blocker(cell, digit) {
                Some(holder) => places.blocked.push((cell, holder)),
                None => places.open.push(cell),
            }
        }
        Some(places)
    }

    /// Count places for a missing digit without building an explanation for
    /// every group and digit inspected during a trial. None means it is placed.
    fn places_left(&self, group: usize, digit: u8) -> Option<usize> {
        let mut places = 0;
        for &cell in self.layout.group_cells(group) {
            let held = self.digits[usize::from(cell)];
            if held == digit {
                return None;
            }
            places += usize::from(held == 0 && self.can_hold(cell, digit));
        }
        Some(places)
    }

    /// The first cell in the order of the board with one digit left.
    fn naked_single(&self) -> Option<Forced> {
        let cell = self
            .empty()
            // One bit is one digit.
            .find(|&cell| self.options[usize::from(cell)].is_power_of_two())?;
        let digit = only_digit(self.options[usize::from(cell)]);
        Some(Forced {
            cell,
            digit,
            reason: Reason::Naked(self.held(cell)),
        })
    }

    /// The digit with one cell left in a group that holds every digit, with
    /// the fewest other empty cells to rule out; among equals the first in
    /// the order of the groups and then of the digits.
    fn hidden_single(&self) -> Option<Forced> {
        let mut best: Option<Forced> = None;
        let mut fewest = usize::MAX;
        for &group in &self.layout.full {
            for digit in 1..=self.layout.puzzle.side() {
                if self.places_left(group, digit) != Some(1) {
                    continue;
                }
                let Some(Places { open, blocked }) = self.places(group, digit) else {
                    continue;
                };
                if let [cell] = open[..]
                    && blocked.len() < fewest
                {
                    fewest = blocked.len();
                    best = Some(Forced {
                        cell,
                        digit,
                        reason: Reason::Hidden { group, blocked },
                    });
                }
            }
        }
        best
    }

    /// An empty cell with no digit left, or else a group that holds every
    /// digit with no cell left for one, the first in the order of the board,
    /// of the groups, and of the digits.
    fn dead_end(&self) -> Option<DeadEnd> {
        if let Some(cell) = self
            .empty()
            .find(|&cell| self.options[usize::from(cell)] == 0)
        {
            let held = self.held(cell);
            return Some(DeadEnd::Cell { cell, held });
        }
        for &group in &self.layout.full {
            for digit in 1..=self.layout.puzzle.side() {
                if self.places_left(group, digit) == Some(0)
                    && let Some(Places { blocked, .. }) = self.places(group, digit)
                {
                    return Some(DeadEnd::Digit {
                        group,
                        digit,
                        blocked,
                    });
                }
            }
        }
        None
    }

    /// Puts `assumed` in `cell` and follows naked singles, then hidden
    /// singles, at most [`MAX_HINT_FORCED_STEPS`] of them, to a dead end.
    /// Returns the steps the dead end depends on with the dead end, or
    /// nothing when the steps run out first.
    fn refute(&self, cell: CellId, assumed: u8) -> Option<(Vec<Forced>, DeadEnd)> {
        let mut trial = self.clone();
        trial.place(cell, assumed, 1);
        let mut steps: Vec<Forced> = Vec::new();
        let dead_end = loop {
            if let Some(dead_end) = trial.dead_end() {
                break dead_end;
            }
            if steps.len() == MAX_HINT_FORCED_STEPS {
                return None;
            }
            let forced = trial.naked_single().or_else(|| trial.hidden_single())?;
            // The steps are few enough to count in a byte.
            let order = u8::try_from(steps.len() + 2).unwrap_or(u8::MAX);
            trial.place(forced.cell, forced.digit, order);
            steps.push(forced);
        };

        // A missing digit or a hidden single relies both on blockers outside
        // the group and on earlier steps that filled cells inside it. The
        // latter are absent from 'blocked', which only lists empty cells.
        // Walking backwards keeps just the earlier steps in each group.
        let mut cited = [false; MAX_DIGIT_CELLS];
        let cite_group = |cited: &mut [bool], group, blocked: &[(CellId, Blocker)]| {
            for &at in self.layout.group_cells(group) {
                cited[usize::from(at)] = true;
            }
            for (_, blocker) in blocked {
                cited[usize::from(blocker.holder)] = true;
            }
        };
        match &dead_end {
            DeadEnd::Cell { held, .. } => {
                for (_, blocker) in held {
                    cited[usize::from(blocker.holder)] = true;
                }
            }
            DeadEnd::Digit { group, blocked, .. } => cite_group(&mut cited, *group, blocked),
        }
        let mut kept = Vec::new();
        while let Some(step) = steps.pop() {
            if !cited[usize::from(step.cell)] {
                continue;
            }
            match &step.reason {
                Reason::Naked(held) => {
                    for &(_, blocker) in held {
                        cited[usize::from(blocker.holder)] = true;
                    }
                }
                Reason::Hidden { group, blocked } => cite_group(&mut cited, *group, blocked),
            }
            kept.push(step);
        }
        kept.reverse();
        Some((kept, dead_end))
    }

    /// Assumes each digit of each cell with two digits left, one node of the
    /// budget each, and returns the contradiction with the fewest steps,
    /// with whether the budget ended before every assumption was tried.
    fn contradiction(&self, mut nodes_left: u64) -> (Option<Proof>, bool) {
        let mut best: Option<Proof> = None;
        for cell in self.empty() {
            let options = self.options[usize::from(cell)];
            if options.count_ones() != 2 {
                continue;
            }
            let low = only_digit(options);
            let high = only_digit(options & (options - 1));
            for (assumed, digit) in [(low, high), (high, low)] {
                if nodes_left == 0 {
                    return (best, true);
                }
                nodes_left -= 1;
                let Some((steps, dead_end)) = self.refute(cell, assumed) else {
                    continue;
                };
                if best
                    .as_ref()
                    .is_none_or(|proof| steps.len() < proof.steps.len())
                {
                    let shortest = steps.is_empty();
                    best = Some(Proof {
                        cell,
                        digit,
                        assumed,
                        steps,
                        dead_end,
                    });
                    if shortest {
                        return (best, false);
                    }
                }
            }
        }
        (best, false)
    }
}
