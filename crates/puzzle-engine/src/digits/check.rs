//! Validation of one answer against a digit puzzle's givens, groups, and
//! run clues.
//!
//! The checker reads the givens, the groups, and the run clues directly and
//! shares no code with the search, so it can confirm what the solver
//! reports. It reads the runs off each line a cell at a time and never
//! lists the patterns a clue allows.

use super::{DigitAnswer, DigitPuzzle, DigitShading, MAX_DIGIT_CELLS, group_name};

/// Checks that `answer` solves `puzzle`.
///
/// The answer must give every cell of the board one digit the board has,
/// keep every given, and repeat no digit in any group. A group shorter than
/// the side of the board may leave digits out.
///
/// On a puzzle with shading, every row and column that has a clue must also
/// hold exactly the runs of shaded cells its clue lists, in order. The
/// shaded cells are those holding a digit of the shading's set, or, without
/// such a set, those the answer lists in [`DigitAnswer::shaded`]. The answer
/// must list them exactly when the shading is independent of the digits.
///
/// # Errors
///
/// Returns a sentence describing the first problem found. Problems are looked
/// for in a fixed order: completeness, the givens in the order of the puzzle,
/// the groups in the order of [`DigitPuzzle::groups`], then the run clues of
/// the rows from the top and of the columns from the left. A run clue error
/// names the line, the runs it holds, and the runs its clue calls for, as
/// `Row 3 has shaded runs of 2. The clue calls for 1, 1.` Given and group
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
    let shaded = shaded_cells(puzzle, answer, digits)?;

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

    if let Some(shading) = puzzle.shading() {
        let shaded = &shaded[..puzzle.cell_count()];
        for (row, clue) in (0..side).zip(shading.rows()) {
            if let Some(clue) = clue {
                let line = (0..side).map(|column| shaded[usize::from(row * side + column)]);
                compare_runs(&format!("Row {}", row + 1), &runs_of(line), clue)?;
            }
        }
        for (column, clue) in (0..side).zip(shading.columns()) {
            if let Some(clue) = clue {
                let line = (0..side).map(|row| shaded[usize::from(row * side + column)]);
                let name = format!("Column {}", char::from(b'A' + column));
                compare_runs(&name, &runs_of(line), clue)?;
            }
        }
    }
    Ok(())
}

/// Which cells the answer shades, by the cell: those holding a digit that
/// shades, or those the answer lists where no digit decides. A puzzle
/// without shading has none.
fn shaded_cells(
    puzzle: &DigitPuzzle,
    answer: &DigitAnswer,
    digits: &[u8],
) -> Result<[bool; MAX_DIGIT_CELLS], String> {
    let mut shaded = [false; MAX_DIGIT_CELLS];
    let set = puzzle.shading().map(DigitShading::digits);
    match (set, &answer.shaded) {
        (None, None) => {}
        (None, Some(_)) => {
            return Err("the answer lists shaded cells, but the puzzle has no shading".to_owned());
        }
        (Some(Some(_)), Some(_)) => {
            return Err(
                "the answer lists shaded cells, but the digits of this puzzle decide which \
                 cells are shaded"
                    .to_owned(),
            );
        }
        (Some(None), None) => {
            return Err("the answer does not say which cells are shaded".to_owned());
        }
        (Some(Some(set)), None) => {
            for (held, &digit) in shaded.iter_mut().zip(digits) {
                *held = set.contains(&digit);
            }
        }
        (Some(None), Some(listed)) => {
            let side = puzzle.side();
            for &cell in listed {
                let Some(held) = shaded[..puzzle.cell_count()].get_mut(usize::from(cell)) else {
                    return Err(format!(
                        "shaded cell {cell} is outside the {side}x{side} grid"
                    ));
                };
                if std::mem::replace(held, true) {
                    return Err(format!("cell {cell} is listed as shaded more than once"));
                }
            }
        }
    }
    Ok(shaded)
}

/// The lengths of the runs of shaded cells along a line, in order.
fn runs_of(line: impl Iterator<Item = bool>) -> Vec<u8> {
    let mut runs = Vec::new();
    let mut length = 0_u8;
    for shaded in line {
        if shaded {
            length += 1;
        } else if length > 0 {
            runs.push(std::mem::take(&mut length));
        }
    }
    if length > 0 {
        runs.push(length);
    }
    runs
}

/// Shows the runs a line holds beside those its clue calls for.
fn compare_runs(line: &str, found: &[u8], clue: &[u8]) -> Result<(), String> {
    if found == clue {
        return Ok(());
    }
    let list = |lengths: &[u8]| {
        let lengths: Vec<_> = lengths.iter().map(u8::to_string).collect();
        lengths.join(", ")
    };
    Err(match (found, clue) {
        (_, []) => format!("{line} must have no shaded cells."),
        ([], _) => format!(
            "{line} has no shaded cells. The clue calls for {}.",
            list(clue)
        ),
        _ => format!(
            "{line} has shaded runs of {}. The clue calls for {}.",
            list(found),
            list(clue)
        ),
    })
}
