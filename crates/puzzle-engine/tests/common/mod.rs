//! Helpers shared by the integration tests.

#![allow(
    dead_code,
    reason = "each test binary uses a different part of this module"
)]

use puzzle_engine::{
    Analysis, Answer, AnswerMode, CellId, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, check,
    solve,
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
    let cells = document["rules"]["regionShape"]["cells"].as_array()?;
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
    let Some(template) = template(document) else {
        return true;
    };
    regions.iter().all(|region| {
        let drawn: Vec<(i32, i32)> = region
            .iter()
            .map(|&cell| place(cell % board.width, cell / board.width))
            .collect();
        same_shape(&drawn, &template)
    })
}

/// Every answer to a borders-only puzzle, found by trying each combination of
/// borders and judging it from the document alone: the regions, the borders
/// between them, the edge clues, the region size, and the region shape are
/// all worked out here, without the engine. The count therefore says how many
/// answers there are whichever of them a search happens to find first.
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
