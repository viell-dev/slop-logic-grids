//! Decoding and encoding of the puzzle and answer documents.
//!
//! Every check that decides whether a document is usable lives here, so a
//! [`Puzzle`] that exists is one the checker and solver can interpret. Errors
//! name the place in the document and say what was expected there.

use std::fmt;

use serde_json::{Map, Value, json};

use crate::puzzle::{
    Answer, AnswerMode, CellId, CellMask, ChainClue, ChainDisplay, ChainJoin, Color, CountClue,
    CountDisplay, CountTarget, EdgeState, Grid, Ink, LEGACY_MAX_RUN_LENGTH,
    LEGACY_MAX_RUNS_PER_LINE, LEGACY_MAX_SIDE, MAX_AUTHOR_HINT_CHARS, MAX_AUTHOR_HINTS, MAX_CHAINS,
    MAX_COUNT, MAX_COUNTS, MAX_DIFFERENCE, MAX_INKS, MAX_PATH_CELLS, MAX_REGION_SIZE,
    MAX_RUN_LENGTH, MAX_RUNS_PER_LINE, MAX_SIDE, MAX_TITLE_CHARS, MIN_PATH_CELLS, Puzzle,
    RegionShape, Relation, Rules, Runs, SHAPE_SIDE, Tile, TileKind, TileRun, TileRuns, TileValue,
    Transformations,
};

/// The first document version whose boards can have up to [`MAX_SIDE`]
/// columns and rows and whose run clues can list up to [`MAX_RUNS_PER_LINE`]
/// runs of up to [`MAX_RUN_LENGTH`] cells. It has the fields of version 10
/// and continues the color and region versions after the digit versions.
pub(crate) const LARGE_GRID_VERSION: u64 = 14;

/// The limits that depend on the version of a color and region document.
/// Every other limit is the same for all of them.
#[derive(Clone, Copy)]
struct Limits {
    /// The largest board width and height.
    side: u8,
    /// The most runs the clue for one line can list.
    runs_per_line: usize,
    /// The longest run a clue can name.
    run_length: u8,
}

impl Limits {
    /// The limits of a document of the given version. Versions 1 to 10 keep
    /// the limits they were written with.
    const fn of(version: u64) -> Self {
        if version >= LARGE_GRID_VERSION {
            Self {
                side: MAX_SIDE,
                runs_per_line: MAX_RUNS_PER_LINE,
                run_length: MAX_RUN_LENGTH,
            }
        } else {
            Self {
                side: LEGACY_MAX_SIDE,
                runs_per_line: LEGACY_MAX_RUNS_PER_LINE,
                run_length: LEGACY_MAX_RUN_LENGTH,
            }
        }
    }
}

/// The optional top-level field of a puzzle document of either family that
/// lists the author's written hints.
pub(crate) const AUTHOR_HINTS_FIELD: &str = "authorHints";

/// Top-level fields are cumulative. Versions 3 and 4 added fields inside
/// `rules` only, and version 14 has the fields of version 10. Each reader
/// checks for missing fields when reading them. The written hints belong to
/// no version: a document of any may have them.
fn puzzle_field(name: &str, version: u64) -> bool {
    match name {
        "version" | "title" | "width" | "height" | "holes" | "colors" | "edges" | "rules"
        | AUTHOR_HINTS_FIELD => true,
        "answerMode" | "relations" => version >= 2,
        "areas" => version >= 5,
        "differences" => version >= 6,
        "shapes" => version >= 7,
        "counts" => version >= 8,
        "chains" => version >= 9,
        "tileRuns" => version >= 10,
        _ => false,
    }
}

/// The largest whole number a JSON document can carry exactly through a
/// JavaScript host, `Number.MAX_SAFE_INTEGER`.
pub(crate) const MAX_INTEGER: u64 = (1 << 53) - 1;

/// A document or request the engine cannot interpret.
///
/// Displayed as the place in the input followed by the problem found there,
/// for example `puzzle.holes[1]: cell 9 is outside the 3x2 grid`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InputError {
    path: String,
    problem: String,
}

impl InputError {
    pub(crate) fn new(path: &str, problem: impl Into<String>) -> Self {
        Self {
            path: path.to_owned(),
            problem: problem.into(),
        }
    }

    /// The place in the input where the problem was found, such as
    /// `puzzle.edges[2]`.
    #[must_use]
    pub fn path(&self) -> &str {
        &self.path
    }

    /// What is wrong at that place.
    #[must_use]
    pub fn problem(&self) -> &str {
        &self.problem
    }
}

impl fmt::Display for InputError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{}: {}", self.path, self.problem)
    }
}

impl std::error::Error for InputError {}

pub(crate) type Decoded<T> = Result<T, InputError>;

pub(crate) fn fail<T>(path: &str, problem: impl Into<String>) -> Decoded<T> {
    Err(InputError::new(path, problem))
}

fn kind(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "a boolean",
        Value::Number(_) => "a number",
        Value::String(_) => "a string",
        Value::Array(_) => "an array",
        Value::Object(_) => "an object",
    }
}

pub(crate) fn object<'a>(value: &'a Value, path: &str) -> Decoded<&'a Map<String, Value>> {
    match value {
        Value::Object(fields) => Ok(fields),
        other => fail(path, format!("expected an object, found {}", kind(other))),
    }
}

/// Rejects any field of `fields` that is not in `allowed`.
pub(crate) fn only_fields(
    fields: &Map<String, Value>,
    path: &str,
    allowed: &[&str],
) -> Decoded<()> {
    only_fields_matching(fields, path, |name| allowed.contains(&name))
}

fn only_fields_matching(
    fields: &Map<String, Value>,
    path: &str,
    allowed: impl Fn(&str) -> bool,
) -> Decoded<()> {
    match fields.keys().find(|name| !allowed(name)) {
        Some(unknown) => fail(path, format!("unknown field {unknown:?}")),
        None => Ok(()),
    }
}

/// Finds a required field, returning its value and its path.
pub(crate) fn field<'a>(
    fields: &'a Map<String, Value>,
    path: &str,
    name: &str,
) -> Decoded<(&'a Value, String)> {
    match fields.get(name) {
        Some(value) => Ok((value, format!("{path}.{name}"))),
        None => fail(path, format!("missing field {name:?}")),
    }
}

pub(crate) fn string<'a>(value: &'a Value, path: &str) -> Decoded<&'a str> {
    match value {
        Value::String(text) => Ok(text),
        other => fail(path, format!("expected a string, found {}", kind(other))),
    }
}

fn boolean(value: &Value, path: &str) -> Decoded<bool> {
    match value {
        Value::Bool(flag) => Ok(*flag),
        other => fail(
            path,
            format!("expected true or false, found {}", kind(other)),
        ),
    }
}

pub(crate) fn array<'a>(value: &'a Value, path: &str) -> Decoded<&'a [Value]> {
    match value {
        Value::Array(items) => Ok(items),
        other => fail(path, format!("expected an array, found {}", kind(other))),
    }
}

pub(crate) fn tuple<'a, const N: usize>(value: &'a Value, path: &str) -> Decoded<&'a [Value; N]> {
    let items = array(value, path)?;
    items.try_into().or_else(|_| {
        fail(
            path,
            format!("expected an array of {N} items, found {}", items.len()),
        )
    })
}

/// Reads a whole number. A number written with a zero fraction, such as `3.0`,
/// counts, so that this decoder accepts what a JavaScript host accepts.
pub(crate) fn integer(value: &Value, path: &str) -> Decoded<u64> {
    bounded(value, path, 0, MAX_INTEGER)
}

/// Report the field's own bounds even for negative or fractional coordinates.
pub(crate) fn bounded<T>(value: &Value, path: &str, low: T, high: T) -> Decoded<T>
where
    T: TryFrom<u64> + PartialOrd + Copy + fmt::Display,
{
    let Value::Number(number) = value else {
        return fail(
            path,
            format!("expected a whole number, found {}", kind(value)),
        );
    };
    #[expect(
        clippy::cast_precision_loss,
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "the range check keeps the conversions exact"
    )]
    let exact = number.as_u64().or_else(|| {
        number
            .as_f64()
            .filter(|float| float.fract() == 0.0 && (0.0..=MAX_INTEGER as f64).contains(float))
            .map(|float| float as u64)
    });
    match exact.and_then(|whole| T::try_from(whole).ok()) {
        Some(whole) if (low..=high).contains(&whole) => Ok(whole),
        _ => fail(
            path,
            format!("expected a whole number from {low} to {high}, found {number}"),
        ),
    }
}

/// Reads a cell ID that lies on the board, hole or not.
fn cell(value: &Value, path: &str, grid: &Grid) -> Decoded<CellId> {
    let whole = integer(value, path)?;
    match CellId::try_from(whole) {
        Ok(id) if id < grid.cell_count() => Ok(id),
        _ => fail(
            path,
            format!(
                "cell {whole} is outside the {}x{} grid, whose cell IDs run from 0 to {}",
                grid.width(),
                grid.height(),
                grid.cell_count() - 1,
            ),
        ),
    }
}

/// Reads the ID of a cell that is not a hole.
fn active_cell(value: &Value, path: &str, grid: &Grid) -> Decoded<CellId> {
    let id = cell(value, path, grid)?;
    if grid.is_active(id) {
        Ok(id)
    } else {
        fail(path, format!("cell {id} is a hole"))
    }
}

/// Reads one of a fixed set of names, which `choices` lists for the error.
fn named<T>(value: &Value, path: &str, read: fn(&str) -> Option<T>, choices: &str) -> Decoded<T> {
    let name = string(value, path)?;
    read(name).ok_or_else(|| InputError::new(path, format!("expected {choices}, found {name:?}")))
}

/// Reads one `[cell, color]` entry.
fn colored_cell(value: &Value, path: &str, grid: &Grid) -> Decoded<(CellId, Color)> {
    let [id, color] = tuple(value, path)?;
    let id = active_cell(id, &format!("{path}[0]"), grid)?;
    let color = named(
        color,
        &format!("{path}[1]"),
        Color::from_name,
        "\"blue\" or \"yellow\"",
    )?;
    Ok((id, color))
}

/// Reads one `[low, high, name]` entry about the edge two cells share.
/// Requiring the lower ID first gives every shared edge a single spelling, so
/// two entries cannot describe one edge differently without being recognized
/// as the same edge.
fn shared_edge<T>(
    value: &Value,
    path: &str,
    grid: &Grid,
    read: fn(&str) -> Option<T>,
    choices: &str,
) -> Decoded<(CellId, CellId, T)> {
    let [low, high, name] = tuple(value, path)?;
    let (low, high) = shared_side(low, high, path, grid)?;
    let name = named(name, &format!("{path}[2]"), read, choices)?;
    Ok((low, high, name))
}

/// Reads the two cells of an entry about a shared side, found at `path`:
/// active cells that share a side, lower ID first.
fn shared_side(low: &Value, high: &Value, path: &str, grid: &Grid) -> Decoded<(CellId, CellId)> {
    let low = active_cell(low, &format!("{path}[0]"), grid)?;
    let high = active_cell(high, &format!("{path}[1]"), grid)?;
    if low == high {
        return fail(
            path,
            format!("an edge joins two cells, not cell {low} twice"),
        );
    }
    if low > high {
        return fail(
            path,
            format!("write the lower cell ID first: [{high}, {low}, ...]"),
        );
    }
    if !grid.are_adjacent(low, high) {
        return fail(path, format!("cells {low} and {high} do not share a side"));
    }
    Ok((low, high))
}

/// Reads one `[low, high, state]` entry.
fn edge(value: &Value, path: &str, grid: &Grid) -> Decoded<(CellId, CellId, EdgeState)> {
    shared_edge(
        value,
        path,
        grid,
        EdgeState::from_name,
        "\"open\" or \"border\"",
    )
}

/// Reads one `[low, high, difference]` entry. The bounds of a difference are
/// the same for every board, so one no two regions of the board could have is
/// still read.
fn difference(value: &Value, path: &str, grid: &Grid) -> Decoded<(CellId, CellId, u8)> {
    let [low, high, difference] = tuple(value, path)?;
    let (low, high) = shared_side(low, high, path, grid)?;
    let difference = bounded(difference, &format!("{path}[2]"), 0, MAX_DIFFERENCE)?;
    Ok((low, high, difference))
}

/// Reads one `[low, high, relation]` entry.
fn relation(value: &Value, path: &str, grid: &Grid) -> Decoded<(CellId, CellId, Relation)> {
    shared_edge(
        value,
        path,
        grid,
        Relation::from_name,
        "\"same\" or \"different\"",
    )
}

pub(crate) fn items<'a>(
    fields: &'a Map<String, Value>,
    path: &str,
    name: &str,
) -> Decoded<impl Iterator<Item = (&'a Value, String)>> {
    let (value, path) = field(fields, path, name)?;
    let entries = array(value, &path)?;
    Ok(entries
        .iter()
        .enumerate()
        .map(move |(index, entry)| (entry, format!("{path}[{index}]"))))
}

/// The color and region versions decide which fields this decoder accepts.
fn grid_version(fields: &Map<String, Value>, path: &str) -> Decoded<u64> {
    let (version, version_path) = field(fields, path, "version")?;
    match integer(version, &version_path)? {
        version @ (1..=10 | LARGE_GRID_VERSION) => Ok(version),
        version if crate::digits::is_digit_version(version) => fail(
            &version_path,
            "expected a color or region puzzle, found a digit puzzle",
        ),
        other => fail(
            &version_path,
            format!(
                "unsupported puzzle version {other}; this engine reads versions 1 to 10 and \
                 {LARGE_GRID_VERSION} for colors and regions and {} to {} for digits",
                crate::DIGIT_VERSION,
                crate::DIGIT_SHADING_VERSION
            ),
        ),
    }
}

/// Decodes a puzzle document found at `path` in the input.
pub(crate) fn puzzle(value: &Value, path: &str) -> Decoded<Puzzle> {
    let fields = object(value, path)?;
    let version = grid_version(fields, path)?;
    let limits = Limits::of(version);
    let extended = version >= 2;
    only_fields_matching(fields, path, |name| puzzle_field(name, version))?;

    let title = title_in(fields, path)?;
    let author_hints = author_hints_in(fields, path)?;
    let grid = grid_in(fields, path, limits)?;
    let color_clues = color_clues_in(fields, path, &grid)?;
    let edge_clues = once_per_edge(fields, path, "edges", "clue", |entry, entry_path| {
        edge(entry, entry_path, &grid)
    })?;
    // Version 1 always requires both colors and borders and has no relations.
    // The later versions say what they require.
    let (answer_mode, relations) = if extended {
        let (mode, mode_path) = field(fields, path, "answerMode")?;
        let mode = named(
            mode,
            &mode_path,
            AnswerMode::from_name,
            "\"colors\", \"borders\", or \"both\"",
        )?;
        let relations = once_per_edge(
            fields,
            path,
            "relations",
            "relation",
            |entry, entry_path| relation(entry, entry_path, &grid),
        )?;
        (mode, relations)
    } else {
        (AnswerMode::Both, Vec::new())
    };
    // Area clues exist from version 5 on, and an earlier document has none.
    let area_clues = if version >= 5 {
        area_clues_in(fields, path, &grid)?
    } else {
        Vec::new()
    };
    // Difference clues exist from version 6 on, in the same way.
    let difference_clues = if version >= 6 {
        once_per_edge(
            fields,
            path,
            "differences",
            "difference clue",
            |entry, entry_path| difference(entry, entry_path, &grid),
        )?
    } else {
        Vec::new()
    };
    // Shape clues exist from version 7 on, in the same way.
    let shape_clues = if version >= 7 {
        shape_clues_in(fields, path, &grid)?
    } else {
        Vec::new()
    };
    // Count clues exist from version 8 on, in the same way.
    let counts = if version >= 8 {
        counts_in(fields, path, &grid)?
    } else {
        Vec::new()
    };
    // Path conditions exist from version 9 on, in the same way.
    let chains = if version >= 9 {
        chains_in(fields, path, &grid)?
    } else {
        Vec::new()
    };
    // Tile runs exist from version 10 on. Such a document must say so even
    // when it has none, and an earlier one cannot have the field at all.
    let tile_runs = if version >= 10 {
        tile_runs_in(fields, path, &grid, limits)?
    } else {
        None
    };
    let (rules, rules_path) = field(fields, path, "rules")?;
    let rules = rules_at(rules, &rules_path, version, &grid, limits)?;

    let puzzle = Puzzle {
        title: title.to_owned(),
        author_hints,
        grid,
        answer_mode,
        color_clues,
        edge_clues,
        relations,
        area_clues,
        difference_clues,
        shape_clues,
        counts,
        chains,
        tile_runs,
        rules,
    };
    validate_answer_mode(&puzzle, path)?;
    validate_tile_layer(&puzzle, path)?;
    Ok(puzzle)
}

pub(crate) fn title_in<'a>(fields: &'a Map<String, Value>, path: &str) -> Decoded<&'a str> {
    let (title, title_path) = field(fields, path, "title")?;
    let title = string(title, &title_path)?;
    let length = title.chars().count();
    if length > MAX_TITLE_CHARS {
        return fail(
            &title_path,
            format!("the title has {length} characters; the limit is {MAX_TITLE_CHARS}"),
        );
    }
    Ok(title)
}

/// Whether a character leaves a hint blank: one with the Unicode
/// `White_Space` property, or U+FEFF, which a JavaScript host counts as
/// white space too.
fn is_blank(character: char) -> bool {
    character.is_whitespace() || character == '\u{FEFF}'
}

/// Reads the written hints of a puzzle document of either family, whatever
/// its version, in the order of the document. A document without the field
/// has none, and that is the only way to have none: a list that is there
/// holds 1 to [`MAX_AUTHOR_HINTS`] strings, each of 1 to
/// [`MAX_AUTHOR_HINT_CHARS`] Unicode scalar values with at least one that is
/// not white space.
///
/// A hint is kept exactly as written, white space, markup and repeats
/// included. Text here is always well formed: the JSON reader refuses half
/// of a surrogate pair before any document is decoded. A problem names the
/// hint by its place in the list and never repeats its text.
pub(crate) fn author_hints_in(fields: &Map<String, Value>, path: &str) -> Decoded<Vec<String>> {
    let Some(value) = fields.get(AUTHOR_HINTS_FIELD) else {
        return Ok(Vec::new());
    };
    let list_path = format!("{path}.{AUTHOR_HINTS_FIELD}");
    let entries = array(value, &list_path)?;
    if entries.is_empty() {
        return fail(
            &list_path,
            format!(
                "expected 1 to {MAX_AUTHOR_HINTS} hints, found 0; a puzzle without hints leaves \
                 the field out"
            ),
        );
    }
    if entries.len() > MAX_AUTHOR_HINTS {
        return fail(
            &list_path,
            format!(
                "expected 1 to {MAX_AUTHOR_HINTS} hints, found {}",
                entries.len()
            ),
        );
    }
    entries
        .iter()
        .enumerate()
        .map(|(index, entry)| {
            let entry_path = format!("{list_path}[{index}]");
            let hint = string(entry, &entry_path)?;
            let length = hint.chars().count();
            if length > MAX_AUTHOR_HINT_CHARS {
                return fail(
                    &entry_path,
                    format!(
                        "the hint has {length} characters; the limit is {MAX_AUTHOR_HINT_CHARS}"
                    ),
                );
            }
            if hint.chars().all(is_blank) {
                return fail(
                    &entry_path,
                    if length == 0 {
                        "the hint is empty; a hint has at least one character that is not white \
                         space"
                    } else {
                        "the hint is blank; a hint has at least one character that is not white \
                         space"
                    },
                );
            }
            Ok(hint.to_owned())
        })
        .collect()
}

/// Reads the board: its size, within the limits of the document's version,
/// and the cells cut out of it.
fn grid_in(fields: &Map<String, Value>, path: &str, limits: Limits) -> Decoded<Grid> {
    let (width, width_path) = field(fields, path, "width")?;
    let width = bounded(width, &width_path, 1, limits.side)?;
    let (height, height_path) = field(fields, path, "height")?;
    let height = bounded(height, &height_path, 1, limits.side)?;

    let board = Grid::new(width, height, &CellMask::EMPTY);
    let mut holes = CellMask::EMPTY;
    for (entry, entry_path) in items(fields, path, "holes")? {
        let id = cell(entry, &entry_path, &board)?;
        if holes.contains(usize::from(id)) {
            return fail(&entry_path, format!("cell {id} is listed more than once"));
        }
        holes.insert(usize::from(id));
    }
    let grid = Grid::new(width, height, &holes);
    if grid.cells().next().is_none() {
        return fail(
            &format!("{path}.holes"),
            "every cell is a hole; a puzzle needs at least one cell",
        );
    }
    Ok(grid)
}

/// Reads the color clues, at most one per cell, sorted by cell.
fn color_clues_in(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
) -> Decoded<Vec<(CellId, Color)>> {
    let mut color_clues: Vec<(CellId, Color)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "colors")? {
        let clue = colored_cell(entry, &entry_path, grid)?;
        if color_clues.iter().any(|&(id, _)| id == clue.0) {
            return fail(
                &entry_path,
                format!("cell {} already has a color clue", clue.0),
            );
        }
        color_clues.push(clue);
    }
    color_clues.sort_unstable_by_key(|&(id, _)| id);
    Ok(color_clues)
}

/// Reads the area clues, at most one per cell, sorted by cell. The bounds of a
/// size are the same for every board, so a number no region of the board
/// could reach is still read.
fn area_clues_in(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
) -> Decoded<Vec<(CellId, u8)>> {
    let mut area_clues: Vec<(CellId, u8)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "areas")? {
        let [id, size] = tuple(entry, &entry_path)?;
        let id = active_cell(id, &format!("{entry_path}[0]"), grid)?;
        let size = bounded(size, &format!("{entry_path}[1]"), 1, MAX_REGION_SIZE)?;
        if area_clues.iter().any(|&(listed, _)| listed == id) {
            return fail(&entry_path, format!("cell {id} already has an area clue"));
        }
        area_clues.push((id, size));
    }
    area_clues.sort_unstable_by_key(|&(id, _)| id);
    Ok(area_clues)
}

/// Reads the shape clues, at most one per cell, sorted by cell. Each shape is
/// read as a region shape is, whatever the board, so one that fits nowhere
/// around its cell is still read.
fn shape_clues_in(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
) -> Decoded<Vec<(CellId, RegionShape)>> {
    let mut shape_clues: Vec<(CellId, RegionShape)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "shapes")? {
        let [id, shape] = tuple(entry, &entry_path)?;
        let id = active_cell(id, &format!("{entry_path}[0]"), grid)?;
        let shape = region_shape(shape, &format!("{entry_path}[1]"))?;
        if shape_clues.iter().any(|&(listed, _)| listed == id) {
            return fail(&entry_path, format!("cell {id} already has a shape clue"));
        }
        shape_clues.push((id, shape));
    }
    shape_clues.sort_unstable_by_key(|&(id, _)| id);
    Ok(shape_clues)
}

/// Reads the count clues in the order they are listed. Clues may repeat and
/// contradict one another, so each is read on its own.
fn counts_in(fields: &Map<String, Value>, path: &str, grid: &Grid) -> Decoded<Vec<CountClue>> {
    let (value, list_path) = field(fields, path, "counts")?;
    let entries = array(value, &list_path)?;
    if entries.len() > MAX_COUNTS {
        return fail(
            &list_path,
            format!(
                "a puzzle has at most {MAX_COUNTS} count clues, found {}",
                entries.len()
            ),
        );
    }
    entries
        .iter()
        .enumerate()
        .map(|(index, entry)| count_clue(entry, &format!("{list_path}[{index}]"), grid))
        .collect()
}

/// Reads one count clue: the color it counts, how many cells have it, the
/// cells it counts, and how it is drawn. The bounds of the number are the
/// same for every board, so a count above the cells of its target is still
/// read.
fn count_clue(value: &Value, path: &str, grid: &Grid) -> Decoded<CountClue> {
    let fields = object(value, path)?;
    only_fields(fields, path, &["color", "count", "target", "display"])?;
    let (color, color_path) = field(fields, path, "color")?;
    let color = named(
        color,
        &color_path,
        Color::from_name,
        "\"blue\" or \"yellow\"",
    )?;
    let (count, count_path) = field(fields, path, "count")?;
    let count = bounded(count, &count_path, 0, MAX_COUNT)?;
    let (target, target_path) = field(fields, path, "target")?;
    let target = count_target(target, &target_path, grid)?;

    // A number stands at one end of its line, and a path is a stroke.
    let (display, display_path) = field(fields, path, "display")?;
    let is_path = matches!(target, CountTarget::Path(_));
    let choices = if is_path {
        "\"solid\" or \"dashed\" for a path"
    } else {
        "\"start\" or \"end\" for a row or column"
    };
    let name = string(display, &display_path)?;
    let display = CountDisplay::from_name(name)
        .filter(|display| display.is_stroke() == is_path)
        .ok_or_else(|| {
            InputError::new(&display_path, format!("expected {choices}, found {name:?}"))
        })?;
    Ok(CountClue {
        color,
        count,
        target,
        display,
    })
}

/// Reads the cells a count clue counts: a row or column of the board by its
/// index, or a path by its cells.
fn count_target(value: &Value, path: &str, grid: &Grid) -> Decoded<CountTarget> {
    let fields = object(value, path)?;
    // The kind comes first: it decides which other field there is.
    let (kind, kind_path) = field(fields, path, "kind")?;
    let kind = string(kind, &kind_path)?;
    // A side of the board is small enough for either kind of number.
    let line = |noun: &str, count: u8| -> Decoded<u8> {
        only_fields(fields, path, &["kind", "index"])?;
        let (index, index_path) = field(fields, path, "index")?;
        match integer(index, &index_path).map(u8::try_from) {
            Ok(Ok(index)) if index < count => Ok(index),
            _ => fail(
                &index_path,
                format!(
                    "expected a {noun} of the {}x{} grid, a whole number from 0 to {}, found \
                     {index}",
                    grid.width(),
                    grid.height(),
                    count - 1
                ),
            ),
        }
    };
    match kind {
        "row" => line("row", grid.height()).map(CountTarget::Row),
        "column" => line("column", grid.width()).map(CountTarget::Column),
        "path" => {
            only_fields(fields, path, &["kind", "cells"])?;
            let (cells, cells_path) = field(fields, path, "cells")?;
            path_cells(cells, &cells_path, grid).map(CountTarget::Path)
        }
        other => fail(
            &kind_path,
            format!("expected \"row\", \"column\", or \"path\", found {other:?}"),
        ),
    }
}

/// Reads the path conditions in the order they are listed. Like count clues,
/// they may repeat and contradict one another, so each is read on its own.
fn chains_in(fields: &Map<String, Value>, path: &str, grid: &Grid) -> Decoded<Vec<ChainClue>> {
    let (value, list_path) = field(fields, path, "chains")?;
    let entries = array(value, &list_path)?;
    if entries.len() > MAX_CHAINS {
        return fail(
            &list_path,
            format!(
                "a puzzle has at most {MAX_CHAINS} path conditions, found {}",
                entries.len()
            ),
        );
    }
    entries
        .iter()
        .enumerate()
        .map(|(index, entry)| chain_clue(entry, &format!("{list_path}[{index}]"), grid))
        .collect()
}

/// Reads one path condition: its cells, the comparison at each step between
/// them, how the steps are joined, whether the statement is negated, and how
/// the path is drawn. Every field is a plain value from a fixed set, so
/// nothing in it can be an expression to run.
fn chain_clue(value: &Value, path: &str, grid: &Grid) -> Decoded<ChainClue> {
    let fields = object(value, path)?;
    only_fields(
        fields,
        path,
        &["cells", "steps", "join", "negate", "display"],
    )?;
    let (cells, cells_path) = field(fields, path, "cells")?;
    let cells = path_cells(cells, &cells_path, grid)?;

    let (steps, steps_path) = field(fields, path, "steps")?;
    let entries = array(steps, &steps_path)?;
    let expected = cells.len() - 1;
    if entries.len() != expected {
        return fail(
            &steps_path,
            format!(
                "a path of {} cells has {expected} {}, one for each pair of cells that follow one \
                 another, found {}",
                cells.len(),
                if expected == 1 { "step" } else { "steps" },
                entries.len()
            ),
        );
    }
    let steps = entries
        .iter()
        .enumerate()
        .map(|(index, entry)| {
            named(
                entry,
                &format!("{steps_path}[{index}]"),
                Relation::from_name,
                "\"same\" or \"different\"",
            )
        })
        .collect::<Decoded<Vec<Relation>>>()?;

    let (join, join_path) = field(fields, path, "join")?;
    let join = named(join, &join_path, ChainJoin::from_name, "\"all\" or \"any\"")?;
    let (negate, negate_path) = field(fields, path, "negate")?;
    let negate = boolean(negate, &negate_path)?;
    let (display, display_path) = field(fields, path, "display")?;
    let display = named(
        display,
        &display_path,
        ChainDisplay::from_name,
        "\"solid\" or \"dashed\"",
    )?;
    Ok(ChainClue {
        cells,
        steps,
        join,
        negate,
        display,
    })
}

/// Reads the cells of a path in their order: different active cells, each
/// sharing a side with the one before.
fn path_cells(value: &Value, path: &str, grid: &Grid) -> Decoded<Vec<CellId>> {
    let entries = array(value, path)?;
    if !(MIN_PATH_CELLS..=MAX_PATH_CELLS).contains(&entries.len()) {
        return fail(
            path,
            format!(
                "a path has from {MIN_PATH_CELLS} to {MAX_PATH_CELLS} cells, found {}",
                entries.len()
            ),
        );
    }
    let mut cells: Vec<CellId> = Vec::with_capacity(entries.len());
    let mut listed = CellMask::EMPTY;
    for (index, entry) in entries.iter().enumerate() {
        let entry_path = format!("{path}[{index}]");
        let id = active_cell(entry, &entry_path, grid)?;
        if listed.contains(usize::from(id)) {
            return fail(&entry_path, format!("cell {id} is listed more than once"));
        }
        if let Some(&previous) = cells.last()
            && !grid.are_adjacent(previous.min(id), previous.max(id))
        {
            return fail(
                &entry_path,
                format!("cells {previous} and {id} do not share a side"),
            );
        }
        listed.insert(usize::from(id));
        cells.push(id);
    }
    Ok(cells)
}

/// Reads the list `name` of entries about shared edges, at most one per edge,
/// sorted by edge. `noun` names what a second entry would repeat.
fn once_per_edge<T: Copy>(
    fields: &Map<String, Value>,
    path: &str,
    name: &str,
    noun: &str,
    read: impl Fn(&Value, &str) -> Decoded<(CellId, CellId, T)>,
) -> Decoded<Vec<(CellId, CellId, T)>> {
    let mut entries: Vec<(CellId, CellId, T)> = Vec::new();
    for (entry, entry_path) in items(fields, path, name)? {
        let found = read(entry, &entry_path)?;
        if entries
            .iter()
            .any(|&(low, high, _)| (low, high) == (found.0, found.1))
        {
            return fail(
                &entry_path,
                format!(
                    "the edge between cells {} and {} already has a {noun}",
                    found.0, found.1
                ),
            );
        }
        entries.push(found);
    }
    entries.sort_unstable_by_key(|&(low, high, _)| (low, high));
    Ok(entries)
}

/// Rejects clues and rules that refer to disabled answer variables.
fn validate_answer_mode(puzzle: &Puzzle, path: &str) -> Decoded<()> {
    let mode = puzzle.answer_mode.name();
    let none = |name: &str, what: &str, count: usize| match count {
        0 => Ok(()),
        count => fail(
            &format!("{path}.{name}"),
            format!("expected no {what} because answerMode is {mode:?}, found {count}"),
        ),
    };
    if !puzzle.answer_mode.uses_borders() {
        none("edges", "edge clues", puzzle.edge_clues.len())?;
        none("areas", "area clues", puzzle.area_clues.len())?;
        none(
            "differences",
            "difference clues",
            puzzle.difference_clues.len(),
        )?;
        none("shapes", "shape clues", puzzle.shape_clues.len())?;
        if let Some(size) = puzzle.rules.region_size {
            return fail(
                &format!("{path}.rules.regionSize"),
                format!("expected null because answerMode is {mode:?}, found {size}"),
            );
        }
        if puzzle.rules.region_shape.is_some() {
            return fail(
                &format!("{path}.rules.regionShape"),
                format!("expected null because answerMode is {mode:?}, found a shape"),
            );
        }
    }
    if !puzzle.answer_mode.uses_colors() {
        none("colors", "color clues", puzzle.color_clues.len())?;
        none("relations", "relations", puzzle.relations.len())?;
        none("counts", "count clues", puzzle.counts.len())?;
        none("chains", "path conditions", puzzle.chains.len())?;
        if puzzle.rules.alternate {
            return fail(
                &format!("{path}.rules.alternate"),
                format!("expected false because answerMode is {mode:?}, found true"),
            );
        }
        if puzzle.rules.runs.is_some() {
            return fail(
                &format!("{path}.rules.runs"),
                format!("expected null because answerMode is {mode:?}, found run clues"),
            );
        }
    }
    Ok(())
}

/// Rejects two-color clues and rules beside tile runs, which replace that
/// layer, and tile runs in a puzzle whose answers leave the cells out.
fn validate_tile_layer(puzzle: &Puzzle, path: &str) -> Decoded<()> {
    if puzzle.tile_runs.is_none() {
        return Ok(());
    }
    if !puzzle.answer_mode.uses_colors() {
        return fail(
            &format!("{path}.tileRuns"),
            format!(
                "expected null because answerMode is {:?}, found tile runs",
                puzzle.answer_mode.name()
            ),
        );
    }
    let none = |name: &str, what: &str, count: usize| match count {
        0 => Ok(()),
        count => fail(
            &format!("{path}.{name}"),
            format!("expected no {what} because tileRuns replaces the two colors, found {count}"),
        ),
    };
    none("colors", "color clues", puzzle.color_clues.len())?;
    none("relations", "relations", puzzle.relations.len())?;
    none("counts", "count clues", puzzle.counts.len())?;
    none("chains", "path conditions", puzzle.chains.len())?;
    if puzzle.rules.alternate {
        return fail(
            &format!("{path}.rules.alternate"),
            "expected false because tileRuns replaces the two colors, found true",
        );
    }
    if puzzle.rules.runs.is_some() {
        return fail(
            &format!("{path}.rules.runs"),
            "expected null because tileRuns replaces the two colors, found run clues",
        );
    }
    Ok(())
}

/// Reads a color as appearance: `#` and exactly six ASCII hex digits, in
/// either case, kept as written.
fn hex_color(value: &Value, path: &str) -> Decoded<String> {
    let text = string(value, path)?;
    let digits = text.strip_prefix('#').unwrap_or("");
    if digits.len() == 6 && digits.bytes().all(|digit| digit.is_ascii_hexdigit()) {
        Ok(text.to_owned())
    } else {
        fail(
            path,
            format!("expected a color written as # and six hex digits, found {text:?}"),
        )
    }
}

/// Reads a tile ID: one uppercase ASCII letter. Whether the palette has it
/// is for the caller to say.
fn tile_id(value: &Value, path: &str) -> Decoded<char> {
    let text = string(value, path)?;
    let mut letters = text.chars();
    match (letters.next(), letters.next()) {
        (Some(letter), None) if letter.is_ascii_uppercase() => Ok(letter),
        _ => fail(
            path,
            format!("expected a tile ID, one uppercase letter from A to Z, found {text:?}"),
        ),
    }
}

/// Reads the ID of a tile the palette has.
fn listed_tile(value: &Value, path: &str, tiles: &[Tile]) -> Decoded<char> {
    let id = tile_id(value, path)?;
    if tiles.iter().any(|tile| tile.id == id) {
        Ok(id)
    } else {
        fail(path, format!("the palette has no tile {id}"))
    }
}

/// Reads the value of a cell: a tile of the palette, or `"."` for
/// background.
fn tile_value(value: &Value, path: &str, tiles: &[Tile]) -> Decoded<TileValue> {
    if value == "." {
        Ok(TileValue::Background)
    } else {
        listed_tile(value, path, tiles).map(TileValue::Tile)
    }
}

/// Reads the required `tileRuns` field, which is `null` in a puzzle that
/// keeps the two colors.
fn tile_runs_in(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
    limits: Limits,
) -> Decoded<Option<TileRuns>> {
    let (tile_runs, tile_runs_path) = field(fields, path, "tileRuns")?;
    match tile_runs {
        Value::Null => Ok(None),
        tile_runs => tile_runs_at(tile_runs, &tile_runs_path, grid, limits).map(Some),
    }
}

/// Reads the tile runs: the palette, the fixed cells, and one clue for every
/// row and column of the board. Every field is a plain value from a fixed
/// set, so nothing in it can be an expression to run.
fn tile_runs_at(value: &Value, path: &str, grid: &Grid, limits: Limits) -> Decoded<TileRuns> {
    let fields = object(value, path)?;
    only_fields(
        fields,
        path,
        &["background", "inks", "tiles", "fixed", "rows", "columns"],
    )?;
    let (background, background_path) = field(fields, path, "background")?;
    let background = hex_color(background, &background_path)?;

    let mut inks: Vec<Ink> = Vec::new();
    for (entry, entry_path) in items(fields, path, "inks")? {
        let ink = object(entry, &entry_path)?;
        only_fields(ink, &entry_path, &["id", "color"])?;
        let (id, id_path) = field(ink, &entry_path, "id")?;
        let id = bounded(id, &id_path, 1, MAX_INKS)?;
        if inks.iter().any(|listed| listed.id == id) {
            return fail(&id_path, format!("ink {id} is listed more than once"));
        }
        let (color, color_path) = field(ink, &entry_path, "color")?;
        let color = hex_color(color, &color_path)?;
        inks.push(Ink { id, color });
    }
    if inks.is_empty() {
        return fail(&format!("{path}.inks"), "a palette needs at least one ink");
    }

    let mut tiles: Vec<Tile> = Vec::new();
    for (entry, entry_path) in items(fields, path, "tiles")? {
        let tile = tile_at(entry, &entry_path, &inks)?;
        if tiles.iter().any(|listed| listed.id == tile.id) {
            return fail(
                &format!("{entry_path}.id"),
                format!("tile {} is listed more than once", tile.id),
            );
        }
        tiles.push(tile);
    }
    if tiles.is_empty() {
        return fail(
            &format!("{path}.tiles"),
            "a palette needs at least one tile",
        );
    }

    let mut fixed: Vec<(CellId, TileValue)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "fixed")? {
        let [id, value] = tuple(entry, &entry_path)?;
        let id = active_cell(id, &format!("{entry_path}[0]"), grid)?;
        let value = tile_value(value, &format!("{entry_path}[1]"), &tiles)?;
        if fixed.iter().any(|&(listed, _)| listed == id) {
            return fail(&entry_path, format!("cell {id} already has a fixed value"));
        }
        fixed.push((id, value));
    }
    fixed.sort_unstable_by_key(|&(id, _)| id);

    let lines = |name: &str, noun: &str, count: u8| {
        let (value, list_path) = field(fields, path, name)?;
        let entries = line_entries(value, &list_path, noun, count, grid)?;
        entries
            .iter()
            .enumerate()
            .map(|(index, entry)| {
                tile_line(entry, &format!("{list_path}[{index}]"), &tiles, limits)
            })
            .collect::<Decoded<Vec<_>>>()
    };
    let rows = lines("rows", "row", grid.height())?;
    let columns = lines("columns", "column", grid.width())?;
    Ok(TileRuns {
        background,
        inks,
        tiles,
        fixed,
        rows,
        columns,
    })
}

/// Reads one tile of a palette: its ID, its kind, and the inks the kind
/// needs, each of which the palette must list.
fn tile_at(value: &Value, path: &str, inks: &[Ink]) -> Decoded<Tile> {
    let fields = object(value, path)?;
    // The kind comes first: it decides which other fields there are.
    let (kind, kind_path) = field(fields, path, "kind")?;
    let kind = string(kind, &kind_path)?;
    let ink = |name: &str| -> Decoded<u8> {
        let (ink, ink_path) = field(fields, path, name)?;
        let id = bounded(ink, &ink_path, 1, MAX_INKS)?;
        if inks.iter().any(|listed| listed.id == id) {
            Ok(id)
        } else {
            fail(&ink_path, format!("the palette has no ink {id}"))
        }
    };
    let halves = || -> Decoded<(u8, u8)> {
        only_fields(fields, path, &["id", "kind", "top", "bottom"])?;
        let (top, bottom) = (ink("top")?, ink("bottom")?);
        if top == bottom {
            return fail(
                path,
                format!("a split tile needs two different inks, not ink {top} twice"),
            );
        }
        Ok((top, bottom))
    };
    let kind = match kind {
        "solid" => {
            only_fields(fields, path, &["id", "kind", "ink"])?;
            TileKind::Solid { ink: ink("ink")? }
        }
        "rising" => {
            let (top, bottom) = halves()?;
            TileKind::Rising { top, bottom }
        }
        "falling" => {
            let (top, bottom) = halves()?;
            TileKind::Falling { top, bottom }
        }
        other => {
            return fail(
                &kind_path,
                format!("expected \"solid\", \"rising\", or \"falling\", found {other:?}"),
            );
        }
    };
    let (id, id_path) = field(fields, path, "id")?;
    let id = tile_id(id, &id_path)?;
    Ok(Tile { id, kind })
}

/// Reads the list of clues for the board's rows or columns, which `noun`
/// names for the error. The list has one entry for each of the `count` lines,
/// in order, so that a clue cannot be attached to a line by mistake.
fn line_entries<'a>(
    value: &'a Value,
    list_path: &str,
    noun: &str,
    count: u8,
    grid: &Grid,
) -> Decoded<&'a [Value]> {
    let entries = array(value, list_path)?;
    if entries.len() != usize::from(count) {
        return fail(
            list_path,
            format!(
                "expected one clue for each {noun} of the {}x{} grid, {count} in all, found {}",
                grid.width(),
                grid.height(),
                entries.len()
            ),
        );
    }
    Ok(entries)
}

/// Reads the tile clue for one line: `null` for a line without a clue, or
/// its runs in order, which may be none at all. Each run is a length and a
/// tile of the palette; background is never a run. The bounds are the same
/// for every board of the document's version, so a clue that cannot fit its
/// line is still read.
fn tile_line(
    value: &Value,
    path: &str,
    tiles: &[Tile],
    limits: Limits,
) -> Decoded<Option<Vec<TileRun>>> {
    let runs = match value {
        Value::Null => return Ok(None),
        Value::Array(runs) => runs,
        other => {
            return fail(
                path,
                format!(
                    "expected null or an array of [length, tile] runs, found {}",
                    kind(other)
                ),
            );
        }
    };
    if runs.len() > limits.runs_per_line {
        return fail(
            path,
            format!(
                "a clue lists at most {} runs, found {}",
                limits.runs_per_line,
                runs.len()
            ),
        );
    }
    runs.iter()
        .enumerate()
        .map(|(index, run)| {
            let run_path = format!("{path}[{index}]");
            let [length, tile] = tuple(run, &run_path)?;
            let length = bounded(length, &format!("{run_path}[0]"), 1, limits.run_length)?;
            let tile_path = format!("{run_path}[1]");
            if tile == "." {
                return fail(&tile_path, "a run names a tile; background has no runs");
            }
            Ok((length, listed_tile(tile, &tile_path, tiles)?))
        })
        .collect::<Decoded<Vec<TileRun>>>()
        .map(Some)
}

/// Reads the rules of a document of the given version. A region shape exists
/// from version 3 on and run clues from version 4 on, and a document that has
/// such a rule must say so even when it asks for none. Versions 5 to 10 and
/// version 14 have the rules of version 4. The run clues are matched to the
/// rows and columns of `grid`.
fn rules_at(
    value: &Value,
    path: &str,
    version: u64,
    grid: &Grid,
    limits: Limits,
) -> Decoded<Rules> {
    let fields = object(value, path)?;
    only_fields_matching(fields, path, |name| match name {
        "alternate" | "regionSize" => true,
        "regionShape" => version >= 3,
        "runs" => version >= 4,
        _ => false,
    })?;
    let (alternate, alternate_path) = field(fields, path, "alternate")?;
    let alternate = boolean(alternate, &alternate_path)?;
    let (size, size_path) = field(fields, path, "regionSize")?;
    let region_size = match size {
        Value::Null => None,
        size => Some(bounded(size, &size_path, 1, MAX_REGION_SIZE)?),
    };
    let region_shape = if version >= 3 {
        let (shape, shape_path) = field(fields, path, "regionShape")?;
        match shape {
            Value::Null => None,
            shape => Some(region_shape(shape, &shape_path)?),
        }
    } else {
        None
    };
    let runs = if version >= 4 {
        let (runs, runs_path) = field(fields, path, "runs")?;
        match runs {
            Value::Null => None,
            runs => Some(runs_at(runs, &runs_path, grid, limits)?),
        }
    } else {
        None
    };
    Ok(Rules {
        alternate,
        region_size,
        region_shape,
        runs,
    })
}

/// Reads the run clues: the color they count and one clue for every row and
/// column of the board.
fn runs_at(value: &Value, path: &str, grid: &Grid, limits: Limits) -> Decoded<Runs> {
    let fields = object(value, path)?;
    only_fields(fields, path, &["ink", "rows", "columns"])?;
    let (ink, ink_path) = field(fields, path, "ink")?;
    let ink = named(ink, &ink_path, Color::from_name, "\"blue\" or \"yellow\"")?;
    let lines = |name: &str, noun: &str, count: u8| {
        let (value, list_path) = field(fields, path, name)?;
        let entries = line_entries(value, &list_path, noun, count, grid)?;
        entries
            .iter()
            .enumerate()
            .map(|(index, entry)| line_clue(entry, &format!("{list_path}[{index}]"), limits))
            .collect::<Decoded<Vec<_>>>()
    };
    let rows = lines("rows", "row", grid.height())?;
    let columns = lines("columns", "column", grid.width())?;
    Ok(Runs::new(ink, rows, columns))
}

/// Reads the clue for one line: `null` for a line without a clue, or the
/// lengths of its runs in order, which may be none at all. The bounds are the
/// same for every board of the document's version, so a clue that cannot fit
/// its line is still read.
fn line_clue(value: &Value, path: &str, limits: Limits) -> Decoded<Option<Vec<u8>>> {
    let lengths = match value {
        Value::Null => return Ok(None),
        Value::Array(lengths) => lengths,
        other => {
            return fail(
                path,
                format!(
                    "expected null or an array of run lengths, found {}",
                    kind(other)
                ),
            );
        }
    };
    if lengths.len() > limits.runs_per_line {
        return fail(
            path,
            format!(
                "a clue lists at most {} runs, found {}",
                limits.runs_per_line,
                lengths.len()
            ),
        );
    }
    lengths
        .iter()
        .enumerate()
        .map(|(index, length)| bounded(length, &format!("{path}[{index}]"), 1, limits.run_length))
        .collect::<Decoded<Vec<u8>>>()
        .map(Some)
}

/// The cells in the first column of a shape's grid, one bit per cell.
const SHAPE_FIRST_COLUMN: u64 = 0x0101_0101_0101_0101;

/// Reads a shape for regions to match, as a rule or as a clue: its cells, each listed once and joined into one
/// piece, and the ways it may be turned.
fn region_shape(value: &Value, path: &str) -> Decoded<RegionShape> {
    let fields = object(value, path)?;
    only_fields(fields, path, &["cells", "transformations"])?;

    let mut cells = 0_u64;
    for (entry, entry_path) in items(fields, path, "cells")? {
        let [x, y] = tuple(entry, &entry_path)?;
        let x = bounded(x, &format!("{entry_path}[0]"), 0, SHAPE_SIDE - 1)?;
        let y = bounded(y, &format!("{entry_path}[1]"), 0, SHAPE_SIDE - 1)?;
        let cell = 1 << (y * SHAPE_SIDE + x);
        if cells & cell != 0 {
            return fail(
                &entry_path,
                format!("shape cell [{x}, {y}] is listed more than once"),
            );
        }
        cells |= cell;
    }
    let cells_path = format!("{path}.cells");
    if cells == 0 {
        return fail(&cells_path, "a region shape needs at least one cell");
    }

    // Spread from one cell to its neighbors until nothing new is reached. A
    // step sideways must not carry a cell from the end of one row to the
    // start of the next.
    let last_column = SHAPE_FIRST_COLUMN << (SHAPE_SIDE - 1);
    let mut reached = cells.isolate_lowest_one();
    loop {
        let beside = (reached & !last_column) << 1 | (reached & !SHAPE_FIRST_COLUMN) >> 1;
        let above_or_below = reached << SHAPE_SIDE | reached >> SHAPE_SIDE;
        let grown = (reached | beside | above_or_below) & cells;
        if grown == reached {
            break;
        }
        reached = grown;
    }
    if reached != cells {
        let [from, apart] = [reached, cells & !reached].map(|set| {
            let cell = set.trailing_zeros();
            let side = u32::from(SHAPE_SIDE);
            format!("[{}, {}]", cell % side, cell / side)
        });
        return fail(
            &cells_path,
            format!(
                "the cells of a shape must join into one piece through shared sides; cell \
                 {apart} is not joined to cell {from}"
            ),
        );
    }

    let (transformations, transformations_path) = field(fields, path, "transformations")?;
    let transformations = named(
        transformations,
        &transformations_path,
        Transformations::from_name,
        "\"rotations\"",
    )?;
    Ok(RegionShape::new(cells, transformations))
}

/// Decodes an answer document found at `path`, for the given puzzle.
///
/// This enforces the answer format: every cell and every shared edge of the
/// puzzle, each listed once, in ascending order, and nothing at all for a kind
/// of variable the puzzle's answers leave out. Whether the answer is correct
/// is for [`check`](crate::check) to say.
pub(crate) fn answer(value: &Value, path: &str, puzzle: &Puzzle) -> Decoded<Answer> {
    let fields = object(value, path)?;
    let grid = puzzle.grid();
    let mode = puzzle.answer_mode();
    let tile_runs = puzzle.tile_runs();
    if tile_runs.is_some() {
        only_fields(fields, path, &["colors", "edges", "tiles"])?;
    } else {
        // Only an answer to a tile puzzle has tiles, and no other may list
        // any, not even none.
        only_fields(fields, path, &["colors", "edges"])?;
    }

    let colors = if tile_runs.is_some() {
        let (colors, colors_path) = field(fields, path, "colors")?;
        match array(colors, &colors_path)?.len() {
            0 => Vec::new(),
            count => {
                return fail(
                    &colors_path,
                    format!(
                        "expected no colors because the puzzle's cells take tiles, found {count}"
                    ),
                );
            }
        }
    } else if mode.uses_colors() {
        ascending_colors(fields, path, grid)?
    } else {
        nothing(fields, path, "colors", mode)?
    };
    let tiles = match tile_runs {
        Some(tile_runs) => ascending_tiles(fields, path, grid, tile_runs)?,
        None => Vec::new(),
    };
    let edges = if mode.uses_borders() {
        ascending_edges(fields, path, grid)?
    } else {
        nothing(fields, path, "edges", mode)?
    };

    // Both lists are sorted and name only things the puzzle has, so all that
    // can still be wrong with them is an omission.
    if tile_runs.is_some()
        && let Some(cell) = grid.cells().find(|cell| {
            tiles
                .binary_search_by_key(cell, |&(listed, _)| listed)
                .is_err()
        })
    {
        return fail(
            &format!("{path}.tiles"),
            format!("cell {cell} is missing; an answer gives every cell a tile or background"),
        );
    }
    if tile_runs.is_none()
        && mode.uses_colors()
        && let Some(cell) = grid.cells().find(|cell| {
            colors
                .binary_search_by_key(cell, |&(listed, _)| listed)
                .is_err()
        })
    {
        return fail(
            &format!("{path}.colors"),
            format!("cell {cell} is missing; an answer colors every cell"),
        );
    }
    if mode.uses_borders()
        && let Some((low, high)) = grid.adjacencies().into_iter().find(|edge| {
            edges
                .binary_search_by_key(edge, |&(low, high, _)| (low, high))
                .is_err()
        })
    {
        return fail(
            &format!("{path}.edges"),
            format!(
                "the edge between cells {low} and {high} is missing; an answer gives every \
                 shared edge a state"
            ),
        );
    }

    Ok(Answer {
        colors,
        edges,
        tiles,
    })
}

/// Reads an answer's tile values, which must name cells in ascending order.
fn ascending_tiles(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
    tile_runs: &TileRuns,
) -> Decoded<Vec<(CellId, TileValue)>> {
    let mut tiles: Vec<(CellId, TileValue)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "tiles")? {
        let [id, value] = tuple(entry, &entry_path)?;
        let id = active_cell(id, &format!("{entry_path}[0]"), grid)?;
        let value = tile_value(value, &format!("{entry_path}[1]"), tile_runs.tiles())?;
        if let Some(&(previous, _)) = tiles.last()
            && previous >= id
        {
            return fail(
                &entry_path,
                format!(
                    "list each cell once in ascending order; cell {id} follows cell {previous}"
                ),
            );
        }
        tiles.push((id, value));
    }
    Ok(tiles)
}

/// Reads an answer's colors, which must name cells in ascending order.
fn ascending_colors(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
) -> Decoded<Vec<(CellId, Color)>> {
    let mut colors: Vec<(CellId, Color)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "colors")? {
        let color = colored_cell(entry, &entry_path, grid)?;
        if let Some(&(previous, _)) = colors.last()
            && previous >= color.0
        {
            return fail(
                &entry_path,
                format!(
                    "list each cell once in ascending order; cell {} follows cell {previous}",
                    color.0
                ),
            );
        }
        colors.push(color);
    }
    Ok(colors)
}

/// Reads an answer's edge states, which must name edges in ascending order.
fn ascending_edges(
    fields: &Map<String, Value>,
    path: &str,
    grid: &Grid,
) -> Decoded<Vec<(CellId, CellId, EdgeState)>> {
    let mut edges: Vec<(CellId, CellId, EdgeState)> = Vec::new();
    for (entry, entry_path) in items(fields, path, "edges")? {
        let state = edge(entry, &entry_path, grid)?;
        if let Some(&(low, high, _)) = edges.last()
            && (low, high) >= (state.0, state.1)
        {
            return fail(
                &entry_path,
                format!(
                    "list each edge once in ascending order; [{}, {}] follows [{low}, {high}]",
                    state.0, state.1
                ),
            );
        }
        edges.push(state);
    }
    Ok(edges)
}

/// Reads the list `name` of an answer to a puzzle whose answers leave that
/// kind of variable out. The list is still required, and must be empty.
fn nothing<T>(
    fields: &Map<String, Value>,
    path: &str,
    name: &str,
    mode: AnswerMode,
) -> Decoded<Vec<T>> {
    let (value, path) = field(fields, path, name)?;
    match array(value, &path)?.len() {
        0 => Ok(Vec::new()),
        count => fail(
            &path,
            format!(
                "expected no {name} because the puzzle's answerMode is {:?}, found {count}",
                mode.name()
            ),
        ),
    }
}

pub(crate) fn parse(text: &str, path: &str) -> Decoded<Value> {
    serde_json::from_str(text)
        .map_err(|error| InputError::new(path, format!("not valid JSON: {error}")))
}

impl Puzzle {
    /// Decodes a puzzle document from JSON text.
    ///
    /// # Errors
    ///
    /// Returns the first problem found when the text is not JSON, has an
    /// unsupported version, has unknown or missing fields, or describes a board
    /// or clue this engine cannot interpret.
    pub fn from_json(text: &str) -> Result<Self, InputError> {
        Self::from_value(&parse(text, "puzzle")?)
    }

    /// Decodes a puzzle document from parsed JSON.
    ///
    /// # Errors
    ///
    /// Returns the first problem found, as [`Puzzle::from_json`] does.
    pub fn from_value(value: &Value) -> Result<Self, InputError> {
        puzzle(value, "puzzle")
    }
}

impl Answer {
    /// Decodes an answer to `puzzle` from JSON text.
    ///
    /// # Errors
    ///
    /// Returns the first problem found when the text is not JSON or does not
    /// follow the answer format: known fields, every cell and shared edge of
    /// the puzzle listed once in ascending order, and an empty list for a kind
    /// of variable the puzzle's answers leave out. An answer to a puzzle with
    /// tile runs has no colors and a `tiles` list with a value for every
    /// cell; any other answer has no `tiles` field.
    pub fn from_json(text: &str, puzzle: &Puzzle) -> Result<Self, InputError> {
        Self::from_value(&parse(text, "answer")?, puzzle)
    }

    /// Decodes an answer to `puzzle` from parsed JSON.
    ///
    /// # Errors
    ///
    /// Returns the first problem found, as [`Answer::from_json`] does.
    pub fn from_value(value: &Value, puzzle: &Puzzle) -> Result<Self, InputError> {
        answer(value, "answer", puzzle)
    }

    /// Encodes the answer in the document format.
    #[must_use]
    pub fn to_value(&self) -> Value {
        let colors: Vec<Value> = self
            .colors
            .iter()
            .map(|&(cell, color)| json!([cell, color.name()]))
            .collect();
        let edges: Vec<Value> = self
            .edges
            .iter()
            .map(|&(low, high, state)| json!([low, high, state.name()]))
            .collect();
        let mut value = json!({ "colors": colors, "edges": edges });
        // An answer to a tile puzzle names every cell, and a board has at
        // least one, so the list is empty exactly when the puzzle has no
        // tiles and its answers leave the field out.
        if !self.tiles.is_empty() {
            let tiles: Vec<Value> = self
                .tiles
                .iter()
                .map(|&(cell, tile)| json!([cell, tile.symbol().to_string()]))
                .collect();
            value["tiles"] = Value::Array(tiles);
        }
        value
    }
}
