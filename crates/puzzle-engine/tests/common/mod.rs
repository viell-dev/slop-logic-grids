//! Helpers shared by the integration tests.

#![allow(
    dead_code,
    reason = "each test binary uses a different part of this module"
)]

use puzzle_engine::{Analysis, Answer, CellId, EdgeState, Puzzle, Status, check, solve};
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
