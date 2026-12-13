//! Version 14 puzzles: the fields of version 10 on boards of up to 25 by 25.
//!
//! Three kinds of evidence are kept apart here. The checker is given answers
//! written out by hand, so that it is right before any search is trusted.
//! The search is then compared with the puzzles of the shared files, each
//! moved onto a larger board and surrounded by holes, where it must find
//! what it finds on the small board. That covers every kind of clue at high
//! cell IDs without a second count of answers. Puzzles that only a large
//! board can hold come last, with answers that follow from their clues by
//! hand.

mod common;

use std::path::Path;

use common::{analyze, puzzle};
use puzzle_engine::protocol::{MAX_REQUEST_BYTES, respond};
use puzzle_engine::{
    Answer, CellId, Color, DEFAULT_NODE_LIMIT, EdgeState, LEGACY_MAX_CELLS, LEGACY_MAX_SIDE,
    MAX_CELLS, MAX_COUNT, MAX_DIFFERENCE, MAX_PATH_CELLS, MAX_REGION_SIZE, MAX_RUN_LENGTH,
    MAX_RUNS_PER_LINE, MAX_SIDE, Puzzle, Status, TileValue, check, solve,
};
use serde_json::{Value, json};

/// A version 14 puzzle without holes, clues or rules.
fn blank(width: u8, height: u8, mode: &str) -> Value {
    json!({
        "version": 14,
        "title": "",
        "width": width,
        "height": height,
        "holes": [],
        "answerMode": mode,
        "colors": [],
        "edges": [],
        "relations": [],
        "areas": [],
        "differences": [],
        "shapes": [],
        "counts": [],
        "chains": [],
        "tileRuns": null,
        "rules": {"alternate": false, "regionSize": null, "regionShape": null, "runs": null}
    })
}

/// `document` with the value at `pointer` replaced.
fn with(mut document: Value, pointer: &str, value: Value) -> Value {
    *document
        .pointer_mut(pointer)
        .unwrap_or_else(|| panic!("the document has no {pointer}")) = value;
    document
}

/// Why `document` does not decode.
fn error(document: &Value) -> String {
    Puzzle::from_value(document)
        .expect_err("the document must not decode")
        .to_string()
}

fn request(request: &Value) -> Value {
    let text = request.to_string();
    assert!(text.len() <= MAX_REQUEST_BYTES, "{} bytes", text.len());
    serde_json::from_slice(&respond(text.as_bytes())).expect("responses are JSON")
}

/// Run clues with blue ink, one list of lengths for each row and column.
fn run_clues(rows: &[Vec<u8>], columns: &[Vec<u8>]) -> Value {
    json!({ "ink": "blue", "rows": rows, "columns": columns })
}

/// A palette of one solid tile `A` and one split tile `B`, with the given
/// clues, each a list of `(length, tile)` runs or nothing.
fn tile_clues(rows: &[Option<Vec<(u8, &str)>>], columns: &[Option<Vec<(u8, &str)>>]) -> Value {
    json!({
        "background": "#161820",
        "inks": [{"id": 1, "color": "#ffffff"}, {"id": 2, "color": "#187ea8"}],
        "tiles": [
            {"id": "A", "kind": "solid", "ink": 1},
            {"id": "B", "kind": "rising", "top": 1, "bottom": 2}
        ],
        "fixed": [],
        "rows": rows,
        "columns": columns
    })
}

/// The acceptance example of the larger boards: twenty by fifteen, with a
/// clue for the full first and last row and column and for the two ends of
/// every other line.
fn frame() -> Value {
    let mut rows = vec![vec![1, 1]; 15];
    let mut columns = vec![vec![1, 1]; 20];
    for row in [0, 14] {
        rows[row] = vec![20];
    }
    for column in [0, 19] {
        columns[column] = vec![15];
    }
    with(
        blank(20, 15, "colors"),
        "/rules/runs",
        run_clues(&rows, &columns),
    )
}

/// A path of `count` cells on the largest board that begins in its last
/// cell and runs along the last row, back along the row above, and so on.
fn far_path(count: u16) -> Vec<CellId> {
    (0..count)
        .map(|step| {
            let (row, place) = (step / 25, step % 25);
            let column = if row % 2 == 0 { 24 - place } else { place };
            (24 - row) * 25 + column
        })
        .collect()
}

/// The cells on the rim of a board, row by row.
fn rim(width: u16, height: u16) -> Vec<CellId> {
    (0..width * height)
        .filter(|cell| {
            let (column, row) = (cell % width, cell / width);
            column == 0 || row == 0 || column == width - 1 || row == height - 1
        })
        .collect()
}

/// An answer that colors the cells of `blue` blue and every other cell of
/// the puzzle yellow.
fn colored(puzzle: &Puzzle, blue: &[CellId]) -> Answer {
    let color = |cell| {
        if blue.contains(&cell) {
            Color::Blue
        } else {
            Color::Yellow
        }
    };
    Answer {
        colors: puzzle
            .grid()
            .cells()
            .map(|cell| (cell, color(cell)))
            .collect(),
        ..Answer::default()
    }
}

/// An answer that draws a border on every side between two cells that
/// `region` puts in different regions, and leaves every other side open.
fn divided(puzzle: &Puzzle, region: impl Fn(CellId) -> u32) -> Answer {
    let state = |low, high| {
        if region(low) == region(high) {
            EdgeState::Open
        } else {
            EdgeState::Border
        }
    };
    Answer {
        edges: puzzle
            .grid()
            .adjacencies()
            .into_iter()
            .map(|(low, high)| (low, high, state(low, high)))
            .collect(),
        ..Answer::default()
    }
}

#[test]
fn the_limits_are_the_ones_the_format_names() {
    assert_eq!((MAX_SIDE, LEGACY_MAX_SIDE), (25, 8));
    assert_eq!((MAX_CELLS, LEGACY_MAX_CELLS), (625, 64));
    assert_eq!((MAX_RUNS_PER_LINE, MAX_RUN_LENGTH), (25, 25));
    assert_eq!((MAX_REGION_SIZE, MAX_DIFFERENCE, MAX_COUNT), (64, 63, 64));
    assert_eq!(MAX_PATH_CELLS, 64);
}

#[test]
fn every_width_and_height_up_to_twenty_five_is_a_board() {
    for width in 1..=MAX_SIDE {
        for height in 1..=MAX_SIDE {
            let puzzle = puzzle(&blank(width, height, "both"));
            let grid = puzzle.grid();
            let (wide, tall) = (u16::from(width), u16::from(height));
            assert_eq!((grid.width(), grid.height()), (width, height));
            assert_eq!(grid.cell_count(), wide * tall);
            assert!(grid.cells().eq(0..wide * tall));
            // Each cell has a side to its right unless it ends a row, and
            // one below unless it is in the last row.
            let sides = (wide - 1) * tall + wide * (tall - 1);
            assert_eq!(grid.adjacencies().len(), usize::from(sides));

            // Coordinates and cell IDs turn into one another, at the last
            // cell as at the first.
            let last = wide * tall - 1;
            assert_eq!(grid.cell_at(width - 1, height - 1), Some(last));
            assert_eq!((grid.column(last), grid.row(last)), (width - 1, height - 1));
            assert_eq!(grid.cell_at(width, 0), None);
            assert_eq!(grid.cell_at(0, height), None);
            assert_eq!(grid.row_cells(height - 1).last(), Some(last));
            assert!(
                grid.row_cells(height - 1)
                    .eq(wide * (tall - 1)..wide * tall)
            );
            assert!(
                grid.column_cells(width - 1)
                    .eq((0..tall).map(|row| row * wide + wide - 1))
            );
            assert_eq!(grid.row_cells(height).count(), 0);
            assert_eq!(grid.column_cells(width).count(), 0);
            // A row does not wrap into the next one.
            if width > 1 && height > 1 {
                assert!(grid.are_adjacent(last - 1, last));
                assert!(grid.are_adjacent(last - wide, last));
                assert!(!grid.are_adjacent(wide - 1, wide));
            }
        }
    }
}

#[test]
fn boards_of_every_proportion_are_searched_in_every_mode() {
    // One long line each way, a board one column or one row past the older
    // limit, the acceptance size, and the largest.
    let boards = [
        (25, 1),
        (1, 25),
        (9, 8),
        (8, 9),
        (25, 3),
        (3, 25),
        (20, 15),
        (15, 20),
        (25, 25),
    ];
    for (width, height) in boards {
        for mode in ["colors", "borders", "both"] {
            let document = blank(width, height, mode);
            let puzzle = puzzle(&document);
            // `analyze` checks both answers and that they differ.
            let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
            assert_eq!(analysis.status, Status::Multiple, "{width}x{height} {mode}");
            let cells = usize::from(width) * usize::from(height);
            let sides = puzzle.grid().adjacencies().len();
            for answer in &analysis.solutions {
                let colors = if mode == "borders" { 0 } else { cells };
                let edges = if mode == "colors" { 0 } else { sides };
                assert_eq!((answer.colors.len(), answer.edges.len()), (colors, edges));
            }
        }
    }
}

/// Confirms that the largest board with `value` at `pointer` is refused
/// for the reason `expected`.
fn refused(pointer: &str, value: Value, expected: &str) {
    let document = with(blank(25, 25, "both"), pointer, value);
    assert_eq!(error(&document), expected, "{pointer}");
}

#[test]
fn version_14_refuses_cells_and_sides_off_the_board() {
    refused(
        "/width",
        json!(26),
        "puzzle.width: expected a whole number from 1 to 25, found 26",
    );
    refused(
        "/width",
        json!(0),
        "puzzle.width: expected a whole number from 1 to 25, found 0",
    );
    refused(
        "/height",
        json!(26),
        "puzzle.height: expected a whole number from 1 to 25, found 26",
    );
    let outside = "cell 625 is outside the 25x25 grid, whose cell IDs run from 0 to 624";
    refused(
        "/holes",
        json!([625]),
        &format!("puzzle.holes[0]: {outside}"),
    );
    refused(
        "/colors",
        json!([[625, "blue"]]),
        &format!("puzzle.colors[0][0]: {outside}"),
    );
    refused(
        "/edges",
        json!([[624, 625, "open"]]),
        &format!("puzzle.edges[0][1]: {outside}"),
    );
    refused(
        "/areas",
        json!([[625, 1]]),
        &format!("puzzle.areas[0][0]: {outside}"),
    );
    // The end of one row and the start of the next share no side.
    refused(
        "/edges",
        json!([[24, 25, "open"]]),
        "puzzle.edges[0]: cells 24 and 25 do not share a side",
    );
    refused(
        "/relations",
        json!([[599, 600, "same"]]),
        "puzzle.relations[0]: cells 599 and 600 do not share a side",
    );
}

#[test]
fn version_14_keeps_the_limits_that_are_not_about_the_board() {
    let board = || blank(25, 25, "both");
    refused(
        "/rules/regionSize",
        json!(65),
        "puzzle.rules.regionSize: expected a whole number from 1 to 64, found 65",
    );
    refused(
        "/areas",
        json!([[624, 65]]),
        "puzzle.areas[0][1]: expected a whole number from 1 to 64, found 65",
    );
    refused(
        "/differences",
        json!([[623, 624, 64]]),
        "puzzle.differences[0][2]: expected a whole number from 0 to 63, found 64",
    );
    let count = |count: u8, target: Value| json!([{"color": "blue", "count": count, "target": target, "display": "end"}]);
    refused(
        "/counts",
        count(65, json!({"kind": "row", "index": 0})),
        "puzzle.counts[0].count: expected a whole number from 0 to 64, found 65",
    );
    refused(
        "/counts",
        count(1, json!({"kind": "row", "index": 25})),
        "puzzle.counts[0].target.index: expected a row of the 25x25 grid, a whole number from 0 \
         to 24, found 25",
    );
    refused(
        "/counts",
        count(1, json!({"kind": "column", "index": 25})),
        "puzzle.counts[0].target.index: expected a column of the 25x25 grid, a whole number \
         from 0 to 24, found 25",
    );
    let path = |cells: u16| {
        json!([{
            "color": "blue", "count": 1, "display": "solid",
            "target": {"kind": "path", "cells": far_path(cells)}
        }])
    };
    puzzle(&with(board(), "/counts", path(64)));
    let message = error(&with(board(), "/counts", path(65)));
    assert!(
        message.starts_with("puzzle.counts[0].target.cells") && message.contains("64"),
        "{message}"
    );
    let far = json!({"cells": [[0, 0], [8, 0]], "transformations": "rotations"});
    let message = error(&with(board(), "/rules/regionShape", far));
    assert!(message.starts_with("puzzle.rules.regionShape"), "{message}");
}

#[test]
fn version_14_refuses_longer_clues_and_other_fields() {
    // A clue has at most 25 runs of at most 25 cells, and a board has one
    // clue for each of its lines.
    let board = || blank(25, 25, "both");
    let free = vec![Value::Null; 25];
    let runs = |rows: &[Value], columns: &[Value]| json!({"ink": "blue", "rows": rows, "columns": columns});
    refused(
        "/rules/runs",
        runs(&free, &vec![json!([26]); 25]),
        "puzzle.rules.runs.columns[0][0]: expected a whole number from 1 to 25, found 26",
    );
    refused(
        "/rules/runs",
        runs(&vec![json!(vec![1; 26]); 25], &free),
        "puzzle.rules.runs.rows[0]: a clue lists at most 25 runs, found 26",
    );
    refused(
        "/rules/runs",
        runs(&free[..24], &free),
        "puzzle.rules.runs.rows: expected one clue for each row of the 25x25 grid, 25 in all, \
         found 24",
    );
    let tiles = |row: Vec<(u8, &str)>| {
        let mut rows = vec![None; 25];
        rows[24] = Some(row);
        with(
            blank(25, 25, "colors"),
            "/tileRuns",
            tile_clues(&rows, &vec![None; 25]),
        )
    };
    let message = error(&tiles(vec![(26, "A")]));
    assert!(
        message.starts_with("puzzle.tileRuns.rows[24][0]") && message.contains("from 1 to 25"),
        "{message}"
    );
    let message = error(&tiles(vec![(1, "A"); 26]));
    assert!(
        message.starts_with("puzzle.tileRuns.rows[24]") && message.contains("at most 25 runs"),
        "{message}"
    );

    // A version 14 document has every field of version 10 and no other.
    let mut short = board();
    short.as_object_mut().expect("an object").remove("tileRuns");
    assert_eq!(error(&short), "puzzle: missing field \"tileRuns\"");
    let mut long = board();
    long["size"] = json!(25);
    assert_eq!(error(&long), "puzzle: unknown field \"size\"");
}

#[test]
fn version_14_reads_everything_up_to_its_limits() {
    // The last cell, the last side and the last line of the largest board,
    // with the largest numbers the format has always allowed.
    let path = far_path(64);
    assert_eq!((path[0], path[63]), (624, 561));
    let steps = vec!["same"; 63];
    let mut document = blank(25, 25, "both");
    document["holes"] = json!([312]);
    document["colors"] = json!([[624, "blue"]]);
    document["edges"] = json!([[599, 624, "open"], [623, 624, "border"]]);
    document["relations"] = json!([[623, 624, "different"]]);
    document["areas"] = json!([[0, 64]]);
    document["differences"] = json!([[622, 623, 63]]);
    document["counts"] = json!([
        {"color": "blue", "count": 25, "target": {"kind": "row", "index": 24}, "display": "end"},
        {"color": "yellow", "count": 0, "target": {"kind": "column", "index": 24}, "display": "start"},
        {"color": "blue", "count": 64, "target": {"kind": "path", "cells": path}, "display": "solid"}
    ]);
    document["chains"] = json!([
        {"cells": path, "steps": steps, "join": "all", "negate": false, "display": "solid"}
    ]);
    // A clue may be longer than any line can hold, as it always could.
    let longest = vec![vec![MAX_RUN_LENGTH; MAX_RUNS_PER_LINE]; 25];
    document["rules"]["runs"] = run_clues(&longest, &longest);
    document["rules"]["regionSize"] = json!(64);
    let puzzle = puzzle(&document);
    assert_eq!(puzzle.grid().cells().count(), 624);
    assert!(!puzzle.grid().is_active(312));
    assert_eq!(puzzle.color_clues(), [(624, Color::Blue)]);
    assert_eq!(
        puzzle.edge_clues(),
        [(599, 624, EdgeState::Open), (623, 624, EdgeState::Border)]
    );
    assert_eq!(puzzle.area_clues(), [(0, 64)]);
    assert_eq!(puzzle.difference_clues(), [(622, 623, 63)]);
    assert_eq!(puzzle.chains()[0].cells(), path);
    let runs = puzzle.rules().runs.as_ref().expect("run clues");
    assert_eq!(runs.row(24), Some(&[25; 25][..]));
    assert_eq!(runs.column(24), Some(&[25; 25][..]));
    assert_eq!(runs.row(25), None);
    // Clues no line can hold leave no answer, whatever the budget.
    assert_eq!(analyze(&puzzle, 0).status, Status::None);

    let longest = vec![Some(vec![(25, "A"); 25]); 25];
    let tiled = with(
        blank(25, 25, "colors"),
        "/tileRuns",
        tile_clues(&longest, &longest),
    );
    let tiled = with(tiled, "/tileRuns/fixed", json!([[0, "."], [624, "B"]]));
    let tiled = common::puzzle(&tiled);
    let tile_runs = tiled.tile_runs().expect("tile runs");
    assert_eq!(tile_runs.row(24), Some(&[(25, 'A'); 25][..]));
    assert_eq!(tile_runs.column(24), Some(&[(25, 'A'); 25][..]));
    assert_eq!(
        tile_runs.fixed(),
        [(0, TileValue::Background), (624, TileValue::Tile('B'))]
    );
    assert_eq!(analyze(&tiled, 0).status, Status::None);
}

#[test]
fn older_versions_keep_the_limits_they_were_written_with() {
    let older = |width: u8, height: u8| with(blank(width, height, "colors"), "/version", json!(10));
    assert_eq!(
        error(&older(9, 1)),
        "puzzle.width: expected a whole number from 1 to 8, found 9"
    );
    assert_eq!(
        error(&older(1, 9)),
        "puzzle.height: expected a whole number from 1 to 8, found 9"
    );
    assert_eq!(
        error(&with(
            older(20, 15),
            "/rules/runs",
            frame()["rules"]["runs"].clone()
        )),
        "puzzle.width: expected a whole number from 1 to 8, found 20"
    );
    let free = vec![Value::Null; 8];
    let runs = |row: Value| json!({"ink": "blue", "rows": [row], "columns": free});
    assert_eq!(
        error(&with(older(8, 1), "/rules/runs", runs(json!([9])))),
        "puzzle.rules.runs.rows[0][0]: expected a whole number from 1 to 8, found 9"
    );
    assert_eq!(
        error(&with(
            older(8, 1),
            "/rules/runs",
            runs(json!([1, 1, 1, 1, 1, 1, 1, 1, 1]))
        )),
        "puzzle.rules.runs.rows[0]: a clue lists at most 8 runs, found 9"
    );
    let tiles = |row: Vec<(u8, &str)>| {
        with(
            older(8, 1),
            "/tileRuns",
            tile_clues(&[Some(row)], &vec![None; 8]),
        )
    };
    let message = error(&tiles(vec![(9, "A")]));
    assert!(message.contains("from 1 to 8"), "{message}");
    let message = error(&tiles(vec![(1, "A"); 9]));
    assert!(message.contains("at most 8 runs"), "{message}");
    // What they could always say, they still say.
    puzzle(&tiles(vec![(8, "A")]));
    puzzle(&with(
        older(8, 8),
        "/rules/runs",
        json!({"ink": "blue", "rows": vec![json!(vec![8; 8]); 8], "columns": free}),
    ));
}

/// The puzzles of the shared files that list `{name, puzzle, status}` cases
/// for versions 2 to 10, and the three puzzles of version 1.
fn shared_puzzles() -> Vec<(String, Value)> {
    let read = |name: &str| -> Value {
        let path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../fixtures")
            .join(name);
        let text = std::fs::read_to_string(&path)
            .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
        serde_json::from_str(&text).unwrap_or_else(|error| panic!("{name} is not JSON: {error}"))
    };
    let mut puzzles = Vec::new();
    for name in ["unique.json", "multiple.json", "none.json"] {
        puzzles.push((name.to_owned(), read(name)));
    }
    for name in [
        "modes.json",
        "shapes.json",
        "runs.json",
        "areas.json",
        "differences.json",
        "cell-shapes.json",
        "counts.json",
        "chains.json",
        "tiles.json",
    ] {
        let Value::Array(cases) = read(name) else {
            panic!("{name} should hold an array of cases");
        };
        for case in cases {
            puzzles.push((format!("{name}: {}", case["name"]), case["puzzle"].clone()));
        }
    }
    puzzles
}

/// A document of any older version as the same puzzle in version 14: every
/// field a later version added is given the value that asks for nothing.
fn upgraded(document: &Value) -> Value {
    let mut upgraded = blank(1, 1, "both");
    let fields = document.as_object().expect("a puzzle is an object");
    for (name, value) in fields {
        if name != "rules" && name != "version" {
            upgraded[name] = value.clone();
        }
    }
    for (name, value) in document["rules"].as_object().expect("rules are an object") {
        upgraded["rules"][name] = value.clone();
    }
    upgraded
}

/// A version 14 puzzle moved onto a board of `width` by `height` with its
/// corner `left` columns and `top` rows in. Every cell of the larger board
/// that is not a cell of the puzzle is a hole, so the puzzle is the same
/// one, with other cell IDs and longer lines.
fn moved(document: &Value, width: u16, height: u16, left: u16, top: u16) -> Value {
    let small = (
        u16::try_from(document["width"].as_u64().expect("a width")).expect("small"),
        u16::try_from(document["height"].as_u64().expect("a height")).expect("small"),
    );
    assert!(left + small.0 <= width && top + small.1 <= height);
    let cell = |value: &Value| {
        let cell = u16::try_from(value.as_u64().expect("a cell ID")).expect("small");
        json!((top + cell / small.0) * width + left + cell % small.0)
    };
    // Lists whose entries begin with one cell, or with the two cells of a
    // side, and go on with what the clue says.
    let entries = |list: &Value, cells: usize| -> Value {
        let entries = list.as_array().expect("a list of clues").iter();
        entries
            .map(|entry| {
                let mut entry = entry.clone();
                for part in entry.as_array_mut().expect("a clue").iter_mut().take(cells) {
                    *part = cell(part);
                }
                entry
            })
            .collect()
    };
    let path = |cells: &Value| -> Value {
        let cells = cells.as_array().expect("a path").iter();
        cells.map(cell).collect()
    };
    // The clues of the lines of the small board, each at the place of its
    // line on the larger one, among lines without a clue.
    let lines = |clues: &Value, count: u16, offset: u16| -> Value {
        let mut lines = vec![Value::Null; usize::from(count)];
        let clues = clues.as_array().expect("a list of line clues");
        for (line, clue) in clues.iter().enumerate() {
            lines[usize::from(offset) + line] = clue.clone();
        }
        json!(lines)
    };

    let mut large = document.clone();
    large["width"] = json!(width);
    large["height"] = json!(height);
    let within = |cell: u16| {
        let (column, row) = (cell % width, cell / width);
        (left..left + small.0).contains(&column) && (top..top + small.1).contains(&row)
    };
    let mut holes: Vec<Value> = (0..width * height)
        .filter(|&cell| !within(cell))
        .map(|cell| json!(cell))
        .collect();
    holes.extend(
        document["holes"]
            .as_array()
            .expect("holes")
            .iter()
            .map(cell),
    );
    holes.sort_by_key(Value::as_u64);
    large["holes"] = json!(holes);
    large["colors"] = entries(&document["colors"], 1);
    large["edges"] = entries(&document["edges"], 2);
    large["relations"] = entries(&document["relations"], 2);
    large["areas"] = entries(&document["areas"], 1);
    large["differences"] = entries(&document["differences"], 2);
    large["shapes"] = entries(&document["shapes"], 1);
    for count in large["counts"].as_array_mut().expect("counts") {
        let target = &mut count["target"];
        match target["kind"].as_str().expect("a kind") {
            "row" => {
                target["index"] = json!(u64::from(top) + target["index"].as_u64().expect("a row"));
            }
            "column" => {
                target["index"] =
                    json!(u64::from(left) + target["index"].as_u64().expect("a column"));
            }
            _ => target["cells"] = path(&target["cells"]),
        }
    }
    for chain in large["chains"].as_array_mut().expect("chains") {
        chain["cells"] = path(&chain["cells"]);
    }
    if !document["tileRuns"].is_null() {
        let tile_runs = &document["tileRuns"];
        large["tileRuns"]["fixed"] = entries(&tile_runs["fixed"], 1);
        large["tileRuns"]["rows"] = lines(&tile_runs["rows"], height, top);
        large["tileRuns"]["columns"] = lines(&tile_runs["columns"], width, left);
    }
    if !document["rules"]["runs"].is_null() {
        let runs = &document["rules"]["runs"];
        large["rules"]["runs"]["rows"] = lines(&runs["rows"], height, top);
        large["rules"]["runs"]["columns"] = lines(&runs["columns"], width, left);
    }
    large
}

/// An answer to a puzzle [`moved`] onto a board `width` wide, as an answer
/// to the puzzle where it was, on a board `small` wide.
fn moved_back(answer: &Answer, small: u16, width: u16, left: u16, top: u16) -> Answer {
    let cell = |cell: CellId| (cell / width - top) * small + cell % width - left;
    Answer {
        colors: answer
            .colors
            .iter()
            .map(|&(at, color)| (cell(at), color))
            .collect(),
        edges: answer
            .edges
            .iter()
            .map(|&(low, high, state)| (cell(low), cell(high), state))
            .collect(),
        tiles: answer
            .tiles
            .iter()
            .map(|&(at, tile)| (cell(at), tile))
            .collect(),
    }
}

#[test]
fn a_small_version_14_board_is_the_older_board() {
    let puzzles = shared_puzzles();
    assert!(puzzles.len() > 300);
    for (name, document) in &puzzles {
        let newer = upgraded(document);
        assert_eq!(newer["version"], 14);
        // The same verdict and the same answers, at any budget.
        for limit in [0, 1, 3, 10, 100, DEFAULT_NODE_LIMIT] {
            let older = request(&json!({ "op": "solve", "puzzle": document, "limit": limit }));
            let response = request(&json!({ "op": "solve", "puzzle": newer, "limit": limit }));
            assert_eq!(response, older, "{name} at {limit}");
        }
    }
}

#[test]
fn every_rule_holds_on_a_puzzle_moved_onto_a_larger_board() {
    for (name, document) in &shared_puzzles() {
        let newer = upgraded(document);
        let small = puzzle(&newer);
        let expected = analyze(&small, DEFAULT_NODE_LIMIT);
        assert_ne!(expected.status, Status::Inconclusive, "{name}");
        let (wide, tall) = (
            u16::from(small.grid().width()),
            u16::from(small.grid().height()),
        );
        // One column past the older limit, so that cell IDs pass 63; the
        // acceptance size, with room on every side; and the far corner of
        // the largest board, where the cell IDs end at 624.
        for (width, height, left, top) in [
            (9, 8, 9 - wide, 0),
            (20, 15, 7, 5),
            (25, 25, 25 - wide, 25 - tall),
        ] {
            let place = format!("{name} at {left},{top} of {width}x{height}");
            let large = puzzle(&moved(&newer, width, height, left, top));
            assert_eq!(large.grid().cells().count(), small.grid().cells().count());
            let analysis = analyze(&large, DEFAULT_NODE_LIMIT);
            assert_eq!(analysis.status, expected.status, "{place}");
            // The answers are answers of the puzzle where it was, by the
            // checker's reading of the small board.
            let back: Vec<Answer> = analysis
                .solutions
                .iter()
                .map(|answer| moved_back(answer, wide, width, left, top))
                .collect();
            for answer in &back {
                assert_eq!(check(&small, answer), Ok(()), "{place}");
            }
            // Moving a puzzle changes no choice the search makes.
            assert_eq!(back, expected.solutions, "{place}");
        }
    }
}

#[test]
fn the_checker_counts_regions_and_cells_past_255() {
    // Six hundred and twenty-five regions of one cell.
    let singles = puzzle(&with(
        blank(25, 25, "borders"),
        "/rules/regionSize",
        json!(1),
    ));
    let apart = divided(&singles, u32::from);
    assert_eq!(apart.edges.len(), 1200);
    assert_eq!(check(&singles, &apart), Ok(()));
    let mut joined = apart.clone();
    let last = joined.edges.last_mut().expect("the board has sides");
    assert_eq!((last.0, last.1), (623, 624));
    last.2 = EdgeState::Open;
    assert_eq!(
        check(&singles, &joined).unwrap_err(),
        "the region containing cell 623 has 2 cells, but every region needs 1 cell"
    );

    // One region of six hundred and twenty-five cells, which no number can
    // ask for.
    let whole = |areas: Value| puzzle(&with(blank(25, 25, "borders"), "/areas", areas));
    let open = divided(&whole(json!([])), |_| 0);
    assert_eq!(check(&whole(json!([])), &open), Ok(()));
    assert_eq!(
        check(&whole(json!([[624, 64]])), &open).unwrap_err(),
        "Y25 is in a region of 625 cells. Its number calls for 64."
    );
    assert_eq!(
        check(
            &puzzle(&with(
                blank(25, 25, "borders"),
                "/rules/regionSize",
                json!(64)
            )),
            &open
        )
        .unwrap_err(),
        "the region containing cell 0 has 625 cells, but every region needs 64 cells"
    );

    // Twelve rows against thirteen: 300 cells and 325.
    let halves = |difference: u8| {
        puzzle(&with(
            blank(25, 25, "borders"),
            "/differences",
            json!([[275, 300, difference]]),
        ))
    };
    let split = divided(&halves(25), |cell| u32::from(cell >= 300));
    assert_eq!(check(&halves(25), &split), Ok(()));
    assert_eq!(
        check(&halves(24), &split).unwrap_err(),
        "A12 is in a region of 300 cells and A13 is in a region of 325 cells, a difference of \
         25. The clue between them calls for 24."
    );
    assert_eq!(
        check(&halves(25), &open).unwrap_err(),
        "A12 and A13 are in the same region of 625 cells. The clue between them calls for a \
         difference of 25."
    );
    // One cell against all the others, a difference no clue can name.
    let corner = puzzle(&with(
        blank(25, 25, "borders"),
        "/differences",
        json!([[623, 624, 63]]),
    ));
    let alone = divided(&corner, |cell| u32::from(cell == 624));
    assert_eq!(
        check(&corner, &alone).unwrap_err(),
        "X25 is in a region of 624 cells and Y25 is in a region of 1 cell, a difference of 623. \
         The clue between them calls for 63."
    );

    // A square of two by two in every corner of a board of 24 by 24, as a
    // rule and as a clue in the last cell.
    let square = json!({"cells": [[0, 0], [1, 0], [0, 1], [1, 1]], "transformations": "rotations"});
    let squares = puzzle(&with(
        blank(24, 24, "borders"),
        "/rules/regionShape",
        square.clone(),
    ));
    let blocks = divided(&squares, |cell| {
        u32::from(cell / 24 / 2 * 12 + cell % 24 / 2)
    });
    assert_eq!(check(&squares, &blocks), Ok(()));
    let marked = puzzle(&with(
        blank(24, 24, "borders"),
        "/shapes",
        json!([[575, square]]),
    ));
    assert_eq!(check(&marked, &blocks), Ok(()));
    let rows = divided(&marked, |cell| u32::from(cell / 24));
    assert_eq!(
        check(&marked, &rows).unwrap_err(),
        "X24 is in a region of 24 cells. Its shape has 4 cells."
    );
    assert_eq!(
        check(&squares, &rows).unwrap_err(),
        "the region containing cell 0 has 24 cells, but the required shape has 4 cells"
    );
}

#[test]
fn the_checker_reads_the_last_row_and_column_of_a_large_board() {
    // The frame, colored by hand.
    let framed = puzzle(&frame());
    let answer = colored(&framed, &rim(20, 15));
    assert_eq!(answer.colors.len(), 300);
    assert_eq!(check(&framed, &answer), Ok(()));
    let without = |cell: CellId| {
        let blue: Vec<CellId> = rim(20, 15).into_iter().filter(|&at| at != cell).collect();
        check(&framed, &colored(&framed, &blue)).unwrap_err()
    };
    assert_eq!(
        without(299),
        "Row 15 has runs of 19. The clue calls for 20."
    );
    assert_eq!(without(0), "Row 1 has runs of 19. The clue calls for 20.");
    assert_eq!(
        without(159),
        "Row 8 has runs of 1. The clue calls for 1, 1."
    );
    let mut inside = rim(20, 15);
    inside.push(150);
    assert_eq!(
        check(&framed, &colored(&framed, &inside)).unwrap_err(),
        "Row 8 has runs of 1, 1, 1. The clue calls for 1, 1."
    );
    // A cell moved along its row leaves the rows right and the columns
    // wrong.
    let mut shifted: Vec<CellId> = rim(20, 15).into_iter().filter(|&at| at != 159).collect();
    shifted.push(158);
    assert_eq!(
        check(&framed, &colored(&framed, &shifted)).unwrap_err(),
        "Column S has runs of 1, 1, 1. The clue calls for 1, 1."
    );

    // Counts and path conditions in the last row and column of the largest
    // board.
    let counted = |color: &str, count: u8, target: Value| {
        let display = if target["kind"] == "path" {
            "dashed"
        } else {
            "end"
        };
        let clue = json!([{"color": color, "count": count, "target": target, "display": display}]);
        puzzle(&with(blank(25, 25, "colors"), "/counts", clue))
    };
    let row = json!({"kind": "row", "index": 24});
    let column = json!({"kind": "column", "index": 24});
    let path = json!({"kind": "path", "cells": [574, 599, 624, 623]});
    let last_row: Vec<CellId> = (600..625).collect();
    let board = counted("blue", 25, row.clone());
    assert_eq!(check(&board, &colored(&board, &last_row)), Ok(()));
    assert_eq!(
        check(&board, &colored(&board, &last_row[1..])).unwrap_err(),
        "Row 25 has 24 blue cells out of 25. Count #1 calls for 25."
    );
    let board = counted("blue", 2, column);
    assert_eq!(
        check(&board, &colored(&board, &last_row)).unwrap_err(),
        "Column Y has 1 blue cell out of 25. Count #1 calls for 2."
    );
    let board = counted("yellow", 2, path);
    assert_eq!(check(&board, &colored(&board, &last_row)), Ok(()));
    assert_eq!(
        check(&board, &colored(&board, &[])).unwrap_err(),
        "The path from Y23 to X25 has 4 yellow cells out of 4. Count #1 calls for 2."
    );
    let chain = json!([{
        "cells": [574, 599, 624], "steps": ["same", "different"], "join": "all",
        "negate": false, "display": "solid"
    }]);
    let board = puzzle(&with(blank(25, 25, "colors"), "/chains", chain));
    assert_eq!(check(&board, &colored(&board, &[624])), Ok(()));
    assert_eq!(
        check(&board, &colored(&board, &[599, 624])).unwrap_err(),
        "Path condition #1 from Y23 to Y25. Y23 and Y24 have different colors. The step is \
         marked same. Every step must match. This step does not."
    );

    // An answer may only name cells and sides the board has.
    let board = puzzle(&blank(25, 25, "both"));
    let mut answer = colored(&board, &[]);
    answer.edges = divided(&board, |_| 0).edges;
    assert_eq!(check(&board, &answer), Ok(()));
    let mut beyond = answer.clone();
    beyond.colors.push((625, Color::Blue));
    assert_eq!(
        check(&board, &beyond).unwrap_err(),
        "cell 625 is not a cell of this puzzle"
    );
    let mut wrapped = answer.clone();
    wrapped.edges.push((24, 25, EdgeState::Open));
    assert_eq!(
        check(&board, &wrapped).unwrap_err(),
        "cells 24 and 25 do not share an edge of this puzzle"
    );
    let mut short = answer;
    short.colors.pop();
    assert_eq!(check(&board, &short).unwrap_err(), "cell 624 has no color");
}

#[test]
fn the_checker_reads_tiles_on_a_large_board() {
    let full = vec![Some(vec![(25, "A")]); 25];
    let document = with(
        blank(25, 25, "colors"),
        "/tileRuns",
        tile_clues(&full, &full),
    );
    let board = puzzle(&with(document, "/tileRuns/fixed", json!([[624, "A"]])));
    let filled = |other: Option<(CellId, TileValue)>| Answer {
        tiles: (0..625)
            .map(|cell| match other {
                Some((at, value)) if at == cell => (cell, value),
                _ => (cell, TileValue::Tile('A')),
            })
            .collect(),
        ..Answer::default()
    };
    assert_eq!(check(&board, &filled(None)), Ok(()));
    assert_eq!(
        check(&board, &filled(Some((624, TileValue::Background)))).unwrap_err(),
        "Y25 must be tile A, as the puzzle gives it."
    );
    assert_eq!(
        check(&board, &filled(Some((623, TileValue::Background)))).unwrap_err(),
        "Row 25 has runs of 23A, 1A. The clue calls for 25A."
    );
    assert_eq!(
        check(&board, &filled(Some((312, TileValue::Tile('B'))))).unwrap_err(),
        "Row 13 has runs of 12A, 1B, 12A. The clue calls for 25A."
    );
    let mut short = filled(None);
    short.tiles.pop();
    assert_eq!(
        check(&board, &short).unwrap_err(),
        "cell 624 has neither a tile nor background"
    );
}

#[test]
fn the_frame_of_twenty_by_fifteen_has_one_answer() {
    let document = frame();
    let framed = puzzle(&document);
    let analysis = analyze(&framed, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions, [colored(&framed, &rim(20, 15))]);
    // The clues settle every cell between them, so no budget is needed.
    assert_eq!(analyze(&framed, 0), analysis);

    // A host gets the same answer, and the answer passes a check request.
    let response = request(&json!({ "op": "solve", "puzzle": document }));
    assert_eq!(response["status"], "unique");
    let answer = &response["solutions"][0];
    assert_eq!(*answer, analysis.solutions[0].to_value());
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        json!({ "status": "valid" })
    );

    // Yellow ink turns the picture inside out, and a hole in a corner
    // leaves the frame no room.
    let yellow = with(document.clone(), "/rules/runs/ink", json!("yellow"));
    let analysis = analyze(&puzzle(&yellow), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert!(
        analysis.solutions[0]
            .colors
            .iter()
            .all(|&(cell, color)| (color == Color::Yellow) == rim(20, 15).contains(&cell))
    );
    let cut = with(document.clone(), "/holes", json!([299]));
    assert_eq!(
        analyze(&puzzle(&cut), DEFAULT_NODE_LIMIT).status,
        Status::None
    );
    // Without the clues of the columns, the cells between the ends of a row
    // are free to move.
    let rows_only = with(
        document,
        "/rules/runs/columns",
        json!(vec![Value::Null; 20]),
    );
    assert_eq!(
        analyze(&puzzle(&rows_only), DEFAULT_NODE_LIMIT).status,
        Status::Multiple
    );
}

#[test]
fn a_line_of_twenty_five_holds_the_runs_of_its_clue() {
    // The same line as a row and as a column.
    let line = |row: bool, clue: Vec<u8>, holes: &[u16], blue: &[u16], yellow: &[u16]| {
        let (width, height) = if row { (25, 1) } else { (1, 25) };
        let free = vec![Value::Null; 25];
        let (rows, columns) = if row {
            (json!([clue]), json!(free))
        } else {
            (json!(free), json!([clue]))
        };
        let mut document = blank(width, height, "colors");
        document["rules"]["runs"] = json!({"ink": "blue", "rows": rows, "columns": columns});
        document["holes"] = json!(holes);
        let clues = blue.iter().map(|cell| json!([cell, "blue"]));
        let clues = clues.chain(yellow.iter().map(|cell| json!([cell, "yellow"])));
        let mut clues: Vec<Value> = clues.collect();
        clues.sort_by_key(|clue| clue[0].as_u64());
        document["colors"] = json!(clues);
        analyze(&puzzle(&document), DEFAULT_NODE_LIMIT)
    };
    let blue = |analysis: &puzzle_engine::Analysis| -> Vec<CellId> {
        let colors = analysis.solutions[0].colors.iter();
        colors
            .filter(|&&(_, color)| color == Color::Blue)
            .map(|&(cell, _)| cell)
            .collect()
    };
    for row in [true, false] {
        let found = line(row, vec![25], &[], &[], &[]);
        assert_eq!(found.status, Status::Unique);
        assert_eq!(blue(&found), (0..25).collect::<Vec<_>>());

        let found = line(row, vec![12, 12], &[], &[], &[]);
        assert_eq!(found.status, Status::Unique);
        assert_eq!(blue(&found).len(), 24);
        assert!(!blue(&found).contains(&12));

        let found = line(row, vec![1; 13], &[], &[], &[]);
        assert_eq!(found.status, Status::Unique);
        assert_eq!(blue(&found), (0..25).step_by(2).collect::<Vec<_>>());

        // One cell to spare leaves three layouts, and two clues settle it.
        assert_eq!(
            line(row, vec![11, 12], &[], &[], &[]).status,
            Status::Multiple
        );
        assert_eq!(
            line(row, vec![11, 12], &[], &[0], &[]).status,
            Status::Multiple
        );
        let found = line(row, vec![11, 12], &[], &[0], &[24]);
        assert_eq!(found.status, Status::Unique);
        assert_eq!(blue(&found), (0..11).chain(12..24).collect::<Vec<_>>());

        // A line with thousands of layouts is still counted exactly: one
        // run of one has twenty-five, and each clue but the last halves
        // them.
        assert_eq!(line(row, vec![1], &[], &[], &[]).status, Status::Multiple);
        assert_eq!(line(row, vec![1], &[], &[24], &[]).status, Status::Unique);
        assert_eq!(
            line(row, vec![1; 8], &[], &[], &[]).status,
            Status::Multiple
        );
        assert_eq!(line(row, vec![], &[], &[], &[]).status, Status::Unique);

        // Too many runs, runs too long, and the longest clue there is.
        for clue in [vec![1; 14], vec![13, 12], vec![25, 1], vec![25; 25]] {
            assert_eq!(line(row, clue, &[], &[], &[]).status, Status::None);
        }
        assert_eq!(line(row, vec![25], &[], &[], &[24]).status, Status::None);

        // A hole ends a run as background does, and is no place for ink.
        let found = line(row, vec![12, 12], &[12], &[], &[]);
        assert_eq!(found.status, Status::Unique);
        assert_eq!(found.solutions[0].colors.len(), 24);
        assert_eq!(line(row, vec![25], &[12], &[], &[]).status, Status::None);
        assert_eq!(line(row, vec![12, 12], &[0], &[], &[]).status, Status::None);
        let found = line(row, vec![3, 3], &[3, 21], &[0, 24], &[]);
        assert_eq!(found.status, Status::Unique);
        assert_eq!(blue(&found), [0, 1, 2, 22, 23, 24]);
    }
}

#[test]
fn a_line_of_twenty_five_holds_the_tile_runs_of_its_clue() {
    let line = |row: bool, clue: Vec<(u8, &str)>, holes: &[u16], fixed: Value| {
        let (width, height) = if row { (25, 1) } else { (1, 25) };
        let free = vec![None; 25];
        let tile_runs = if row {
            tile_clues(&[Some(clue)], &free)
        } else {
            tile_clues(&free, &[Some(clue)])
        };
        let mut document = with(blank(width, height, "colors"), "/tileRuns", tile_runs);
        document["holes"] = json!(holes);
        document["tileRuns"]["fixed"] = fixed;
        analyze(&puzzle(&document), DEFAULT_NODE_LIMIT)
    };
    let tiles = |analysis: &puzzle_engine::Analysis| -> String {
        let tiles = analysis.solutions[0].tiles.iter();
        tiles
            .map(|&(_, value)| match value {
                TileValue::Tile(id) => id,
                TileValue::Background => '.',
            })
            .collect()
    };
    for row in [true, false] {
        let found = line(row, vec![(25, "A")], &[], json!([]));
        assert_eq!(found.status, Status::Unique);
        assert_eq!(tiles(&found), "A".repeat(25));

        // Runs of different tiles may touch, so twenty-five of them fill
        // the line, and runs of one tile may not, so they do not fit.
        let alternating: Vec<(u8, &str)> = (0..25)
            .map(|place| (1, if place % 2 == 0 { "A" } else { "B" }))
            .collect();
        let found = line(row, alternating, &[], json!([]));
        assert_eq!(found.status, Status::Unique);
        assert_eq!(tiles(&found), format!("{}A", "AB".repeat(12)));
        assert_eq!(
            line(row, vec![(1, "A"); 25], &[], json!([])).status,
            Status::None
        );
        let found = line(row, vec![(1, "A"); 13], &[], json!([]));
        assert_eq!(found.status, Status::Unique);
        assert_eq!(tiles(&found), format!("{}A", "A.".repeat(12)));

        let found = line(row, vec![(12, "A"), (13, "B")], &[], json!([]));
        assert_eq!(found.status, Status::Unique);
        assert_eq!(
            tiles(&found),
            format!("{}{}", "A".repeat(12), "B".repeat(13))
        );
        assert_eq!(
            line(row, vec![(12, "A"), (12, "B")], &[], json!([])).status,
            Status::Multiple
        );
        let found = line(row, vec![(12, "A"), (12, "B")], &[], json!([[12, "."]]));
        assert_eq!(found.status, Status::Unique);
        assert_eq!(
            tiles(&found),
            format!("{}.{}", "A".repeat(12), "B".repeat(12))
        );
        let found = line(row, vec![(12, "A"), (12, "B")], &[12], json!([]));
        assert_eq!(found.status, Status::Unique);
        assert_eq!(found.solutions[0].tiles.len(), 24);

        // More tiles than places, in a few runs and in the longest clue.
        for clue in [vec![(13, "A"), (13, "B")], vec![(25, "A"); 25]] {
            assert_eq!(line(row, clue, &[], json!([])).status, Status::None);
        }
        assert_eq!(
            line(row, vec![(25, "A")], &[], json!([[24, "B"]])).status,
            Status::None
        );
    }
}

#[test]
fn regions_on_the_largest_board_are_counted_past_255() {
    // Every side given leaves one answer, with 625 regions or with one.
    for (state, borders) in [("border", 1200), ("open", 0)] {
        let board = puzzle(&blank(25, 25, "borders"));
        let edges: Vec<Value> = board
            .grid()
            .adjacencies()
            .iter()
            .map(|(low, high)| json!([low, high, state]))
            .collect();
        let given = puzzle(&with(blank(25, 25, "borders"), "/edges", json!(edges)));
        let analysis = analyze(&given, DEFAULT_NODE_LIMIT);
        assert_eq!(analysis.status, Status::Unique, "{state}");
        let drawn = analysis.solutions[0].edges.iter();
        assert_eq!(
            drawn.filter(|edge| edge.2 == EdgeState::Border).count(),
            borders
        );
    }
    // A rule can ask for 625 regions too, and the search then has to give
    // every cell its own.
    let singles = puzzle(&with(
        blank(25, 25, "borders"),
        "/rules/regionSize",
        json!(1),
    ));
    let analysis = analyze(&singles, DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions, [divided(&singles, u32::from)]);

    // Twelve rows against thirteen, with every side given: 300 cells and
    // 325, which differ by 25 and by nothing else.
    let board = puzzle(&blank(25, 25, "borders"));
    let edges: Vec<Value> = board
        .grid()
        .adjacencies()
        .iter()
        .map(|&(low, high)| {
            let state = if low < 300 && high >= 300 {
                "border"
            } else {
                "open"
            };
            json!([low, high, state])
        })
        .collect();
    let halves = |difference: u8| {
        let document = with(blank(25, 25, "borders"), "/edges", json!(edges));
        puzzle(&with(
            document,
            "/differences",
            json!([[275, 300, difference]]),
        ))
    };
    assert_eq!(
        analyze(&halves(25), DEFAULT_NODE_LIMIT).status,
        Status::Unique
    );
    assert_eq!(
        analyze(&halves(24), DEFAULT_NODE_LIMIT).status,
        Status::None
    );
    assert_eq!(analyze(&halves(0), DEFAULT_NODE_LIMIT).status, Status::None);

    // Rules about regions agree with the size of the board or leave no
    // answer: 625 cells make regions of 5 and of 25, and not of 2 or 64.
    for (size, status) in [
        (5, Status::Multiple),
        (25, Status::Multiple),
        (2, Status::None),
        (64, Status::None),
    ] {
        let sized = with(blank(25, 25, "borders"), "/rules/regionSize", json!(size));
        assert_eq!(
            analyze(&puzzle(&sized), DEFAULT_NODE_LIMIT).status,
            status,
            "{size}"
        );
    }
    // Sixty-four cells is still the largest region a rule can ask for, and
    // a board of 24 by 24 has room for nine of them.
    let sized = with(blank(24, 24, "borders"), "/rules/regionSize", json!(64));
    let analysis = analyze(&puzzle(&sized), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
}

#[test]
fn cutouts_change_a_large_board_as_they_change_a_small_one() {
    // A ring: the largest board without the 23 by 23 cells inside it.
    let inside: Vec<u16> = (0..625)
        .filter(|cell| (1..24).contains(&(cell % 25)) && (1..24).contains(&(cell / 25)))
        .collect();
    assert_eq!(inside.len(), 529);
    let ring = || with(blank(25, 25, "borders"), "/holes", json!(inside));
    let board = puzzle(&ring());
    assert_eq!(board.grid().cells().count(), 96);
    assert_eq!(board.grid().adjacencies().len(), 96);
    // Ninety-six cells in a ring make regions of 48 in 48 ways, by where
    // the two borders lie, and one region in one way.
    let halves = with(ring(), "/rules/regionSize", json!(48));
    assert_eq!(
        analyze(&puzzle(&halves), DEFAULT_NODE_LIMIT).status,
        Status::Multiple
    );
    let pinned = with(halves, "/edges", json!([[0, 1, "border"]]));
    let analysis = analyze(&puzzle(&pinned), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    let borders: Vec<(CellId, CellId)> = analysis.solutions[0]
        .edges
        .iter()
        .filter(|edge| edge.2 == EdgeState::Border)
        .map(|edge| (edge.0, edge.1))
        .collect();
    // The other border lies half way around. The 48 cells from B1 on are
    // the rest of the first row and the last column below it, down to Y25.
    assert_eq!(borders, [(0, 1), (623, 624)]);
    let odd = with(ring(), "/rules/regionSize", json!(36));
    assert_eq!(
        analyze(&puzzle(&odd), DEFAULT_NODE_LIMIT).status,
        Status::None
    );

    // Colors that alternate around the ring: two ways, or one with a clue
    // in the last cell.
    let mut striped = with(blank(25, 25, "colors"), "/holes", json!(inside));
    striped["rules"]["alternate"] = json!(true);
    assert_eq!(
        analyze(&puzzle(&striped), DEFAULT_NODE_LIMIT).status,
        Status::Multiple
    );
    let pinned = with(striped, "/colors", json!([[624, "blue"]]));
    let analysis = analyze(&puzzle(&pinned), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(analysis.solutions[0].colors.len(), 96);
    assert_eq!(analysis.solutions[0].colors[0], (0, Color::Blue));

    // A hole splits a line of runs and a line of tiles alike, on the last
    // row of the largest board.
    let mut rows = vec![Value::Null; 25];
    rows[24] = json!([12, 12]);
    let mut split = with(blank(25, 25, "colors"), "/holes", json!([612]));
    split["rules"]["runs"] = json!({"ink": "blue", "rows": rows, "columns": vec![Value::Null; 25]});
    // The last row is settled, and the rows above it are free.
    let analysis = analyze(&puzzle(&split), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    for answer in &analysis.solutions {
        let last: Vec<&(CellId, Color)> = answer
            .colors
            .iter()
            .filter(|(cell, _)| *cell >= 600)
            .collect();
        assert_eq!(last.len(), 24);
        assert!(last.iter().all(|(_, color)| *color == Color::Blue));
    }
}

/// A board of 25 by 25 whose every row and column holds one cell of ink:
/// as many answers as there are ways to order 25 things, and none that
/// follows from the clues without choosing.
fn one_in_every_line(tiles: bool) -> Value {
    if tiles {
        let clues = vec![Some(vec![(1, "A")]); 25];
        with(
            blank(25, 25, "colors"),
            "/tileRuns",
            tile_clues(&clues, &clues),
        )
    } else {
        let clues = vec![vec![1]; 25];
        with(
            blank(25, 25, "colors"),
            "/rules/runs",
            run_clues(&clues, &clues),
        )
    }
}

/// A board of 24 by 24 without two opposite corners, to be divided into
/// regions of two cells. No such division exists, and the search cannot
/// know without trying.
fn mutilated() -> Value {
    let document = with(blank(24, 24, "borders"), "/holes", json!([0, 575]));
    with(document, "/rules/regionSize", json!(2))
}

#[test]
fn a_search_that_runs_out_of_budget_says_so_and_guesses_nothing() {
    for tiles in [false, true] {
        let board = puzzle(&one_in_every_line(tiles));
        // Nothing follows without a choice, so no budget finds no answer
        // and rules none out.
        let analysis = analyze(&board, 0);
        assert_eq!(analysis.status, Status::Inconclusive, "tiles: {tiles}");
        assert_eq!(analysis.solutions, []);
        // A few nodes are not enough for the first answer either.
        let analysis = analyze(&board, 20);
        assert_eq!(analysis.status, Status::Inconclusive, "tiles: {tiles}");
        assert_eq!(analysis.solutions, []);
        // The usual budget finds two.
        assert_eq!(analyze(&board, DEFAULT_NODE_LIMIT).status, Status::Multiple);
        // More budget never takes back what less established: the verdicts
        // go from inconclusive to the final one and stay there.
        let mut settled = false;
        for limit in [0, 10, 100, 1_000, 10_000, 100_000] {
            let status = analyze(&board, limit).status;
            assert!(matches!(status, Status::Inconclusive | Status::Multiple));
            assert!(!settled || status == Status::Multiple, "{limit}");
            settled = status == Status::Multiple;
        }
        assert!(settled);
    }

    // A blank board needs a region for every cell of the first division.
    let open = puzzle(&blank(25, 25, "borders"));
    for limit in [0, 10, 600] {
        let analysis = analyze(&open, limit);
        assert_eq!(analysis.status, Status::Inconclusive, "{limit}");
        assert!(analysis.solutions.len() <= 1);
    }
    assert_eq!(analyze(&open, DEFAULT_NODE_LIMIT).status, Status::Multiple);
    // In both mode the colors are found without a search, and the answer
    // still waits for the borders.
    let both = puzzle(&blank(25, 25, "both"));
    let analysis = analyze(&both, 10);
    assert_eq!(analysis.status, Status::Inconclusive);
    assert_eq!(analysis.solutions, []);

    // A puzzle without an answer that only a long search could prove so.
    let board = puzzle(&mutilated());
    for limit in [0, 1, 1_000, 20_000] {
        let analysis = analyze(&board, limit);
        assert_eq!(analysis.status, Status::Inconclusive, "{limit}");
        assert_eq!(analysis.solutions, []);
    }
    // A host is told the same, and gets no answer to show.
    let response = request(&json!({ "op": "solve", "puzzle": mutilated(), "limit": 5_000 }));
    assert_eq!(response["status"], "inconclusive");
    assert_eq!(response["solutions"], json!([]));
}

#[test]
fn a_search_of_the_largest_board_needs_no_deep_stack() {
    // A browser gives the engine a stack of about a megabyte, and a search
    // that called itself for every region or every cell would need more on
    // a board of 625 cells. Half of that is plenty for one that does not.
    let searches = || {
        for document in [
            blank(25, 25, "colors"),
            blank(25, 25, "borders"),
            blank(25, 25, "both"),
            with(blank(25, 25, "borders"), "/rules/regionSize", json!(1)),
            with(blank(25, 25, "borders"), "/rules/regionSize", json!(25)),
            with(blank(25, 25, "both"), "/rules/alternate", json!(true)),
            with(
                blank(25, 25, "colors"),
                "/tileRuns",
                tile_clues(&vec![None; 25], &vec![None; 25]),
            ),
            one_in_every_line(false),
            one_in_every_line(true),
        ] {
            let analysis = analyze(&puzzle(&document), DEFAULT_NODE_LIMIT);
            assert_ne!(analysis.status, Status::Inconclusive);
            let response = request(&json!({ "op": "solve", "puzzle": document }));
            assert_ne!(response["status"], "error");
        }
        let analysis = solve(&puzzle(&mutilated()), 20_000);
        assert_eq!(analysis.status, Status::Inconclusive);
    };
    std::thread::Builder::new()
        .stack_size(512 * 1024)
        .spawn(searches)
        .expect("the thread starts")
        .join()
        .expect("the searches end without running out of stack");
}

#[test]
fn a_full_board_and_its_answer_fit_a_request() {
    // Every cell and every side of the largest board with a clue, and the
    // complete answer beside it.
    let board = puzzle(&blank(25, 25, "both"));
    let mut answer = colored(&board, &rim(25, 25));
    answer.edges = divided(&board, |cell| u32::from(cell % 25 / 5 + cell / 25 / 5 * 5)).edges;
    let answer = answer.to_value();
    let mut document = blank(25, 25, "both");
    document["colors"] = answer["colors"].clone();
    document["edges"] = answer["edges"].clone();
    let text = json!({ "op": "check", "puzzle": document, "answer": answer }).to_string();
    assert!(text.len() < MAX_REQUEST_BYTES / 2, "{} bytes", text.len());
    assert_eq!(
        request(&json!({ "op": "check", "puzzle": document, "answer": answer })),
        json!({ "status": "valid" })
    );
    // With every clue given the answer is the only one, and a solve request
    // returns it whole.
    let response = request(&json!({ "op": "solve", "puzzle": document }));
    assert_eq!(
        response,
        json!({ "status": "unique", "solutions": [answer] })
    );
}
