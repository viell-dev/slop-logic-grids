//! Hints for digit puzzles: one digit that follows from the givens and the
//! digits a player has entered, the technique that gives it, and the reasons
//! a board gets none.
//!
//! Nothing here takes the engine's word for a hint. Every response is held
//! to a reading of the rules written in this file and in `common::digits`:
//! whether two digits clash, which boards complete the one sent, which
//! digits a cell can still hold, and which digit has one cell left in a
//! group that holds every digit. A 4 by 4 board is completed by picking
//! among every full board written out, one board at a time. The sentences
//! of a message are not fixed here, only what they must name.

mod common;

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::LazyLock;

use common::digits::{Reference, cells_of, full_four_by_four};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    DEFAULT_NODE_LIMIT, DigitHint, DigitPuzzle, DigitTechnique, MAX_HINT_FORCED_STEPS,
    NoHintReason, hint_digits,
};
use serde_json::{Value, json};

const MORNING: &str = "
    .64..12..
    ...35....
    95.482637
    .1..2...3
    237...965
    6...3..1.
    173248.96
    ....73...
    ..51..37.";
const MORNING_ANSWER: &str =
    "364791258782356149951482637519627483237814965648935712173248596496573821825169374";
/// Puzzles with one answer each that single candidates do not finish.
const HARD: [&str; 3] = [
    "...7...5.....5.1..9......3..1..27...2..8.4...6.89..7...7...8..6.......2......93.4",
    ".....3.7.9.4.7..6.....1.....3.8.9..5.5.1.62..........43........6...9........8259.",
    "......6..2...9...4.....6.7.9..16.......3..4.9.83....5...76.3....4...7..5..951.72.",
];
const FALLING: &[usize] = &[0, 10, 20, 30, 40, 50, 60, 70, 80];
const RISING: &[usize] = &[8, 16, 24, 32, 40, 48, 56, 64, 72];

/// Every full 4 by 4 board that obeys its rows and columns.
static FOUR_BY_FOUR: LazyLock<Vec<[u8; 16]>> = LazyLock::new(|| full_four_by_four(false));

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

fn coordinate(side: usize, cell: usize) -> String {
    let column = char::from(b'A' + u8::try_from(cell % side).expect("small"));
    format!("{column}{}", cell / side + 1)
}

fn small(value: &Value) -> usize {
    usize::try_from(value.as_u64().expect("a whole number")).expect("small")
}

struct Sequence(u64);

impl Sequence {
    fn next(&mut self, below: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        usize::try_from((self.0 >> 33) % u64::try_from(below).expect("small")).expect("small")
    }

    /// Fewer than `below` different items of a list, as far as it has
    /// them, in the order they were drawn.
    fn pick_some(&mut self, below: usize, from: &[usize]) -> Vec<usize> {
        let count = self.next(below);
        self.pick(count, from)
    }

    /// Some different items of a list, in the order they were drawn.
    fn pick(&mut self, count: usize, from: &[usize]) -> Vec<usize> {
        let mut picked = Vec::new();
        while picked.len() < count.min(from.len()) {
            let item = from[self.next(from.len())];
            if !picked.contains(&item) {
                picked.push(item);
            }
        }
        picked
    }
}

/// A board as a player sees it, read from the rules alone: the puzzle with
/// the entries as further givens.
struct Seen {
    /// The puzzle with every digit on the board as a given.
    placed: Reference,
    /// The digit of each cell, zero for an empty one.
    board: Vec<u8>,
}

impl Seen {
    fn new(puzzle: &Reference, entries: &[(usize, u8)]) -> Self {
        let mut placed = puzzle.clone();
        placed.givens.extend_from_slice(entries);
        let mut board = vec![0; puzzle.side * puzzle.side];
        for &(cell, digit) in &placed.givens {
            assert_eq!(board[cell], 0, "cell {cell} is placed twice");
            board[cell] = digit;
        }
        Self { placed, board }
    }

    fn side(&self) -> usize {
        self.placed.side
    }

    fn full(&self) -> bool {
        !self.board.contains(&0)
    }

    fn clash(&self) -> bool {
        self.placed.givens_clash()
    }

    /// The digits no cell that sees `cell` holds.
    fn candidates(&self, cell: usize) -> Vec<u8> {
        let side = u8::try_from(self.side()).expect("small");
        (1..=side)
            .filter(|&digit| {
                (0..self.board.len()).all(|other| {
                    self.board[other] != digit || !self.placed.see_each_other(cell, other)
                })
            })
            .collect()
    }

    /// The empty cells with one digit left, in the order of the board.
    fn naked_singles(&self) -> Vec<(usize, u8)> {
        (0..self.board.len())
            .filter(|&cell| self.board[cell] == 0)
            .filter_map(|cell| match self.candidates(cell).as_slice() {
                &[digit] => Some((cell, digit)),
                _ => None,
            })
            .collect()
    }

    /// The groups that hold every digit once: the rows, the columns, the
    /// boxes of a board that has them, and the custom groups as long as the
    /// side.
    fn full_groups(&self) -> Vec<Vec<usize>> {
        let side = self.side();
        let mut groups: Vec<Vec<usize>> = Vec::new();
        for line in 0..side {
            groups.push((0..side).map(|at| line * side + at).collect());
            groups.push((0..side).map(|at| at * side + line).collect());
        }
        if self.placed.boxed {
            let part = if side == 4 { 2 } else { 3 };
            for top in (0..side).step_by(part) {
                for left in (0..side).step_by(part) {
                    let rows = top..top + part;
                    let cells =
                        rows.flat_map(|row| (left..left + part).map(move |c| row * side + c));
                    groups.push(cells.collect());
                }
            }
        }
        let custom = self.placed.custom_groups().iter();
        groups.extend(custom.filter(|group| group.len() == side).cloned());
        groups
    }

    /// Every digit with one empty cell left in a group that holds every
    /// digit and does not hold it yet, as that cell and the digit.
    fn hidden_singles(&self) -> Vec<(usize, u8)> {
        let side = u8::try_from(self.side()).expect("small");
        let mut found = Vec::new();
        for group in self.full_groups() {
            for digit in 1..=side {
                if group.iter().any(|&cell| self.board[cell] == digit) {
                    continue;
                }
                let places: Vec<usize> = group
                    .iter()
                    .copied()
                    .filter(|&cell| self.board[cell] == 0 && self.candidates(cell).contains(&digit))
                    .collect();
                if let [cell] = places[..] {
                    found.push((cell, digit));
                }
            }
        }
        found
    }

    /// Whether some full board keeps every digit placed, with `digit` in
    /// `cell` as well when one is named.
    fn completes(&self, with: Option<(usize, u8)>) -> bool {
        let mut placed = self.placed.clone();
        placed.givens.extend(with);
        if self.side() == 4 {
            // Among every board written out, by the rules alone.
            FOUR_BY_FOUR
                .iter()
                .any(|board| placed.keeps_givens(board) && placed.obeys_groups(board))
        } else {
            !placed.answers(1).is_empty()
        }
    }
}

/// What a response must and must not say, whatever its sentences.
#[derive(Clone, Copy, PartialEq, Eq, Debug, PartialOrd, Ord)]
enum Outcome {
    Naked,
    Hidden,
    Contradiction,
    Complete,
    Conflict,
    Impossible,
    Stuck,
    Limit,
}

/// What the rules say of a board before any response is read.
struct Facts {
    nakeds: Vec<(usize, u8)>,
    hiddens: Vec<(usize, u8)>,
    /// Whether the board has an empty cell and no two digits that clash.
    open: bool,
}

/// The names of the fields of a response, in their order.
fn fields_of(response: &Value) -> Vec<&str> {
    let fields = response.as_object().expect("an object");
    fields.keys().map(String::as_str).collect()
}
/// Holds a response that gives a digit to the rules, and returns its
/// technique.
fn held_step(seen: &Seen, facts: &Facts, response: &Value, context: &str) -> Outcome {
    let fields = fields_of(response);
    let message = response["message"].as_str().expect("a message");
    let (nakeds, hiddens) = (facts.nakeds.as_slice(), facts.hiddens.as_slice());
    let open = facts.open;
    assert_eq!(
        fields,
        ["cell", "digit", "message", "status", "technique"],
        "{context}"
    );
    let cell = small(&response["cell"]);
    let digit = u8::try_from(small(&response["digit"])).expect("small");
    assert!(open, "{context}");
    assert_eq!(seen.board[cell], 0, "{context}");
    // The board can be completed, and only with that digit there.
    let candidates = seen.candidates(cell);
    assert!(candidates.contains(&digit), "{context}");
    for &other in &candidates {
        assert_eq!(
            seen.completes(Some((cell, other))),
            other == digit,
            "{other} at cell {cell}: {context}"
        );
    }
    // The message names the cell and the digit.
    assert!(
        message.contains(&coordinate(seen.side(), cell)),
        "{context}"
    );
    assert!(message.contains(&digit.to_string()), "{context}");

    match response["technique"].as_str().expect("a technique") {
        "naked-single" => {
            // The first cell of the board with one digit left, and a
            // cell holding each other digit is named.
            assert_eq!(nakeds.first(), Some(&(cell, digit)), "{context}");
            for other in (1..=seen.side()).filter(|&other| other != usize::from(digit)) {
                let named = (0..seen.board.len()).any(|holder| {
                    usize::from(seen.board[holder]) == other
                        && seen.placed.see_each_other(cell, holder)
                        && message
                            .contains(&format!("{other} in {}", coordinate(seen.side(), holder)))
                });
                assert!(named, "nothing named for {other}: {context}");
            }
            Outcome::Naked
        }
        "hidden-single" => {
            assert_eq!(nakeds, [], "{context}");
            assert!(hiddens.contains(&(cell, digit)), "{context}");
            Outcome::Hidden
        }
        "contradiction" => {
            assert_eq!(nakeds, [], "{context}");
            assert_eq!(hiddens, [], "{context}");
            // The cell has two digits left, and the other is named.
            assert_eq!(candidates.len(), 2, "{context}");
            let assumed = candidates.iter().find(|&&other| other != digit);
            let assumed = assumed.expect("another digit").to_string();
            assert!(message.contains(&assumed), "{context}");
            Outcome::Contradiction
        }
        other => panic!("unknown technique {other}: {context}"),
    }
}

/// Holds a response that gives no digit to the rules, and returns its
/// reason. Only a request with a budget of its own may stop at it.
fn held_refusal(
    seen: &Seen,
    facts: &Facts,
    response: &Value,
    limited: bool,
    context: &str,
) -> Outcome {
    let fields = fields_of(response);
    let message = response["message"].as_str().expect("a message");
    let (nakeds, hiddens) = (facts.nakeds.as_slice(), facts.hiddens.as_slice());
    let open = facts.open;
    assert_eq!(response["status"], "no-hint", "{context}");
    assert_eq!(fields, ["message", "reason", "status"], "{context}");
    match response["reason"].as_str().expect("a reason") {
        "complete" => {
            assert!(seen.full() && !seen.clash(), "{context}");
            assert!(seen.placed.accepts(&seen.board), "{context}");
            Outcome::Complete
        }
        "conflict" => {
            assert!(seen.clash(), "{context}");
            // Two cells that hold the same digit and see each other are
            // named.
            let named = (0..seen.board.len()).any(|first| {
                (first + 1..seen.board.len()).any(|second| {
                    seen.board[first] != 0
                        && seen.board[first] == seen.board[second]
                        && seen.placed.see_each_other(first, second)
                        && message.contains(&coordinate(seen.side(), first))
                        && message.contains(&coordinate(seen.side(), second))
                })
            });
            assert!(named, "{context}");
            Outcome::Conflict
        }
        "impossible" => {
            assert!(open && !seen.completes(None), "{context}");
            Outcome::Impossible
        }
        "stuck" => {
            assert!(open && seen.completes(None), "{context}");
            assert_eq!(nakeds, [], "{context}");
            assert_eq!(hiddens, [], "{context}");
            Outcome::Stuck
        }
        "limit" => {
            assert!(open && limited, "{context}");
            Outcome::Limit
        }
        other => panic!("unknown reason {other}: {context}"),
    }
}

/// Sends a hint request for the puzzle and the entries and holds the
/// response to the rules. With the default budget nothing may be left
/// undecided; with a smaller one the response may also be `limit`.
fn hint(puzzle: &Reference, entries: &[(usize, u8)], limit: Option<u64>) -> (Outcome, Value) {
    let listed: Vec<Value> = entries.iter().map(|&(c, d)| json!([c, d])).collect();
    let mut sent = json!({ "op": "hint", "puzzle": puzzle.document(), "entries": listed });
    if let Some(limit) = limit {
        sent["limit"] = json!(limit);
    }
    let response = request(&sent);
    let context = format!("{sent}\n{response}");

    // The same board gets the same response, whatever the order of its
    // entries.
    let mut turned = sent.clone();
    turned["entries"].as_array_mut().expect("entries").reverse();
    assert_eq!(request(&turned), response, "{context}");
    assert_eq!(request(&sent), response, "{context}");

    let seen = Seen::new(puzzle, entries);
    assert_ne!(response["message"], "", "{context}");
    let facts = Facts {
        nakeds: seen.naked_singles(),
        hiddens: seen.hidden_singles(),
        open: !seen.clash() && !seen.full(),
    };
    let (nakeds, hiddens) = (facts.nakeds.as_slice(), facts.hiddens.as_slice());

    let outcome = if response["status"] == "hint" {
        held_step(&seen, &facts, &response, &context)
    } else {
        held_refusal(&seen, &facts, &response, limit.is_some(), &context)
    };

    // What must be said whatever the budget, and what the whole budget must
    // settle.
    if seen.clash() {
        assert_eq!(outcome, Outcome::Conflict, "{context}");
    } else if seen.full() {
        assert_eq!(outcome, Outcome::Complete, "{context}");
    } else if outcome != Outcome::Limit {
        if !seen.completes(None) {
            assert_eq!(outcome, Outcome::Impossible, "{context}");
        } else if !nakeds.is_empty() {
            assert_eq!(outcome, Outcome::Naked, "{context}");
        } else if !hiddens.is_empty() {
            assert_eq!(outcome, Outcome::Hidden, "{context}");
        } else {
            assert!(
                [Outcome::Contradiction, Outcome::Stuck].contains(&outcome),
                "{context}"
            );
        }
    }
    (outcome, response)
}

/// A hint with the default budget, and the same board under small budgets:
/// each either agrees, or stops at its limit, or gives another
/// contradiction, which `hint` has held to the rules as well.
fn hint_under_budgets(puzzle: &Reference, entries: &[(usize, u8)]) -> (Outcome, Value) {
    let (outcome, response) = hint(puzzle, entries, None);
    for limit in [1, 2, 3, 5, 8] {
        let (limited, under) = hint(puzzle, entries, Some(limit));
        if under != response {
            let both_proofs = outcome == Outcome::Contradiction && limited == outcome;
            assert!(
                limited == Outcome::Limit || both_proofs,
                "{limit}: {under} for {response}"
            );
        }
    }
    (outcome, response)
}

fn placed(response: &Value) -> (usize, u8) {
    let digit = u8::try_from(small(&response["digit"])).expect("small");
    (small(&response["cell"]), digit)
}

/// How many full 4 by 4 boards complete a puzzle, among every board written
/// out.
fn count(puzzle: &Reference) -> usize {
    FOUR_BY_FOUR
        .iter()
        .filter(|board| puzzle.accepts(*board))
        .count()
}

#[test]
fn a_row_with_three_digits_gives_the_fourth() {
    // The first example of the issue.
    let puzzle = Reference::written(4, true, "123.............");
    assert_eq!(count(&puzzle), 12);
    let (outcome, response) = hint_under_budgets(&puzzle, &[]);
    assert_eq!(outcome, Outcome::Naked);
    assert_eq!(placed(&response), (3, 4));
    let message = response["message"].as_str().expect("a message");
    for named in ["D1", "1 in A1", "2 in B1", "3 in C1", "Row 1"] {
        assert!(message.contains(named), "{named}: {message}");
    }
    // The same digits as entries on a blank board, in any order.
    let blank = Reference::new(4, true, &[]);
    for entries in [[(0, 1), (1, 2), (2, 3)], [(2, 3), (0, 1), (1, 2)]] {
        let (_, entered) = hint(&blank, &entries, None);
        assert_eq!(entered, response);
    }
}

#[test]
fn a_short_group_rules_a_digit_out_without_asking_for_one() {
    // The second example of the issue: no boxes, and a group of three cells.
    let plain = Reference::written(4, false, "12......4.......");
    assert_eq!(count(&plain), 16);
    let (outcome, _) = hint_under_budgets(&plain, &[]);
    assert_eq!(outcome, Outcome::Stuck);

    let grouped = plain.grouped(&[&[0, 6, 9]]);
    assert_eq!(count(&grouped), 6);
    let (outcome, response) = hint_under_budgets(&grouped, &[]);
    assert_eq!(outcome, Outcome::Naked);
    assert_eq!(placed(&response), (9, 3));
    let message = response["message"].as_str().expect("a message");
    for named in [
        "B3", "1 in A1", "Group 1", "2 in B1", "Column B", "4 in A3", "Row 3",
    ] {
        assert!(message.contains(named), "{named}: {message}");
    }

    // A short group gives no hidden single: three cells that leave one
    // place for a digit do not ask for the digit.
    let short = Reference::written(4, false, "................").grouped(&[&[0, 5, 10]]);
    let (outcome, _) = hint(&short, &[(1, 1), (4, 1)], None);
    assert_ne!(outcome, Outcome::Hidden);
}

#[test]
fn a_full_group_gives_the_one_place_of_a_digit() {
    // The third example of the issue: boxes and the main diagonal.
    let diagonal = Reference::written(4, true, "..3.3...........").grouped(&[&[0, 5, 10, 15]]);
    assert_eq!(count(&diagonal), 6);
    let (outcome, response) = hint_under_budgets(&diagonal, &[]);
    assert_eq!(outcome, Outcome::Hidden);
    assert_eq!(placed(&response), (15, 3));
    let message = response["message"].as_str().expect("a message");
    // The group, the cell, and each cell the digit is kept out of.
    for named in ["Group 1", "D4", "A1", "B2", "C3", "3 in C1", "3 in A2"] {
        assert!(message.contains(named), "{named}: {message}");
    }

    // Shortened to three cells the group asks for no digit, and no cell is
    // forced.
    let shortened = diagonal.grouped(&[&[0, 5, 15]]);
    assert_eq!(count(&shortened), 24);
    let (outcome, _) = hint_under_budgets(&shortened, &[]);
    assert_eq!(outcome, Outcome::Stuck);
    let seen = Seen::new(&shortened, &[]);
    for cell in (0..16).filter(|&cell| seen.board[cell] == 0) {
        let possible = (1..=4).filter(|&digit| seen.completes(Some((cell, digit))));
        assert!(possible.count() > 1, "cell {cell} is forced");
    }
}

#[test]
fn a_short_contradiction_rules_out_one_of_two_digits() {
    // The fourth example of the issue.
    let puzzle = Reference::written(4, true, ".23.3...2.4.....");
    assert_eq!(count(&puzzle), 3);
    let seen = Seen::new(&puzzle, &[]);
    assert_eq!(seen.naked_singles(), []);
    assert_eq!(seen.hidden_singles(), []);
    assert_eq!(seen.candidates(0), [1, 4]);

    let (outcome, response) = hint_under_budgets(&puzzle, &[]);
    assert_eq!(outcome, Outcome::Contradiction);
    let (cell, digit) = placed(&response);
    let message = response["message"].as_str().expect("a message");
    // The assumption, each forced step, and the contradiction are named;
    // for the cell of the issue those are D1, B2 and row 3.
    if cell == 0 {
        assert_eq!(digit, 1);
        for named in ["A1", "4", "D1", "B2", "row 3", "B3", "D3"] {
            assert!(message.contains(named), "{named}: {message}");
        }
    }
    // No more forced steps are told than a contradiction may follow.
    assert!(message.matches("Then ").count() <= MAX_HINT_FORCED_STEPS);

    // One budget node pays for one assumption after the board is shown to
    // have a completion, so the smallest budgets stop first.
    let (outcome, _) = hint(&puzzle, &[], Some(1));
    assert_eq!(outcome, Outcome::Limit);
    // A puzzle with several answers still has that forced digit.
    assert!(count(&puzzle) > 1);
}

#[test]
fn morning_squares_is_filled_one_explained_digit_at_a_time() {
    let puzzle = Reference::written(9, true, MORNING);
    let answer = cells_of(MORNING_ANSWER);
    let mut entries: Vec<(usize, u8)> = Vec::new();
    let mut techniques = BTreeMap::new();
    for _ in 0..41 {
        let (outcome, response) = hint(&puzzle, &entries, None);
        let (cell, digit) = placed(&response);
        assert_eq!(answer[cell], digit);
        *techniques.entry(outcome).or_insert(0) += 1;
        entries.push((cell, digit));
    }
    assert_eq!(techniques.keys().collect::<Vec<_>>(), [&Outcome::Naked]);
    assert_eq!(Seen::new(&puzzle, &entries).board, answer);
    let (outcome, _) = hint_under_budgets(&puzzle, &entries);
    assert_eq!(outcome, Outcome::Complete);

    // Undoing the last step gets the same hint again.
    let last = entries.pop().expect("a last entry");
    let (_, again) = hint_under_budgets(&puzzle, &entries);
    assert_eq!(placed(&again), last);

    // A digit beside itself is a conflict, and a wrong digit that repeats
    // nothing leaves no completion.
    let (outcome, response) = hint_under_budgets(&puzzle, &[(0, 6)]);
    assert_eq!(outcome, Outcome::Conflict);
    let message = response["message"].as_str().expect("a message");
    assert!(message.contains("A1") && message.contains("B1") && message.contains("Row 1"));
    let (outcome, _) = hint_under_budgets(&puzzle, &[(0, 7)]);
    assert_eq!(outcome, Outcome::Impossible);
    // The given at F1 changed to 7, as in the issue.
    let changed = puzzle.with(5, 7);
    assert!(!changed.givens_clash());
    let (outcome, _) = hint_under_budgets(&changed, &[]);
    assert_eq!(outcome, Outcome::Impossible);
}

#[test]
fn a_blank_board_gets_no_digit() {
    for (side, boxed) in [(4, true), (4, false), (9, true), (9, false)] {
        let (outcome, _) = hint(&Reference::new(side, boxed, &[]), &[], None);
        assert_eq!(outcome, Outcome::Stuck, "{side} {boxed}");
    }
    let crossed = Reference::new(9, true, &[]).grouped(&[FALLING, RISING]);
    let (outcome, _) = hint(&crossed, &[], None);
    assert_eq!(outcome, Outcome::Stuck);
    // Too small a budget cannot tell whether a blank 9 by 9 board can be
    // completed, and says so in place of guessing.
    for limit in [1, 2, 5] {
        let (outcome, _) = hint(&crossed, &[], Some(limit));
        assert_eq!(outcome, Outcome::Limit, "{limit}");
    }
}

#[test]
fn hard_boards_are_followed_as_far_as_the_techniques_go() {
    let mut outcomes = BTreeMap::new();
    for text in HARD {
        let puzzle = Reference::written(9, true, text);
        let answers = puzzle.answers(2);
        let [answer] = answers.as_slice() else {
            panic!("{text} should have one answer");
        };
        let mut entries: Vec<(usize, u8)> = Vec::new();
        loop {
            let (outcome, response) = if entries.len().is_multiple_of(8) {
                hint_under_budgets(&puzzle, &entries)
            } else {
                hint(&puzzle, &entries, None)
            };
            *outcomes.entry(outcome).or_insert(0) += 1;
            if response["status"] != "hint" {
                assert!([Outcome::Stuck, Outcome::Complete].contains(&outcome));
                break;
            }
            let (cell, digit) = placed(&response);
            assert_eq!(answer[cell], digit, "{text}: {response}");
            entries.push((cell, digit));
        }

        // A wrong entry that repeats nothing leaves no completion.
        let empty = (0..81)
            .find(|&cell| Seen::new(&puzzle, &[]).board[cell] == 0)
            .expect("an empty cell");
        let seen = Seen::new(&puzzle, &[]);
        let wrong = seen
            .candidates(empty)
            .into_iter()
            .find(|&d| d != answer[empty]);
        if let Some(wrong) = wrong {
            let (outcome, _) = hint(&puzzle, &[(empty, wrong)], None);
            assert_eq!(outcome, Outcome::Impossible, "{text}");
        }
    }
    // These boards need a digit's one place in a group.
    assert!(outcomes.contains_key(&Outcome::Hidden), "{outcomes:?}");
}

#[test]
fn small_boards_with_random_groups_and_entries_get_sound_hints() {
    let mut sequence = Sequence(41);
    let mut outcomes: BTreeMap<Outcome, usize> = BTreeMap::new();
    let (mut short, mut long, mut several) = (0, 0, 0);
    for round in 0..1_500 {
        let boxed = sequence.next(2) == 0;
        let source = FOUR_BY_FOUR[sequence.next(FOUR_BY_FOUR.len())];
        let cells: Vec<usize> = (0..16).collect();
        // Givens and entries from one full board, so that many boards can
        // be completed, with now and then one of each changed.
        let given_cells = sequence.pick_some(7, &cells);
        let rest: Vec<usize> = (0..16).filter(|cell| !given_cells.contains(cell)).collect();
        // Now and then every other cell is entered.
        let entry_cells = if round % 20 == 7 {
            rest
        } else {
            sequence.pick_some(8, &rest)
        };
        let mut givens: Vec<(usize, u8)> = given_cells
            .iter()
            .map(|&cell| (cell, source[cell]))
            .collect();
        let mut entries: Vec<(usize, u8)> = entry_cells
            .iter()
            .map(|&cell| (cell, source[cell]))
            .collect();
        for list in [&mut givens, &mut entries] {
            if sequence.next(5) == 0
                && let Some(first) = list.first_mut()
            {
                first.1 = first.1 % 4 + 1;
            }
        }
        // Groups of two to four cells, most of them obeyed by the board.
        let groups: Vec<Vec<usize>> = (0..sequence.next(5))
            .map(|_| {
                let length = 2 + sequence.next(3);
                loop {
                    let group = sequence.pick(length, &cells);
                    let mut digits: Vec<u8> = group.iter().map(|&cell| source[cell]).collect();
                    digits.sort_unstable();
                    digits.dedup();
                    if digits.len() == length || sequence.next(6) == 0 {
                        break group;
                    }
                }
            })
            .collect();
        short += groups.iter().filter(|group| group.len() < 4).count();
        long += groups.iter().filter(|group| group.len() == 4).count();
        let slices: Vec<&[usize]> = groups.iter().map(Vec::as_slice).collect();
        let mut puzzle = Reference::new(4, boxed, &givens);
        if round % 3 != 0 {
            puzzle = puzzle.grouped(&slices);
        }
        several += usize::from(count(&puzzle) > 1);

        let (outcome, _) = hint_under_budgets(&puzzle, &entries);
        *outcomes.entry(outcome).or_insert(0) += 1;
    }
    // Every outcome the whole budget can give was seen, on puzzles with
    // short groups, full ones, and several answers.
    for outcome in [
        Outcome::Naked,
        Outcome::Hidden,
        Outcome::Contradiction,
        Outcome::Complete,
        Outcome::Conflict,
        Outcome::Impossible,
        Outcome::Stuck,
    ] {
        assert!(
            outcomes.get(&outcome).is_some_and(|&seen| seen > 0),
            "{outcome:?}: {outcomes:?}"
        );
    }
    assert!(short > 100 && long > 100 && several > 100);
}

#[test]
fn partial_nine_by_nine_boards_get_sound_hints() {
    // Morning squares with fewer givens has many answers; its boards are
    // completed here by the reference search.
    let full = cells_of(MORNING_ANSWER);
    let morning = Reference::written(9, true, MORNING);
    let mut sequence = Sequence(9);
    let mut outcomes: BTreeMap<Outcome, usize> = BTreeMap::new();
    for round in 0..24 {
        let cells: Vec<usize> = morning.givens.iter().map(|&(cell, _)| cell).collect();
        let dropped = sequence.pick_some(10, &cells);
        let mut puzzle = morning.clone();
        puzzle.givens.retain(|(cell, _)| !dropped.contains(cell));
        if round % 4 == 1 {
            puzzle = puzzle.without_boxes();
        }
        if round % 4 == 2 {
            puzzle = puzzle.grouped(&[&[0, 10, 20], &[3, 13, 23, 33, 43, 53, 63, 73, 74]]);
        }
        let open: Vec<usize> = (0..81)
            .filter(|cell| puzzle.givens.iter().all(|(given, _)| given != cell))
            .collect();
        let mut entries: Vec<(usize, u8)> = sequence
            .pick_some(12, &open)
            .into_iter()
            .map(|cell| (cell, full[cell]))
            .collect();
        if round % 6 == 5
            && let Some(first) = entries.first_mut()
        {
            first.1 = first.1 % 9 + 1;
        }
        for _ in 0..6 {
            let (outcome, response) = hint(&puzzle, &entries, None);
            *outcomes.entry(outcome).or_insert(0) += 1;
            if response["status"] != "hint" {
                break;
            }
            entries.push(placed(&response));
        }
    }
    assert!(outcomes.contains_key(&Outcome::Naked), "{outcomes:?}");
}

#[test]
fn the_shared_hint_cases_get_the_expected_responses() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/digit-hints.json");
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    let Ok(Value::Array(cases)) = serde_json::from_str(&text) else {
        panic!("digit-hints.json should hold an array of cases");
    };
    let mut seen = Vec::new();
    for case in &cases {
        let name = &case["name"];
        let sent = &case["request"];
        let expected = case["expected"].as_object().expect("an expectation");
        let response = request(sent);
        // Everything the case expects is in the response as written; the
        // sentences are left to the engine.
        for (field, value) in expected {
            assert_eq!(&response[field], value, "{name}: {field} of {response}");
        }
        assert!(response["message"].is_string(), "{name}: {response}");
        let status = response["status"].as_str().expect("a status");
        let kind = response["technique"]
            .as_str()
            .or(response["reason"].as_str());
        seen.push(kind.unwrap_or(status).to_owned());

        // A request that is no error is held to the rules as well.
        if status == "error" {
            continue;
        }
        assert_eq!(sent["op"], "hint", "{name}");
        let puzzle = Reference::read(&sent["puzzle"]);
        let entries: Vec<(usize, u8)> = sent["entries"]
            .as_array()
            .expect("entries")
            .iter()
            .map(|entry| {
                let digit = u8::try_from(small(&entry[1])).expect("small");
                (small(&entry[0]), digit)
            })
            .collect();
        let (_, checked) = hint(&puzzle, &entries, sent.get("limit").and_then(Value::as_u64));
        // The reference writes the document again, with an empty title.
        if sent["puzzle"]["title"] == "" {
            assert_eq!(checked, response, "{name}");
        } else {
            assert_eq!(checked["status"], response["status"], "{name}");
            assert_eq!(checked.get("cell"), response.get("cell"), "{name}");
        }
    }
    for kind in [
        "naked-single",
        "hidden-single",
        "contradiction",
        "complete",
        "conflict",
        "impossible",
        "stuck",
        "limit",
        "error",
    ] {
        assert!(seen.iter().any(|seen| seen == kind), "no {kind} case");
    }
}

#[test]
fn malformed_hint_requests_are_errors_that_name_the_problem() {
    let puzzle = Reference::written(4, true, "123.............").document();
    let grouped = Reference::new(4, false, &[]).grouped(&[&[0, 5]]).document();
    let color = json!({
        "version": 1, "title": "", "width": 1, "height": 1, "holes": [],
        "colors": [], "edges": [], "rules": { "alternate": false, "regionSize": null },
    });
    let mut later = puzzle.clone();
    later["version"] = json!(14);
    let hint = |puzzle: &Value, entries: Value| json!({ "op": "hint", "puzzle": puzzle, "entries": entries });
    let with = |field: &str, value: Value| {
        let mut sent = hint(&puzzle, json!([]));
        sent[field] = value;
        sent
    };
    let cases = [
        (
            json!({ "op": "hint", "puzzle": puzzle }),
            "request",
            "entries",
        ),
        (json!({ "op": "hint", "entries": [] }), "request", "puzzle"),
        (hint(&puzzle, json!(null)), "entries", "array"),
        (hint(&puzzle, json!({})), "entries", "array"),
        (hint(&puzzle, json!([5])), "entries[0]", ""),
        (hint(&puzzle, json!([[5]])), "entries[0]", ""),
        (hint(&puzzle, json!([[5, 1, 2]])), "entries[0]", ""),
        (hint(&puzzle, json!([[5, [1, 2]]])), "entries[0][1]", ""),
        (
            hint(&puzzle, json!([[4, 1], [16, 1]])),
            "entries[1][0]",
            "outside",
        ),
        (hint(&puzzle, json!([[-1, 1]])), "entries[0][0]", ""),
        (hint(&puzzle, json!([[4.5, 1]])), "entries[0][0]", ""),
        (hint(&puzzle, json!([["4", 1]])), "entries[0][0]", ""),
        (hint(&puzzle, json!([[4, 0]])), "entries[0][1]", ""),
        (hint(&puzzle, json!([[4, 5]])), "entries[0][1]", ""),
        (hint(&puzzle, json!([[4, 1.5]])), "entries[0][1]", ""),
        (
            hint(&puzzle, json!([[4, 1], [5, 2], [4, 1]])),
            "entries[2]",
            "more than once",
        ),
        (
            hint(&puzzle, json!([[4, 1], [4, 2]])),
            "entries[1]",
            "more than once",
        ),
        (
            hint(&puzzle, json!([[4, 3], [0, 1]])),
            "entries[1]",
            "given",
        ),
        (hint(&puzzle, json!([[0, 4]])), "entries[0]", "given"),
        (hint(&grouped, json!([[16, 1]])), "entries[0][0]", "outside"),
        (with("limit", json!(0)), "limit", "at least 1"),
        (with("limit", json!(1.5)), "limit", ""),
        (with("limit", json!("5")), "limit", ""),
        (with("limit", json!(9_007_199_254_740_992_u64)), "limit", ""),
        (with("notes", json!([])), "request", "notes"),
        (with("answer", json!({})), "request", "answer"),
        (hint(&color, json!([])), "puzzle.version", "11, 12 or 13"),
        (hint(&later, json!([])), "puzzle.version", "11, 12 or 13"),
        (hint(&json!(null), json!([])), "puzzle", ""),
    ];
    for (sent, path, word) in cases {
        let response = request(&sent);
        assert_eq!(response["status"], "error", "{sent}: {response}");
        let message = response["message"].as_str().expect("a message");
        assert!(
            message.starts_with(&format!("{path}: ")) && message.contains(word),
            "{sent}: {message}"
        );
        assert_eq!(response.as_object().map(serde_json::Map::len), Some(2));
    }

    // The other operations take no entries, and the largest budget is read.
    for op in ["solve", "check"] {
        let mut sent = hint(&puzzle, json!([]));
        sent["op"] = json!(op);
        assert_eq!(request(&sent)["status"], "error", "{op}");
    }
    let most = with("limit", json!(9_007_199_254_740_991_u64));
    assert_eq!(request(&most)["status"], "hint");
}

#[test]
fn the_native_entry_point_gives_what_a_request_gets() {
    let reference = Reference::written(4, true, ".23.3...2.4.....");
    let document = reference.document();
    let puzzle = DigitPuzzle::from_value(&document).expect("a puzzle");
    let entries = [(15, 3), (12, 4)];
    let hint = hint_digits(&puzzle, &entries, DEFAULT_NODE_LIMIT).expect("a hint");
    let sent = json!({ "op": "hint", "puzzle": document, "entries": [[15, 3], [12, 4]] });
    assert_eq!(hint.to_value(), request(&sent));
    assert!(matches!(hint, DigitHint::Step { .. }));

    // The entries are checked here too, for a caller that builds them.
    for (entries, path) in [
        (vec![(16, 1)], "entries[0][0]"),
        (vec![(0, 0)], "entries[0][1]"),
        (vec![(0, 5)], "entries[0][1]"),
        (vec![(0, 1), (3, 4), (0, 1)], "entries[2]"),
        (vec![(0, 1), (1, 2)], "entries[1]"),
    ] {
        let error = hint_digits(&puzzle, &entries, DEFAULT_NODE_LIMIT).expect_err("an error");
        assert_eq!(error.path(), path, "{error}");
        assert_ne!(error.problem(), "");
    }

    // A budget of nothing still tells a conflict and a full board, which
    // cost nothing, and stops before anything that takes a choice.
    let stopped = hint_digits(&puzzle, &[], 0).expect("an outcome");
    let DigitHint::NoHint { reason, .. } = stopped else {
        panic!("{stopped:?}");
    };
    assert_eq!(reason, NoHintReason::Limit);
    let clash = hint_digits(&puzzle, &[(0, 2)], 0).expect("an outcome");
    assert!(matches!(
        clash,
        DigitHint::NoHint {
            reason: NoHintReason::Conflict,
            ..
        }
    ));

    let names = [
        DigitTechnique::NakedSingle,
        DigitTechnique::HiddenSingle,
        DigitTechnique::Contradiction,
    ]
    .map(DigitTechnique::name);
    assert_eq!(names, ["naked-single", "hidden-single", "contradiction"]);
    let reasons = [
        NoHintReason::Complete,
        NoHintReason::Conflict,
        NoHintReason::Impossible,
        NoHintReason::Stuck,
        NoHintReason::Limit,
    ]
    .map(NoHintReason::name);
    assert_eq!(
        reasons,
        ["complete", "conflict", "impossible", "stuck", "limit"]
    );
}

#[test]
fn givens_that_clash_are_a_conflict_of_the_puzzle() {
    let puzzle = Reference::new(4, true, &[(0, 2), (3, 2)]);
    let (outcome, response) = hint_under_budgets(&puzzle, &[]);
    assert_eq!(outcome, Outcome::Conflict);
    let message = response["message"].as_str().expect("a message");
    assert!(
        message.contains("A1") && message.contains("D1"),
        "{message}"
    );
    // A repeat in a custom group alone is named by the number of the group.
    let grouped = Reference::new(4, true, &[]).grouped(&[&[1, 2], &[0, 10]]);
    let (outcome, response) = hint(&grouped, &[(10, 3), (0, 3)], None);
    assert_eq!(outcome, Outcome::Conflict);
    let message = response["message"].as_str().expect("a message");
    assert!(message.contains("Group 2"), "{message}");
}
