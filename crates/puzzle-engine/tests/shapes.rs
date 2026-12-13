//! Version 3 puzzles: regions that must all match one shape, moved anywhere
//! and turned by quarter turns but never mirrored.
//!
//! Most of these tests enumerate the answers independently. `common::settle` tries
//! every combination of borders and judges each one from the puzzle document,
//! and `common::coverings` lays copies of the shape on boards too large for
//! that. Neither uses the engine's checker or solver, so the counts say how
//! many answers there are whichever of them a search happens to find first.
//!
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use common::{analyze, coverings, puzzle, region_of};
use puzzle_engine::{Answer, CellId, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, check};
use serde_json::{Value, json};

use Color::{Blue, Yellow};
use EdgeState::{Border, Open};

/// Three cells around a corner. Turning it gives its own mirror image.
///
/// ```text
/// X.
/// XX
/// ```
const CORNER: &[[u8; 2]] = &[[0, 0], [0, 1], [1, 1]];

/// Two and three cells in a line, which look the same after a half turn.
const PAIR: &[[u8; 2]] = &[[0, 0], [1, 0]];
const BAR: &[[u8; 2]] = &[[0, 0], [1, 0], [2, 0]];

/// Four cells in a block, which looks the same after every turn.
const SQUARE: &[[u8; 2]] = &[[0, 0], [1, 0], [0, 1], [1, 1]];

/// A line of three cells with a fourth beside one end. No turn of it gives
/// its mirror image, [`MIRRORED_HOOK`].
///
/// ```text
/// X.      .X
/// X.      .X
/// XX      XX
/// ```
const HOOK: &[[u8; 2]] = &[[0, 0], [0, 1], [0, 2], [1, 2]];
const MIRRORED_HOOK: &[[u8; 2]] = &[[1, 0], [1, 1], [0, 2], [1, 2]];

/// Eight cells around one that is left out.
const RING: &[[u8; 2]] = &[
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [1, 2],
    [2, 2],
];

fn shape(cells: &[[u8; 2]]) -> Value {
    json!({ "cells": cells, "transformations": "rotations" })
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
            alternate: false,
            region_size: None,
            region_shape: Value::Null,
        }
    }

    /// The same board divided into copies of the shape with these cells.
    fn shaped(&self, cells: &[[u8; 2]]) -> Self {
        Self {
            region_shape: shape(cells),
            ..self.clone()
        }
    }

    fn document(&self) -> Value {
        json!({
            "version": 3,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "answerMode": self.mode,
            "colors": self.colors,
            "edges": self.edges,
            "relations": [],
            "rules": {
                "alternate": self.alternate,
                "regionSize": self.region_size,
                "regionShape": self.region_shape,
            },
        })
    }

    fn puzzle(&self) -> Puzzle {
        puzzle(&self.document())
    }
}

fn status(parts: &Parts) -> Status {
    analyze(&parts.puzzle(), DEFAULT_NODE_LIMIT).status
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

/// Every answer to a borders-only puzzle, counted by hand as
/// [`common::settle`] describes.
fn settle(parts: &Parts) -> Vec<Answer> {
    common::settle(&parts.document())
}

/// The region of cell 0 in each answer, in ascending order.
fn regions_of_first_cell(answers: &[Answer]) -> Vec<Vec<CellId>> {
    let mut found: Vec<_> = answers.iter().map(|answer| region_of(answer, 0)).collect();
    found.sort();
    found
}

#[test]
fn a_rectangle_of_six_cells_divides_into_corners_two_ways() {
    // Two rows of three: seven shared sides, so 128 ways to draw borders.
    let rectangle = Parts::new(3, 2);
    assert_eq!(rectangle.puzzle().grid().adjacencies().len(), 7);

    // Regions of three cells alone allow the two rows as well.
    let threes = Parts {
        region_size: Some(3),
        ..rectangle.clone()
    };
    assert_eq!(
        regions_of_first_cell(&settle(&threes)),
        [[0, 1, 2], [0, 1, 3], [0, 3, 4]]
    );

    // A row is not a corner, which leaves the two ways that fit corners
    // together.
    let corners = rectangle.shaped(CORNER);
    assert_eq!(
        regions_of_first_cell(&settle(&corners)),
        [[0, 1, 3], [0, 3, 4]]
    );

    // Tying the first two cells together picks one of them.
    let pinned = Parts {
        edges: json!([[0, 1, "open"]]),
        ..corners.clone()
    };
    let answers = settle(&pinned);
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&pinned.puzzle(), &answers[0]),
        [[0, 1, 3], [2, 4, 5]]
    );

    // Tying the third cell to them as well asks for a row, which no corner
    // is. The clues alone show it, without a search.
    let straight = Parts {
        edges: json!([[0, 1, "open"], [1, 2, "open"]]),
        ..corners
    };
    assert_eq!(settle(&straight), []);
    assert_eq!(analyze(&straight.puzzle(), 0).status, Status::None);
}

#[test]
fn only_one_of_seven_partitions_into_threes_has_the_required_shape() {
    // A square of sixteen cells without its upper left quarter:
    //
    //      .  .  2  3
    //      .  .  6  7
    //      8  9 10 11
    //     12 13 14 15
    let board = Parts {
        holes: json!([0, 1, 4, 5]),
        ..Parts::new(4, 4)
    };
    let threes = Parts {
        region_size: Some(3),
        ..board.clone()
    };
    let corners = board.shaped(CORNER);

    let partitions = settle(&threes);
    assert_eq!(partitions.len(), 7);
    let answers = settle(&corners);
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&corners.puzzle(), &answers[0]),
        [[2, 3, 7], [6, 9, 10], [8, 12, 13], [11, 14, 15]]
    );
    let analysis = analyze(&corners.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions, answers);

    // Test all seven partitions, regardless of which two the size-only
    // solver happens to return as witnesses for ambiguity.
    let puzzle = corners.puzzle();
    let matching: Vec<_> = partitions
        .into_iter()
        .filter(|answer| check(&puzzle, answer).is_ok())
        .collect();
    assert_eq!(matching, answers);
}

#[test]
fn a_mirror_image_does_not_match() {
    // Boards with the outline of the hook as it is drawn, of the hook after a
    // quarter turn, and of the mirror image of each.
    let upright = Parts {
        holes: json!([1, 3]),
        ..Parts::new(2, 3)
    };
    let turned = Parts {
        holes: json!([4, 5]),
        ..Parts::new(3, 2)
    };
    let upright_mirrored = Parts {
        holes: json!([0, 2]),
        ..Parts::new(2, 3)
    };
    let turned_mirrored = Parts {
        holes: json!([3, 4]),
        ..Parts::new(3, 2)
    };
    for board in [&upright, &turned] {
        assert_eq!(settle(&board.shaped(HOOK)).len(), 1);
        assert_eq!(settle(&board.shaped(MIRRORED_HOOK)), []);
    }
    for board in [&upright_mirrored, &turned_mirrored] {
        assert_eq!(settle(&board.shaped(HOOK)), []);
        assert_eq!(settle(&board.shaped(MIRRORED_HOOK)).len(), 1);
    }

    // Two rows of four divide into two regions of four cells in four ways:
    // rows, blocks, hooks, and mirrored hooks.
    //
    //     0 1 2 3
    //     4 5 6 7
    let rows = Parts::new(4, 2);
    let fours = Parts {
        region_size: Some(4),
        ..rows.clone()
    };
    assert_eq!(
        regions_of_first_cell(&settle(&fours)),
        [
            vec![0, 1, 2, 3],
            vec![0, 1, 2, 4],
            vec![0, 1, 4, 5],
            vec![0, 4, 5, 6]
        ]
    );
    // Each hook allows its own way and not the other's.
    let hooks = rows.shaped(HOOK);
    let answers = settle(&hooks);
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&hooks.puzzle(), &answers[0]),
        [[0, 1, 2, 4], [3, 5, 6, 7]]
    );
    let mirrored = rows.shaped(MIRRORED_HOOK);
    let answers = settle(&mirrored);
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&mirrored.puzzle(), &answers[0]),
        [[0, 4, 5, 6], [1, 2, 3, 7]]
    );
}

#[test]
fn a_shape_that_looks_the_same_after_a_turn_is_not_counted_again() {
    // Each count below is exact. A search that laid a shape once for every
    // turn would reach the same division more than once and report several
    // answers where there is one.

    // One cell looks the same after every turn, and so does a block of four.
    let single: &[[u8; 2]] = &[[0, 0]];
    for board in [Parts::new(1, 1), Parts::new(3, 2), Parts::new(3, 3)] {
        let answers = settle(&board.shaped(single));
        assert_eq!(answers.len(), 1);
        assert!(
            answers[0]
                .edges
                .iter()
                .all(|&(_, _, state)| state == Border)
        );
    }
    assert_eq!(settle(&Parts::new(2, 2).shaped(SQUARE)).len(), 1);
    let blocks = Parts::new(4, 2).shaped(SQUARE);
    let answers = settle(&blocks);
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&blocks.puzzle(), &answers[0]),
        [[0, 1, 4, 5], [2, 3, 6, 7]]
    );

    // A line looks the same after a half turn and different after a quarter
    // turn, so it lies along the rows or along the columns.
    assert_eq!(
        regions_of_first_cell(&settle(&Parts::new(2, 2).shaped(PAIR))),
        [[0, 1], [0, 2]]
    );
    assert_eq!(
        regions_of_first_cell(&settle(&Parts::new(3, 3).shaped(BAR))),
        [[0, 1, 2], [0, 3, 6]]
    );
    assert_eq!(settle(&Parts::new(3, 1).shaped(BAR)).len(), 1);
    assert_eq!(settle(&Parts::new(1, 3).shaped(BAR)).len(), 1);

    // Five cells in a cross, on a board with that outline.
    let cross: &[[u8; 2]] = &[[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]];
    let board = Parts {
        holes: json!([0, 2, 6, 8]),
        ..Parts::new(3, 3)
    };
    assert_eq!(settle(&board.shaped(cross)).len(), 1);
}

#[test]
fn where_and_which_way_up_a_shape_is_drawn_does_not_matter() {
    let boards = [
        Parts::new(3, 2),
        Parts::new(2, 3),
        Parts::new(3, 3),
        Parts {
            holes: json!([0, 1, 4, 5]),
            ..Parts::new(4, 4)
        },
        Parts {
            edges: json!([[0, 1, "border"]]),
            ..Parts::new(3, 2)
        },
    ];

    // The corner as first drawn, with its cells in another order, moved to
    // the far end of its grid, and after each quarter turn.
    let corners: [&[[u8; 2]]; 6] = [
        CORNER,
        &[[1, 1], [0, 0], [0, 1]],
        &[[6, 6], [6, 7], [7, 7]],
        &[[3, 2], [4, 2], [3, 3]],
        &[[0, 0], [1, 0], [1, 1]],
        &[[5, 0], [4, 1], [5, 1]],
    ];
    for board in &boards {
        let expected = analyze(&board.shaped(CORNER).puzzle(), DEFAULT_NODE_LIMIT);
        for drawing in corners {
            let analysis = analyze(&board.shaped(drawing).puzzle(), DEFAULT_NODE_LIMIT);
            assert_eq!(analysis, expected, "{drawing:?}");
        }
    }

    // The hook after each quarter turn, and its mirror image the same way.
    let hooks: [&[[u8; 2]]; 4] = [
        HOOK,
        &[[0, 0], [1, 0], [2, 0], [0, 1]],
        &[[3, 4], [4, 4], [4, 5], [4, 6]],
        &[[7, 6], [5, 7], [6, 7], [7, 7]],
    ];
    let mirrored: [&[[u8; 2]]; 4] = [
        MIRRORED_HOOK,
        &[[0, 0], [0, 1], [1, 1], [2, 1]],
        &[[2, 2], [3, 2], [2, 3], [2, 4]],
        &[[0, 0], [1, 0], [2, 0], [2, 1]],
    ];
    let rows = Parts::new(4, 2);
    let expected = analyze(&rows.shaped(HOOK).puzzle(), DEFAULT_NODE_LIMIT);
    let reflected = analyze(&rows.shaped(MIRRORED_HOOK).puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(expected.status, Status::Unique);
    assert_eq!(reflected.status, Status::Unique);
    assert_ne!(expected, reflected);
    for drawing in hooks {
        let analysis = analyze(&rows.shaped(drawing).puzzle(), DEFAULT_NODE_LIMIT);
        assert_eq!(analysis, expected, "{drawing:?}");
    }
    for drawing in mirrored {
        let analysis = analyze(&rows.shaped(drawing).puzzle(), DEFAULT_NODE_LIMIT);
        assert_eq!(analysis, reflected, "{drawing:?}");
    }
}

#[test]
fn edge_clues_decide_where_a_shape_can_lie() {
    let corners = Parts::new(3, 2).shaped(CORNER);
    let clued = |edges: Value| Parts {
        edges,
        ..corners.clone()
    };

    // A border between the first two cells leaves the division that keeps
    // them apart, and an open side the one that joins them.
    let apart = clued(json!([[0, 1, "border"]]));
    let answers = settle(&apart);
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&apart.puzzle(), &answers[0]),
        [[0, 3, 4], [1, 2, 5]]
    );
    let joined = clued(json!([[0, 1, "open"]]));
    assert_eq!(regions_of_first_cell(&settle(&joined)), [[0, 1, 3]]);

    // A clue that agrees with both divisions settles nothing.
    assert_eq!(settle(&clued(json!([[0, 3, "open"]]))).len(), 2);
    assert_eq!(settle(&clued(json!([[1, 4, "border"]]))).len(), 2);

    // Both divisions join the first cell to the one below it.
    let split = clued(json!([[0, 3, "border"]]));
    assert_eq!(settle(&split), []);
    // Open sides around the middle would make a region of four.
    let crowded = clued(json!([[0, 1, "open"], [1, 2, "open"], [1, 4, "open"]]));
    assert_eq!(settle(&crowded), []);
    // Clues that agree with one division each, but not with the same one.
    let torn = clued(json!([[0, 1, "open"], [4, 5, "border"]]));
    assert_eq!(settle(&torn), []);

    // Clues that leave some cell without any place for a corner are settled
    // before the search starts, whatever the budget.
    assert_eq!(analyze(&crowded.puzzle(), 0).status, Status::None);
}

#[test]
fn holes_in_the_board_and_in_the_shape_are_different_things() {
    // The ring fits around a hole in the board.
    let holed = Parts {
        holes: json!([4]),
        ..Parts::new(3, 3)
    };
    let answers = settle(&holed.shaped(RING));
    assert_eq!(answers.len(), 1);
    assert!(answers[0].edges.iter().all(|&(_, _, state)| state == Open));

    // On a whole board it would leave the middle cell on its own, and one
    // cell is not a ring. No search is needed to see that.
    let whole = Parts::new(3, 3).shaped(RING);
    assert_eq!(status(&whole), Status::None);
    assert_eq!(analyze(&whole.puzzle(), 0).status, Status::None);

    // A hole in the board is not part of any region, so a shape cannot lie
    // across it: three cells in a row with the middle one cut out are not a
    // line of three, nor of two.
    let cut = Parts {
        holes: json!([1]),
        ..Parts::new(3, 1)
    };
    assert_eq!(settle(&cut.shaped(BAR)), []);
    assert_eq!(settle(&cut.shaped(PAIR)), []);
    assert_eq!(settle(&cut.shaped(&[[4, 4]])).len(), 1);

    // Corners fit around holes where rows of three would not.
    let notched = Parts {
        holes: json!([2, 3]),
        ..Parts::new(3, 3)
    };
    assert_eq!(notched.puzzle().grid().cells().count(), 7);
    assert_eq!(settle(&notched.shaped(CORNER)), []);
    let cornered = Parts {
        holes: json!([2, 6, 8]),
        ..Parts::new(3, 3)
    };
    let answers = settle(&cornered.shaped(CORNER));
    assert_eq!(answers.len(), 1);
    assert_eq!(
        regions(&cornered.puzzle(), &answers[0]),
        [[0, 1, 3], [4, 5, 7]]
    );
}

#[test]
fn a_shape_that_cannot_fill_the_board_leaves_no_answer() {
    // Each of these is a valid puzzle, and none needs a search to settle.
    let impossible = [
        // Longer than the board is wide or tall.
        Parts::new(3, 3).shaped(&[[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]),
        // Wider than the board in every direction it can be turned.
        Parts::new(2, 2).shaped(RING),
        // Eight cells do not divide into threes.
        Parts::new(4, 2).shaped(CORNER),
        // Every cell of the largest shape, on a smaller board.
        Parts::new(7, 8).shaped(&full_grid()),
        // Sixty-four cells do not divide into corners either.
        Parts::new(8, 8).shaped(CORNER),
    ];
    for parts in &impossible {
        for limit in [0, DEFAULT_NODE_LIMIT] {
            let analysis = analyze(&parts.puzzle(), limit);
            assert_eq!(analysis.status, Status::None, "{}", parts.document());
        }
    }

    // The largest shape is the largest board in one region.
    let analysis = analyze(
        &Parts::new(8, 8).shaped(&full_grid()).puzzle(),
        DEFAULT_NODE_LIMIT,
    );
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(region_of(&analysis.solutions[0], 0).len(), 64);
}

/// Every cell of a shape's grid.
fn full_grid() -> Vec<[u8; 2]> {
    (0..8).flat_map(|y| (0..8).map(move |x| [x, y])).collect()
}

#[test]
fn the_region_size_stands_beside_the_region_shape() {
    let corners = Parts::new(3, 2).shaped(CORNER);
    let sized = |size: u8| Parts {
        region_size: Some(size),
        ..corners.clone()
    };

    // The size the shape has adds nothing.
    assert_eq!(settle(&sized(3)), settle(&corners));

    // Any other size contradicts the shape. The puzzle is still valid, and
    // has no answer whatever the budget.
    for size in [1, 2, 4, 6] {
        assert_eq!(settle(&sized(size)), [], "size {size}");
        assert_eq!(analyze(&sized(size).puzzle(), 0).status, Status::None);
    }

    // The checker looks at the size first, as it did before shapes, and then
    // at the shape. Pairs satisfy a size of two and are still not corners.
    let pairs = Answer {
        colors: vec![],
        edges: vec![
            (0, 1, Border),
            (0, 3, Open),
            (1, 2, Border),
            (1, 4, Open),
            (2, 5, Open),
            (3, 4, Border),
            (4, 5, Border),
        ],
        tiles: Vec::new(),
    };
    assert_eq!(
        check(&sized(2).puzzle(), &pairs),
        Err(
            "the region containing cell 0 has 2 cells, but the required shape has 3 cells"
                .to_owned()
        )
    );
    assert_eq!(
        check(&sized(3).puzzle(), &pairs),
        Err("the region containing cell 0 has 2 cells, but every region needs 3 cells".to_owned())
    );
}

#[test]
fn the_checker_names_a_region_of_the_wrong_shape() {
    let corners = Parts::new(3, 2).shaped(CORNER).puzzle();
    let answer = |states: [EdgeState; 7]| Answer {
        colors: vec![],
        edges: corners
            .grid()
            .adjacencies()
            .into_iter()
            .zip(states)
            .map(|((low, high), state)| (low, high, state))
            .collect(),
        tiles: Vec::new(),
    };
    let mismatch = |cell: u8| {
        Err(format!(
            "the region containing cell {cell} does not match the required shape, which may be \
             turned but not flipped"
        ))
    };

    // Sides in order: 0-1, 0-3, 1-2, 1-4, 2-5, 3-4, 4-5.
    let fitting = answer([Open, Open, Border, Border, Open, Border, Open]);
    assert_eq!(check(&corners, &fitting), Ok(()));
    // Two rows have the right number of cells and the wrong shape.
    let rows = answer([Open, Border, Open, Border, Border, Open, Open]);
    assert_eq!(check(&corners, &rows), mismatch(0));
    // A region of another size is named with both counts.
    let uneven = answer([Open, Border, Border, Border, Open, Open, Open]);
    assert_eq!(
        check(&corners, &uneven),
        Err(
            "the region containing cell 0 has 2 cells, but the required shape has 3 cells"
                .to_owned()
        )
    );
    let whole = answer([Open; 7]);
    assert_eq!(
        check(&corners, &whole),
        Err(
            "the region containing cell 0 has 6 cells, but the required shape has 3 cells"
                .to_owned()
        )
    );
    // A border inside a region is reported before any shape is looked at.
    let redundant = answer([Open, Open, Border, Open, Open, Border, Open]);
    assert_eq!(
        check(&corners, &redundant),
        Err("the border between cells 1 and 2 has the same region on both sides".to_owned())
    );

    // The first region can fit and a later one not.
    let hooks = Parts::new(4, 2).shaped(HOOK).puzzle();
    let mirrored = Parts::new(4, 2).shaped(MIRRORED_HOOK).puzzle();
    let by_hooks = analyze(&hooks, DEFAULT_NODE_LIMIT).solutions.remove(0);
    assert_eq!(check(&hooks, &by_hooks), Ok(()));
    assert_eq!(check(&mirrored, &by_hooks), mismatch(0));
    let lopsided = Parts {
        holes: json!([3, 7]),
        ..Parts::new(4, 3)
    };
    // Cells 0, 1, 4 make a corner; the rest make a region of seven.
    let puzzle = lopsided.shaped(CORNER).puzzle();
    let answer = Answer {
        colors: vec![],
        edges: puzzle
            .grid()
            .adjacencies()
            .into_iter()
            .map(|(low, high)| {
                let inside = |cell| [0, 1, 4].contains(&cell);
                let state = if inside(low) == inside(high) {
                    Open
                } else {
                    Border
                };
                (low, high, state)
            })
            .collect(),
        tiles: Vec::new(),
    };
    assert_eq!(
        check(&puzzle, &answer),
        Err(
            "the region containing cell 2 has 7 cells, but the required shape has 3 cells"
                .to_owned()
        )
    );
}

#[test]
fn colors_are_settled_beside_the_shapes() {
    let both = Parts {
        mode: "both",
        ..Parts::new(3, 2).shaped(CORNER)
    };

    // Alternating colors from a blue cell, and corners with the first two
    // cells joined: one answer.
    let settled = Parts {
        colors: json!([[0, "blue"]]),
        edges: json!([[0, 1, "open"]]),
        alternate: true,
        ..both.clone()
    };
    let analysis = analyze(&settled.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    let [answer] = analysis.solutions.as_slice() else {
        panic!("expected one answer, found {:?}", analysis.solutions);
    };
    let colors: Vec<_> = answer.colors.iter().map(|&(_, color)| color).collect();
    assert_eq!(colors, [Blue, Yellow, Blue, Yellow, Blue, Yellow]);
    assert_eq!(regions(&settled.puzzle(), answer), [[0, 1, 3], [2, 4, 5]]);

    // Without the color clue the two answers divide the board alike and
    // differ in every color.
    let uncolored = Parts {
        colors: json!([]),
        ..settled.clone()
    };
    let analysis = analyze(&uncolored.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_eq!(analysis.solutions[0].edges, analysis.solutions[1].edges);
    assert_ne!(analysis.solutions[0].colors, analysis.solutions[1].colors);
    assert_eq!(
        regions(&uncolored.puzzle(), &analysis.solutions[0]),
        [[0, 1, 3], [2, 4, 5]]
    );

    // Without the edge clue they are colored alike and divided differently.
    let unpinned = Parts {
        edges: json!([]),
        ..settled.clone()
    };
    let analysis = analyze(&unpinned.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_eq!(analysis.solutions[0].colors, analysis.solutions[1].colors);
    assert_eq!(
        regions_of_first_cell(&analysis.solutions),
        [[0, 1, 3], [0, 3, 4]]
    );

    // Colors that contradict each other leave no answer however the corners
    // fit, and corners that fit nowhere leave none however free the colors.
    let clashing = Parts {
        colors: json!([[0, "blue"], [1, "blue"]]),
        ..settled.clone()
    };
    let unfitting = Parts {
        edges: json!([[0, 1, "open"], [1, 2, "open"]]),
        alternate: false,
        colors: json!([]),
        ..settled.clone()
    };
    for parts in [&clashing, &unfitting] {
        for limit in [0, DEFAULT_NODE_LIMIT] {
            assert_eq!(analyze(&parts.puzzle(), limit).status, Status::None);
        }
    }

    // The checker reads the shape whatever the colors, and the colors
    // whatever the shape.
    let mut wrong = analyze(&settled.puzzle(), DEFAULT_NODE_LIMIT)
        .solutions
        .remove(0);
    wrong.colors[5].1 = Blue;
    assert_eq!(
        check(&settled.puzzle(), &wrong),
        Err("cells 2 and 5 share a side and are both blue".to_owned())
    );
    let rows = Parts {
        edges: json!([]),
        alternate: false,
        colors: json!([]),
        ..settled
    };
    let colored_rows = Answer {
        colors: (0..6).map(|cell| (cell, Yellow)).collect(),
        edges: vec![
            (0, 1, Open),
            (0, 3, Border),
            (1, 2, Open),
            (1, 4, Border),
            (2, 5, Border),
            (3, 4, Open),
            (4, 5, Open),
        ],
        tiles: Vec::new(),
    };
    assert_eq!(
        check(&rows.puzzle(), &colored_rows),
        Err(
            "the region containing cell 0 does not match the required shape, which may be turned \
             but not flipped"
                .to_owned()
        )
    );
}

#[test]
fn a_version_3_puzzle_without_a_shape_is_the_version_2_puzzle() {
    let sized = Parts {
        region_size: Some(2),
        edges: json!([[0, 1, "open"]]),
        ..Parts::new(2, 2)
    };
    let mut older = sized.document();
    older["version"] = json!(2);
    older["rules"]
        .as_object_mut()
        .expect("the rules are an object")
        .remove("regionShape");

    let puzzle = sized.puzzle();
    assert_eq!(puzzle, common::puzzle(&older));
    assert_eq!(puzzle.rules().region_shape, None);
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        analysis,
        analyze(&common::puzzle(&older), DEFAULT_NODE_LIMIT)
    );

    // Answers made of colors alone have no regions to shape, and say so with
    // a null.
    let colors = Parts {
        mode: "colors",
        colors: json!([[0, "blue"]]),
        alternate: true,
        ..Parts::new(2, 2)
    };
    let analysis = analyze(&colors.puzzle(), 0);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].edges, []);
}

#[test]
fn larger_boards_have_as_many_answers_as_there_are_ways_to_lay_the_shape() {
    let laid = |parts: &Parts| coverings(&parts.document());

    // Pairs on two rows of four, and on squares of sixteen and thirty-six
    // cells.
    assert_eq!(laid(&Parts::new(4, 2).shaped(PAIR)), 5);
    assert_eq!(laid(&Parts::new(4, 4).shaped(PAIR)), 36);
    assert_eq!(laid(&Parts::new(6, 6).shaped(PAIR)), 6728);

    // Shapes that look the same after a turn are still laid once each.
    assert_eq!(laid(&Parts::new(6, 6).shaped(SQUARE)), 1);
    assert_eq!(laid(&Parts::new(8, 8).shaped(SQUARE)), 1);
    assert_eq!(laid(&Parts::new(6, 3).shaped(BAR)), 6);

    // A square of sixteen cells without one of them divides into corners in
    // one way, wherever the missing cell is. A square of nine cells does not
    // divide into corners at all, though nine is three threes.
    for hole in [15, 14, 5] {
        let chipped = Parts {
            holes: json!([hole]),
            ..Parts::new(4, 4)
        };
        assert_eq!(laid(&chipped.shaped(CORNER)), 1, "without cell {hole}");
    }
    assert_eq!(laid(&Parts::new(3, 3).shaped(CORNER)), 0);

    // A full board without its four corners holds twelve copies of a shape of
    // five cells. This one fits in a single way, and so does its mirror
    // image, which is a different way.
    //
    //     X.      .X
    //     XX      XX
    //     X.      .X
    //     X.      .X
    let cornerless = Parts {
        holes: json!([0, 7, 56, 63]),
        ..Parts::new(8, 8)
    };
    let branch: &[[u8; 2]] = &[[0, 0], [0, 1], [1, 1], [0, 2], [0, 3]];
    let mirrored: &[[u8; 2]] = &[[1, 0], [0, 1], [1, 1], [1, 2], [1, 3]];
    assert_eq!(laid(&cornerless.shaped(branch)), 1);
    assert_eq!(laid(&cornerless.shaped(mirrored)), 1);
    assert_ne!(
        analyze(&cornerless.shaped(branch).puzzle(), DEFAULT_NODE_LIMIT),
        analyze(&cornerless.shaped(mirrored).puzzle(), DEFAULT_NODE_LIMIT)
    );
    // Hooks do not fit that board at all.
    assert_eq!(laid(&cornerless.shaped(HOOK)), 0);
}

#[test]
fn a_limit_reached_while_looking_for_a_second_division_proves_nothing() {
    // The one way to divide this board into corners is found a few steps
    // before the others are ruled out.
    let parts = Parts {
        holes: json!([15]),
        ..Parts::new(4, 4)
    }
    .shaped(CORNER);
    assert_eq!(coverings(&parts.document()), 1);
    let puzzle = parts.puzzle();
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
    let board = Parts::new(8, 8);

    // Blocks of four fit a full board in one way, found in a few steps.
    let analysis = analyze(&board.shaped(SQUARE).puzzle(), 100);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(region_of(&analysis.solutions[0], 63), [54, 55, 62, 63]);

    // Pairs and hooks fit in many ways, and two are found at once.
    for cells in [PAIR, HOOK, MIRRORED_HOOK] {
        let analysis = analyze(&board.shaped(cells).puzzle(), 1_000);
        assert_eq!(analysis.status, Status::Multiple, "{cells:?}");
    }

    // The board of `constraints.rs` that only an exhaustive search settles
    // still runs out of budget when its pairs are asked for as a shape.
    let mutilated = Parts {
        holes: json!([0, 63]),
        ..board
    };
    let analysis = analyze(&mutilated.shaped(PAIR).puzzle(), 10_000);
    assert_eq!(analysis.status, Status::Inconclusive);
    assert_eq!(analysis.solutions, []);
}
