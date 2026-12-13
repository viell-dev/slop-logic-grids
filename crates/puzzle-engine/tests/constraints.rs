//! The rules one at a time: clues that conflict, cut-out cells, borders that
//! separate nothing, answer variables that no rule constrains, and searches
//! that run out of budget.

mod common;

use common::{puzzle, region_of};
use puzzle_engine::{
    Analysis, Answer, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, check, solve,
};
use serde_json::{Value, json};

fn grid(
    width: u8,
    height: u8,
    holes: &Value,
    colors: &Value,
    edges: &Value,
    rules: &Value,
) -> Puzzle {
    puzzle(&json!({
        "version": 1,
        "title": "",
        "width": width,
        "height": height,
        "holes": holes,
        "colors": colors,
        "edges": edges,
        "rules": rules,
    }))
}

/// Analyzes a puzzle and confirms every answer found with the checker.
fn analyze(puzzle: &Puzzle, node_limit: u64) -> Analysis {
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

fn status(puzzle: &Puzzle) -> Status {
    analyze(puzzle, DEFAULT_NODE_LIMIT).status
}

const NO_RULES: &str = r#"{ "alternate": false, "regionSize": null }"#;

fn rules(text: &str) -> Value {
    serde_json::from_str(text).expect("the test's rules are JSON")
}

/// An 8 by 8 board without two opposite corners, to be divided into pairs. A
/// pair always joins the two colors of a checkerboard and the missing corners
/// share one, so no division exists, but only an exhaustive search finds out.
fn mutilated_board() -> Puzzle {
    grid(
        8,
        8,
        &json!([0, 63]),
        &json!([]),
        &json!([]),
        &json!({ "alternate": false, "regionSize": 2 }),
    )
}

#[test]
fn neighboring_color_clues_conflict_under_the_alternating_rule() {
    let clues = json!([[0, "blue"], [1, "blue"]]);
    let alternating = json!({ "alternate": true, "regionSize": 2 });
    let conflicting = grid(2, 1, &json!([]), &clues, &json!([]), &alternating);
    assert_eq!(status(&conflicting), Status::None);

    // The same clues are fine once the rule is off.
    let relaxed = json!({ "alternate": false, "regionSize": 2 });
    let allowed = grid(2, 1, &json!([]), &clues, &json!([]), &relaxed);
    assert_eq!(status(&allowed), Status::Unique);
}

#[test]
fn distant_color_clues_conflict_under_the_alternating_rule() {
    // Cells two steps apart must match, so blue and yellow cannot both hold.
    let puzzle = grid(
        3,
        1,
        &json!([]),
        &json!([[0, "blue"], [2, "yellow"]]),
        &json!([]),
        &json!({ "alternate": true, "regionSize": null }),
    );
    assert_eq!(status(&puzzle), Status::None);
}

#[test]
fn a_border_clue_inside_a_region_of_open_clues_conflicts() {
    // Cells 1 and 3 are joined the long way round, so the border between them
    // would separate nothing.
    let edges = json!([
        [0, 1, "open"],
        [0, 2, "open"],
        [2, 3, "open"],
        [1, 3, "border"]
    ]);
    for rules in [
        rules(NO_RULES),
        json!({ "alternate": false, "regionSize": 4 }),
    ] {
        let puzzle = grid(2, 2, &json!([]), &json!([]), &edges, &rules);
        assert_eq!(status(&puzzle), Status::None);
    }
}

#[test]
fn an_open_clue_cannot_pull_a_bordered_cell_into_a_region() {
    // Cells 2 and 3 travel together, and cell 3 must stay apart from cell 1.
    // A region reaching cell 2 from cell 0 therefore cannot also hold cell 1.
    let edges = json!([[1, 3, "border"], [2, 3, "open"]]);
    let whole = json!({ "alternate": false, "regionSize": 4 });
    let puzzle = grid(2, 2, &json!([]), &json!([]), &edges, &whole);
    assert_eq!(status(&puzzle), Status::None);

    // With cells 0 and 1 tied together as well, the top row cannot take in
    // cell 2, because cell 3 would come with it. The rows are the only answer.
    let colors = json!([[0, "blue"], [1, "blue"], [2, "blue"], [3, "blue"]]);
    let edges = json!([[0, 1, "open"], [1, 3, "border"], [2, 3, "open"]]);
    let puzzle = grid(2, 2, &json!([]), &colors, &edges, &rules(NO_RULES));
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].edges[1], (0, 2, EdgeState::Border));

    // On a wider board, with cells 0 and 1 apart as well, exactly one
    // division into threes is left.
    let colors = json!([[0, "blue"]]);
    let edges = json!([[0, 1, "border"], [1, 4, "border"], [3, 4, "open"]]);
    let threes = json!({ "alternate": true, "regionSize": 3 });
    let puzzle = grid(3, 2, &json!([]), &colors, &edges, &threes);
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(region_of(&analysis.solutions[0], 0), [0, 3, 4]);
}

#[test]
fn conflicting_clues_are_recognized_whatever_the_budget() {
    // The conflict sits in the last cells the search would reach.
    let edges = json!([
        [54, 55, "open"],
        [54, 62, "open"],
        [55, 63, "open"],
        [62, 63, "border"]
    ]);
    for rules in [
        rules(NO_RULES),
        json!({ "alternate": false, "regionSize": 4 }),
    ] {
        let puzzle = grid(8, 8, &json!([]), &json!([]), &edges, &rules);
        assert_eq!(analyze(&puzzle, 0).status, Status::None);
    }

    // More open clues than a region can hold.
    let chain = json!([[0, 1, "open"], [1, 2, "open"]]);
    let sized = json!({ "alternate": false, "regionSize": 2 });
    let puzzle = grid(8, 8, &json!([]), &json!([]), &chain, &sized);
    assert_eq!(analyze(&puzzle, 0).status, Status::None);

    // Color clues that conflict, on a board whose borders need a search.
    let colors = json!([[62, "blue"], [63, "blue"]]);
    let alternating = json!({ "alternate": true, "regionSize": 2 });
    let puzzle = grid(8, 8, &json!([0, 63 - 8]), &colors, &json!([]), &alternating);
    assert_eq!(analyze(&puzzle, 0).status, Status::None);
}

#[test]
fn a_cutout_removes_the_connections_through_it() {
    let pairs = json!({ "alternate": false, "regionSize": 2 });
    let colors = json!([[0, "blue"], [2, "blue"]]);

    // Cells 0 and 2 are not neighbors once cell 1 is gone, so they cannot
    // form a pair, and the answer has no edge at all.
    let cut = grid(3, 1, &json!([1]), &colors, &json!([]), &pairs);
    assert_eq!(cut.grid().adjacencies(), []);
    assert_eq!(status(&cut), Status::None);

    let singles = json!({ "alternate": false, "regionSize": 1 });
    let cut = grid(3, 1, &json!([1]), &colors, &json!([]), &singles);
    let analysis = analyze(&cut, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        analysis.solutions[0],
        Answer {
            colors: vec![(0, Color::Blue), (2, Color::Blue)],
            edges: vec![],
        }
    );
}

#[test]
fn a_cutout_stops_colors_from_alternating_across_it() {
    // With cell 1 present the clue on cell 0 would fix cell 2 as well.
    let alternating = json!({ "alternate": true, "regionSize": 1 });
    let clue = json!([[0, "blue"]]);
    let whole = grid(3, 1, &json!([]), &clue, &json!([]), &alternating);
    assert_eq!(status(&whole), Status::Unique);

    let cut = grid(3, 1, &json!([1]), &clue, &json!([]), &alternating);
    let analysis = analyze(&cut, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let colors_of_2: Vec<_> = analysis
        .solutions
        .iter()
        .map(|answer| answer.colors[1])
        .collect();
    assert_eq!(colors_of_2, [(2, Color::Blue), (2, Color::Yellow)]);
}

#[test]
fn a_cutout_can_divide_the_board() {
    // The hole column splits the board into a block of four and a block of
    // two, so regions of three are impossible though six cells remain.
    let threes = json!({ "alternate": false, "regionSize": 3 });
    let puzzle = grid(4, 2, &json!([2, 6]), &json!([]), &json!([]), &threes);
    assert_eq!(status(&puzzle), Status::None);
}

#[test]
fn the_checker_rejects_a_border_inside_a_connected_region() {
    let puzzle = grid(
        2,
        2,
        &json!([]),
        &json!([]),
        &json!([]),
        &json!({ "alternate": false, "regionSize": 4 }),
    );
    let colors: Vec<_> = (0..4).map(|cell| (cell, Color::Blue)).collect();
    let answer = |last: EdgeState| Answer {
        colors: colors.clone(),
        edges: vec![
            (0, 1, EdgeState::Open),
            (0, 2, EdgeState::Open),
            (1, 3, last),
            (2, 3, EdgeState::Open),
        ],
    };

    assert_eq!(check(&puzzle, &answer(EdgeState::Open)), Ok(()));
    assert_eq!(
        check(&puzzle, &answer(EdgeState::Border)),
        Err("the border between cells 1 and 3 has the same region on both sides".to_owned())
    );
    // The rule holds without a region size too.
    let free = grid(2, 2, &json!([]), &json!([]), &json!([]), &rules(NO_RULES));
    assert!(check(&free, &answer(EdgeState::Border)).is_err());
}

#[test]
fn open_clues_force_the_edges_that_would_otherwise_be_redundant_borders() {
    // With three sides of the square open, the fourth cannot be a border.
    let colors = json!([[0, "blue"], [1, "blue"], [2, "blue"], [3, "blue"]]);
    let edges = json!([[0, 1, "open"], [0, 2, "open"], [2, 3, "open"]]);
    let puzzle = grid(2, 2, &json!([]), &colors, &edges, &rules(NO_RULES));
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].edges[2], (1, 3, EdgeState::Open));
}

#[test]
fn the_checker_reports_each_kind_of_mistake() {
    let puzzle = grid(
        3,
        2,
        &json!([]),
        &json!([[0, "blue"]]),
        &json!([[0, 1, "open"], [0, 3, "open"], [1, 4, "border"]]),
        &json!({ "alternate": true, "regionSize": 3 }),
    );
    let correct = analyze(&puzzle, DEFAULT_NODE_LIMIT).solutions.remove(0);
    let mistake = |change: &dyn Fn(&mut Answer)| {
        let mut answer = correct.clone();
        change(&mut answer);
        check(&puzzle, &answer).expect_err("the changed answer should be rejected")
    };

    assert_eq!(
        mistake(&|answer| answer.colors[0].1 = Color::Yellow),
        "cell 0 must be blue, as the puzzle gives it"
    );
    assert_eq!(
        mistake(&|answer| answer.edges[0].2 = EdgeState::Border),
        "the edge between cells 0 and 1 must stay open, as the puzzle gives it"
    );
    assert_eq!(
        mistake(&|answer| answer.edges[3].2 = EdgeState::Open),
        "the edge between cells 1 and 4 must be a border, as the puzzle gives it"
    );
    assert_eq!(
        mistake(&|answer| answer.colors[5].1 = Color::Blue),
        "cells 2 and 5 share a side and are both blue"
    );
    assert_eq!(
        mistake(&|answer| answer.edges[6].2 = EdgeState::Border),
        "the region containing cell 2 has 2 cells, but every region needs 3 cells"
    );
    assert_eq!(
        mistake(&|answer| {
            answer.colors.pop();
        }),
        "cell 5 has no color"
    );
    assert_eq!(
        mistake(&|answer| {
            answer.edges.remove(2);
        }),
        "the edge between cells 1 and 2 is neither open nor a border"
    );
    assert_eq!(
        mistake(&|answer| answer.colors.push((6, Color::Blue))),
        "cell 6 is not a cell of this puzzle"
    );
    assert_eq!(
        mistake(&|answer| answer.colors.push((5, Color::Yellow))),
        "cell 5 is colored more than once"
    );
    assert_eq!(
        mistake(&|answer| answer.edges.push((0, 4, EdgeState::Open))),
        "cells 0 and 4 do not share an edge of this puzzle"
    );
    assert_eq!(
        mistake(&|answer| answer.edges.push((4, 5, EdgeState::Open))),
        "the edge between cells 4 and 5 is listed more than once"
    );
}

#[test]
fn colors_and_edges_are_answer_variables_without_any_rule() {
    let free = rules(NO_RULES);

    // One cell and no clue: either color will do.
    let cell = grid(1, 1, &json!([]), &json!([]), &json!([]), &free);
    let analysis = analyze(&cell, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_ne!(analysis.solutions[0].colors, analysis.solutions[1].colors);

    let clued = grid(1, 1, &json!([]), &json!([[0, "yellow"]]), &json!([]), &free);
    assert_eq!(status(&clued), Status::Unique);

    // Two cells with both colors given still leave their shared edge open or
    // bordered, and the two answers differ in nothing else.
    let colors = json!([[0, "blue"], [1, "blue"]]);
    let pair = grid(2, 1, &json!([]), &colors, &json!([]), &free);
    let analysis = analyze(&pair, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_eq!(analysis.solutions[0].colors, analysis.solutions[1].colors);
    assert_ne!(analysis.solutions[0].edges, analysis.solutions[1].edges);

    for state in ["open", "border"] {
        let settled = grid(2, 1, &json!([]), &colors, &json!([[0, 1, state]]), &free);
        assert_eq!(status(&settled), Status::Unique);
    }
}

#[test]
fn a_search_that_cannot_finish_is_inconclusive() {
    let analysis = analyze(&mutilated_board(), 10_000);
    assert_eq!(analysis.status, Status::Inconclusive);
    assert_eq!(analysis.solutions.len(), 0);
}

#[test]
fn a_limit_reached_while_looking_for_a_second_answer_proves_nothing() {
    // The only division is into the two rows, and ruling out the others takes
    // the search a few more steps after it has found that one.
    let puzzle = grid(
        3,
        2,
        &json!([]),
        &json!([[0, "blue"]]),
        &json!([[1, 2, "open"], [4, 5, "open"]]),
        &json!({ "alternate": true, "regionSize": 3 }),
    );
    let complete = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(complete.status, Status::Unique);

    // Raising the budget one node at a time passes through three stages in
    // order, and never reports a result the full search contradicts.
    let mut stages = Vec::new();
    for node_limit in 0..=64 {
        let analysis = analyze(&puzzle, node_limit);
        let stage = (analysis.status, analysis.solutions.len());
        if stage.1 == 1 {
            assert_eq!(analysis.solutions, complete.solutions);
        }
        if stages.last() != Some(&stage) {
            stages.push(stage);
        }
    }
    assert_eq!(
        stages,
        [
            (Status::Inconclusive, 0),
            (Status::Inconclusive, 1),
            (Status::Unique, 1),
        ]
    );
}

#[test]
fn large_boards_are_settled_when_the_answer_is_plain() {
    let empty = json!([]);
    let sized = |size: u8| json!({ "alternate": false, "regionSize": size });

    // Sixty-four cells do not divide into threes.
    let threes = grid(8, 8, &empty, &empty, &empty, &sized(3));
    assert_eq!(status(&threes), Status::None);

    // Fours can be laid out in many ways, and two are found at once.
    let fours = grid(8, 8, &empty, &empty, &empty, &sized(4));
    assert_eq!(analyze(&fours, 1_000).status, Status::Multiple);

    let free = grid(8, 8, &empty, &empty, &empty, &rules(NO_RULES));
    assert_eq!(analyze(&free, 1_000).status, Status::Multiple);

    // One region of everything, with one clue to settle the colors.
    let whole = json!({ "alternate": true, "regionSize": 64 });
    let clue = json!([[63, "yellow"]]);
    let single = grid(8, 8, &empty, &clue, &empty, &whole);
    let analysis = analyze(&single, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(region_of(&analysis.solutions[0], 0).len(), 64);
    assert_eq!(analysis.solutions[0].colors[0], (0, Color::Yellow));

    // A border clue cannot lie inside that one region.
    let split = grid(8, 8, &empty, &clue, &json!([[55, 63, "border"]]), &whole);
    assert_eq!(status(&split), Status::None);
}
