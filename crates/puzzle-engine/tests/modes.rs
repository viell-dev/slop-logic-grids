//! Version 2 puzzles: answers made of colors alone, of borders alone, or of
//! both, and relations between the colors of neighboring cells.
//!
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use common::{analyze, puzzle, region_of};
use puzzle_engine::{Answer, Color, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, check};
use serde_json::{Value, json};

use Color::{Blue, Yellow};
use EdgeState::{Border, Open};

/// The parts of a puzzle that vary between these tests. The rest is a board
/// without holes, clues, relations, or rules.
struct Parts {
    width: u8,
    height: u8,
    holes: Value,
    colors: Value,
    edges: Value,
    relations: Value,
    alternate: bool,
    region_size: Option<u8>,
}

impl Parts {
    fn new(width: u8, height: u8) -> Self {
        Self {
            width,
            height,
            holes: json!([]),
            colors: json!([]),
            edges: json!([]),
            relations: json!([]),
            alternate: false,
            region_size: None,
        }
    }

    fn puzzle(&self, mode: &str) -> Puzzle {
        puzzle(&json!({
            "version": 2,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "answerMode": mode,
            "colors": self.colors,
            "edges": self.edges,
            "relations": self.relations,
            "rules": { "alternate": self.alternate, "regionSize": self.region_size },
        }))
    }

    /// The same puzzle as a version 1 document, which has no relations.
    fn version_1(&self) -> Puzzle {
        assert_eq!(self.relations, json!([]));
        puzzle(&json!({
            "version": 1,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "colors": self.colors,
            "edges": self.edges,
            "rules": { "alternate": self.alternate, "regionSize": self.region_size },
        }))
    }
}

fn status(puzzle: &Puzzle) -> Status {
    analyze(puzzle, DEFAULT_NODE_LIMIT).status
}

/// The colors of an answer, without the cell IDs.
fn colors(answer: &Answer) -> Vec<Color> {
    answer.colors.iter().map(|&(_, color)| color).collect()
}

/// A row of three cells whose first two match and whose last two differ.
fn row_of_three() -> Parts {
    Parts {
        relations: json!([[0, 1, "same"], [1, 2, "different"]]),
        ..Parts::new(3, 1)
    }
}

#[test]
fn relations_and_one_color_settle_a_row() {
    let row = Parts {
        colors: json!([[0, "blue"]]),
        ..row_of_three()
    };
    let analysis = analyze(&row.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        analysis.solutions[0],
        Answer {
            colors: vec![(0, Blue), (1, Blue), (2, Yellow)],
            edges: vec![],
            tiles: Vec::new(),
        }
    );

    // A clue at the far end settles the row just as well.
    let row = Parts {
        colors: json!([[2, "blue"]]),
        ..row_of_three()
    };
    let analysis = analyze(&row.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(colors(&analysis.solutions[0]), [Yellow, Yellow, Blue]);
}

#[test]
fn relations_without_a_color_leave_two_mirror_images() {
    let analysis = analyze(&row_of_three().puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let mut found: Vec<_> = analysis.solutions.iter().map(colors).collect();
    found.sort_by_key(|colors| colors[0] == Yellow);
    assert_eq!(found, [[Blue, Blue, Yellow], [Yellow, Yellow, Blue]]);
    for answer in &analysis.solutions {
        assert_eq!(answer.edges, []);
    }
}

#[test]
fn clues_that_contradict_a_relation_leave_no_answer() {
    // Alternation asks the first two cells to differ and the relation asks
    // them to match. The puzzle is still a valid document.
    let alternating = Parts {
        colors: json!([[0, "blue"]]),
        alternate: true,
        ..row_of_three()
    };
    // Given colors can contradict a relation of either kind.
    let matching = Parts {
        colors: json!([[1, "blue"], [2, "blue"]]),
        ..row_of_three()
    };
    let differing = Parts {
        colors: json!([[0, "blue"], [1, "yellow"]]),
        ..row_of_three()
    };
    // So can a clue two cells away, through the relations between.
    let distant = Parts {
        colors: json!([[0, "blue"], [2, "blue"]]),
        ..row_of_three()
    };
    for parts in [&alternating, &matching, &differing, &distant] {
        for mode in ["colors", "both"] {
            let puzzle = parts.puzzle(mode);
            assert_eq!(status(&puzzle), Status::None, "{puzzle:?}");
            // No search is needed to find this out.
            assert_eq!(analyze(&puzzle, 0).status, Status::None, "{puzzle:?}");
        }
    }

    // Alternation agrees with a "different" relation, which then adds nothing.
    let agreeing = Parts {
        colors: json!([[0, "blue"]]),
        relations: json!([[0, 1, "different"]]),
        alternate: true,
        ..Parts::new(3, 1)
    };
    let analysis = analyze(&agreeing.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(colors(&analysis.solutions[0]), [Blue, Yellow, Blue]);
}

#[test]
fn a_loop_of_relations_must_change_color_an_even_number_of_times() {
    let around = |last: &str| Parts {
        relations: json!([[0, 1, "same"], [0, 2, "same"], [1, 3, "same"], [2, 3, last]]),
        ..Parts::new(2, 2)
    };
    // Three matches carry cell 0's color all the way round to cell 2, which
    // then cannot differ from it. No clue is involved.
    let odd = around("different");
    assert_eq!(status(&odd.puzzle("colors")), Status::None);
    assert_eq!(analyze(&odd.puzzle("both"), 0).status, Status::None);

    let even = around("same");
    let analysis = analyze(&even.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let mut found: Vec<_> = analysis.solutions.iter().map(colors).collect();
    found.sort_by_key(|colors| colors[0] == Yellow);
    assert_eq!(found, [[Blue; 4], [Yellow; 4]]);

    // Two changes of color around the loop are as good as none.
    let striped = Parts {
        colors: json!([[3, "yellow"]]),
        relations: json!([
            [0, 1, "same"],
            [0, 2, "different"],
            [1, 3, "different"],
            [2, 3, "same"]
        ]),
        ..Parts::new(2, 2)
    };
    let analysis = analyze(&striped.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(colors(&analysis.solutions[0]), [Blue, Blue, Yellow, Yellow]);
}

#[test]
fn a_square_divides_into_pairs_two_ways_without_any_color() {
    let pairs = Parts {
        region_size: Some(2),
        ..Parts::new(2, 2)
    };
    let analysis = analyze(&pairs.puzzle("borders"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let mut found: Vec<_> = analysis
        .solutions
        .iter()
        .map(|answer| {
            assert_eq!(answer.colors, []);
            region_of(answer, 0)
        })
        .collect();
    found.sort();
    assert_eq!(found, [[0, 1], [0, 2]]);

    // Pinning the top side open leaves the horizontal pairs.
    let pinned = Parts {
        edges: json!([[0, 1, "open"]]),
        ..pairs
    };
    let analysis = analyze(&pinned.puzzle("borders"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        analysis.solutions[0],
        Answer {
            colors: vec![],
            edges: vec![(0, 1, Open), (0, 2, Border), (1, 3, Border), (2, 3, Open)],
            tiles: Vec::new(),
        }
    );
}

#[test]
fn a_relation_and_an_edge_clue_on_one_side_are_independent() {
    let pair = |edges: Value, relation: &str| Parts {
        colors: json!([[0, "blue"]]),
        edges,
        relations: json!([[0, 1, relation]]),
        ..Parts::new(2, 1)
    };

    // Each relation holds across each state of the edge it sits on.
    for (relation, second) in [("same", Blue), ("different", Yellow)] {
        for (state, name) in [(Open, "open"), (Border, "border")] {
            let fixed = pair(json!([[0, 1, name]]), relation).puzzle("both");
            let analysis = analyze(&fixed, DEFAULT_NODE_LIMIT);
            assert_eq!(analysis.status, Status::Unique, "{relation} across {name}");
            assert_eq!(
                analysis.solutions[0],
                Answer {
                    colors: vec![(0, Blue), (1, second)],
                    edges: vec![(0, 1, state)],
                    tiles: Vec::new(),
                }
            );
        }
    }

    // Without the edge clue the two answers differ on that edge and nowhere
    // else: the relation says nothing about it.
    let free = pair(json!([]), "same").puzzle("both");
    let analysis = analyze(&free, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let [first, second] = analysis.solutions.as_slice() else {
        panic!("expected two answers, found {:?}", analysis.solutions);
    };
    assert_eq!(colors(first), [Blue, Blue]);
    assert_eq!(first.colors, second.colors);
    let mut states = [first.edges[0].2, second.edges[0].2];
    states.sort_by_key(|&state| state == Border);
    assert_eq!(states, [Open, Border]);

    // Answered with colors alone, the same puzzle has one answer.
    let analysis = analyze(
        &pair(json!([]), "same").puzzle("colors"),
        DEFAULT_NODE_LIMIT,
    );
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].edges, []);
}

#[test]
fn a_kind_of_variable_left_out_adds_no_answers() {
    // Every color is given, and nothing says where the borders go.
    let colored = Parts {
        colors: json!([[0, "blue"], [1, "yellow"], [2, "yellow"], [3, "blue"]]),
        ..Parts::new(2, 2)
    };
    assert_eq!(status(&colored.version_1()), Status::Multiple);
    assert_eq!(status(&colored.puzzle("both")), Status::Multiple);
    let analysis = analyze(&colored.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(colors(&analysis.solutions[0]), [Blue, Yellow, Yellow, Blue]);
    assert_eq!(analysis.solutions[0].edges, []);

    // Every edge is given, and nothing says how the cells are colored.
    let divided = Parts {
        edges: json!([
            [0, 1, "open"],
            [0, 2, "border"],
            [1, 3, "border"],
            [2, 3, "open"]
        ]),
        ..Parts::new(2, 2)
    };
    assert_eq!(status(&divided.version_1()), Status::Multiple);
    assert_eq!(status(&divided.puzzle("both")), Status::Multiple);
    let analysis = analyze(&divided.puzzle("borders"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].colors, []);
    assert_eq!(region_of(&analysis.solutions[0], 2), [2, 3]);

    // A version 1 puzzle and its version 2 spelling have the same answers.
    for parts in [&colored, &divided] {
        assert_eq!(
            analyze(&parts.version_1(), DEFAULT_NODE_LIMIT),
            analyze(&parts.puzzle("both"), DEFAULT_NODE_LIMIT)
        );
    }
}

#[test]
fn a_hole_separates_the_cells_beside_it_in_every_mode() {
    // Alternation does not reach across the hole, so cell 2 stays free.
    let row = Parts {
        holes: json!([1]),
        colors: json!([[0, "blue"]]),
        alternate: true,
        ..Parts::new(3, 1)
    };
    let analysis = analyze(&row.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    let mut found: Vec<_> = analysis.solutions.iter().map(colors).collect();
    found.sort_by_key(|colors| colors[1] == Yellow);
    assert_eq!(found, [[Blue, Blue], [Blue, Yellow]]);

    // The two cells left share no side, so an answer made of borders is
    // empty: one answer when single cells will do, none when pairs are needed.
    let singles = Parts {
        holes: json!([1]),
        region_size: Some(1),
        ..Parts::new(3, 1)
    };
    let analysis = analyze(&singles.puzzle("borders"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0], Answer::default());
    let pairs = Parts {
        region_size: Some(2),
        ..singles
    };
    assert_eq!(status(&pairs.puzzle("borders")), Status::None);
}

#[test]
fn disconnected_parts_are_settled_separately() {
    // A column of holes leaves two columns of three cells, 0-3-6 and 2-5-8.
    let columns = |colors: Value| Parts {
        holes: json!([1, 4, 7]),
        colors,
        relations: json!([
            [0, 3, "same"],
            [3, 6, "different"],
            [2, 5, "different"],
            [5, 8, "different"]
        ]),
        ..Parts::new(3, 3)
    };

    // The clue settles the left column and says nothing about the right one,
    // which the two answers color in mirror image.
    let analysis = analyze(
        &columns(json!([[6, "blue"]])).puzzle("colors"),
        DEFAULT_NODE_LIMIT,
    );
    assert_eq!(analysis.status, Status::Multiple);
    let mut found: Vec<_> = analysis.solutions.iter().map(colors).collect();
    found.sort_by_key(|colors| colors[1] == Yellow);
    // In cell order: 0, 2, 3, 5, 6, 8.
    assert_eq!(
        found,
        [
            [Yellow, Blue, Yellow, Yellow, Blue, Blue],
            [Yellow, Yellow, Yellow, Blue, Blue, Yellow],
        ]
    );

    let settled = columns(json!([[6, "blue"], [5, "blue"]]));
    let analysis = analyze(&settled.puzzle("colors"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        colors(&analysis.solutions[0]),
        [Yellow, Yellow, Yellow, Blue, Blue, Yellow]
    );

    // A contradiction in one part leaves no answer however free the other is.
    let broken = columns(json!([[0, "blue"], [6, "blue"]]));
    assert_eq!(status(&broken.puzzle("colors")), Status::None);

    // With borders as well, each column must also divide into regions.
    let threes = Parts {
        region_size: Some(3),
        ..columns(json!([[6, "blue"], [5, "blue"]]))
    };
    let analysis = analyze(&threes.puzzle("both"), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(region_of(&analysis.solutions[0], 0), [0, 3, 6]);
    assert_eq!(region_of(&analysis.solutions[0], 2), [2, 5, 8]);
}

#[test]
fn the_checker_reads_relations_whatever_the_edge_between() {
    let puzzle = Parts {
        relations: json!([[0, 1, "same"], [1, 2, "different"]]),
        ..Parts::new(3, 1)
    }
    .puzzle("both");
    let answer = |colors: [Color; 3], edges: [EdgeState; 2]| Answer {
        colors: (0..).zip(colors).collect(),
        edges: vec![(0, 1, edges[0]), (1, 2, edges[1])],
        tiles: Vec::new(),
    };

    for edges in [
        [Open, Open],
        [Open, Border],
        [Border, Open],
        [Border, Border],
    ] {
        assert_eq!(
            check(&puzzle, &answer([Yellow, Yellow, Blue], edges)),
            Ok(())
        );
        assert_eq!(
            check(&puzzle, &answer([Yellow, Blue, Yellow], edges)),
            Err("cells 0 and 1 must have the same color, as the puzzle gives it".to_owned())
        );
        assert_eq!(
            check(&puzzle, &answer([Blue, Blue, Blue], edges)),
            Err("cells 1 and 2 must have different colors, as the puzzle gives it".to_owned())
        );
    }
}

#[test]
fn the_checker_rejects_an_answer_to_what_the_puzzle_leaves_out() {
    let colored = vec![(0, Blue), (1, Blue)];
    let joined = vec![(0, 1, Open)];
    let complete = Answer {
        colors: colored.clone(),
        edges: joined.clone(),
        tiles: Vec::new(),
    };
    let colors_alone = Answer {
        colors: colored,
        edges: vec![],
        tiles: Vec::new(),
    };
    let borders_alone = Answer {
        colors: vec![],
        edges: joined,
        tiles: Vec::new(),
    };
    let pair = Parts::new(2, 1);

    let puzzle = pair.puzzle("colors");
    assert_eq!(check(&puzzle, &colors_alone), Ok(()));
    assert_eq!(
        check(&puzzle, &complete),
        Err(
            "the edge between cells 0 and 1 has a state, but this puzzle's answers have no \
             borders"
                .to_owned()
        )
    );
    assert_eq!(
        check(&puzzle, &borders_alone),
        Err("cell 0 has no color".to_owned())
    );

    let puzzle = pair.puzzle("borders");
    assert_eq!(check(&puzzle, &borders_alone), Ok(()));
    assert_eq!(
        check(&puzzle, &complete),
        Err("cell 0 is colored, but this puzzle's answers have no colors".to_owned())
    );
    assert_eq!(
        check(&puzzle, &colors_alone),
        Err("cell 0 is colored, but this puzzle's answers have no colors".to_owned())
    );
    assert_eq!(
        check(&puzzle, &Answer::default()),
        Err("the edge between cells 0 and 1 is neither open nor a border".to_owned())
    );

    // With both kinds, each list must be complete.
    let puzzle = pair.puzzle("both");
    assert_eq!(check(&puzzle, &complete), Ok(()));
    assert_eq!(
        check(&puzzle, &colors_alone),
        Err("the edge between cells 0 and 1 is neither open nor a border".to_owned())
    );
    assert_eq!(
        check(&puzzle, &borders_alone),
        Err("cell 0 has no color".to_owned())
    );
}

#[test]
fn only_a_search_for_borders_spends_the_budget() {
    // Sixty-four free cells: 2^64 colorings, of which two are enough to see.
    let free = Parts::new(8, 8);
    assert_eq!(analyze(&free.puzzle("colors"), 0).status, Status::Multiple);

    // One relation on every side of a full board, and a clue to settle it.
    let board = free.puzzle("colors");
    let relations: Vec<_> = board
        .grid()
        .adjacencies()
        .into_iter()
        .map(|(low, high)| json!([low, high, "different"]))
        .collect();
    let checkered = Parts {
        colors: json!([[63, "yellow"]]),
        relations: json!(relations),
        ..Parts::new(8, 8)
    };
    let analysis = analyze(&checkered.puzzle("colors"), 0);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].colors[0], (0, Yellow));
    assert_eq!(analysis.solutions[0].colors[1], (1, Blue));

    // The board of `constraints.rs` that only an exhaustive search settles
    // still runs out of budget when its answers are borders alone.
    let mutilated = Parts {
        holes: json!([0, 63]),
        region_size: Some(2),
        ..Parts::new(8, 8)
    };
    let analysis = analyze(&mutilated.puzzle("borders"), 10_000);
    assert_eq!(analysis.status, Status::Inconclusive);
    assert_eq!(analysis.solutions, []);
}
