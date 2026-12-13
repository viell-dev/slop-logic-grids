//! Version 10 puzzles: a palette of tiles in place of the two colors, with
//! clues that list the runs of tiles along rows and columns.
//!
//! The counts here come from [`Reference`], which reads the puzzle document
//! itself and shares nothing with the engine: it tries every way of filling
//! each row over the values, keeps the ways the row's own clue allows, and
//! then checks every column of each board those rows make.

mod common;

use common::{analyze, divisions, puzzle};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    Answer, AnswerMode, CellId, DEFAULT_NODE_LIMIT, EdgeState, Puzzle, Status, TileKind, TileValue,
    check, solve,
};
use serde_json::{Value, json};

/// A run clue written the way the issue writes it: `-` for a line without a
/// clue, nothing for an empty clue, and otherwise runs such as `1A 2B`.
fn clue(text: &str) -> Value {
    if text == "-" {
        return Value::Null;
    }
    let runs = text.split_whitespace().map(|run| {
        let (length, tile) = run.split_at(run.len() - 1);
        let length: u64 = length.parse().expect("a run starts with its length");
        json!([length, tile])
    });
    Value::Array(runs.collect())
}

fn clues(lines: &[&str]) -> Vec<Value> {
    lines.iter().map(|line| clue(line)).collect()
}

/// The palette of the acceptance cases: solid white `W`, and `A` and `B`
/// splitting the same two inks along the two diagonals.
fn palette() -> Value {
    json!({
        "background": "#161820",
        "inks": [
            {"id": 1, "color": "#ffffff"},
            {"id": 2, "color": "#187ea8"},
            {"id": 3, "color": "#ffb54d"}
        ],
        "tiles": [
            {"id": "W", "kind": "solid", "ink": 1},
            {"id": "A", "kind": "rising", "top": 2, "bottom": 3},
            {"id": "B", "kind": "falling", "top": 2, "bottom": 3}
        ],
        "fixed": [],
        "rows": [],
        "columns": []
    })
}

/// A version 10 puzzle whose cells take the tiles of [`palette`], with the
/// given clues and nothing else.
fn tiled(width: u8, height: u8, holes: &[u8], rows: &[&str], columns: &[&str]) -> Value {
    let mut tile_runs = palette();
    tile_runs["rows"] = json!(clues(rows));
    tile_runs["columns"] = json!(clues(columns));
    json!({
        "version": 10,
        "title": "",
        "width": width,
        "height": height,
        "holes": holes,
        "answerMode": "colors",
        "colors": [],
        "edges": [],
        "relations": [],
        "areas": [],
        "differences": [],
        "shapes": [],
        "counts": [],
        "chains": [],
        "tileRuns": tile_runs,
        "rules": {"alternate": false, "regionSize": null, "regionShape": null, "runs": null}
    })
}

/// A board with no clue on any line.
fn unclued(width: u8, height: u8, holes: &[u8]) -> Value {
    let rows = vec!["-"; usize::from(height)];
    let columns = vec!["-"; usize::from(width)];
    tiled(width, height, holes, &rows, &columns)
}

fn whole(value: &Value) -> usize {
    let number = value.as_u64().expect("the test wrote a whole number");
    usize::try_from(number).expect("the number is small")
}

fn letter(value: &Value) -> char {
    let text = value.as_str().expect("the test wrote a string");
    text.chars().next().expect("the string has a character")
}

/// A place of a board that is a hole. It is never a value.
const HOLE: char = ' ';

/// The runs along a line, read off its drawing: each group of equal
/// neighboring characters that is a tile, with its length. A hole and
/// background are different characters and neither is a tile, so both end a
/// run, and so does any other tile.
fn runs_of(line: &[char]) -> Vec<(usize, char)> {
    let mut runs = Vec::new();
    let mut start = 0;
    while start < line.len() {
        let end = (start..line.len())
            .find(|&place| line[place] != line[start])
            .unwrap_or(line.len());
        if line[start].is_ascii_uppercase() {
            runs.push((end - start, line[start]));
        }
        start = end;
    }
    runs
}

/// A tile puzzle as its document describes it, read without the engine.
struct Reference {
    width: usize,
    height: usize,
    holes: Vec<usize>,
    /// Background and then every tile of the palette.
    values: Vec<char>,
    fixed: Vec<(usize, char)>,
    rows: Vec<Option<Vec<(usize, char)>>>,
    columns: Vec<Option<Vec<(usize, char)>>>,
}

impl Reference {
    fn new(document: &Value) -> Self {
        let tile_runs = &document["tileRuns"];
        let list = |value: &Value| value.as_array().expect("the test wrote a list").clone();
        let lines = |name: &str| -> Vec<Option<Vec<(usize, char)>>> {
            let lines = list(&tile_runs[name]);
            lines
                .iter()
                .map(|line| {
                    let runs = line.as_array()?;
                    let runs = runs.iter();
                    Some(runs.map(|run| (whole(&run[0]), letter(&run[1]))).collect())
                })
                .collect()
        };
        let mut values = vec!['.'];
        values.extend(
            list(&tile_runs["tiles"])
                .iter()
                .map(|tile| letter(&tile["id"])),
        );
        Self {
            width: whole(&document["width"]),
            height: whole(&document["height"]),
            holes: list(&document["holes"]).iter().map(whole).collect(),
            values,
            fixed: list(&tile_runs["fixed"])
                .iter()
                .map(|fixed| (whole(&fixed[0]), letter(&fixed[1])))
                .collect(),
            rows: lines("rows"),
            columns: lines("columns"),
        }
    }

    /// Every way of filling row `y` that the fixed values and the row's own
    /// clue allow, found by trying every value in every cell.
    fn row_choices(&self, y: usize) -> Vec<Vec<char>> {
        let cells: Vec<usize> = (0..self.width)
            .filter(|x| !self.holes.contains(&(y * self.width + x)))
            .collect();
        let mut choices = Vec::new();
        let mut picks = vec![0; cells.len()];
        loop {
            let mut row = vec![HOLE; self.width];
            for (&x, &pick) in cells.iter().zip(&picks) {
                row[x] = self.values[pick];
            }
            let fixed = self
                .fixed
                .iter()
                .all(|&(cell, value)| cell / self.width != y || row[cell % self.width] == value);
            let clued = self.rows[y]
                .as_ref()
                .is_none_or(|clue| *clue == runs_of(&row));
            if fixed && clued {
                choices.push(row);
            }
            // Count up through the picks like the digits of a number.
            let Some(digit) = picks.iter().position(|&pick| pick + 1 < self.values.len()) else {
                return choices;
            };
            picks[digit] += 1;
            picks[..digit].fill(0);
        }
    }

    /// Every board whose rows each satisfy their own clue and fixed values,
    /// with the columns not yet looked at.
    fn boards(&self) -> Vec<Vec<char>> {
        let mut boards = vec![Vec::new()];
        for y in 0..self.height {
            let choices = self.row_choices(y);
            assert!(
                boards.len() * choices.len() <= 300_000,
                "too many boards to try"
            );
            boards = boards
                .iter()
                .flat_map(|above: &Vec<char>| {
                    choices
                        .iter()
                        .map(move |row| [above.as_slice(), row].concat())
                })
                .collect();
        }
        boards
    }

    fn columns_hold(&self, board: &[char]) -> bool {
        (0..self.width).all(|x| {
            let column: Vec<char> = (0..self.height)
                .map(|y| board[y * self.width + x])
                .collect();
            self.columns[x]
                .as_ref()
                .is_none_or(|clue| *clue == runs_of(&column))
        })
    }

    /// Whether a board satisfies everything, rows included.
    fn holds(&self, board: &[char]) -> bool {
        let rows = (0..self.height).all(|y| {
            let row = &board[y * self.width..(y + 1) * self.width];
            self.rows[y]
                .as_ref()
                .is_none_or(|clue| *clue == runs_of(row))
        });
        let fixed = self.fixed.iter().all(|&(cell, value)| board[cell] == value);
        rows && fixed && self.columns_hold(board)
    }

    /// Every filling of the board: the boards the rows allow whose columns
    /// hold as well.
    fn fillings(&self) -> Vec<Vec<char>> {
        let boards = self.boards();
        boards
            .into_iter()
            .filter(|board| self.columns_hold(board))
            .collect()
    }
}

/// The answer that fills the cells as `board` draws them and draws the
/// borders named by the bits of `borders`, one for each side in order, when
/// the puzzle's answers have borders.
fn answer_of(puzzle: &Puzzle, board: &[char], borders: u32) -> Answer {
    let tiles = puzzle.grid().cells().map(|cell| {
        let value = match board[usize::from(cell)] {
            '.' => TileValue::Background,
            tile => TileValue::Tile(tile),
        };
        (cell, value)
    });
    let sides = puzzle.grid().adjacencies().into_iter();
    let edges = sides
        .filter(|_| puzzle.answer_mode().uses_borders())
        .enumerate()
        .map(|(index, (low, high))| {
            let state = if borders >> index & 1 == 1 {
                EdgeState::Border
            } else {
                EdgeState::Open
            };
            (low, high, state)
        });
    Answer {
        colors: Vec::new(),
        edges: edges.collect(),
        tiles: tiles.collect(),
    }
}

/// The board an answer draws, with holes where it names no cell.
fn board_of(reference: &Reference, answer: &Answer) -> Vec<char> {
    let mut board = vec![HOLE; reference.width * reference.height];
    for &(cell, value) in &answer.tiles {
        board[usize::from(cell)] = value.symbol();
    }
    board
}

fn borders_of(answer: &Answer) -> u32 {
    let edges = answer.edges.iter().enumerate();
    edges
        .filter(|&(_, &(_, _, state))| state == EdgeState::Border)
        .fold(0, |borders, (index, _)| borders | 1 << index)
}

/// The answers to a tile puzzle, counted without the engine.
struct Counted {
    fillings: Vec<Vec<char>>,
    /// Every valid way of drawing the borders, or the one empty way when
    /// the puzzle's answers have none.
    divisions: Vec<u32>,
}

impl Counted {
    fn answers(&self) -> usize {
        self.fillings.len() * self.divisions.len()
    }

    fn status(&self) -> Status {
        match self.answers() {
            0 => Status::None,
            1 => Status::Unique,
            _ => Status::Multiple,
        }
    }

    fn contains(&self, reference: &Reference, answer: &Answer) -> bool {
        answer.colors.is_empty()
            && self.fillings.contains(&board_of(reference, answer))
            && self.divisions.contains(&borders_of(answer))
    }
}

fn count(document: &Value) -> Counted {
    let reference = Reference::new(document);
    Counted {
        fillings: reference.fillings(),
        divisions: if puzzle(document).answer_mode().uses_borders() {
            divisions(document)
        } else {
            vec![0]
        },
    }
}

/// Counts the answers to a tile puzzle and confirms that the solver reports
/// as many as there are and names only real ones, with any budget, and that
/// the checker judges every board the rows allow as the count does.
fn confirm(document: &Value) -> Counted {
    let reference = Reference::new(document);
    let counted = count(document);
    let puzzle = puzzle(document);

    let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
    assert_eq!(
        analysis.status,
        counted.status(),
        "{} fillings and {} ways to draw the borders by count for {document}",
        counted.fillings.len(),
        counted.divisions.len()
    );
    for answer in &analysis.solutions {
        assert!(
            counted.contains(&reference, answer),
            "{answer:?} for {document}"
        );
    }
    // A search cut short never guesses.
    for limit in [1, 2, 3, 5, 8, 13, 21] {
        let hurried = analyze(&puzzle, limit);
        if hurried.status != Status::Inconclusive {
            assert_eq!(
                hurried.status,
                counted.status(),
                "limit {limit} for {document}"
            );
        }
        for answer in &hurried.solutions {
            assert!(
                counted.contains(&reference, answer),
                "{answer:?} for {document}"
            );
        }
    }

    // With the borders drawn in a valid way, the tiles alone decide.
    if let Some(&borders) = counted.divisions.first() {
        let boards = reference.boards();
        let accepted = boards.iter().filter(|board| {
            let verdict = check(&puzzle, &answer_of(&puzzle, board, borders));
            assert_eq!(
                verdict.is_ok(),
                reference.columns_hold(board),
                "{board:?} for {document}: {verdict:?}"
            );
            verdict.is_ok()
        });
        assert_eq!(accepted.count(), counted.fillings.len(), "{document}");
    }
    counted
}

/// Checks every way of filling a small board, whether or not its rows hold,
/// against the reference.
fn confirm_every_filling(document: &Value) {
    let reference = Reference::new(document);
    let puzzle = puzzle(document);
    let cells: Vec<CellId> = puzzle.grid().cells().collect();
    let values = reference.values.len();
    let total = values.pow(u32::try_from(cells.len()).expect("few cells"));
    assert!(total <= 5000, "too many fillings to try");
    for mut number in 0..total {
        let mut board = vec![HOLE; reference.width * reference.height];
        for &cell in &cells {
            board[usize::from(cell)] = reference.values[number % values];
            number /= values;
        }
        let verdict = check(&puzzle, &answer_of(&puzzle, &board, 0));
        assert_eq!(
            verdict.is_ok(),
            reference.holds(&board),
            "{board:?} for {document}: {verdict:?}"
        );
    }
}

fn drawn(rows: &[&str]) -> Vec<char> {
    rows.iter().flat_map(|row| row.chars()).collect()
}

#[test]
fn runs_are_read_off_a_line_by_tile() {
    assert_eq!(runs_of(&drawn(&["AB."])), [(1, 'A'), (1, 'B')]);
    assert_eq!(runs_of(&drawn(&["AA.A"])), [(2, 'A'), (1, 'A')]);
    assert_eq!(runs_of(&drawn(&["A A"])), [(1, 'A'), (1, 'A')]);
    assert_eq!(runs_of(&drawn(&[". ."])), []);
    assert_eq!(runs_of(&drawn(&["ABBA"])), [(1, 'A'), (2, 'B'), (1, 'A')]);
}

#[test]
fn the_three_by_two_example_has_one_answer_and_none_with_the_columns_swapped() {
    let example = tiled(3, 2, &[], &["1W 1W", "1A 1B"], &["1W 1A", "1B", "1W"]);
    let reference = Reference::new(&example);
    // The two Ws need a gap, and A can touch B.
    assert_eq!(reference.row_choices(0), [drawn(&["W.W"])]);
    let mut second = reference.row_choices(1);
    second.sort_unstable();
    assert_eq!(second, [drawn(&[".AB"]), drawn(&["A.B"]), drawn(&["AB."])]);

    let counted = confirm(&example);
    assert_eq!(counted.fillings, [drawn(&["W.W", "AB."])]);
    confirm_every_filling(&example);

    let swapped = tiled(3, 2, &[], &["1W 1W", "1A 1B"], &["1W 1B", "1A", "1W"]);
    assert_eq!(confirm(&swapped).answers(), 0);
    confirm_every_filling(&swapped);
}

const FIVE: [&str; 5] = ["1A 1B", "1B 1A", "1W", "1A 1A", "1B 1B"];

fn five(rows: &[&str; 5], columns: &[&str; 5]) -> Value {
    tiled(5, 5, &[], rows, columns)
}

#[test]
fn the_five_by_five_example_has_exactly_its_one_answer() {
    let example = five(&FIVE, &FIVE);
    assert_eq!(Reference::new(&example).boards().len(), 18_000);
    let counted = confirm(&example);
    assert_eq!(
        counted.fillings,
        [drawn(&["A...B", ".B.A.", "..W..", ".A.A.", "B...B"])]
    );
    let analysis = analyze(&puzzle(&example), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Unique);
    assert_eq!(
        board_of(&Reference::new(&example), &analysis.solutions[0]),
        counted.fillings[0]
    );
}

#[test]
fn the_five_by_five_variants_have_the_counts_the_issue_gives() {
    let swap = |first: usize, second: usize| {
        let mut columns = FIVE;
        columns.swap(first, second);
        five(&FIVE, &columns)
    };
    assert_eq!(confirm(&swap(0, 1)).answers(), 2);
    assert_eq!(confirm(&swap(0, 3)).answers(), 0);

    let replaced = |change: fn(&str) -> String| {
        let lines = FIVE.map(change);
        let lines = lines.each_ref().map(String::as_str);
        five(&lines, &lines)
    };
    assert_eq!(
        confirm(&replaced(|line| line.replace('B', "A"))).answers(),
        16
    );
    let all_white = |line: &str| line.replace(['A', 'B'], "W");
    assert_eq!(confirm(&replaced(all_white)).answers(), 48);
}

#[test]
fn three_cells_show_what_no_clue_an_empty_clue_fixing_and_a_hole_do() {
    let free = unclued(3, 1, &[]);
    assert_eq!(confirm(&free).answers(), 64);
    confirm_every_filling(&free);

    let empty = tiled(3, 1, &[], &[""], &["-", "-", "-"]);
    assert_eq!(confirm(&empty).fillings, [drawn(&["..."])]);
    confirm_every_filling(&empty);

    let mut fixed = tiled(3, 1, &[], &["1A 1B"], &["-", "-", "-"]);
    assert_eq!(confirm(&fixed).answers(), 3);
    fixed["tileRuns"]["fixed"] = json!([[1, "."]]);
    assert_eq!(confirm(&fixed).fillings, [drawn(&["A.B"])]);
    confirm_every_filling(&fixed);

    let cut = tiled(3, 1, &[1], &["1A 1A"], &["-", "-", "-"]);
    assert_eq!(confirm(&cut).fillings, [drawn(&["A A"])]);
    confirm_every_filling(&cut);
    let long = tiled(3, 1, &[1], &["2A"], &["-", "-", "-"]);
    assert_eq!(confirm(&long).answers(), 0);
    confirm_every_filling(&long);
}

#[test]
fn appearance_and_palette_order_change_no_answer() {
    let example = five(&FIVE, &FIVE);
    let expected = analyze(&puzzle(&example), DEFAULT_NODE_LIMIT);

    // Repaint an ink, make two inks look alike, and darken the background.
    let mut repainted = example.clone();
    repainted["tileRuns"]["inks"][1]["color"] = json!("#FFB54D");
    repainted["tileRuns"]["inks"][0]["color"] = json!("#ffb54d");
    repainted["tileRuns"]["background"] = json!("#000000");
    assert_eq!(analyze(&puzzle(&repainted), DEFAULT_NODE_LIMIT), expected);

    // Turn the two split tiles around and list the palette backwards. A and
    // B then look like each other did, and stay different values.
    let mut reordered = example.clone();
    let tiles = reordered["tileRuns"]["tiles"]
        .as_array_mut()
        .expect("tiles");
    tiles.reverse();
    tiles[0]["kind"] = json!("rising");
    tiles[1]["kind"] = json!("falling");
    let inks = reordered["tileRuns"]["inks"].as_array_mut().expect("inks");
    inks.reverse();
    assert_eq!(analyze(&puzzle(&reordered), DEFAULT_NODE_LIMIT), expected);
    assert_eq!(confirm(&reordered).answers(), 1);
}

#[test]
fn every_pair_of_clues_on_two_by_two_matches_the_count() {
    // Seven clues a line of two cells can carry, one of which cannot fit.
    let options = ["-", "", "1A", "1B", "2A", "1A 1B", "1A 1A"];
    let mut statuses = [0_usize; 3];
    for first in options {
        for second in options {
            for third in options {
                for fourth in options {
                    let mut document = tiled(2, 2, &[], &[first, second], &[third, fourth]);
                    // Two tiles keep every filling within reach.
                    let tiles = document["tileRuns"]["tiles"].as_array_mut().expect("tiles");
                    tiles.remove(0);
                    let counted = confirm(&document);
                    statuses[counted.answers().min(2)] += 1;
                    if [first, second, third, fourth].contains(&"1A 1B") {
                        confirm_every_filling(&document);
                    }
                }
            }
        }
    }
    // Every kind of outcome is well represented.
    assert!(statuses.iter().all(|&count| count > 100), "{statuses:?}");
}

#[test]
fn every_clue_on_a_line_of_three_matches_the_count_around_holes_and_fixed_cells() {
    let runs = ["1A", "2A", "3A", "1B", "2B", "3B"];
    let mut options = vec![String::from("-"), String::new()];
    options.extend(runs.iter().map(ToString::to_string));
    for first in runs {
        for second in runs {
            options.push(format!("{first} {second}"));
        }
    }
    options.push(String::from("1A 1B 1A"));
    options.push(String::from("1A 1A 1A"));
    let holes: [&[u8]; 4] = [&[], &[0], &[1], &[2]];
    let fixings = [
        json!([]),
        json!([[2, "."]]),
        json!([[0, "B"]]),
        json!([[1, "A"], [0, "."]]),
    ];
    for option in &options {
        for holes in holes {
            for fixed in &fixings {
                let cells = fixed.as_array().expect("a list");
                let on_hole = |cell: &Value| holes.iter().any(|&hole| cell[0] == hole);
                if cells.iter().any(on_hole) {
                    continue;
                }
                // Once along a row and once down a column.
                let mut row = tiled(3, 1, holes, &[option.as_str()], &["-", "-", "-"]);
                let mut column = tiled(1, 3, holes, &["-", "-", "-"], &[option.as_str()]);
                for document in [&mut row, &mut column] {
                    let tiles = document["tileRuns"]["tiles"].as_array_mut().expect("tiles");
                    tiles.remove(0);
                    document["tileRuns"]["fixed"] = fixed.clone();
                    confirm(document);
                    confirm_every_filling(document);
                }
                assert_eq!(
                    count(&row).answers(),
                    count(&column).answers(),
                    "{option:?}"
                );
            }
        }
    }
}

/// A small generator of repeatable numbers, so that a failure names a
/// puzzle that fails again.
struct Random(u64);

impl Random {
    fn below(&mut self, bound: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        usize::try_from(self.0 % u64::try_from(bound).expect("small")).expect("small")
    }
}

/// The clue that a line drawn this way satisfies.
fn clue_of(line: &[char]) -> String {
    let runs: Vec<String> = runs_of(line)
        .iter()
        .map(|(length, tile)| format!("{length}{tile}"))
        .collect();
    runs.join(" ")
}

/// A random puzzle around a hidden filling: most clues describe it, some
/// lines have none, and some clues and fixed values are made up, so that
/// puzzles with no, one, and several answers all come up.
fn random_puzzle(random: &mut Random) -> Value {
    let (width, height, tiles) = loop {
        let (width, height) = (random.below(4) + 1, random.below(4) + 1);
        let tiles = random.below(3) + 1;
        if (tiles + 1).pow(u32::try_from(width * height).expect("small")) <= 20_000 {
            break (width, height, tiles);
        }
    };
    let cells = width * height;
    let holes: Vec<usize> = (0..cells).filter(|_| random.below(7) == 0).collect();
    let holes = if holes.len() == cells {
        Vec::new()
    } else {
        holes
    };
    let values: Vec<char> = ['.', 'W', 'A', 'B'][..=tiles].to_vec();
    let hidden: Vec<char> = (0..cells)
        .map(|cell| {
            if holes.contains(&cell) {
                HOLE
            } else {
                values[random.below(values.len())]
            }
        })
        .collect();
    let made_up = |random: &mut Random| {
        let runs: Vec<String> = (0..random.below(3))
            .map(|_| format!("{}{}", random.below(2) + 1, values[random.below(tiles) + 1]))
            .collect();
        runs.join(" ")
    };
    let line = |random: &mut Random, cells: Vec<usize>| match random.below(10) {
        0..=2 => String::from("-"),
        3 => made_up(random),
        _ => clue_of(&cells.iter().map(|&cell| hidden[cell]).collect::<Vec<_>>()),
    };
    let rows: Vec<String> = (0..height)
        .map(|y| line(random, (0..width).map(|x| y * width + x).collect()))
        .collect();
    let columns: Vec<String> = (0..width)
        .map(|x| line(random, (0..height).map(|y| y * width + x).collect()))
        .collect();
    let fixed: Vec<Value> = (0..cells)
        .filter(|cell| !holes.contains(cell))
        .filter_map(|cell| match random.below(12) {
            0 => Some(json!([cell, hidden[cell].to_string()])),
            1 => Some(json!([
                cell,
                values[random.below(values.len())].to_string()
            ])),
            _ => None,
        })
        .collect();

    let small = |length: usize| u8::try_from(length).expect("small");
    let holes: Vec<u8> = holes.into_iter().map(small).collect();
    let rows: Vec<&str> = rows.iter().map(String::as_str).collect();
    let columns: Vec<&str> = columns.iter().map(String::as_str).collect();
    let mut document = tiled(small(width), small(height), &holes, &rows, &columns);
    let palette = document["tileRuns"]["tiles"].as_array_mut().expect("tiles");
    palette.truncate(tiles);
    document["tileRuns"]["fixed"] = json!(fixed);
    document
}

#[test]
fn random_puzzles_match_the_count() {
    let mut random = Random(0x9E37_79B9_7F4A_7C15);
    let mut statuses = [0_usize; 3];
    for _ in 0..600 {
        let document = random_puzzle(&mut random);
        let counted = confirm(&document);
        statuses[counted.answers().min(2)] += 1;
    }
    assert!(statuses.iter().all(|&count| count > 40), "{statuses:?}");
}

/// A two by two board whose tile clues leave `fillings` ways to fill it.
fn square(fillings: usize) -> Value {
    let (rows, columns): ([&str; 2], [&str; 2]) = match fillings {
        0 => (["1A", "1A"], ["2A", "1A"]),
        1 => (["1A 1B", "1B 1A"], ["-", "-"]),
        2 => (["1A", "1A"], ["1A", "1A"]),
        _ => panic!("no such square"),
    };
    let mut document = tiled(2, 2, &[], &rows, &columns);
    document["answerMode"] = json!("both");
    document
}

#[test]
fn tiles_and_borders_multiply_into_combined_answers() {
    // Regions of two cells divide the square in two ways, regions of four
    // in one way, and regions of three in none.
    for (fillings, size, divided) in [
        (1, 4, 1),
        (1, 2, 2),
        (2, 4, 1),
        (2, 2, 2),
        (0, 2, 2),
        (0, 4, 1),
        (1, 3, 0),
        (2, 3, 0),
        (0, 3, 0),
    ] {
        let mut document = square(fillings);
        document["rules"]["regionSize"] = json!(size);
        let counted = confirm(&document);
        assert_eq!(counted.fillings.len(), fillings, "{document}");
        assert_eq!(counted.divisions.len(), divided, "{document}");
        assert_eq!(counted.answers(), fillings * divided, "{document}");
    }

    // One filling drawn with two partitions is two answers that differ in
    // their borders alone, and the other way around.
    let mut by_borders = square(1);
    by_borders["rules"]["regionSize"] = json!(2);
    let analysis = analyze(&puzzle(&by_borders), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_eq!(analysis.solutions[0].tiles, analysis.solutions[1].tiles);
    assert_ne!(analysis.solutions[0].edges, analysis.solutions[1].edges);

    let mut by_tiles = square(2);
    by_tiles["rules"]["regionSize"] = json!(4);
    let analysis = analyze(&puzzle(&by_tiles), DEFAULT_NODE_LIMIT);
    assert_eq!(analysis.status, Status::Multiple);
    assert_ne!(analysis.solutions[0].tiles, analysis.solutions[1].tiles);
    assert_eq!(analysis.solutions[0].edges, analysis.solutions[1].edges);
}

#[test]
fn border_clues_stand_beside_tile_clues_without_reading_them() {
    // A T and its mirror on three by two, with areas, a difference and an
    // edge clue beside a full set of tile clues.
    let mut document = tiled(3, 2, &[], &["1W 1W", "1A 1B"], &["1W 1A", "1B", "1W"]);
    document["answerMode"] = json!("both");
    document["areas"] = json!([[0, 4]]);
    document["edges"] = json!([[1, 2, "border"]]);
    document["differences"] = json!([[2, 5, 0]]);
    let counted = confirm(&document);
    assert_eq!(counted.fillings.len(), 1);
    assert_eq!(counted.divisions.len(), 2);
    // The same border clues give the engine as many partitions without any
    // tiles.
    let mut plain = document.clone();
    plain["tileRuns"] = Value::Null;
    plain["answerMode"] = json!("borders");
    assert_eq!(common::settle(&plain).len(), counted.divisions.len());

    // A tile clue the board cannot hold leaves no answer, however the
    // borders are drawn, and so does a border rule nothing satisfies.
    document["tileRuns"]["rows"][0] = clue("3W 1W");
    assert_eq!(confirm(&document).answers(), 0);
}

#[test]
fn a_search_that_cannot_finish_is_inconclusive_and_never_a_guess() {
    // The swapped columns of the five by five leave two answers, and
    // settling that takes some choices.
    let mut columns = FIVE;
    columns.swap(0, 1);
    let document = five(&FIVE, &columns);
    let puzzle = puzzle(&document);
    let reference = Reference::new(&document);
    let counted = count(&document);
    assert_eq!(counted.answers(), 2);

    let mut finished_at = None;
    for limit in 1..200 {
        let analysis = analyze(&puzzle, limit);
        for answer in &analysis.solutions {
            assert!(counted.contains(&reference, answer), "limit {limit}");
        }
        match analysis.status {
            Status::Inconclusive => {
                assert!(
                    finished_at.is_none(),
                    "limit {limit} undid a finished search"
                );
                assert!(analysis.solutions.len() <= 1);
            }
            status => {
                assert_eq!(status, Status::Multiple, "limit {limit}");
                finished_at.get_or_insert(limit);
            }
        }
    }
    assert_eq!(analyze(&puzzle, 1).status, Status::Inconclusive);
    assert!(
        finished_at.is_some_and(|limit| limit > 1),
        "{finished_at:?}"
    );

    // The unique original is settled by a small budget, and by no smaller
    // one.
    let original = self::puzzle(&five(&FIVE, &FIVE));
    let enough = (1..2000)
        .find(|&limit| analyze(&original, limit).status == Status::Unique)
        .expect("a small budget settles a five by five");
    for limit in 1..enough {
        assert_eq!(
            analyze(&original, limit).status,
            Status::Inconclusive,
            "limit {limit}"
        );
    }
}

#[test]
fn clues_that_settle_everything_need_no_budget() {
    // A maximal line: eight runs on eight cells, which only touching runs
    // of different tiles can hold.
    let line = "1A 1B 1A 1B 1A 1B 1A 1B";
    let unclued_columns = ["-"; 8];
    let maximal = tiled(8, 1, &[], &[line], &unclued_columns);
    let analysis = analyze(&puzzle(&maximal), 1);
    assert_eq!(analysis.status, Status::Unique);
    let drawing: String = analysis.solutions[0]
        .tiles
        .iter()
        .map(|(_, tile)| tile.symbol())
        .collect();
    assert_eq!(drawing, "ABABABAB");

    // The same tile eight times cannot fit, since its runs need gaps.
    let crowded = tiled(8, 1, &[], &["1A 1A 1A 1A 1A 1A 1A 1A"], &unclued_columns);
    assert_eq!(analyze(&puzzle(&crowded), 1).status, Status::None);
    // Neither can a run longer than its line, or one a hole cuts.
    let long = tiled(3, 1, &[], &["8A"], &["-", "-", "-"]);
    assert_eq!(analyze(&puzzle(&long), 1).status, Status::None);

    // Rows and columns that disagree about how many cells hold a tile are
    // contradictory whatever the budget.
    let rows = ["2A 2B"; 8];
    let mut columns = ["-"; 8].map(String::from);
    columns[..4].fill(String::from("8A"));
    columns[4..].fill(String::from("7B"));
    let columns = columns.each_ref().map(String::as_str);
    let uneven = tiled(8, 8, &[], &rows, &columns);
    assert_eq!(analyze(&puzzle(&uneven), 1).status, Status::None);
}

/// A palette of all 26 tiles over all 8 inks.
fn full_palette(document: &mut Value) {
    let inks: Vec<Value> = (1..=8)
        .map(|id| json!({"id": id, "color": format!("#0{id}0{id}0{id}")}))
        .collect();
    let tiles: Vec<Value> = ('A'..='Z')
        .zip((1..=8).cycle())
        .map(|(id, ink)| match ink % 3 {
            0 => json!({"id": id.to_string(), "kind": "solid", "ink": ink}),
            1 => json!({"id": id.to_string(), "kind": "rising", "top": ink, "bottom": ink % 8 + 1}),
            _ => {
                json!({"id": id.to_string(), "kind": "falling", "top": ink, "bottom": ink % 8 + 1})
            }
        })
        .collect();
    document["tileRuns"]["inks"] = json!(inks);
    document["tileRuns"]["tiles"] = json!(tiles);
}

#[test]
fn the_largest_board_and_palette_are_searched_by_clue_and_not_by_value() {
    // Every row lists eight different tiles, which fills the board in one
    // way out of 27 to the power of 64.
    let row = "1A 1B 1C 1D 1E 1F 1G 1H";
    let mut filled = tiled(8, 8, &[], &[row; 8], &["-"; 8]);
    full_palette(&mut filled);
    let analysis = analyze(&puzzle(&filled), 1);
    assert_eq!(analysis.status, Status::Unique);
    assert!(analysis.solutions[0].tiles.iter().all(|&(cell, tile)| {
        Some(tile) == ('A'..='H').nth(usize::from(cell % 8)).map(TileValue::Tile)
    }));

    // With no clue at all, two of the fillings are found at once.
    let mut open = unclued(8, 8, &[]);
    full_palette(&mut open);
    assert_eq!(analyze(&puzzle(&open), 1).status, Status::Multiple);

    // Columns that hold one tile each agree with the rows, and reversing
    // the rows against them does not.
    let letters = ["8A", "8B", "8C", "8D", "8E", "8F", "8G", "8H"];
    let mut crossed = tiled(8, 8, &[], &[row; 8], &letters);
    full_palette(&mut crossed);
    assert_eq!(analyze(&puzzle(&crossed), 1).status, Status::Unique);
    let mut reversed = letters;
    reversed.reverse();
    let mut clashing = tiled(8, 8, &[], &[row; 8], &reversed);
    full_palette(&mut clashing);
    assert_eq!(
        analyze(&puzzle(&clashing), DEFAULT_NODE_LIMIT).status,
        Status::None
    );

    // A loose puzzle on the largest board still ends within the default
    // budget, one way or the other, and never with a wrong answer.
    let loose = tiled(8, 8, &[], &["2A 1B 2A"; 8], &["1A 1B 2A 1A"; 8]);
    let puzzle = puzzle(&loose);
    let analysis = solve(&puzzle, DEFAULT_NODE_LIMIT);
    for answer in &analysis.solutions {
        assert_eq!(check(&puzzle, answer), Ok(()));
    }
}

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

#[test]
fn a_host_gets_tile_answers_in_the_agreed_format() {
    let document = tiled(3, 2, &[4], &["1W 1W", "1A 1B"], &["1W 1A", "-", "1W 1B"]);
    let response = request(&json!({"op": "solve", "puzzle": document}));
    let tiles = json!([[0, "W"], [1, "."], [2, "W"], [3, "A"], [5, "B"]]);
    assert_eq!(
        response,
        json!({"status": "unique", "solutions": [{"colors": [], "edges": [], "tiles": tiles}]})
    );
    let answer = response["solutions"][0].clone();
    let verdict = request(&json!({"op": "check", "puzzle": document, "answer": answer}));
    assert_eq!(verdict, json!({"status": "valid"}));

    // With borders, the edges are listed as for any other puzzle.
    let mut both = document.clone();
    both["answerMode"] = json!("both");
    both["rules"]["regionSize"] = json!(5);
    let response = request(&json!({"op": "solve", "puzzle": both}));
    assert_eq!(response["status"], "unique");
    assert_eq!(response["solutions"][0]["tiles"], tiles);
    assert_eq!(response["solutions"][0]["colors"], json!([]));
    assert_eq!(
        response["solutions"][0]["edges"].as_array().map(Vec::len),
        Some(4)
    );

    // An answer of a puzzle without tiles has no such field at all.
    let mut plain = document.clone();
    plain["tileRuns"] = Value::Null;
    let response = request(&json!({"op": "solve", "puzzle": plain, "limit": 5}));
    assert_eq!(response["status"], "multiple");
    assert!(
        response["solutions"][0].get("tiles").is_none(),
        "{response}"
    );
}

/// The explanation the checker gives for a board drawn row by row.
fn verdict(document: &Value, rows: &[&str]) -> String {
    let puzzle = puzzle(document);
    let board: Vec<char> = drawn(rows);
    check(&puzzle, &answer_of(&puzzle, &board, 0)).expect_err("the board is wrong")
}

#[test]
fn a_wrong_answer_names_its_line_with_the_runs_found_and_the_runs_required() {
    let mut example = tiled(3, 2, &[], &["1W 1W", "1A 1B"], &["1W 1A", "1B", "1W"]);
    assert_eq!(
        verdict(&example, &["WW.", "AB."]),
        "Row 1 has runs of 2W. The clue calls for 1W, 1W."
    );
    assert_eq!(
        verdict(&example, &["W.W", "BA."]),
        "Row 2 has runs of 1B, 1A. The clue calls for 1A, 1B."
    );
    assert_eq!(
        verdict(&example, &["W.W", "A.B"]),
        "Column B has no tiles. The clue calls for 1B."
    );
    assert_eq!(
        verdict(&example, &["W.W", ".AB"]),
        "Column A has runs of 1W. The clue calls for 1W, 1A."
    );
    // A tile that looks like another is still another tile.
    assert_eq!(
        verdict(&example, &["W.W", "AA."]),
        "Row 2 has runs of 2A. The clue calls for 1A, 1B."
    );

    example["tileRuns"]["rows"][0] = clue("");
    assert_eq!(
        verdict(&example, &["W.W", "AB."]),
        "Row 1 has runs of 1W, 1W. The clue calls for no tiles."
    );

    // Fixed values come before the lines.
    example["tileRuns"]["fixed"] = json!([[4, "B"], [1, "."]]);
    assert_eq!(
        verdict(&example, &[".W.", "AB."]),
        "B1 must be background, as the puzzle gives it."
    );
    assert_eq!(
        verdict(&example, &["...", "A.B"]),
        "B2 must be tile B, as the puzzle gives it."
    );

    // A hole breaks a run without being background.
    let cut = tiled(3, 1, &[1], &["2A"], &["-", "-", "-"]);
    assert_eq!(
        verdict(&cut, &["A A"]),
        "Row 1 has runs of 1A, 1A. The clue calls for 2A."
    );
}

#[test]
fn the_checker_refuses_answers_of_the_wrong_kind() {
    let document = tiled(2, 1, &[], &["1A"], &["-", "-"]);
    let puzzle = puzzle(&document);
    let tiles = |values: &[(CellId, char)]| -> Vec<(CellId, TileValue)> {
        let values = values.iter();
        values
            .map(|&(cell, tile)| match tile {
                '.' => (cell, TileValue::Background),
                tile => (cell, TileValue::Tile(tile)),
            })
            .collect()
    };
    let answer = |values: &[(CellId, char)]| Answer {
        tiles: tiles(values),
        ..Answer::default()
    };
    assert_eq!(check(&puzzle, &answer(&[(0, 'A'), (1, '.')])), Ok(()));
    assert_eq!(check(&puzzle, &answer(&[(1, '.'), (0, 'A')])), Ok(()));
    let problem = |answer: &Answer| check(&puzzle, answer).expect_err("the answer is wrong");
    assert_eq!(
        problem(&answer(&[(0, 'A')])),
        "cell 1 has neither a tile nor background"
    );
    assert_eq!(
        problem(&Answer::default()),
        "cell 0 has neither a tile nor background"
    );
    assert_eq!(
        problem(&answer(&[(0, 'A'), (0, '.'), (1, '.')])),
        "cell 0 has more than one value"
    );
    assert_eq!(
        problem(&answer(&[(0, 'A'), (2, '.')])),
        "cell 2 is not a cell of this puzzle"
    );
    assert_eq!(
        problem(&answer(&[(0, 'Z'), (1, '.')])),
        "cell 0 has tile 'Z', which is not in this puzzle's palette"
    );
    assert_eq!(
        problem(&answer(&[(0, 'a'), (1, '.')])),
        "cell 0 has tile 'a', which is not in this puzzle's palette"
    );
    let mut colored = answer(&[(0, 'A'), (1, '.')]);
    colored.colors = vec![(0, puzzle_engine::Color::Blue)];
    assert_eq!(
        problem(&colored),
        "cell 0 is colored, but this puzzle's cells take tiles"
    );
    let mut edged = answer(&[(0, 'A'), (1, '.')]);
    edged.edges = vec![(0, 1, EdgeState::Open)];
    assert_eq!(
        problem(&edged),
        "the edge between cells 0 and 1 has a state, but this puzzle's answers have no borders"
    );

    // A puzzle that keeps the two colors takes no tiles.
    let mut plain = document.clone();
    plain["tileRuns"] = Value::Null;
    let plain = self::puzzle(&plain);
    let mut mixed = common::answer_of(&plain, 0, 0);
    assert_eq!(check(&plain, &mixed), Ok(()));
    mixed.tiles = tiles(&[(0, 'A')]);
    assert_eq!(
        check(&plain, &mixed),
        Err(String::from(
            "cell 0 has a tile value, but this puzzle's answers have no tiles"
        ))
    );
}

/// The error for an answer document to the two-cell puzzle with a hole
/// between, or nothing when it decodes.
fn answer_error(document: &Value, answer: &Value) -> Option<String> {
    let puzzle = puzzle(document);
    let decoded = Answer::from_value(answer, &puzzle);
    let response = request(&json!({"op": "check", "puzzle": document, "answer": answer}));
    match decoded {
        Ok(decoded) => {
            assert_ne!(response["status"], "error", "{response}");
            assert_eq!(
                decoded.to_value(),
                *answer,
                "an answer is written as it is read"
            );
            None
        }
        Err(error) => {
            assert_eq!(
                response,
                json!({"status": "error", "message": error.to_string()})
            );
            Some(error.to_string())
        }
    }
}

#[test]
fn answer_documents_list_a_value_for_every_cell_in_order_and_nothing_else() {
    let document = tiled(3, 1, &[1], &["1A 1W"], &["-", "-", "-"]);
    let error = |answer: Value| answer_error(&document, &answer);
    let some = |text: &str| Some(String::from(text));
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A"], [2, "W"]]})),
        None
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "."], [2, "."]]})),
        None
    );
    assert_eq!(
        error(json!({"colors": [], "edges": []})),
        some("answer: missing field \"tiles\"")
    );
    assert_eq!(
        error(json!({"edges": [], "tiles": [[0, "A"], [2, "W"]]})),
        some("answer: missing field \"colors\"")
    );
    assert_eq!(
        error(json!({"colors": [], "tiles": [[0, "A"], [2, "W"]]})),
        some("answer: missing field \"edges\"")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A"], [2, "W"]], "marks": []})),
        some("answer: unknown field \"marks\"")
    );
    assert_eq!(
        error(json!({"colors": [[0, "blue"]], "edges": [], "tiles": [[0, "A"], [2, "W"]]})),
        some("answer.colors: expected no colors because the puzzle's cells take tiles, found 1")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A"]]})),
        some("answer.tiles: cell 2 is missing; an answer gives every cell a tile or background")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": []})),
        some("answer.tiles: cell 0 is missing; an answer gives every cell a tile or background")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[2, "W"], [0, "A"]]})),
        some("answer.tiles[1]: list each cell once in ascending order; cell 0 follows cell 2")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A"], [0, "A"], [2, "W"]]})),
        some("answer.tiles[1]: list each cell once in ascending order; cell 0 follows cell 0")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A"], [1, "."], [2, "W"]]})),
        some("answer.tiles[1][0]: cell 1 is a hole")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A"], [3, "W"]]})),
        some("answer.tiles[1][0]: cell 3 is outside the 3x1 grid, whose cell IDs run from 0 to 2")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "Z"], [2, "W"]]})),
        some("answer.tiles[0][1]: the palette has no tile Z")
    );
    for (value, found) in [
        (json!("a"), "\"a\""),
        (json!(""), "\"\""),
        (json!("AW"), "\"AW\""),
        (json!(" "), "\" \""),
        (json!("É"), "\"É\""),
    ] {
        assert_eq!(
            error(json!({"colors": [], "edges": [], "tiles": [[0, value], [2, "W"]]})),
            Some(format!(
                "answer.tiles[0][1]: expected a tile ID, one uppercase letter from A to Z, found \
                 {found}"
            ))
        );
    }
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, 1], [2, "W"]]})),
        some("answer.tiles[0][1]: expected a string, found a number")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": [[0, "A", "W"], [2, "W"]]})),
        some("answer.tiles[0]: expected an array of 2 items, found 3")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [], "tiles": {"0": "A"}})),
        some("answer.tiles: expected an array, found an object")
    );
    assert_eq!(
        error(json!({"colors": [], "edges": [[0, 1, "open"]], "tiles": [[0, "A"], [2, "W"]]})),
        some(
            "answer.edges: expected no edges because the puzzle's answerMode is \"colors\", found 1"
        )
    );
}

#[test]
fn answers_to_other_puzzles_have_no_tiles_field() {
    // Any other puzzle's answers have no such field, not even an empty one.
    let mut plain = tiled(3, 1, &[1], &["1A 1W"], &["-", "-", "-"]);
    plain["tileRuns"] = Value::Null;
    let colors = json!([[0, "blue"], [2, "blue"]]);
    assert_eq!(
        answer_error(&plain, &json!({"colors": colors, "edges": []})),
        None
    );
    assert_eq!(
        answer_error(&plain, &json!({"colors": colors, "edges": [], "tiles": []})),
        Some(String::from("answer: unknown field \"tiles\""))
    );
}

/// The error for the three by two example with one value changed, or
/// nothing when it still decodes.
fn changed_error(pointer: &str, value: Value) -> Option<String> {
    let mut document = tiled(3, 2, &[4], &["1W 1W", "1A 1B"], &["1W 1A", "-", ""]);
    *document
        .pointer_mut(pointer)
        .expect("the pointer names a value") = value;
    let decoded = Puzzle::from_value(&document);
    let response = request(&json!({"op": "solve", "puzzle": document}));
    match decoded {
        Ok(_) => {
            assert_ne!(response["status"], "error", "{response}");
            None
        }
        Err(error) => {
            assert_eq!(
                response,
                json!({"status": "error", "message": error.to_string()})
            );
            Some(error.to_string())
        }
    }
}

/// Confirms that the example with one value changed is refused with this
/// explanation.
fn refused(pointer: &str, value: Value, expected: &str) {
    let shown = value.to_string();
    assert_eq!(
        changed_error(pointer, value).as_deref(),
        Some(expected),
        "{pointer} = {shown}"
    );
}

#[test]
fn the_decoder_reads_the_whole_palette_and_its_clues() {
    let document = tiled(3, 2, &[4], &["1W 1W", "1A 1B"], &["1W 1A", "-", ""]);
    let puzzle = puzzle(&document);
    let tile_runs = puzzle.tile_runs().expect("the puzzle has tile runs");
    assert_eq!(tile_runs.background(), "#161820");
    let inks: Vec<_> = tile_runs
        .inks()
        .iter()
        .map(|ink| (ink.id(), ink.color()))
        .collect();
    assert_eq!(inks, [(1, "#ffffff"), (2, "#187ea8"), (3, "#ffb54d")]);
    let tiles: Vec<_> = tile_runs
        .tiles()
        .iter()
        .map(|tile| (tile.id(), tile.kind()))
        .collect();
    assert_eq!(
        tiles,
        [
            ('W', TileKind::Solid { ink: 1 }),
            ('A', TileKind::Rising { top: 2, bottom: 3 }),
            ('B', TileKind::Falling { top: 2, bottom: 3 }),
        ]
    );
    assert!(tile_runs.has_tile('A') && !tile_runs.has_tile('C'));
    assert_eq!(tile_runs.row(0), Some(&[(1, 'W'), (1, 'W')][..]));
    assert_eq!(tile_runs.row(1), Some(&[(1, 'A'), (1, 'B')][..]));
    assert_eq!(tile_runs.row(2), None);
    assert_eq!(tile_runs.column(0), Some(&[(1, 'W'), (1, 'A')][..]));
    assert_eq!(tile_runs.column(1), None);
    assert_eq!(tile_runs.column(2), Some(&[] as &[(u8, char)]));
    assert_eq!(tile_runs.column(3), None);
    assert_eq!(tile_runs.fixed(), []);
    assert_eq!(puzzle.answer_mode(), AnswerMode::Colors);
    assert!(puzzle.color_clues().is_empty() && puzzle.rules().runs.is_none());

    // Fixed values may come in any order and are kept by cell.
    let mut fixed = document.clone();
    fixed["tileRuns"]["fixed"] = json!([[5, "."], [0, "W"]]);
    let fixed = self::puzzle(&fixed);
    assert_eq!(
        fixed.tile_runs().expect("tile runs").fixed(),
        [(0, TileValue::Tile('W')), (5, TileValue::Background)]
    );

    // A puzzle that keeps the two colors has none.
    let mut plain = document.clone();
    plain["tileRuns"] = Value::Null;
    assert!(self::puzzle(&plain).tile_runs().is_none());
}

#[test]
fn documents_at_the_edges_of_the_format_decode() {
    let accepted = |pointer: &str, value: Value| {
        assert_eq!(
            changed_error(pointer, value.clone()),
            None,
            "{pointer} = {value}"
        );
    };
    accepted("/tileRuns/background", json!("#ABCDEF"));
    accepted("/tileRuns/background", json!("#abcdef"));
    accepted("/tileRuns/background", json!("#09aFfA"));
    accepted("/tileRuns/tiles/0/ink", json!(3.0));
    // Two inks may look the same, and an ink no tile uses is allowed.
    accepted("/tileRuns/inks/1/color", json!("#ffffff"));

    accepted("/tileRuns/tiles/1/kind", json!("falling"));
    accepted("/tileRuns/tiles/2/top", json!(1));
    // Clues that cannot fit their line are still clues.
    accepted("/tileRuns/rows/0", clue("8W 8A 8B 8W 8A 8B 8W 8A"));
    accepted("/tileRuns/columns/1", clue("1A 1A 1A"));
    accepted("/tileRuns/rows", json!([null, null]));
    accepted("/tileRuns/fixed", json!([[0, "."], [5, "B"], [1, "W"]]));
    // A fixed value may contradict a clue.
    accepted("/tileRuns/fixed", json!([[0, "A"]]));
    accepted("/answerMode", json!("both"));
    accepted("/title", json!("Tiles"));

    let mut full = unclued(8, 8, &[]);
    full_palette(&mut full);
    assert_eq!(
        puzzle(&full).tile_runs().map(|runs| runs.tiles().len()),
        Some(26)
    );

    // Border clues and rules stay beside the tiles.
    let mut both = tiled(3, 2, &[], &["-", "-"], &["-", "-", "-"]);
    both["answerMode"] = json!("both");
    both["edges"] = json!([[0, 1, "open"]]);
    both["areas"] = json!([[0, 3]]);
    both["differences"] = json!([[2, 5, 0]]);
    both["shapes"] =
        json!([[5, {"cells": [[0, 0], [1, 0], [2, 0]], "transformations": "rotations"}]]);
    both["rules"]["regionSize"] = json!(3);
    both["rules"]["regionShape"] =
        json!({"cells": [[0, 0], [0, 1], [0, 2]], "transformations": "rotations"});
    let both = puzzle(&both);
    assert_eq!(both.edge_clues().len() + both.area_clues().len(), 2);
}

#[test]
fn malformed_tile_runs_are_refused_where_they_go_wrong() {
    refused(
        "/tileRuns",
        json!(5),
        "puzzle.tileRuns: expected an object, found a number",
    );
    refused(
        "/tileRuns",
        json!([]),
        "puzzle.tileRuns: expected an object, found an array",
    );
    refused(
        "/tileRuns",
        json!({}),
        "puzzle.tileRuns: missing field \"background\"",
    );
    let mut extra = palette();
    extra["rows"] = json!([null, null]);
    extra["columns"] = json!([null, null, null]);
    for name in ["background", "inks", "tiles", "fixed", "rows", "columns"] {
        let mut without = extra.clone();
        without.as_object_mut().expect("an object").remove(name);
        refused(
            "/tileRuns",
            without,
            &format!("puzzle.tileRuns: missing field {name:?}"),
        );
    }
    extra["ink"] = json!("blue");
    refused("/tileRuns", extra, "puzzle.tileRuns: unknown field \"ink\"");

    // Colors: a # and exactly six hex digits.
    for color in [
        "#12345", "#1234567", "123456", "#12345g", "#12 456", "ffffff#", "#ｆｆ", "", "red", "#fff",
    ] {
        refused(
            "/tileRuns/background",
            json!(color),
            &format!(
                "puzzle.tileRuns.background: expected a color written as # and six hex digits, \
                 found {color:?}"
            ),
        );
    }
    refused(
        "/tileRuns/background",
        json!(0),
        "puzzle.tileRuns.background: expected a string, found a number",
    );
    refused(
        "/tileRuns/inks/2/color",
        json!("#+12345"),
        "puzzle.tileRuns.inks[2].color: expected a color written as # and six hex digits, found \
         \"#+12345\"",
    );
}

#[test]
fn malformed_inks_are_refused_where_they_go_wrong() {
    // Inks: IDs 1 to 8, each once, at least one.
    refused(
        "/tileRuns/inks",
        json!([]),
        "puzzle.tileRuns.inks: a palette needs at least one ink",
    );
    refused(
        "/tileRuns/inks",
        json!({}),
        "puzzle.tileRuns.inks: expected an array, found an object",
    );
    for id in [json!(0), json!(9), json!(-1), json!(1.5)] {
        refused(
            "/tileRuns/inks/0/id",
            id.clone(),
            &format!("puzzle.tileRuns.inks[0].id: expected a whole number from 1 to 8, found {id}"),
        );
    }
    refused(
        "/tileRuns/inks/0/id",
        json!("1"),
        "puzzle.tileRuns.inks[0].id: expected a whole number, found a string",
    );
    refused(
        "/tileRuns/inks/1/id",
        json!(1),
        "puzzle.tileRuns.inks[1].id: ink 1 is listed more than once",
    );
    refused(
        "/tileRuns/inks/0",
        json!({"id": 1, "color": "#ffffff", "name": "white"}),
        "puzzle.tileRuns.inks[0]: unknown field \"name\"",
    );
    refused(
        "/tileRuns/inks/0",
        json!({"id": 1}),
        "puzzle.tileRuns.inks[0]: missing field \"color\"",
    );
    refused(
        "/tileRuns/inks/0",
        json!([1, "#ffffff"]),
        "puzzle.tileRuns.inks[0]: expected an object, found an array",
    );
    // Removing an ink a tile uses leaves a malformed reference.
    refused(
        "/tileRuns/inks/2/id",
        json!(4),
        "puzzle.tileRuns.tiles[1].bottom: the palette has no ink 3",
    );
}

#[test]
fn malformed_tiles_and_references_are_refused_where_they_go_wrong() {
    refused(
        "/tileRuns/tiles",
        json!([]),
        "puzzle.tileRuns.tiles: a palette needs at least one tile",
    );
    for id in ["a", "AB", "", ".", "1", "É", "Ａ"] {
        refused(
            "/tileRuns/tiles/2/id",
            json!(id),
            &format!(
                "puzzle.tileRuns.tiles[2].id: expected a tile ID, one uppercase letter from A to \
                 Z, found {id:?}"
            ),
        );
    }
    refused(
        "/tileRuns/tiles/2/id",
        json!(2),
        "puzzle.tileRuns.tiles[2].id: expected a string, found a number",
    );
    refused(
        "/tileRuns/tiles/2/id",
        json!("W"),
        "puzzle.tileRuns.tiles[2].id: tile W is listed more than once",
    );
    refused(
        "/tileRuns/tiles/0/kind",
        json!("striped"),
        "puzzle.tileRuns.tiles[0].kind: expected \"solid\", \"rising\", or \"falling\", found \
         \"striped\"",
    );
    refused(
        "/tileRuns/tiles/0/kind",
        json!("rising"),
        "puzzle.tileRuns.tiles[0]: unknown field \"ink\"",
    );
    refused(
        "/tileRuns/tiles/1/kind",
        json!("solid"),
        "puzzle.tileRuns.tiles[1]: unknown field \"bottom\"",
    );
    refused(
        "/tileRuns/tiles/0",
        json!({"id": "W", "kind": "solid"}),
        "puzzle.tileRuns.tiles[0]: missing field \"ink\"",
    );
    refused(
        "/tileRuns/tiles/0",
        json!({"id": "W", "ink": 1}),
        "puzzle.tileRuns.tiles[0]: missing field \"kind\"",
    );
    refused(
        "/tileRuns/tiles/0",
        json!({"kind": "solid", "ink": 1}),
        "puzzle.tileRuns.tiles[0]: missing field \"id\"",
    );
    refused(
        "/tileRuns/tiles/1",
        json!({"id": "A", "kind": "rising", "top": 2}),
        "puzzle.tileRuns.tiles[1]: missing field \"bottom\"",
    );
    refused(
        "/tileRuns/tiles/0/ink",
        json!(7),
        "puzzle.tileRuns.tiles[0].ink: the palette has no ink 7",
    );
    refused(
        "/tileRuns/tiles/0/ink",
        json!(9),
        "puzzle.tileRuns.tiles[0].ink: expected a whole number from 1 to 8, found 9",
    );
    refused(
        "/tileRuns/tiles/1/top",
        json!(3),
        "puzzle.tileRuns.tiles[1]: a split tile needs two different inks, not ink 3 twice",
    );
    refused(
        "/tileRuns/tiles/0",
        json!({"id": "W", "kind": "solid", "ink": 1, "name": "white"}),
        "puzzle.tileRuns.tiles[0]: unknown field \"name\"",
    );
}

#[test]
fn malformed_fixed_values_are_refused_where_they_go_wrong() {
    // Fixed values: distinct active cells, each a tile of the palette or a
    // dot.
    refused(
        "/tileRuns/fixed",
        json!([[4, "W"]]),
        "puzzle.tileRuns.fixed[0][0]: cell 4 is a hole",
    );
    refused(
        "/tileRuns/fixed",
        json!([[6, "W"]]),
        "puzzle.tileRuns.fixed[0][0]: cell 6 is outside the 3x2 grid, whose cell IDs run from 0 \
         to 5",
    );
    refused(
        "/tileRuns/fixed",
        json!([[0, "W"], [0, "W"]]),
        "puzzle.tileRuns.fixed[1]: cell 0 already has a fixed value",
    );
    refused(
        "/tileRuns/fixed",
        json!([[0, "Z"]]),
        "puzzle.tileRuns.fixed[0][1]: the palette has no tile Z",
    );
    refused(
        "/tileRuns/fixed",
        json!([[0, ".."]]),
        "puzzle.tileRuns.fixed[0][1]: expected a tile ID, one uppercase letter from A to Z, \
         found \"..\"",
    );
    refused(
        "/tileRuns/fixed",
        json!([[0, null]]),
        "puzzle.tileRuns.fixed[0][1]: expected a string, found null",
    );
    refused(
        "/tileRuns/fixed",
        json!([[0]]),
        "puzzle.tileRuns.fixed[0]: expected an array of 2 items, found 1",
    );
    refused(
        "/tileRuns/fixed",
        Value::Null,
        "puzzle.tileRuns.fixed: expected an array, found null",
    );
}

#[test]
fn malformed_tile_clues_are_refused_where_they_go_wrong() {
    // Lines: one clue each, at most eight runs of one to eight cells of a
    // tile the palette has.
    refused(
        "/tileRuns/rows",
        json!([null]),
        "puzzle.tileRuns.rows: expected one clue for each row of the 3x2 grid, 2 in all, found 1",
    );
    refused(
        "/tileRuns/columns",
        json!([null, null, null, null]),
        "puzzle.tileRuns.columns: expected one clue for each column of the 3x2 grid, 3 in all, \
         found 4",
    );
    refused(
        "/tileRuns/rows/0",
        json!("1W"),
        "puzzle.tileRuns.rows[0]: expected null or an array of [length, tile] runs, found a \
         string",
    );
    refused(
        "/tileRuns/rows/0",
        clue("1W 1A 1W 1A 1W 1A 1W 1A 1W"),
        "puzzle.tileRuns.rows[0]: a clue lists at most 8 runs, found 9",
    );
    for length in [json!(0), json!(9), json!(2.5)] {
        refused(
            "/tileRuns/columns/2",
            json!([[length, "W"]]),
            &format!(
                "puzzle.tileRuns.columns[2][0][0]: expected a whole number from 1 to 8, found \
                 {length}"
            ),
        );
    }
    refused(
        "/tileRuns/rows/1/1/1",
        json!("."),
        "puzzle.tileRuns.rows[1][1][1]: a run names a tile; background has no runs",
    );
    refused(
        "/tileRuns/rows/1/1/1",
        json!("C"),
        "puzzle.tileRuns.rows[1][1][1]: the palette has no tile C",
    );
    refused(
        "/tileRuns/rows/1/1/1",
        json!("b"),
        "puzzle.tileRuns.rows[1][1][1]: expected a tile ID, one uppercase letter from A to Z, \
         found \"b\"",
    );
    refused(
        "/tileRuns/rows/1/1",
        json!([1]),
        "puzzle.tileRuns.rows[1][1]: expected an array of 2 items, found 1",
    );
    refused(
        "/tileRuns/rows/1/1",
        json!(1),
        "puzzle.tileRuns.rows[1][1]: expected an array, found a number",
    );
    // Removing a tile a clue uses leaves a malformed reference.
    refused(
        "/tileRuns/tiles/2/id",
        json!("C"),
        "puzzle.tileRuns.rows[1][1][1]: the palette has no tile B",
    );
}

#[test]
fn tile_runs_replace_the_two_color_layer_and_need_cells_to_fill() {
    refused(
        "/colors",
        json!([[0, "blue"]]),
        "puzzle.colors: expected no color clues because tileRuns replaces the two colors, found 1",
    );
    refused(
        "/relations",
        json!([[0, 1, "same"]]),
        "puzzle.relations: expected no relations because tileRuns replaces the two colors, found 1",
    );
    refused(
        "/counts",
        json!([{"color": "blue", "count": 1, "target": {"kind": "row", "index": 0}, "display": "start"}]),
        "puzzle.counts: expected no count clues because tileRuns replaces the two colors, found 1",
    );
    refused(
        "/chains",
        json!([{"cells": [0, 1], "steps": ["same"], "join": "all", "negate": false, "display": "solid"}]),
        "puzzle.chains: expected no path conditions because tileRuns replaces the two colors, \
         found 1",
    );
    refused(
        "/rules/alternate",
        json!(true),
        "puzzle.rules.alternate: expected false because tileRuns replaces the two colors, found \
         true",
    );
    refused(
        "/rules/runs",
        json!({"ink": "blue", "rows": [null, null], "columns": [null, null, null]}),
        "puzzle.rules.runs: expected null because tileRuns replaces the two colors, found run \
         clues",
    );
    refused(
        "/answerMode",
        json!("borders"),
        "puzzle.tileRuns: expected null because answerMode is \"borders\", found tile runs",
    );
    // Border clues need borders, with tiles as without.
    refused(
        "/edges",
        json!([[0, 1, "open"]]),
        "puzzle.edges: expected no edge clues because answerMode is \"colors\", found 1",
    );
}

#[test]
fn the_version_decides_whether_a_puzzle_has_tile_runs() {
    refused("/version", json!(9), "puzzle: unknown field \"tileRuns\"");
    refused("/version", json!(1), "puzzle: unknown field \"answerMode\"");
    // Versions 11 to 13 are digit puzzles, documents of their own that a
    // request reads with their own decoder, and version 14 is this document
    // on a larger board, so the next unknown version stands in.
    refused(
        "/version",
        json!(15),
        "puzzle.version: unsupported puzzle version 15; this engine reads versions 1 to 10 and \
         14 for colors and regions and 11 to 13 for digits",
    );
    for version in [11, 12] {
        let mut digits = tiled(3, 2, &[4], &["1W 1W", "1A 1B"], &["1W 1A", "-", ""]);
        digits["version"] = json!(version);
        assert_eq!(
            Puzzle::from_value(&digits)
                .expect_err("a later version")
                .to_string(),
            "puzzle.version: expected a color or region puzzle, found a digit puzzle"
        );
        assert_eq!(
            request(&json!({"op": "solve", "puzzle": digits}))["status"],
            "error"
        );
    }

    // Version 10 requires the field, as null when the puzzle keeps the two
    // colors, and no earlier version can have it, null or not.
    let mut document = tiled(3, 2, &[], &["-", "-"], &["-", "-", "-"]);
    document
        .as_object_mut()
        .expect("an object")
        .remove("tileRuns");
    let error = Puzzle::from_value(&document).expect_err("the field is required");
    assert_eq!(error.to_string(), "puzzle: missing field \"tileRuns\"");
    for version in 1..=9 {
        let mut older = older(version);
        assert!(Puzzle::from_value(&older).is_ok(), "version {version}");
        older["tileRuns"] = Value::Null;
        let error = Puzzle::from_value(&older).expect_err("the field is unknown");
        assert_eq!(error.to_string(), "puzzle: unknown field \"tileRuns\"");
    }
}

/// A two-color puzzle with a relation and a fixed color, written as the
/// given version writes it.
fn older(version: u64) -> Value {
    let mut document = json!({
        "version": version,
        "title": "",
        "width": 3,
        "height": 1,
        "holes": [],
        "colors": [[0, "blue"]],
        "edges": [],
        "rules": {"alternate": false, "regionSize": null}
    });
    if version >= 2 {
        document["answerMode"] = json!("colors");
        document["relations"] = json!([[0, 1, "different"]]);
    } else {
        document["rules"]["alternate"] = json!(true);
    }
    if version >= 3 {
        document["rules"]["regionShape"] = Value::Null;
    }
    if version >= 4 {
        document["rules"]["runs"] =
            json!({"ink": "yellow", "rows": [[1]], "columns": [null, null, null]});
    }
    for (name, first) in [
        ("areas", 5),
        ("differences", 6),
        ("shapes", 7),
        ("counts", 8),
        ("chains", 9),
    ] {
        if version >= first {
            document[name] = json!([]);
        }
    }
    if version >= 10 {
        document["tileRuns"] = Value::Null;
    }
    document
}

#[test]
fn older_puzzles_keep_their_answers_and_their_answer_format() {
    // The same two-color puzzle in every version from 2 on has the same
    // analysis, with and without the new field, and its answers never gain
    // a tiles list.
    let expected = analyze(&puzzle(&older(2)), DEFAULT_NODE_LIMIT);
    assert_ne!(expected.status, Status::Inconclusive);
    for version in 2..=10 {
        let document = older(version);
        let puzzle = puzzle(&document);
        assert!(puzzle.tile_runs().is_none());
        let analysis = analyze(&puzzle, DEFAULT_NODE_LIMIT);
        if version >= 4 {
            assert_eq!(analysis.status, Status::Unique, "version {version}");
        } else {
            assert_eq!(analysis, expected, "version {version}");
        }
        let response = request(&json!({"op": "solve", "puzzle": document}));
        for solution in response["solutions"].as_array().expect("solutions") {
            let fields: Vec<&String> = solution.as_object().expect("an answer").keys().collect();
            assert_eq!(fields, ["colors", "edges"], "version {version}");
            assert!(Answer::from_value(solution, &puzzle).is_ok());
        }
    }
    // Version 9 and version 10 without tiles agree answer for answer.
    assert_eq!(
        analyze(&puzzle(&older(9)), DEFAULT_NODE_LIMIT),
        analyze(&puzzle(&older(10)), DEFAULT_NODE_LIMIT)
    );
    let first = analyze(&puzzle(&older(1)), DEFAULT_NODE_LIMIT);
    assert!(first.solutions.iter().all(|answer| answer.tiles.is_empty()));
}
