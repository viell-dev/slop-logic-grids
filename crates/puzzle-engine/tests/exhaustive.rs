//! Compares the solver with a count of every possible answer on small boards.
//!
//! The count tries each combination of the colors and edge states an answer
//! has and asks the checker about it, so it depends on neither the search nor
//! its shortcuts. Where regions must have a shape and answers are made of
//! borders alone, and where lines have run clues, the count is made by hand
//! instead and the checker is held to it as well.

mod common;

use common::{analyze, confirm, puzzle, settle};
use puzzle_engine::{
    Answer, AnswerMode, CellId, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Relation, Status,
    check, solve,
};
use serde_json::{Value, json};

/// A small fixed pseudo-random sequence, so the same puzzles are tried on
/// every run and a failure can be reproduced from its message.
struct Sequence(u64);

impl Sequence {
    fn below(&mut self, bound: u64) -> u64 {
        // Constants from Knuth's MMIX generator; the high bits are the good ones.
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        (self.0 >> 33) % bound
    }

    fn chance(&mut self, one_in: u64) -> bool {
        self.below(one_in) == 0
    }
}

/// Counts the valid answers by trying all of them. A kind of variable the
/// puzzle's answers leave out is not varied: its list stays empty.
fn count_answers(puzzle: &Puzzle) -> usize {
    let mode = puzzle.answer_mode();
    let mut cells: Vec<_> = puzzle.grid().cells().collect();
    let mut edges = puzzle.grid().adjacencies();
    if !mode.uses_colors() {
        cells.clear();
    }
    if !mode.uses_borders() {
        edges.clear();
    }
    let variables = cells.len() + edges.len();
    assert!(variables <= 14, "too many combinations to count");

    (0..1_u32 << variables)
        .filter(|combination| {
            let chosen = |variable: usize| combination >> variable & 1 == 1;
            let answer = Answer {
                colors: cells
                    .iter()
                    .enumerate()
                    .map(|(index, &cell)| {
                        let color = if chosen(index) {
                            Color::Yellow
                        } else {
                            Color::Blue
                        };
                        (cell, color)
                    })
                    .collect(),
                edges: edges
                    .iter()
                    .enumerate()
                    .map(|(index, &(low, high))| {
                        let state = if chosen(cells.len() + index) {
                            EdgeState::Border
                        } else {
                            EdgeState::Open
                        };
                        (low, high, state)
                    })
                    .collect(),
                tiles: Vec::new(),
            };
            check(puzzle, &answer).is_ok()
        })
        .count()
}

/// Boards small enough to count: at most six cells and seven shared edges.
const BOARDS: [(u8, u8, &[u8]); 9] = [
    (1, 1, &[]),
    (2, 1, &[]),
    (1, 4, &[]),
    (2, 2, &[]),
    (3, 2, &[]),
    (2, 3, &[]),
    (3, 2, &[4]),
    (3, 3, &[0, 4, 8]),
    (3, 3, &[2, 3, 7]),
];

fn document(board: (u8, u8, &[u8]), colors: &Value, edges: &Value, rules: &Value) -> Value {
    json!({
        "version": 1,
        "title": "",
        "width": board.0,
        "height": board.1,
        "holes": board.2,
        "colors": colors,
        "edges": edges,
        "rules": rules,
    })
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer() {
    let mut sequence = Sequence(2026);
    let mut seen = [0_usize; 3];

    for round in 0..240 {
        let board = BOARDS[round % BOARDS.len()];
        let region_size = [None, Some(1), Some(2), Some(3), Some(4)][round % 5];
        let rules = json!({
            "alternate": sequence.chance(2),
            "regionSize": region_size,
        });
        let blank = puzzle(&document(board, &json!([]), &json!([]), &rules));

        // Half the puzzles take their clues from an answer to the blank board,
        // which keeps them solvable; the rest get arbitrary clues, which often
        // conflict.
        let source = solve(&blank, DEFAULT_NODE_LIMIT).solutions.pop();
        let source = source.filter(|_| round % 2 == 0);
        let mut colors = Vec::new();
        let mut edges = Vec::new();
        for cell in blank.grid().cells() {
            if sequence.chance(3) {
                let color = match &source {
                    Some(answer) => {
                        let (_, color) = answer.colors[colors_index(&blank, cell)];
                        color
                    }
                    None if sequence.chance(2) => Color::Blue,
                    None => Color::Yellow,
                };
                colors.push(json!([cell, color.name()]));
            }
        }
        for (index, (low, high)) in blank.grid().adjacencies().into_iter().enumerate() {
            if sequence.chance(3) {
                let state = match &source {
                    Some(answer) => answer.edges[index].2,
                    None if sequence.chance(2) => EdgeState::Open,
                    None => EdgeState::Border,
                };
                edges.push(json!([low, high, state.name()]));
            }
        }

        let document = document(board, &json!(colors), &json!(edges), &rules);
        let puzzle = puzzle(&document);
        let count = count_answers(&puzzle);
        let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);

        let expected = match count {
            0 => Status::None,
            1 => Status::Unique,
            _ => Status::Multiple,
        };
        assert_eq!(
            analysis.status, expected,
            "{count} answers by count, in round {round}: {document}"
        );
        assert_eq!(
            analysis.solutions.len(),
            count.min(2),
            "round {round}: {document}"
        );
        for answer in &analysis.solutions {
            assert_eq!(check(&puzzle, answer), Ok(()), "round {round}: {document}");
        }
        if let [first, second] = analysis.solutions.as_slice() {
            assert_ne!(first, second, "round {round}: {document}");
        }
        seen[count.min(2)] += 1;
    }

    // The comparison means little unless every outcome came up often.
    assert!(seen.iter().all(|&times| times >= 30), "{seen:?}");
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_in_each_mode() {
    const MODES: [AnswerMode; 3] = [AnswerMode::Colors, AnswerMode::Borders, AnswerMode::Both];
    let mut sequence = Sequence(2027);
    let mut seen = [[0_usize; 3]; MODES.len()];

    for round in 0..540 {
        // The board changes every round and the mode every pass over the
        // boards, so each board meets each mode equally often.
        let board = BOARDS[round % BOARDS.len()];
        let mode_index = round / BOARDS.len() % MODES.len();
        let mode = MODES[mode_index];
        // A puzzle may only switch on rules about what its answers have.
        let region_size = [None, Some(1), Some(2), Some(3), Some(4)][round % 5];
        let rules = json!({
            "alternate": mode.uses_colors() && sequence.chance(3),
            "regionSize": region_size.filter(|_| mode.uses_borders()),
        });
        let document = |colors: &[Value], edges: &[Value], relations: &[Value]| {
            json!({
                "version": 2,
                "title": "",
                "width": board.0,
                "height": board.1,
                "holes": board.2,
                "answerMode": mode.name(),
                "colors": colors,
                "edges": edges,
                "relations": relations,
                "rules": rules,
            })
        };
        let blank = puzzle(&document(&[], &[], &[]));

        // As above, half the puzzles take their clues and relations from an
        // answer to the blank board and the rest get arbitrary ones.
        let source = solve(&blank, DEFAULT_NODE_LIMIT).solutions.pop();
        let source = source.filter(|_| round % 2 == 0);
        let mut colors = Vec::new();
        let mut edges = Vec::new();
        let mut relations = Vec::new();
        if mode.uses_colors() {
            for cell in blank.grid().cells() {
                if sequence.chance(2) {
                    let color = match &source {
                        Some(answer) => answer.colors[colors_index(&blank, cell)].1,
                        None if sequence.chance(2) => Color::Blue,
                        None => Color::Yellow,
                    };
                    colors.push(json!([cell, color.name()]));
                }
            }
        }
        for (index, (low, high)) in blank.grid().adjacencies().into_iter().enumerate() {
            if mode.uses_borders() && sequence.chance(3) {
                let state = match &source {
                    Some(answer) => answer.edges[index].2,
                    None if sequence.chance(2) => EdgeState::Open,
                    None => EdgeState::Border,
                };
                edges.push(json!([low, high, state.name()]));
            }
            // A relation is drawn independently of an edge clue for its side,
            // so some sides get both.
            if mode.uses_colors() && sequence.chance(2) {
                let color_of = |answer: &Answer, cell| answer.colors[colors_index(&blank, cell)].1;
                let alike = match &source {
                    Some(answer) => color_of(answer, low) == color_of(answer, high),
                    None => sequence.chance(2),
                };
                let relation = if alike {
                    Relation::Same
                } else {
                    Relation::Different
                };
                relations.push(json!([low, high, relation.name()]));
            }
        }

        let document = document(&colors, &edges, &relations);
        let puzzle = puzzle(&document);
        let count = count_answers(&puzzle);
        let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);

        let expected = match count {
            0 => Status::None,
            1 => Status::Unique,
            _ => Status::Multiple,
        };
        assert_eq!(
            analysis.status, expected,
            "{count} answers by count, in round {round}: {document}"
        );
        assert_eq!(
            analysis.solutions.len(),
            count.min(2),
            "round {round}: {document}"
        );
        for answer in &analysis.solutions {
            assert_eq!(check(&puzzle, answer), Ok(()), "round {round}: {document}");
        }
        if let [first, second] = analysis.solutions.as_slice() {
            assert_ne!(first, second, "round {round}: {document}");
        }
        seen[mode_index][count.min(2)] += 1;
    }

    // The comparison means little unless every outcome came up often in
    // every mode.
    assert!(
        seen.as_flattened().iter().all(|&times| times >= 20),
        "{seen:?}"
    );
}

/// Boards whose shared edges are few enough to count when answers are made of
/// borders alone, though not when they have colors as well.
const WIDER_BOARDS: [(u8, u8, &[u8]); 6] = [
    (4, 2, &[]),
    (3, 3, &[]),
    (5, 2, &[]),
    (3, 3, &[4]),
    (2, 4, &[]),
    (4, 3, &[0, 3, 8, 11]),
];

/// Region shapes of one to four cells: some that look the same after a turn,
/// some that do not, and one with its mirror image.
const SHAPES: [&[[u8; 2]]; 9] = [
    &[[0, 0]],
    &[[0, 0], [1, 0]],
    &[[0, 0], [1, 0], [2, 0]],
    &[[0, 0], [0, 1], [1, 1]],
    &[[0, 0], [1, 0], [0, 1], [1, 1]],
    &[[0, 0], [0, 1], [0, 2], [1, 2]],
    &[[1, 0], [1, 1], [0, 2], [1, 2]],
    &[[1, 0], [2, 0], [0, 1], [1, 1]],
    &[[0, 0], [1, 0], [2, 0], [1, 1]],
];

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_when_regions_have_a_shape() {
    let mut sequence = Sequence(2028);
    // The outcomes for answers made of borders alone, then for answers with
    // colors as well.
    let mut seen = [[0_usize; 3]; 2];

    for round in 0..360 {
        // Each board of the first list meets both modes, and every sixth
        // round takes a wider board instead.
        let colored = round % 3 == 2;
        let mode = if colored {
            AnswerMode::Both
        } else {
            AnswerMode::Borders
        };
        let board = if round % 6 == 0 {
            WIDER_BOARDS[round / 6 % WIDER_BOARDS.len()]
        } else {
            BOARDS[round / 3 % BOARDS.len()]
        };

        // A shape whose cells do not divide the board's leaves no answer, so
        // most of the shapes tried are ones that might fit.
        let cells = usize::from(board.0) * usize::from(board.1) - board.2.len();
        let mut draw = || SHAPES[usize::try_from(sequence.below(9)).expect("below nine")];
        let mut shape = draw();
        for _ in 0..3 {
            if cells.is_multiple_of(shape.len()) {
                break;
            }
            shape = draw();
        }
        // The size is usually left to the shape, sometimes repeats it, and
        // sometimes contradicts it.
        let region_size = match sequence.below(8) {
            0 => Some(shape.len()),
            1 => Some(2),
            _ => None,
        };
        let rules = json!({
            "alternate": colored && !sequence.chance(3),
            "regionSize": region_size,
            "regionShape": { "cells": shape, "transformations": "rotations" },
        });
        let document = |colors: &[Value], edges: &[Value]| {
            json!({
                "version": 3,
                "title": "",
                "width": board.0,
                "height": board.1,
                "holes": board.2,
                "answerMode": mode.name(),
                "colors": colors,
                "edges": edges,
                "relations": [],
                "rules": rules,
            })
        };
        let blank = puzzle(&document(&[], &[]));

        // Most puzzles take their clues from an answer to the blank board,
        // which keeps them solvable; the rest get arbitrary ones.
        let source = solve(&blank, DEFAULT_NODE_LIMIT).solutions.pop();
        let source = source.filter(|_| round % 4 != 3);
        let mut colors = Vec::new();
        let mut edges = Vec::new();
        if colored {
            for cell in blank.grid().cells() {
                if sequence.chance(2) {
                    let color = match &source {
                        Some(answer) => answer.colors[colors_index(&blank, cell)].1,
                        None if sequence.chance(2) => Color::Blue,
                        None => Color::Yellow,
                    };
                    colors.push(json!([cell, color.name()]));
                }
            }
        }
        // Few edge clues leave several ways to lay the shape, and many leave
        // one or none.
        let one_in = [6, 24, 4, 12][round / 3 % 4];
        for (index, (low, high)) in blank.grid().adjacencies().into_iter().enumerate() {
            if sequence.chance(one_in) {
                let state = match &source {
                    Some(answer) => answer.edges[index].2,
                    None if sequence.chance(2) => EdgeState::Open,
                    None => EdgeState::Border,
                };
                edges.push(json!([low, high, state.name()]));
            }
        }

        let document = document(&colors, &edges);
        let puzzle = puzzle(&document);
        // Borders alone are judged by hand, which also holds the checker to
        // the same verdict on every combination. Colors are left to the
        // checker, as in the tests above.
        let count = if colored {
            count_answers(&puzzle)
        } else {
            settle(&document).len()
        };

        // `analyze` confirms the answers found with the checker, and that
        // there are as many of them as the status says, all different.
        let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
        let expected = match count {
            0 => Status::None,
            1 => Status::Unique,
            _ => Status::Multiple,
        };
        assert_eq!(
            analysis.status, expected,
            "{count} answers by count, in round {round}: {document}"
        );
        seen[usize::from(colored)][count.min(2)] += 1;
    }

    // The comparison means little unless every outcome came up often with
    // and without colors.
    assert!(
        seen.as_flattened().iter().all(|&times| times >= 15),
        "{seen:?}"
    );
}

fn colors_index(puzzle: &Puzzle, cell: CellId) -> usize {
    puzzle
        .grid()
        .cells()
        .position(|candidate| candidate == cell)
        .expect("the cell is on the board")
}

/// Boards for run clues, with few enough cells to try every coloring. The
/// holes lie at the ends of lines, inside them, and across a whole one.
const RUN_BOARDS: [(u8, u8, &[u8]); 12] = [
    (1, 1, &[]),
    (4, 1, &[]),
    (1, 5, &[2]),
    (3, 3, &[]),
    (4, 3, &[]),
    (3, 4, &[4]),
    (4, 4, &[0, 5, 10, 15]),
    (5, 3, &[5, 6, 7, 8, 9]),
    (4, 4, &[3, 6, 9, 12]),
    (5, 2, &[4]),
    (2, 6, &[]),
    (6, 2, &[2, 9]),
];

/// A picture to take clues from: a color for every cell ID of a board, holes
/// included, with `true` for blue. Under the alternating rule it is a
/// checkerboard, which always satisfies that rule.
fn picture(sequence: &mut Sequence, board: (u8, u8, &[u8]), alternate: bool) -> Vec<bool> {
    let (width, height) = (usize::from(board.0), usize::from(board.1));
    let flipped = sequence.chance(2);
    // Sparse and dense pictures give different clues from even ones.
    let one_in = [2, 2, 3, 4][usize::try_from(sequence.below(4)).expect("below four")];
    let dense = sequence.chance(2);
    (0..width * height)
        .map(|cell| {
            if alternate {
                ((cell % width + cell / width) % 2 == 0) != flipped
            } else {
                sequence.chance(one_in) != dense
            }
        })
        .collect()
}

/// The clues for the rows or columns of a board. In a round that keeps to the
/// picture, each clue lists the picture's runs of ink along its line, and
/// otherwise some list arbitrary runs. Some lines get no clue either way.
fn line_clues(
    sequence: &mut Sequence,
    lines: Vec<Vec<bool>>,
    keeps_to_picture: bool,
) -> Vec<Option<Vec<usize>>> {
    let mut clues = Vec::new();
    for line in lines {
        if sequence.chance(4) {
            clues.push(None);
        } else if keeps_to_picture || sequence.chance(2) {
            let drawing: String = line
                .iter()
                .map(|&ink| if ink { '#' } else { ' ' })
                .collect();
            clues.push(Some(drawing.split_whitespace().map(str::len).collect()));
        } else {
            let runs = sequence.below(4);
            let lengths = (0..runs).map(|_| 1 + sequence.below(3));
            clues.push(Some(
                lengths
                    .map(|length| usize::try_from(length).expect("a short run"))
                    .collect(),
            ));
        }
    }
    clues
}

/// A puzzle with run clues, color clues, relations, and sometimes the
/// alternating rule, on a board without edge clues or region rules. Half the
/// rounds take everything from one picture, which keeps the puzzle solvable;
/// the rest mix in arbitrary clues, which often conflict.
fn run_puzzle(sequence: &mut Sequence, board: (u8, u8, &[u8]), round: usize) -> Value {
    let (width, height) = (usize::from(board.0), usize::from(board.1));
    let is_cell = |cell: usize| !board.2.iter().any(|&hole| usize::from(hole) == cell);
    let keeps_to_picture = round.is_multiple_of(2);
    let alternate = sequence.chance(6);
    let blue = picture(sequence, board, alternate);
    let ink_is_blue = sequence.chance(2);
    // A hole never holds ink, whatever the picture says of its place.
    let ink = |cell: usize| is_cell(cell) && blue[cell] == ink_is_blue;

    let rows = (0..height).map(|y| (0..width).map(|x| ink(y * width + x)).collect());
    let rows = line_clues(sequence, rows.collect(), keeps_to_picture);
    let columns = (0..width).map(|x| (0..height).map(|y| ink(y * width + x)).collect());
    let columns = line_clues(sequence, columns.collect(), keeps_to_picture);

    let name = |blue: bool| if blue { "blue" } else { "yellow" };
    let mut colors = Vec::new();
    let mut relations = Vec::new();
    for cell in (0..width * height).filter(|&cell| is_cell(cell)) {
        if sequence.chance(8) {
            let given = keeps_to_picture || sequence.chance(2);
            colors.push(json!([cell, name(blue[cell] == given)]));
        }
        let beside = (cell + 1, (cell + 1) % width != 0);
        let below = (cell + width, cell + width < width * height);
        for (other, on_board) in [beside, below] {
            if on_board && is_cell(other) && sequence.chance(8) {
                let kept = keeps_to_picture || sequence.chance(2);
                let alike = (blue[cell] == blue[other]) == kept;
                relations.push(json!([
                    cell,
                    other,
                    if alike { "same" } else { "different" }
                ]));
            }
        }
    }

    json!({
        "version": 4,
        "title": "",
        "width": width,
        "height": height,
        "holes": board.2,
        "answerMode": "colors",
        "colors": colors,
        "edges": [],
        "relations": relations,
        "rules": {
            "alternate": alternate,
            "regionSize": null,
            "regionShape": null,
            "runs": { "ink": name(ink_is_blue), "rows": rows, "columns": columns },
        },
    })
}

/// Analyzes the puzzle with budgets too small for some searches, and
/// confirms that each result is either inconclusive or the one the count
/// gives, and names only answers that were counted.
fn small_budgets_never_guess(document: &Value, counted: &common::Counted, round: usize) {
    let puzzle = puzzle(document);
    for node_limit in [0, 1, 2, 3, 5, 8, 13, 21] {
        let analysis = analyze(&puzzle, node_limit);
        if analysis.status != Status::Inconclusive {
            assert_eq!(
                analysis.status,
                counted.status(),
                "with {node_limit} nodes in round {round}: {document}"
            );
        }
        for answer in &analysis.solutions {
            assert!(
                counted.contains(answer),
                "{answer:?} with {node_limit} nodes in round {round}: {document}"
            );
        }
    }
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_when_lines_have_run_clues() {
    let mut sequence = Sequence(2029);
    let mut seen = [0_usize; 3];

    for round in 0..600 {
        let board = RUN_BOARDS[round % RUN_BOARDS.len()];
        let document = run_puzzle(&mut sequence, board, round);
        // `confirm` counts the colorings from the document alone, holds the
        // solver to the count, and holds the checker to it as well.
        let counted = confirm(&document);
        small_budgets_never_guess(&document, &counted, round);
        seen[counted.answers().min(2)] += 1;
    }

    // The comparison means little unless every outcome came up often.
    assert!(seen.iter().all(|&times| times >= 60), "{seen:?}");
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_with_run_clues_and_regions() {
    let mut sequence = Sequence(2030);
    let mut seen = [0_usize; 3];

    for round in 0..360 {
        let board = BOARDS[round % BOARDS.len()];
        let mut document = run_puzzle(&mut sequence, board, round / 2);
        document["answerMode"] = json!("both");
        document["rules"]["regionSize"] = json!([None, Some(1), Some(2), Some(3)][round % 4]);

        // As above, the edge clues come from an answer to the board without
        // them in half the rounds and are arbitrary in the rest.
        let blank = puzzle(&document);
        let source = solve(&blank, DEFAULT_NODE_LIMIT).solutions.pop();
        let source = source.filter(|_| round % 4 < 2);
        let mut edges = Vec::new();
        for (index, (low, high)) in blank.grid().adjacencies().into_iter().enumerate() {
            if sequence.chance(4) {
                let state = match &source {
                    Some(answer) => answer.edges[index].2,
                    None if sequence.chance(2) => EdgeState::Open,
                    None => EdgeState::Border,
                };
                edges.push(json!([low, high, state.name()]));
            }
        }
        document["edges"] = json!(edges);

        // Here `confirm` counts the ways to draw the borders as well, and
        // every coloring goes with every one of them.
        let counted = confirm(&document);
        small_budgets_never_guess(&document, &counted, round);
        seen[counted.answers().min(2)] += 1;
    }

    // Every outcome has to come up often here too.
    assert!(seen.iter().all(|&times| times >= 50), "{seen:?}");
}
