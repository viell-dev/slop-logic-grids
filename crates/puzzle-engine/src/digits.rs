//! Digit puzzles: square boards whose cells hold digits, with groups of
//! cells that must all hold different digits.
//!
//! A [`DigitPuzzle`] is a document of its own, version 11, 12 or 13, beside the
//! color and region [`Puzzle`](crate::Puzzle) of versions 1 to 10 and 14.
//! Nothing here reads or changes that puzzle or its limits; a digit board
//! has 16 or 81 cells.
//!
//! The board is N by N cells, for N of 4 or 9, numbered from zero in
//! row-major order. Every cell takes a digit from 1 to N. A [`DigitGroup`] is
//! a set of cells that must hold different digits. Each row and each column
//! is a group, and so is each box when the puzzle has boxes. A given fixes
//! the digit of its cell. Givens that repeat a digit in a group make a
//! well-formed puzzle with no answer.
//!
//! Version 12 adds the groups an author chooses, each any 2 to N different
//! cells of the board. The cells need not touch, a cell may lie in several
//! groups, and the groups need not cover the board. A group of N cells holds
//! every digit once, as a row does. A shorter one only keeps its digits
//! apart and leaves the others out: three cells of a 4 by 4 board may hold
//! 1, 2 and 4, and nothing asks them for a 3. Listing the cells of a group in
//! another order, listing a group twice, or listing a row, column or box
//! again changes no answer.
//!
//! Version 13 adds a [`DigitShading`]: run clues for the rows and columns,
//! read against cells that are shaded or not. Either a set of digits decides
//! the shading, so that a cell is shaded exactly when it holds one of them
//! and the clues bear on the digits, or the shading is a second answer value
//! of every cell. A version 13 puzzle without shading is a version 12 puzzle
//! in all but its number.
//!
//! [`check_digits`] validates one answer by reading the groups and the run
//! clues directly, and [`solve_digits`] searches for answers. The two share
//! the puzzle and nothing else. [`hint_digits`] explains one digit that
//! follows from the givens and the digits a player has entered, on a puzzle
//! without shading.

mod check;
mod hint;
mod shading;
mod solve;

use serde_json::{Map, Value, json};

use crate::document::{self, Decoded, InputError, fail};
use crate::puzzle::CellId;

pub use check::check_digits;
pub use hint::{DigitHint, DigitTechnique, MAX_HINT_FORCED_STEPS, NoHintReason, hint_digits};
pub use shading::{DigitShading, RunLine};
pub use solve::{DigitAnalysis, solve_digits};

/// The first document version of a digit puzzle, whose groups are its rows,
/// its columns, and its boxes.
pub const DIGIT_VERSION: u64 = 11;

/// The document version of a digit puzzle that lists groups of its own in
/// `rules.groups`.
pub const DIGIT_GROUPS_VERSION: u64 = 12;

/// The document version of a digit puzzle that says in `rules.shading`
/// whether its rows and columns have run clues.
pub const DIGIT_SHADING_VERSION: u64 = 13;

/// What a hint request about a puzzle with shading is told.
pub(crate) const NO_HINTS_WITH_RUN_CLUES: &str = "Hints are unavailable on grids with run clues.";

/// The most groups a document can list in `rules.groups`.
pub const MAX_DIGIT_GROUPS: usize = 64;

/// The fewest cells a group listed in `rules.groups` can have. The most is
/// the side of the board.
pub const MIN_DIGIT_GROUP_CELLS: usize = 2;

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
    /// The cells one entry of `rules.groups` lists.
    Custom,
}

/// A set of cells that must hold different digits. One with as many cells as
/// the puzzle has digits therefore holds every digit once.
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
    /// the top, columns from the left, boxes in row-major order, and custom
    /// groups in the order of the document, where the key numbers them from
    /// one.
    #[must_use]
    pub fn index(&self) -> u8 {
        self.index
    }

    /// The cells of the group, each once. A row, column or box has as many
    /// as the puzzle has digits, in ascending order. A custom group has two
    /// or more, at most as many as the puzzle has digits, in the order of the
    /// document.
    #[must_use]
    pub fn cells(&self) -> &[CellId] {
        &self.cells
    }
}

/// A digit puzzle: a square board, its givens, its groups, and its shading.
///
/// # The document
///
/// A version 11 document has exactly these fields:
///
/// ```json
/// {
///   "version": 11,
///   "title": "Four corners",
///   "width": 4,
///   "height": 4,
///   "givens": [[1, 2], [5, 4]],
///   "rules": { "boxes": { "width": 2, "height": 2 } }
/// }
/// ```
///
/// `width` and `height` are both 4 or both 9. `givens` lists `[cell, digit]`
/// pairs, at most one per cell. `rules.boxes` is `null` or the one box size
/// of the board, 2 by 2 or 3 by 3.
///
/// A version 12 document has the same fields and one more, which it must
/// have: `rules.groups`, a list of 0 to 64 groups, each a list of 2 to N
/// different cell IDs of the board.
///
/// ```json
/// "rules": { "boxes": null, "groups": [[0, 5, 10, 15], [3, 6]] }
/// ```
///
/// A version 13 document has the fields of version 12 and one more, which it
/// must have: `rules.shading`, `null` or the run clues of a [`DigitShading`].
///
/// ```json
/// "rules": {
///   "boxes": { "width": 2, "height": 2 },
///   "groups": [],
///   "shading": {
///     "rows": [null, null, [1, 1], [2]],
///     "columns": [null, null, null, [2]],
///     "digits": [2, 4]
///   }
/// }
/// ```
///
/// A document of any of the three versions may have one more top-level
/// field, `authorHints`: 1 to 16 strings of advice the author wrote for
/// players, each of 1 to 500 Unicode scalar values with at least one that is
/// not white space. A puzzle without hints leaves the field out. See
/// [`DigitPuzzle::author_hints`].
///
/// ```json
/// "authorHints": ["Look at the two long diagonals.", "Where can row 3 take a 3?"]
/// ```
///
/// A version 11 document with `rules.groups` is malformed, and so is a
/// version 12 document without it, a version 11 or 12 document with
/// `rules.shading`, a version 13 document without it, a cell listed twice in
/// one group, and any unknown field. A decoded puzzle keeps its version, the
/// order of its groups, the order of the cells in each, the order of the
/// digits that shade, and its written hints, and encodes back to the
/// document it was read from. Groups are numbered from 1 in the order of the
/// document.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DigitPuzzle {
    version: u64,
    title: String,
    /// In the order of the document, repeats included, each as written.
    author_hints: Vec<String>,
    side: u8,
    boxes: Option<(u8, u8)>,
    givens: Vec<(CellId, u8)>,
    groups: Vec<DigitGroup>,
    /// How many of the groups are rows, columns, and boxes. The custom
    /// groups follow them.
    built_in: usize,
    shading: Option<DigitShading>,
}

impl DigitPuzzle {
    /// The version of the document the puzzle was read from: 11, 12 or 13.
    /// Versions 12 and 13 list custom groups and keep their number with
    /// none, and version 13 keeps its number without shading.
    #[must_use]
    pub fn version(&self) -> u64 {
        self.version
    }

    /// The title, which may be empty.
    #[must_use]
    pub fn title(&self) -> &str {
        &self.title
    }

    /// The advice the author wrote for players, from the `authorHints` field
    /// a document of any version may have: at most
    /// [`MAX_AUTHOR_HINTS`](crate::MAX_AUTHOR_HINTS), in the author's order,
    /// or none for a document without the field.
    ///
    /// Each hint is the text of the document exactly, with its white space,
    /// its markup as plain characters, and any repeat of another hint. It is
    /// words for a person and nothing else: [`check_digits`],
    /// [`solve_digits`] and [`hint_digits`] never read it, so it changes no
    /// verdict, no answer, no message, and no use of a node budget, and
    /// nothing verifies that the advice is true of the puzzle. It has
    /// nothing to do with a [`DigitHint`], which the engine proves.
    #[must_use]
    pub fn author_hints(&self) -> &[String] {
        &self.author_hints
    }

    /// The number of cells along each side, 4 or 9. It is also the largest
    /// digit and the number of cells in every row, column, and box.
    #[must_use]
    pub fn side(&self) -> u8 {
        self.side
    }

    /// The number of cells on the board.
    #[must_use]
    pub fn cell_count(&self) -> usize {
        usize::from(self.side) * usize::from(self.side)
    }

    /// The width and height of the boxes, or nothing for a puzzle without
    /// them.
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
    /// then the boxes in row-major order when the puzzle has them, then the
    /// custom groups in the order of the document.
    #[must_use]
    pub fn groups(&self) -> &[DigitGroup] {
        &self.groups
    }

    /// The groups `rules.groups` lists, in the order of the document, repeats
    /// included. A version 11 puzzle has none.
    #[must_use]
    pub fn custom_groups(&self) -> &[DigitGroup] {
        &self.groups[self.built_in..]
    }

    /// The run clues and what decides the shading, or nothing for a puzzle
    /// of digits alone. Only a version 13 puzzle can have them.
    #[must_use]
    pub fn shading(&self) -> Option<&DigitShading> {
        self.shading.as_ref()
    }

    /// Whether an answer lists shaded cells of its own beside the digits:
    /// the puzzle has shading and no set of digits decides it.
    #[must_use]
    pub fn has_independent_shading(&self) -> bool {
        self.shading
            .as_ref()
            .is_some_and(DigitShading::is_independent)
    }

    /// Whether a group has as many cells as the puzzle has digits, and so
    /// holds every digit once. Every row, column, and box does.
    #[must_use]
    pub fn is_full(&self, group: &DigitGroup) -> bool {
        group.cells.len() == usize::from(self.side)
    }

    /// The name of a cell as the board shows it: its column letter and its
    /// row number, so that cell 0 is `A1`.
    #[must_use]
    pub fn coordinate(&self, cell: CellId) -> String {
        let side = CellId::from(self.side);
        // A column of a board of at most 9 by 9 has a letter from A to I.
        let column = u8::try_from(cell % side).map_or('?', |column| char::from(b'A' + column));
        let row = cell / side + 1;
        format!("{column}{row}")
    }

    /// Decodes a digit puzzle document from JSON text.
    ///
    /// # Errors
    ///
    /// Returns the first problem found when the text is not JSON, is not
    /// version 11, 12 or 13, has unknown or missing fields, or describes a
    /// board, box size, given, group, or shading this engine cannot
    /// interpret.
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

    /// Encodes the puzzle in the document format, in the version it was read
    /// from, with its givens, its groups, and their cells in their order,
    /// and with its written hints as they were read. A puzzle without hints
    /// has no `authorHints` field.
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
        let mut rules = json!({ "boxes": boxes });
        if self.version >= DIGIT_GROUPS_VERSION {
            let groups: Vec<&[CellId]> =
                self.custom_groups().iter().map(DigitGroup::cells).collect();
            rules["groups"] = json!(groups);
        }
        if self.version >= DIGIT_SHADING_VERSION {
            rules["shading"] = self
                .shading
                .as_ref()
                .map_or(Value::Null, DigitShading::to_value);
        }
        let mut encoded = json!({
            "version": self.version,
            "title": self.title,
            "width": self.side,
            "height": self.side,
            "givens": givens,
            "rules": rules,
        });
        if !self.author_hints.is_empty() {
            encoded[document::AUTHOR_HINTS_FIELD] = json!(self.author_hints);
        }
        encoded
    }
}

/// The name of a group as a player would point at it. A box is named by its
/// first and last cells, and a custom group by its number in the key.
fn group_name(puzzle: &DigitPuzzle, group: &DigitGroup) -> String {
    match group.kind() {
        DigitGroupKind::Row => format!("Row {}", group.index() + 1),
        DigitGroupKind::Column => format!("Column {}", char::from(b'A' + group.index())),
        DigitGroupKind::Custom => format!("Group {}", u16::from(group.index()) + 1),
        DigitGroupKind::Box => {
            let ends = group.cells().first().zip(group.cells().last());
            ends.map_or_else(String::new, |(&first, &last)| {
                format!(
                    "The box from {} to {}",
                    puzzle.coordinate(first),
                    puzzle.coordinate(last)
                )
            })
        }
    }
}

/// The rows, columns, and boxes of a board, in that order.
fn groups_of(side: u8, boxes: Option<(u8, u8)>) -> Vec<DigitGroup> {
    let group = |kind, index, cells| DigitGroup { kind, index, cells };
    let mut groups = Vec::new();
    for row in 0..side {
        let cells = (0..side).map(|column| row * side + column);
        groups.push(group(
            DigitGroupKind::Row,
            row,
            cells.map(CellId::from).collect(),
        ));
    }
    for column in 0..side {
        let cells = (0..side).map(|row| row * side + column);
        groups.push(group(
            DigitGroupKind::Column,
            column,
            cells.map(CellId::from).collect(),
        ));
    }
    if let Some((width, height)) = boxes {
        let across = side / width;
        for index in 0..side {
            let (left, top) = (index % across * width, index / across * height);
            let cells = (0..height)
                .flat_map(|row| (0..width).map(move |column| (top + row) * side + left + column))
                .map(CellId::from)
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
        .is_some_and(|version| document::integer(version, "").is_ok_and(is_digit_version))
}

/// Whether a document version is one of the digit puzzle's.
pub(crate) fn is_digit_version(version: u64) -> bool {
    (DIGIT_VERSION..=DIGIT_SHADING_VERSION).contains(&version)
}

/// Decodes a digit puzzle document found at `path` in the input.
pub(crate) fn puzzle(value: &Value, path: &str) -> Decoded<DigitPuzzle> {
    let fields = document::object(value, path)?;
    let (version, version_path) = document::field(fields, path, "version")?;
    let version = document::integer(version, &version_path)?;
    if !is_digit_version(version) {
        return fail(
            &version_path,
            format!(
                "expected version {DIGIT_VERSION}, {DIGIT_GROUPS_VERSION} or \
                 {DIGIT_SHADING_VERSION} for a digit puzzle, found {version}"
            ),
        );
    }
    document::only_fields(
        fields,
        path,
        &[
            "version",
            "title",
            "width",
            "height",
            "givens",
            "rules",
            document::AUTHOR_HINTS_FIELD,
        ],
    )?;
    let title = document::title_in(fields, path)?;
    let author_hints = document::author_hints_in(fields, path)?;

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
    let rules = document::object(rules, &rules_path)?;
    // Version 12 added the list of custom groups and version 13 the
    // shading. A version that has a field must have it.
    let grouped = version >= DIGIT_GROUPS_VERSION;
    let shaded = version >= DIGIT_SHADING_VERSION;
    let known: &[&str] = match (grouped, shaded) {
        (_, true) => &["boxes", "groups", "shading"],
        (true, false) => &["boxes", "groups"],
        (false, false) => &["boxes"],
    };
    document::only_fields(rules, &rules_path, known)?;
    let (boxes, boxes_path) = document::field(rules, &rules_path, "boxes")?;
    let boxes = boxes_at(boxes, &boxes_path, side, box_side)?;
    let custom = if grouped {
        groups_in(rules, &rules_path, side)?
    } else {
        Vec::new()
    };
    let shading = if shaded {
        shading::shading_in(rules, &rules_path, side)?
    } else {
        None
    };

    let mut groups = groups_of(side, boxes);
    let built_in = groups.len();
    groups.extend(custom);
    Ok(DigitPuzzle {
        version,
        title: title.to_owned(),
        author_hints,
        side,
        boxes,
        givens,
        groups,
        built_in,
        shading,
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
    let cell = cell_at(cell, &format!("{path}[0]"), side)?;
    let digit = document::bounded(digit, &format!("{path}[1]"), 1, side)?;
    Ok((cell, digit))
}

/// Reads the digits a player has entered, a list of `[cell, digit]` pairs
/// found at `path`, for the given puzzle. Each names a cell and a digit of
/// the board. Whether the cells are free of givens and listed once is for
/// [`hint_digits`] to say.
pub(crate) fn entries(
    value: &Value,
    path: &str,
    puzzle: &DigitPuzzle,
) -> Decoded<Vec<(CellId, u8)>> {
    let listed = document::array(value, path)?;
    listed
        .iter()
        .enumerate()
        .map(|(index, entry)| cell_digit(entry, &format!("{path}[{index}]"), puzzle.side()))
        .collect()
}

/// Reads the ID of a cell of a board with the given side.
fn cell_at(value: &Value, path: &str, side: u8) -> Decoded<CellId> {
    let whole = document::integer(value, path)?;
    let last = side * side - 1;
    match u8::try_from(whole) {
        Ok(cell) if cell <= last => Ok(CellId::from(cell)),
        _ => fail(
            path,
            format!(
                "cell {whole} is outside the {side}x{side} grid, whose cell IDs run from 0 to \
                 {last}"
            ),
        ),
    }
}

/// Reads the custom groups in the order of the document, keeping the order
/// of the cells in each.
fn groups_in(fields: &Map<String, Value>, path: &str, side: u8) -> Decoded<Vec<DigitGroup>> {
    let (list, list_path) = document::field(fields, path, "groups")?;
    let count = document::array(list, &list_path)?.len();
    if count > MAX_DIGIT_GROUPS {
        return fail(
            &list_path,
            format!("expected at most {MAX_DIGIT_GROUPS} groups, found {count}"),
        );
    }
    let mut groups = Vec::with_capacity(count);
    for ((entry, entry_path), index) in document::items(fields, path, "groups")?.zip(0_u8..) {
        let listed = document::array(entry, &entry_path)?;
        if !(MIN_DIGIT_GROUP_CELLS..=usize::from(side)).contains(&listed.len()) {
            return fail(
                &entry_path,
                format!(
                    "expected {MIN_DIGIT_GROUP_CELLS} to {side} cells in a group of a \
                     {side}x{side} grid, found {}",
                    listed.len()
                ),
            );
        }
        let mut seen = [false; MAX_DIGIT_CELLS];
        let mut cells = Vec::with_capacity(listed.len());
        for (position, cell) in listed.iter().enumerate() {
            let cell_path = format!("{entry_path}[{position}]");
            let cell = cell_at(cell, &cell_path, side)?;
            if std::mem::replace(&mut seen[usize::from(cell)], true) {
                return fail(
                    &cell_path,
                    format!("cell {cell} is listed more than once in the group"),
                );
            }
            cells.push(cell);
        }
        groups.push(DigitGroup {
            kind: DigitGroupKind::Custom,
            index,
            cells,
        });
    }
    Ok(groups)
}

/// Reads whether the board has boxes and how large.
fn boxes_at(boxes: &Value, boxes_path: &str, side: u8, box_side: u8) -> Decoded<Option<(u8, u8)>> {
    if boxes.is_null() {
        return Ok(None);
    }
    let fields = document::object(boxes, boxes_path)?;
    document::only_fields(fields, boxes_path, &["width", "height"])?;
    for name in ["width", "height"] {
        let (length, length_path) = document::field(fields, boxes_path, name)?;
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

/// A complete assignment of digits to the cells of a digit puzzle, with the
/// shaded cells where the shading is an answer value of its own.
///
/// An answer from [`solve_digits`] lists every cell once in ascending order,
/// givens included, and the shaded cells in ascending order. [`check_digits`]
/// accepts any value and rejects one that is incomplete or refers to a cell
/// or digit the puzzle does not have.
#[derive(Clone, Debug, Default, PartialEq, Eq, Hash)]
pub struct DigitAnswer {
    /// The digit of each cell as `(cell, digit)`.
    pub digits: Vec<(CellId, u8)>,
    /// The shaded cells, every other cell being unshaded, for a puzzle whose
    /// shading no set of digits decides
    /// ([`DigitPuzzle::has_independent_shading`]). Nothing for any other
    /// puzzle, where the digits are the whole answer.
    pub shaded: Option<Vec<CellId>>,
}

impl DigitAnswer {
    /// Decodes an answer to `puzzle` from JSON text.
    ///
    /// # Errors
    ///
    /// Returns the first problem found when the text is not JSON or does not
    /// follow the answer format: exactly the fields `colors`, `edges`, and
    /// `digits`, the first two empty, and every cell of the board listed once
    /// in ascending order with a digit the board has. An answer to a puzzle
    /// with independent shading has one more field, which it must have:
    /// `shaded`, the shaded cells in ascending order, each once. No other
    /// answer may have it.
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
        let mut answer = json!({ "colors": [], "edges": [], "digits": digits });
        if let Some(shaded) = &self.shaded {
            answer["shaded"] = json!(shaded);
        }
        answer
    }
}

/// Decodes an answer document found at `path`, for the given puzzle.
///
/// This enforces the answer format. Whether the answer is correct is for
/// [`check_digits`] to say.
pub(crate) fn answer(value: &Value, path: &str, puzzle: &DigitPuzzle) -> Decoded<DigitAnswer> {
    let fields = document::object(value, path)?;
    // Only shading that no digit decides is part of an answer.
    let independent = puzzle.has_independent_shading();
    let known: &[&str] = if independent {
        &["colors", "edges", "digits", "shaded"]
    } else {
        &["colors", "edges", "digits"]
    };
    document::only_fields(fields, path, known)?;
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
    let shaded = if independent {
        Some(shaded_in(fields, path, puzzle.side())?)
    } else {
        None
    };
    Ok(DigitAnswer { digits, shaded })
}

/// Reads the shaded cells of an answer, each once in ascending order.
fn shaded_in(fields: &Map<String, Value>, path: &str, side: u8) -> Decoded<Vec<CellId>> {
    let mut shaded: Vec<CellId> = Vec::new();
    for (entry, entry_path) in document::items(fields, path, "shaded")? {
        let cell = cell_at(entry, &entry_path, side)?;
        if let Some(&previous) = shaded.last()
            && previous >= cell
        {
            return fail(
                &entry_path,
                format!(
                    "list each shaded cell once in ascending order; cell {cell} follows cell \
                     {previous}"
                ),
            );
        }
        shaded.push(cell);
    }
    Ok(shaded)
}
