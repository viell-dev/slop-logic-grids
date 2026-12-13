//! Validation of one answer against a digit puzzle's givens and groups.
//!
//! The checker reads the givens and the groups directly and shares no code
//! with the search, so it can confirm what the solver reports.

use super::{DigitAnswer, DigitPuzzle, MAX_DIGIT_CELLS, group_name};

/// Checks that `answer` solves `puzzle`.
///
/// The answer must give every cell of the board one digit the board has,
/// keep every given, and repeat no digit in any group. A group shorter than
/// the side of the board may leave digits out.
///
/// # Errors
///
/// Returns a sentence describing the first problem found. Problems are looked
/// for in a fixed order: completeness, the givens in the order of the puzzle,
/// then the groups in the order of [`DigitPuzzle::groups`]. Given and group
/// errors name cells by the column letters and row numbers shown on the
/// board. A custom group is named by its number in the document, from one,
/// as `Group 2 has 4 in both B2 and C3.`, with the two cells in the order
/// of the board whatever the order of the group.
pub fn check_digits(puzzle: &DigitPuzzle, answer: &DigitAnswer) -> Result<(), String> {
    let side = puzzle.side();
    let mut digits = [0_u8; MAX_DIGIT_CELLS];
    for &(cell, digit) in &answer.digits {
        let Some(held) = digits[..puzzle.cell_count()].get_mut(usize::from(cell)) else {
            return Err(format!("cell {cell} is outside the {side}x{side} grid"));
        };
        if !(1..=side).contains(&digit) {
            return Err(format!(
                "cell {cell} holds {digit}, but the digits of this puzzle run from 1 to {side}"
            ));
        }
        if *held != 0 {
            return Err(format!("cell {cell} is given a digit more than once"));
        }
        *held = digit;
    }
    let digits = &digits[..puzzle.cell_count()];
    if let Some(cell) = digits.iter().position(|&digit| digit == 0) {
        return Err(format!("cell {cell} has no digit"));
    }

    for &(cell, given) in puzzle.givens() {
        let held = digits[usize::from(cell)];
        if held != given {
            return Err(format!(
                "{} holds {held}. The puzzle gives it as {given}.",
                puzzle.coordinate(cell)
            ));
        }
    }

    for group in puzzle.groups() {
        // The first cell found holding each digit, by the digit.
        let mut holders = [None; 10];
        for &cell in group.cells() {
            let digit = digits[usize::from(cell)];
            if let Some(earlier) = holders[usize::from(digit)].replace(cell) {
                return Err(format!(
                    "{} has {digit} in both {} and {}.",
                    group_name(puzzle, group),
                    puzzle.coordinate(earlier.min(cell)),
                    puzzle.coordinate(earlier.max(cell))
                ));
            }
        }
    }
    Ok(())
}
