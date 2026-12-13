//! Compares the solver with a count of every possible answer on small boards.
//!
//! The count tries each combination of colors and edge states and asks the
//! checker about it, so it depends on neither the search nor its shortcuts.

mod common;

use common::puzzle;
use puzzle_engine::{Answer, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, check, solve};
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

/// Counts the valid answers by trying all of them.
fn count_answers(puzzle: &Puzzle) -> usize {
    let cells: Vec<_> = puzzle.grid().cells().collect();
    let edges = puzzle.grid().adjacencies();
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

fn colors_index(puzzle: &Puzzle, cell: u8) -> usize {
    puzzle
        .grid()
        .cells()
        .position(|candidate| candidate == cell)
        .expect("the cell is on the board")
}
