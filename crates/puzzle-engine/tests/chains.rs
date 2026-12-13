//! Version 9 puzzles: conditions on how the colors compare along a drawn
//! path, joined with "all" or "any" and required to hold or to fail.
//!
//! Most of these tests enumerate the answers independently. On small boards
//! `common::confirm` tries every coloring and every way of drawing the
//! borders, judges each one from the puzzle document, and holds the engine's
//! checker and solver to the count. Neither the count nor the judgement uses
//! the engine. On the largest boards, where no enumeration finishes, the
//! number of answers is known from the way the puzzle is built and each
//! answer found is judged from the document with `common::colors_hold`.
//!
//! Cells are named here as they are on the board: a column letter and a row
//! number, so that A1 is cell 0 and, on a board three cells wide, C2 is
//! cell 5.
//!
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use std::path::Path;

use common::{analyze, answer_of, colors_hold, confirm, puzzle};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    Analysis, Answer, AnswerMode, ChainDisplay, ChainJoin, Color, DEFAULT_NODE_LIMIT, MAX_CHAINS,
    Puzzle, Relation, Status, check, solve,
};
use serde_json::{Value, json};

/// No colorings at all.
const NONE: [u64; 0] = [];

/// A path condition drawn as a solid line. `steps` has a letter for each
/// step: `s` for the same color and `d` for different colors.
fn chain(cells: &[u8], steps: &str, join: &str, negate: bool) -> Value {
    let steps: Vec<&str> = steps
        .chars()
        .map(|step| if step == 's' { "same" } else { "different" })
        .collect();
    json!({ "cells": cells, "steps": steps, "join": join, "negate": negate, "display": "solid" })
}

/// The same condition read from its other end: the cells and the steps both
/// turned around. `cells_only` leaves the steps as they were.
fn reversed(clue: &Value, cells_only: bool) -> Value {
    let mut clue = clue.clone();
    let turn = |list: &mut Value| list.as_array_mut().expect("a list").reverse();
    turn(&mut clue["cells"]);
    if !cells_only {
        turn(&mut clue["steps"]);
    }
    clue
}

/// A count clue on a row, with its number at the start.
fn row(index: u8, color: &str, count: u8) -> Value {
    json!({
        "color": color,
        "count": count,
        "target": { "kind": "row", "index": index },
        "display": "start",
    })
}

/// A count clue on a path, drawn as a solid line.
fn counted_path(cells: &[u8], color: &str, count: u8) -> Value {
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
    counts: Vec<Value>,
    chains: Vec<Value>,
    alternate: bool,
    region_size: Option<u8>,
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
            counts: Vec::new(),
            chains: Vec::new(),
            alternate: false,
            region_size: None,
            runs: Value::Null,
        }
    }

    /// The same puzzle with these path conditions instead of its own.
    fn chained(&self, chains: &[Value]) -> Self {
        Self {
            chains: chains.to_vec(),
            ..self.clone()
        }
    }

    /// The same puzzle with the path condition at `index` replaced.
    fn with_chain(&self, index: usize, clue: Value) -> Self {
        let mut parts = self.clone();
        parts.chains[index] = clue;
        parts
    }

    /// The same puzzle with these count clues instead of its own.
    fn counted(&self, counts: &[Value]) -> Self {
        Self {
            counts: counts.to_vec(),
            ..self.clone()
        }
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
            "version": 9,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "answerMode": self.mode,
            "colors": self.colors,
            "edges": self.edges,
            "relations": self.relations,
            "areas": self.areas,
            "differences": [],
            "shapes": [],
            "counts": self.counts,
            "chains": self.chains,
            "rules": {
                "alternate": self.alternate,
                "regionSize": self.region_size,
                "regionShape": null,
                "runs": self.runs,
            },
        })
    }

    fn puzzle(&self) -> Puzzle {
        puzzle(&self.document())
    }
}

/// The colorings of a small puzzle, counted without the engine, after
/// holding the checker and the solver to the count.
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

/// The first example of the issue: on three cells in a row, "the color
/// changes at both steps" must be false.
fn not_both_change() -> Value {
    chain(&[0, 1, 2], "dd", "all", true)
}

/// The second example of the issue: three by two with A1 blue, one blue in
/// row 1, two blue in row 2, the pattern different, different, same on
/// A1 → B1 → B2 → C2 required to fail, and at least one of same, different,
/// different on A2 → B2 → B1 → C1 required to hold.
fn crossing() -> Parts {
    Parts::new(3, 2)
        .colored(json!([[0, "blue"]]))
        .counted(&[row(0, "blue", 1), row(1, "blue", 2)])
        .chained(&[
            chain(&[0, 1, 4, 5], "dds", "all", true),
            chain(&[3, 4, 1, 2], "sdd", "any", false),
        ])
}

#[test]
fn three_cells_in_a_row_have_the_counts_of_the_issue() {
    let line = Parts::new(3, 1);
    let example = line.chained(&[not_both_change()]);
    let found = colorings(&example);
    // Blue, yellow, yellow keeps its color at the second step. Blue, yellow,
    // blue changes at both.
    assert!(found.contains(&set(&[1, 2])));
    assert!(!found.contains(&set(&[1])));
    assert_eq!(found.len(), 6);

    for (join, negate, count) in [
        ("all", false, 2),
        ("all", true, 6),
        ("any", false, 6),
        ("any", true, 2),
    ] {
        let parts = line.chained(&[chain(&[0, 1, 2], "dd", join, negate)]);
        assert_eq!(colorings(&parts).len(), count, "{join}, negated: {negate}");
    }

    // Negating each change on its own is not negating both together: no
    // step may change then, which leaves the two plain rows.
    let separately = line.chained(&[
        chain(&[0, 1], "d", "all", true),
        chain(&[1, 2], "d", "all", true),
    ]);
    assert_eq!(colorings(&separately), [0, set(&[0, 1, 2])]);
}

#[test]
fn the_crossing_example_has_the_counts_of_the_issue() {
    let example = crossing();
    // Only A1, A2 and B2 are blue.
    assert_eq!(colorings(&example), [set(&[1, 2, 5])]);

    // Without each of the five clues in turn.
    let mut without = Vec::new();
    without.push(example.colored(json!([])));
    for index in 0..2 {
        let mut parts = example.clone();
        parts.counts.remove(index);
        without.push(parts);
    }
    for index in 0..2 {
        let mut parts = example.clone();
        parts.chains.remove(index);
        without.push(parts);
    }
    let counts: Vec<usize> = without.iter().map(|parts| colorings(parts).len()).collect();
    assert_eq!(counts, [7, 8, 4, 2, 2]);

    // The first path's requirement alone, each of the four ways.
    let first = |join: &str, negate: bool| {
        colorings(&example.with_chain(0, chain(&[0, 1, 4, 5], "dds", join, negate)))
    };
    // With the whole pattern required, A1, B2 and C2 are blue.
    assert_eq!(first("all", false), [set(&[1, 2, 3])]);
    assert_eq!(first("all", true), [set(&[1, 2, 5])]);
    assert_eq!(first("any", false).len(), 2);
    assert_eq!(first("any", true), NONE);

    // Turning the cells of a path around without its steps asks something
    // else. Turning both around asks the same.
    for index in 0..2 {
        let clue = &example.chains[index];
        let cells_only = example.with_chain(index, reversed(clue, true));
        assert_eq!(colorings(&cells_only).len(), 2, "path {index}");
        let both = example.with_chain(index, reversed(clue, false));
        assert_eq!(colorings(&both), [set(&[1, 2, 5])], "path {index}");
    }
}

#[test]
fn drawing_a_condition_differently_leaves_the_answers_alone() {
    let example = crossing();
    let expected = colorings(&example);

    let mut dashed = example.clone();
    for clue in &mut dashed.chains {
        clue["display"] = json!("dashed");
    }
    assert_eq!(colorings(&dashed), expected);

    let mut listed = example.clone();
    listed.chains.reverse();
    listed.counts.reverse();
    assert_eq!(colorings(&listed), expected);

    // A repeated condition asks nothing new.
    let mut repeated = example.clone();
    repeated.chains.push(example.chains[0].clone());
    repeated.chains.push(reversed(&example.chains[1], false));
    assert_eq!(colorings(&repeated), expected);
}

#[test]
fn conditions_that_contradict_one_another_leave_no_answer() {
    let line = Parts::new(3, 1);
    let both = chain(&[0, 1, 2], "dd", "all", false);
    let opposed = line.chained(&[both.clone(), not_both_change()]);
    assert_eq!(colorings(&opposed), NONE);
    // No search is needed to see it.
    assert_eq!(solve(&opposed.puzzle(), 0).status, Status::None);

    // Four conditions on two steps that rule out one combination each.
    let all_four: Vec<Value> = ["ss", "sd", "ds", "dd"]
        .iter()
        .map(|steps| chain(&[0, 1, 2], steps, "any", false))
        .collect();
    assert_eq!(colorings(&line.chained(&all_four)), NONE);
    for skipped in 0..4 {
        let mut three = all_four.clone();
        three.remove(skipped);
        assert_eq!(colorings(&line.chained(&three)).len(), 2, "{skipped}");
    }
}

#[test]
fn conditions_follow_fixed_colors_relations_and_alternation() {
    let line = Parts::new(3, 1);
    let example = line.chained(&[not_both_change()]);

    // Fixed colors can settle a condition either way.
    let given = |colors: Value| colorings(&example.colored(colors));
    assert_eq!(given(json!([[0, "blue"], [1, "blue"]])).len(), 2);
    assert_eq!(given(json!([[0, "blue"], [1, "yellow"]])), [set(&[1, 2])]);
    let settled = json!([[0, "blue"], [1, "yellow"], [2, "blue"]]);
    assert_eq!(given(settled), NONE);

    // A relation settles the step on its side, and the condition goes on
    // from there. The relation itself stays as it is.
    let related = |relations: Value| colorings(&example.related(relations));
    assert_eq!(related(json!([[0, 1, "same"]])).len(), 4);
    assert_eq!(
        related(json!([[0, 1, "different"]])),
        [set(&[0]), set(&[1, 2])]
    );
    assert_eq!(
        related(json!([[0, 1, "different"], [1, 2, "different"]])),
        NONE
    );
    let same_steps = line.chained(&[chain(&[0, 1, 2], "ss", "any", false)]);
    let apart = json!([[0, 1, "different"], [1, 2, "different"]]);
    assert_eq!(colorings(&same_steps.related(apart)), NONE);

    // Alternation changes the color at every step.
    assert_eq!(colorings(&example.alternating()), NONE);
    let every = line.chained(&[chain(&[0, 1, 2], "dd", "all", false)]);
    assert_eq!(colorings(&every.alternating()).len(), 2);
    let none = line.chained(&[chain(&[0, 1, 2], "ss", "any", true)]);
    assert_eq!(colorings(&none.alternating()).len(), 2);
}

#[test]
fn ties_that_settle_steps_take_no_search() {
    let conclusive = |parts: &Parts, status: Status| {
        // The count agrees, and no node is needed to reach it.
        let truth = confirm(&parts.document()).status();
        assert_eq!(truth, status, "{}", parts.document());
        assert_eq!(analyze(&parts.puzzle(), 0).status, status);
    };
    let line = Parts::new(3, 1).colored(json!([[0, "blue"]]));

    // The relation fails the first step, so the second must hold.
    let unit = line.related(json!([[0, 1, "different"]])).chained(&[chain(
        &[0, 1, 2],
        "ss",
        "any",
        false,
    )]);
    assert_eq!(colorings(&unit), [set(&[1, 2])]);
    conclusive(&unit, Status::Unique);

    // The tie that follows settles a second condition, and that one a
    // third: C1 takes the color of B1, so D1 must differ from it.
    let mut wide = Parts::new(4, 1).colored(json!([[0, "blue"]]));
    wide.relations = json!([[0, 1, "different"]]);
    let cascade = wide.chained(&[
        chain(&[2, 3], "s", "any", true),
        chain(&[3, 2, 1], "ss", "all", true),
        chain(&[0, 1, 2], "ss", "any", false),
    ]);
    assert_eq!(colorings(&cascade), [set(&[1, 2])]);
    conclusive(&cascade, Status::Unique);

    // Every step fails where the ties say so.
    let failed = line
        .related(json!([[0, 1, "different"], [1, 2, "same"]]))
        .chained(&[chain(&[0, 1, 2], "sd", "any", false)]);
    conclusive(&failed, Status::None);

    // On two by two, A1 and B1 are tied and so are A2 and B2. The steps
    // B1 → B2 and A2 → A1 then compare the same two groups in opposite ways,
    // so one of them always holds and the condition asks for nothing.
    let square = Parts::new(2, 2)
        .colored(json!([[0, "blue"]]))
        .related(json!([[0, 1, "same"], [2, 3, "same"]]));
    let either = square.chained(&[chain(&[1, 3, 2, 0], "sdd", "any", false)]);
    assert_eq!(colorings(&either).len(), 2);
    conclusive(&either, Status::Multiple);
    // Both steps asking the same of the two groups are one step.
    let twice = square.chained(&[chain(&[1, 3, 2, 0], "sds", "any", false)]);
    assert_eq!(colorings(&twice), [0]);
    conclusive(&twice, Status::Unique);
}

#[test]
fn conditions_stand_beside_counts_runs_and_holes() {
    // A count and a condition on the same cells.
    let line = Parts::new(4, 1);
    let counted = line
        .counted(&[counted_path(&[0, 1, 2, 3], "blue", 2)])
        .chained(&[chain(&[0, 1, 2, 3], "dsd", "all", false)]);
    assert_eq!(colorings(&counted), [set(&[1, 2]), set(&[0, 3])]);
    let never = line
        .counted(&[counted_path(&[0, 1, 2, 3], "blue", 1)])
        .chained(&[chain(&[0, 1, 2, 3], "dsd", "all", false)]);
    assert_eq!(colorings(&never), NONE);
    let some = line
        .counted(&[counted_path(&[0, 1, 2, 3], "blue", 1)])
        .chained(&[chain(&[0, 1, 2, 3], "sss", "all", true)]);
    assert_eq!(colorings(&some).len(), 4);

    // Runs of ink beside a condition that reads the same row.
    let mut runs = Parts::new(4, 2);
    runs.runs = json!({
        "ink": "blue",
        "rows": [[1, 1], null],
        "columns": [null, null, null, null],
    });
    let split = runs.chained(&[chain(&[0, 1, 2, 3], "ddd", "all", true)]);
    let found = colorings(&split);
    assert_eq!(found.len(), 16);
    assert!(found.iter().all(|yellow| yellow & 0b1111 == 0b0110));
    let yellow_ink = json!({
        "ink": "yellow",
        "rows": [[2], null],
        "columns": [null, null, null, null],
    });
    let mut pairs = runs.chained(&[chain(&[0, 1, 2, 3], "sds", "any", true)]);
    pairs.runs = yellow_ink;
    let found = colorings(&pairs);
    assert_eq!(found.len(), 16);
    assert!(found.iter().all(|yellow| yellow & 0b1111 == 0b0110));
    let pairs = pairs.chained(&[chain(&[0, 1, 2, 3], "sds", "all", false)]);
    assert_eq!(colorings(&pairs).len(), 2 * 16);

    // A path around a hole compares only the cells it names.
    let mut ring = Parts::new(3, 3);
    ring.holes = json!([4]);
    let around = [0, 1, 2, 5, 8, 7, 6, 3];
    let unbroken = ring.chained(&[chain(&around, "sssssss", "all", false)]);
    assert_eq!(colorings(&unbroken), [0, set(&around)]);
    let changing = ring
        .colored(json!([[0, "blue"]]))
        .chained(&[chain(&around, "ddddddd", "any", true)]);
    assert_eq!(colorings(&changing), [0]);
}

#[test]
fn conditions_stand_beside_border_rules() {
    // Two by two in regions of two cells has two partitions, and the
    // conditions leave one coloring: two answers that differ in borders only.
    let mut square = Parts::new(2, 2).both().colored(json!([[0, "blue"]]));
    square.region_size = Some(2);
    let fixed = square.chained(&[
        chain(&[0, 1, 3, 2], "dsd", "all", false),
        chain(&[2, 0], "d", "any", true),
    ]);
    let counted = confirm(&fixed.document());
    assert_eq!(counted.colorings, [set(&[1, 3])]);
    assert_eq!(counted.divisions.len(), 2);
    let analysis = analyze(&fixed.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let [first, second] = analysis.solutions.as_slice() else {
        panic!("two answers: {analysis:?}");
    };
    assert_eq!(first.colors, second.colors);
    assert_ne!(first.edges, second.edges);

    // A fixed border leaves one partition, and the step across it still
    // compares the colors on its two sides.
    let mut bordered = fixed.clone();
    bordered.edges = json!([[0, 1, "border"]]);
    let counted = confirm(&bordered.document());
    assert_eq!(counted.answers(), 1);
    let mut open = fixed.clone();
    open.edges = json!([[0, 1, "open"]]);
    assert_eq!(confirm(&open.document()).answers(), 1);

    // An area clue and alternation beside a condition.
    let mut marked = Parts::new(3, 1).both();
    marked.areas = json!([[0, 1], [2, 2]]);
    let agreed = marked.chained(&[chain(&[0, 1, 2], "dd", "all", false)]);
    assert_eq!(confirm(&agreed.alternating().document()).answers(), 2);
    let refused = marked.chained(&[not_both_change()]);
    assert_eq!(confirm(&refused.alternating().document()).answers(), 0);
    // Without alternation the area clues still leave one partition.
    let counted = confirm(&refused.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (6, 1));
    marked.areas = json!([[0, 2], [2, 2]]);
    let no_room = marked.chained(&[chain(&[0, 1, 2], "dd", "all", false)]);
    assert_eq!(confirm(&no_room.alternating().document()).answers(), 0);

    // Three by two with counts, a relation, and regions of three.
    let mut board = crossing().both().related(json!([[1, 4, "different"]]));
    board.region_size = Some(3);
    let counted = confirm(&board.document());
    assert_eq!(counted.colorings, [set(&[1, 2, 5])]);
    assert!(counted.divisions.len() > 1);
}

fn verdict(parts: &Parts, yellow: &[u8]) -> Result<(), String> {
    let puzzle = parts.puzzle();
    check(&puzzle, &answer_of(&puzzle, set(yellow), 0))
}

#[test]
fn the_checker_names_the_path_and_the_step_that_decides() {
    let line = Parts::new(3, 1);
    let message = |clue: Value, yellow: &[u8]| {
        verdict(&line.chained(&[clue]), yellow).expect_err("the answer should be refused")
    };

    assert_eq!(
        verdict(&line.chained(&[not_both_change()]), &[1, 2]),
        Ok(())
    );
    assert_eq!(
        message(not_both_change(), &[1]),
        "Path condition #1 from A1 to C1. A1 and B1 have different colors. The step is marked \
         different. At least one step must fail, but every step matches."
    );
    assert_eq!(
        message(chain(&[2, 1, 0], "dd", "all", false), &[0]),
        "Path condition #1 from C1 to A1. C1 and B1 have the same color. The step is marked \
         different. Every step must match. This step does not."
    );
    assert_eq!(
        message(chain(&[0, 1, 2], "ss", "any", false), &[1]),
        "Path condition #1 from A1 to C1. A1 and B1 have different colors. The step is marked \
         same. At least one step must match, but none do."
    );
    assert_eq!(
        message(chain(&[0, 1, 2], "ss", "any", true), &[0]),
        "Path condition #1 from A1 to C1. B1 and C1 have the same color. The step is marked \
         same. No step may match. This step matches."
    );

    // Each condition is judged on its own, in the order of the list, after
    // the count clues and before the borders.
    let example = crossing();
    assert_eq!(verdict(&example, &[1, 2, 5]), Ok(()));
    let whole_pattern = verdict(&example, &[1, 2, 3]).expect_err("the first pattern holds");
    assert!(
        whole_pattern.starts_with("Path condition #1 from A1 to C2. "),
        "{whole_pattern}"
    );
    let unlisted = example.counted(&[]);
    let no_step = verdict(&unlisted, &[1, 2, 4]).expect_err("no step of the second holds");
    assert!(
        no_step.starts_with("Path condition #2 from A2 to C1. "),
        "{no_step}"
    );
    let counts_first = verdict(&example, &[1, 2, 4, 5]).expect_err("row 2 has one blue cell");
    assert!(counts_first.starts_with("Row 2 "), "{counts_first}");

    let mut bordered = example.both();
    bordered.edges = json!([]);
    let puzzle = bordered.puzzle();
    let mut answer = answer_of(&puzzle, set(&[1, 2, 3]), 0b1);
    let refused = check(&puzzle, &answer).expect_err("the first pattern holds");
    assert!(refused.starts_with("Path condition #1 "), "{refused}");
    answer.colors = answer_of(&puzzle, set(&[1, 2, 5]), 0).colors;
    let refused = check(&puzzle, &answer).expect_err("a border inside one region");
    assert!(refused.starts_with("the border between "), "{refused}");
}

fn decode_error(document: &Value) -> String {
    Puzzle::from_value(document)
        .expect_err("the document should be refused")
        .to_string()
}

/// The error for the crossing example with one value of its document
/// changed.
fn changed_error(pointer: &str, value: Value) -> String {
    let mut document = crossing().document();
    *document.pointer_mut(pointer).expect("the place exists") = value;
    decode_error(&document)
}

#[test]
fn a_decoded_puzzle_keeps_its_conditions_as_written() {
    let mut parts = crossing();
    parts.chains[1]["display"] = json!("dashed");
    parts.chains.push(parts.chains[0].clone());
    let puzzle = parts.puzzle();
    let [first, second, third] = puzzle.chains() else {
        panic!("three conditions: {:?}", puzzle.chains());
    };
    assert_eq!(first.cells(), [0, 1, 4, 5]);
    assert_eq!(
        first.steps(),
        [Relation::Different, Relation::Different, Relation::Same]
    );
    assert_eq!(first.join(), ChainJoin::All);
    assert!(first.negate());
    assert_eq!(first.display(), ChainDisplay::Solid);
    assert_eq!(second.cells(), [3, 4, 1, 2]);
    assert_eq!(
        second.steps(),
        [Relation::Same, Relation::Different, Relation::Different]
    );
    assert_eq!(second.join(), ChainJoin::Any);
    assert!(!second.negate());
    assert_eq!(second.display(), ChainDisplay::Dashed);
    assert_eq!(first, third);
    assert_eq!(
        [ChainJoin::All.name(), ChainJoin::Any.name()],
        ["all", "any"]
    );
    assert_eq!(
        [ChainDisplay::Solid.name(), ChainDisplay::Dashed.name()],
        ["solid", "dashed"]
    );
    // The counts stay beside them.
    assert_eq!(puzzle.counts().len(), 2);

    // As many conditions as counts, and no more.
    let full = Parts::new(3, 1).chained(&vec![not_both_change(); MAX_CHAINS]);
    assert_eq!(full.puzzle().chains().len(), 64);
    assert_eq!(colorings(&full).len(), 6);
    let over = Parts::new(3, 1).chained(&vec![not_both_change(); MAX_CHAINS + 1]);
    assert_eq!(
        decode_error(&over.document()),
        "puzzle.chains: a puzzle has at most 64 path conditions, found 65"
    );
}

#[test]
fn the_version_decides_whether_a_puzzle_has_conditions() {
    // A version 9 document without conditions is the version 8 puzzle.
    let empty = crossing().chained(&[]);
    let mut older = empty.document();
    older["version"] = json!(8);
    older
        .as_object_mut()
        .expect("a document is an object")
        .remove("chains");
    assert_eq!(puzzle(&older), empty.puzzle());
    assert_eq!(puzzle(&older).chains(), []);

    // No earlier version has the field, even empty.
    let document = crossing().document();
    for version in 1..=8 {
        for chains in [json!([]), document["chains"].clone()] {
            let mut document = document.clone();
            document["version"] = json!(version);
            document["chains"] = chains;
            let error = decode_error(&document);
            assert!(error.starts_with("puzzle: unknown field "), "{error}");
            if version == 8 {
                assert_eq!(error, "puzzle: unknown field \"chains\"");
            }
        }
    }
    // Version 9 requires it, and no later version is known.
    let mut newer = older.clone();
    newer["version"] = json!(9);
    assert_eq!(decode_error(&newer), "puzzle: missing field \"chains\"");
    assert_eq!(
        changed_error("/version", json!(11)),
        "puzzle.version: unsupported puzzle version 11; this engine reads versions 1, 2, 3, 4, \
         5, 6, 7, 8, 9, and 10"
    );

    // Answers with borders alone have no colors for a step to compare.
    let mut borders = Parts::new(3, 2);
    borders.mode = "borders";
    assert_eq!(borders.puzzle().answer_mode(), AnswerMode::Borders);
    assert_eq!(
        decode_error(&borders.chained(&vec![not_both_change(); 2]).document()),
        "puzzle.chains: expected no path conditions because answerMode is \"borders\", found 2"
    );
}

#[test]
fn condition_errors_name_the_place_and_the_problem() {
    for (pointer, value, error) in [
        (
            "/chains",
            json!({}),
            "puzzle.chains: expected an array, found an object",
        ),
        (
            "/chains/0",
            json!([[0, 1], ["same"], "all", false, "solid"]),
            "puzzle.chains[0]: expected an object, found an array",
        ),
        (
            "/chains/1",
            json!("all(same(0, 1))"),
            "puzzle.chains[1]: expected an object, found a string",
        ),
        (
            "/chains/0/cells",
            json!([0]),
            "puzzle.chains[0].cells: a path has from 2 to 64 cells, found 1",
        ),
        (
            "/chains/0/cells",
            json!([0, 1, 4, 3, 0]),
            "puzzle.chains[0].cells[4]: cell 0 is listed more than once",
        ),
        (
            "/chains/0/cells",
            json!([0, 1, 2, 3]),
            "puzzle.chains[0].cells[3]: cells 2 and 3 do not share a side",
        ),
        (
            "/chains/0/cells",
            json!([0, 1, 4, 7]),
            "puzzle.chains[0].cells[3]: cell 7 is outside the 3x2 grid, whose cell IDs run from 0 \
             to 5",
        ),
        (
            "/chains/0/cells",
            json!([0, 1, 5]),
            "puzzle.chains[0].cells[2]: cells 1 and 5 do not share a side",
        ),
        (
            "/chains/1/steps",
            json!(["same", "different"]),
            "puzzle.chains[1].steps: a path of 4 cells has 3 steps, one for each pair of cells \
             that follow one another, found 2",
        ),
        (
            "/chains/1/steps",
            json!("same"),
            "puzzle.chains[1].steps: expected an array, found a string",
        ),
        (
            "/chains/1/steps/2",
            json!("equal"),
            "puzzle.chains[1].steps[2]: expected \"same\" or \"different\", found \"equal\"",
        ),
        (
            "/chains/1/steps/0",
            json!(true),
            "puzzle.chains[1].steps[0]: expected a string, found a boolean",
        ),
        (
            "/chains/0/join",
            json!("none"),
            "puzzle.chains[0].join: expected \"all\" or \"any\", found \"none\"",
        ),
        (
            "/chains/0/negate",
            json!("true"),
            "puzzle.chains[0].negate: expected true or false, found a string",
        ),
        (
            "/chains/0/display",
            json!("start"),
            "puzzle.chains[0].display: expected \"solid\" or \"dashed\", found \"start\"",
        ),
    ] {
        assert_eq!(changed_error(pointer, value), error, "{pointer}");
    }
}

#[test]
fn condition_field_errors_name_the_place_and_the_problem() {
    // One step for two cells is named in the singular.
    let short = Parts::new(3, 1).chained(&[chain(&[0, 1], "dd", "all", false)]);
    assert_eq!(
        decode_error(&short.document()),
        "puzzle.chains[0].steps: a path of 2 cells has 1 step, one for each pair of cells that \
         follow one another, found 2"
    );

    // Every field is required and no other is known.
    for name in ["cells", "steps", "join", "negate", "display"] {
        let mut document = crossing().document();
        let clue = document["chains"][1].as_object_mut().expect("an object");
        clue.remove(name);
        assert_eq!(
            decode_error(&document),
            format!("puzzle.chains[1]: missing field {name:?}")
        );
    }
    let mut document = crossing().document();
    document["chains"][0]["color"] = json!("blue");
    assert_eq!(
        decode_error(&document),
        "puzzle.chains[0]: unknown field \"color\""
    );

    // A path cannot pass through a hole.
    let mut holed = Parts::new(3, 1).chained(&[not_both_change()]);
    holed.holes = json!([1]);
    assert_eq!(
        decode_error(&holed.document()),
        "puzzle.chains[0].cells[1]: cell 1 is a hole"
    );
}

#[test]
fn a_host_gets_the_same_answers_and_explanations() {
    let request = |request: Value| -> Value {
        let response = respond(request.to_string().as_bytes());
        serde_json::from_slice(&response).expect("responses are JSON")
    };
    let document = crossing().document();
    let solved = request(json!({ "op": "solve", "puzzle": document }));
    assert_eq!(solved["status"], "unique");
    let answer = solved["solutions"][0].clone();
    assert_eq!(
        answer["colors"],
        json!([
            [0, "blue"],
            [1, "yellow"],
            [2, "yellow"],
            [3, "blue"],
            [4, "blue"],
            [5, "yellow"]
        ])
    );
    let valid = request(json!({ "op": "check", "puzzle": document, "answer": answer }));
    assert_eq!(valid, json!({ "status": "valid" }));

    let mut wrong = answer;
    wrong["colors"] = json!([
        [0, "blue"],
        [1, "yellow"],
        [2, "yellow"],
        [3, "yellow"],
        [4, "blue"],
        [5, "blue"]
    ]);
    let invalid = request(json!({ "op": "check", "puzzle": document, "answer": wrong }));
    assert_eq!(invalid["status"], "invalid");
    let message = invalid["message"].as_str().expect("an explanation");
    assert!(message.starts_with("Path condition #1 from A1 to C2. "));

    // A budget too small to finish proves nothing.
    let cut = request(json!({ "op": "solve", "puzzle": document, "limit": 1 }));
    assert!(
        cut["status"] == "inconclusive" || cut["status"] == "unique",
        "{cut}"
    );
}

/// Dice that roll the same numbers every time the tests run.
struct Dice(u64);

impl Dice {
    /// A number below `limit`.
    fn roll(&mut self, limit: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 >> 11) % limit
    }

    /// True once in `rolls` on average.
    fn chance(&mut self, rolls: u64) -> bool {
        self.roll(rolls) == 0
    }

    fn below(&mut self, limit: u8) -> u8 {
        u8::try_from(self.roll(u64::from(limit))).expect("below a small limit")
    }

    fn pick<'a, T>(&mut self, choices: &'a [T]) -> &'a T {
        let count = u64::try_from(choices.len()).expect("few choices");
        &choices[usize::try_from(self.roll(count)).expect("few choices")]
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

/// A walk from a cell of the board that never returns to a cell, as long as
/// the dice say and the board allows.
fn walk(dice: &mut Dice, width: u8, height: u8, active: u64) -> Vec<u8> {
    let cells: Vec<u8> = (0..width * height)
        .filter(|cell| active >> cell & 1 == 1)
        .collect();
    let mut walk = vec![*dice.pick(&cells)];
    let length = 2 + usize::from(dice.below(6));
    while walk.len() < length {
        let mut next = beside(width, height, active, walk[walk.len() - 1]);
        next.retain(|cell| !walk.contains(cell));
        if next.is_empty() {
            break;
        }
        walk.push(*dice.pick(&next));
    }
    walk
}

/// A puzzle made by rolling dice: a board, perhaps with holes, a hidden
/// coloring that its fixed colors, relations, counts, and runs agree with,
/// and path conditions that mostly agree with it too, so that puzzles with
/// one answer, with several, and with none all come up.
fn rolled(dice: &mut Dice, width: u8, height: u8) -> Parts {
    let total = width * height;
    let mut parts = Parts::new(width, height);
    let mut active = (1_u64 << total) - 1;
    if total > 2 && dice.chance(3) {
        let hole = dice.below(total);
        active &= !(1 << hole);
        parts.holes = json!([hole]);
    }
    let hidden = dice.roll(1 << total) & active;
    let is_yellow = |cell: u8| hidden >> cell & 1 == 1;
    let name = |yellow: bool| if yellow { "yellow" } else { "blue" };
    let cells: Vec<u8> = (0..total).filter(|cell| active >> cell & 1 == 1).collect();
    let sides: Vec<(u8, u8)> = cells
        .iter()
        .flat_map(|&cell| {
            let after = beside(width, height, active, cell).into_iter();
            after
                .filter(move |&other| other > cell)
                .map(move |other| (cell, other))
        })
        .collect();

    let mut given: Vec<Value> = Vec::new();
    for &cell in &cells {
        if dice.chance(6) {
            given.push(json!([cell, name(is_yellow(cell))]));
        }
    }
    parts.colors = json!(given);
    let mut relations: Vec<Value> = Vec::new();
    for &(low, high) in &sides {
        if dice.chance(7) {
            let alike = is_yellow(low) == is_yellow(high);
            relations.push(json!([low, high, if alike { "same" } else { "different" }]));
        }
    }
    parts.relations = json!(relations);

    if dice.chance(3) {
        let path = walk(dice, width, height, active);
        if path.len() >= 2 {
            let blue = path.iter().filter(|&&cell| !is_yellow(cell)).count();
            let blue = u8::try_from(blue).expect("few cells");
            parts.counts.push(counted_path(&path, "blue", blue));
        }
    }
    if dice.chance(3) {
        let index = dice.below(height);
        let line = (0..width).map(|x| index * width + x);
        let line = line.filter(|cell| active >> cell & 1 == 1);
        let yellow = u8::try_from(line.filter(|&cell| is_yellow(cell)).count()).expect("few");
        parts.counts.push(row(index, "yellow", yellow));
    }
    if dice.chance(4) {
        // Runs of blue ink along one row, as the hidden coloring has them.
        let clued = dice.below(height);
        let rows: Vec<Value> = (0..height)
            .map(|y| {
                if y != clued {
                    return Value::Null;
                }
                let marks: String = (0..width)
                    .map(|x| y * width + x)
                    .map(|cell| {
                        if active >> cell & 1 == 1 && !is_yellow(cell) {
                            '#'
                        } else {
                            ' '
                        }
                    })
                    .collect();
                json!(marks.split_whitespace().map(str::len).collect::<Vec<_>>())
            })
            .collect();
        let columns = vec![Value::Null; usize::from(width)];
        parts.runs = json!({ "ink": "blue", "rows": rows, "columns": columns });
    }

    for _ in 0..=dice.roll(3) {
        let path = walk(dice, width, height, active);
        if path.len() >= 2 {
            parts.chains.push(rolled_chain(dice, &path, hidden));
        }
    }
    parts
}

/// A condition on `path` whose steps are mostly written as the coloring
/// `hidden` has them.
fn rolled_chain(dice: &mut Dice, path: &[u8], hidden: u64) -> Value {
    let is_yellow = |cell: u8| hidden >> cell & 1 == 1;
    {
        let join = *dice.pick(&["all", "any"]);
        let mut steps: Vec<&str> = path
            .windows(2)
            .map(|pair| {
                // Most steps are written as the hidden coloring has them.
                let alike = is_yellow(pair[0]) == is_yellow(pair[1]);
                if alike == dice.chance(4) {
                    "different"
                } else {
                    "same"
                }
            })
            .collect();
        if join == "all" && dice.chance(2) {
            // The whole pattern, as the hidden coloring has it.
            steps = path
                .windows(2)
                .map(|pair| {
                    if is_yellow(pair[0]) == is_yellow(pair[1]) {
                        "same"
                    } else {
                        "different"
                    }
                })
                .collect();
        }
        json!({
            "cells": path,
            "steps": steps,
            "join": join,
            "negate": dice.chance(2),
            "display": *dice.pick(&["solid", "dashed"]),
        })
    }
}

fn status_index(status: Status) -> usize {
    match status {
        Status::None => 0,
        Status::Unique => 1,
        Status::Multiple => 2,
        Status::Inconclusive => panic!("a count is never inconclusive"),
    }
}

/// Analyzes `puzzle` with every budget from none upwards until one settles
/// it, and confirms that a search cut short proves nothing: each result is
/// inconclusive until one is `truth`, every answer named is real, and more
/// budget than enough changes nothing: not the verdict, and not the answers
/// either where colors are all there is to find. With borders a larger
/// budget may name another pair of answers. Returns the first budget that
/// is enough.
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
            let again = analyze(puzzle, more);
            assert_eq!(again.status, analysis.status, "at {more} nodes");
            if puzzle.answer_mode() == AnswerMode::Colors {
                assert_eq!(again, analysis, "at {more} nodes");
            }
        }
        return limit;
    }
    panic!("no budget up to 4,000 nodes settles the puzzle");
}

#[test]
fn rolled_small_boards_have_the_answers_counted_by_hand() {
    let mut dice = Dice(0x5EED_C4A1_2031_0009);
    let mut seen = [0_u32; 3];
    let mut searched = 0;
    for round in 0..900 {
        let (width, height) = *dice.pick(&[(2, 1), (3, 1), (2, 2), (3, 2), (4, 2), (3, 3), (4, 3)]);
        let parts = rolled(&mut dice, width, height);
        let document = parts.document();
        // Every coloring is judged from the document, and the checker and
        // the solver are held to the count.
        let counted = confirm(&document);
        let truth = counted.status();
        seen[status_index(truth)] += 1;

        let puzzle = parts.puzzle();
        let enough = settles_only_with_enough_budget(&puzzle, truth, |answer| {
            counted.contains(answer) && colors_hold(&document, yellow_of(answer))
        });
        searched += u32::from(enough > 0);

        // Read from its other end and drawn the other way, every condition
        // asks the same, so the same search gives the same verdicts.
        let mut turned = parts.clone();
        for clue in &mut turned.chains {
            *clue = reversed(clue, false);
            clue["display"] = json!("dashed");
        }
        assert_eq!(
            confirm(&turned.document()).colorings,
            counted.colorings,
            "round {round}: {document}"
        );
    }
    // The dice bring up every kind of puzzle, and many that need a search.
    assert!(seen.iter().all(|&count| count >= 60), "{seen:?}");
    assert!(searched >= 100, "{searched}");
}

#[test]
fn rolled_small_boards_with_borders_have_the_answers_counted_by_hand() {
    let mut dice = Dice(0x5EED_C4A1_2031_0033);
    let mut seen = [0_u32; 3];
    for _ in 0..400 {
        let (width, height) = *dice.pick(&[(2, 2), (3, 1), (3, 2)]);
        let mut parts = rolled(&mut dice, width, height).both();
        if parts.holes == json!([]) {
            parts.region_size = *dice.pick(&[None, Some(1), Some(2), Some(3)]);
        }
        let document = parts.document();
        let counted = confirm(&document);
        let truth = counted.status();
        seen[status_index(truth)] += 1;
        settles_only_with_enough_budget(&parts.puzzle(), truth, |answer| counted.contains(answer));
    }
    assert!(seen.iter().all(|&count| count >= 10), "{seen:?}");
}

/// The eight by eight board with one path through all of its cells.
fn long_path(steps: &str, join: &str, negate: bool) -> Parts {
    let steps = steps.repeat(63);
    Parts::new(8, 8).chained(&[chain(&snake(8, 8), &steps, join, negate)])
}

fn analyzed(parts: &Parts, limit: u64) -> Analysis {
    let document = parts.document();
    let analysis = analyze(&parts.puzzle(), limit);
    for answer in &analysis.solutions {
        assert!(colors_hold(&document, yellow_of(answer)), "{answer:?}");
    }
    analysis
}

#[test]
fn a_path_through_every_cell_is_followed_without_listing_its_colorings() {
    let every_cell = set(&snake(8, 8));
    let a1_blue = json!([[0, "blue"]]);

    // Every step keeps its color: the two plain boards, and one with A1
    // given. Neither takes a single node.
    let plain = long_path("s", "all", false);
    assert_eq!(analyzed(&plain, 0).status, Status::Multiple);
    let given = analyzed(&plain.colored(a1_blue.clone()), 0);
    assert_eq!(given.status, Status::Unique);
    assert_eq!(yellow_of(&given.solutions[0]), 0);
    // "No step changes" says the same.
    let unchanged = analyzed(&long_path("d", "any", true).colored(a1_blue.clone()), 0);
    assert_eq!(unchanged, given);

    // Every step changes: the two checkered boards.
    let checkered = analyzed(&long_path("d", "all", false).colored(a1_blue.clone()), 0);
    assert_eq!(checkered.status, Status::Unique);
    let yellow = yellow_of(&checkered.solutions[0]);
    assert_eq!(yellow.count_ones(), 32);
    assert_eq!(yellow & 0xFF, 0b1010_1010);

    // Some step changes: all but two of the 2^64 colorings. Two are found in
    // a handful of nodes, and none of the path is listed for it.
    let some = long_path("s", "all", true);
    let enough = settles_only_with_enough_budget(&some.puzzle(), Status::Multiple, |answer| {
        colors_hold(&some.document(), yellow_of(answer))
    });
    assert!(enough <= 4, "{enough} nodes");

    // With every cell but the last given blue, the last step alone can
    // change, and it must.
    let blue: Vec<Value> = snake(8, 8)[..63]
        .iter()
        .map(|cell| json!([cell, "blue"]))
        .collect();
    let last = analyzed(&some.colored(json!(blue)), 0);
    assert_eq!(last.status, Status::Unique);
    assert_eq!(yellow_of(&last.solutions[0]), set(&[56]));

    // A count of 64 blue cells leaves the one plain board, which changes
    // nowhere, and a count of 63 with A1 yellow leaves one that does.
    let whole = |count: u8| counted_path(&snake(8, 8), "blue", count);
    assert_eq!(
        analyzed(&some.counted(&[whole(64)]), 0).status,
        Status::None
    );
    let one_yellow = some.counted(&[whole(63)]).colored(json!([[0, "yellow"]]));
    let found = analyzed(&one_yellow, 0);
    assert_eq!(found.status, Status::Unique);
    assert_eq!(yellow_of(&found.solutions[0]), 1);

    // Alternation changes the color at every step, so no step keeps it.
    let kept = long_path("s", "any", false).alternating();
    assert_eq!(analyzed(&kept, 0).status, Status::None);
    let kept_nowhere = long_path("s", "any", true).alternating();
    assert_eq!(analyzed(&kept_nowhere, 0).status, Status::Multiple);

    // Two conditions on the whole path, one asking for a step that keeps
    // its color and one for a step that changes it.
    let mut mixed = long_path("s", "any", false);
    mixed
        .chains
        .push(chain(&snake(8, 8), &"d".repeat(63), "any", false));
    let enough = settles_only_with_enough_budget(&mixed.puzzle(), Status::Multiple, |answer| {
        let yellow = yellow_of(answer);
        colors_hold(&mixed.document(), yellow) && yellow != 0 && yellow != every_cell
    });
    assert!(enough <= 8, "{enough} nodes");

    // With half of the board counted yellow as well, the search has a
    // choice at many cells, and a tiny budget ends it without a verdict.
    let half = mixed.counted(&[counted_path(&snake(8, 8), "yellow", 32)]);
    let cut = analyzed(&half, 1);
    assert_eq!(cut.status, Status::Inconclusive);
    assert_eq!(analyzed(&half, DEFAULT_NODE_LIMIT).status, Status::Multiple);
}

#[test]
fn a_search_cut_short_never_calls_a_puzzle_settled() {
    // One answer that takes a search: the conditions rule out one coloring
    // of each pair of rows at a time.
    let board = Parts::new(4, 4).colored(json!([[0, "blue"]]));
    let mut chains = Vec::new();
    for y in 0..4_u8 {
        let cells: Vec<u8> = (0..4).map(|x| y * 4 + x).collect();
        // Not every step of a row keeps its color, and not every step
        // changes it.
        chains.push(chain(&cells, "sss", "all", true));
        chains.push(chain(&cells, "ddd", "all", true));
    }
    let rows = board.chained(&chains);
    let counted = confirm(&rows.document());
    assert_eq!(counted.colorings.len(), 6 * 12 * 12 * 12);
    let enough = settles_only_with_enough_budget(&rows.puzzle(), Status::Multiple, |answer| {
        counted.contains(answer)
    });
    assert!(enough > 0);

    // Giving one cell after another its color in one of those colorings
    // leaves that coloring alone in the end. Every puzzle on the way is
    // counted by hand, and the budgets below what each needs prove nothing.
    let target = counted.colorings[counted.colorings.len() / 2];
    let mut given = vec![json!([0, "blue"])];
    let mut pinned = rows;
    loop {
        let counted = confirm(&pinned.document());
        assert!(counted.colorings.contains(&target));
        settles_only_with_enough_budget(&pinned.puzzle(), counted.status(), |answer| {
            counted.contains(answer)
        });
        let Some(other) = counted.colorings.iter().find(|&&other| other != target) else {
            break;
        };
        let cell = (other ^ target).trailing_zeros();
        let color = if target >> cell & 1 == 1 {
            "yellow"
        } else {
            "blue"
        };
        given.push(json!([cell, color]));
        pinned = pinned.colored(json!(given));
    }
    assert!(given.len() > 4, "{given:?}");
    let last = analyze(&pinned.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(last.status, Status::Unique);
    assert_eq!(yellow_of(&last.solutions[0]), target);
}

/// The cases of a shared file of `{name, puzzle, status}` entries.
fn shared(file: &str) -> Vec<Value> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures")
        .join(file);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    let cases: Value = serde_json::from_str(&text).expect("the file is JSON");
    cases.as_array().expect("a list of cases").clone()
}

#[test]
fn an_empty_list_of_conditions_changes_nothing_about_an_older_puzzle() {
    // Every puzzle of the version 8 file, written as version 9 without
    // conditions, is the same puzzle and is searched the same way: the same
    // verdict and the same answers at every budget tried.
    let cases = shared("counts.json");
    assert!(cases.len() > 20);
    for case in cases {
        let name = &case["name"];
        let older = puzzle(&case["puzzle"]);
        let mut document = case["puzzle"].clone();
        document["version"] = json!(9);
        document["chains"] = json!([]);
        let newer = puzzle(&document);
        assert_eq!(older, newer, "{name}");
        for limit in [0, 1, 2, 5, 40, DEFAULT_NODE_LIMIT] {
            assert_eq!(solve(&older, limit), solve(&newer, limit), "{name}");
        }
    }
}

#[test]
fn the_shared_conditions_are_counted_by_hand_where_the_board_is_small() {
    let mut confirmed = 0;
    for case in shared("chains.json") {
        let document = &case["puzzle"];
        let decoded = puzzle(document);
        let cells = decoded.grid().cells().count();
        if !decoded.answer_mode().uses_colors() || cells > 12 {
            continue;
        }
        let sides = decoded.grid().adjacencies().len();
        if decoded.answer_mode().uses_borders() && sides > 16 {
            continue;
        }
        let counted = confirm(document);
        let status = ["none", "unique", "multiple"][status_index(counted.status())];
        assert_eq!(case["status"], status, "{}", case["name"]);
        confirmed += 1;
    }
    assert!(confirmed >= 30, "{confirmed}");
}
