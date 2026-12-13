//! Version 5 puzzles: cells marked with the size of the region around them.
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
    Answer, AnswerMode, CellId, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, check, solve,
};
use serde_json::{Value, json};

/// Two cells in a line and three around a corner, as region shapes.
const PAIR: &[[u8; 2]] = &[[0, 0], [1, 0]];
const CORNER: &[[u8; 2]] = &[[0, 0], [0, 1], [1, 1]];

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
    relations: Value,
    areas: Value,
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
            mode: "borders",
            colors: json!([]),
            edges: json!([]),
            relations: json!([]),
            areas: json!([]),
            alternate: false,
            region_size: None,
            region_shape: Value::Null,
            runs: Value::Null,
        }
    }

    /// The same puzzle with these area clues instead of its own.
    fn marked(&self, areas: Value) -> Self {
        Self {
            areas,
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

    fn document(&self) -> Value {
        json!({
            "version": 5,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "answerMode": self.mode,
            "colors": self.colors,
            "edges": self.edges,
            "relations": self.relations,
            "areas": self.areas,
            "rules": {
                "alternate": self.alternate,
                "regionSize": self.region_size,
                "regionShape": self.region_shape,
                "runs": self.runs,
            },
        })
    }

    /// The version 4 document of the same puzzle, which has no area clues to
    /// carry.
    fn document_v4(&self) -> Value {
        assert_eq!(self.areas, json!([]), "version 4 has no area clues");
        let mut document = self.document();
        let fields = document.as_object_mut().expect("a document is an object");
        fields.remove("areas");
        fields.insert("version".to_owned(), json!(4));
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

/// The error for a version 5 document with one value replaced.
fn changed_error(parts: &Parts, pointer: &str, value: Value) -> String {
    let mut document = parts.document();
    *document
        .pointer_mut(pointer)
        .expect("the test names a place in the document") = value;
    decode_error(&document)
}

#[test]
fn two_numbers_settle_a_row_of_four() {
    // A1 alone and D1 in a region of three leave one way to draw the borders.
    let row = Parts::new(4, 1).marked(json!([[0, 1], [3, 3]]));
    assert_eq!(all_regions(&row), [[vec![0], vec![1, 2, 3]]]);

    // The 3 says the same from any cell of its region.
    let moved = row.marked(json!([[0, 1], [1, 3]]));
    assert_eq!(settle(&moved), settle(&row));

    // Tying A1 to B1 gives its region a second cell. The clues alone show
    // that, without a search.
    let tied = row.fixed(json!([[0, 1, "open"]]));
    assert_eq!(settle(&tied), []);
    assert_eq!(status(&tied, 0), Status::None);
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
fn the_number_at_c3_decides_how_a_ring_divides() {
    // Of the 256 ways to draw borders on the ring, the eight with a single
    // border do not divide it, since the other way round joins its two sides.
    let ring = ring();
    assert_eq!(ring.puzzle().grid().adjacencies().len(), 8);
    assert_eq!(settle(&ring).len(), 248);

    // A1 in a region of three and B1 in one of two leave four ways.
    let two = ring.marked(json!([[0, 3], [1, 2]]));
    assert_eq!(settle(&two).len(), 4);

    // The number at C3 picks among them.
    let with = |size: u8| ring.marked(json!([[0, 3], [1, 2], [8, size]]));
    assert_eq!(
        all_regions(&with(3)),
        [[vec![0, 3, 6], vec![1, 2], vec![5, 7, 8]]]
    );
    assert_eq!(settle(&with(2)).len(), 2);
    assert_eq!(settle(&with(4)), []);

    // A second number in the region of A1 must be true as well. Repeating
    // the 3 at A2 changes nothing, and a 2 there contradicts it.
    let repeated = ring.marked(json!([[0, 3], [1, 2], [8, 3], [3, 3]]));
    assert_eq!(settle(&repeated), settle(&with(3)));
    let contradicted = ring.marked(json!([[0, 3], [1, 2], [8, 3], [3, 2]]));
    assert_eq!(settle(&contradicted), []);
}

#[test]
fn a_region_may_have_several_numbers_or_none() {
    // Every cell of one region may say its size.
    let row = Parts::new(4, 1);
    let whole = row.marked(json!([[0, 4], [1, 4], [2, 4], [3, 4]]));
    assert_eq!(all_regions(&whole), [[vec![0, 1, 2, 3]]]);

    // A region without a number may have any size: beside A1 alone, the
    // other three cells divide in each of their four ways.
    let alone = row.marked(json!([[0, 1]]));
    assert_eq!(
        all_regions(&alone),
        [
            vec![vec![0], vec![1], vec![2], vec![3]],
            vec![vec![0], vec![1], vec![2, 3]],
            vec![vec![0], vec![1, 2], vec![3]],
            vec![vec![0], vec![1, 2, 3]],
        ]
    );

    // Nothing limits how many regions go without, or says that a number
    // must be the only one of its region.
    let middle = row.marked(json!([[1, 2], [2, 2]]));
    assert_eq!(
        all_regions(&middle),
        [
            vec![vec![0], vec![1, 2], vec![3]],
            vec![vec![0, 1], vec![2, 3]],
        ]
    );
}

#[test]
fn numbers_that_need_more_cells_than_the_board_are_impossible_without_search() {
    let board = Parts::new(8, 8);
    // Both corners can reach enough cells in isolation, but they need separate regions.
    assert_eq!(
        status(&board.marked(json!([[0, 33], [63, 32]])), 0),
        Status::None
    );
    // Sixty-four cells asking for threes need at least twenty-two regions.
    let threes: Vec<_> = (0..64).map(|id| [id, 3]).collect();
    assert_eq!(status(&board.marked(json!(threes)), 0), Status::None);
    // The first three numbers share a region. The fourth needs a region of its own.
    let row = Parts::new(6, 1).marked(json!([[0, 3], [1, 3], [2, 3], [5, 3]]));
    assert_eq!(all_regions(&row), [[vec![0, 1, 2], vec![3, 4, 5]]]);
}

#[test]
fn regions_beside_each_other_may_have_the_same_size() {
    // Two regions of two fill the row. Nothing asks neighbors to differ.
    let row = Parts::new(4, 1).marked(json!([[0, 2], [2, 2]]));
    assert_eq!(all_regions(&row), [[vec![0, 1], vec![2, 3]]]);

    // A square with a 2 in every cell divides into two pairs lying either
    // way, and a border picks one.
    let square = Parts::new(2, 2).marked(json!([[0, 2], [1, 2], [2, 2], [3, 2]]));
    assert_eq!(
        all_regions(&square),
        [vec![vec![0, 1], vec![2, 3]], vec![vec![0, 2], vec![1, 3]],]
    );
    let upright = square.fixed(json!([[0, 1, "border"]]));
    assert_eq!(all_regions(&upright), [[vec![0, 2], vec![1, 3]]]);
}

#[test]
fn a_region_that_reaches_its_marked_cell_late_is_held_to_its_number() {
    // The search fills the board from A1 on, so a region begun there has no
    // number until it takes in the marked cell at the far end.
    let row = Parts::new(4, 1);
    assert_eq!(
        all_regions(&row.marked(json!([[3, 4]]))),
        [[vec![0, 1, 2, 3]]]
    );
    assert_eq!(
        all_regions(&row.marked(json!([[3, 2]]))),
        [
            vec![vec![0], vec![1], vec![2, 3]],
            vec![vec![0, 1], vec![2, 3]],
        ]
    );

    // On two rows of three, the region of the last cell has four cells in
    // every answer, whichever cell it began from.
    let rectangle = Parts::new(3, 2).marked(json!([[5, 4]]));
    let answers = settle(&rectangle);
    assert!(answers.len() > 2, "{}", answers.len());
    for answer in &answers {
        assert_eq!(region_of(answer, 5).len(), 4, "{answer:?}");
    }
    // Some of those regions hold A1, where the search begins, and some do
    // not.
    let begun_at_a1 = answers
        .iter()
        .filter(|answer| region_of(answer, 5).contains(&0));
    assert!((1..answers.len()).contains(&begun_at_a1.count()));
}

#[test]
fn a_marked_cell_reached_late_does_not_cost_the_whole_search() {
    // The last cell of the largest board asks for all 64 cells. The one
    // answer has no border at all, and proving it the only one must not mean
    // growing a region from A1 in every way before the marked cell objects.
    let board = Parts::new(8, 8).marked(json!([[63, 64]]));
    let puzzle = board.puzzle();
    let (_, status) = least_budget(&puzzle);
    assert_eq!(status, Status::Unique);
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert!(
        analysis.solutions[0]
            .edges
            .iter()
            .all(|&(_, _, state)| state == EdgeState::Open)
    );

    // One border anywhere leaves it without an answer, which is found as
    // cheaply, and a hole leaves it too few cells, which takes no search.
    let cut = board.fixed(json!([[0, 1, "border"]]));
    let (_, status) = least_budget(&cut.puzzle());
    assert_eq!(status, Status::None);
    let short = Parts {
        holes: json!([0]),
        ..board
    };
    assert_eq!(analyze(&short.puzzle(), 0).status, Status::None);
}

#[test]
fn fixed_sides_and_numbers_are_settled_together() {
    let rectangle = Parts::new(3, 2);

    // An open side carries a number to the cells tied to its own.
    let tied = rectangle
        .marked(json!([[0, 2]]))
        .fixed(json!([[0, 1, "open"]]));
    let answers = settle(&tied);
    // The other four cells lie along a path, which each of its three sides
    // may cut or not.
    assert_eq!(answers.len(), 8);
    for answer in &answers {
        assert_eq!(region_of(answer, 0), [0, 1], "{answer:?}");
    }

    // Two different numbers tied together contradict each other, and so do
    // more tied cells than a number allows. Neither takes a search.
    let two_numbers = rectangle
        .marked(json!([[0, 2], [1, 3]]))
        .fixed(json!([[0, 1, "open"]]));
    assert_eq!(settle(&two_numbers), []);
    assert_eq!(status(&two_numbers, 0), Status::None);
    let too_many = rectangle
        .marked(json!([[2, 2]]))
        .fixed(json!([[0, 1, "open"], [1, 2, "open"]]));
    assert_eq!(settle(&too_many), []);
    assert_eq!(status(&too_many, 0), Status::None);

    // The same number on both sides of a border is two regions of that
    // size.
    let split = rectangle
        .marked(json!([[0, 3], [1, 3]]))
        .fixed(json!([[0, 1, "border"]]));
    assert_eq!(all_regions(&split), [[vec![0, 3, 4], vec![1, 2, 5]]]);

    // Borders can leave a marked cell too little room, here two cells for a
    // region of three. That takes no search either.
    let cornered = rectangle
        .marked(json!([[0, 3]]))
        .fixed(json!([[0, 1, "border"], [3, 4, "border"]]));
    assert_eq!(settle(&cornered), []);
    assert_eq!(status(&cornered, 0), Status::None);
}

#[test]
fn numbers_that_contradict_each_other_leave_an_editable_puzzle_without_answers() {
    // Neighbors that each ask to be alone with the other, a number larger
    // than the board, and the largest number there is: all are read, and
    // none has an answer.
    let row = Parts::new(3, 1);
    for areas in [
        json!([[0, 2], [1, 3], [2, 2]]),
        json!([[0, 1], [1, 1], [2, 2]]),
        json!([[1, 4]]),
        json!([[1, 64]]),
    ] {
        let conflicting = row.marked(areas);
        assert_eq!(settle(&conflicting), [], "{}", conflicting.areas);
    }
    // A number no region of the board can reach is plain before any search.
    assert_eq!(status(&row.marked(json!([[1, 4]])), 0), Status::None);
    assert_eq!(status(&row.marked(json!([[1, 64]])), 0), Status::None);
    // The whole board is within reach.
    assert_eq!(all_regions(&row.marked(json!([[1, 3]]))), [[vec![0, 1, 2]]]);
}

#[test]
fn a_hole_counts_for_nothing_and_connects_nothing() {
    // Three cells in a row with the middle one cut out: the two that are
    // left share no side, so each is a region of one.
    let gap = Parts {
        holes: json!([1]),
        ..Parts::new(3, 1)
    };
    assert_eq!(all_regions(&gap.marked(json!([[0, 1], [2, 1]]))).len(), 1);
    assert_eq!(settle(&gap.marked(json!([[0, 2]]))), []);

    // On the ring, a region of eight goes all the way round the hole and
    // does not count it.
    let ring = ring();
    assert_eq!(
        all_regions(&ring.marked(json!([[0, 8]]))),
        [[vec![0, 1, 2, 3, 5, 6, 7, 8]]]
    );
    assert_eq!(settle(&ring.marked(json!([[0, 9]]))), []);
}

#[test]
fn a_number_stands_beside_the_region_size_and_the_region_shape() {
    let rectangle = Parts::new(3, 2);

    // Where every region has two cells, a 2 says nothing new and any other
    // number contradicts the rule wherever the regions fall.
    let pairs = Parts {
        region_size: Some(2),
        ..rectangle.clone()
    };
    let unmarked = settle(&pairs);
    assert_eq!(unmarked.len(), 3);
    assert_eq!(settle(&pairs.marked(json!([[0, 2], [5, 2]]))), unmarked);
    for size in [1, 3, 4, 6] {
        let conflicting = pairs.marked(json!([[4, size]]));
        assert_eq!(settle(&conflicting), [], "{size}");
        assert_eq!(status(&conflicting, 0), Status::None, "{size}");
    }

    // The same goes for a shape, which has a number of cells of its own.
    let corners = Parts {
        region_shape: shape(CORNER),
        ..rectangle.clone()
    };
    let unmarked = settle(&corners);
    assert_eq!(unmarked.len(), 2);
    assert_eq!(settle(&corners.marked(json!([[1, 3], [4, 3]]))), unmarked);
    let conflicting = corners.marked(json!([[1, 2]]));
    assert_eq!(settle(&conflicting), []);
    assert_eq!(status(&conflicting, 0), Status::None);

    // With both rules set, a number has to agree with both.
    let both = Parts {
        region_size: Some(2),
        region_shape: shape(PAIR),
        ..rectangle
    };
    assert_eq!(settle(&both.marked(json!([[3, 2]]))).len(), 3);
    assert_eq!(settle(&both.marked(json!([[3, 3]]))), []);
}

#[test]
fn the_checker_names_the_cell_its_number_and_the_size_found() {
    let row = Parts::new(4, 1).marked(json!([[0, 1], [3, 3]]));
    let puzzle = row.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0], &[1, 2, 3]])),
        Ok(())
    );
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1, 2, 3]])),
        Err("A1 is in a region of 4 cells. Its number calls for 1.".to_owned())
    );
    // The marked cells are looked at in order, and the first that is wrong
    // is the one named.
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0], &[1], &[2, 3]])),
        Err("D1 is in a region of 2 cells. Its number calls for 3.".to_owned())
    );

    // The letter is the column and the number the row, as on the board.
    let ring = ring().marked(json!([[0, 3], [1, 2], [8, 3]]));
    let puzzle = ring.puzzle();
    let answer = divided(&puzzle, &[&[0, 3, 6], &[1, 2], &[5, 7], &[8]]);
    assert_eq!(
        check(&puzzle, &answer),
        Err("C3 is in a region of 1 cell. Its number calls for 3.".to_owned())
    );
    let answer = divided(&puzzle, &[&[0, 3], &[6, 7], &[1, 2], &[5, 8]]);
    assert_eq!(
        check(&puzzle, &answer),
        Err("A1 is in a region of 2 cells. Its number calls for 3.".to_owned())
    );

    // A fixed side and the region size are judged before the numbers.
    let fixed = row.fixed(json!([[2, 3, "border"]]));
    let puzzle = fixed.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1, 2, 3]])),
        Err("the edge between cells 2 and 3 must be a border, as the puzzle gives it".to_owned())
    );
    let sized = Parts {
        region_size: Some(2),
        ..row
    };
    let puzzle = sized.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0], &[1, 2, 3]])),
        Err("the region containing cell 0 has 1 cell, but every region needs 2 cells".to_owned())
    );
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1], &[2, 3]])),
        Err("A1 is in a region of 2 cells. Its number calls for 1.".to_owned())
    );
}

#[test]
fn a_cell_can_carry_a_color_and_a_number() {
    // A row of four answered with colors and borders. A1 is given blue and a
    // 1, D1 a 3, and neighbors must differ in color, even inside a region.
    let row = Parts {
        mode: "both",
        colors: json!([[0, "blue"]]),
        alternate: true,
        ..Parts::new(4, 1)
    }
    .marked(json!([[0, 1], [3, 3]]));
    let counted = confirm(&row.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (1, 1));
    let puzzle = row.puzzle();
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    let answer = &analysis.solutions[0];
    assert_eq!(region_of(answer, 3), [1, 2, 3]);
    assert_eq!(answer.colors.len(), 4);

    // The number says nothing about the colors: without the alternating rule
    // the other three cells take any, whatever their regions.
    let free = Parts {
        alternate: false,
        ..row.clone()
    };
    let counted = confirm(&free.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (8, 1));

    // A board that needs both halves: run clues settle the colors and the
    // numbers settle the borders. Taking either away leaves several answers.
    let both = Parts {
        mode: "both",
        runs: json!({ "ink": "blue", "rows": [[1], [2]], "columns": [[2], [1], []] }),
        ..Parts::new(3, 2)
    }
    .marked(json!([[0, 1], [3, 1], [1, 4]]));
    let counted = confirm(&both.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (1, 1));
    let unmarked = confirm(&both.marked(json!([])).document());
    assert_eq!(unmarked.colorings.len(), 1);
    assert!(unmarked.divisions.len() > 1);
    let unclued = Parts {
        runs: Value::Null,
        ..both
    };
    let counted = confirm(&unclued.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (64, 1));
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

/// A puzzle with area clues on one of the [`BOARDS`]. Half the puzzles take
/// their numbers and fixed sides from one way of dividing the blank board,
/// which keeps them solvable; the rest get arbitrary ones, which often
/// conflict.
fn random_puzzle(sequence: &mut Sequence, round: usize) -> Parts {
    let (width, height, holes) = BOARDS[round % BOARDS.len()];
    let blank = Parts {
        holes: json!(holes),
        // Every seventh puzzle also sets one size for all regions, and every
        // eleventh one shape.
        region_size: (round % 7 == 3).then_some(2),
        region_shape: if round % 11 == 5 {
            shape(PAIR)
        } else {
            Value::Null
        },
        ..Parts::new(width, height)
    };
    let puzzle = blank.puzzle();
    let unruled = Parts {
        region_size: None,
        region_shape: Value::Null,
        ..blank.clone()
    };
    let source = round.is_multiple_of(2).then(|| {
        let borders = sequence.pick(&divisions(&unruled.document()));
        answer_of(&puzzle, 0, borders)
    });

    let mut areas = Vec::new();
    for cell in puzzle.grid().cells() {
        if sequence.chance(3) {
            let size = match &source {
                Some(answer) => region_of(answer, cell).len(),
                None => usize::try_from(sequence.below(5)).expect("a small size") + 1,
            };
            areas.push(json!([cell, size]));
        }
    }
    // Area clues may come in any order.
    if sequence.chance(2) {
        areas.reverse();
    }
    let mut edges = Vec::new();
    for (index, (low, high)) in puzzle.grid().adjacencies().into_iter().enumerate() {
        if sequence.chance(5) {
            let state = match &source {
                Some(answer) => answer.edges[index].2,
                None if sequence.chance(2) => EdgeState::Open,
                None => EdgeState::Border,
            };
            edges.push(json!([low, high, state.name()]));
        }
    }
    blank.marked(json!(areas)).fixed(json!(edges))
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
fn the_solver_agrees_with_a_count_of_every_answer_when_cells_are_marked() {
    let mut sequence = Sequence(2031);
    let mut seen = [0_usize; 3];
    let mut marked = 0;

    for round in 0..400 {
        let parts = random_puzzle(&mut sequence, round);
        // `settle` judges every combination of borders from the document
        // alone, and holds the checker and the solver to what it finds.
        let answers = settle(&parts);
        small_budgets_never_guess(&parts, &answers, round);
        seen[answers.len().min(2)] += 1;
        marked += usize::from(parts.areas != json!([]));
    }

    // The comparison means little unless every outcome came up often, on
    // puzzles that have numbers.
    assert!(seen.iter().all(|&times| times >= 60), "{seen:?}");
    assert!(marked >= 300, "{marked}");
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_with_numbers_and_colors() {
    let mut sequence = Sequence(2032);
    let mut seen = [0_usize; 3];

    for round in 0..120 {
        // The boards with at most six cells, so that colors can be counted
        // as well.
        let bordered = random_puzzle(&mut sequence, round * BOARDS.len() / 2 + round % 5);
        let cells: Vec<CellId> = bordered.puzzle().grid().cells().collect();
        let mut colors = Vec::new();
        let mut relations = Vec::new();
        for &cell in &cells {
            // Every other puzzle gives all its cells a color and the rest
            // most of them, so that a single answer comes up often enough.
            if round % 2 == 0 || !sequence.chance(8) {
                colors.push(json!([cell, sequence.pick(&["blue", "yellow"])]));
            }
        }
        for (low, high) in bordered.puzzle().grid().adjacencies() {
            // Relations between cells that are all given a color mostly
            // contradict the colors.
            if round % 2 != 0 && sequence.chance(6) {
                relations.push(json!([low, high, sequence.pick(&["same", "different"])]));
            }
        }
        let parts = Parts {
            mode: "both",
            colors: json!(colors),
            relations: json!(relations),
            alternate: round % 6 == 1,
            ..bordered
        };
        let document = parts.document();
        // `confirm` counts the colorings and the ways to draw the borders
        // from the document alone and holds the solver and the checker to
        // the count.
        let counted = confirm(&document);
        seen[counted.answers().min(2)] += 1;
    }

    assert!(seen.iter().all(|&times| times >= 10), "{seen:?}");
}

#[test]
fn a_puzzle_without_numbers_is_solved_as_before() {
    // The version 5 document with an empty list is the version 4 puzzle, and
    // the search spends its budget on it in exactly the same way, with or
    // without rules about its regions.
    let mut sequence = Sequence(2033);
    for round in 0..200 {
        let parts = random_puzzle(&mut sequence, round).marked(json!([]));
        let (newer, older) = (parts.puzzle(), puzzle(&parts.document_v4()));
        assert_eq!(newer, older, "round {round}");
        assert_eq!(newer.area_clues(), []);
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
    assert_eq!(least_budget(&puzzle(&blank.document_v4())), (nodes, status));
}

#[test]
fn a_search_for_numbers_that_cannot_finish_is_inconclusive() {
    // The ring with its three numbers has one answer. Too small a budget
    // finds nothing or finds it without proof, and never calls it unique.
    let ring = ring().marked(json!([[0, 3], [1, 2], [8, 3]]));
    let puzzle = ring.puzzle();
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
        request(&json!({ "op": "solve", "puzzle": ring.document(), "limit": 1 })),
        json!({ "status": "inconclusive", "solutions": [] })
    );
}

#[test]
fn version_5_adds_area_clues() {
    let ring = ring().marked(json!([[8, 3], [0, 3], [1, 2]]));
    let puzzle = ring.puzzle();
    assert_eq!(puzzle.answer_mode(), AnswerMode::Borders);
    // The clues may be listed in any order and are kept by cell.
    assert_eq!(puzzle.area_clues(), [(0, 3), (1, 2), (8, 3)]);
    assert_eq!(
        puzzle,
        ring.marked(json!([[0, 3], [1, 2], [8, 3]])).puzzle()
    );
    assert_ne!(puzzle, ring.marked(json!([[0, 3], [1, 2]])).puzzle());

    // Every number from 1 to 64 is read, on any board and in any cell, and a
    // whole number may be written with a zero fraction.
    let single = Parts::new(1, 1);
    assert_eq!(
        single.marked(json!([[0, 64]])).puzzle().area_clues(),
        [(0, 64)]
    );
    assert_eq!(
        single.marked(json!([[0.0, 1.0]])).puzzle().area_clues(),
        [(0, 1)]
    );

    // A cell may carry a number, a fixed color, and fixed sides at once.
    let overlapping = Parts {
        mode: "both",
        colors: json!([[0, "yellow"]]),
        ..Parts::new(2, 1)
    }
    .marked(json!([[0, 2]]))
    .fixed(json!([[0, 1, "open"]]));
    let puzzle = overlapping.puzzle();
    assert_eq!(puzzle.area_clues(), [(0, 2)]);
    assert_eq!(puzzle.color_clues().len(), 1);
    assert_eq!(puzzle.edge_clues().len(), 1);
}

#[test]
fn the_version_decides_whether_a_puzzle_has_area_clues() {
    let row = Parts::new(4, 1);

    // Version 5 requires the field, even to say there are no clues.
    let mut missing = row.document();
    missing
        .as_object_mut()
        .expect("a document is an object")
        .remove("areas");
    assert_eq!(decode_error(&missing), "puzzle: missing field \"areas\"");

    // It keeps the fields and rules the versions before it added.
    for name in ["answerMode", "relations", "rules"] {
        let mut document = row.document();
        document
            .as_object_mut()
            .expect("a document is an object")
            .remove(name);
        assert_eq!(
            decode_error(&document),
            format!("puzzle: missing field {name:?}")
        );
    }
    assert_eq!(
        changed_error(
            &row,
            "/rules",
            json!({ "alternate": false, "regionSize": null, "regionShape": null })
        ),
        "puzzle.rules: missing field \"runs\""
    );
    assert_eq!(
        changed_error(
            &row,
            "/rules",
            json!({
                "alternate": false, "regionSize": null, "regionShape": null, "runs": null,
                "areas": [],
            })
        ),
        "puzzle.rules: unknown field \"areas\""
    );

    // The earlier versions have no such field, so it is not quietly ignored,
    // whether it holds clues or not.
    let older = [
        json!({
            "version": 1, "title": "", "width": 4, "height": 1, "holes": [], "colors": [],
            "edges": [], "rules": { "alternate": false, "regionSize": null },
        }),
        json!({
            "version": 2, "title": "", "width": 4, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "rules": { "alternate": false, "regionSize": null },
        }),
        json!({
            "version": 3, "title": "", "width": 4, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "rules": { "alternate": false, "regionSize": null, "regionShape": null },
        }),
        row.document_v4(),
    ];
    for document in older {
        assert!(Puzzle::from_value(&document).is_ok(), "{document}");
        for areas in [json!([]), json!([[0, 1]])] {
            let mut document = document.clone();
            document["areas"] = areas;
            assert_eq!(
                decode_error(&document),
                "puzzle: unknown field \"areas\"",
                "{document}"
            );
        }
    }

    // A version 5 document cannot be relabeled as an older or a newer one.
    assert_eq!(
        changed_error(&row, "/version", json!(4)),
        "puzzle: unknown field \"areas\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(6)),
        "puzzle: missing field \"differences\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(7)),
        "puzzle: missing field \"differences\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(8)),
        "puzzle: missing field \"differences\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(11)),
        "puzzle.version: unsupported puzzle version 11; this engine reads versions 1, 2, 3, 4, \
         5, 6, 7, 8, 9, and 10"
    );
}

#[test]
fn area_clue_errors_name_the_place_and_the_problem() {
    let ring = ring();
    let error = |areas: Value| changed_error(&ring, "/areas", areas);

    assert_eq!(
        error(json!(null)),
        "puzzle.areas: expected an array, found null"
    );
    assert_eq!(
        error(json!({})),
        "puzzle.areas: expected an array, found an object"
    );
    assert_eq!(
        error(json!([[0, 3], 1])),
        "puzzle.areas[1]: expected an array, found a number"
    );
    assert_eq!(
        error(json!([[0]])),
        "puzzle.areas[0]: expected an array of 2 items, found 1"
    );
    assert_eq!(
        error(json!([[0, 3, "blue"]])),
        "puzzle.areas[0]: expected an array of 2 items, found 3"
    );

    // The cell is one of the board's, and not a hole.
    assert_eq!(
        error(json!([[9, 3]])),
        "puzzle.areas[0][0]: cell 9 is outside the 3x3 grid, whose cell IDs run from 0 to 8"
    );
    assert_eq!(
        error(json!([[0, 3], [4, 3]])),
        "puzzle.areas[1][0]: cell 4 is a hole"
    );
    assert_eq!(
        error(json!([[-1, 3]])),
        "puzzle.areas[0][0]: expected a whole number from 0 to 9007199254740991, found -1"
    );
    assert_eq!(
        error(json!([["A1", 3]])),
        "puzzle.areas[0][0]: expected a whole number, found a string"
    );

    // The number is a whole number from 1 to 64.
    for (size, found) in [
        (json!(0), "0"),
        (json!(65), "65"),
        (json!(-3), "-3"),
        (json!(2.5), "2.5"),
    ] {
        assert_eq!(
            error(json!([[0, size]])),
            format!("puzzle.areas[0][1]: expected a whole number from 1 to 64, found {found}")
        );
    }
    assert_eq!(
        error(json!([[0, "3"]])),
        "puzzle.areas[0][1]: expected a whole number, found a string"
    );
    assert_eq!(
        error(json!([[0, null]])),
        "puzzle.areas[0][1]: expected a whole number, found null"
    );

    // A cell has one number at most, whether or not the two agree.
    assert_eq!(
        error(json!([[0, 3], [1, 2], [0, 3]])),
        "puzzle.areas[2]: cell 0 already has an area clue"
    );
    assert_eq!(
        error(json!([[8, 3], [8, 2]])),
        "puzzle.areas[1]: cell 8 already has an area clue"
    );
}

#[test]
fn a_colors_only_puzzle_has_no_area_clues() {
    // Its answers have no regions for a number to count.
    let colors = Parts {
        mode: "colors",
        ..Parts::new(2, 2)
    };
    assert_eq!(colors.puzzle().area_clues(), []);
    assert_eq!(
        decode_error(&colors.marked(json!([[0, 1], [3, 2]])).document()),
        "puzzle.areas: expected no area clues because answerMode is \"colors\", found 2"
    );
    // The other two modes take them.
    for mode in ["borders", "both"] {
        let parts = Parts {
            mode,
            ..colors.clone()
        };
        assert_eq!(
            parts.marked(json!([[0, 1]])).puzzle().area_clues(),
            [(0, 1)]
        );
    }
}

#[test]
fn requests_about_version_5_puzzles_keep_the_agreed_shape() {
    let row = Parts::new(4, 1).marked(json!([[0, 1], [3, 3]]));
    let answer = json!({
        "colors": [],
        "edges": [[0, 1, "border"], [1, 2, "open"], [2, 3, "open"]],
    });
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": row.document() })),
        json!({ "status": "unique", "solutions": [answer] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": row.document(), "answer": answer })),
        json!({ "status": "valid" })
    );

    // An answer keeps its two lists and nothing else. The numbers belong to
    // the puzzle.
    let open = json!({
        "colors": [],
        "edges": [[0, 1, "open"], [1, 2, "open"], [2, 3, "open"]],
    });
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": row.document(), "answer": open })),
        json!({
            "status": "invalid",
            "message": "A1 is in a region of 4 cells. Its number calls for 1.",
        })
    );
    let mut with_areas = answer.clone();
    with_areas["areas"] = json!([[0, 1], [3, 3]]);
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": row.document(), "answer": with_areas })),
        json!({ "status": "error", "message": "answer: unknown field \"areas\"" })
    );

    // Without the 3 the other cells divide in four ways, and tying A1 to B1
    // leaves none, however small the budget.
    let alone = row.marked(json!([[0, 1]]));
    let response = request(&json!({ "op": "solve", "puzzle": alone.document() }));
    assert_eq!(response["status"], "multiple");
    let tied = row.fixed(json!([[0, 1, "open"]]));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": tied.document(), "limit": 1 })),
        json!({ "status": "none", "solutions": [] })
    );

    // A malformed clue makes the request an error, in either operation.
    let message = "puzzle.areas[1][1]: expected a whole number from 1 to 64, found 0";
    let malformed = row.marked(json!([[0, 1], [3, 0]])).document();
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
