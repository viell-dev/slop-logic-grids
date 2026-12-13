//! Compares the solver with a count of every possible answer on small boards.
//!
//! The count tries each combination of the colors and edge states an answer
//! has and asks the checker about it, so it depends on neither the search nor
//! its shortcuts.

mod common;

use common::puzzle;
use puzzle_engine::{
    Answer, AnswerMode, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Relation, Status, check,
    solve,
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

fn colors_index(puzzle: &Puzzle, cell: u8) -> usize {
    puzzle
        .grid()
        .cells()
        .position(|candidate| candidate == cell)
        .expect("the cell is on the board")
}
