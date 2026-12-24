//! Loops, paths and areas on small boards. All numbers of answers were counted by hand.
use super::{conditions, fit, puzzle, read};
use logic_grids_engine::rules::{Answer, Entry, Puzzle, Spot, check, every_answer};
use serde_json::{Value, json};
use std::collections::HashSet;

type Grid = (&'static str, i32, i32);

/// A board on which the player draws one thing.
fn board(grid: Grid, on: &str, rest: &Value, rules: &Value) -> Puzzle {
    let mut file = puzzle(grid, rest);
    file["layers"] = json!({ "draw": { "on": on } });
    file["rules"] = rules.clone();
    read(&file)
}
/// All answers, by trying everything. The solver has to know each of them, and whether it still is
/// one after any single change.
fn answers(puzzle: &Puzzle) -> HashSet<Answer> {
    let every = every_answer(puzzle, &|| false).unwrap();
    let said = conditions(puzzle);
    for answer in every.keys() {
        assert!(fit(&said, answer), "{answer:?}");
        for place in puzzle.layers()[0].places() {
            let mut other = answer.clone();
            let entry = &mut other.0[0][place.index];
            *entry = Some(Entry::Truth(*entry != Some(Entry::Truth(true))));
            assert_eq!(fit(&said, &other), every.contains_key(&other), "{other:?}");
        }
    }
    every.into_keys().collect()
}

fn drawn(of: &str) -> Value {
    json!(["value", "draw", of])
}
/// How many drawn sides meet at a place.
fn meet(place: &str, kind: &str) -> Value {
    json!(["count", "e", ["at", place, kind], drawn("e")])
}
/// "The line is in one piece", said in two ways.
fn in_one_piece(among: &Value, how: &str) -> [Value; 2] {
    let reached = json!(["count", "x", ["reach", "a", "b", "t", drawn("b"), how]]);
    let all = json!(["count", "x", among, drawn("x")]);
    [
        json!({ "must": ["connected", "s", among, drawn("s"), how] }),
        json!({ "each": ["t", ["where", "s", among, drawn("s")]], "must": ["=", reached, all] }),
    ]
}

#[test]
fn one_loop_along_the_sides() {
    let sides = json!(["every", "side"]);
    // Every loop goes around some cells. A figure 8 is a loop only when the author lets it touch
    // itself.
    let boards: [(Grid, usize, usize); 4] = [
        (("square", 2, 2), 13, 2),
        (("square", 3, 1), 6, 0),
        (("triangle", 2, 2), 11, 4),
        // Three cells around a corner. Only three sides meet anywhere.
        (("hexagon", 2, 2), 7, 0),
    ];
    for (grid, loops, crossed) in boards {
        for piece in in_one_piece(&sides, "at a corner") {
            let count = |counts: &[i32]| {
                let one = |number: &i32| json!(["=", meet("v", "side"), number]);
                let mut some = vec![json!("or")];
                some.extend(counts.iter().map(one));
                let rules = json!([
                    { "must": ["some", "s", sides, drawn("s")] },
                    { "each": ["v", ["every", "corner"]], "must": some },
                    piece,
                ]);
                answers(&board(grid, "side", &json!({}), &rules)).len()
            };
            assert_eq!(count(&[0, 2]), loops, "{grid:?}");
            assert_eq!(count(&[0, 2, 4]), loops + crossed, "{grid:?}");
        }
    }
}
#[test]
fn one_path_from_cell_to_cell() {
    let boards: [(Grid, usize); 4] = [
        (("square", 2, 2), 12),
        (("square", 3, 1), 3),
        (("triangle", 2, 2), 6),
        (("hexagon", 2, 2), 6),
    ];
    let cells = json!(["every", "cell"]);
    let meet = meet("c", "inner side");
    for (grid, paths) in boards {
        for piece in in_one_piece(&json!(["every", "inner side"]), "at a cell") {
            let rules = json!([
                { "each": ["c", cells], "must": ["<=", meet, 2] },
                { "must": ["=", 2, ["count", "c", cells, ["=", 1, meet]]] },
                piece,
            ]);
            let found = answers(&board(grid, "inner side", &json!({}), &rules));
            assert_eq!(found.len(), paths, "{grid:?}");
        }
    }
}

/// Two by two by two cells. A line goes from one level to the other as it goes from cell to cell.
#[test]
fn one_loop_through_a_block_of_two_levels() {
    let block = json!({ "grid": { "kind": "square", "wide": 2, "high": 2, "levels": 2 } });
    let meet = meet("c", "side");
    for piece in in_one_piece(&json!(["every", "inner side"]), "at a cell") {
        let loops = |meet: Value| {
            let rules = json!([
                { "must": ["some", "s", ["every", "inner side"], drawn("s")] },
                { "each": ["c", ["every", "cell"]], "must": meet },
                piece,
            ]);
            answers(&board(("", 0, 0), "inner side", &block, &rules)).len()
        };
        // Six go through every cell. Six more go around a face of the block, and sixteen leave out
        // two cells.
        assert_eq!(loops(json!(["=", meet, 2])), 6);
        let two_or_none = json!(["or", ["=", meet, 0], ["=", meet, 2]]);
        assert_eq!(loops(two_or_none), 28);
    }
}

#[test]
fn a_line_that_crosses_itself_goes_straight_on() {
    // Where four sides meet, that is from one side to the one that has no cell in common with it.
    let common = json!([
        "some",
        "c",
        ["at", "a", "cell"],
        ["in", "c", ["at", "b", "cell"]]
    ]);
    let single = json!([
        "all",
        "v",
        ["at", "a", "corner"],
        [
            "if",
            ["in", "v", ["at", "b", "corner"]],
            ["=", 2, meet("v", "side")]
        ]
    ]);
    let step = json!(["and", drawn("b"), ["or", ["not", common], single]]);
    let sides = json!(["every", "side"]);
    let reached = json!(["count", "x", ["reach", "a", "b", "t", step, "at a corner"]]);
    let strand = json!({ "each": ["t", ["where", "s", sides, drawn("s")]], "must": ["=", reached, ["count", "x", sides, drawn("x")]] });
    let touching = json!({ "must": ["connected", "s", sides, drawn("s"), "at a corner"] });
    // Draws the sides around some cells.
    let around = |rule: &Value, names: &[&str]| {
        let puzzle = board(("square", 3, 3), "side", &json!({}), &json!([rule]));
        let grid = puzzle.grid();
        let inside = |&cell: &usize| names.contains(&&*grid.names[Spot::Cell][cell]);
        let edge = |cells: &Vec<usize>| cells.iter().copied().filter(inside).count() == 1;
        let drawn = grid.at[Spot::Side][Spot::Cell].iter().map(edge);
        let answer = Answer(vec![drawn.map(|on| Some(Entry::Truth(on))).collect()]);
        let right = check(&puzzle, &answer, &|| false).unwrap().is_empty();
        assert_eq!(fit(&conditions(&puzzle), &answer), right);
        right
    };
    let figure_8 = ["f:0,0", "f:1,1"];
    assert!(around(&strand, &figure_8));
    assert!(around(&touching, &figure_8));
    let overlapping_squares = ["f:0,0", "f:1,0", "f:0,1", "f:2,1", "f:1,2", "f:2,2"];
    assert!(!around(&strand, &overlapping_squares));
    assert!(around(&touching, &overlapping_squares));
}

/// Two rows of three cells: A B C and D E F.
const SIX: Grid = ("square", 3, 2);

/// Two cells that share a side for which something holds.
fn across(a: &str, b: &str, what: &Value) -> Value {
    json!([
        "some",
        "s",
        ["at", a, "side"],
        ["and", ["in", b, ["at", "s", "cell"]], what]
    ])
}
/// One clue in the first cell and one in the last. It says how large the area of its cell is, or
/// how many cells can be reached from there, which has to give the same answers.
fn sizes(clues: (i32, i32), on: &str, area: &Value, step: &Value, more: &[Value]) -> usize {
    let ways = [
        json!(["area", "area", "c"]),
        json!(["reach", "a", "b", "c", step]),
    ];
    let [one, other] = ways.map(|of| {
        let rest = json!({
            "marks": { "clue": { "on": "cell", "at": { "f:0,0": clues.0, "f:2,1": clues.1 } } },
            "areas": { "area": area },
        });
        let size = json!({ "each": ["c", ["given", "clue"]], "must": ["=", ["value", "clue", "c"], ["count", "x", of]] });
        let rules: Value = std::iter::once(&size).chain(more).cloned().collect();
        answers(&board(SIX, on, &rest, &rules))
    });
    assert_eq!(one, other);
    one.len()
}
#[test]
fn areas_between_walls() {
    // AB leaves CEF or DEF, and AD leaves CEF, BCF or BEF. The last cell is alone.
    let step = across("a", "b", &json!(["not", drawn("s")]));
    assert_eq!(
        sizes(
            (2, 3),
            "inner side",
            &json!({ "walls": "draw" }),
            &step,
            &[]
        ),
        5
    );
}
#[test]
fn areas_joined_by_lines() {
    // ABCD hangs together in one way, and the ring ABDE in five: with all four lines, or without one
    // of them.
    let step = across("a", "b", &drawn("s"));
    let join = json!({ "join": ["s", drawn("s")] });
    assert_eq!(sizes((4, 2), "inner side", &join, &step, &[]), 6);
}
#[test]
fn two_neighbours_joined_without_a_line_between_them() {
    // Without a line AB, the way from A goes over D to E. From there it takes EB, with three others
    // drawn or not, or it goes around by F and C.
    let first = json!(["first", ["every", "inner side"]]);
    let reach = json!(["reach", "p", "q", "a", across("p", "q", &drawn("s"))]);
    let [one, other] = [json!(["area", "area", "a"]), reach].map(|of| {
        let both = json!([
            "=",
            2,
            ["count", "x", ["at", first, "cell"], ["in", "x", of]]
        ]);
        let rest = json!({ "areas": { "area": { "join": ["s", drawn("s")] } } });
        let rules = json!([
            { "must": ["not", ["value", "draw", first]] },
            { "must": ["all", "a", ["at", first, "cell"], both] },
        ]);
        answers(&board(SIX, "inner side", &rest, &rules))
    });
    assert_eq!(one, other);
    assert_eq!(one.len(), 9);
}
#[test]
fn areas_of_one_shade() {
    // Of the five divisions only AD, BEF and C needs no third shade, and the two shades can trade
    // places.
    let same = json!({ "same": ["c", drawn("c")] });
    let step = json!(["=", drawn("a"), drawn("b")]);
    assert_eq!(sizes((2, 3), "cell", &same, &step, &[]), 2);
}
#[test]
fn areas_only_of_shaded_cells() {
    // Only AD and CF do not touch each other.
    let of = json!({ "of": ["c", drawn("c")] });
    let step = json!(["and", drawn("a"), drawn("b")]);
    let shaded = json!({ "each": ["c", ["given", "clue"]], "must": drawn("c") });
    assert_eq!(sizes((2, 2), "cell", &of, &step, &[shaded]), 1);
}
/// The way is printed, so what can be reached doesn't depend on the player.
#[test]
fn cells_behind_a_rock_are_out_of_reach() {
    let cells = json!(["every", "cell"]);
    let start = json!(["where", "s", cells, ["has", "start", "s"]]);
    let free = json!(["not", ["has", "rock", "b"]]);
    let reached = json!(["in", "c", ["reach", "a", "b", start, free]]);
    let rest = json!({ "marks": {
        "start": { "on": "cell", "at": ["f:1,0"] },
        "rock": { "on": "cell", "at": ["f:2,0"] },
    } });
    let rules = json!([
        { "each": ["c", cells], "must": ["if", reached, drawn("c")] },
        { "each": ["c", cells], "must": ["or", reached, ["not", drawn("c")]] },
    ]);
    let found = answers(&board(("square", 4, 1), "cell", &rest, &rules));
    let drawn = [true, true, false, false].map(|yes| Some(Entry::Truth(yes)));
    assert_eq!(found, HashSet::from([Answer(vec![drawn.into()])]));
}
