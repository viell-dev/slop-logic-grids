//! Version 8 puzzles: clues that count the cells of one color in a row, in a
//! column, or along a path.
//!
//! Most of these tests enumerate the answers independently. On tiny boards
//! `common::confirm` tries every coloring and every way of drawing the
//! borders and judges each one from the puzzle document. On boards of up to
//! twenty cells [`Judge`] tries every coloring with a second reading of the
//! document that shares nothing with the first. Neither uses the engine's
//! checker or solver to decide what an answer is, and both hold the checker
//! and the solver to the count. On the largest boards, where no enumeration
//! finishes, the number of answers is known from the way the puzzle is built
//! and each answer found is judged from the document with
//! `common::colors_hold`.
//!
//! Cells are named here as they are on the board: a column letter and a row
//! number, so that A1 is cell 0 and, on a board three cells wide, C2 is
//! cell 5.
//!
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use common::{analyze, answer_of, colors_hold, confirm, puzzle};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    Analysis, Answer, AnswerMode, CellId, Color, CountDisplay, CountTarget, DEFAULT_NODE_LIMIT,
    MAX_COUNT, MAX_COUNTS, MIN_PATH_CELLS, Puzzle, Status, check, solve,
};
use serde_json::{Value, json};

/// A count clue on a row, with its number at the start.
fn row(index: u8, color: &str, count: u8) -> Value {
    json!({
        "color": color,
        "count": count,
        "target": { "kind": "row", "index": index },
        "display": "start",
    })
}

/// A count clue on a column, with its number at the start.
fn column(index: u8, color: &str, count: u8) -> Value {
    json!({
        "color": color,
        "count": count,
        "target": { "kind": "column", "index": index },
        "display": "start",
    })
}

/// A count clue on a path, drawn solid.
fn path(cells: &[u8], color: &str, count: u8) -> Value {
    json!({
        "color": color,
        "count": count,
        "target": { "kind": "path", "cells": cells },
        "display": "solid",
    })
}

/// The parts of a puzzle that vary between these tests. The rest is a board
/// without holes, clues, or rules, answered with colors alone.
#[derive(Clone)]
struct Parts {
    width: u8,
    height: u8,
    holes: Value,
    mode: &'static str,
    colors: Value,
    edges: Value,
    relations: Value,
    areas: Value,
    differences: Value,
    shapes: Value,
    counts: Vec<Value>,
    alternate: bool,
    region_size: Option<u8>,
    region_shape: Value,
    runs: Value,
}

impl Parts {
    fn new(width: u8, height: u8) -> Self {
        Self {
            width,
            height,
            holes: json!([]),
            mode: "colors",
            colors: json!([]),
            edges: json!([]),
            relations: json!([]),
            areas: json!([]),
            differences: json!([]),
            shapes: json!([]),
            counts: Vec::new(),
            alternate: false,
            region_size: None,
            region_shape: Value::Null,
            runs: Value::Null,
        }
    }

    /// The same puzzle with these count clues instead of its own.
    fn counted(&self, counts: &[Value]) -> Self {
        Self {
            counts: counts.to_vec(),
            ..self.clone()
        }
    }

    /// The same puzzle without the count clue at `index`.
    fn without_count(&self, index: usize) -> Self {
        let mut parts = self.clone();
        parts.counts.remove(index);
        parts
    }

    /// The same puzzle with the count clue at `index` replaced.
    fn with_count(&self, index: usize, clue: Value) -> Self {
        let mut parts = self.clone();
        parts.counts[index] = clue;
        parts
    }

    /// The same puzzle with these relations instead of its own.
    fn related(&self, relations: Value) -> Self {
        Self {
            relations,
            ..self.clone()
        }
    }

    /// The same puzzle with these fixed colors instead of its own.
    fn colored(&self, colors: Value) -> Self {
        Self {
            colors,
            ..self.clone()
        }
    }

    /// The same puzzle with the alternating rule.
    fn alternating(&self) -> Self {
        Self {
            alternate: true,
            ..self.clone()
        }
    }

    /// The same puzzle answered with colors and borders.
    fn both(&self) -> Self {
        Self {
            mode: "both",
            ..self.clone()
        }
    }

    fn document(&self) -> Value {
        json!({
            "version": 8,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "answerMode": self.mode,
            "colors": self.colors,
            "edges": self.edges,
            "relations": self.relations,
            "areas": self.areas,
            "differences": self.differences,
            "shapes": self.shapes,
            "counts": self.counts,
            "rules": {
                "alternate": self.alternate,
                "regionSize": self.region_size,
                "regionShape": self.region_shape,
                "runs": self.runs,
            },
        })
    }

    fn puzzle(&self) -> Puzzle {
        puzzle(&self.document())
    }
}

/// The colorings of a tiny puzzle, counted without the engine, after holding
/// the checker and the solver to the count.
fn colorings(parts: &Parts) -> Vec<u64> {
    confirm(&parts.document()).colorings
}

/// The cells of a board as a set, one bit per cell ID.
fn set(cells: &[u8]) -> u64 {
    cells.iter().fold(0, |set, &cell| set | 1 << cell)
}

/// The yellow cells of an answer, one bit per cell ID.
fn yellow_of(answer: &Answer) -> u64 {
    let yellow = answer
        .colors
        .iter()
        .filter(|&&(_, color)| color == Color::Yellow);
    yellow.fold(0, |yellow, &(cell, _)| yellow | 1 << cell)
}

/// A path through every cell of a board in the order a plow takes: along the
/// first row, back along the second, and so on.
fn snake(width: u8, height: u8) -> Vec<u8> {
    (0..height)
        .flat_map(|y| {
            (0..width).map(move |x| {
                let x = if y % 2 == 0 { x } else { width - 1 - x };
                y * width + x
            })
        })
        .collect()
}

/// The #17 example: three by two with A1 blue, one blue in row 1, one blue on
/// the path A2 → B2 → B1 → C1 → C2, and B1 and B2 of different colors.
fn one_crossing() -> Parts {
    Parts::new(3, 2)
        .colored(json!([[0, "blue"]]))
        .related(json!([[1, 4, "different"]]))
        .counted(&[row(0, "blue", 1), path(&[3, 4, 1, 2, 5], "blue", 1)])
}

/// Three by three without B2: one blue in column B and in row 1, two blue on
/// A1 → B1 → C1 → C2, three yellow on C1 → C2 → C3 → B3 → A3 → A2, and A1 and
/// B1 of the same color.
fn around_the_bend() -> Parts {
    let mut parts = Parts::new(3, 3).related(json!([[0, 1, "same"]])).counted(&[
        column(1, "blue", 1),
        row(0, "blue", 1),
        path(&[0, 1, 2, 5], "blue", 2),
        path(&[2, 5, 8, 7, 6, 3], "yellow", 3),
    ]);
    parts.holes = json!([4]);
    parts
}

#[test]
fn the_one_crossing_example_has_the_counts_of_the_issue() {
    let example = one_crossing();
    // Only A1 and B2 are blue.
    assert_eq!(colorings(&example), [set(&[1, 2, 3, 5])]);

    // Without each of the four clues in turn.
    assert_eq!(colorings(&example.colored(json!([]))).len(), 2);
    assert_eq!(colorings(&example.without_count(0)).len(), 2);
    assert_eq!(colorings(&example.without_count(1)).len(), 4);
    assert_eq!(colorings(&example.related(json!([]))).len(), 3);

    // With every number the path can be given.
    for (count, expected) in (0..).zip([0, 1, 2, 1, 0, 0]) {
        let changed = example.with_count(1, path(&[3, 4, 1, 2, 5], "blue", count));
        assert_eq!(colorings(&changed).len(), expected, "{count} blue");
    }

    // Stopping the path at C1 frees C2.
    let stopped = example.with_count(1, path(&[3, 4, 1, 2], "blue", 1));
    assert_eq!(colorings(&stopped).len(), 2);
}

#[test]
fn drawing_a_count_differently_leaves_the_answers_alone() {
    let example = one_crossing();
    let answers = colorings(&example);
    let analysis = analyze(&example.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);

    let mut at_the_end = row(0, "blue", 1);
    at_the_end["display"] = json!("end");
    let mut dashed = path(&[3, 4, 1, 2, 5], "blue", 1);
    dashed["display"] = json!("dashed");
    let reversed = path(&[5, 2, 1, 4, 3], "blue", 1);
    let changes = [
        example.with_count(0, at_the_end),
        example.with_count(1, dashed),
        example.with_count(1, reversed),
        // The clues in the other order.
        example.counted(&[example.counts[1].clone(), example.counts[0].clone()]),
        // The same count asked of yellow: four of the five cells.
        example.with_count(1, path(&[3, 4, 1, 2, 5], "yellow", 4)),
    ];
    for changed in changes {
        assert_eq!(colorings(&changed), answers, "{}", changed.document());
        assert_eq!(
            analyze(&changed.puzzle(), DEFAULT_NODE_LIMIT),
            analysis,
            "{}",
            changed.document()
        );
    }
}

#[test]
fn the_around_the_bend_example_has_the_counts_of_the_issue() {
    let example = around_the_bend();
    // Only C1, C2 and B3 are blue.
    assert_eq!(colorings(&example), [set(&[0, 1, 3, 6, 8])]);

    // Without each of the five clues in turn.
    for (index, expected) in [4, 2, 4, 8].into_iter().enumerate() {
        let fewer = example.without_count(index);
        assert_eq!(colorings(&fewer).len(), expected, "without clue {index}");
    }
    assert_eq!(colorings(&example.related(json!([]))).len(), 7);

    // With every number the long path can be given.
    for (count, expected) in (0..).zip([1, 3, 3, 1, 0, 0, 0]) {
        let changed = example.with_count(3, path(&[2, 5, 8, 7, 6, 3], "yellow", count));
        assert_eq!(colorings(&changed).len(), expected, "{count} yellow");
    }

    // Both paths use the side between C1 and C2, where both cells are blue.
    let split = example.related(json!([[0, 1, "same"], [2, 5, "different"]]));
    assert_eq!(colorings(&split).len(), 0);
}

#[test]
fn zero_all_and_too_many_are_counted_as_they_are_written() {
    let line = Parts::new(3, 1);
    let cells = [0, 1, 2];
    for target in [
        |color, count| row(0, color, count),
        |color, count| path(&[0, 1, 2], color, count),
        |color, count| path(&[2, 1, 0], color, count),
    ] {
        assert_eq!(
            colorings(&line.counted(&[target("blue", 0)])),
            [set(&cells)]
        );
        assert_eq!(colorings(&line.counted(&[target("blue", 3)])), [0]);
        assert_eq!(colorings(&line.counted(&[target("yellow", 0)])), [0]);
        assert_eq!(
            colorings(&line.counted(&[target("yellow", 3)])),
            [set(&cells)]
        );
        assert_eq!(colorings(&line.counted(&[target("blue", 1)])).len(), 3);
        assert_eq!(colorings(&line.counted(&[target("yellow", 1)])).len(), 3);
        // A number above the cells is still a clue, and no coloring meets it.
        for count in [4, MAX_COUNT] {
            for color in ["blue", "yellow"] {
                let over = line.counted(&[target(color, count)]);
                assert_eq!(colorings(&over).len(), 0, "{count} {color}");
                assert_eq!(solve(&over.puzzle(), 1).status, Status::None);
            }
        }
    }
    // A column of the same board has one cell.
    assert_eq!(colorings(&line.counted(&[column(1, "blue", 1)])).len(), 4);
    assert_eq!(colorings(&line.counted(&[column(1, "blue", 2)])).len(), 0);
}

#[test]
fn repeated_clues_add_no_answers_and_conflicting_ones_leave_none() {
    let line = Parts::new(3, 1);
    let one = colorings(&line.counted(&[row(0, "blue", 1)]));
    assert_eq!(one.len(), 3);

    // The same clue again, as a row, as a path either way, and as its
    // complement.
    let repeated = line.counted(&[
        row(0, "blue", 1),
        row(0, "blue", 1),
        path(&[0, 1, 2], "blue", 1),
        path(&[2, 1, 0], "blue", 1),
        row(0, "yellow", 2),
    ]);
    assert_eq!(colorings(&repeated), one);
    let analysis = analyze(&repeated.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);

    // Two totals for the same cells, however each is written.
    for second in [
        row(0, "blue", 2),
        row(0, "yellow", 1),
        path(&[2, 1, 0], "blue", 0),
    ] {
        let conflicting = line.counted(&[row(0, "blue", 1), second]);
        assert_eq!(colorings(&conflicting).len(), 0);
        assert_eq!(solve(&conflicting.puzzle(), 1).status, Status::None);
    }

    // A part cannot hold more than the whole, nor leave the rest too much.
    let more = line.counted(&[row(0, "blue", 1), path(&[0, 1], "blue", 2)]);
    assert_eq!(colorings(&more).len(), 0);
    assert_eq!(solve(&more.puzzle(), 1).status, Status::None);
    let rest = line.counted(&[row(0, "blue", 3), path(&[0, 1], "blue", 1)]);
    assert_eq!(colorings(&rest).len(), 0);
    assert_eq!(solve(&rest.puzzle(), 1).status, Status::None);
    // A part that agrees with the whole settles the rest.
    let agreed = line.counted(&[row(0, "blue", 2), path(&[0, 1], "blue", 1)]);
    assert_eq!(colorings(&agreed), [set(&[0]), set(&[1])]);
}

#[test]
fn holes_are_never_counted() {
    // Three by three with the middle column cut out except its top cell.
    let mut board = Parts::new(3, 3);
    board.holes = json!([4, 7]);

    // Row 2 has two cells, and column B has one.
    assert_eq!(colorings(&board.counted(&[row(1, "blue", 2)])).len(), 32);
    assert_eq!(colorings(&board.counted(&[row(1, "blue", 3)])).len(), 0);
    assert_eq!(colorings(&board.counted(&[row(1, "yellow", 0)])).len(), 32);
    assert_eq!(colorings(&board.counted(&[column(1, "blue", 1)])).len(), 64);
    assert_eq!(colorings(&board.counted(&[column(1, "blue", 2)])).len(), 0);

    // A line of holes counts nothing, and cannot hold a cell of any color.
    let mut cut = Parts::new(3, 2);
    cut.holes = json!([1, 4]);
    for color in ["blue", "yellow"] {
        assert_eq!(colorings(&cut.counted(&[column(1, color, 0)])).len(), 16);
        let one = cut.counted(&[column(1, color, 1)]);
        assert_eq!(colorings(&one).len(), 0);
        assert_eq!(solve(&one.puzzle(), 1).status, Status::None);
    }
    // A path goes around the holes and never through them.
    let around = cut.counted(&[path(&[0, 3], "blue", 1), path(&[5, 2], "yellow", 2)]);
    assert_eq!(colorings(&around), [set(&[2, 3, 5]), set(&[0, 2, 5])]);
}

#[test]
fn counts_follow_fixed_colors_relations_and_alternation() {
    let board = Parts::new(3, 2);

    // Fixed colors use up a count or leave it too little room.
    let fixed = board
        .colored(json!([[0, "blue"], [1, "blue"]]))
        .counted(&[row(0, "blue", 2)]);
    assert_eq!(colorings(&fixed).len(), 8);
    assert_eq!(colorings(&fixed.with_count(0, row(0, "blue", 1))).len(), 0);
    assert_eq!(
        colorings(&fixed.with_count(0, row(0, "yellow", 2))).len(),
        0
    );

    // Cells tied to be the same count together: two or none.
    let tied = board.related(json!([[0, 1, "same"]]));
    assert_eq!(colorings(&tied.counted(&[row(0, "blue", 1)])).len(), 8);
    assert_eq!(colorings(&tied.counted(&[row(0, "blue", 2)])).len(), 8);
    assert_eq!(
        colorings(&tied.counted(&[path(&[0, 1], "blue", 1)])).len(),
        0
    );
    // Cells tied to differ always count one between them.
    let opposed = board.related(json!([[0, 1, "different"]]));
    assert_eq!(
        colorings(&opposed.counted(&[path(&[0, 1], "blue", 1)])).len(),
        32
    );
    assert_eq!(
        colorings(&opposed.counted(&[path(&[0, 1], "blue", 2)])).len(),
        0
    );
    assert_eq!(colorings(&opposed.counted(&[row(0, "blue", 3)])).len(), 0);
    // A chain of ties reaches cells the path does not name.
    let chained = board
        .related(json!([[0, 1, "same"], [1, 4, "different"], [4, 5, "same"]]))
        .counted(&[path(&[0, 3], "blue", 2), path(&[4, 5, 2], "yellow", 2)]);
    assert_eq!(colorings(&chained), [set(&[4, 5])]);

    // The alternating rule leaves two colorings, and a count picks one.
    let alternating = board.alternating();
    assert_eq!(colorings(&alternating).len(), 2);
    assert_eq!(
        colorings(&alternating.counted(&[row(0, "blue", 2)])),
        [set(&[1, 3, 5])]
    );
    assert_eq!(
        colorings(&alternating.counted(&[row(0, "blue", 1)])),
        [set(&[0, 2, 4])]
    );
    assert_eq!(
        colorings(&alternating.counted(&[row(0, "blue", 3)])).len(),
        0
    );
    // A path of even length holds half of each color either way.
    let even = alternating.counted(&[path(&[0, 1, 4, 3], "blue", 2)]);
    assert_eq!(colorings(&even).len(), 2);
    let uneven = alternating.counted(&[path(&[0, 1, 4, 3], "blue", 1)]);
    assert_eq!(colorings(&uneven).len(), 0);
    assert_eq!(solve(&uneven.puzzle(), 1).status, Status::None);
}

#[test]
fn counts_and_runs_read_the_same_cells() {
    let mut board = Parts::new(4, 3);
    // Row 1 has a run of two and row 3 two single cells, in blue ink.
    board.runs = json!({
        "ink": "blue",
        "rows": [[2], null, [1, 1]],
        "columns": [null, null, null, null],
    });
    assert_eq!(colorings(&board).len(), 3 * 16 * 3);

    // A count picks among the layouts of a line and of the lines it crosses.
    let counted = board.counted(&[column(0, "blue", 3), column(3, "yellow", 2)]);
    assert_eq!(colorings(&counted).len(), 8);
    let settled = board.counted(&[
        column(0, "blue", 3),
        column(3, "yellow", 2),
        path(&[5, 6, 10], "blue", 3),
    ]);
    assert_eq!(colorings(&settled), [set(&[2, 3, 9, 11])]);

    // A count of the ink a clue already fixes agrees or contradicts.
    assert_eq!(
        colorings(&board.counted(&[row(0, "blue", 2)])).len(),
        3 * 16 * 3
    );
    let wrong = board.counted(&[row(0, "blue", 3)]);
    assert_eq!(colorings(&wrong).len(), 0);
    assert_eq!(solve(&wrong.puzzle(), 1).status, Status::None);

    // Yellow ink with a blue count on the same line.
    let mut yellow = Parts::new(3, 2);
    yellow.runs = json!({ "ink": "yellow", "rows": [[1], null], "columns": [null, null, null] });
    assert_eq!(
        colorings(&yellow.counted(&[row(0, "blue", 2)])).len(),
        3 * 8
    );
    assert_eq!(colorings(&yellow.counted(&[row(0, "blue", 1)])).len(), 0);
}

#[test]
fn counts_stand_beside_every_border_rule() {
    let tee = json!({ "cells": [[0, 0], [1, 0], [2, 0], [1, 1]], "transformations": "rotations" });
    let corner = json!({ "cells": [[0, 0], [0, 1], [1, 1]], "transformations": "rotations" });
    // Three by two with two blue in row 1 and one yellow down the middle.
    let board = Parts::new(3, 2)
        .both()
        .counted(&[row(0, "blue", 2), path(&[1, 4], "yellow", 1)]);
    let colors = confirm(
        &Parts {
            mode: "colors",
            ..board.clone()
        }
        .document(),
    )
    .colorings
    .len();
    assert_eq!(colors, 12);

    let mut sized = board.clone();
    sized.region_size = Some(3);
    let mut shaped = board.clone();
    shaped.region_shape = corner;
    let mut fixed = board.clone();
    fixed.edges = json!([[0, 1, "open"], [1, 2, "border"], [1, 4, "border"]]);
    let mut marked = board.clone();
    marked.areas = json!([[0, 2], [5, 4]]);
    let mut compared = board.clone();
    compared.differences = json!([[0, 1, 4], [4, 5, 0]]);
    let mut drawn = board.clone();
    drawn.shapes = json!([[1, tee]]);
    for (name, parts) in [
        ("region size", sized),
        ("region shape", shaped),
        ("edge clues", fixed),
        ("area clues", marked),
        ("difference clues", compared),
        ("shape clues", drawn),
    ] {
        let counted = confirm(&parts.document());
        // The borders never change the colorings, nor the colorings the
        // borders.
        assert_eq!(counted.colorings.len(), colors, "{name}");
        assert!(!counted.divisions.is_empty(), "{name}");
        assert_eq!(
            counted.answers(),
            colors * counted.divisions.len(),
            "{name}"
        );
    }

    // A path that crosses fixed sides, a relation, and a difference says
    // nothing about those sides.
    let mut crossed = Parts::new(3, 2)
        .both()
        .related(json!([[1, 2, "same"]]))
        .counted(&[path(&[0, 1, 2, 5, 4], "blue", 5)]);
    crossed.edges = json!([[0, 1, "border"], [2, 5, "open"]]);
    crossed.differences = json!([[1, 2, 1]]);
    let counted = confirm(&crossed.document());
    assert_eq!(counted.colorings.len(), 2);
    let mut uncounted = crossed.counted(&[]);
    uncounted.colors = json!([
        [0, "blue"],
        [1, "blue"],
        [2, "blue"],
        [4, "blue"],
        [5, "blue"]
    ]);
    assert_eq!(confirm(&uncounted.document()).divisions, counted.divisions);
}

#[test]
fn one_coloring_with_two_partitions_has_two_answers() {
    // Every cell blue, and A1 alone in its region: B1 and C1 are together or
    // apart.
    let mut board = Parts::new(3, 1).both().counted(&[row(0, "blue", 3)]);
    board.areas = json!([[0, 1]]);
    let counted = confirm(&board.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (1, 2));

    let analysis = analyze(&board.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let [first, second] = analysis.solutions.as_slice() else {
        panic!("two answers: {analysis:?}");
    };
    assert_eq!(first.colors, second.colors);
    assert_ne!(first.edges, second.edges);

    // Fixing the last side leaves one answer, and an impossible count none,
    // however many ways the borders could be drawn.
    board.edges = json!([[1, 2, "open"]]);
    assert_eq!(confirm(&board.document()).answers(), 1);
    let none = board.with_count(0, row(0, "blue", 4));
    assert_eq!(confirm(&none.document()).answers(), 0);

    // Two colorings with one partition are two answers as well.
    let two = board.with_count(0, path(&[0, 1], "blue", 1));
    let counted = confirm(&two.colored(json!([[2, "blue"]])).document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (2, 1));
}

/// The message for an answer to `parts` that colors the cells of `yellow`
/// yellow and the others blue.
fn verdict(parts: &Parts, yellow: &[u8]) -> Result<(), String> {
    let puzzle = parts.puzzle();
    check(&puzzle, &answer_of(&puzzle, set(yellow), 0))
}

#[test]
fn the_checker_names_the_clue_and_what_it_found() {
    let example = one_crossing();
    assert_eq!(verdict(&example, &[1, 2, 3, 5]), Ok(()));
    assert_eq!(
        verdict(&example, &[1, 2, 3, 4, 5]),
        Err("cells 1 and 4 must have different colors, as the puzzle gives it".to_owned())
    );
    let free = example.related(json!([]));
    assert_eq!(
        verdict(&free, &[2, 3, 5]),
        Err("Row 1 has 2 blue cells out of 3. Count #1 calls for 1.".to_owned())
    );
    assert_eq!(
        verdict(&free, &[1, 2, 5]),
        Err("The path from A2 to C2 has 2 blue cells out of 5. Count #2 calls for 1.".to_owned())
    );
    assert_eq!(
        verdict(&free, &[1, 2, 3, 4, 5]),
        Err("The path from A2 to C2 has 0 blue cells out of 5. Count #2 calls for 1.".to_owned())
    );

    // Each clue is judged on its own, in the order of the document.
    let mut cut = Parts::new(3, 2).counted(&[
        column(1, "yellow", 1),
        row(1, "yellow", 2),
        column(2, "blue", 3),
        path(&[5, 2], "yellow", 0),
    ]);
    cut.holes = json!([4]);
    assert_eq!(
        verdict(&cut, &[]),
        Err("Column B has 0 yellow cells out of 1. Count #1 calls for 1.".to_owned())
    );
    assert_eq!(
        verdict(&cut, &[1, 3]),
        Err("Row 2 has 1 yellow cell out of 2. Count #2 calls for 2.".to_owned())
    );
    assert_eq!(
        verdict(&cut, &[1, 3, 5]),
        Err("Column C has 1 blue cell out of 2. Count #3 calls for 3.".to_owned())
    );
    let fewer = cut.without_count(2);
    assert_eq!(
        verdict(&fewer, &[1, 3, 5]),
        Err("The path from C2 to C1 has 1 yellow cell out of 2. Count #3 calls for 0.".to_owned())
    );

    // Count clues come after the run clues and before the borders.
    let mut ordered = Parts::new(2, 1).both().counted(&[row(0, "blue", 2)]);
    ordered.runs = json!({ "ink": "blue", "rows": [[2]], "columns": [null, null] });
    ordered.region_size = Some(2);
    let puzzle = ordered.puzzle();
    assert_eq!(
        check(&puzzle, &answer_of(&puzzle, 0b10, 1)),
        Err("Row 1 has runs of 1. The clue calls for 2.".to_owned())
    );
    ordered.runs = Value::Null;
    let puzzle = ordered.puzzle();
    assert_eq!(
        check(&puzzle, &answer_of(&puzzle, 0b10, 1)),
        Err("Row 1 has 1 blue cell out of 2. Count #1 calls for 2.".to_owned())
    );
    assert_eq!(
        check(&puzzle, &answer_of(&puzzle, 0, 1)),
        Err("the region containing cell 0 has 1 cell, but every region needs 2 cells".to_owned())
    );

    // A host gets the same message.
    let request = json!({
        "op": "check",
        "puzzle": free.document(),
        "answer": answer_of(&free.puzzle(), set(&[2, 3, 5]), 0).to_value(),
    });
    let response: Value =
        serde_json::from_slice(&respond(request.to_string().as_bytes())).expect("JSON");
    assert_eq!(
        response,
        json!({
            "status": "invalid",
            "message": "Row 1 has 2 blue cells out of 3. Count #1 calls for 1.",
        })
    );
}

fn decode_error(document: &Value) -> String {
    Puzzle::from_value(document)
        .expect_err("the document is invalid")
        .to_string()
}

/// The error for the one crossing example with one value replaced.
fn changed_error(pointer: &str, value: Value) -> String {
    let mut document = one_crossing().document();
    *document
        .pointer_mut(pointer)
        .expect("the test names a place in the document") = value;
    decode_error(&document)
}

#[test]
fn a_decoded_puzzle_keeps_its_count_clues_as_written() {
    let mut dashed = path(&[5, 2, 1, 4, 3], "yellow", 0);
    dashed["display"] = json!("dashed");
    let mut at_the_end = column(2, "blue", MAX_COUNT);
    at_the_end["display"] = json!("end");
    let parts = one_crossing().counted(&[
        dashed,
        at_the_end,
        row(1, "blue", 1),
        path(&[0, 1], "blue", 1),
        row(1, "blue", 1),
    ]);
    let puzzle = parts.puzzle();
    let read: Vec<_> = puzzle
        .counts()
        .iter()
        .map(|clue| {
            (
                clue.color(),
                clue.count(),
                clue.target().clone(),
                clue.display(),
            )
        })
        .collect();
    assert_eq!(
        read,
        [
            (
                Color::Yellow,
                0,
                CountTarget::Path(vec![5, 2, 1, 4, 3]),
                CountDisplay::Dashed
            ),
            (
                Color::Blue,
                MAX_COUNT,
                CountTarget::Column(2),
                CountDisplay::End
            ),
            (Color::Blue, 1, CountTarget::Row(1), CountDisplay::Start),
            (
                Color::Blue,
                1,
                CountTarget::Path(vec![0, 1]),
                CountDisplay::Solid
            ),
            (Color::Blue, 1, CountTarget::Row(1), CountDisplay::Start),
        ]
    );
    assert_eq!(MIN_PATH_CELLS, 2);
    for display in [
        CountDisplay::Start,
        CountDisplay::End,
        CountDisplay::Solid,
        CountDisplay::Dashed,
    ] {
        assert!(["start", "end", "solid", "dashed"].contains(&display.name()));
    }

    // Numbers written with a zero fraction are whole numbers.
    let mut document = one_crossing().document();
    document["counts"][0]["count"] = json!(1.0);
    document["counts"][0]["target"]["index"] = json!(0.0);
    document["counts"][1]["target"]["cells"][0] = json!(3.0);
    assert_eq!(Puzzle::from_value(&document), Ok(one_crossing().puzzle()));

    // As many clues as a puzzle can have, all of them the same.
    let full = one_crossing().counted(&vec![row(0, "blue", 1); MAX_COUNTS]);
    assert_eq!(full.puzzle().counts().len(), MAX_COUNTS);
    assert_eq!(
        analyze(&full.puzzle(), DEFAULT_NODE_LIMIT).status,
        Status::Multiple
    );
    // A path through every cell of the largest board.
    let longest = Parts::new(8, 8).counted(&[path(&snake(8, 8), "blue", MAX_COUNT)]);
    assert_eq!(
        longest.puzzle().counts()[0].target(),
        &CountTarget::Path(snake(8, 8))
    );
}

#[test]
fn the_version_decides_whether_a_puzzle_has_count_clues() {
    // A version 8 document without count clues is the version 7 puzzle.
    let empty = one_crossing().counted(&[]);
    let mut older = empty.document();
    older["version"] = json!(7);
    older
        .as_object_mut()
        .expect("a document is an object")
        .remove("counts");
    assert_eq!(puzzle(&older), empty.puzzle());
    assert_eq!(puzzle(&older).counts(), []);

    // No earlier version has the field, even empty. Each names the first
    // field it does not know.
    let document = one_crossing().document();
    for version in 1..=7 {
        for counts in [json!([]), document["counts"].clone()] {
            let mut document = document.clone();
            document["version"] = json!(version);
            document["counts"] = counts;
            let error = decode_error(&document);
            assert!(error.starts_with("puzzle: unknown field "), "{error}");
            if version == 7 {
                assert_eq!(error, "puzzle: unknown field \"counts\"");
            }
        }
    }
    // Version 8 requires it, and no later version is known.
    let mut newer = older.clone();
    newer["version"] = json!(8);
    assert_eq!(decode_error(&newer), "puzzle: missing field \"counts\"");
    assert_eq!(
        changed_error("/version", json!(11)),
        "puzzle.version: unsupported puzzle version 11; this engine reads versions 1, 2, 3, 4, \
         5, 6, 7, 8, 9, and 10"
    );

    // Answers with borders alone have no cells for a clue to count.
    let mut borders = Parts::new(3, 2);
    borders.mode = "borders";
    assert_eq!(borders.puzzle().answer_mode(), AnswerMode::Borders);
    for counts in [vec![row(0, "blue", 0)], vec![path(&[0, 1], "blue", 0); 2]] {
        let found = counts.len();
        assert_eq!(
            decode_error(&borders.counted(&counts).document()),
            format!(
                "puzzle.counts: expected no count clues because answerMode is \"borders\", found \
                 {found}"
            )
        );
    }
}

#[test]
fn count_clue_errors_name_the_place_and_the_problem() {
    let error = |counts: Value| changed_error("/counts", counts);
    assert_eq!(
        error(json!({})),
        "puzzle.counts: expected an array, found an object"
    );
    assert_eq!(
        error(Value::Null),
        "puzzle.counts: expected an array, found null"
    );
    assert_eq!(
        error(json!(vec![row(0, "blue", 1); MAX_COUNTS + 1])),
        "puzzle.counts: a puzzle has at most 64 count clues, found 65"
    );
    assert_eq!(
        error(json!([row(0, "blue", 1), ["blue", 1, 0, "start"]])),
        "puzzle.counts[1]: expected an object, found an array"
    );

    let entry = |pointer: &str, value: Value| changed_error(&format!("/counts/1{pointer}"), value);
    for name in ["color", "count", "target", "display"] {
        let mut document = one_crossing().document();
        let clue = document["counts"][1].as_object_mut().expect("an object");
        clue.remove(name);
        assert_eq!(
            decode_error(&document),
            format!("puzzle.counts[1]: missing field {name:?}")
        );
    }
    let mut noted = path(&[0, 1], "blue", 1);
    noted["note"] = json!("extra");
    assert_eq!(entry("", noted), "puzzle.counts[1]: unknown field \"note\"");
    assert_eq!(
        entry("/color", json!("green")),
        "puzzle.counts[1].color: expected \"blue\" or \"yellow\", found \"green\""
    );
    assert_eq!(
        entry("/color", json!(1)),
        "puzzle.counts[1].color: expected a string, found a number"
    );
    for (count, shown) in [
        (json!(65), "65"),
        (json!(-1), "-1"),
        (json!(1.5), "1.5"),
        (json!(1e30), "1e+30"),
    ] {
        assert_eq!(
            entry("/count", count),
            format!("puzzle.counts[1].count: expected a whole number from 0 to 64, found {shown}")
        );
    }
    assert_eq!(
        entry("/count", json!("1")),
        "puzzle.counts[1].count: expected a whole number, found a string"
    );
}

#[test]
fn count_target_errors_name_the_place_and_the_problem() {
    let entry = |pointer: &str, value: Value| changed_error(&format!("/counts/1{pointer}"), value);

    // The target says which cells, in one of three ways.
    assert_eq!(
        entry("/target", json!([3, 4])),
        "puzzle.counts[1].target: expected an object, found an array"
    );
    assert_eq!(
        entry("/target", json!({ "cells": [3, 4] })),
        "puzzle.counts[1].target: missing field \"kind\""
    );
    assert_eq!(
        entry("/target/kind", json!("diagonal")),
        "puzzle.counts[1].target.kind: expected \"row\", \"column\", or \"path\", found \
         \"diagonal\""
    );
    assert_eq!(
        entry(
            "/target",
            json!({ "kind": "row", "index": 0, "cells": [0, 1] })
        ),
        "puzzle.counts[1].target: unknown field \"cells\""
    );
    assert_eq!(
        entry(
            "/target",
            json!({ "kind": "path", "cells": [0, 1], "index": 0 })
        ),
        "puzzle.counts[1].target: unknown field \"index\""
    );
    assert_eq!(
        entry("/target", json!({ "kind": "column" })),
        "puzzle.counts[1].target: missing field \"index\""
    );
    assert_eq!(
        entry("/target", json!({ "kind": "path" })),
        "puzzle.counts[1].target: missing field \"cells\""
    );
    for (kind, index, problem) in [
        (
            "row",
            json!(2),
            "a row of the 3x2 grid, a whole number from 0 to 1, found 2",
        ),
        (
            "row",
            json!(-1),
            "a row of the 3x2 grid, a whole number from 0 to 1, found -1",
        ),
        (
            "column",
            json!(3),
            "a column of the 3x2 grid, a whole number from 0 to 2, found 3",
        ),
        (
            "column",
            json!(0.5),
            "a column of the 3x2 grid, a whole number from 0 to 2, found 0.5",
        ),
        (
            "column",
            json!("A"),
            "a column of the 3x2 grid, a whole number from 0 to 2, found \"A\"",
        ),
    ] {
        assert_eq!(
            entry("/target", json!({ "kind": kind, "index": index })),
            format!("puzzle.counts[1].target.index: expected {problem}")
        );
    }
}

#[test]
fn count_path_errors_name_the_place_and_the_problem() {
    let entry = |pointer: &str, value: Value| changed_error(&format!("/counts/1{pointer}"), value);

    // A path is a walk over different cells of the board.
    let cells = |cells: Value| entry("/target/cells", cells);
    assert_eq!(
        cells(json!(3)),
        "puzzle.counts[1].target.cells: expected an array, found a number"
    );
    for (short, found) in [(json!([]), 0), (json!([3]), 1)] {
        assert_eq!(
            cells(short),
            format!("puzzle.counts[1].target.cells: a path has from 2 to 64 cells, found {found}")
        );
    }
    let mut long = snake(3, 2);
    long.extend(snake(8, 8));
    assert_eq!(
        cells(json!(long[..65])),
        "puzzle.counts[1].target.cells: a path has from 2 to 64 cells, found 65"
    );
    assert_eq!(
        cells(json!([3, 4, 3])),
        "puzzle.counts[1].target.cells[2]: cell 3 is listed more than once"
    );
    assert_eq!(
        cells(json!([3, 4, 1, 0, 3, 4])),
        "puzzle.counts[1].target.cells[4]: cell 3 is listed more than once"
    );
    assert_eq!(
        cells(json!([3, 5])),
        "puzzle.counts[1].target.cells[1]: cells 3 and 5 do not share a side"
    );
    assert_eq!(
        cells(json!([0, 4])),
        "puzzle.counts[1].target.cells[1]: cells 0 and 4 do not share a side"
    );
    // The end of one row is not beside the start of the next.
    assert_eq!(
        cells(json!([1, 2, 3])),
        "puzzle.counts[1].target.cells[2]: cells 2 and 3 do not share a side"
    );
    assert_eq!(
        cells(json!([4, 5, 6])),
        "puzzle.counts[1].target.cells[2]: cell 6 is outside the 3x2 grid, whose cell IDs run \
         from 0 to 5"
    );
    assert_eq!(
        cells(json!([4, -1])),
        "puzzle.counts[1].target.cells[1]: expected a whole number from 0 to 9007199254740991, \
         found -1"
    );
    assert_eq!(
        cells(json!([4, "5"])),
        "puzzle.counts[1].target.cells[1]: expected a whole number, found a string"
    );
    let mut cut = one_crossing().document();
    cut["holes"] = json!([2]);
    assert_eq!(
        decode_error(&cut),
        "puzzle.counts[1].target.cells[3]: cell 2 is a hole"
    );
}

#[test]
fn count_display_errors_name_the_place_and_the_problem() {
    let entry = |pointer: &str, value: Value| changed_error(&format!("/counts/1{pointer}"), value);

    // A number stands at an end of its line, and a path is a stroke.
    for display in ["solid", "dashed", "middle"] {
        assert_eq!(
            changed_error("/counts/0/display", json!(display)),
            format!(
                "puzzle.counts[0].display: expected \"start\" or \"end\" for a row or column, \
                 found {display:?}"
            )
        );
    }
    for display in ["start", "end", "dotted"] {
        assert_eq!(
            entry("/display", json!(display)),
            format!(
                "puzzle.counts[1].display: expected \"solid\" or \"dashed\" for a path, found \
                 {display:?}"
            )
        );
    }
    assert_eq!(
        entry("/display", json!(true)),
        "puzzle.counts[1].display: expected a string, found a boolean"
    );
}

/// A second judge of colorings, for boards too large for `common::confirm`.
/// It reads the document itself and keeps every clue as sets of cells, so it
/// shares nothing with the first judge, the checker, or the solver. It knows
/// no run clues.
struct Judge {
    cells: u64,
    /// The cells fixed yellow and those fixed blue.
    fixed: (u64, u64),
    /// Two cells and whether they must have the same color.
    ties: Vec<(u64, u64, bool)>,
    /// The cells counted, whether yellow is counted, and the number.
    counts: Vec<(u64, bool, u32)>,
}

impl Judge {
    fn new(document: &Value) -> Self {
        let whole = |value: &Value| u8::try_from(value.as_u64().expect("a number")).expect("small");
        let list = |value: &Value| value.as_array().expect("a list").clone();
        let (width, height) = (whole(&document["width"]), whole(&document["height"]));
        assert!(document["rules"]["runs"].is_null(), "{document}");
        let holes = list(&document["holes"])
            .iter()
            .map(whole)
            .collect::<Vec<_>>();
        let cells = set(&(0..width * height)
            .filter(|cell| !holes.contains(cell))
            .collect::<Vec<_>>());

        let (mut yellow, mut blue) = (0, 0);
        for given in list(&document["colors"]) {
            if given[1] == "yellow" {
                yellow |= 1 << whole(&given[0]);
            } else {
                blue |= 1 << whole(&given[0]);
            }
        }
        let mut ties: Vec<(u64, u64, bool)> = list(&document["relations"])
            .iter()
            .map(|tie| (1 << whole(&tie[0]), 1 << whole(&tie[1]), tie[2] == "same"))
            .collect();
        if document["rules"]["alternate"] == true {
            for cell in 0..width * height {
                let beside = (cell % width + 1 < width).then_some(cell + 1);
                let below = (cell / width + 1 < height).then_some(cell + width);
                for other in beside.into_iter().chain(below) {
                    if cells >> cell & cells >> other & 1 == 1 {
                        ties.push((1 << cell, 1 << other, false));
                    }
                }
            }
        }
        let counts = list(&document["counts"])
            .iter()
            .map(|clue| {
                let target = &clue["target"];
                let counted = match target["kind"].as_str() {
                    Some("row") => (0..width).fold(0, |line, x| {
                        line | 1 << (whole(&target["index"]) * width + x)
                    }),
                    Some("column") => (0..height).fold(0, |line, y| {
                        line | 1 << (y * width + whole(&target["index"]))
                    }),
                    _ => set(&list(&target["cells"]).iter().map(whole).collect::<Vec<_>>()),
                };
                let count = u32::from(whole(&clue["count"]));
                (counted & cells, clue["color"] == "yellow", count)
            })
            .collect();
        Self {
            cells,
            fixed: (yellow, blue),
            ties,
            counts,
        }
    }

    fn holds(&self, yellow: u64) -> bool {
        yellow & !self.cells == 0
            && yellow & self.fixed.0 == self.fixed.0
            && yellow & self.fixed.1 == 0
            && self.ties.iter().all(|&(first, second, same)| {
                ((yellow & first == 0) == (yellow & second == 0)) == same
            })
            && self.counts.iter().all(|&(counted, of_yellow, count)| {
                let found = (yellow & counted).count_ones();
                count
                    == if of_yellow {
                        found
                    } else {
                        counted.count_ones() - found
                    }
            })
    }

    /// Every coloring that holds, as its set of yellow cells, found by trying
    /// each set of cells of the board's rectangle in turn.
    fn colorings(&self) -> Vec<u64> {
        let end = 1_u64 << self.cells.bit_width();
        (0..end).filter(|&yellow| self.holds(yellow)).collect()
    }
}

fn status_of(answers: usize) -> Status {
    match answers {
        0 => Status::None,
        1 => Status::Unique,
        _ => Status::Multiple,
    }
}

/// Holds the solver and the checker to the colorings the [`Judge`] finds for
/// a colors-only puzzle, and returns them.
fn judged(parts: &Parts) -> Vec<u64> {
    let document = parts.document();
    let judge = Judge::new(&document);
    let colorings = judge.colorings();
    let puzzle = puzzle(&document);
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(
        analysis.status,
        status_of(colorings.len()),
        "{} colorings by hand for {document}",
        colorings.len()
    );
    for answer in &analysis.solutions {
        assert!(
            colorings.contains(&yellow_of(answer)),
            "{answer:?} for {document}"
        );
    }
    // The checker agrees on an even spread of colorings, good and bad.
    let end = 1_u64 << judge.cells.bit_width();
    let step = usize::try_from(end >> 9).expect("few cells") | 1;
    let spread = (0..end)
        .step_by(step)
        .filter(|yellow| yellow & !judge.cells == 0);
    for yellow in spread.chain(colorings.iter().copied().take(64)) {
        assert_eq!(
            check(&puzzle, &answer_of(&puzzle, yellow, 0)).is_ok(),
            judge.holds(yellow),
            "{yellow:#b} for {document}"
        );
    }
    colorings
}

/// A small source of numbers that gives every run of the tests the same
/// puzzles.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) % sides
    }

    fn chance(&mut self, one_in: u64) -> bool {
        self.roll(one_in) == 0
    }

    fn below(&mut self, limit: u8) -> u8 {
        u8::try_from(self.roll(u64::from(limit))).expect("below a small limit")
    }
}

/// The cells beside `cell` on a board, holes left out.
fn beside(width: u8, height: u8, active: u64, cell: u8) -> Vec<u8> {
    let (x, y) = (cell % width, cell / width);
    let mut found = Vec::new();
    if x > 0 {
        found.push(cell - 1);
    }
    if x + 1 < width {
        found.push(cell + 1);
    }
    if y > 0 {
        found.push(cell - width);
    }
    if y + 1 < height {
        found.push(cell + width);
    }
    found.retain(|&other| active >> other & 1 == 1);
    found
}

/// How many count clues a rolled puzzle gets.
#[derive(Clone, Copy)]
struct Clues {
    /// The most clues.
    most: u64,
    /// One clue in this many asks for a number of its own choosing, and the
    /// rest for what the hidden coloring has.
    stray_one_in: u64,
}

/// A few clues, some of them astray, as suits a board of a few cells.
const FEW: Clues = Clues {
    most: 4,
    stray_one_in: 6,
};

fn color_name(yellow: bool) -> &'static str {
    if yellow { "yellow" } else { "blue" }
}

/// A board with a coloring that the clues rolled for it mostly agree with.
struct Hidden {
    width: u8,
    height: u8,
    /// The cells that are not holes, as a set and in ascending order.
    active: u64,
    cells: Vec<u8>,
    yellow: u64,
}

impl Hidden {
    fn is_yellow(&self, cell: u8) -> bool {
        self.yellow >> cell & 1 == 1
    }

    /// A walk from a cell of the board that never returns to a cell, as long
    /// as the dice say and the board allows.
    fn walk(&self, dice: &mut Dice) -> Vec<u8> {
        let total = self.width * self.height;
        let mut walk = vec![self.cells[usize::from(dice.below(total)) % self.cells.len()]];
        let length = 2 + usize::from(dice.below(total));
        while walk.len() < length {
            let last = walk[walk.len() - 1];
            let mut next = beside(self.width, self.height, self.active, last);
            next.retain(|cell| !walk.contains(cell));
            if next.is_empty() {
                break;
            }
            walk.push(next[usize::from(dice.below(4)) % next.len()]);
        }
        walk
    }

    /// A count clue on a row, a column, or a path, or nothing when the walk
    /// for a path could not leave its first cell.
    fn count_clue(&self, dice: &mut Dice, clues: Clues) -> Option<Value> {
        let (width, height) = (self.width, self.height);
        let (mut clue, counted): (Value, Vec<u8>) = match dice.roll(4) {
            0 => {
                let index = dice.below(height);
                let line = (0..width).map(|x| index * width + x).collect();
                (row(index, "blue", 0), line)
            }
            1 => {
                let index = dice.below(width);
                let line = (0..height).map(|y| y * width + index).collect();
                (column(index, "blue", 0), line)
            }
            _ => {
                let walk = self.walk(dice);
                if walk.len() < MIN_PATH_CELLS {
                    return None;
                }
                (path(&walk, "blue", 0), walk)
            }
        };
        let counted: Vec<u8> = counted
            .into_iter()
            .filter(|&cell| self.active >> cell & 1 == 1)
            .collect();
        let of_yellow = dice.chance(2);
        let found = counted
            .iter()
            .filter(|&&cell| self.is_yellow(cell) == of_yellow)
            .count();
        let count = if dice.chance(clues.stray_one_in) {
            dice.below(u8::try_from(counted.len()).expect("few cells") + 2)
        } else {
            u8::try_from(found).expect("few cells")
        };
        clue["color"] = json!(color_name(of_yellow));
        clue["count"] = json!(count);
        Some(clue)
    }

    /// Run clues for about half of the lines, as the hidden coloring has
    /// them.
    fn run_clues(&self, dice: &mut Dice) -> Value {
        let (width, height) = (self.width, self.height);
        let ink_is_yellow = dice.chance(2);
        let mut clue_of = |places: Vec<u8>| -> Value {
            if dice.chance(2) {
                return Value::Null;
            }
            let mut runs: Vec<u8> = Vec::new();
            let mut current = 0;
            for cell in places {
                if self.active >> cell & 1 == 1 && self.is_yellow(cell) == ink_is_yellow {
                    current += 1;
                } else if current > 0 {
                    runs.push(current);
                    current = 0;
                }
            }
            if current > 0 {
                runs.push(current);
            }
            json!(runs)
        };
        let rows: Vec<Value> = (0..height)
            .map(|y| clue_of((0..width).map(|x| y * width + x).collect()))
            .collect();
        let columns: Vec<Value> = (0..width)
            .map(|x| clue_of((0..height).map(|y| y * width + x).collect()))
            .collect();
        json!({ "ink": color_name(ink_is_yellow), "rows": rows, "columns": columns })
    }
}

/// A puzzle made by rolling dice: a board, perhaps with holes, a hidden
/// coloring, and clues that mostly agree with it, so that puzzles with one
/// answer, with several, and with none all come up.
fn rolled(dice: &mut Dice, width: u8, height: u8, with_runs: bool, clues: Clues) -> Parts {
    let total = width * height;
    let mut parts = Parts::new(width, height);
    let mut holes: Vec<u8> = (0..total).filter(|_| dice.chance(8)).collect();
    if holes.len() == usize::from(total) {
        holes.clear();
    }
    let cells: Vec<u8> = (0..total).filter(|cell| !holes.contains(cell)).collect();
    parts.holes = json!(holes);
    let yellow = cells
        .iter()
        .filter(|_| dice.chance(2))
        .fold(0_u64, |yellow, &cell| yellow | 1 << cell);
    let hidden = Hidden {
        width,
        height,
        active: set(&cells),
        cells,
        yellow,
    };

    let mut fixed = Vec::new();
    let mut relations = Vec::new();
    for &cell in &hidden.cells {
        if dice.chance(7) {
            let color = color_name(hidden.is_yellow(cell) != dice.chance(12));
            fixed.push(json!([cell, color]));
        }
        for other in beside(width, height, hidden.active, cell) {
            if other > cell && dice.chance(5) {
                let same = (hidden.is_yellow(cell) == hidden.is_yellow(other)) != dice.chance(12);
                let relation = if same { "same" } else { "different" };
                relations.push(json!([cell, other, relation]));
            }
        }
    }
    parts.colors = json!(fixed);
    parts.relations = json!(relations);
    parts.alternate = dice.chance(10);

    for _ in 0..dice.roll(clues.most + 1) {
        parts.counts.extend(hidden.count_clue(dice, clues));
    }
    if with_runs && dice.chance(3) {
        parts.runs = hidden.run_clues(dice);
    }
    parts
}

/// Solves `puzzle` with every budget from none up to the first that settles
/// it, and confirms that a search cut short proves nothing: each result is
/// inconclusive until one is `truth`, every answer named is one of
/// `answers`, and more budget than enough changes nothing. Returns the first
/// budget that is enough.
fn settles_only_with_enough_budget(
    puzzle: &Puzzle,
    truth: Status,
    is_answer: impl Fn(&Answer) -> bool,
) -> u64 {
    for limit in 0..=4_000 {
        let analysis = analyze(puzzle, limit);
        for answer in &analysis.solutions {
            assert!(is_answer(answer), "{answer:?} at {limit} nodes");
        }
        if analysis.status == Status::Inconclusive {
            continue;
        }
        assert_eq!(analysis.status, truth, "at {limit} nodes");
        for more in [limit + 1, limit + 7, DEFAULT_NODE_LIMIT] {
            assert_eq!(analyze(puzzle, more), analysis, "at {more} nodes");
        }
        return limit;
    }
    panic!("no budget up to 4,000 nodes settles the puzzle");
}

#[test]
fn rolled_tiny_boards_have_the_answers_counted_by_hand() {
    let mut dice = Dice(0x5EED_C0DE_2029_0001);
    let mut seen = [0_u32; 3];
    let mut searched = 0;
    for round in 0..240 {
        let (width, height) = [
            (3, 3),
            (4, 2),
            (2, 3),
            (3, 2),
            (1, 4),
            (4, 1),
            (2, 2),
            (5, 2),
        ][round % 8];
        let parts = rolled(&mut dice, width, height, true, FEW);
        let document = parts.document();
        let counted = confirm(&document);
        seen[counted.colorings.len().min(2)] += 1;

        let puzzle = parts.puzzle();
        let enough = settles_only_with_enough_budget(&puzzle, counted.status(), |answer| {
            counted.contains(answer)
        });
        searched += u32::from(enough > 0);
    }
    // The dice gave puzzles of every kind, and some that take a search.
    assert!(seen.iter().all(|&count| count >= 20), "{seen:?}");
    assert!(searched >= 20, "{searched} puzzles needed a search");
}

#[test]
fn rolled_tiny_boards_with_borders_have_the_answers_counted_by_hand() {
    let mut dice = Dice(0x5EED_C0DE_2029_0002);
    let mut seen = [0_u32; 3];
    for round in 0..60 {
        let (width, height) = [(3, 2), (2, 2), (2, 3), (4, 1)][round % 4];
        let mut parts = rolled(&mut dice, width, height, true, FEW).both();
        let sides: Vec<(CellId, CellId)> = parts.puzzle().grid().adjacencies();
        let mut edges = Vec::new();
        for &(low, high) in &sides {
            if dice.chance(3) {
                let state = if dice.chance(2) { "open" } else { "border" };
                edges.push(json!([low, high, state]));
            }
        }
        parts.edges = json!(edges);
        if dice.chance(3) {
            parts.region_size = Some(1 + dice.below(3));
        }
        let counted = confirm(&parts.document());
        seen[counted.answers().min(2)] += 1;

        // A budget too small to finish never proves anything.
        let puzzle = parts.puzzle();
        for limit in [0, 1, 2, 3, 5, 8, 13] {
            let analysis = analyze(&puzzle, limit);
            assert!(
                analysis.status == Status::Inconclusive || analysis.status == counted.status(),
                "{analysis:?} at {limit} nodes for {}",
                parts.document()
            );
            for answer in &analysis.solutions {
                assert!(counted.contains(answer), "{answer:?}");
            }
        }
    }
    assert!(seen.iter().all(|&count| count >= 2), "{seen:?}");
}

#[test]
fn rolled_boards_of_up_to_twenty_cells_have_the_answers_counted_by_hand() {
    let mut dice = Dice(0x5EED_C0DE_2029_0003);
    let mut seen = [0_u32; 3];
    for round in 0..48 {
        let (width, height) = [(4, 4), (5, 3), (4, 3), (5, 4)][round % 4];
        // More clues than a tiny board gets, and fewer astray, so that some
        // puzzles have one answer.
        let clues = Clues {
            most: 6 + 6 * (round as u64 % 3),
            stray_one_in: 30,
        };
        let parts = rolled(&mut dice, width, height, false, clues);
        let colorings = judged(&parts);
        seen[colorings.len().min(2)] += 1;

        let puzzle = parts.puzzle();
        for limit in [0, 1, 2, 4, 8, 16, 32] {
            let analysis = analyze(&puzzle, limit);
            assert!(
                analysis.status == Status::Inconclusive
                    || analysis.status == status_of(colorings.len()),
                "{analysis:?} at {limit} nodes for {}",
                parts.document()
            );
            for answer in &analysis.solutions {
                assert!(colorings.contains(&yellow_of(answer)), "{answer:?}");
            }
        }
    }
    assert!(seen.iter().all(|&count| count >= 3), "{seen:?}");
}

#[test]
fn both_judges_agree_on_the_examples() {
    for parts in [one_crossing(), around_the_bend()] {
        assert_eq!(judged(&parts), colorings(&parts));
    }
}

#[test]
fn hidden_colorings_are_found_from_their_counts_alone() {
    // Four by four with every row, every column, and three paths counted
    // from one hidden coloring. The judge says which sets of clues leave it
    // the only one.
    let hidden = set(&[1, 2, 4, 7, 9, 10, 15]);
    let count_of =
        |cells: &[u8]| u8::try_from((set(cells) & hidden).count_ones()).expect("few cells");
    let board = Parts::new(4, 4);
    let mut clues: Vec<Value> = Vec::new();
    for index in 0..4 {
        let across: Vec<u8> = (0..4).map(|x| index * 4 + x).collect();
        let down: Vec<u8> = (0..4).map(|y| y * 4 + index).collect();
        clues.push(row(index, "yellow", count_of(&across)));
        clues.push(column(index, "yellow", count_of(&down)));
    }
    let lines = judged(&board.counted(&clues));
    assert!(lines.len() > 1 && lines.contains(&hidden), "{lines:?}");

    for walk in [
        vec![0, 1, 5, 6, 10, 11, 15],
        vec![3, 2, 6, 5, 9, 8, 12],
        vec![4, 5, 6, 7],
        vec![13, 9, 10, 14],
        vec![0, 4, 8],
        vec![1, 2],
    ] {
        clues.push(path(&walk, "yellow", count_of(&walk)));
    }
    let parts = board.counted(&clues);
    assert_eq!(judged(&parts), [hidden]);

    // The one answer takes a search, and a search cut short proves nothing.
    let enough = settles_only_with_enough_budget(&parts.puzzle(), Status::Unique, |answer| {
        yellow_of(answer) == hidden
    });
    assert!(enough > 0, "the clues settle the board without a search");
}

/// Analyzes a colors-only puzzle on a board too large to enumerate and
/// judges each answer found from the document.
fn analyzed(parts: &Parts, limit: u64) -> Analysis {
    let document = parts.document();
    let analysis = analyze(&puzzle(&document), limit);
    for answer in &analysis.solutions {
        assert!(colors_hold(&document, yellow_of(answer)), "{answer:?}");
    }
    analysis
}

#[test]
fn a_path_through_every_cell_is_followed_without_listing_its_colorings() {
    let board = Parts::new(8, 8);
    let whole = snake(8, 8);
    assert_eq!(whole.len(), 64);

    // Every cell blue, or none: one answer, and no search to find it.
    for clue in [
        path(&whole, "blue", 64),
        path(&whole, "yellow", 0),
        path(&whole, "blue", 0),
        path(&whole, "yellow", 64),
    ] {
        let analysis = analyzed(&board.counted(&[clue]), 0);
        assert_eq!(analysis.status, Status::Unique);
    }

    // Half of each color has more colorings than any search could list, and
    // two of them are found in a few steps.
    let half = board.counted(&[path(&whole, "blue", 32)]);
    let enough = settles_only_with_enough_budget(&half.puzzle(), Status::Multiple, |answer| {
        colors_hold(&half.document(), yellow_of(answer))
    });
    assert!((1..=70).contains(&enough), "{enough} nodes");

    // One cell short of the whole board cannot hold all 64.
    let short = board.counted(&[path(&whole[..63], "blue", 64)]);
    assert_eq!(analyzed(&short, 0).status, Status::None);

    // The same cells in another order are the same clue, and another total
    // for them leaves no answer, without a search.
    let mut backwards = whole.clone();
    backwards.reverse();
    let agreed = half.counted(&[
        path(&whole, "blue", 32),
        path(&backwards, "blue", 32),
        path(&backwards, "yellow", 32),
    ]);
    assert_eq!(
        analyzed(&agreed, DEFAULT_NODE_LIMIT),
        analyzed(&half, DEFAULT_NODE_LIMIT)
    );
    let conflicting = half.counted(&[path(&whole, "blue", 32), path(&backwards, "blue", 31)]);
    assert_eq!(analyzed(&conflicting, 0).status, Status::None);

    // A part of the path with more blue than the whole, or with so little
    // that the one cell left would need three.
    let more = half.counted(&[path(&whole, "blue", 32), path(&whole[..63], "blue", 33)]);
    assert_eq!(analyzed(&more, 0).status, Status::None);
    let less = half.counted(&[path(&whole, "blue", 32), path(&whole[1..], "blue", 29)]);
    assert_eq!(analyzed(&less, 0).status, Status::None);
    // A part one blue cell short of the whole settles the cell left over.
    let settled = half.counted(&[path(&whole, "blue", 32), path(&whole[1..], "blue", 31)]);
    let analysis = analyzed(&settled, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    for answer in &analysis.solutions {
        assert_eq!(answer.colors[0], (0, Color::Blue));
    }
}

#[test]
fn a_long_path_counts_tied_cells_together() {
    let board = Parts::new(8, 8);
    let whole = snake(8, 8);
    let pairs = |relation: &str| -> Value {
        let ties: Vec<Value> = whole
            .chunks(2)
            .map(|pair| json!([pair[0].min(pair[1]), pair[0].max(pair[1]), relation]))
            .collect();
        json!(ties)
    };

    // The alternating rule has two colorings, each with 32 blue cells.
    let alternating = board.alternating();
    for count in [0, 31, 33, 64] {
        let wrong = alternating.counted(&[path(&whole, "blue", count)]);
        assert_eq!(analyzed(&wrong, 0).status, Status::None, "{count} blue");
    }
    let right = alternating.counted(&[path(&whole, "blue", 32)]);
    assert_eq!(analyzed(&right, 0).status, Status::Multiple);
    let fixed = right.colored(json!([[63, "yellow"]]));
    let analysis = analyzed(&fixed, 0);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].colors[0], (0, Color::Yellow));
    // A path that leaves out one cell of the board counts 31 or 32.
    let part = alternating.counted(&[path(&whole[..63], "blue", 32)]);
    let analysis = analyzed(&part, 0);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].colors[56], (56, Color::Yellow));

    // Cells that must differ in pairs give 32 blue cells however they are
    // colored, and no other number.
    let opposed = board.related(pairs("different"));
    assert_eq!(
        analyzed(&opposed.counted(&[path(&whole, "blue", 32)]), 0).status,
        Status::Multiple
    );
    for count in [0, 16, 31, 33] {
        let wrong = opposed.counted(&[path(&whole, "yellow", count)]);
        assert_eq!(analyzed(&wrong, 0).status, Status::None, "{count} yellow");
    }

    // Cells that must match in pairs are blue two at a time: an odd number
    // has no coloring, and that is known before any pair is tried.
    let matched = board.related(pairs("same"));
    for count in [1, 31, 33, 63] {
        let odd = matched.counted(&[path(&whole, "blue", count)]);
        assert_eq!(analyzed(&odd, 0).status, Status::None, "{count} blue");
    }
    let even = matched.counted(&[path(&whole, "blue", 32)]);
    let enough = settles_only_with_enough_budget(&even.puzzle(), Status::Multiple, |answer| {
        colors_hold(&even.document(), yellow_of(answer))
    });
    assert!((1..=40).contains(&enough), "{enough} nodes");
    // A path that splits one pair can make up the odd cell there alone.
    let split = matched.counted(&[path(&whole[1..], "blue", 62)]);
    let analysis = analyzed(&split, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(yellow_of(&analysis.solutions[0]), set(&[0, 1]));
}

#[test]
fn crossing_counts_on_the_largest_board_are_settled_within_the_budget() {
    let board = Parts::new(8, 8);
    let whole = snake(8, 8);

    // Rows full and empty in turn, the columns that follow from them, and a
    // path through it all: one answer, which the clues settle on their own.
    let mut striped: Vec<Value> = (0..8)
        .map(|index| row(index, "blue", if index % 2 == 0 { 8 } else { 0 }))
        .collect();
    striped.extend((0..8).map(|index| column(index, "yellow", 4)));
    striped.push(path(&whole, "blue", 32));
    let analysis = analyzed(&board.counted(&striped), 0);
    assert_eq!(analysis.status, Status::Unique);

    // Four blue in every row and column, and a path with half of the first
    // two rows: many answers, and two are found long before the budget ends.
    let mut even: Vec<Value> = (0..8).map(|index| row(index, "blue", 4)).collect();
    even.extend((0..8).map(|index| column(index, "blue", 4)));
    even.push(path(&whole[..16], "yellow", 8));
    let parts = board.counted(&even);
    assert_eq!(analyzed(&parts, 2_000).status, Status::Multiple);

    // One blue too many in one column cannot be met: the rows hold 32 and
    // the columns 33. We can prove this without guessing any colors.
    let mut uneven = even.clone();
    uneven[8] = column(0, "blue", 5);
    assert_eq!(analyzed(&board.counted(&uneven), 0).status, Status::None);
    uneven[0] = path(&whole[..8], "yellow", 4);
    assert_eq!(analyzed(&board.counted(&uneven), 0).status, Status::None);
    even.push(path(&whole, "blue", 33));
    assert_eq!(analyzed(&board.counted(&even), 0).status, Status::None);

    // Yellow ink on each row also fixes the blue total, even if the
    // columns use counts instead of runs.
    let mut mixed = board.counted(&uneven[8..16]);
    mixed.runs = json!({
        "ink": "yellow",
        "rows": [[4], [4], [4], [4], [4], [4], [4], [4]],
        "columns": [null, null, null, null, null, null, null, null],
    });
    assert_eq!(analyzed(&mixed, 0).status, Status::None);

    // Runs and counts on the same lines: seven blue in a run on every row,
    // column A all blue, and eight yellow along the path.
    let mut run = board.counted(&[path(&whole, "yellow", 8)]);
    run.runs = json!({
        "ink": "blue",
        "rows": [[7], [7], [7], [7], [7], [7], [7], [7]],
        "columns": [[8], null, null, null, null, null, null, null],
    });
    let analysis = analyzed(&run, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        yellow_of(&analysis.solutions[0]),
        set(&[7, 15, 23, 31, 39, 47, 55, 63])
    );
}

/// The documents of a shared file of `{name, puzzle, status}` cases.
fn shared(file: &str) -> Vec<Value> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures")
        .join(file);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    let cases: Vec<Value> = serde_json::from_str(&text).expect("the file is JSON");
    cases
        .into_iter()
        .map(|case| case["puzzle"].clone())
        .collect()
}

#[test]
fn an_empty_list_of_counts_changes_nothing_about_an_older_puzzle() {
    // Every older puzzle of the shared files, written again as version 8
    // with what it lacks left empty, gets the same analysis at every budget,
    // so the search takes the same steps with the same nodes.
    let mut compared = 0;
    for file in [
        "modes.json",
        "shapes.json",
        "runs.json",
        "areas.json",
        "differences.json",
        "cell-shapes.json",
    ] {
        for older in shared(file) {
            let mut newer = older.clone();
            newer["version"] = json!(8);
            for list in ["areas", "differences", "shapes", "counts"] {
                if newer.get(list).is_none() {
                    newer[list] = json!([]);
                }
            }
            for rule in ["regionShape", "runs"] {
                if newer["rules"].get(rule).is_none() {
                    newer["rules"][rule] = Value::Null;
                }
            }
            let (older, newer) = (puzzle(&older), puzzle(&newer));
            assert_eq!(older, newer);
            for limit in [0, 1, 2, 3, 5, 8, 13, 50, 400, DEFAULT_NODE_LIMIT] {
                assert_eq!(
                    solve(&older, limit),
                    solve(&newer, limit),
                    "{} at {limit} nodes",
                    older.title()
                );
            }
            compared += 1;
        }
    }
    assert!(compared > 100, "{compared} puzzles compared");
}
