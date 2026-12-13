//! Version 4 puzzles: clues that list the runs of one color along a row or a
//! column.
//!
//! Most of these tests count the answers independently. `common::count` tries
//! every combination of the ways to color each row and judges each board from
//! the puzzle document, without the engine's checker or solver, so the counts
//! say how many answers there are whichever of them a search finds first.
//!
//! These puzzles are written out here so the cases hold even without the
//! shared files, which `shared_fixtures.rs` covers.

mod common;

use common::{analyze, answer_of, colors_hold, confirm, count, puzzle, region_of, row_counts};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    Answer, AnswerMode, Color, DEFAULT_NODE_LIMIT, EdgeState, MAX_RUN_LENGTH, MAX_RUNS_PER_LINE,
    Puzzle, Status, check, solve,
};
use serde_json::{Value, json};

use Color::{Blue, Yellow};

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
            alternate: false,
            region_size: None,
            runs: Value::Null,
        }
    }

    /// The same puzzle with blue runs along its rows and columns. `null`
    /// leaves a line without a clue.
    fn runs(&self, rows: Value, columns: Value) -> Self {
        let mut runs = json!({ "ink": "blue" });
        runs["rows"] = rows;
        runs["columns"] = columns;
        Self {
            runs,
            ..self.clone()
        }
    }

    fn document(&self) -> Value {
        json!({
            "version": 4,
            "title": "",
            "width": self.width,
            "height": self.height,
            "holes": self.holes,
            "answerMode": self.mode,
            "colors": self.colors,
            "edges": self.edges,
            "relations": self.relations,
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

    /// The puzzle with yellow for blue and blue for yellow in its run clues
    /// and its color clues.
    fn swapped(&self) -> Self {
        let other = |color: &Value| if color == "blue" { "yellow" } else { "blue" };
        let mut swapped = self.clone();
        swapped.runs["ink"] = json!(other(&self.runs["ink"]));
        for clue in swapped.colors.as_array_mut().expect("the clues are a list") {
            clue[1] = json!(other(&clue[1]));
        }
        swapped
    }
}

/// Clues for `count` lines that leave every one of them without a clue.
fn unclued(count: usize) -> Value {
    json!(vec![Value::Null; count])
}

fn status(parts: &Parts) -> Status {
    analyze(&parts.puzzle(), DEFAULT_NODE_LIMIT).status
}

/// A board drawn as one string per row, with `#` for a blue cell, `.` for a
/// yellow one, and a space for a hole.
fn drawing(puzzle: &Puzzle, answer: &Answer) -> Vec<String> {
    let grid = puzzle.grid();
    let mark = |cell: u8| {
        let colored = answer.colors.iter().find(|&&(listed, _)| listed == cell);
        match colored {
            Some((_, Blue)) => '#',
            Some((_, Yellow)) => '.',
            None => ' ',
        }
    };
    (0..grid.height())
        .map(|row| {
            let cells = (0..grid.width()).map(|column| row * grid.width() + column);
            cells.map(mark).collect()
        })
        .collect()
}

/// The answers by count, drawn as [`drawing`] draws them and sorted, which
/// puts a blue cell before a yellow one. The solver is held to the count on
/// the way.
fn drawings(parts: &Parts) -> Vec<Vec<String>> {
    let puzzle = parts.puzzle();
    let colorings = confirm(&parts.document()).colorings;
    let mut drawn: Vec<_> = colorings
        .iter()
        .map(|&yellow| drawing(&puzzle, &answer_of(&puzzle, yellow, 0)))
        .collect();
    drawn.sort();
    drawn
}

/// A board without holes whose rows and columns have the blue runs of a
/// picture, drawn with `#` for blue.
fn pictured(picture: &[&str]) -> Parts {
    let runs_of = |line: &str| -> Vec<usize> {
        let runs = line.split('.').filter(|run| !run.is_empty());
        runs.map(str::len).collect()
    };
    let width = picture[0].len();
    let rows: Vec<_> = picture.iter().map(|row| runs_of(row)).collect();
    let columns: Vec<_> = (0..width)
        .map(|column| {
            let line: String = picture.iter().map(|row| &row[column..=column]).collect();
            runs_of(&line)
        })
        .collect();
    let side = |length: usize| u8::try_from(length).expect("the board is small");
    Parts::new(side(width), side(picture.len())).runs(json!(rows), json!(columns))
}

/// The smallest node budget with which the analysis settles the puzzle, and
/// what it settles on. Every smaller budget must leave it inconclusive, with
/// no answer or with one that a complete search confirms.
fn least_budget(puzzle: &Puzzle) -> (u64, Status) {
    let complete = analyze(puzzle, DEFAULT_NODE_LIMIT);
    assert_ne!(complete.status, Status::Inconclusive);
    for node_limit in 0.. {
        let analysis = analyze(puzzle, node_limit);
        if analysis.status != Status::Inconclusive {
            assert_eq!(analysis.status, complete.status, "with {node_limit} nodes");
            return (node_limit, analysis.status);
        }
        if let [answer] = analysis.solutions.as_slice() {
            assert_ne!(complete.status, Status::None, "with {node_limit} nodes");
            if complete.status == Status::Unique {
                assert_eq!(complete.solutions, std::slice::from_ref(answer));
            }
        }
    }
    unreachable!("the complete analysis used fewer nodes than the default budget")
}

/// The acceptance example of the run clues: an original five by five picture
/// with an empty first column. `third_column` is the clue of column C, the
/// only one the acceptance cases change.
fn example(third_column: [u8; 2]) -> Parts {
    Parts::new(5, 5).runs(
        json!([[2], [1, 1], [2], [1], [2]]),
        json!([[], [1, 1], third_column, [1, 1], [1]]),
    )
}

/// The one answer to [`example`] with its original clue for column C.
const EXAMPLE_PICTURE: [&str; 5] = ["..##.", ".#..#", "..##.", "..#..", ".##.."];

#[test]
fn the_example_has_one_answer() {
    let original = example([1, 3]);
    // The rows alone allow 4 * 6 * 4 * 5 * 4 boards, which the count tries.
    assert_eq!(row_counts(&original.document()), [4, 6, 4, 5, 4]);
    assert_eq!(drawings(&original), [EXAMPLE_PICTURE]);

    let analysis = analyze(&original.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        drawing(&original.puzzle(), &analysis.solutions[0]),
        EXAMPLE_PICTURE
    );
    // Colors alone are the answer, so nothing is said about any border.
    assert_eq!(analysis.solutions[0].edges, []);
}

#[test]
fn changing_one_clue_of_the_example_changes_the_number_of_answers() {
    // Column C always asks for four blue cells in two runs.
    let swapped = example([3, 1]);
    assert_eq!(
        drawings(&swapped),
        [
            [".##..", "..#.#", "..##.", ".#...", "..##."],
            ["..##.", "..#.#", ".##..", "...#.", ".##.."],
        ]
    );
    assert_eq!(status(&swapped), Status::Multiple);

    let halved = example([2, 2]);
    assert_eq!(drawings(&halved), Vec::<Vec<String>>::new());
    assert_eq!(status(&halved), Status::None);

    for parts in [example([1, 3]), swapped, halved] {
        let candidates: usize = row_counts(&parts.document()).iter().product();
        assert_eq!(candidates, 1920);
    }
}

#[test]
fn a_color_clue_against_an_empty_line_leaves_no_answer() {
    // Column A of the example takes no blue. A blue clue in its first cell
    // contradicts that at once, though row 1 could still hold its run there.
    let blocked = Parts {
        colors: json!([[0, "blue"]]),
        ..example([1, 3])
    };
    assert_eq!(count(&blocked.document()).answers(), 0);
    assert_eq!(analyze(&blocked.puzzle(), 0).status, Status::None);
    let row_alone = Parts {
        colors: json!([[0, "blue"]]),
        ..Parts::new(5, 5).runs(json!([[2], null, null, null, null]), unclued(5))
    };
    assert_eq!(status(&row_alone), Status::Multiple);

    // The same clue in yellow agrees with the picture and changes nothing.
    let agreeing = Parts {
        colors: json!([[0, "yellow"]]),
        ..example([1, 3])
    };
    assert_eq!(drawings(&agreeing), [EXAMPLE_PICTURE]);

    // A clue against the picture elsewhere needs the other lines to show it.
    let against = Parts {
        colors: json!([[12, "yellow"]]),
        ..example([1, 3])
    };
    assert_eq!(count(&against.document()).answers(), 0);
    assert_eq!(status(&against), Status::None);
}

#[test]
fn a_line_without_a_clue_is_free_and_an_empty_clue_is_not() {
    let square = Parts::new(2, 2);
    // One blue cell in the top row and nothing said about the bottom row.
    let top = square.runs(json!([[1], null]), json!([null, null]));
    assert_eq!(confirm(&top.document()).answers(), 8);
    assert_eq!(status(&top), Status::Multiple);

    // An empty clue takes the blue out of the bottom row.
    let bottom_empty = square.runs(json!([[1], []]), json!([null, null]));
    assert_eq!(drawings(&bottom_empty), [["#.", ".."], [".#", ".."]]);

    // An empty clue for the second column leaves one answer.
    let settled = square.runs(json!([[1], []]), json!([null, []]));
    assert_eq!(drawings(&settled), [["#.", ".."]]);
    assert_eq!(status(&settled), Status::Unique);

    // Empty clues all round leave the board yellow, and no clue at all on
    // any line leaves every cell free, exactly as without the rule.
    let blank = square.runs(json!([[], []]), json!([[], []]));
    assert_eq!(drawings(&blank), [["..", ".."]]);
    let free = square.runs(unclued(2), unclued(2));
    assert_eq!(confirm(&free.document()).answers(), 16);
    assert_eq!(
        analyze(&free.puzzle(), 0),
        analyze(&square.puzzle(), 0),
        "clues on no line change nothing"
    );
    assert_eq!(analyze(&free.puzzle(), 0).status, Status::Multiple);
}

#[test]
fn a_hole_ends_a_run_and_takes_no_color() {
    // Five places in a row, the middle one cut out.
    let cut = Parts {
        holes: json!([2]),
        ..Parts::new(5, 1)
    };
    let whole = Parts::new(5, 1);
    let row = |parts: &Parts, clue: Value| parts.runs(json!([clue]), unclued(5));
    let none = Vec::<Vec<String>>::new();

    // Two cells on each side of the hole are two runs, never one of four.
    assert_eq!(drawings(&row(&cut, json!([2, 2]))), [["## ##"]]);
    assert_eq!(drawings(&row(&cut, json!([4]))), none);
    assert_eq!(status(&row(&cut, json!([4]))), Status::None);
    assert_eq!(drawings(&row(&whole, json!([4]))).len(), 2);
    assert_eq!(drawings(&row(&whole, json!([5]))), [["#####"]]);
    assert_eq!(status(&row(&cut, json!([5]))), Status::None);

    // The hole is the gap between two runs, with no yellow cell between them.
    let narrow = Parts {
        holes: json!([1]),
        ..Parts::new(3, 1)
    };
    let both = narrow.runs(json!([[1, 1]]), json!([null, null, null]));
    assert_eq!(drawings(&both), [["# #"]]);
    let analysis = analyze(&both.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    // The answer colors the two cells and says nothing of the hole.
    assert_eq!(analysis.solutions[0].colors, [(0, Blue), (2, Blue)]);

    // The clue of the hole's own column can only be empty.
    let through = |clue: Value| narrow.runs(json!([null]), json!([null, clue, null]));
    assert_eq!(confirm(&through(json!([])).document()).answers(), 4);
    assert_eq!(confirm(&through(json!([1])).document()).answers(), 0);
    assert_eq!(
        analyze(&through(json!([1])).puzzle(), 0).status,
        Status::None
    );

    // Columns are broken the same way, and a row of holes splits every one.
    let banded = Parts {
        holes: json!([3, 4, 5]),
        ..Parts::new(3, 3)
    };
    let columns = banded.runs(json!([null, [], null]), json!([[1, 1], [1], []]));
    assert_eq!(
        drawings(&columns),
        [["##.", "   ", "#.."], ["#..", "   ", "##."]]
    );
    let joined = banded.runs(json!([null, null, null]), json!([[2], null, null]));
    assert_eq!(confirm(&joined.document()).answers(), 0);
}

#[test]
fn either_color_can_be_the_ink() {
    for parts in [
        example([1, 3]),
        example([3, 1]),
        example([2, 2]),
        Parts {
            holes: json!([4]),
            colors: json!([[0, "blue"], [7, "yellow"]]),
            ..Parts::new(3, 3).runs(json!([[1], null, [1, 1]]), json!([[2], [], null]))
        },
    ] {
        let swapped = parts.swapped();
        assert_eq!(swapped.runs["ink"], "yellow");
        let puzzle = parts.puzzle();
        let all = puzzle
            .grid()
            .cells()
            .fold(0_u64, |all, cell| all | 1 << cell);

        // Every answer of one is an answer of the other with the colors
        // exchanged.
        let blue = confirm(&parts.document());
        let yellow = confirm(&swapped.document());
        let mut exchanged: Vec<u64> = yellow.colorings.iter().map(|cells| all & !cells).collect();
        exchanged.sort_unstable();
        let mut expected = blue.colorings.clone();
        expected.sort_unstable();
        assert_eq!(exchanged, expected);
        assert_eq!(status(&parts), status(&swapped));
    }

    // Yellow runs read off a board are the blue runs of its negative.
    let yellow = Parts {
        runs: json!({ "ink": "yellow", "rows": [[1, 1]], "columns": [null, null, null] }),
        ..Parts::new(3, 1)
    };
    let analysis = analyze(&yellow.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(drawing(&yellow.puzzle(), &analysis.solutions[0]), [".#."]);
}

#[test]
fn runs_are_settled_together_with_relations_and_alternation() {
    let row = Parts::new(3, 1);
    let clued = |parts: &Parts, clue: Value| parts.runs(json!([clue]), json!([null, null, null]));

    // Alternation leaves the row two colorings, and the runs pick between
    // them or rule both out.
    let alternating = Parts {
        alternate: true,
        ..row.clone()
    };
    assert_eq!(drawings(&clued(&alternating, json!([1, 1]))), [["#.#"]]);
    assert_eq!(drawings(&clued(&alternating, json!([1]))), [[".#."]]);
    for clue in [json!([2]), json!([3]), json!([])] {
        let parts = clued(&alternating, clue);
        assert_eq!(confirm(&parts.document()).answers(), 0);
        assert_eq!(status(&parts), Status::None);
    }

    // A run of two fits the row in two places, and a relation picks one.
    assert_eq!(drawings(&clued(&row, json!([2]))).len(), 2);
    let differing = Parts {
        relations: json!([[0, 1, "different"]]),
        ..row.clone()
    };
    assert_eq!(drawings(&clued(&differing, json!([2]))), [[".##"]]);
    let matching = Parts {
        relations: json!([[1, 2, "same"]]),
        ..row.clone()
    };
    assert_eq!(drawings(&clued(&matching, json!([2]))), [[".##"]]);
    assert_eq!(drawings(&clued(&matching, json!([1]))), [["#.."]]);

    // Relations that tie the row into one color leave room for no run but a
    // whole one.
    let tied = Parts {
        relations: json!([[0, 1, "same"], [1, 2, "same"]]),
        ..row.clone()
    };
    assert_eq!(drawings(&clued(&tied, json!([3]))), [["###"]]);
    assert_eq!(drawings(&clued(&tied, json!([]))), [["..."]]);
    for clue in [json!([1]), json!([2]), json!([1, 1])] {
        assert_eq!(status(&clued(&tied, clue)), Status::None);
    }

    // A relation reaches a line without a clue through a line that has one.
    let pair = Parts {
        relations: json!([[0, 2, "same"], [1, 3, "different"]]),
        ..Parts::new(2, 2)
    };
    let top = pair.runs(json!([[1], null]), json!([null, null]));
    assert_eq!(drawings(&top), [["#.", "##"], [".#", ".."]]);
    let pinned = Parts {
        colors: json!([[3, "yellow"]]),
        ..top
    };
    assert_eq!(drawings(&pinned), [[".#", ".."]]);
    assert_eq!(status(&pinned), Status::Unique);
}

#[test]
fn clues_no_line_can_hold_leave_no_answer_whatever_the_budget() {
    let row = |clue: Value| Parts::new(4, 1).runs(json!([clue]), unclued(4));
    // Runs too long for the line, too many to keep apart, and the longest
    // clue the format allows.
    let longest = vec![MAX_RUN_LENGTH; MAX_RUNS_PER_LINE];
    for clue in [
        json!([5]),
        json!([8]),
        json!([2, 2]),
        json!([1, 1, 1]),
        json!(longest),
    ] {
        let parts = row(clue);
        assert_eq!(count(&parts.document()).answers(), 0, "{:?}", parts.runs);
        assert_eq!(analyze(&parts.puzzle(), 0).status, Status::None);
    }

    // Lines that contradict one another where they cross: the row wants
    // every cell blue and the first column wants none.
    let crossed = Parts::new(2, 2).runs(json!([[2], null]), json!([[], null]));
    assert_eq!(count(&crossed.document()).answers(), 0);
    assert_eq!(analyze(&crossed.puzzle(), 0).status, Status::None);

    // The rows ask for three blue cells in all and the columns for two. Each
    // line can be satisfied alone, and the count shows that together they
    // cannot.
    let uneven = Parts::new(3, 3).runs(json!([[1], [1], [1]]), json!([[1], [1], []]));
    assert_eq!(count(&uneven.document()).answers(), 0);
    assert_eq!(status(&uneven), Status::None);
}

#[test]
fn rows_and_columns_that_count_different_totals_need_no_search() {
    // Two separate blue cells fit every row, and each column can hold its
    // own clue, so no line is wrong alone and none settles a single cell. But
    // the rows ask for ten blue cells in all and the columns for nine, as
    // after one mistyped clue.
    let rows = json!([[1, 1], [1, 1], [1, 1], [1, 1], [1, 1]]);
    let board = Parts::new(5, 5);
    let none_without_search = |parts: &Parts| {
        assert_eq!(count(&parts.document()).answers(), 0, "{:?}", parts.runs);
        assert_eq!(analyze(&parts.puzzle(), 0).status, Status::None);
    };
    none_without_search(&board.runs(rows.clone(), json!([[1, 1], [1, 1], [1, 1], [1, 1], [1]])));
    none_without_search(&board.runs(json!([[1, 1], [1, 1], [1, 1], [1, 1], [1]]), rows.clone()));

    // A line without a clue can make up the difference only as far as it has
    // cells: the first column has five, and the other columns ask for four.
    none_without_search(&board.runs(rows.clone(), json!([null, [1], [1], [1], [1]])));

    // A hole is not a cell. These columns leave five blue cells to the first
    // one, which has only four.
    let columns = json!([null, [1, 1], [1], [1], [1]]);
    let cut = Parts {
        holes: json!([0]),
        ..board.clone()
    };
    none_without_search(&cut.runs(rows.clone(), columns));

    // Totals that can meet settle nothing by themselves: the count decides,
    // and the search agrees with it either way.
    let fitting = board.runs(rows.clone(), json!([null, [1], [1], [1, 1], [1, 1]]));
    assert!(confirm(&fitting.document()).answers() > 1);
    let crowded = board.runs(rows, json!([null, [1], [1], [1], [1, 1]]));
    assert_eq!(confirm(&crowded.document()).answers(), 0);
}

#[test]
fn every_coloring_is_judged_as_the_count_judges_it() {
    for parts in [
        Parts::new(3, 3).runs(json!([[1, 1], null, [2]]), json!([[1], [1, 1], null])),
        Parts {
            holes: json!([1, 6]),
            ..Parts::new(4, 3).runs(json!([[1, 1], [], [2]]), json!([null, [1], [1, 1], [1]]))
        },
        Parts {
            colors: json!([[0, "blue"]]),
            relations: json!([[1, 2, "same"], [3, 4, "different"]]),
            ..Parts::new(3, 2).runs(json!([[1], [2]]), json!([null, null, [1]]))
        },
        Parts {
            alternate: true,
            runs: json!({ "ink": "yellow", "rows": [[1, 1], [1]], "columns": [[1], null, [1]] }),
            ..Parts::new(3, 2)
        },
    ] {
        let document = parts.document();
        let puzzle = parts.puzzle();
        let cells: Vec<u8> = puzzle.grid().cells().collect();
        let mut valid = Vec::new();
        for choice in 0..1_u64 << cells.len() {
            let chosen = cells.iter().enumerate();
            let yellow = chosen
                .filter(|&(index, _)| choice >> index & 1 == 1)
                .fold(0_u64, |yellow, (_, &cell)| yellow | 1 << cell);
            let holds = colors_hold(&document, yellow);
            let verdict = check(&puzzle, &answer_of(&puzzle, yellow, 0));
            assert_eq!(
                verdict.is_ok(),
                holds,
                "{verdict:?} for {yellow:b} in {document}"
            );
            if holds {
                valid.push(yellow);
            }
        }
        valid.sort_unstable();
        let mut counted = confirm(&document).colorings;
        counted.sort_unstable();
        assert_eq!(valid, counted, "{document}");
    }
}

/// An answer of colors alone, from a drawing with `#` for blue and anything
/// else for yellow.
fn colored(rows: &[&str]) -> Answer {
    let marks = rows.iter().flat_map(|row| row.chars());
    let colors = marks.map(|mark| if mark == '#' { Blue } else { Yellow });
    Answer {
        colors: (0..).zip(colors).collect(),
        edges: vec![],
        tiles: Vec::new(),
    }
}

#[test]
fn the_checker_names_the_line_and_its_runs() {
    let puzzle = Parts::new(4, 2)
        .runs(json!([[1, 2], []]), json!([[1], null, [1], [1]]))
        .puzzle();
    let verdict = |rows: [&str; 2]| check(&puzzle, &colored(&rows));

    assert_eq!(verdict(["#.##", "...."]), Ok(()));
    // Rows are counted from one and checked before columns.
    assert_eq!(
        verdict(["##.#", "...."]),
        Err("Row 1 has runs of 2, 1. The clue calls for 1, 2.".to_owned())
    );
    assert_eq!(
        verdict(["....", "...."]),
        Err("Row 1 has no ink. The clue calls for 1, 2.".to_owned())
    );
    assert_eq!(
        verdict(["#.##", "#..."]),
        Err("Row 2 must have no ink.".to_owned())
    );

    // With the rows right, the columns are read from the left.
    let puzzle = Parts::new(2, 2)
        .runs(json!([null, null]), json!([[2], [1]]))
        .puzzle();
    let verdict = |rows: [&str; 2]| check(&puzzle, &colored(&rows));
    assert_eq!(verdict(["##", "#."]), Ok(()));
    assert_eq!(verdict(["#.", "##"]), Ok(()));
    assert_eq!(
        verdict(["##", ".."]),
        Err("Column A has runs of 1. The clue calls for 2.".to_owned())
    );
    assert_eq!(
        verdict(["##", "##"]),
        Err("Column B has runs of 2. The clue calls for 1.".to_owned())
    );

    // The runs counted are those of the ink, whichever color that is.
    let yellow = Parts {
        runs: json!({ "ink": "yellow", "rows": [[1]], "columns": [null, null] }),
        ..Parts::new(2, 1)
    }
    .puzzle();
    assert_eq!(check(&yellow, &colored(&["#."])), Ok(()));
    assert_eq!(
        check(&yellow, &colored(&["##"])),
        Err("Row 1 has no ink. The clue calls for 1.".to_owned())
    );

    // A clue comes after the clues and relations of single cells and before
    // anything about borders.
    let ordered = Parts {
        mode: "both",
        colors: json!([[0, "yellow"]]),
        region_size: Some(1),
        ..Parts::new(2, 1).runs(json!([[2]]), json!([null, null]))
    }
    .puzzle();
    let answer = |rows: [&str; 1]| Answer {
        edges: vec![(0, 1, EdgeState::Open)],
        ..colored(&rows)
    };
    assert_eq!(
        check(&ordered, &answer(["##"])),
        Err("cell 0 must be yellow, as the puzzle gives it".to_owned())
    );
    assert_eq!(
        check(&ordered, &answer([".#"])),
        Err("Row 1 has runs of 1. The clue calls for 2.".to_owned())
    );
}

/// A board of four cells whose runs leave two colorings, one the negative of
/// the other, to be divided into two regions of two cells.
fn checkered() -> Parts {
    Parts {
        mode: "both",
        region_size: Some(2),
        ..Parts::new(2, 2).runs(json!([[1], [1]]), json!([[1], [1]]))
    }
}

#[test]
fn a_puzzle_can_need_both_a_coloring_and_a_division() {
    // Two colorings and two ways to pair the cells make four answers.
    let free = checkered();
    let counted = confirm(&free.document());
    assert_eq!((counted.colorings.len(), counted.divisions.len()), (2, 2));
    assert_eq!(status(&free), Status::Multiple);

    // A color clue settles the colors and an edge clue the regions. Either
    // one alone leaves two answers, which differ in the other half only.
    let colored = Parts {
        colors: json!([[0, "blue"]]),
        ..free.clone()
    };
    let analysis = analyze(&colored.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_eq!(analysis.solutions[0].colors, analysis.solutions[1].colors);
    assert_ne!(analysis.solutions[0].edges, analysis.solutions[1].edges);
    assert_eq!(confirm(&colored.document()).answers(), 2);

    let divided = Parts {
        edges: json!([[0, 1, "open"]]),
        ..free.clone()
    };
    let analysis = analyze(&divided.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_ne!(analysis.solutions[0].colors, analysis.solutions[1].colors);
    assert_eq!(analysis.solutions[0].edges, analysis.solutions[1].edges);
    assert_eq!(confirm(&divided.document()).answers(), 2);

    let settled = Parts {
        colors: json!([[0, "blue"]]),
        edges: json!([[0, 1, "open"]]),
        ..free.clone()
    };
    let analysis = analyze(&settled.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(confirm(&settled.document()).answers(), 1);
    let answer = &analysis.solutions[0];
    assert_eq!(drawing(&settled.puzzle(), answer), ["#.", ".#"]);
    assert_eq!(region_of(answer, 0), [0, 1]);
    assert_eq!(region_of(answer, 2), [2, 3]);

    // Runs read colors and never borders: the two blue cells lie in
    // different regions here, and may as well share one.
    let whole = Parts {
        region_size: Some(4),
        edges: json!([]),
        ..settled.clone()
    };
    assert_eq!(confirm(&whole.document()).answers(), 1);

    // Either half without an answer leaves the puzzle without one, however
    // many answers the other half has.
    let no_coloring = Parts {
        runs: json!({ "ink": "blue", "rows": [[1], [1]], "columns": [[2], [1]] }),
        ..free.clone()
    };
    let no_division = Parts {
        region_size: Some(3),
        ..free.clone()
    };
    for parts in [no_coloring, no_division] {
        assert_eq!(confirm(&parts.document()).answers(), 0);
        assert_eq!(status(&parts), Status::None);
    }

    // The same clues answered with colors alone say nothing about regions.
    let colors_alone = Parts {
        mode: "colors",
        region_size: None,
        ..free
    };
    assert_eq!(confirm(&colors_alone.document()).answers(), 2);
    assert_eq!(colors_alone.puzzle().answer_mode(), AnswerMode::Colors);
}

/// The one answer to [`knot`].
const KNOT_PICTURE: [&str; 5] = [".#.#.", "..#..", "#.#..", "..#.#", ".#..#"];

/// A five by five board whose only coloring takes the search some choices to
/// find and more to confirm: what the lines settle one by one leaves most of
/// the board open.
fn knot() -> Parts {
    pictured(&KNOT_PICTURE)
}

#[test]
fn a_search_for_runs_that_cannot_finish_is_inconclusive() {
    let puzzle = knot().puzzle();
    assert_eq!(drawings(&knot()), [KNOT_PICTURE]);
    let complete = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(complete.status, Status::Unique);
    assert_eq!(drawing(&puzzle, &complete.solutions[0]), KNOT_PICTURE);

    // Raising the budget one node at a time passes through three stages in
    // order, and never reports a result the full search contradicts.
    let mut stages = Vec::new();
    let (least, _) = least_budget(&puzzle);
    for node_limit in 0..=least + 8 {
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
    assert!(least > 1, "the puzzle should need a search");
}

#[test]
fn colorings_and_regions_share_one_budget() {
    // The knot's colors, and regions of five cells with most of each row tied
    // together, which leaves one way to divide the board that takes a search
    // to confirm.
    let colors = knot();
    let regions = Parts {
        mode: "borders",
        region_size: Some(5),
        edges: json!([
            [0, 1, "open"],
            [1, 2, "open"],
            [2, 3, "open"],
            [5, 6, "open"],
            [6, 7, "open"],
            [7, 8, "open"],
            [10, 11, "open"],
            [11, 12, "open"],
            [12, 13, "open"],
            [15, 16, "open"],
            [16, 17, "open"],
            [17, 18, "open"],
            [3, 4, "open"],
            [8, 9, "open"],
            [13, 14, "open"],
            [18, 19, "open"],
        ]),
        ..Parts::new(5, 5)
    };
    let both = Parts {
        mode: "both",
        region_size: regions.region_size,
        edges: regions.edges.clone(),
        ..colors.clone()
    };

    let (for_colors, colored) = least_budget(&colors.puzzle());
    let (for_regions, divided) = least_budget(&regions.puzzle());
    let (for_both, settled) = least_budget(&both.puzzle());
    assert_eq!([colored, divided, settled], [Status::Unique; 3]);
    assert!(for_colors > 0 && for_regions > 0);
    // Neither search gets a budget of its own: together they need the sum.
    assert_eq!(for_both, for_colors + for_regions);
}

#[test]
fn two_answers_are_enough_however_much_is_left_to_search() {
    // Confirming that the knot is the only coloring takes more nodes than
    // finding it.
    let colors = knot();
    let (to_confirm, _) = least_budget(&colors.puzzle());
    let to_find = (0..=to_confirm)
        .find(|&node_limit| analyze(&colors.puzzle(), node_limit).solutions.len() == 1)
        .expect("the knot is found");
    assert!(0 < to_find && to_find < to_confirm);

    // Borders that no rule restricts can be drawn in many ways, and finding
    // two of them takes a search of its own.
    let borders = Parts {
        mode: "borders",
        ..Parts::new(5, 5)
    };
    let (for_borders, divided) = least_budget(&borders.puzzle());
    assert_eq!(divided, Status::Multiple);

    // Together, the first coloring and two ways to draw the borders already
    // make two answers. No node goes into confirming the coloring.
    let both = Parts {
        mode: "both",
        ..colors
    };
    let (least, status) = least_budget(&both.puzzle());
    assert_eq!(status, Status::Multiple);
    assert_eq!(least, to_find + for_borders);
    let analysis = analyze(&both.puzzle(), least);
    assert_eq!(analysis.solutions[0].colors, analysis.solutions[1].colors);
    assert_ne!(analysis.solutions[0].edges, analysis.solutions[1].edges);
}

/// An 8 by 8 board without two opposite corners, to be divided into pairs,
/// which only an exhaustive search shows to be impossible.
fn mutilated() -> Parts {
    Parts {
        mode: "both",
        holes: json!([0, 63]),
        region_size: Some(2),
        ..Parts::new(8, 8)
    }
}

#[test]
fn a_half_without_an_answer_settles_the_puzzle_whatever_the_other_half_costs() {
    // The regions would exhaust the budget, and the runs rule every coloring
    // out before any search begins: the first row has seven cells.
    let no_coloring = mutilated().runs(
        json!([[8], null, null, null, null, null, null, null]),
        unclued(8),
    );
    assert_eq!(analyze(&no_coloring.puzzle(), 10_000).status, Status::None);
    assert_eq!(analyze(&no_coloring.puzzle(), 0).status, Status::None);
    // With runs that can be laid, the same budget settles nothing.
    let colored = mutilated().runs(
        json!([[6], null, null, null, null, null, null, null]),
        unclued(8),
    );
    let analysis = analyze(&colored.puzzle(), 10_000);
    assert_eq!(analysis.status, Status::Inconclusive);
    assert_eq!(analysis.solutions, []);

    // The runs need a search that no budget is left for, and the regions are
    // ruled out before any search begins: 25 cells do not divide into fours.
    let no_division = Parts {
        mode: "both",
        region_size: Some(4),
        ..knot()
    };
    assert_eq!(analyze(&no_division.puzzle(), 0).status, Status::None);
    let colors_alone = analyze(&knot().puzzle(), 0);
    assert_eq!(colors_alone.status, Status::Inconclusive);
    assert_eq!(colors_alone.solutions, []);

    // Disjoint row and column totals are a contradiction even with no budget.
    let mismatched = Parts::new(3, 3).runs(json!([[1], [1], [1]]), json!([[1], [1], []]));
    assert_eq!(analyze(&mismatched.puzzle(), 0).status, Status::None);

    // Both axes call for seven ink cells, but none of the 108 row layouts
    // satisfy the columns. The search must prove it, however the borders fit.
    let searched = Parts {
        mode: "both",
        ..Parts::new(4, 4).runs(
            json!([[2], [1], [1, 1], [1, 1]]),
            json!([[1], [2], [1, 1], [2]]),
        )
    };
    let (least, status) = least_budget(&searched.puzzle());
    assert_eq!(status, Status::None);
    assert!(least > 0);
    let short = analyze(&searched.puzzle(), least - 1);
    assert_eq!(short.status, Status::Inconclusive);
    assert_eq!(short.solutions, []);
}

#[test]
fn large_picture_puzzles_are_settled_within_the_default_budget() {
    // An original eight by eight picture, clued on every line.
    let picture = [
        "..####..", ".#....#.", "#.#..#.#", "#......#", "#.#..#.#", "#..##..#", ".#....#.",
        "..####..",
    ];
    let face = pictured(&picture);
    let rows = face.runs["rows"].clone();

    let puzzle = face.puzzle();
    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(drawing(&puzzle, &analysis.solutions[0]), picture);
    // The whole search is a small part of the default budget.
    let (least, _) = least_budget(&puzzle);
    assert!(least < 1_000, "{least} nodes");

    // Clues on the rows alone leave many pictures, and two are found at once.
    let rows_alone = Parts::new(8, 8).runs(rows, unclued(8));
    assert_eq!(analyze(&rows_alone.puzzle(), 100).status, Status::Multiple);

    // The same picture with regions as well: one region of everything.
    let framed = Parts {
        mode: "both",
        region_size: Some(64),
        ..face
    };
    let analysis = analyze(&framed.puzzle(), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(region_of(&analysis.solutions[0], 0).len(), 64);
}

#[test]
fn a_puzzle_without_run_clues_is_solved_as_before() {
    // Version 4 with the rule off is the version 3 puzzle with the same
    // fields, in every mode.
    for mode in ["colors", "borders", "both"] {
        let colored = mode != "borders";
        let bordered = mode != "colors";
        let only = |used: bool, clues: Value| if used { clues } else { json!([]) };
        let parts = Parts {
            mode,
            colors: only(colored, json!([[0, "blue"]])),
            relations: only(colored, json!([[1, 2, "different"]])),
            edges: only(bordered, json!([[0, 1, "open"]])),
            region_size: bordered.then_some(3),
            ..Parts::new(3, 2)
        };
        let mut older = parts.document();
        older["version"] = json!(3);
        older["rules"]
            .as_object_mut()
            .expect("the rules are an object")
            .remove("runs");
        let older = puzzle(&older);
        assert_eq!(parts.puzzle(), older);
        assert_eq!(parts.puzzle().rules().runs, None);
        for node_limit in [0, 1, 5, DEFAULT_NODE_LIMIT] {
            assert_eq!(
                solve(&parts.puzzle(), node_limit),
                solve(&older, node_limit),
                "{mode} with {node_limit} nodes"
            );
        }

        // Clues on no line leave the answers and the search as they were.
        if colored {
            let free = parts.runs(unclued(2), unclued(3));
            assert!(free.puzzle().rules().runs.is_some());
            for node_limit in [0, 1, 5, DEFAULT_NODE_LIMIT] {
                assert_eq!(
                    solve(&free.puzzle(), node_limit),
                    solve(&older, node_limit),
                    "{mode} with {node_limit} nodes"
                );
            }
        }
    }
}

#[test]
fn requests_about_run_puzzles_keep_the_agreed_shape() {
    let request = |request: &Value| -> Value {
        let response = respond(request.to_string().as_bytes());
        serde_json::from_slice(&response).expect("responses are JSON")
    };
    let document = example([1, 3]).document();
    let colors: Vec<Value> = colored(&EXAMPLE_PICTURE)
        .colors
        .iter()
        .map(|&(cell, color)| json!([cell, color.name()]))
        .collect();
    let answer = json!({ "colors": colors, "edges": [] });

    // The default budget is the one a request gets without naming any.
    let solved = json!({ "status": "unique", "solutions": [answer] });
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document })),
        solved
    );
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": document, "limit": DEFAULT_NODE_LIMIT })),
        solved
    );
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        json!({ "status": "valid" })
    );

    let mut wrong = answer.clone();
    wrong["colors"][1][1] = json!("blue");
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document, "answer": wrong })),
        json!({
            "status": "invalid",
            "message": "Row 1 has runs of 3. The clue calls for 2.",
        })
    );

    // The other two cases of the example answer in the same shape.
    let ambiguous = request(&json!({ "op": "solve", "puzzle": example([3, 1]).document() }));
    assert_eq!(ambiguous["status"], "multiple");
    assert_eq!(ambiguous["solutions"].as_array().map(Vec::len), Some(2));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": example([2, 2]).document() })),
        json!({ "status": "none", "solutions": [] })
    );

    // A budget too small for the search says so and names no answer.
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": knot().document(), "limit": 1 })),
        json!({ "status": "inconclusive", "solutions": [] })
    );
}
