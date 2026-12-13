//! The shading of a version 13 digit puzzle: run clues for its rows and
//! columns, and what decides which cells are shaded.

use serde_json::{Map, Value, json};

use crate::document::{self, Decoded, fail};

/// The clue of one row or column: nothing for a line without a clue, or the
/// lengths of its runs of shaded cells in order, none at all for a line
/// that must stay unshaded.
pub type RunLine = Option<Vec<u8>>;

/// Run clues on a digit board, and what decides which cells are shaded.
///
/// Every cell is shaded or not. A row or column that has a clue holds
/// exactly the runs of shaded cells its clue lists, in order, where a run is
/// a stretch of shaded cells with an unshaded cell or the end of the line on
/// each side. Two runs therefore have at least one unshaded cell between
/// them. A line without a clue asks for nothing.
///
/// With a set of [`digits`](Self::digits), a cell is shaded exactly when its
/// digit is one of the set, so the shading is no answer value of its own and
/// the run clues bear on the digits. Without one, the shading is a second
/// answer value of every cell, independent of its digit.
///
/// # The document
///
/// `rules.shading` of a version 13 document is `null` or exactly
///
/// ```json
/// {
///   "rows": [null, null, [1, 1], [2]],
///   "columns": [null, null, null, [2]],
///   "digits": [2, 4]
/// }
/// ```
///
/// `rows` and `columns` each list one clue per line of the board, from the
/// top and from the left: `null`, or a list of at most N run lengths from 1
/// to N for a board of side N. A clue need not fit its line; one that does
/// not leaves the puzzle without an answer. `digits` is `null` or one or
/// more different digits of the board, kept in the order of the document.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DigitShading {
    rows: Vec<RunLine>,
    columns: Vec<RunLine>,
    digits: Option<Vec<u8>>,
}

impl DigitShading {
    /// The clue of each row, from the top.
    #[must_use]
    pub fn rows(&self) -> &[RunLine] {
        &self.rows
    }

    /// The clue of each column, from the left.
    #[must_use]
    pub fn columns(&self) -> &[RunLine] {
        &self.columns
    }

    /// The digits whose cells are shaded, each once in the order of the
    /// document, or nothing when the shading is an answer value of its own.
    #[must_use]
    pub fn digits(&self) -> Option<&[u8]> {
        self.digits.as_deref()
    }

    /// Whether the shading is an answer value of its own, which an answer
    /// then lists in [`DigitAnswer::shaded`](super::DigitAnswer::shaded).
    #[must_use]
    pub fn is_independent(&self) -> bool {
        self.digits.is_none()
    }

    /// Encodes the shading as it stands in `rules.shading`.
    pub(super) fn to_value(&self) -> Value {
        json!({ "rows": self.rows, "columns": self.columns, "digits": self.digits })
    }
}

/// Reads the required `rules.shading` of a version 13 document, which is
/// `null` in a puzzle of digits alone.
pub(super) fn shading_in(
    rules: &Map<String, Value>,
    path: &str,
    side: u8,
) -> Decoded<Option<DigitShading>> {
    let (shading, shading_path) = document::field(rules, path, "shading")?;
    if shading.is_null() {
        return Ok(None);
    }
    let fields = document::object(shading, &shading_path)?;
    document::only_fields(fields, &shading_path, &["rows", "columns", "digits"])?;
    let rows = lines_in(fields, &shading_path, "rows", "row", side)?;
    let columns = lines_in(fields, &shading_path, "columns", "column", side)?;

    let (digits, digits_path) = document::field(fields, &shading_path, "digits")?;
    let digits = if digits.is_null() {
        None
    } else {
        let listed = document::array(digits, &digits_path)?;
        if listed.is_empty() {
            return fail(
                &digits_path,
                "expected null or at least one digit whose cells are shaded, found none",
            );
        }
        let mut set = Vec::with_capacity(listed.len());
        for (index, digit) in listed.iter().enumerate() {
            let digit_path = format!("{digits_path}[{index}]");
            let digit: u8 = document::bounded(digit, &digit_path, 1, side)?;
            if set.contains(&digit) {
                return fail(
                    &digit_path,
                    format!("digit {digit} is listed more than once"),
                );
            }
            set.push(digit);
        }
        Some(set)
    };
    Ok(Some(DigitShading {
        rows,
        columns,
        digits,
    }))
}

/// Reads the clues of the rows or of the columns, one for every line.
fn lines_in(
    fields: &Map<String, Value>,
    path: &str,
    name: &str,
    line: &str,
    side: u8,
) -> Decoded<Vec<RunLine>> {
    let (list, list_path) = document::field(fields, path, name)?;
    let count = document::array(list, &list_path)?.len();
    if count != usize::from(side) {
        return fail(
            &list_path,
            format!(
                "expected {side} clues, one for each {line} of the {side}x{side} grid, found \
                 {count}"
            ),
        );
    }
    document::items(fields, path, name)?
        .map(|(clue, clue_path)| {
            if clue.is_null() {
                return Ok(None);
            }
            let runs = document::array(clue, &clue_path)?;
            if runs.len() > usize::from(side) {
                return fail(
                    &clue_path,
                    format!(
                        "expected at most {side} runs in a {line} of {side} cells, found {}",
                        runs.len()
                    ),
                );
            }
            runs.iter()
                .enumerate()
                .map(|(index, run)| {
                    document::bounded(run, &format!("{clue_path}[{index}]"), 1, side)
                })
                .collect::<Decoded<Vec<u8>>>()
                .map(Some)
        })
        .collect()
}
