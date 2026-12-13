//! Digit puzzles: square boards whose cells hold digits, with groups of
//! cells that must each hold every digit once.
//!
//! A [`DigitPuzzle`] is a document of its own, version 11, beside the color
//! and region [`Puzzle`](crate::Puzzle) of versions 1 to 10. Nothing here
//! reads or changes that puzzle, whose boards stay within 64 cells; a digit
//! board has up to 81.
//!
//! The board is N by N cells, for N of 4 or 9, numbered from zero in
//! row-major order. Every cell takes a digit from 1 to N. A [`DigitGroup`] is
//! a set of N cells that must hold every digit from 1 to N once. Each row and
//! each column is a group, and so is each box when the puzzle has boxes. A
//! given fixes the digit of its cell. Givens that repeat a digit in a group
//! make a well-formed puzzle with no answer.
//!
//! [`check_digits`] validates one answer by reading the groups directly, and
//! [`solve_digits`] searches for answers. The two share the puzzle and
//! nothing else.

mod check;
mod solve;

use serde_json::{Map, Value, json};

use crate::document::{self, Decoded, InputError, fail};
use crate::puzzle::CellId;

pub use check::check_digits;
pub use solve::{DigitAnalysis, solve_digits};

/// The document version of a digit puzzle.
pub const DIGIT_VERSION: u64 = 11;

/// The longest side of a digit board, and so its largest digit.
pub const MAX_DIGIT_SIDE: u8 = 9;

/// The most cells a digit board can have.
pub const MAX_DIGIT_CELLS: usize = 81;

/// The sides a digit board can have, each with the only box size that
/// divides it into as many boxes as it has rows.
const BOARDS: [(u8, u8); 2] = [(4, 2), (9, 3)];

/// What the cells of a [`DigitGroup`] have in common.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum DigitGroupKind {
    /// The cells of one row.
    Row,
    /// The cells of one column.
    Column,
    /// The cells of one box.
    Box,
}

/// A set of cells that must hold every digit of the puzzle once.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct DigitGroup {
    kind: DigitGroupKind,
    index: u8,
    cells: Vec<CellId>,
}

impl DigitGroup {
    /// What the cells have in common.
    #[must_use]
    pub fn kind(&self) -> DigitGroupKind {
        self.kind
    }

    /// The group's place among those of its kind, from zero. Rows count from
    /// the top, columns from the left, and boxes in row-major order.
    #[must_use]
    pub fn index(&self) -> u8 {
        self.index
    }

    /// The cells of the group in ascending order, as many as the puzzle has
    /// digits.
    #[must_use]
    pub fn cells(&self) -> &[CellId] {
        &self.cells
    }
}

/// A digit puzzle: a square board, its givens, and its groups.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DigitPuzzle {
    title: String,
    side: u8,
    boxes: Option<(u8, u8)>,
    givens: Vec<(CellId, u8)>,
    groups: Vec<DigitGroup>,
}

impl DigitPuzzle {
    /// The title, which may be empty.
    #[must_use]
    pub fn title(&self) -> &str {
        &self.title
    }

    /// The number of cells along each side, 4 or 9. It is also the largest
    /// digit and the number of cells in every group.
    #[must_use]
    pub fn side(&self) -> u8 {
        self.side
    }

    /// The number of cells on the board.
    #[must_use]
    pub fn cell_count(&self) -> usize {
        usize::from(self.side) * usize::from(self.side)
    }

    /// The width and height of the boxes, or nothing for a puzzle whose only
    /// groups are its rows and columns.
    #[must_use]
    pub fn boxes(&self) -> Option<(u8, u8)> {
        self.boxes
    }

    /// The fixed digits as `(cell, digit)`, in the order of the document. No
    /// cell is listed twice.
    #[must_use]
    pub fn givens(&self) -> &[(CellId, u8)] {
        &self.givens
    }

    /// Every group: the rows from the top, then the columns from the left,
    /// then the boxes in row-major order when the puzzle has them.
    #[must_use]
    pub fn groups(&self) -> &[DigitGroup] {
        &self.groups
    }

    /// The name of a cell as the board shows it: its column letter and its
    /// row number, so that cell 0 is `A1`.
    #[must_use]
    pub fn coordinate(&self, cell: CellId) -> String {
        let column = char::from(b'A' + cell % self.side);
        let row = cell / self.side + 1;
        format!("{column}{row}")
    }

    /// Decodes a digit puzzle document from JSON text.
    ///
    /// # Errors
    ///
    /// Returns the first problem found when the text is not JSON, is not
    /// version 11, has unknown or missing fields, or describes a board, box
    /// size, or given this engine cannot interpret.
    pub fn from_json(text: &str) -> Result<Self, InputError> {
        Self::from_value(&document::parse(text, "puzzle")?)
    }

    /// Decodes a digit puzzle document from parsed JSON.
    ///
    /// # Errors
    ///
    /// Returns the first problem found, as [`DigitPuzzle::from_json`] does.
    pub fn from_value(value: &Value) -> Result<Self, InputError> {
        puzzle(value, "puzzle")
    }

    /// Encodes the puzzle in the document format.
    #[must_use]
    pub fn to_value(&self) -> Value {
        let givens: Vec<Value> = self
            .givens
            .iter()
            .map(|&(cell, digit)| json!([cell, digit]))
            .collect();
        let boxes = self
            .boxes
            .map(|(width, height)| json!({ "width": width, "height": height }));
        json!({
            "version": DIGIT_VERSION,
            "title": self.title,
            "width": self.side,
            "height": self.side,
            "givens": givens,
            "rules": { "boxes": boxes },
        })
    }
}

/// The rows, columns, and boxes of a board, in that order.
fn groups_of(side: u8, boxes: Option<(u8, u8)>) -> Vec<DigitGroup> {
    let group = |kind, index, cells| DigitGroup { kind, index, cells };
    let mut groups = Vec::new();
    for row in 0..side {
        let cells = (0..side).map(|column| row * side + column).collect();
        groups.push(group(DigitGroupKind::Row, row, cells));
    }
    for column in 0..side {
        let cells = (0..side).map(|row| row * side + column).collect();
        groups.push(group(DigitGroupKind::Column, column, cells));
    }
    if let Some((width, height)) = boxes {
        let across = side / width;
        for index in 0..side {
            let (left, top) = (index % across * width, index / across * height);
            let cells = (0..height)
                .flat_map(|row| (0..width).map(move |column| (top + row) * side + left + column))
                .collect();
            groups.push(group(DigitGroupKind::Box, index, cells));
        }
    }
    groups
}

/// Whether the document at `value` says it is a digit puzzle. Anything else,
/// a document without a readable version included, is left to the decoder of
/// the color and region puzzles.
pub(crate) fn is_digit_document(value: &Value) -> bool {
    value
        .get("version")
        .is_some_and(|version| document::integer(version, "") == Ok(DIGIT_VERSION))
}

/// Decodes a digit puzzle document found at `path` in the input.
pub(crate) fn puzzle(value: &Value, path: &str) -> Decoded<DigitPuzzle> {
    let fields = document::object(value, path)?;
    let (version, version_path) = document::field(fields, path, "version")?;
    let version = document::integer(version, &version_path)?;
    if version != DIGIT_VERSION {
        return fail(
            &version_path,
            format!("expected version {DIGIT_VERSION} for a digit puzzle, found {version}"),
        );
    }
    document::only_fields(
        fields,
        path,
        &["version", "title", "width", "height", "givens", "rules"],
    )?;
    let title = document::title_in(fields, path)?;

    let (width, width_path) = document::field(fields, path, "width")?;
    let width = document::integer(width, &width_path)?;
    let Some(&(side, box_side)) = BOARDS.iter().find(|&&(side, _)| u64::from(side) == width) else {
        return fail(
            &width_path,
            format!("expected a width of 4 or 9, found {width}"),
        );
    };
    let (height, height_path) = document::field(fields, path, "height")?;
    let height = document::integer(height, &height_path)?;
    if height != width {
        return fail(
            &height_path,
            format!("expected a height of {width} to match the width, found {height}"),
        );
    }

    let givens = givens_in(fields, path, side)?;
    let (rules, rules_path) = document::field(fields, path, "rules")?;
    let boxes = boxes_at(rules, &rules_path, side, box_side)?;

    Ok(DigitPuzzle {
        title: title.to_owned(),
        side,
        boxes,
        givens,
        groups: groups_of(side, boxes),
    })
}

/// Reads the givens, at most one per cell, in the order of the document.
fn givens_in(fields: &Map<String, Value>, path: &str, side: u8) -> Decoded<Vec<(CellId, u8)>> {
    let mut seen = [false; MAX_DIGIT_CELLS];
    let mut givens = Vec::new();
    for (entry, entry_path) in document::items(fields, path, "givens")? {
        let (cell, digit) = cell_digit(entry, &entry_path, side)?;
        if std::mem::replace(&mut seen[usize::from(cell)], true) {
            return fail(&entry_path, format!("cell {cell} is listed more than once"));
        }
        givens.push((cell, digit));
    }
    Ok(givens)
}

/// Reads a `[cell, digit]` pair of a board with the given side.
fn cell_digit(value: &Value, path: &str, side: u8) -> Decoded<(CellId, u8)> {
    let [cell, digit] = document::tuple(value, path)?;
    let cell_path = format!("{path}[0]");
    let whole = document::integer(cell, &cell_path)?;
    let last = side * side - 1;
    let cell = match u8::try_from(whole) {
        Ok(cell) if cell <= last => cell,
        _ => {
            return fail(
                &cell_path,
                format!(
                    "cell {whole} is outside the {side}x{side} grid, whose cell IDs run from 0 \
                     to {last}"
                ),
            );
        }
    };
    let digit = document::bounded(digit, &format!("{path}[1]"), 1, side)?;
    Ok((cell, digit))
}

/// Reads the rules, which say whether the board has boxes and how large.
fn boxes_at(value: &Value, path: &str, side: u8, box_side: u8) -> Decoded<Option<(u8, u8)>> {
    let fields = document::object(value, path)?;
    document::only_fields(fields, path, &["boxes"])?;
    let (boxes, boxes_path) = document::field(fields, path, "boxes")?;
    if boxes.is_null() {
        return Ok(None);
    }
    let fields = document::object(boxes, &boxes_path)?;
    document::only_fields(fields, &boxes_path, &["width", "height"])?;
    for name in ["width", "height"] {
        let (length, length_path) = document::field(fields, &boxes_path, name)?;
        let length = document::integer(length, &length_path)?;
        if length != u64::from(box_side) {
            return fail(
                &length_path,
                format!(
                    "expected {box_side} because a {side}x{side} grid has {box_side}x{box_side} \
                     boxes, found {length}"
                ),
            );
        }
    }
    Ok(Some((box_side, box_side)))
}

/// A complete assignment of digits to the cells of a digit puzzle.
///
/// An answer from [`solve_digits`] lists every cell once in ascending order,
/// givens included. [`check_digits`] accepts any value and rejects one that
/// is incomplete or refers to a cell or digit the puzzle does not have.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct DigitAnswer {
    /// The digit of each cell as `(cell, digit)`.
    pub digits: Vec<(CellId, u8)>,
}

impl DigitAnswer {
    /// Decodes an answer to `puzzle` from JSON text.
    ///
    /// # Errors
    ///
    /// Returns the first problem found when the text is not JSON or does not
    /// follow the answer format: exactly the fields `colors`, `edges`, and
    /// `digits`, the first two empty, and every cell of the board listed once
    /// in ascending order with a digit the board has.
    pub fn from_json(text: &str, puzzle: &DigitPuzzle) -> Result<Self, InputError> {
        Self::from_value(&document::parse(text, "answer")?, puzzle)
    }

    /// Decodes an answer to `puzzle` from parsed JSON.
    ///
    /// # Errors
    ///
    /// Returns the first problem found, as [`DigitAnswer::from_json`] does.
    pub fn from_value(value: &Value, puzzle: &DigitPuzzle) -> Result<Self, InputError> {
        answer(value, "answer", puzzle)
    }

    /// Encodes the answer in the document format.
    #[must_use]
    pub fn to_value(&self) -> Value {
        let digits: Vec<Value> = self
            .digits
            .iter()
            .map(|&(cell, digit)| json!([cell, digit]))
            .collect();
        json!({ "colors": [], "edges": [], "digits": digits })
    }
}

/// Decodes an answer document found at `path`, for the given puzzle.
///
/// This enforces the answer format. Whether the answer is correct is for
/// [`check_digits`] to say.
pub(crate) fn answer(value: &Value, path: &str, puzzle: &DigitPuzzle) -> Decoded<DigitAnswer> {
    let fields = document::object(value, path)?;
    document::only_fields(fields, path, &["colors", "edges", "digits"])?;
    for name in ["colors", "edges"] {
        let (list, list_path) = document::field(fields, path, name)?;
        let count = document::array(list, &list_path)?.len();
        if count != 0 {
            return fail(
                &list_path,
                format!("expected no {name} because the puzzle's cells take digits, found {count}"),
            );
        }
    }

    let mut digits: Vec<(CellId, u8)> = Vec::new();
    for (entry, entry_path) in document::items(fields, path, "digits")? {
        let (cell, digit) = cell_digit(entry, &entry_path, puzzle.side())?;
        if let Some(&(previous, _)) = digits.last()
            && previous >= cell
        {
            return fail(
                &entry_path,
                format!(
                    "list each cell once in ascending order; cell {cell} follows cell {previous}"
                ),
            );
        }
        digits.push((cell, digit));
    }
    // The list is sorted and names only cells of the board, so all that can
    // still be wrong with it is an omission.
    let missing = digits
        .iter()
        .zip(0_usize..)
        .find(|&(&(cell, _), expected)| usize::from(cell) != expected)
        .map(|(_, expected)| expected)
        .or_else(|| (digits.len() < puzzle.cell_count()).then_some(digits.len()));
    if let Some(cell) = missing {
        return fail(
            &format!("{path}.digits"),
            format!("cell {cell} is missing; an answer gives every cell a digit"),
        );
    }
    Ok(DigitAnswer { digits })
}
