//! Version 6 puzzles: shared sides marked with the difference between the
//! sizes of the regions beside them.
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
    Answer, AnswerMode, CellId, DEFAULT_NODE_LIMIT, EdgeState, MAX_DIFFERENCE, Puzzle, Status,
    check, solve,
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
    differences: Value,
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
            alternate: false,
            region_size: None,
            region_shape: Value::Null,
        }
    }

    /// The same puzzle with these difference clues instead of its own.
    fn compared(&self, differences: Value) -> Self {
        Self {
            differences,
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

    fn document(&self) -> Value {
        json!({
            "version": 6,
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
            "rules": {
                "alternate": self.alternate,
                "regionSize": self.region_size,
                "regionShape": self.region_shape,
                "runs": null,
            },
        })
    }

    /// The version 5 document of the same puzzle, which has no difference
    /// clues to carry.
    fn document_v5(&self) -> Value {
        assert_eq!(
            self.differences,
            json!([]),
            "version 5 has no difference clues"
        );
        let mut document = self.document();
        let fields = document.as_object_mut().expect("a document is an object");
        fields.remove("differences");
        fields.insert("version".to_owned(), json!(5));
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

/// The error for a version 6 document with one value replaced.
fn changed_error(parts: &Parts, pointer: &str, value: Value) -> String {
    let mut document = parts.document();
    *document
        .pointer_mut(pointer)
        .expect("the test names a place in the document") = value;
    decode_error(&document)
}

#[test]
fn a_zero_between_two_cells_allows_one_region_or_two_alike() {
    // Two cells with a zero between them: one region of two differs from
    // itself by nothing, and two regions of one cell are the same size.
    let zero = Parts::new(2, 1).compared(json!([[0, 1, 0]]));
    assert_eq!(
        all_regions(&zero),
        [vec![vec![0], vec![1]], vec![vec![0, 1]]]
    );

    // A fixed side on the same edge says which of the two is meant.
    let apart = zero.fixed(json!([[0, 1, "border"]]));
    assert_eq!(all_regions(&apart), [[vec![0], vec![1]]]);
    let together = zero.fixed(json!([[0, 1, "open"]]));
    assert_eq!(all_regions(&together), [[vec![0, 1]]]);

    // Two cells cannot make regions that differ by one, with a fixed side
    // or without. None of this takes a search.
    let one = zero.compared(json!([[0, 1, 1]]));
    for edges in [
        json!([]),
        json!([[0, 1, "border"]]),
        json!([[0, 1, "open"]]),
    ] {
        let fixed = one.fixed(edges);
        assert_eq!(settle(&fixed), [], "{}", fixed.edges);
        assert_eq!(status(&fixed, 0), Status::None, "{}", fixed.edges);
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
fn three_differences_settle_a_ring() {
    // Of the 256 ways to draw borders on the ring, 248 divide it. A zero
    // across A1-B1, a one across C1-C2, and a two across A2-A3 leave one.
    let blank = ring();
    assert_eq!(settle(&blank).len(), 248);
    let clues = [[0, 1, 0], [2, 5, 1], [3, 6, 2]];
    let ring = blank.compared(json!(clues));
    assert_eq!(
        all_regions(&ring),
        [[vec![0, 1, 3], vec![2], vec![5, 8], vec![6], vec![7]]]
    );

    // Each clue is needed: taking one away leaves several answers.
    for (removed, answers) in [(0, 2), (1, 19), (2, 23)] {
        let mut kept = clues.to_vec();
        kept.remove(removed);
        assert_eq!(
            settle(&ring.compared(json!(kept))).len(),
            answers,
            "{removed}"
        );
    }

    // Changing only the last difference gives two answers or none.
    let last = |difference: u8| ring.compared(json!([[0, 1, 0], [2, 5, 1], [3, 6, difference]]));
    assert_eq!(settle(&last(3)).len(), 2);
    assert_eq!(settle(&last(4)), []);

    // The one answer joins A1 and B1, so a border between them leaves none.
    assert_eq!(settle(&ring.fixed(json!([[0, 1, "border"]]))), []);
    // The side is open in the answer already, and saying so changes nothing.
    assert_eq!(settle(&ring.fixed(json!([[0, 1, "open"]]))), settle(&ring));
}

#[test]
fn a_difference_beside_a_number_measures_the_other_region() {
    // Three columns and two rows, with B1 alone in its region and a
    // difference across A1-A2.
    let board = Parts::new(3, 2).marked(json!([[1, 1]]));
    let with = |difference: u8| board.compared(json!([[0, 3, difference]]));
    for (difference, answers) in [(0, 12), (1, 2), (2, 1), (3, 1), (4, 0)] {
        assert_eq!(
            settle(&with(difference)).len(),
            answers,
            "a difference of {difference}"
        );
    }
    // B1 cuts A1 off from C1, so A1 is alone unless it joins A2. For a
    // difference of two, the bottom row is one region.
    assert_eq!(
        all_regions(&with(2)),
        [[vec![0], vec![1], vec![2], vec![3, 4, 5]]]
    );
    assert_eq!(
        all_regions(&with(3)),
        [[vec![0], vec![1], vec![2, 3, 4, 5]]]
    );
}

#[test]
fn a_region_finished_first_measures_the_one_that_follows() {
    // The search fills the board from A1 on. Here the region on the left of
    // the marked side is finished before the one on the right begins, and it
    // may be the larger or the smaller of the two.
    let row = Parts::new(5, 1);
    assert_eq!(
        all_regions(&row.compared(json!([[2, 3, 2]]))),
        [[vec![0, 1, 2], vec![3], vec![4]]]
    );
    assert_eq!(
        all_regions(&row.compared(json!([[0, 1, 2]]))),
        [[vec![0], vec![1, 2, 3], vec![4]]]
    );
    assert_eq!(
        all_regions(&row.compared(json!([[1, 2, 1]]))),
        [
            vec![vec![0], vec![1], vec![2, 3], vec![4]],
            vec![vec![0, 1], vec![2], vec![3], vec![4]],
            vec![vec![0, 1], vec![2], vec![3, 4]],
            vec![vec![0, 1], vec![2, 3, 4]],
        ]
    );

    // On two rows of three the cell below a region begun at A1 can belong to
    // a region begun before the marked side comes up, or after it.
    let rectangle = Parts::new(3, 2).compared(json!([[1, 4, 3]]));
    let answers = settle(&rectangle);
    assert!(answers.len() > 1, "{}", answers.len());
    for answer in &answers {
        let (above, below) = (region_of(answer, 1), region_of(answer, 4));
        assert_eq!(above.len().abs_diff(below.len()), 3, "{answer:?}");
    }
    let above_larger = answers
        .iter()
        .filter(|answer| region_of(answer, 1).len() > region_of(answer, 4).len());
    assert!((1..answers.len()).contains(&above_larger.count()));

    // Two clues on one region must both hold. A1 and B1 are alike, alone
    // or together, and only alone do they leave C1 a region two cells
    // larger.
    assert_eq!(
        all_regions(&row.compared(json!([[0, 1, 0], [1, 2, 2]]))),
        [[vec![0], vec![1], vec![2, 3, 4]]]
    );
    assert_eq!(settle(&row.compared(json!([[0, 1, 0], [1, 2, 4]]))), []);
}

#[test]
fn any_difference_above_zero_separates_its_cells() {
    // Wherever a difference above zero holds, its side is a border.
    let square = Parts::new(2, 2).compared(json!([[0, 1, 2]]));
    let answers = settle(&square);
    assert_eq!(
        all_regions(&square),
        [vec![vec![0], vec![1, 2, 3]], vec![vec![0, 2, 3], vec![1]],]
    );
    for answer in &answers {
        assert_eq!(answer.edges[0], (0, 1, EdgeState::Border));
    }

    // So a fixed open side on it, or a chain of open sides around it, leaves
    // no answer, and that is plain before any search.
    let tied = square.fixed(json!([[0, 1, "open"]]));
    assert_eq!(settle(&tied), []);
    assert_eq!(status(&tied, 0), Status::None);
    let around = square.fixed(json!([[0, 2, "open"], [2, 3, "open"], [1, 3, "open"]]));
    assert_eq!(settle(&around), []);
    assert_eq!(status(&around, 0), Status::None);

    // A zero separates nothing, and a chain of open sides around it makes
    // the one region it allows.
    let zero = around.compared(json!([[0, 1, 0]]));
    assert_eq!(all_regions(&zero), [[vec![0, 1, 2, 3]]]);
}

#[test]
fn differences_out_of_reach_are_impossible_without_search() {
    // Every difference from 0 to 63 is read, on any board. Regions that
    // share 64 cells differ by 62 at most.
    let board = Parts::new(8, 8);
    assert_eq!(MAX_DIFFERENCE, 63);
    assert_eq!(
        status(&board.compared(json!([[0, 1, MAX_DIFFERENCE]])), 0),
        Status::None
    );
    let row = Parts::new(4, 1);
    // Two cells on each side of the middle of a row of four leave regions
    // of one or two cells there.
    for difference in [2, 3, 62, 63] {
        let far = row.compared(json!([[1, 2, difference]]));
        assert_eq!(settle(&far), [], "{difference}");
        assert_eq!(status(&far, 0), Status::None, "{difference}");
    }
    assert_eq!(settle(&row.compared(json!([[1, 2, 1]]))).len(), 2);

    // Numbers in marked cells settle sizes, and fixed borders leave little
    // room. A difference neither allows needs no search either.
    let numbered = row.marked(json!([[0, 2], [3, 1]]));
    assert_eq!(
        all_regions(&numbered.compared(json!([[1, 2, 1]]))),
        [[vec![0, 1], vec![2], vec![3]]]
    );
    for difference in [0, 2] {
        let wrong = numbered
            .marked(json!([[1, 2], [2, 1]]))
            .compared(json!([[1, 2, difference]]));
        assert_eq!(settle(&wrong), [], "{difference}");
        assert_eq!(status(&wrong, 0), Status::None, "{difference}");
    }
    let walled = row
        .fixed(json!([[0, 1, "border"], [2, 3, "border"]]))
        .compared(json!([[1, 2, 1]]));
    assert_eq!(settle(&walled), []);
    assert_eq!(status(&walled, 0), Status::None);
}

#[test]
fn a_difference_reached_late_does_not_cost_the_whole_search() {
    // On the largest board, A1 alone and 62 across A1-B1 leave the other 63
    // cells one region. Proving that the only answer must not mean growing
    // the second region in every way before the clue objects.
    let board = Parts::new(8, 8)
        .marked(json!([[0, 1]]))
        .compared(json!([[0, 1, 62]]));
    let puzzle = board.puzzle();
    let (_, status) = least_budget(&puzzle);
    assert_eq!(status, Status::Unique);
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(region_of(&analysis.solutions[0], 0), [0]);
    assert_eq!(region_of(&analysis.solutions[0], 1).len(), 63);

    // One more border anywhere leaves no answer, found as cheaply.
    let cut = board.fixed(json!([[62, 63, "border"]]));
    let (_, status) = least_budget(&cut.puzzle());
    assert_eq!(status, Status::None);

    // A side at the far end of a large blank board has answers close to the
    // first division the search tries, and two are found well within the
    // default budget.
    let far = Parts::new(8, 8).compared(json!([[62, 63, 5]]));
    let analysis = analyze(&far.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    for answer in &analysis.solutions {
        let (left, right) = (region_of(answer, 62), region_of(answer, 63));
        assert_eq!(left.len().abs_diff(right.len()), 5);
    }
}

#[test]
fn moving_a_large_difference_to_the_last_side_keeps_the_proof_small() {
    // Both orientations are possible. Each uses one singleton and all 63
    // other cells. Naming the singleton selects just one of the answers.
    for (a, b) in [(0, 1), (62, 63)] {
        let board = Parts::new(8, 8).compared(json!([[a, b, 62]]));
        assert_eq!(status(&board, 1_000), Status::Multiple);
        for cell in [a, b] {
            let marked = board.marked(json!([[cell, 1]]));
            assert_eq!(status(&marked, 1_000), Status::Unique);
        }
    }
}

#[test]
fn zero_chains_link_sizes_even_across_fixed_borders() {
    // A chain of equal sizes may pass through an open side and a
    // border. Its ends cannot have a positive difference.
    let chain = Parts::new(8, 8)
        .fixed(json!([[54, 55, "border"], [55, 63, "open"]]))
        .compared(json!([[62, 63, 0], [54, 55, 0]]));
    let cycle = chain.compared(json!([[62, 63, 0], [54, 62, 1], [54, 55, 0]]));
    assert_eq!(status(&cycle, 0), Status::None);
    let conflict = chain.marked(json!([[54, 12], [62, 7]]));
    assert_eq!(status(&conflict, 0), Status::None);

    // Equal size does not force any two of the cells to join.
    let singletons = Parts::new(3, 1)
        .compared(json!([[0, 1, 0], [1, 2, 0]]))
        .marked(json!([[2, 1]]));
    assert_eq!(status(&singletons, 100), Status::Unique);
    assert_eq!(all_regions(&singletons), [vec![vec![0], vec![1], vec![2]]]);
}

#[test]
fn a_difference_stands_beside_the_region_size_and_the_region_shape() {
    let rectangle = Parts::new(3, 2);

    // Regions of one size differ by nothing, in one region or in two. A
    // zero then says nothing new, and any other difference contradicts the
    // rule wherever the regions fall.
    let pairs = Parts {
        region_size: Some(2),
        ..rectangle.clone()
    };
    let unclued = settle(&pairs);
    assert_eq!(unclued.len(), 3);
    assert_eq!(
        settle(&pairs.compared(json!([[0, 1, 0], [1, 4, 0]]))),
        unclued
    );
    for difference in [1, 2, 4] {
        let conflicting = pairs.compared(json!([[1, 4, difference]]));
        assert_eq!(settle(&conflicting), [], "{difference}");
        assert_eq!(status(&conflicting, 0), Status::None, "{difference}");
    }

    // The same goes for a shape, whose copies all have its number of cells.
    let corners = Parts {
        region_shape: shape(CORNER),
        ..rectangle.clone()
    };
    let unclued = settle(&corners);
    assert_eq!(unclued.len(), 2);
    assert_eq!(
        settle(&corners.compared(json!([[1, 2, 0], [3, 4, 0]]))),
        unclued
    );
    let conflicting = corners.compared(json!([[1, 2, 1]]));
    assert_eq!(settle(&conflicting), []);
    assert_eq!(status(&conflicting, 0), Status::None);

    // A fixed border beside a zero still picks among the tilings.
    let split = corners
        .compared(json!([[0, 1, 0]]))
        .fixed(json!([[0, 1, "border"]]));
    assert_eq!(all_regions(&split), [[vec![0, 3, 4], vec![1, 2, 5]]]);
}

#[test]
fn the_checker_names_the_side_the_sizes_and_the_difference() {
    let row = Parts::new(5, 1).compared(json!([[2, 3, 2]]));
    let puzzle = row.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1, 2], &[3], &[4]])),
        Ok(())
    );
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0], &[1, 2], &[3, 4]])),
        Err(
            "C1 is in a region of 2 cells and D1 is in a region of 2 cells, a difference of 0. \
             The clue between them calls for 2."
                .to_owned()
        )
    );
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1], &[2], &[3, 4]])),
        Err(
            "C1 is in a region of 1 cell and D1 is in a region of 2 cells, a difference of 1. \
             The clue between them calls for 2."
                .to_owned()
        )
    );
    // One region on both sides cannot differ from itself.
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1], &[2, 3, 4]])),
        Err(
            "C1 and D1 are in the same region of 3 cells. The clue between them calls for a \
             difference of 2."
                .to_owned()
        )
    );

    // A zero accepts one region and two regions alike, and names the sizes
    // of two that are not.
    let zero = row.compared(json!([[2, 3, 0]]));
    let puzzle = zero.puzzle();
    for regions in [
        &[&[0, 1, 2, 3, 4][..]][..],
        &[&[0][..], &[1, 2], &[3, 4]],
        &[&[0], &[1], &[2], &[3], &[4]],
    ] {
        assert_eq!(check(&puzzle, &divided(&puzzle, regions)), Ok(()));
    }
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1, 2], &[3, 4]])),
        Err(
            "C1 is in a region of 3 cells and D1 is in a region of 2 cells, a difference of 1. \
             The clue between them calls for 0."
                .to_owned()
        )
    );

    // The letter is the column and the number the row, as on the board, and
    // the sides are looked at in order, so the first that is wrong is named.
    let ring = ring().compared(json!([[3, 6, 2], [2, 5, 1], [0, 1, 0]]));
    let puzzle = ring.puzzle();
    let answer = divided(&puzzle, &[&[0, 1, 3], &[2], &[5, 8], &[6], &[7]]);
    assert_eq!(check(&puzzle, &answer), Ok(()));
    let singles = divided(&puzzle, &[&[0], &[1], &[2], &[3], &[5], &[6], &[7], &[8]]);
    assert_eq!(
        check(&puzzle, &singles),
        Err(
            "C1 is in a region of 1 cell and C2 is in a region of 1 cell, a difference of 0. \
             The clue between them calls for 1."
                .to_owned()
        )
    );
    let answer = divided(&puzzle, &[&[0, 1, 3], &[2], &[5, 8], &[6, 7]]);
    assert_eq!(
        check(&puzzle, &answer),
        Err(
            "A2 is in a region of 3 cells and A3 is in a region of 2 cells, a difference of 1. \
             The clue between them calls for 2."
                .to_owned()
        )
    );

    // Fixed sides, the region size, and the numbers are judged first.
    let fixed = row.fixed(json!([[2, 3, "open"]]));
    let puzzle = fixed.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0, 1, 2], &[3], &[4]])),
        Err("the edge between cells 2 and 3 must stay open, as the puzzle gives it".to_owned())
    );
    let numbered = row.marked(json!([[4, 2]]));
    let puzzle = numbered.puzzle();
    assert_eq!(
        check(&puzzle, &divided(&puzzle, &[&[0], &[1, 2], &[3], &[4]])),
        Err("E1 is in a region of 1 cell. Its number calls for 2.".to_owned())
    );
}

#[test]
fn a_side_can_carry_a_difference_a_fixed_state_and_a_relation() {
    // Two cells answered with colors and borders. The side between them asks
    // for regions that differ by nothing, a border, and one color: three
    // clues that say nothing about one another.
    let pair = Parts {
        mode: "both",
        colors: json!([[0, "yellow"]]),
        relations: json!([[0, 1, "same"]]),
        ..Parts::new(2, 1)
    }
    .compared(json!([[0, 1, 0]]))
    .fixed(json!([[0, 1, "border"]]));
    let puzzle = pair.puzzle();
    assert_eq!(puzzle.difference_clues(), [(0, 1, 0)]);
    assert_eq!(puzzle.edge_clues().len(), 1);
    assert_eq!(puzzle.relations().len(), 1);
    let counted = confirm(&pair.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (1, 1));

    // Colors play no part in measuring a region. Without the relation the
    // second cell takes either color, and the regions stay as they were.
    let unrelated = Parts {
        relations: json!([]),
        ..pair.clone()
    };
    let counted = confirm(&unrelated.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (2, 1));
    // The alternating rule colors neighbors apart whether or not a border
    // lies between them, so it contradicts the relation and not the clue.
    let alternating = Parts {
        alternate: true,
        ..pair.clone()
    };
    let counted = confirm(&alternating.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (0, 1));

    // A difference no regions have leaves no answer however many colorings
    // there are.
    let impossible = unrelated.compared(json!([[0, 1, 1]]));
    let counted = confirm(&impossible.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (2, 0));
    assert_eq!(status(&impossible, 0), Status::None);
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

/// A puzzle with difference clues on one of the [`BOARDS`]. Half the puzzles
/// take their differences, numbers, and fixed sides from one way of dividing
/// the blank board, which keeps them solvable; the rest get arbitrary ones,
/// which often conflict.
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
    // With a rule about every region, a division that follows it, where the
    // board has one.
    let followed = divisions(&blank.document());
    let source = (round.is_multiple_of(2) && !followed.is_empty())
        .then(|| answer_of(&puzzle, 0, sequence.pick(&followed)));

    let mut differences = Vec::new();
    let mut edges = Vec::new();
    for (index, (low, high)) in puzzle.grid().adjacencies().into_iter().enumerate() {
        if sequence.chance(4) {
            let difference = match &source {
                Some(answer) if answer.edges[index].2 == EdgeState::Open => 0,
                Some(answer) => region_of(answer, low)
                    .len()
                    .abs_diff(region_of(answer, high).len()),
                None => usize::try_from(sequence.below(4)).expect("a small difference"),
            };
            differences.push(json!([low, high, difference]));
        }
        // A fixed side may lie on a side with a difference or on another.
        if sequence.chance(6) {
            let state = match &source {
                Some(answer) => answer.edges[index].2,
                None if sequence.chance(2) => EdgeState::Open,
                None => EdgeState::Border,
            };
            edges.push(json!([low, high, state.name()]));
        }
    }
    // Difference clues may come in any order.
    if sequence.chance(2) {
        differences.reverse();
    }
    let mut areas = Vec::new();
    for cell in puzzle.grid().cells() {
        if sequence.chance(6) {
            let size = match &source {
                Some(answer) => region_of(answer, cell).len(),
                None => usize::try_from(sequence.below(4)).expect("a small size") + 1,
            };
            areas.push(json!([cell, size]));
        }
    }
    blank
        .compared(json!(differences))
        .marked(json!(areas))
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
fn the_solver_agrees_with_a_count_of_every_answer_when_sides_have_differences() {
    let mut sequence = Sequence(2041);
    let mut seen = [0_usize; 3];
    let mut clued = 0;

    for round in 0..600 {
        let parts = random_puzzle(&mut sequence, round);
        // `settle` judges every combination of borders from the document
        // alone, and holds the checker and the solver to what it finds.
        let answers = settle(&parts);
        small_budgets_never_guess(&parts, &answers, round);
        seen[answers.len().min(2)] += 1;
        clued += usize::from(parts.differences != json!([]));
    }

    // The comparison means little unless every outcome came up often, on
    // puzzles that have differences.
    assert!(seen.iter().all(|&times| times >= 60), "{seen:?}");
    assert!(clued >= 450, "{clued}");
}

#[test]
fn the_solver_agrees_with_a_count_of_every_answer_with_differences_and_colors() {
    let mut sequence = Sequence(2042);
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
            // contradict the colors. A relation may share its side with a
            // difference.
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
        // `confirm` counts the colorings and the ways to draw the borders
        // from the document alone and holds the solver and the checker to
        // the count.
        let counted = confirm(&parts.document());
        seen[counted.answers().min(2)] += 1;
    }

    assert!(seen.iter().all(|&times| times >= 10), "{seen:?}");
}

#[test]
fn a_puzzle_without_differences_is_solved_as_before() {
    // The version 6 document with an empty list is the version 5 puzzle, and
    // the search spends its budget on it in exactly the same way, with or
    // without numbers and rules about its regions.
    let mut sequence = Sequence(2043);
    for round in 0..200 {
        let parts = random_puzzle(&mut sequence, round).compared(json!([]));
        let (newer, older) = (parts.puzzle(), puzzle(&parts.document_v5()));
        assert_eq!(newer, older, "round {round}");
        assert_eq!(newer.difference_clues(), []);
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
    assert_eq!(least_budget(&puzzle(&blank.document_v5())), (nodes, status));
}

#[test]
fn a_search_for_differences_that_cannot_finish_is_inconclusive() {
    // The ring with its three differences has one answer. Too small a budget
    // finds nothing or finds it without proof, and never calls it unique.
    let ring = ring().compared(json!([[0, 1, 0], [2, 5, 1], [3, 6, 2]]));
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
fn version_6_adds_difference_clues() {
    let ring = ring().compared(json!([[3, 6, 2], [0, 1, 0], [2, 5, 1]]));
    let puzzle = ring.puzzle();
    assert_eq!(puzzle.answer_mode(), AnswerMode::Borders);
    // The clues may be listed in any order and are kept by side.
    assert_eq!(puzzle.difference_clues(), [(0, 1, 0), (2, 5, 1), (3, 6, 2)]);
    assert_eq!(
        puzzle,
        ring.compared(json!([[0, 1, 0], [2, 5, 1], [3, 6, 2]]))
            .puzzle()
    );
    assert_ne!(
        puzzle,
        ring.compared(json!([[0, 1, 0], [2, 5, 1]])).puzzle()
    );
    // A zero is a clue, and not the same puzzle as no clue.
    assert_ne!(
        ring.compared(json!([[0, 1, 0]])).puzzle(),
        ring.compared(json!([])).puzzle()
    );

    // Every difference from 0 to 63 is read, on any board, and a whole
    // number may be written with a zero fraction.
    let pair = Parts::new(2, 1);
    for difference in 0..=MAX_DIFFERENCE {
        assert_eq!(
            pair.compared(json!([[0, 1, difference]]))
                .puzzle()
                .difference_clues(),
            [(0, 1, difference)]
        );
    }
    assert_eq!(
        pair.compared(json!([[0.0, 1.0, 2.0]]))
            .puzzle()
            .difference_clues(),
        [(0, 1, 2)]
    );

    // A document without the clues is the version 5 puzzle.
    assert_eq!(pair.puzzle(), common::puzzle(&pair.document_v5()));
}

#[test]
fn the_version_decides_whether_a_puzzle_has_difference_clues() {
    let row = Parts::new(4, 1);

    // Version 6 requires the field, even to say there are no clues.
    let mut missing = row.document();
    missing
        .as_object_mut()
        .expect("a document is an object")
        .remove("differences");
    assert_eq!(
        decode_error(&missing),
        "puzzle: missing field \"differences\""
    );

    // It keeps the fields and rules the versions before it added.
    for name in ["answerMode", "relations", "areas", "rules"] {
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
                "differences": [],
            })
        ),
        "puzzle.rules: unknown field \"differences\""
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
        json!({
            "version": 4, "title": "", "width": 4, "height": 1, "holes": [],
            "answerMode": "borders", "colors": [], "edges": [], "relations": [],
            "rules": {
                "alternate": false, "regionSize": null, "regionShape": null, "runs": null,
            },
        }),
        row.document_v5(),
    ];
    for document in older {
        assert!(Puzzle::from_value(&document).is_ok(), "{document}");
        for differences in [json!([]), json!([[0, 1, 0]])] {
            let mut document = document.clone();
            document["differences"] = differences;
            assert_eq!(
                decode_error(&document),
                "puzzle: unknown field \"differences\"",
                "{document}"
            );
        }
    }

    // A version 6 document cannot be relabeled as an older or a newer one.
    assert_eq!(
        changed_error(&row, "/version", json!(5)),
        "puzzle: unknown field \"differences\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(7)),
        "puzzle: missing field \"shapes\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(8)),
        "puzzle: missing field \"shapes\""
    );
    assert_eq!(
        changed_error(&row, "/version", json!(11)),
        "puzzle.version: unsupported puzzle version 11; this engine reads versions 1, 2, 3, 4, \
         5, 6, 7, 8, 9, and 10"
    );
}

#[test]
fn difference_clue_errors_name_the_place_and_the_problem() {
    let ring = ring();
    let error = |differences: Value| changed_error(&ring, "/differences", differences);

    assert_eq!(
        error(json!(null)),
        "puzzle.differences: expected an array, found null"
    );
    assert_eq!(
        error(json!({})),
        "puzzle.differences: expected an array, found an object"
    );
    assert_eq!(
        error(json!([[0, 1, 0], 1])),
        "puzzle.differences[1]: expected an array, found a number"
    );
    assert_eq!(
        error(json!([[0, 1]])),
        "puzzle.differences[0]: expected an array of 3 items, found 2"
    );
    assert_eq!(
        error(json!([[0, 1, 0, 0]])),
        "puzzle.differences[0]: expected an array of 3 items, found 4"
    );

    // The cells are two of the board's, not holes, that share a side, with
    // the lower ID first.
    assert_eq!(
        error(json!([[8, 9, 1]])),
        "puzzle.differences[0][1]: cell 9 is outside the 3x3 grid, whose cell IDs run from 0 \
         to 8"
    );
    assert_eq!(
        error(json!([[0, 1, 0], [3, 4, 1]])),
        "puzzle.differences[1][1]: cell 4 is a hole"
    );
    assert_eq!(
        error(json!([[1, 0, 1]])),
        "puzzle.differences[0]: write the lower cell ID first: [0, 1, ...]"
    );
    assert_eq!(
        error(json!([[1, 1, 1]])),
        "puzzle.differences[0]: an edge joins two cells, not cell 1 twice"
    );
    // A2 and C2 lie on either side of the hole, and A1 and C3 nowhere near.
    for (low, high) in [(3, 5), (0, 8), (2, 3)] {
        assert_eq!(
            error(json!([[low, high, 1]])),
            format!("puzzle.differences[0]: cells {low} and {high} do not share a side")
        );
    }
    assert_eq!(
        error(json!([["A1", 1, 1]])),
        "puzzle.differences[0][0]: expected a whole number, found a string"
    );

    // The difference is a whole number from 0 to 63, not a name.
    for (difference, found) in [(json!(64), "64"), (json!(-1), "-1"), (json!(1.5), "1.5")] {
        assert_eq!(
            error(json!([[0, 1, difference]])),
            format!(
                "puzzle.differences[0][2]: expected a whole number from 0 to 63, found {found}"
            )
        );
    }
    for (difference, kind) in [
        (json!("1"), "a string"),
        (json!("border"), "a string"),
        (json!(null), "null"),
        (json!(true), "a boolean"),
    ] {
        assert_eq!(
            error(json!([[0, 1, difference]])),
            format!("puzzle.differences[0][2]: expected a whole number, found {kind}")
        );
    }

    // A side has one difference at most, whether or not the two agree.
    assert_eq!(
        error(json!([[0, 1, 0], [2, 5, 1], [0, 1, 0]])),
        "puzzle.differences[2]: the edge between cells 0 and 1 already has a difference clue"
    );
    assert_eq!(
        error(json!([[7, 8, 1], [7, 8, 2]])),
        "puzzle.differences[1]: the edge between cells 7 and 8 already has a difference clue"
    );
}

#[test]
fn a_colors_only_puzzle_has_no_difference_clues() {
    // Its answers have no regions for a clue to compare.
    let colors = Parts {
        mode: "colors",
        ..Parts::new(2, 2)
    };
    assert_eq!(colors.puzzle().difference_clues(), []);
    assert_eq!(
        decode_error(&colors.compared(json!([[0, 1, 0], [2, 3, 1]])).document()),
        "puzzle.differences: expected no difference clues because answerMode is \"colors\", \
         found 2"
    );
    // The other two modes take them.
    for mode in ["borders", "both"] {
        let parts = Parts {
            mode,
            ..colors.clone()
        };
        assert_eq!(
            parts
                .compared(json!([[0, 1, 0]]))
                .puzzle()
                .difference_clues(),
            [(0, 1, 0)]
        );
    }
}

#[test]
fn requests_about_version_6_puzzles_keep_the_agreed_shape() {
    let row = Parts::new(5, 1).compared(json!([[2, 3, 2]]));
    let answer = json!({
        "colors": [],
        "edges": [[0, 1, "open"], [1, 2, "open"], [2, 3, "border"], [3, 4, "border"]],
    });
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": row.document() })),
        json!({ "status": "unique", "solutions": [answer] })
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": row.document(), "answer": answer })),
        json!({ "status": "valid" })
    );

    // An answer keeps its two lists and nothing else. The differences belong
    // to the puzzle.
    let open = json!({
        "colors": [],
        "edges": [[0, 1, "open"], [1, 2, "open"], [2, 3, "open"], [3, 4, "open"]],
    });
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": row.document(), "answer": open })),
        json!({
            "status": "invalid",
            "message": "C1 and D1 are in the same region of 5 cells. The clue between them \
                        calls for a difference of 2.",
        })
    );
    let mut with_differences = answer.clone();
    with_differences["differences"] = json!([[2, 3, 2]]);
    assert_eq!(
        request(&json!({
            "op": "check", "puzzle": row.document(), "answer": with_differences,
        })),
        json!({ "status": "error", "message": "answer: unknown field \"differences\"" })
    );

    // A zero there leaves several answers, and a fixed open side under the
    // two leaves none, however small the budget.
    let zero = row.compared(json!([[2, 3, 0]]));
    let response = request(&json!({ "op": "solve", "puzzle": zero.document() }));
    assert_eq!(response["status"], "multiple");
    let tied = row.fixed(json!([[2, 3, "open"]]));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": tied.document(), "limit": 1 })),
        json!({ "status": "none", "solutions": [] })
    );

    // A malformed clue makes the request an error, in either operation.
    let message = "puzzle.differences[0][2]: expected a whole number from 0 to 63, found 64";
    let malformed = row.compared(json!([[2, 3, 64]])).document();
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
