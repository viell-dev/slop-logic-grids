//! Version 7 puzzles: cells marked with the shape of the region that
//! contains them.
//!
//! Most of these tests enumerate the answers independently. `common::settle`
//! tries every combination of borders and judges each one from the puzzle
//! document, and `common::confirm` does the same for puzzles whose answers
//! have colors. Neither uses the engine's checker or solver to decide what an
//! answer is, and both hold the checker and the solver to the count, so the
//! counts say how many answers there are whichever of them a search happens
//! to find first.
//!
//! Cells are named here as they are on the board: a column letter and a row
//! number, so that A1 is cell 0 and, on a board three cells wide, C3 is
//! cell 8.
//!
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use common::{analyze, answer_of, confirm, divisions, puzzle, region_of};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    Answer, AnswerMode, CellId, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, Transformations,
    check, solve,
};
use serde_json::{Value, json};

type Cells = &'static [[u8; 2]];

/// Shapes as lists of `[x, y]` on a shape's own grid.
const SINGLE: Cells = &[[0, 0]];
const PAIR: Cells = &[[0, 0], [1, 0]];
const LINE: Cells = &[[0, 0], [1, 0], [2, 0]];
/// Three cells around a corner. Its mirror image is one of its turns.
const CORNER: Cells = &[[0, 0], [0, 1], [1, 1]];
const SQUARE: Cells = &[[0, 0], [1, 0], [0, 1], [1, 1]];
/// A row of three with a cell under its middle.
const TEE: Cells = &[[0, 0], [1, 0], [2, 0], [1, 1]];
/// Two rows of two, the lower one a step to the right. No turn of it is its
/// mirror image, [`BEND_MIRRORED`].
const BEND: Cells = &[[0, 0], [1, 0], [1, 1], [2, 1]];
const BEND_MIRRORED: Cells = &[[1, 0], [2, 0], [0, 1], [1, 1]];
/// A column of three with a foot to the right, and its mirror image, which
/// no turn of it gives.
const HOOK: Cells = &[[0, 0], [0, 1], [0, 2], [1, 2]];
const HOOK_MIRRORED: Cells = &[[1, 0], [1, 1], [1, 2], [0, 2]];

fn shape(cells: &[[u8; 2]]) -> Value {
    json!({ "cells": cells, "transformations": "rotations" })
}

/// A shape clue: the marked cell and its shape.
fn clue(cell: CellId, cells: &[[u8; 2]]) -> Value {
    json!([cell, shape(cells)])
}

/// The parts of a puzzle that vary between these tests. The rest is a board
/// without holes, clues, or rules, answered with borders alone.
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
    alternate: bool,
    region_size: Option<u8>,
    region_shape: Value,
}

impl Parts {
    fn new(width: u8, height: u8) -> Self {
        Self {
            width,
            height,
            holes: json!([]),
            mode: "borders",
            colors: json!([]),
            edges: json!([]),
            relations: json!([]),
            areas: json!([]),
            differences: json!([]),
            shapes: json!([]),
            alternate: false,
            region_size: None,
            region_shape: Value::Null,
        }
    }

    /// The same puzzle with these shape clues instead of its own.
    fn shaped(&self, shapes: Value) -> Self {
        Self {
            shapes,
            ..self.clone()
        }
    }

    /// The same puzzle with these edge clues instead of its own.
    fn fixed(&self, edges: Value) -> Self {
        Self {
            edges,
            ..self.clone()
        }
    }

    /// The same puzzle with these area clues instead of its own.
    fn marked(&self, areas: Value) -> Self {
        Self {
            areas,
            ..self.clone()
        }
    }

    /// The same puzzle with these difference clues instead of its own.
    fn compared(&self, differences: Value) -> Self {
        Self {
            differences,
            ..self.clone()
        }
    }

    fn document(&self) -> Value {
        json!({
            "version": 7,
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
            "rules": {
                "alternate": self.alternate,
                "regionSize": self.region_size,
                "regionShape": self.region_shape,
                "runs": null,
            },
        })
    }

    /// The version 6 document of the same puzzle, which has no shape clues
    /// to carry.
    fn document_v6(&self) -> Value {
        assert_eq!(self.shapes, json!([]), "version 6 has no shape clues");
        let mut document = self.document();
        let fields = document.as_object_mut().expect("a document is an object");
        fields.remove("shapes");
        fields.insert("version".to_owned(), json!(6));
        document
    }

    fn puzzle(&self) -> Puzzle {
        puzzle(&self.document())
    }
}

/// Every answer to a borders-only puzzle, counted by hand as
/// [`common::settle`] describes.
fn settle(parts: &Parts) -> Vec<Answer> {
    common::settle(&parts.document())
}

fn status(parts: &Parts, node_limit: u64) -> Status {
    analyze(&parts.puzzle(), node_limit).status
}

/// The regions of an answer, each as its cells in ascending order, in the
/// order of their lowest cells.
fn regions(puzzle: &Puzzle, answer: &Answer) -> Vec<Vec<CellId>> {
    let mut regions: Vec<Vec<CellId>> = Vec::new();
    for cell in puzzle.grid().cells() {
        if !regions.iter().any(|region| region.contains(&cell)) {
            regions.push(region_of(answer, cell));
        }
    }
    regions
}

/// The regions of every answer, in ascending order.
fn all_regions(parts: &Parts) -> Vec<Vec<Vec<CellId>>> {
    let puzzle = parts.puzzle();
    let mut found: Vec<_> = settle(parts)
        .iter()
        .map(|answer| regions(&puzzle, answer))
        .collect();
    found.sort();
    found
}

/// The borders-only answer that divides the board into `regions`.
fn divided(puzzle: &Puzzle, regions: &[&[CellId]]) -> Answer {
    let region = |cell: CellId| regions.iter().position(|region| region.contains(&cell));
    let sides = puzzle.grid().adjacencies().into_iter();
    Answer {
        colors: vec![],
        edges: sides
            .map(|(low, high)| {
                let state = if region(low) == region(high) {
                    EdgeState::Open
                } else {
                    EdgeState::Border
                };
                (low, high, state)
            })
            .collect(),
        tiles: Vec::new(),
    }
}

/// The fewest nodes with which the search settles the puzzle, and what it
/// then reports. Every smaller budget must leave the question open.
fn least_budget(puzzle: &Puzzle) -> (u64, Status) {
    // Retrying every prefix costs quadratic work if pruning regresses.
    for node_limit in 0..1_000 {
        let analysis = analyze(puzzle, node_limit);
        if analysis.status != Status::Inconclusive {
            return (node_limit, analysis.status);
        }
    }
    panic!("expected the search to finish in fewer than 1,000 nodes");
}

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

fn decode_error(document: &Value) -> String {
    Puzzle::from_value(document)
        .expect_err("the document is invalid")
        .to_string()
}

/// The error for a version 7 document with one value replaced.
fn changed_error(parts: &Parts, pointer: &str, value: Value) -> String {
    let mut document = parts.document();
    *document
        .pointer_mut(pointer)
        .expect("the test names a place in the document") = value;
    decode_error(&document)
}

/// A shape's cells after a quarter turn, kept on the shape's grid.
fn turned(cells: &[[u8; 2]]) -> Vec<[u8; 2]> {
    let bottom = cells.iter().map(|cell| cell[1]).max().unwrap_or(0);
    cells.iter().map(|&[x, y]| [bottom - y, x]).collect()
}

/// A shape's cells moved right and down on the shape's grid.
fn moved(cells: &[[u8; 2]], right: u8, down: u8) -> Vec<[u8; 2]> {
    cells.iter().map(|&[x, y]| [x + right, y + down]).collect()
}

#[test]
fn a_tee_in_one_cell_settles_a_board_of_six() {
    // Three columns and two rows can be divided in 74 ways.
    let board = Parts::new(3, 2);
    assert_eq!(settle(&board).len(), 74);
    // A1 in a region of four leaves ten of them.
    assert_eq!(settle(&board.marked(json!([[0, 4]]))).len(), 10);

    // A tee of four cells there instead leaves one: the tee lies along the
    // top row with its stem on B2, and A2 and C2 stand alone.
    let tee = board.shaped(json!([clue(0, TEE)]));
    let upright = vec![vec![0, 1, 2, 4], vec![3], vec![5]];
    assert_eq!(all_regions(&tee), *std::slice::from_ref(&upright));

    // The marked cell says nothing about where the shape lies or which way
    // it is turned. From B1 the tee can also stand on its head.
    let middle = board.shaped(json!([clue(1, TEE)]));
    let inverted = vec![vec![0], vec![1, 3, 4, 5], vec![2]];
    assert_eq!(all_regions(&middle), [inverted, upright.clone()]);

    // A second tee at A1 describes the same region as the one at B1, and
    // only the upright tee holds both cells.
    let both = board.shaped(json!([clue(1, TEE), clue(0, TEE)]));
    assert_eq!(all_regions(&both), [upright]);
}

#[test]
fn a_shape_is_not_its_mirror_image() {
    let board = Parts::new(3, 2);
    // The bend over A1 covers A1, B1, B2 and C2, and leaves C1 and A2 alone.
    let bend = board.shaped(json!([clue(0, BEND)]));
    let only = vec![vec![0, 1, 4, 5], vec![2], vec![3]];
    assert_eq!(all_regions(&bend), *std::slice::from_ref(&only));

    // Its mirror image fits the board, but never over A1.
    let mirrored = board.shaped(json!([clue(0, BEND_MIRRORED)]));
    assert_eq!(settle(&mirrored), []);
    assert_eq!(status(&mirrored, 0), Status::None);
    // It does fit over B1, with the other two cells alone.
    let mirrored = board.shaped(json!([clue(1, BEND_MIRRORED)]));
    assert_eq!(
        all_regions(&mirrored),
        [vec![vec![0], vec![1, 2, 3, 4], vec![5]]]
    );

    // Turning the drawing or moving it on its grid changes nothing: the
    // puzzle is the same to the search, and its answers are the same.
    let mut drawing = BEND.to_vec();
    for turn in 0..4 {
        for (right, down) in [(0, 0), (3, 1), (5, 5)] {
            let drawn = moved(&drawing, right, down);
            let redrawn = board.shaped(json!([clue(0, &drawn)]));
            assert_eq!(
                all_regions(&redrawn),
                *std::slice::from_ref(&only),
                "turn {turn}"
            );
            assert_eq!(
                solve(&redrawn.puzzle(), DEFAULT_NODE_LIMIT),
                solve(&bend.puzzle(), DEFAULT_NODE_LIMIT),
                "turn {turn}"
            );
        }
        drawing = turned(&drawing);
    }
}

/// A board of three by three cells without its middle, B2: a ring of eight
/// cells and eight shared sides.
fn ring() -> Parts {
    Parts {
        holes: json!([4]),
        ..Parts::new(3, 3)
    }
}

#[test]
fn two_corners_settle_a_ring() {
    let ring = ring();
    assert_eq!(settle(&ring).len(), 248);
    // A1 and C2 in regions of three leave ten ways.
    assert_eq!(settle(&ring.marked(json!([[0, 3], [5, 3]]))).len(), 10);

    // Corners of three in both leave one: A1, B1 and A2 make one corner and
    // C2, B3 and C3 the other, with C1 and A3 alone.
    let corners = ring.shaped(json!([clue(0, CORNER), clue(5, CORNER)]));
    let only = vec![vec![0, 1, 3], vec![2], vec![5, 7, 8], vec![6]];
    assert_eq!(all_regions(&corners), [only]);

    // Either corner alone leaves the rest of the ring free.
    assert_eq!(settle(&ring.shaped(json!([clue(0, CORNER)]))).len(), 16);
    assert_eq!(settle(&ring.shaped(json!([clue(5, CORNER)]))).len(), 32);

    // With the second corner at C1 instead, the two would need the same
    // cells: the hole leaves each of them one corner of the board.
    let crowded = ring.shaped(json!([clue(0, CORNER), clue(2, CORNER)]));
    assert_eq!(settle(&crowded), []);
}

#[test]
fn a_difference_measures_the_regions_that_shapes_leave() {
    // A corner at A1 and a straight three at C2 leave A3 and B3, together or
    // apart.
    let ring = ring().shaped(json!([clue(0, CORNER), clue(5, LINE)]));
    let apart = vec![vec![0, 1, 3], vec![2, 5, 8], vec![6], vec![7]];
    let together = vec![vec![0, 1, 3], vec![2, 5, 8], vec![6, 7]];
    assert_eq!(all_regions(&ring), [apart.clone(), together.clone()]);

    // The corner has three cells, so a difference on A2-A3 says how many the
    // region of A3 has.
    let across = |difference: u8| ring.compared(json!([[3, 6, difference]]));
    assert_eq!(all_regions(&across(1)), [together]);
    assert_eq!(all_regions(&across(2)), [apart]);
    assert_eq!(settle(&across(0)), []);
}

/// Four columns and three rows without B2, with a corner at A1, a hook at
/// D2, a three at B3 and a difference of one between C1 and C2.
fn mixed() -> Parts {
    Parts {
        holes: json!([5]),
        ..Parts::new(4, 3)
    }
    .shaped(json!([clue(0, CORNER), clue(7, HOOK)]))
    .marked(json!([[9, 3]]))
    .compared(json!([[2, 6, 1]]))
}

#[test]
fn shapes_numbers_and_differences_settle_a_board_together() {
    let mixed = mixed();
    let blank = mixed
        .shaped(json!([]))
        .marked(json!([]))
        .compared(json!([]));
    assert_eq!(settle(&blank).len(), 4_612);

    let only = vec![vec![0, 1, 4], vec![2, 3, 7, 11], vec![6, 9, 10], vec![8]];
    assert_eq!(all_regions(&mixed), *std::slice::from_ref(&only));

    // Every clue is needed. Without each in turn there are more answers.
    let without = [
        mixed.shaped(json!([clue(7, HOOK)])),
        mixed.shaped(json!([clue(0, CORNER)])),
        mixed.marked(json!([])),
        mixed.compared(json!([])),
    ];
    let counts = without.map(|parts| settle(&parts).len());
    assert_eq!(counts, [8, 9, 2, 2]);

    // The mirror image of the hook fits nowhere the other clues allow.
    let mirrored = mixed.shaped(json!([clue(0, CORNER), clue(7, HOOK_MIRRORED)]));
    assert_eq!(settle(&mirrored), []);

    // A difference of three instead gives another single answer.
    let three = all_regions(&mixed.compared(json!([[2, 6, 3]])));
    assert_eq!(three.len(), 1);
    assert_ne!(three, [only]);
}

#[test]
fn clues_may_be_listed_in_any_order() {
    let mixed = mixed();
    let reversed = mixed.shaped(json!([clue(7, HOOK), clue(0, CORNER)]));
    assert_eq!(reversed.puzzle(), mixed.puzzle());
    assert_eq!(
        solve(&reversed.puzzle(), DEFAULT_NODE_LIMIT),
        solve(&mixed.puzzle(), DEFAULT_NODE_LIMIT)
    );
}

#[test]
fn marked_cells_in_one_region_must_agree() {
    let board = Parts::new(3, 2);
    // A fixed open side puts A1 and B1 in one region. Two different shapes
    // there cannot both describe it, whatever their sizes.
    let tied = board.fixed(json!([[0, 1, "open"]]));
    for (first, second) in [
        (TEE, BEND),
        (TEE, LINE),
        (BEND, BEND_MIRRORED),
        (PAIR, LINE),
    ] {
        let conflicting = tied.shaped(json!([clue(0, first), clue(1, second)]));
        assert_eq!(settle(&conflicting), [], "{}", conflicting.shapes);
        assert_eq!(status(&conflicting, 0), Status::None);
    }
    // The same shape twice, drawn differently, is one demand.
    let agreeing = tied.shaped(json!([clue(0, TEE), clue(1, &turned(TEE))]));
    assert_eq!(
        all_regions(&agreeing),
        [vec![vec![0, 1, 2, 4], vec![3], vec![5]]]
    );

    // Without the fixed side, different shapes simply lie in different
    // regions. A line at C1 would need A1, which is marked as a pair, and
    // the board is too low for it to stand.
    let apart = board.shaped(json!([clue(0, PAIR), clue(2, &turned(LINE))]));
    assert_eq!(settle(&apart), []);
    assert_eq!(status(&apart, 0), Status::None);
    // A line at A2 fills the bottom row and leaves the pair B1.
    let apart = board.shaped(json!([clue(0, PAIR), clue(3, LINE)]));
    assert_eq!(
        all_regions(&apart),
        [vec![vec![0, 1], vec![2], vec![3, 4, 5]]]
    );
    // A fixed border between cells of one shape makes them two copies.
    let twice = Parts::new(4, 1)
        .shaped(json!([clue(1, PAIR), clue(2, PAIR)]))
        .fixed(json!([[1, 2, "border"]]));
    assert_eq!(all_regions(&twice), [vec![vec![0, 1], vec![2, 3]]]);
    // Without it they may also share one.
    assert_eq!(settle(&twice.fixed(json!([]))).len(), 2);
}

#[test]
fn unmarked_regions_stay_free() {
    // A single at C1 of a row of five leaves two cells on either side, each
    // pair together or apart.
    let row = Parts::new(5, 1).shaped(json!([clue(2, SINGLE)]));
    assert_eq!(settle(&row).len(), 4);
    // A line may be drawn standing, since it may be turned.
    assert_eq!(
        settle(&row.shaped(json!([clue(0, &turned(LINE))]))).len(),
        2
    );
    // A shape with no room on the board leaves nothing, and that takes no
    // search.
    for shapes in [json!([clue(2, SQUARE)]), json!([clue(0, CORNER)])] {
        let impossible = row.shaped(shapes);
        assert_eq!(settle(&impossible), [], "{}", impossible.shapes);
        assert_eq!(status(&impossible, 0), Status::None);
    }
    // Two marked cells whose only copies overlap are settled the same way.
    let crowded = Parts::new(3, 1).shaped(json!([clue(0, PAIR), clue(1, SINGLE)]));
    assert_eq!(settle(&crowded), []);
    assert_eq!(status(&crowded, 0), Status::None);
    // Two pairs at the ends of a row of three both need the middle cell,
    // which the first one tried shows.
    let crowded = Parts::new(3, 1).shaped(json!([clue(0, PAIR), clue(2, PAIR)]));
    assert_eq!(settle(&crowded), []);
    assert_eq!(least_budget(&crowded.puzzle()), (2, Status::None));
}

#[test]
fn a_shape_stands_beside_holes_and_fixed_sides() {
    // The ring has no room for a square, and a line of three must lie along
    // one of its sides.
    let ring = ring();
    assert_eq!(settle(&ring.shaped(json!([clue(0, SQUARE)]))), []);
    assert_eq!(
        status(&ring.shaped(json!([clue(0, SQUARE)])), 0),
        Status::None
    );
    let line = ring.shaped(json!([clue(1, LINE)]));
    for answer in settle(&line) {
        assert_eq!(region_of(&answer, 1), [0, 1, 2]);
    }
    // From A1 it can run along the top or down the side. A fixed border
    // chooses, and a fixed open side chooses the other way.
    let corner = ring.shaped(json!([clue(0, LINE)]));
    let ways = |parts: &Parts| {
        let mut ways: Vec<_> = settle(parts)
            .iter()
            .map(|answer| region_of(answer, 0))
            .collect();
        ways.sort();
        ways.dedup();
        ways
    };
    assert_eq!(ways(&corner), [[0, 1, 2], [0, 3, 6]]);
    assert_eq!(ways(&corner.fixed(json!([[0, 1, "border"]]))), [[0, 3, 6]]);
    assert_eq!(ways(&corner.fixed(json!([[0, 1, "open"]]))), [[0, 1, 2]]);
    // An open side out of the shape's reach, or borders on both sides,
    // leave nothing.
    let stretched = corner.fixed(json!([[0, 1, "open"], [0, 3, "open"]]));
    assert_eq!(settle(&stretched), []);
    assert_eq!(status(&stretched, 0), Status::None);
    let cut = corner.fixed(json!([[0, 1, "border"], [0, 3, "border"]]));
    assert_eq!(settle(&cut), []);
    assert_eq!(status(&cut, 0), Status::None);
    // Cells tied by a fixed open side join the shape together or not at
    // all, and C2 is out of its reach.
    let beside = corner.fixed(json!([[2, 5, "open"]]));
    assert_eq!(ways(&beside), [[0, 3, 6]]);
}

#[test]
fn a_shape_and_a_number_in_one_region_are_both_held() {
    let board = Parts::new(3, 2);
    // A number in the marked cell itself repeats the shape's size or
    // contradicts it.
    let tee = board.shaped(json!([clue(0, TEE)]));
    assert_eq!(settle(&tee.marked(json!([[0, 4]]))).len(), 1);
    for size in [1, 3, 5] {
        let conflicting = tee.marked(json!([[0, size]]));
        assert_eq!(settle(&conflicting), [], "{size}");
        assert_eq!(status(&conflicting, 0), Status::None, "{size}");
    }
    // A number elsewhere keeps its cell out of the shape or agrees with it.
    assert_eq!(settle(&tee.marked(json!([[4, 4]]))).len(), 1);
    assert_eq!(settle(&tee.marked(json!([[4, 1]]))), []);
    assert_eq!(settle(&tee.marked(json!([[3, 1], [5, 1]]))).len(), 1);
    assert_eq!(settle(&tee.marked(json!([[3, 2]]))), []);

    // A pair at A1 with a three at B1 must run down to A2, and the three
    // has three ways to lie.
    let pair = board.shaped(json!([clue(0, PAIR)])).marked(json!([[1, 3]]));
    for answer in settle(&pair) {
        assert_eq!(region_of(&answer, 0), [0, 3]);
    }
    assert_eq!(settle(&pair).len(), 3);

    // A zero across a side gives the neighbor the shape's size, in the same
    // region or beside it.
    let zero = Parts::new(4, 1)
        .shaped(json!([clue(0, PAIR)]))
        .compared(json!([[1, 2, 0]]));
    assert_eq!(all_regions(&zero), [vec![vec![0, 1], vec![2, 3]]]);
    let zero = zero.compared(json!([[0, 1, 0]]));
    assert_eq!(settle(&zero).len(), 2);
    // And a difference above zero keeps the two cells in different copies.
    let one = Parts::new(4, 1)
        .shaped(json!([clue(0, PAIR), clue(1, PAIR)]))
        .compared(json!([[0, 1, 1]]));
    assert_eq!(settle(&one), []);
    assert_eq!(status(&one, 0), Status::None);
}

#[test]
fn a_shape_stands_beside_the_region_size_and_the_region_shape() {
    let board = Parts::new(3, 2);
    // With every region a pair, a pair in a cell asks for nothing more.
    let pairs = Parts {
        region_size: Some(2),
        ..board.clone()
    };
    assert_eq!(settle(&pairs).len(), 3);
    assert_eq!(settle(&pairs.shaped(json!([clue(4, PAIR)]))).len(), 3);
    // A shape of another size contradicts the rule.
    let conflicting = pairs.shaped(json!([clue(4, LINE)]));
    assert_eq!(settle(&conflicting), []);
    assert_eq!(status(&conflicting, 0), Status::None);

    // With every region of three cells, a corner in A1 leaves the other
    // three cells one region, and a line leaves the two rows.
    let threes = Parts {
        region_size: Some(3),
        ..board.clone()
    };
    assert_eq!(settle(&threes).len(), 3);
    assert_eq!(settle(&threes.shaped(json!([clue(0, CORNER)]))).len(), 2);
    assert_eq!(
        all_regions(&threes.shaped(json!([clue(0, LINE)]))),
        [vec![vec![0, 1, 2], vec![3, 4, 5]]]
    );
    // Corners in two cells can be one region or two.
    let corners = threes.shaped(json!([clue(0, CORNER), clue(4, CORNER)]));
    assert_eq!(settle(&corners).len(), 2);

    // With every region a corner, a corner in a cell repeats the rule
    // however it is drawn, and any other shape contradicts it, even one of
    // the same size.
    let cornered = Parts {
        region_shape: shape(CORNER),
        ..board.clone()
    };
    assert_eq!(settle(&cornered).len(), 2);
    let repeated = cornered.shaped(json!([
        clue(0, &turned(CORNER)),
        clue(5, &moved(CORNER, 2, 3))
    ]));
    assert_eq!(settle(&repeated).len(), 2);
    assert_eq!(
        solve(&repeated.puzzle(), DEFAULT_NODE_LIMIT),
        solve(&cornered.puzzle(), DEFAULT_NODE_LIMIT)
    );
    for other in [LINE, PAIR, TEE] {
        let conflicting = cornered.shaped(json!([clue(0, CORNER), clue(5, other)]));
        assert_eq!(settle(&conflicting), [], "{}", conflicting.shapes);
        assert_eq!(status(&conflicting, 0), Status::None);
    }
    // A mirror image contradicts a rule it is not a turn of.
    let bends = Parts {
        region_shape: shape(BEND),
        ..Parts::new(4, 2)
    };
    assert_eq!(
        settle(&bends.shaped(json!([clue(0, BEND)]))),
        settle(&bends)
    );
    let mirrored = bends.shaped(json!([clue(0, BEND_MIRRORED)]));
    assert_eq!(settle(&mirrored), []);
    assert_eq!(status(&mirrored, 0), Status::None);
}

#[test]
fn the_checker_names_the_marked_cell() {
    let board = Parts::new(3, 2).shaped(json!([clue(1, TEE), clue(3, SINGLE)]));
    let puzzle = board.puzzle();
    let verdict = |regions: &[&[CellId]]| check(&puzzle, &divided(&puzzle, regions));

    assert_eq!(verdict(&[&[0, 1, 2, 4], &[3], &[5]]), Ok(()));
    // The count comes first, and names the cell and both numbers.
    assert_eq!(
        verdict(&[&[0, 1, 2], &[3], &[4, 5]]),
        Err("B1 is in a region of 3 cells. Its shape has 4 cells.".to_owned())
    );
    assert_eq!(
        verdict(&[&[0], &[1], &[2], &[3], &[4], &[5]]),
        Err("B1 is in a region of 1 cell. Its shape has 4 cells.".to_owned())
    );
    // A region of the right size and the wrong outline is named by its
    // marked cell too.
    assert_eq!(
        verdict(&[&[0, 1, 3, 4], &[2], &[5]]),
        Err(
            "The region containing B1 does not match the shape in B1, which may be turned but \
             not flipped."
                .to_owned()
        )
    );
    // Clues are judged in the order of their cells, each on its own.
    assert_eq!(verdict(&[&[0, 1, 2, 4], &[3], &[5]]), Ok(()));
    assert_eq!(
        verdict(&[&[0, 3], &[1, 2, 4, 5]]),
        Err(
            "The region containing B1 does not match the shape in B1, which may be turned but \
             not flipped."
                .to_owned()
        )
    );
    assert_eq!(
        verdict(&[&[0], &[1, 3, 4, 5], &[2]]),
        Err("A2 is in a region of 4 cells. Its shape has 1 cell.".to_owned())
    );

    // Two marked cells in one region are each compared with it.
    let pair = Parts::new(3, 1).shaped(json!([clue(0, PAIR), clue(1, LINE)]));
    let puzzle = pair.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1], &[2]])),
        Err("B1 is in a region of 2 cells. Its shape has 3 cells.".to_owned())
    );
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1, 2]])),
        Err("A1 is in a region of 3 cells. Its shape has 2 cells.".to_owned())
    );

    // Earlier problems are reported first: the region shape, a number, and
    // a difference all come before a shape clue.
    let crowded = Parts {
        region_shape: shape(PAIR),
        ..Parts::new(2, 1)
    }
    .shaped(json!([clue(0, SINGLE)]))
    .marked(json!([[0, 2]]))
    .compared(json!([[0, 1, 1]]));
    let puzzle = crowded.puzzle();
    let apart = divided(&puzzle, &[&[0], &[1]]);
    let message = check(&puzzle, &apart).expect_err("no answer");
    assert!(message.contains("required shape"), "{message}");
    let crowded = Parts {
        region_shape: Value::Null,
        ..crowded
    };
    let puzzle = crowded.puzzle();
    let message = check(&puzzle, &apart).expect_err("no answer");
    assert!(message.contains("Its number calls for 2"), "{message}");
    let puzzle = crowded.marked(json!([])).puzzle();
    let message = check(&puzzle, &apart).expect_err("no answer");
    assert!(message.contains("a difference of 0"), "{message}");
    let puzzle = crowded.marked(json!([])).compared(json!([])).puzzle();
    assert_eq!(check(&puzzle, &apart), Ok(()));
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1]])),
        Err("A1 is in a region of 2 cells. Its shape has 1 cell.".to_owned())
    );
}

#[test]
fn a_shape_clue_says_nothing_about_colors() {
    // In a puzzle with both kinds of answer, every coloring goes with every
    // way of drawing the borders, shape clue or not.
    let both = Parts {
        mode: "both",
        colors: json!([[0, "yellow"]]),
        relations: json!([[0, 1, "different"], [1, 2, "same"]]),
        ..Parts::new(3, 2)
    };
    let free = confirm(&both.document());
    let tee = both.shaped(json!([clue(0, TEE)]));
    let counted = confirm(&tee.document());
    assert_eq!(counted.colorings, free.colorings);
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (8, 1));
    // The marked cell may carry a fixed color and a number as well.
    let crowded = tee.marked(json!([[0, 4]]));
    let counted = confirm(&crowded.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (8, 1));

    // With alternating colors the one coloring that starts yellow remains,
    // and the shape still decides the borders alone.
    let alternating = Parts {
        alternate: true,
        relations: json!([]),
        ..tee.clone()
    };
    let counted = confirm(&alternating.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (1, 1));
    assert_eq!(
        analyze(&alternating.puzzle(), DEFAULT_NODE_LIMIT).status,
        Status::Unique
    );

    // A shape with no room leaves no answer however many colorings there
    // are, and colors that contradict each other leave none whatever the
    // shape.
    let impossible = both.shaped(json!([clue(0, BEND_MIRRORED)]));
    let counted = confirm(&impossible.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (8, 0));
    assert_eq!(status(&impossible, 0), Status::None);
    let clashing = Parts {
        relations: json!([[0, 1, "different"], [1, 2, "same"], [0, 3, "same"]]),
        colors: json!([[0, "yellow"], [3, "blue"]]),
        ..tee
    };
    let counted = confirm(&clashing.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (0, 1));
}

/// The largest board, eight by eight.
fn largest() -> Parts {
    Parts::new(8, 8)
}

/// The outer ring of an eight by eight grid, 28 cells, as a shape.
fn frame() -> Vec<[u8; 2]> {
    let cells = (0..8).flat_map(|y| (0..8).map(move |x| [x, y]));
    cells
        .filter(|&[x, y]| x == 0 || y == 0 || x == 7 || y == 7)
        .collect()
}

/// A rectangle of cells as a shape.
fn block(width: u8, height: u8) -> Vec<[u8; 2]> {
    (0..height)
        .flat_map(|y| (0..width).map(move |x| [x, y]))
        .collect()
}

#[test]
fn a_large_shape_in_the_last_cell_does_not_cost_the_whole_search() {
    // H8 is the last cell of the largest board. A shape of all 64 cells
    // there is settled with the first region tried: one node to begin and
    // one for the region.
    let whole = largest().shaped(json!([clue(63, &block(8, 8))]));
    let puzzle = whole.puzzle();
    assert_eq!(least_budget(&puzzle), (2, Status::Unique));
    let answer = &analyze(&puzzle, 2).solutions[0];
    assert_eq!(region_of(answer, 0).len(), 64);

    // The frame around the board, marked at H8, with the 36 cells inside
    // marked as one square at G7: one answer, found and proved in a handful
    // of nodes although both marked cells come last.
    let framed = largest().shaped(json!([clue(63, &frame()), clue(54, &block(6, 6))]));
    let puzzle = framed.puzzle();
    let (nodes, status) = least_budget(&puzzle);
    assert_eq!(status, Status::Unique);
    assert!(nodes <= 4, "{nodes} nodes");
    let answer = &analyze(&puzzle, nodes).solutions[0];
    assert_eq!(region_of(answer, 63).len(), 28);
    assert_eq!(region_of(answer, 54).len(), 36);
    assert_eq!(region_of(answer, 0), region_of(answer, 63));

    // With the inside left free there are many answers, and two are found
    // at once. With too few nodes the search says so.
    let open = largest().shaped(json!([clue(63, &frame())]));
    let (nodes, status) = least_budget(&open.puzzle());
    assert_eq!(status, Status::Multiple);
    assert!(nodes <= 80, "{nodes} nodes");
    for answer in analyze(&open.puzzle(), nodes).solutions {
        assert_eq!(region_of(&answer, 63).len(), 28);
    }

    // A frame that cannot lie around the board is ruled out without search:
    // a fixed border across it, a hole under it, or a second shape in its
    // way.
    let barred = [
        open.fixed(json!([[0, 1, "border"]])),
        Parts {
            holes: json!([3]),
            ..open.clone()
        },
        open.shaped(json!([clue(63, &frame()), clue(0, SINGLE)])),
        largest()
            .shaped(json!([clue(63, &block(8, 7))]))
            .fixed(json!([[55, 63, "border"]])),
    ];
    for parts in barred {
        let found = analyze(&parts.puzzle(), 0).status;
        assert_eq!(found, Status::None, "{}", parts.document());
    }

    // A large shape that leaves a choice: seven rows of eight at H8 cover
    // all but the top row, or turned, all but the left column. The cells
    // left over are free, so the puzzle has many answers. An eight at B1
    // rules out the turned copy and makes the top row one region.
    let rows = largest().shaped(json!([clue(63, &block(8, 7))]));
    let (nodes, status) = least_budget(&rows.puzzle());
    assert_eq!(status, Status::Multiple);
    assert!(nodes <= 20, "{nodes} nodes");
    let rows = rows.marked(json!([[1, 8]]));
    let (nodes, status) = least_budget(&rows.puzzle());
    assert_eq!(status, Status::Unique);
    assert!(nodes <= 40, "{nodes} nodes");
    let answer = &analyze(&rows.puzzle(), nodes).solutions[0];
    assert_eq!(region_of(answer, 0), (0..8).collect::<Vec<_>>());
    assert_eq!(region_of(answer, 63), (8..64).collect::<Vec<_>>());
}

#[test]
fn small_shapes_far_from_the_first_cell_are_placed_first() {
    // A corner at H8 of the largest board with every region of three cells:
    // 64 cells cannot be divided into threes, which the sizes show at once.
    let threes = Parts {
        region_size: Some(3),
        ..largest()
    }
    .shaped(json!([clue(63, CORNER)]));
    assert_eq!(status(&threes, 0), Status::None);

    // On seven by seven with a hole there are 48 cells. A hook in G7 and
    // every region of four cells: the search has answers to find, and finds
    // two without wandering.
    let fours = Parts {
        region_size: Some(4),
        holes: json!([0]),
        ..Parts::new(7, 7)
    }
    .shaped(json!([clue(48, HOOK)]));
    let puzzle = fours.puzzle();
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    for answer in &analysis.solutions {
        let around: Vec<_> = region_of(answer, 48);
        assert_eq!(around.len(), 4);
    }

    // Shapes that fill a board leave one answer however late their cells
    // come: four squares of sixteen marked at their far corners. Each has
    // sixteen ways to lie over its cell, and all but one take the room
    // another needs.
    let squares = largest().shaped(json!([
        clue(27, &block(4, 4)),
        clue(31, &block(4, 4)),
        clue(59, &block(4, 4)),
        clue(63, &block(4, 4)),
    ]));
    let (nodes, status) = least_budget(&squares.puzzle());
    assert_eq!(status, Status::Unique);
    assert!(nodes <= 8, "{nodes} nodes");
}

#[test]
fn a_search_for_shapes_that_cannot_finish_is_inconclusive() {
    // The mixed board has one answer. Too small a budget finds nothing or
    // finds it without proof, and never calls it unique.
    let mixed = mixed();
    let puzzle = mixed.puzzle();
    let (nodes, status) = least_budget(&puzzle);
    assert_eq!(status, Status::Unique);
    assert!(nodes > 1, "{nodes} nodes");
    let unique = analyze(&puzzle, nodes).solutions;
    for node_limit in 0..nodes {
        let analysis = analyze(&puzzle, node_limit);
        assert_eq!(analysis.status, Status::Inconclusive, "{node_limit} nodes");
        assert!(
            analysis.solutions.is_empty() || analysis.solutions == unique,
            "{node_limit} nodes"
        );
    }

    // A host is told the same.
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": mixed.document(), "limit": 1 })),
        json!({ "status": "inconclusive", "solutions": [] })
    );
}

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

    fn pick<T: Copy>(&mut self, choices: &[T]) -> T {
        let count = u64::try_from(choices.len()).expect("few choices");
        let index = usize::try_from(self.below(count)).expect("a small index");
        choices[index]
    }
}

/// Boards with at most twelve shared sides, so that every combination of
/// borders can be tried: rows, rectangles, and boards with cells cut out.
const BOARDS: [(u8, u8, &[u8]); 10] = [
    (4, 1, &[]),
    (1, 5, &[]),
    (2, 2, &[]),
    (3, 2, &[]),
    (2, 3, &[]),
    (4, 2, &[]),
    (3, 3, &[4]),
    (3, 3, &[0, 8]),
    (4, 2, &[5]),
    (3, 3, &[]),
];

/// The shapes the arbitrary clues are drawn from: symmetric ones, both of a
/// mirrored pair, and one with five cells.
const SHAPES: [Cells; 11] = [
    SINGLE,
    PAIR,
    LINE,
    CORNER,
    SQUARE,
    TEE,
    BEND,
    BEND_MIRRORED,
    HOOK,
    HOOK_MIRRORED,
    &[[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
];

/// The cells of a region as a shape, drawn somewhere on the shape's grid and
/// turned some number of times.
fn drawn(sequence: &mut Sequence, width: u8, region: &[CellId]) -> Vec<[u8; 2]> {
    let mut cells: Vec<[u8; 2]> = region
        .iter()
        .map(|&cell| {
            let width = CellId::from(width);
            [cell % width, cell / width].map(|place| u8::try_from(place).expect("a small board"))
        })
        .collect();
    for _ in 0..sequence.below(4) {
        // Turning needs the drawing against the top of the grid.
        let top = cells.iter().map(|cell| cell[1]).min().unwrap_or(0);
        cells = turned(&moved_up(&cells, top));
    }
    cells
}

fn moved_up(cells: &[[u8; 2]], up: u8) -> Vec<[u8; 2]> {
    cells.iter().map(|&[x, y]| [x, y - up]).collect()
}

/// A puzzle with shape clues on one of the [`BOARDS`]. Half the puzzles take
/// their shapes, numbers, differences, and fixed sides from one way of
/// dividing the blank board, which keeps them solvable; the rest get
/// arbitrary ones, which often conflict.
fn random_puzzle(sequence: &mut Sequence, round: usize) -> Parts {
    let (width, height, holes) = BOARDS[round % BOARDS.len()];
    let blank = Parts {
        holes: json!(holes),
        // Every seventh puzzle also sets one size for all regions, and every
        // eleventh one shape.
        region_size: (round % 7 == 3).then_some(if round.is_multiple_of(2) { 2 } else { 3 }),
        region_shape: match round % 11 {
            5 => shape(PAIR),
            9 => shape(CORNER),
            _ => Value::Null,
        },
        ..Parts::new(width, height)
    };
    let puzzle = blank.puzzle();
    // With a rule about every region, a division that follows it, where the
    // board has one.
    let followed = divisions(&blank.document());
    let source = (round.is_multiple_of(2) && !followed.is_empty())
        .then(|| answer_of(&puzzle, 0, sequence.pick(&followed)));

    let mut shapes = Vec::new();
    let mut areas = Vec::new();
    for cell in puzzle.grid().cells() {
        if sequence.chance(3) {
            let cells = match &source {
                Some(answer) => drawn(sequence, width, &region_of(answer, cell)),
                None => sequence.pick(&SHAPES).to_vec(),
            };
            shapes.push(clue(cell, &cells));
        }
        if sequence.chance(8) {
            let size = match &source {
                Some(answer) => region_of(answer, cell).len(),
                None => usize::try_from(sequence.below(4)).expect("a small size") + 1,
            };
            areas.push(json!([cell, size]));
        }
    }
    // Shape clues may come in any order.
    if sequence.chance(2) {
        shapes.reverse();
    }
    let mut differences = Vec::new();
    let mut edges = Vec::new();
    for (index, (low, high)) in puzzle.grid().adjacencies().into_iter().enumerate() {
        if sequence.chance(8) {
            let difference = match &source {
                Some(answer) if answer.edges[index].2 == EdgeState::Open => 0,
                Some(answer) => region_of(answer, low)
                    .len()
                    .abs_diff(region_of(answer, high).len()),
                None => usize::try_from(sequence.below(3)).expect("a small difference"),
            };
            differences.push(json!([low, high, difference]));
        }
        if sequence.chance(8) {
            let state = match &source {
                Some(answer) => answer.edges[index].2,
                None if sequence.chance(2) => EdgeState::Open,
                None => EdgeState::Border,
            };
            edges.push(json!([low, high, state.name()]));
        }
    }
    blank
        .shaped(json!(shapes))
        .marked(json!(areas))
        .compared(json!(differences))
        .fixed(json!(edges))
}

/// With too few nodes to finish, the search says so. It never reports a
/// status the count contradicts or an answer that is not one.
fn small_budgets_never_guess(parts: &Parts, answers: &[Answer], round: usize) {
    let puzzle = parts.puzzle();
    let expected = match answers.len() {
        0 => Status::None,
        1 => Status::Unique,
        _ => Status::Multiple,
    };
    for node_limit in [0, 1, 2, 3, 5, 8, 13, 21, 34] {
        let analysis = analyze(&puzzle, node_limit);
        if analysis.status != Status::Inconclusive {
            assert_eq!(
                analysis.status,
                expected,
                "with {node_limit} nodes in round {round}: {}",
                parts.document()
            );
        }
        for answer in &analysis.solutions {
            assert!(
                answers.contains(answer),
                "{answer:?} with {node_limit} nodes in round {round}: {}",
                parts.document()
            );
        }
    }
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_when_cells_have_shapes() {
    let mut sequence = Sequence(2711);
    let mut seen = [0_usize; 3];
    let mut clued = 0;
    let mut several = 0;

    for round in 0..900 {
        let parts = random_puzzle(&mut sequence, round);
        // `settle` judges every combination of borders from the document
        // alone, and holds the checker and the solver to what it finds.
        let answers = settle(&parts);
        small_budgets_never_guess(&parts, &answers, round);
        seen[answers.len().min(2)] += 1;
        let count = parts.shapes.as_array().map_or(0, Vec::len);
        clued += usize::from(count > 0);
        several += usize::from(count > 1);
    }

    // The comparison means little unless every outcome came up often, on
    // puzzles that have shape clues, often several.
    assert!(seen.iter().all(|&times| times >= 90), "{seen:?}");
    assert!(clued >= 700, "{clued}");
    assert!(several >= 400, "{several}");
}

#[test]
fn every_pair_of_shapes_on_a_small_board_is_counted() {
    // Every choice of two marked cells and two shapes on three by two, and
    // on the ring with a fixed open side, against the count.
    let boards = [Parts::new(3, 2), ring().fixed(json!([[0, 1, "open"]]))];
    let mut seen = [0_usize; 3];
    for board in boards {
        let cells: Vec<CellId> = board.puzzle().grid().cells().collect();
        for (index, &first) in cells.iter().enumerate() {
            for &second in &cells[index + 1..] {
                for (number, one) in SHAPES.iter().enumerate() {
                    // Half the pairs of shapes, by turns, keep this quick.
                    for other in SHAPES.iter().skip(number % 2).step_by(2) {
                        let parts = board.shaped(json!([clue(first, one), clue(second, other)]));
                        seen[settle(&parts).len().min(2)] += 1;
                    }
                }
            }
        }
    }
    assert!(seen.iter().all(|&times| times >= 20), "{seen:?}");
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_with_shapes_and_colors() {
    let mut sequence = Sequence(2713);
    let mut seen = [0_usize; 3];
    for round in 0..300 {
        let mut parts = random_puzzle(&mut sequence, round);
        if parts.puzzle().grid().cells().count() > 8 {
            continue;
        }
        parts.mode = "both";
        let cells: Vec<CellId> = parts.puzzle().grid().cells().collect();
        let mut colors = Vec::new();
        for &cell in &cells {
            if sequence.chance(2) {
                colors.push(json!([cell, sequence.pick(&["blue", "yellow"])]));
            }
        }
        parts.colors = json!(colors);
        parts.alternate = sequence.chance(2);
        let counted = confirm(&parts.document());
        seen[counted.answers().min(2)] += 1;
    }
    assert!(seen.iter().all(|&times| times >= 8), "{seen:?}");
}

#[test]
fn a_puzzle_without_shape_clues_is_solved_as_before() {
    // The version 7 document with an empty list is the version 6 puzzle, and
    // the search spends its budget on it in exactly the same way, with or
    // without numbers, differences and rules about its regions.
    let mut sequence = Sequence(2717);
    for round in 0..200 {
        let parts = random_puzzle(&mut sequence, round).shaped(json!([]));
        let (newer, older) = (parts.puzzle(), puzzle(&parts.document_v6()));
        assert_eq!(newer, older, "round {round}");
        assert_eq!(newer.shape_clues(), []);
        for node_limit in [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, DEFAULT_NODE_LIMIT] {
            assert_eq!(
                solve(&newer, node_limit),
                solve(&older, node_limit),
                "with {node_limit} nodes in round {round}: {}",
                parts.document()
            );
        }
    }

    // So does it on a larger blank board, where two answers are found long
    // before the ways to divide it could be listed.
    let blank = Parts::new(6, 6);
    let (nodes, status) = least_budget(&blank.puzzle());
    assert_eq!(status, Status::Multiple);
    assert_eq!(least_budget(&puzzle(&blank.document_v6())), (nodes, status));
}

#[test]
fn version_7_adds_shape_clues() {
    let ring = ring().shaped(json!([clue(5, CORNER), clue(0, &moved(TEE, 4, 6))]));
    let puzzle = ring.puzzle();
    assert_eq!(puzzle.answer_mode(), AnswerMode::Borders);

    // The clues are kept by cell, whatever order the document lists them in.
    let clues = puzzle.shape_clues();
    assert_eq!(clues.len(), 2);
    assert_eq!((clues[0].0, clues[1].0), (0, 5));
    let cells = |index: usize| -> Vec<(u8, u8)> { clues[index].1.cells().collect() };
    // A shape keeps the cells it was drawn with, as a region shape does.
    assert_eq!(cells(0), [(4, 6), (5, 6), (6, 6), (5, 7)]);
    assert_eq!(cells(1), [(0, 0), (0, 1), (1, 1)]);
    assert_eq!(clues[0].1.cell_count(), 4);
    assert_eq!(clues[0].1.transformations(), Transformations::Rotations);

    // A marked cell may also carry a number and, where answers have colors,
    // a fixed color, and its sides fixed states and differences.
    let crowded = Parts {
        mode: "both",
        colors: json!([[0, "blue"]]),
        ..ring
            .marked(json!([[0, 4]]))
            .fixed(json!([[0, 1, "open"]]))
            .compared(json!([[0, 1, 0]]))
    };
    let puzzle = crowded.puzzle();
    assert_eq!(puzzle.shape_clues().len(), 2);
    assert_eq!(puzzle.area_clues(), [(0, 4)]);

    // The list is required, and may be empty.
    let empty = ring.shaped(json!([]));
    assert_eq!(empty.puzzle().shape_clues(), []);
    let mut missing = ring.document();
    missing
        .as_object_mut()
        .expect("a document is an object")
        .remove("shapes");
    assert_eq!(decode_error(&missing), "puzzle: missing field \"shapes\"");

    // A shape that fits nowhere is still a puzzle. It has no answers.
    let large = ring.shaped(json!([clue(0, &block(8, 8))]));
    assert_eq!(large.puzzle().shape_clues()[0].1.cell_count(), 64);
    assert_eq!(status(&large, 0), Status::None);
}

#[test]
fn the_version_decides_whether_a_puzzle_has_shape_clues() {
    let row = Parts::new(3, 1);
    // A version 6 document is the version 7 puzzle without shape clues.
    assert_eq!(puzzle(&row.document_v6()), row.puzzle());

    // No earlier version has the field, empty or not.
    let older = [
        json!({
            "version": 1, "title": "", "width": 3, "height": 1, "holes": [],
            "colors": [], "edges": [],
            "rules": { "alternate": false, "regionSize": null },
        }),
        json!({
            "version": 2, "title": "", "width": 3, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "rules": { "alternate": false, "regionSize": null },
        }),
        json!({
            "version": 3, "title": "", "width": 3, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "rules": { "alternate": false, "regionSize": null, "regionShape": null },
        }),
        json!({
            "version": 4, "title": "", "width": 3, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "rules": {
                "alternate": false, "regionSize": null, "regionShape": null, "runs": null,
            },
        }),
        json!({
            "version": 5, "title": "", "width": 3, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "areas": [],
            "rules": {
                "alternate": false, "regionSize": null, "regionShape": null, "runs": null,
            },
        }),
        row.document_v6(),
    ];
    for document in older {
        assert!(Puzzle::from_value(&document).is_ok(), "{document}");
        for shapes in [json!([]), json!([clue(0, PAIR)])] {
            let mut document = document.clone();
            document["shapes"] = shapes;
            assert_eq!(
                decode_error(&document),
                "puzzle: unknown field \"shapes\"",
                "{document}"
            );
        }
    }

    // A version 7 document cannot be relabeled as an older or a newer one.
    assert_eq!(
        changed_error(&row, "/version", json!(6)),
        "puzzle: unknown field \"shapes\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(8)),
        "puzzle: missing field \"counts\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(11)),
        "puzzle.version: expected a color or region puzzle, found a digit puzzle"
    );
}

#[test]
fn shape_clue_errors_name_the_place_and_the_problem() {
    let ring = ring();
    let error = |shapes: Value| changed_error(&ring, "/shapes", shapes);

    assert_eq!(
        error(json!(null)),
        "puzzle.shapes: expected an array, found null"
    );
    assert_eq!(
        error(json!({})),
        "puzzle.shapes: expected an array, found an object"
    );
    assert_eq!(
        error(json!([7])),
        "puzzle.shapes[0]: expected an array, found a number"
    );
    assert_eq!(
        error(json!([[0]])),
        "puzzle.shapes[0]: expected an array of 2 items, found 1"
    );
    assert_eq!(
        error(json!([[0, shape(PAIR), 1]])),
        "puzzle.shapes[0]: expected an array of 2 items, found 3"
    );

    // The cell is an active cell of the board.
    assert_eq!(
        error(json!([clue(0, PAIR), ["0", shape(PAIR)]])),
        "puzzle.shapes[1][0]: expected a whole number, found a string"
    );
    assert_eq!(
        error(json!([[9, shape(PAIR)]])),
        "puzzle.shapes[0][0]: cell 9 is outside the 3x3 grid, whose cell IDs run from 0 to 8"
    );
    assert_eq!(
        error(json!([[4, shape(PAIR)]])),
        "puzzle.shapes[0][0]: cell 4 is a hole"
    );
    assert_eq!(
        error(json!([[1.5, shape(PAIR)]])),
        "puzzle.shapes[0][0]: expected a whole number from 0 to 9007199254740991, found 1.5"
    );

    // The shape is read as a region shape is, and is never null.
    assert_eq!(
        error(json!([[0, null]])),
        "puzzle.shapes[0][1]: expected an object, found null"
    );
    assert_eq!(
        error(json!([[0, [[0, 0]]]])),
        "puzzle.shapes[0][1]: expected an object, found an array"
    );
    assert_eq!(
        error(json!([[0, { "cells": [[0, 0]] }]])),
        "puzzle.shapes[0][1]: missing field \"transformations\""
    );
    assert_eq!(
        error(json!([[0, { "transformations": "rotations" }]])),
        "puzzle.shapes[0][1]: missing field \"cells\""
    );
    assert_eq!(
        error(json!([[0, { "cells": [[0, 0]], "transformations": "rotations", "flip": true }]])),
        "puzzle.shapes[0][1]: unknown field \"flip\""
    );
    assert_eq!(
        error(json!([[0, { "cells": [], "transformations": "rotations" }]])),
        "puzzle.shapes[0][1].cells: a region shape needs at least one cell"
    );
    assert_eq!(
        error(
            json!([clue(0, PAIR), [1, { "cells": [[0, 0], [8, 0]], "transformations": "rotations" }]])
        ),
        "puzzle.shapes[1][1].cells[1][0]: expected a whole number from 0 to 7, found 8"
    );
    assert_eq!(
        error(json!([[0, { "cells": [[0, 0], [0, 0]], "transformations": "rotations" }]])),
        "puzzle.shapes[0][1].cells[1]: shape cell [0, 0] is listed more than once"
    );
    assert_eq!(
        error(json!([[0, { "cells": [[0, 0], [1, 1]], "transformations": "rotations" }]])),
        "puzzle.shapes[0][1].cells: the cells of a shape must join into one piece through \
         shared sides; cell [1, 1] is not joined to cell [0, 0]"
    );
    assert_eq!(
        error(json!([[0, { "cells": [[0, 0]], "transformations": "reflections" }]])),
        "puzzle.shapes[0][1].transformations: expected \"rotations\", found \"reflections\""
    );

    // A cell has one shape at most, the same or another.
    assert_eq!(
        error(json!([clue(0, PAIR), clue(1, PAIR), clue(0, PAIR)])),
        "puzzle.shapes[2]: cell 0 already has a shape clue"
    );
    assert_eq!(
        error(json!([clue(8, PAIR), clue(8, LINE)])),
        "puzzle.shapes[1]: cell 8 already has a shape clue"
    );
}

#[test]
fn a_colors_only_puzzle_has_no_shape_clues() {
    // Its answers have no regions for a shape to describe.
    let colors = Parts {
        mode: "colors",
        ..Parts::new(2, 2)
    };
    assert_eq!(colors.puzzle().shape_clues(), []);
    assert_eq!(
        decode_error(
            &colors
                .shaped(json!([clue(0, PAIR), clue(3, SINGLE)]))
                .document()
        ),
        "puzzle.shapes: expected no shape clues because answerMode is \"colors\", found 2"
    );
    // The other two modes take them.
    for mode in ["borders", "both"] {
        let parts = Parts {
            mode,
            ..colors.clone()
        };
        let puzzle = parts.shaped(json!([clue(0, PAIR)])).puzzle();
        assert_eq!(puzzle.shape_clues().len(), 1);
    }
}

#[test]
fn requests_about_version_7_puzzles_keep_the_agreed_shape() {
    let board = Parts::new(3, 2).shaped(json!([clue(0, TEE)]));
    let answer = json!({
        "colors": [],
        "edges": [
            [0, 1, "open"], [0, 3, "border"], [1, 2, "open"], [1, 4, "open"],
            [2, 5, "border"], [3, 4, "border"], [4, 5, "border"],
        ],
    });
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": board.document() })),
        json!({ "status": "unique", "solutions": [answer] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": board.document(), "answer": answer })),
        json!({ "status": "valid" })
    );

    // An answer keeps its two lists and nothing else. The shapes belong to
    // the puzzle.
    let mut flat = answer.clone();
    flat["edges"][3] = json!([1, 4, "border"]);
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": board.document(), "answer": flat })),
        json!({
            "status": "invalid",
            "message": "A1 is in a region of 3 cells. Its shape has 4 cells.",
        })
    );
    let mut with_shapes = answer.clone();
    with_shapes["shapes"] = board.shapes.clone();
    assert_eq!(
        request(&json!({
            "op": "check", "puzzle": board.document(), "answer": with_shapes,
        })),
        json!({ "status": "error", "message": "answer: unknown field \"shapes\"" })
    );

    // From B1 the tee has two ways, and its mirrored neighbor at A1 none,
    // however small the budget.
    let middle = board.shaped(json!([clue(1, TEE)]));
    let response = request(&json!({ "op": "solve", "puzzle": middle.document() }));
    assert_eq!(response["status"], "multiple");
    let mirrored = board.shaped(json!([clue(0, BEND_MIRRORED)]));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": mirrored.document(), "limit": 1 })),
        json!({ "status": "none", "solutions": [] })
    );

    // A malformed clue makes the request an error, in either operation.
    let message = "puzzle.shapes[0][1]: expected an object, found null";
    let malformed = board.shaped(json!([[0, null]])).document();
    for operation in [
        json!({ "op": "solve", "puzzle": malformed }),
        json!({ "op": "check", "puzzle": malformed, "answer": answer }),
    ] {
        assert_eq!(
            request(&operation),
            json!({ "status": "error", "message": message })
        );
    }
}
