//! Helpers shared by the integration tests.

#![allow(
    dead_code,
    reason = "each test binary uses a different part of this module"
)]

pub mod digits;

use puzzle_engine::{
    Analysis, Answer, AnswerMode, CellId, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status,
    check, solve,
};
use serde_json::Value;

/// Decodes a puzzle the test itself wrote, which must therefore be valid.
pub fn puzzle(document: &Value) -> Puzzle {
    Puzzle::from_value(document).unwrap_or_else(|error| panic!("{error}\nin {document}"))
}

/// Analyzes a puzzle and confirms every answer found with the checker.
pub fn analyze(puzzle: &Puzzle, node_limit: u64) -> Analysis {
    let analysis = solve(puzzle, node_limit);
    for answer in &analysis.solutions {
        assert_eq!(check(puzzle, answer), Ok(()), "{answer:?}");
    }
    let expected = match analysis.status {
        Status::None => 0..=0,
        Status::Unique => 1..=1,
        Status::Multiple => 2..=2,
        Status::Inconclusive => 0..=1,
    };
    assert!(expected.contains(&analysis.solutions.len()), "{analysis:?}");
    if let [first, second] = analysis.solutions.as_slice() {
        assert_ne!(first, second, "the two answers must differ");
    }
    analysis
}

/// The cells joined to `cell` through the answer's open edges, in ascending
/// order, found without the engine's help.
pub fn region_of(answer: &Answer, cell: CellId) -> Vec<CellId> {
    let mut region = vec![cell];
    let mut next = 0;
    while let Some(&current) = region.get(next) {
        for &(low, high, state) in &answer.edges {
            if state != EdgeState::Open {
                continue;
            }
            let other = if low == current {
                high
            } else if high == current {
                low
            } else {
                continue;
            };
            if !region.contains(&other) {
                region.push(other);
            }
        }
        next += 1;
    }
    region.sort_unstable();
    region
}

fn whole(value: &Value) -> usize {
    let number = value.as_u64().expect("the test wrote a whole number");
    usize::try_from(number).expect("the number is small")
}

fn list(value: &Value) -> &[Value] {
    value.as_array().expect("the test wrote a list")
}

fn place(x: usize, y: usize) -> (i32, i32) {
    let small = |length: usize| i32::try_from(length).expect("the board is small");
    (small(x), small(y))
}

/// The cells of a board and the sides they share, read from the puzzle
/// document without the engine's help.
struct Board {
    width: usize,
    height: usize,
    cells: Vec<usize>,
    /// Lower cell first, in ascending order.
    sides: Vec<(usize, usize)>,
}

impl Board {
    fn new(document: &Value) -> Self {
        let (width, height) = (whole(&document["width"]), whole(&document["height"]));
        let holes: Vec<usize> = list(&document["holes"]).iter().map(whole).collect();
        let cells: Vec<usize> = (0..width * height)
            .filter(|cell| !holes.contains(cell))
            .collect();
        let mut sides = Vec::new();
        for &cell in &cells {
            if (cell + 1) % width != 0 && cells.contains(&(cell + 1)) {
                sides.push((cell, cell + 1));
            }
            if cells.contains(&(cell + width)) {
                sides.push((cell, cell + width));
            }
        }
        Self {
            width,
            height,
            cells,
            sides,
        }
    }
}

/// The cells of the puzzle's region shape as the document lists them, or
/// nothing when it asks for none.
fn template(document: &Value) -> Option<Vec<(i32, i32)>> {
    drawing(&document["rules"]["regionShape"])
}

/// The cells of a shape as a document lists them, or nothing for `null`.
fn drawing(shape: &Value) -> Option<Vec<(i32, i32)>> {
    let cells = shape["cells"].as_array()?;
    let cells = cells.iter();
    Some(
        cells
            .map(|cell| place(whole(&cell[0]), whole(&cell[1])))
            .collect(),
    )
}

/// A quarter turn about the origin, preserving the shape's handedness.
fn quarter_turn(cells: &[(i32, i32)]) -> Vec<(i32, i32)> {
    cells.iter().map(|&(x, y)| (-y, x)).collect()
}

/// Whether one set of cells is another moved and turned by quarter turns.
fn same_shape(drawn: &[(i32, i32)], template: &[(i32, i32)]) -> bool {
    // Moving a set so that it touches both axes leaves one spelling for every
    // place it could have been.
    let settled = |cells: &[(i32, i32)]| {
        let left = cells.iter().map(|&(x, _)| x).min().unwrap_or(0);
        let top = cells.iter().map(|&(_, y)| y).min().unwrap_or(0);
        let mut cells: Vec<_> = cells.iter().map(|&(x, y)| (x - left, y - top)).collect();
        cells.sort_unstable();
        cells
    };
    let mut turned = template.to_vec();
    (0..4).any(|_| {
        turned = quarter_turn(&turned);
        settled(&turned) == settled(drawn)
    })
}

/// Whether the borders named by the bits of `borders`, one for each side of
/// the board in order, answer the borders-only puzzle in `document`.
fn divides(document: &Value, board: &Board, borders: u32) -> bool {
    let is_border = |index: usize| borders >> index & 1 == 1;

    // Name every cell after the lowest cell it reaches through open sides.
    let mut name: Vec<usize> = (0..board.width * board.height).collect();
    loop {
        let mut changed = false;
        for (index, &(low, high)) in board.sides.iter().enumerate() {
            if !is_border(index) && name[low] != name[high] {
                let lowest = name[low].min(name[high]);
                (name[low], name[high]) = (lowest, lowest);
                changed = true;
            }
        }
        if !changed {
            break;
        }
    }

    for (index, &(low, high)) in board.sides.iter().enumerate() {
        // A border separates two regions.
        if is_border(index) && name[low] == name[high] {
            return false;
        }
    }
    for clue in list(&document["edges"]) {
        let side = (whole(&clue[0]), whole(&clue[1]));
        let index = board.sides.iter().position(|&found| found == side);
        let index = index.expect("the clue is on a shared side");
        if is_border(index) != (clue[2] == "border") {
            return false;
        }
    }

    let regions: Vec<Vec<usize>> = board
        .cells
        .iter()
        .filter(|&&cell| name[cell] == cell)
        .map(|&lowest| {
            let members = board.cells.iter().copied();
            members.filter(|&cell| name[cell] == lowest).collect()
        })
        .collect();
    let size = &document["rules"]["regionSize"];
    if !size.is_null() && regions.iter().any(|region| region.len() != whole(size)) {
        return false;
    }
    // Only version 5 has area clues. Each names a cell and the number of
    // cells in the region around it.
    for area in document["areas"].as_array().into_iter().flatten() {
        let marked = whole(&area[0]);
        let around = regions.iter().find(|region| region.contains(&marked));
        let around = around.expect("the marked cell is on the board");
        if around.len() != whole(&area[1]) {
            return false;
        }
    }
    // Only version 6 has difference clues. Each names a shared side and how
    // far apart the sizes of the regions on its two sides are. One region on
    // both sides is no distance from itself.
    for clue in document["differences"].as_array().into_iter().flatten() {
        let around = |cell: &Value| {
            let cell = whole(cell);
            let found = regions.iter().find(|region| region.contains(&cell));
            found.expect("the cell is on the board").len()
        };
        if around(&clue[0]).abs_diff(around(&clue[1])) != whole(&clue[2]) {
            return false;
        }
    }
    let drawn = |region: &[usize]| -> Vec<(i32, i32)> {
        let cells = region.iter();
        cells
            .map(|&cell| place(cell % board.width, cell / board.width))
            .collect()
    };
    // Only version 7 has shape clues. Each names a cell and the shape of the
    // region around it, wherever in that region the cell lies.
    for clue in document["shapes"].as_array().into_iter().flatten() {
        let marked = whole(&clue[0]);
        let around = regions.iter().find(|region| region.contains(&marked));
        let around = around.expect("the marked cell is on the board");
        let shape = drawing(&clue[1]).expect("a shape clue has a shape");
        if !same_shape(&drawn(around), &shape) {
            return false;
        }
    }
    let Some(template) = template(document) else {
        return true;
    };
    regions
        .iter()
        .all(|region| same_shape(&drawn(region), &template))
}

/// Every answer to a borders-only puzzle, found by trying each combination of
/// borders and judging it from the document alone: the regions, the borders
/// between them, the edge clues, the area clues, the difference clues, the
/// shape clues, the region size, and the region shape are all worked out
/// here, without the engine. The count therefore says how many answers there are whichever of
/// them a search happens to find first.
///
/// On the way this confirms that the engine's checker judges every
/// combination the same way, and that the solver reports as many answers as
/// there are and names only real ones.
pub fn settle(document: &Value) -> Vec<Answer> {
    let puzzle = puzzle(document);
    assert_eq!(puzzle.answer_mode(), AnswerMode::Borders, "{document}");
    let board = Board::new(document);
    let sides = puzzle.grid().adjacencies();
    let named: Vec<_> = sides
        .iter()
        .map(|&(low, high)| (usize::from(low), usize::from(high)))
        .collect();
    assert_eq!(named, board.sides, "{document}");
    assert!(sides.len() <= 16, "too many combinations to try");

    let mut answers = Vec::new();
    for borders in 0..1_u32 << sides.len() {
        let edges = sides.iter().enumerate().map(|(index, &(low, high))| {
            let state = if borders >> index & 1 == 1 {
                EdgeState::Border
            } else {
                EdgeState::Open
            };
            (low, high, state)
        });
        let answer = Answer {
            colors: vec![],
            edges: edges.collect(),
            tiles: Vec::new(),
        };
        let valid = divides(document, &board, borders);
        assert_eq!(
            check(&puzzle, &answer).is_ok(),
            valid,
            "{answer:?} for {document}"
        );
        if valid {
            answers.push(answer);
        }
    }

    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    let expected = match answers.len() {
        0 => Status::None,
        1 => Status::Unique,
        _ => Status::Multiple,
    };
    assert_eq!(
        analysis.status,
        expected,
        "{} answers by hand for {document}",
        answers.len()
    );
    for answer in &analysis.solutions {
        assert!(answers.contains(answer), "{answer:?} for {document}");
    }
    answers
}

/// Counts the ways to divide a board without edge clues into copies of the
/// puzzle's region shape, for boards with too many sides to try every
/// combination of borders. A copy is laid over the first cell still uncovered
/// in every way it can go, and nothing is ruled out early, so this shares
/// neither code nor shortcuts with the engine's search.
///
/// On the way this confirms that the solver reports as many answers as there
/// are.
pub fn coverings(document: &Value) -> usize {
    assert!(list(&document["edges"]).is_empty(), "{document}");
    assert!(document["rules"]["regionSize"].is_null(), "{document}");
    let board = Board::new(document);
    let template = template(document).expect("the puzzle has a region shape");

    // Each way of turning the shape, as steps from its first cell in reading
    // order to every cell, that one included.
    let mut turns: Vec<Vec<(i32, i32)>> = Vec::new();
    let mut turned = template;
    for _ in 0..4 {
        turned = quarter_turn(&turned);
        let mut cells = turned.clone();
        cells.sort_unstable_by_key(|&(x, y)| (y, x));
        let (first_x, first_y) = cells[0];
        let steps: Vec<_> = cells
            .iter()
            .map(|&(x, y)| (x - first_x, y - first_y))
            .collect();
        if !turns.contains(&steps) {
            turns.push(steps);
        }
    }

    let mut free = vec![false; board.width * board.height];
    for &cell in &board.cells {
        free[cell] = true;
    }
    let count = lay(&mut free, &board, &turns);

    let analysis = analyze(&puzzle(document), DEFAULT_NODE_LIMIT);
    let expected = match count {
        0 => Status::None,
        1 => Status::Unique,
        _ => Status::Multiple,
    };
    assert_eq!(
        analysis.status, expected,
        "{count} ways to lay the shape for {document}"
    );
    count
}

/// Counts the ways to cover the cells still `free` with turned copies of a
/// shape.
fn lay(free: &mut [bool], board: &Board, turns: &[Vec<(i32, i32)>]) -> usize {
    let Some(first) = free.iter().position(|&uncovered| uncovered) else {
        return 1;
    };
    let (first_x, first_y) = place(first % board.width, first / board.width);
    let mut count = 0;
    for turn in turns {
        // The cells this copy would cover, when all of them are free.
        let copy: Option<Vec<usize>> = turn
            .iter()
            .map(|&(step_x, step_y)| {
                let x = usize::try_from(first_x + step_x).ok()?;
                let y = usize::try_from(first_y + step_y).ok()?;
                let cell = y * board.width + x;
                (x < board.width && y < board.height && free[cell]).then_some(cell)
            })
            .collect();
        let Some(copy) = copy else {
            continue;
        };
        for &cell in &copy {
            free[cell] = false;
        }
        count += lay(free, board, turns);
        for &cell in &copy {
            free[cell] = true;
        }
    }
    count
}

/// The lengths of the stretches of ink along a line, in order. `places` names
/// the cell ID at each place of the line, holes included, and `ink` holds the
/// ink cells, one bit per cell ID. The line is drawn with a mark for every ink
/// cell and a blank for anything else, a hole as much as a background cell,
/// and the runs are read off the drawing.
fn runs_along(board: &Board, ink: u64, places: impl Iterator<Item = usize>) -> Vec<usize> {
    let drawing: String = places
        .map(|cell| {
            if board.cells.contains(&cell) && ink >> cell & 1 == 1 {
                '#'
            } else {
                ' '
            }
        })
        .collect();
    drawing.split_whitespace().map(str::len).collect()
}

/// The run lengths a clue lists, or nothing for a line without a clue,
/// including every line of a puzzle without run clues.
fn clue(runs: &Value, lines: &str, index: usize) -> Option<Vec<usize>> {
    let lengths = runs[lines][index].as_array()?;
    Some(lengths.iter().map(whole).collect())
}

/// Whether the coloring that makes the cells of `yellow` yellow and every
/// other cell blue satisfies the color clues, relations, alternating rule,
/// count clues, path conditions, and run clues of the puzzle in `document`.
/// Everything is read from the document, without the engine's help.
pub fn colors_hold(document: &Value, yellow: u64) -> bool {
    colors_hold_on(document, &Board::new(document), yellow)
}

/// [`colors_hold`] for a board already read from the document.
fn colors_hold_on(document: &Value, board: &Board, yellow: u64) -> bool {
    let is_yellow = |cell: usize| yellow >> cell & 1 == 1;

    for given in list(&document["colors"]) {
        if is_yellow(whole(&given[0])) != (given[1] == "yellow") {
            return false;
        }
    }
    // Version 1 has no relations.
    for relation in document["relations"].as_array().into_iter().flatten() {
        let alike = is_yellow(whole(&relation[0])) == is_yellow(whole(&relation[1]));
        if alike != (relation[2] == "same") {
            return false;
        }
    }
    if document["rules"]["alternate"] == true
        && board
            .sides
            .iter()
            .any(|&(low, high)| is_yellow(low) == is_yellow(high))
    {
        return false;
    }

    // Only version 8 has count clues. Each names a color, a number, and the
    // cells to count: the cells of a row or column that are not holes, or
    // the cells of a path.
    for clue in document["counts"].as_array().into_iter().flatten() {
        let target = &clue["target"];
        let on_board = |cell: &usize| board.cells.contains(cell);
        let counted: Vec<usize> = match target["kind"].as_str() {
            Some("row") => {
                let y = whole(&target["index"]);
                let places = (0..board.width).map(|x| y * board.width + x);
                places.filter(on_board).collect()
            }
            Some("column") => {
                let x = whole(&target["index"]);
                let places = (0..board.height).map(|y| y * board.width + x);
                places.filter(on_board).collect()
            }
            _ => list(&target["cells"]).iter().map(whole).collect(),
        };
        let wanted = clue["color"] == "yellow";
        let found = counted.iter().filter(|&&cell| is_yellow(cell) == wanted);
        if found.count() != whole(&clue["count"]) {
            return false;
        }
    }

    // Only version 9 has path conditions. Each names the cells of a path, a
    // comparison for every two cells that follow one another, whether all of
    // the comparisons or any of them must come out as written, and whether
    // that statement as a whole is turned around.
    for clue in document["chains"].as_array().into_iter().flatten() {
        let cells: Vec<usize> = list(&clue["cells"]).iter().map(whole).collect();
        let steps = list(&clue["steps"]);
        assert_eq!(steps.len() + 1, cells.len(), "{clue}");
        let outcomes: Vec<bool> = (0..steps.len())
            .map(|step| {
                let alike = is_yellow(cells[step]) == is_yellow(cells[step + 1]);
                alike == (steps[step] == "same")
            })
            .collect();
        let statement = if clue["join"] == "all" {
            !outcomes.contains(&false)
        } else {
            outcomes.contains(&true)
        };
        if statement == (clue["negate"] == true) {
            return false;
        }
    }

    let runs = &document["rules"]["runs"];
    if runs.is_null() {
        return true;
    }
    let all = board.cells.iter().fold(0_u64, |all, &cell| all | 1 << cell);
    let ink = if runs["ink"] == "yellow" {
        yellow
    } else {
        all & !yellow
    };
    let rows_hold = (0..board.height).all(|y| {
        let places = (0..board.width).map(|x| y * board.width + x);
        clue(runs, "rows", y).is_none_or(|clue| clue == runs_along(board, ink, places))
    });
    let columns_hold = (0..board.width).all(|x| {
        let places = (0..board.height).map(|y| y * board.width + x);
        clue(runs, "columns", x).is_none_or(|clue| clue == runs_along(board, ink, places))
    });
    rows_hold && columns_hold
}

/// For each row of the board, every way of coloring its cells that its own
/// run clue allows, as the set of the row's ink cells. A row without a clue
/// allows every way. In a puzzle without run clues, yellow stands in for ink.
fn row_choices(document: &Value, board: &Board) -> Vec<Vec<u64>> {
    let runs = &document["rules"]["runs"];
    (0..board.height)
        .map(|y| {
            let places = || (0..board.width).map(|x| y * board.width + x);
            let cells: Vec<usize> = places().filter(|cell| board.cells.contains(cell)).collect();
            let clue = clue(runs, "rows", y);
            (0..1_u64 << cells.len())
                .map(|choice| {
                    let chosen = cells.iter().enumerate();
                    chosen
                        .filter(|&(index, _)| choice >> index & 1 == 1)
                        .fold(0_u64, |ink, (_, &cell)| ink | 1 << cell)
                })
                .filter(|&ink| {
                    clue.as_ref()
                        .is_none_or(|clue| *clue == runs_along(board, ink, places()))
                })
                .collect()
        })
        .collect()
}

/// The number of ways each row can be colored to satisfy its own run clue,
/// before the columns or any other clue is looked at.
pub fn row_counts(document: &Value) -> Vec<usize> {
    let rows = row_choices(document, &Board::new(document));
    rows.iter().map(Vec::len).collect()
}

/// Every coloring that satisfies the color clues, relations, alternating
/// rule, count clues, and run clues of the puzzle in `document`, each as the set of its
/// yellow cells with one bit per cell ID.
///
/// The count tries every combination of the ways to color each row that the
/// row's own run clue allows, which is every coloring there is when no row
/// has a clue, and judges each whole board with [`colors_hold`]. Nothing is
/// ruled out early, so this shares neither code nor shortcuts with the engine.
pub fn colorings(document: &Value) -> Vec<u64> {
    let board = Board::new(document);
    let all = board.cells.iter().fold(0_u64, |all, &cell| all | 1 << cell);
    let ink_is_yellow = document["rules"]["runs"]["ink"] != "blue";

    let mut boards = vec![0_u64];
    for row in row_choices(document, &board) {
        assert!(
            boards.len() * row.len() <= 1 << 21,
            "too many combinations to try for {document}"
        );
        boards = boards
            .iter()
            .flat_map(|above| row.iter().map(move |ink| above | ink))
            .collect();
    }
    boards
        .into_iter()
        .map(|ink| if ink_is_yellow { ink } else { all & !ink })
        .filter(|&yellow| colors_hold_on(document, &board, yellow))
        .collect()
}

/// Every way of drawing borders that satisfies the edge clues, area clues,
/// difference clues, shape clues, region size, and region shape of the puzzle in
/// `document`, each as a set of borders with one bit for each side of the
/// board in order. Each combination of borders is
/// judged from the document alone, as [`settle`] describes.
pub fn divisions(document: &Value) -> Vec<u32> {
    let board = Board::new(document);
    assert!(board.sides.len() <= 16, "too many combinations to try");
    (0..1_u32 << board.sides.len())
        .filter(|&borders| divides(document, &board, borders))
        .collect()
}

/// The answers to a puzzle whose answers have colors, counted without the
/// engine.
pub struct Counted {
    /// Every valid coloring, as [`colorings`] lists them.
    pub colorings: Vec<u64>,
    /// Every valid way of drawing the borders, as [`divisions`] lists them, or
    /// the one empty way when the puzzle's answers have no borders.
    pub divisions: Vec<u32>,
}

impl Counted {
    /// The number of answers: each coloring goes with each way of drawing the
    /// borders, since no rule ties one to the other.
    pub fn answers(&self) -> usize {
        self.colorings.len() * self.divisions.len()
    }

    /// The status a complete analysis must report.
    pub fn status(&self) -> Status {
        match self.answers() {
            0 => Status::None,
            1 => Status::Unique,
            _ => Status::Multiple,
        }
    }

    /// Whether `answer` is one of the answers counted.
    pub fn contains(&self, answer: &Answer) -> bool {
        let yellow = answer
            .colors
            .iter()
            .filter(|&&(_, color)| color == Color::Yellow)
            .fold(0_u64, |yellow, &(cell, _)| yellow | 1 << cell);
        let borders = answer
            .edges
            .iter()
            .enumerate()
            .filter(|&(_, &(_, _, state))| state == EdgeState::Border)
            .fold(0_u32, |borders, (index, _)| borders | 1 << index);
        self.colorings.contains(&yellow) && self.divisions.contains(&borders)
    }
}

/// The answer the engine would give for a coloring and a way of drawing the
/// borders, as [`colorings`] and [`divisions`] name them. A kind of variable
/// the puzzle's answers leave out stays empty.
pub fn answer_of(puzzle: &Puzzle, yellow: u64, borders: u32) -> Answer {
    let mode = puzzle.answer_mode();
    let cells = puzzle.grid().cells().filter(|_| mode.uses_colors());
    let sides = puzzle.grid().adjacencies().into_iter();
    Answer {
        colors: cells
            .map(|cell| {
                let color = if yellow >> cell & 1 == 1 {
                    Color::Yellow
                } else {
                    Color::Blue
                };
                (cell, color)
            })
            .collect(),
        edges: sides
            .filter(|_| mode.uses_borders())
            .enumerate()
            .map(|(index, (low, high))| {
                let state = if borders >> index & 1 == 1 {
                    EdgeState::Border
                } else {
                    EdgeState::Open
                };
                (low, high, state)
            })
            .collect(),
        tiles: Vec::new(),
    }
}

/// Counts the answers to a puzzle whose answers have colors, as [`colorings`]
/// and [`divisions`] describe, without the engine.
pub fn count(document: &Value) -> Counted {
    let mode = puzzle(document).answer_mode();
    assert!(mode.uses_colors(), "{document}");
    Counted {
        colorings: colorings(document),
        divisions: if mode.uses_borders() {
            divisions(document)
        } else {
            vec![0]
        },
    }
}

/// Counts the answers to a puzzle whose answers have colors and confirms that
/// the solver reports as many as there are and names only real ones.
///
/// On a board small enough to try every combination of colors and borders,
/// this also confirms that the engine's checker judges combinations as the
/// count does: every one of up to 256, and an even spread of about as many
/// when there are more.
pub fn confirm(document: &Value) -> Counted {
    let counted = count(document);
    let puzzle = puzzle(document);
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(
        analysis.status,
        counted.status(),
        "{} colorings and {} ways to draw the borders by count for {document}",
        counted.colorings.len(),
        counted.divisions.len()
    );
    for answer in &analysis.solutions {
        assert!(counted.contains(answer), "{answer:?} for {document}");
    }

    let cells: Vec<CellId> = puzzle.grid().cells().collect();
    let sides = if puzzle.answer_mode().uses_borders() {
        puzzle.grid().adjacencies().len()
    } else {
        0
    };
    let variables = cells.len() + sides;
    if variables <= 13 {
        // An odd step visits combinations of every kind: no color or border
        // keeps one value throughout.
        let step = (1_usize << variables >> 8) | 1;
        for combination in (0..1_u64 << variables).step_by(step) {
            let chosen = cells.iter().enumerate();
            let yellow = chosen
                .filter(|&(index, _)| combination >> index & 1 == 1)
                .fold(0_u64, |yellow, (_, &cell)| yellow | 1 << cell);
            let borders = u32::try_from(combination >> cells.len()).expect("few sides");
            let answer = answer_of(&puzzle, yellow, borders);
            assert_eq!(
                check(&puzzle, &answer).is_ok(),
                counted.contains(&answer),
                "{answer:?} for {document}"
            );
        }
    }
    counted
}
