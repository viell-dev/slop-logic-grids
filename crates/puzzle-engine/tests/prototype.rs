//! The acceptance example of the first prototype: a board of two rows and
//! three columns, lettered
//!
//! ```text
//! A B C      0 1 2
//! D E F      3 4 5
//! ```
//!
//! with A blue, neighbors in opposite colors, and regions of three cells.
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use common::{puzzle, region_of};
use puzzle_engine::{Color, DEFAULT_NODE_LIMIT, Puzzle, Status, check, solve};
use serde_json::{Value, json};

fn board(holes: &Value, edges: &Value, region_size: &Value) -> Puzzle {
    puzzle(&json!({
        "version": 1,
        "title": "Prototype",
        "width": 3,
        "height": 2,
        "holes": holes,
        "colors": [[0, "blue"]],
        "edges": edges,
        "rules": { "alternate": true, "regionSize": region_size },
    }))
}

#[test]
fn one_open_edge_leaves_two_answers_with_the_same_colors() {
    let puzzle = board(&json!([]), &json!([[0, 3, "open"]]), &json!(3));
    let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);

    assert_eq!(analysis.status, Status::Multiple);
    let [first, second] = analysis.solutions.as_slice() else {
        panic!("expected two answers, found {:?}", analysis.solutions);
    };
    for answer in [first, second] {
        assert_eq!(check(&puzzle, answer), Ok(()));
    }

    // The colors are forced, so the answers differ only in their borders.
    let colors = [
        Color::Blue,
        Color::Yellow,
        Color::Blue,
        Color::Yellow,
        Color::Blue,
        Color::Yellow,
    ];
    let forced: Vec<_> = (0..).zip(colors).collect();
    assert_eq!(first.colors, forced);
    assert_eq!(second.colors, forced);
    assert_ne!(first.edges, second.edges);

    // The region containing A is ABD in one answer and ADE in the other.
    let mut regions = [region_of(first, 0), region_of(second, 0)];
    regions.sort();
    assert_eq!(regions, [vec![0, 1, 3], vec![0, 3, 4]]);

    let differing: Vec<_> = first
        .edges
        .iter()
        .zip(&second.edges)
        .filter(|(one, other)| one != other)
        .map(|(&(low, high, _), _)| (low, high))
        .collect();
    assert_eq!(differing, [(0, 1), (1, 2), (3, 4), (4, 5)]);
}

#[test]
fn a_second_open_edge_leaves_one_answer() {
    let puzzle = board(
        &json!([]),
        &json!([[0, 1, "open"], [0, 3, "open"]]),
        &json!(3),
    );
    let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);

    assert_eq!(analysis.status, Status::Unique);
    let [answer] = analysis.solutions.as_slice() else {
        panic!("expected one answer, found {:?}", analysis.solutions);
    };
    assert_eq!(check(&puzzle, answer), Ok(()));
    assert_eq!(region_of(answer, 0), [0, 1, 3]);
    assert_eq!(region_of(answer, 2), [2, 4, 5]);
}

#[test]
fn removing_a_cell_leaves_no_answer() {
    let puzzle = board(
        &json!([5]),
        &json!([[0, 1, "open"], [0, 3, "open"]]),
        &json!(3),
    );
    let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);

    assert_eq!(analysis.status, Status::None);
    assert_eq!(analysis.solutions.len(), 0);
}

#[test]
fn changing_the_region_size_changes_the_analysis() {
    let edges = json!([[0, 3, "open"]]);
    let analyze = |region_size: Value| {
        let puzzle = board(&json!([]), &edges, &region_size);
        let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);
        for answer in &analysis.solutions {
            assert_eq!(check(&puzzle, answer), Ok(()));
        }
        analysis
    };

    // Pairs: AD is given, and the remaining square splits two ways.
    assert_eq!(analyze(json!(2)).status, Status::Multiple);
    // Six cells cannot be divided into regions of four.
    assert_eq!(analyze(json!(4)).status, Status::None);
    // One region of six needs every edge open.
    let whole = analyze(json!(6));
    assert_eq!(whole.status, Status::Unique);
    assert_eq!(region_of(&whole.solutions[0], 0), [0, 1, 2, 3, 4, 5]);
    // Without a size, any division into regions will do.
    assert_eq!(analyze(json!(null)).status, Status::Multiple);
}
