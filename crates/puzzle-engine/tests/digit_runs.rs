//! Version 13 digit puzzles: run clues on the rows and columns of a digit
//! board, read against cells a set of digits shades or against shading that
//! is an answer value of its own.
//!
//! Every count here is worked out without the engine's search, by
//! `common::digits` and by trying every full 4 by 4 board and every one of
//! the 65,536 ways of shading it, and the engine is then held to it.

mod common;

use std::sync::LazyLock;

use common::digits::{Reference, Shading, answer_document, cells_of, full_four_by_four};
use puzzle_engine::protocol::respond;
use puzzle_engine::{
    DEFAULT_NODE_LIMIT, DIGIT_SHADING_VERSION, DigitAnalysis, DigitAnswer, DigitPuzzle, Puzzle,
    Status, check_digits, hint_digits, solve_digits,
};
use serde_json::{Value, json};

/// Every full 4 by 4 board that obeys its rows and columns, and then those
/// that obey the boxes as well.
static FOUR_BY_FOUR: LazyLock<[Vec<[u8; 16]>; 2]> =
    LazyLock::new(|| [full_four_by_four(false), full_four_by_four(true)]);

const EVEN_PICTURE_ANSWER: &str = "1243431221343421";
const HINTS_UNAVAILABLE: &str = "Hints are unavailable on grids with run clues.";

/// A 9 by 9 puzzle with boxes that has several answers on its own.
const CROSSING_NINE: &str = "
    ...78..6.
    78..6.43.
    2..13..8.
    .9......3
    .2.....9.
    4......1.
    .4..23..8
    .78.5..24
    .3..78...";
const CROSSING_NINE_ANSWER: &str =
    "314785269785269431269134587697512843821346795453897612546923178978651324132478956";

fn decode(document: &Value) -> DigitPuzzle {
    DigitPuzzle::from_value(document).unwrap_or_else(|error| panic!("{error}\nin {document}"))
}

#[test]
fn mismatched_totals_need_no_search_even_on_a_blank_nine() {
    let mut document = json!({
        "version": 13, "width": 9, "height": 9, "title": "Totals", "givens": [],
        "rules": {
            "boxes": null, "groups": [],
            "shading": {
                "rows": [null, null, null, null, null, null, null, null, [1, 2]],
                "columns": vec![Value::Null; 9],
                "digits": [2, 4, 6, 8]
            }
        }
    });
    // The clue fits in nine cells, but every row must shade four digits.
    assert_eq!(solve_digits(&decode(&document), 0).status, Status::None);
    document["rules"]["shading"]["digits"] = Value::Null;
    assert_eq!(
        solve_digits(&decode(&document), 0).status,
        Status::Inconclusive
    );
    // Three cells cannot be shaded when at most two columns allow one each.
    document["rules"]["shading"]["columns"] = json!([[1], [1], [], [], [], [], [], [], []]);
    assert_eq!(solve_digits(&decode(&document), 0).status, Status::None);
}

fn request(request: &Value) -> Value {
    let response = respond(request.to_string().as_bytes());
    serde_json::from_slice(&response).expect("responses are JSON")
}

fn status_name(status: Status) -> &'static str {
    match status {
        Status::None => "none",
        Status::Unique => "unique",
        Status::Multiple => "multiple",
        Status::Inconclusive => "inconclusive",
    }
}

fn status_of(count: usize) -> &'static str {
    match count {
        0 => "none",
        1 => "unique",
        _ => "multiple",
    }
}

/// The 4 by 4 puzzle of the issue that defines the run clues: three givens,
/// boxes, two clued rows and one clued column, read against the even digits.
fn even_picture() -> Reference {
    Reference::new(4, true, &[(0, 1), (2, 4), (6, 1)]).shaded(Some(Shading::written(
        &["-", "-", "1 1", "2"],
        &["-", "-", "-", "2"],
        Some(&[2, 4]),
    )))
}

/// The same puzzle with other shading.
fn reshaded(reference: &Reference, change: impl FnOnce(&mut Shading)) -> Reference {
    let mut shading = reference.shading().expect("shading").clone();
    change(&mut shading);
    reference.shaded(Some(shading))
}

/// The shaded cells of one of the 65,536 ways of shading a 4 by 4 board.
fn cells_shaded(mask: u32) -> Vec<usize> {
    (0..16).filter(|cell| mask >> cell & 1 == 1).collect()
}

/// An answer of digits alone, or with shaded cells of its own.
fn answer_of(board: &[u8], shaded: Option<&[usize]>) -> DigitAnswer {
    DigitAnswer {
        digits: (0..).zip(board.iter().copied()).collect(),
        shaded: shaded.map(|cells| {
            cells
                .iter()
                .map(|&cell| u16::try_from(cell).expect("small"))
                .collect()
        }),
    }
}

/// The digits of an answer in the order of the board.
fn board(answer: &DigitAnswer) -> Vec<u8> {
    for (index, &(cell, _)) in answer.digits.iter().enumerate() {
        assert_eq!(usize::from(cell), index, "cells are listed in order");
    }
    answer.digits.iter().map(|&(_, digit)| digit).collect()
}

/// Every board of digits that answers a 4 by 4 puzzle, picked out of every
/// full board by the reference and again by the engine's checker, which
/// must agree. Shading that is an answer value of its own is left out of
/// both by giving the checker the first shading that holds the runs.
fn boards(reference: &Reference) -> Vec<Vec<u8>> {
    assert_eq!(reference.side, 4);
    let puzzle = decode(&reference.document());
    let shading = reference.independent().then(|| reference.shadings(1));
    let shading = shading.as_ref().map(|found| found.first());
    let mut picked = Vec::new();
    for full in &FOUR_BY_FOUR[usize::from(reference.boxed)] {
        let accepted = reference.accepts(full);
        match shading {
            // No shading holds the runs, so the checker has nothing to pass.
            Some(None) => {}
            Some(Some(cells)) => assert_eq!(
                check_digits(&puzzle, &answer_of(full, Some(cells))).is_ok(),
                accepted,
                "{reference:?}: {full:?}"
            ),
            None => assert_eq!(
                check_digits(&puzzle, &answer_of(full, None)).is_ok(),
                accepted,
                "{reference:?}: {full:?}"
            ),
        }
        if accepted {
            picked.push(full.to_vec());
        }
    }
    picked
}

/// How many of the 65,536 ways of shading a 4 by 4 board hold the run
/// clues. Each of the 16 ways of shading a line is first held to the clue
/// of each clued line by the reference's reading of runs.
fn shadings(reference: &Reference) -> usize {
    let lines: Vec<(Vec<usize>, [bool; 16])> = reference
        .clued_lines()
        .into_iter()
        .map(|(cells, clue)| {
            let fits = std::array::from_fn(|way| {
                let line: Vec<bool> = (0..4).map(|position| way >> position & 1 == 1).collect();
                common::digits::runs_along(&line) == clue
            });
            (cells, fits)
        })
        .collect();
    (0..1_u32 << 16)
        .filter(|&mask| {
            lines.iter().all(|(cells, fits)| {
                let way = (0..4).fold(0, |way, position| {
                    way | usize::from(mask >> cells[position] & 1 == 1) << position
                });
                fits[way]
            })
        })
        .count()
}

/// How many answers a 4 by 4 puzzle has: its boards of digits, times the
/// ways of shading them where the shading is an answer value of its own.
fn count(reference: &Reference) -> usize {
    let boards = boards(reference).len();
    if reference.independent() {
        boards * shadings(reference)
    } else {
        boards
    }
}

/// Analyzes a puzzle and confirms every answer found without the engine,
/// with its checker, and through the request format.
fn analyze(reference: &Reference, node_limit: u64) -> DigitAnalysis {
    let document = reference.document();
    let puzzle = decode(&document);
    let analysis = solve_digits(&puzzle, node_limit);
    let expected = match analysis.status {
        Status::None => 0..=0,
        Status::Unique => 1..=1,
        Status::Multiple => 2..=2,
        Status::Inconclusive => 0..=1,
    };
    assert!(expected.contains(&analysis.solutions.len()), "{analysis:?}");
    for answer in &analysis.solutions {
        assert_eq!(answer.digits.len(), puzzle.cell_count());
        assert_eq!(answer.shaded.is_some(), reference.independent());
        assert!(reference.accepts_answer(&answer.to_value()), "{answer:?}");
        assert_eq!(check_digits(&puzzle, answer), Ok(()), "{answer:?}");
        let verdict = request(&json!({
            "op": "check", "puzzle": document, "answer": answer.to_value(),
        }));
        assert_eq!(verdict, json!({ "status": "valid" }));
        let decoded = DigitAnswer::from_value(&answer.to_value(), &puzzle).expect("an answer");
        assert_eq!(&decoded, answer);
    }
    if let [first, second] = analysis.solutions.as_slice() {
        assert_ne!(first, second, "the two answers must differ");
    }
    analysis
}

/// Holds the engine and a solve request to a count of answers with the
/// default budget. Returns what the engine found.
fn settled(reference: &Reference, count: usize) -> DigitAnalysis {
    let analysis = analyze(reference, DEFAULT_NODE_LIMIT);
    assert_eq!(
        status_name(analysis.status),
        status_of(count),
        "{reference:?}"
    );
    let solutions: Vec<Value> = analysis
        .solutions
        .iter()
        .map(DigitAnswer::to_value)
        .collect();
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": reference.document() })),
        json!({ "status": status_of(count), "solutions": solutions }),
        "{reference:?}"
    );
    analysis
}

/// Counts the answers of a 4 by 4 puzzle without the engine's search and
/// holds the engine to the count. Returns the count.
fn counted(reference: &Reference) -> usize {
    let truth = boards(reference);
    let count = count(reference);
    let analysis = settled(reference, count);
    for answer in &analysis.solutions {
        assert!(truth.contains(&board(answer)), "{reference:?}");
    }
    if truth.len() == 1 {
        assert!(
            analysis
                .solutions
                .iter()
                .all(|answer| board(answer) == truth[0])
        );
    }
    count
}

/// Holds the engine to its own full answer under small budgets: an outcome
/// is either the one the default budget gives or inconclusive, never
/// another, and it stays once it is reached.
fn sound_under_budgets(reference: &Reference, limits: impl IntoIterator<Item = u64>) {
    let full = analyze(reference, DEFAULT_NODE_LIMIT);
    assert_ne!(full.status, Status::Inconclusive, "{reference:?}");
    let mut settled = false;
    for limit in limits {
        let analysis = analyze(reference, limit);
        if analysis.status == Status::Inconclusive {
            assert!(!settled, "{reference:?} at {limit}");
        } else {
            assert_eq!(analysis, full, "{reference:?} at {limit}");
            settled = true;
        }
    }
}

/// A small repeatable source of numbers for picking cases.
struct Sequence(u64);

impl Sequence {
    fn next(&mut self, below: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        usize::try_from((self.0 >> 33) % u64::try_from(below).expect("small")).expect("small")
    }

    /// Some different numbers below a bound, in the order they were drawn.
    fn different(&mut self, count: usize, below: usize) -> Vec<usize> {
        let mut drawn = Vec::new();
        while drawn.len() < count {
            let number = self.next(below);
            if !drawn.contains(&number) {
                drawn.push(number);
            }
        }
        drawn
    }
}

/// The runs of each row and each column of a board, given its shaded cells.
fn clues_of(side: usize, shaded: &[bool]) -> (Vec<Vec<usize>>, Vec<Vec<usize>>) {
    let line = |cells: Vec<usize>| {
        let line: Vec<bool> = cells.into_iter().map(|cell| shaded[cell]).collect();
        common::digits::runs_along(&line)
    };
    let rows = (0..side)
        .map(|row| line((0..side).map(|column| row * side + column).collect()))
        .collect();
    let columns = (0..side)
        .map(|column| line((0..side).map(|row| row * side + column).collect()))
        .collect();
    (rows, columns)
}

/// A 4 by 4 puzzle picked by the sequence: a few givens taken from a full
/// board, and for each line no clue, the runs that board has, or runs made
/// up, so that puzzles with no, one, and several answers all turn up.
fn drawn(sequence: &mut Sequence, independent: bool) -> Reference {
    let boxed = sequence.next(2) == 1;
    let full = &FOUR_BY_FOUR[usize::from(boxed)];
    let base = full[sequence.next(full.len())];
    let given = sequence.next(7);
    let givens: Vec<(usize, u8)> = sequence
        .different(given, 16)
        .into_iter()
        .map(|cell| (cell, base[cell]))
        .collect();

    let size = 1 + sequence.next(4);
    let digits: Vec<u8> = sequence
        .different(size, 4)
        .into_iter()
        .map(|digit| u8::try_from(digit + 1).expect("small"))
        .collect();
    let shaded: Vec<bool> = if independent {
        (0..16).map(|_| sequence.next(2) == 1).collect()
    } else {
        base.iter().map(|digit| digits.contains(digit)).collect()
    };
    let (rows, columns) = clues_of(4, &shaded);
    let mut clue = |held: Vec<usize>| match sequence.next(20) {
        0..=8 => None,
        9..=16 => Some(held),
        _ => {
            let runs = sequence.next(4);
            Some((0..runs).map(|_| 1 + sequence.next(4)).collect())
        }
    };
    let shading = Shading {
        rows: rows.into_iter().map(&mut clue).collect(),
        columns: columns.into_iter().map(&mut clue).collect(),
        digits: (!independent).then_some(digits),
    };
    Reference::new(4, boxed, &givens).shaded(Some(shading))
}

#[test]
fn the_version_is_that_of_the_format() {
    assert_eq!(DIGIT_SHADING_VERSION, 13);
}

#[test]
fn the_even_picture_has_one_answer_where_its_parts_have_many() {
    let linked = even_picture();
    let answer = cells_of(EVEN_PICTURE_ANSWER);

    // The givens and the groups alone leave twelve boards, as a version 13
    // puzzle without shading and as the version 12 puzzle it then is.
    let plain = linked.shaded(None);
    let twelve = boards(&plain);
    assert_eq!(twelve.len(), 12);
    assert_eq!(counted(&plain), 12);
    let earlier = Reference::new(4, true, &plain.givens).grouped(&[]);
    assert_eq!(boards(&earlier), twelve);
    assert_eq!(
        analyze(&earlier, DEFAULT_NODE_LIMIT),
        analyze(&plain, DEFAULT_NODE_LIMIT)
    );

    // The run clues alone leave 512 ways of shading the board, so shading
    // that is an answer value of its own leaves 6,144 pairs. Each pair is
    // given to the checker, and so is every other shading of the twelve
    // boards.
    let independent = reshaded(&linked, |shading| shading.digits = None);
    assert_eq!(shadings(&independent), 512);
    assert_eq!(count(&independent), 6_144);
    let puzzle = decode(&independent.document());
    let mut pairs = 0;
    for full in &twelve {
        for mask in 0..1_u32 << 16 {
            let cells = cells_shaded(mask);
            let valid = check_digits(&puzzle, &answer_of(full, Some(&cells))).is_ok();
            assert_eq!(valid, independent.accepts_with(full, Some(&cells)));
            pairs += usize::from(valid);
        }
    }
    assert_eq!(pairs, 6_144);
    let found = settled(&independent, 6_144);
    assert_eq!(found.status, Status::Multiple);

    // With the even digits shaded, one board is left.
    assert_eq!(boards(&linked), std::slice::from_ref(&answer));
    assert_eq!(counted(&linked), 1);
    assert_eq!(linked.answers(2), std::slice::from_ref(&answer));
    assert_eq!(
        request(&json!({ "op": "solve", "puzzle": linked.document() })),
        json!({ "status": "unique", "solutions": [answer_document(&answer)] })
    );
    // The one answer is not the first board the digits alone give, so the
    // clues took part in the search.
    let first = analyze(&plain, DEFAULT_NODE_LIMIT).solutions;
    assert!(first.iter().all(|found| board(found) != answer));

    // The order of the digits that shade changes nothing but the document.
    let turned = reshaded(&linked, |shading| shading.digits = Some(vec![4, 2]));
    assert_eq!(
        turned.document()["rules"]["shading"]["digits"],
        json!([4, 2])
    );
    assert_eq!(boards(&turned), [answer]);
    assert_eq!(counted(&turned), 1);
}

#[test]
fn removing_any_one_clue_of_the_even_picture_leaves_two_answers() {
    let linked = even_picture();
    let answer = cells_of(EVEN_PICTURE_ANSWER);
    let removals: [fn(&mut Shading); 3] = [
        |shading| shading.rows[2] = None,
        |shading| shading.rows[3] = None,
        |shading| shading.columns[3] = None,
    ];
    for remove in removals {
        let fewer = reshaded(&linked, remove);
        let truth = boards(&fewer);
        assert_eq!(truth.len(), 2, "{fewer:?}");
        assert!(truth.contains(&answer));
        assert_eq!(counted(&fewer), 2);
        // Both answers are reported, whichever comes first.
        let mut found: Vec<Vec<u8>> = analyze(&fewer, DEFAULT_NODE_LIMIT)
            .solutions
            .iter()
            .map(board)
            .collect();
        found.sort();
        let mut truth = truth;
        truth.sort();
        assert_eq!(found, truth);
    }
}

#[test]
fn another_run_in_the_last_column_changes_the_even_picture() {
    let linked = even_picture();
    // A run of three cannot be made of the two even digits of a column.
    let three = reshaded(&linked, |shading| shading.columns[3] = Some(vec![3]));
    assert_eq!(counted(&three), 0);
    assert_eq!(analyze(&three, 0).status, Status::None);

    // Two runs of one leave one answer, another than before.
    let apart = reshaded(&linked, |shading| shading.columns[3] = Some(vec![1, 1]));
    let truth = boards(&apart);
    assert_eq!(truth.len(), 1);
    assert_ne!(truth[0], cells_of(EVEN_PICTURE_ANSWER));
    assert_eq!(counted(&apart), 1);
}

#[test]
fn a_version_13_document_keeps_its_shading_as_written() {
    let linked = even_picture();
    let document = linked.document();
    assert_eq!(
        document,
        json!({
            "version": 13, "title": "", "width": 4, "height": 4,
            "givens": [[0, 1], [2, 4], [6, 1]],
            "rules": {
                "boxes": { "width": 2, "height": 2 },
                "groups": [],
                "shading": {
                    "rows": [null, null, [1, 1], [2]],
                    "columns": [null, null, null, [2]],
                    "digits": [2, 4],
                },
            },
        })
    );
    let puzzle = decode(&document);
    assert_eq!(puzzle.version(), 13);
    assert_eq!(puzzle.to_value(), document);
    assert!(!puzzle.has_independent_shading());
    let shading = puzzle.shading().expect("shading");
    assert_eq!(shading.digits(), Some([2, 4].as_slice()));
    assert_eq!(
        shading.rows(),
        [None, None, Some(vec![1, 1]), Some(vec![2])]
    );
    assert_eq!(shading.columns(), [None, None, None, Some(vec![2])]);
    assert!(!shading.is_independent());
    // The decoder of the earlier versions has no use for the document.
    assert!(Puzzle::from_value(&document).is_err());

    // Every variant encodes back to the document it was read from: digits
    // in another order, every digit, no digits, a line that must stay
    // unshaded, clues no line can hold, and no shading at all.
    let variants = [
        reshaded(&linked, |shading| shading.digits = Some(vec![4, 2])),
        reshaded(&linked, |shading| shading.digits = Some(vec![3, 1, 4, 2])),
        reshaded(&linked, |shading| shading.digits = None),
        reshaded(&linked, |shading| shading.rows[0] = Some(Vec::new())),
        reshaded(&linked, |shading| {
            shading.rows[1] = Some(vec![4, 4, 4, 4]);
            shading.columns[0] = Some(vec![3, 3]);
        }),
        linked.shaded(None),
        Reference::new(9, false, &[(80, 9)])
            .grouped(&[&[0, 10, 20]])
            .shaded(Some(Shading::written(
                &["9", "-", "1 1 1 1 1", "", "-", "-", "-", "-", "2 6"],
                &["-", "-", "-", "-", "-", "-", "-", "-", "1 2 3"],
                Some(&[9, 1, 5]),
            ))),
    ];
    for variant in variants {
        let document = variant.document();
        let puzzle = decode(&document);
        assert_eq!(puzzle.version(), 13, "{document}");
        assert_eq!(puzzle.to_value(), document);
        assert_eq!(puzzle.shading().is_some(), variant.shading().is_some());
        assert_eq!(puzzle.has_independent_shading(), variant.independent());
        assert_eq!(
            puzzle.custom_groups().len(),
            variant.custom_groups().len(),
            "{document}"
        );
        assert!(Puzzle::from_value(&document).is_err());
    }
}

/// Puts `value` at `pointer` in a copy of `base` and holds every reader to
/// rejecting the result at `path`, with `word` in the explanation.
fn refused(base: &Value, pointer: &str, value: Value, path: &str, word: &str) {
    let mut changed = base.clone();
    *changed.pointer_mut(pointer).expect("a place") = value;
    let error = DigitPuzzle::from_value(&changed).expect_err(&changed.to_string());
    assert_eq!(error.path(), path, "{changed}: {error}");
    assert!(error.problem().contains(word), "{changed}: {error}");
    assert!(Puzzle::from_value(&changed).is_err());
    for response in [
        request(&json!({ "op": "solve", "puzzle": changed })),
        request(&json!({ "op": "check", "puzzle": changed, "answer": {} })),
        request(&json!({ "op": "hint", "puzzle": changed, "entries": [] })),
    ] {
        assert_eq!(
            response,
            json!({ "status": "error", "message": error.to_string() }),
            "{changed}"
        );
    }
}

/// A 9 by 9 puzzle with shading and no clue.
fn unclued_nine() -> Value {
    Reference::new(9, true, &[])
        .shaded(Some(Shading::written(&["-"; 9], &["-"; 9], Some(&[1]))))
        .document()
}

#[test]
fn shading_must_be_null_or_have_exactly_its_three_fields() {
    let document = even_picture().document();
    let at = "puzzle.rules.shading";
    let blank = json!([null, null, null, null]);
    for value in [json!([]), json!(false), json!("even"), json!(2)] {
        refused(&document, "/rules/shading", value, at, "expected an object");
    }
    refused(&document, "/rules/shading", json!({}), at, "missing");
    let without = |field: &str| {
        let mut shading = json!({ "rows": blank, "columns": blank, "digits": [2] });
        shading.as_object_mut().expect("fields").remove(field);
        shading
    };
    for field in ["rows", "columns", "digits"] {
        let word = format!("\"{field}\"");
        refused(&document, "/rules/shading", without(field), at, &word);
    }
    let extra = json!({ "rows": blank, "columns": blank, "digits": [2], "ink": "black" });
    refused(
        &document,
        "/rules/shading",
        extra,
        at,
        "unknown field \"ink\"",
    );

    // A version 13 document must say whether it has shading, and groups.
    for field in ["shading", "groups"] {
        let mut without = document.clone();
        without["rules"]
            .as_object_mut()
            .expect("rules")
            .remove(field);
        let error = DigitPuzzle::from_value(&without).expect_err("a missing field");
        assert_eq!(error.path(), "puzzle.rules");
        assert!(error.problem().contains(&format!("\"{field}\"")), "{error}");
    }
    // The earlier versions gain nothing: any shading, a null one too, is
    // unknown to them, and their documents read as before.
    refused(
        &document,
        "/version",
        json!(12),
        "puzzle.rules",
        "unknown field \"shading\"",
    );
    refused(
        &document,
        "/version",
        json!(11),
        "puzzle.rules",
        "unknown field",
    );
    for version in [11, 12] {
        let mut earlier = even_picture().shaded(None).document();
        earlier["version"] = json!(version);
        let rules = earlier["rules"].as_object_mut().expect("rules");
        if version == 11 {
            rules.remove("groups");
        }
        let error = DigitPuzzle::from_value(&earlier).expect_err("an unknown field");
        assert_eq!(error.to_string(), "puzzle.rules: unknown field \"shading\"");
        let rules = earlier["rules"].as_object_mut().expect("rules");
        rules.remove("shading");
        let puzzle = decode(&earlier);
        assert!(puzzle.shading().is_none());
        assert_eq!(puzzle.to_value(), earlier);
    }
}

#[test]
fn every_line_needs_null_or_a_list_of_runs_of_the_board() {
    let document = even_picture().document();
    let nine = unclued_nine();
    let rows = "puzzle.rules.shading.rows";
    let columns = "puzzle.rules.shading.columns";
    let run = |runs: usize| Value::Array(vec![json!(1); runs]);

    // One clue for every line, no more and no fewer.
    refused(&document, "/rules/shading/rows", json!(null), rows, "array");
    refused(
        &document,
        "/rules/shading/columns",
        json!({}),
        columns,
        "array",
    );
    let three = json!([null, null, null]);
    let word = "expected 4 clues, one for each row of the 4x4 grid, found 3";
    refused(&document, "/rules/shading/rows", three, rows, word);
    let five = json!([null, null, null, null, null]);
    let word = "expected 4 clues, one for each column of the 4x4 grid, found 5";
    refused(&document, "/rules/shading/columns", five, columns, word);
    let word = "expected 9 clues, one for each row of the 9x9 grid, found 4";
    refused(
        &nine,
        "/rules/shading/rows",
        json!([null, [1], [], null]),
        rows,
        word,
    );

    // A clue is null or a list, of at most as many runs as the line has
    // cells.
    let row = "puzzle.rules.shading.rows[1]";
    for value in [json!(2), json!("2"), json!(false), json!({})] {
        refused(&document, "/rules/shading/rows/1", value, row, "array");
    }
    let word = "expected at most 4 runs in a row of 4 cells, found 5";
    refused(&document, "/rules/shading/rows/1", run(5), row, word);
    let column = "puzzle.rules.shading.columns[8]";
    let word = "expected at most 9 runs in a column of 9 cells, found 10";
    refused(&nine, "/rules/shading/columns/8", run(10), column, word);

    // A run is a whole number from 1 to the side of the board.
    let second = "puzzle.rules.shading.rows[2][1]";
    let runs = [
        json!(0),
        json!(5),
        json!(-1),
        json!(1.5),
        json!("1"),
        json!(null),
        json!([1]),
    ];
    for value in runs {
        refused(&document, "/rules/shading/rows/2/1", value, second, "");
    }
    let first = "puzzle.rules.shading.rows[0][0]";
    refused(&nine, "/rules/shading/rows/0", json!([10]), first, "");
    refused(&nine, "/rules/shading/rows/0", json!([0, 9]), first, "");
}

#[test]
fn the_digits_that_shade_are_null_or_different_digits_of_the_board() {
    let document = even_picture().document();
    let nine = unclued_nine();
    let at = "puzzle.rules.shading.digits";
    let pointer = "/rules/shading/digits";
    let word = "expected null or at least one digit whose cells are shaded, found none";
    refused(&document, pointer, json!([]), at, word);
    for value in [json!(2), json!("even"), json!({}), json!(true)] {
        refused(&document, pointer, value, at, "array");
    }
    let third = "puzzle.rules.shading.digits[2]";
    refused(
        &document,
        pointer,
        json!([2, 4, 2]),
        third,
        "digit 2 is listed more than once",
    );
    let fifth = "puzzle.rules.shading.digits[4]";
    refused(
        &document,
        pointer,
        json!([1, 2, 3, 4, 1]),
        fifth,
        "more than once",
    );
    let first = "puzzle.rules.shading.digits[0]";
    for value in [
        json!([0]),
        json!([5]),
        json!([[2]]),
        json!(["2"]),
        json!([null]),
    ] {
        refused(&document, pointer, value, first, "");
    }
    refused(
        &document,
        pointer,
        json!([2, 5]),
        "puzzle.rules.shading.digits[1]",
        "",
    );
    refused(&nine, pointer, json!([10]), first, "");
}

/// Sends a check request for an answer to a puzzle.
fn checked(reference: &Reference, answer: &Value) -> Value {
    request(&json!({ "op": "check", "puzzle": reference.document(), "answer": answer }))
}

/// The answer of the Even picture as a document, with a list of shaded
/// cells when one is given.
fn even_answer(shaded: Option<Value>) -> Value {
    let mut answer = answer_document(&cells_of(EVEN_PICTURE_ANSWER));
    if let Some(shaded) = shaded {
        answer["shaded"] = shaded;
    }
    answer
}

#[test]
fn a_line_that_does_not_hold_its_runs_is_named_with_both() {
    let linked = even_picture();
    let independent = reshaded(&linked, |shading| shading.digits = None);
    let valid = json!({ "status": "valid" });
    let invalid = |message: &str| json!({ "status": "invalid", "message": message });
    let shaded = |cells: Value| checked(&independent, &even_answer(Some(cells)));

    // The even cells of the answer hold the runs, and so do others.
    assert_eq!(shaded(json!([1, 2, 4, 7, 8, 11, 13, 14])), valid);
    assert_eq!(shaded(json!([8, 11, 14, 15])), valid);
    assert_eq!(
        shaded(json!([])),
        invalid("Row 3 has no shaded cells. The clue calls for 1, 1.")
    );
    assert_eq!(
        shaded(json!([8, 9, 14, 15])),
        invalid("Row 3 has shaded runs of 2. The clue calls for 1, 1.")
    );
    assert_eq!(
        shaded(json!([8, 10, 11, 14, 15])),
        invalid("Row 3 has shaded runs of 1, 2. The clue calls for 1, 1.")
    );
    // Rows are read before columns, and the digits before either.
    assert_eq!(
        shaded(json!([3, 8, 10, 14, 15])),
        invalid("Column D has shaded runs of 1, 1. The clue calls for 2.")
    );
    assert_eq!(
        shaded(json!([8, 10, 12, 13])),
        invalid("Column D has no shaded cells. The clue calls for 2.")
    );
    for reference in [&independent, &linked] {
        let mut repeated = even_answer(reference.independent().then(|| json!([])));
        repeated["digits"][1] = json!([1, 1]);
        assert_eq!(
            checked(reference, &repeated),
            invalid("Row 1 has 1 in both A1 and B1.")
        );
    }

    // Where digits shade, the line is read off the digits.
    let answer = cells_of(EVEN_PICTURE_ANSWER);
    assert_eq!(checked(&linked, &even_answer(None)), valid);
    let second = boards(&reshaded(&linked, |shading| shading.rows[2] = None))
        .into_iter()
        .find(|found| *found != answer)
        .expect("a second answer without the clue of row 3");
    let response = checked(&linked, &answer_document(&second));
    assert_eq!(response["status"], "invalid");
    let message = response["message"].as_str().expect("a message");
    assert!(
        message.starts_with("Row 3 has ") && message.ends_with(" The clue calls for 1, 1."),
        "{message}"
    );
    let unshaded = reshaded(&linked, |shading| shading.columns[0] = Some(Vec::new()));
    assert_eq!(
        checked(&unshaded, &even_answer(None)),
        invalid("Column A must have no shaded cells.")
    );
}

#[test]
fn only_independent_shading_is_part_of_an_answer() {
    let linked = even_picture();
    let independent = reshaded(&linked, |shading| shading.digits = None);
    let error = |message: &str| json!({ "status": "error", "message": message });
    let even = json!([1, 2, 4, 7, 8, 11, 13, 14]);

    // The list is required, sorted, and of cells of the board.
    assert_eq!(
        checked(&independent, &even_answer(None)),
        error("answer: missing field \"shaded\"")
    );
    for (shaded, path, word) in [
        (json!(null), "answer.shaded", "array"),
        (json!({}), "answer.shaded", "array"),
        (json!([16]), "answer.shaded[0]", "outside the 4x4 grid"),
        (json!([-1]), "answer.shaded[0]", ""),
        (json!([1.5]), "answer.shaded[0]", ""),
        (json!(["1"]), "answer.shaded[0]", ""),
        (json!([[1]]), "answer.shaded[0]", ""),
        (json!([true]), "answer.shaded[0]", ""),
        (json!([1, 1]), "answer.shaded[1]", "cell 1 follows cell 1"),
        (json!([2, 1]), "answer.shaded[1]", "cell 1 follows cell 2"),
    ] {
        let response = checked(&independent, &even_answer(Some(shaded.clone())));
        assert_eq!(response["status"], "error", "{shaded}: {response}");
        let message = response["message"].as_str().expect("a message");
        assert!(
            message.starts_with(&format!("{path}: ")),
            "{shaded}: {message}"
        );
        assert!(message.contains(word), "{shaded}: {message}");
    }
    let mut extra = even_answer(Some(even.clone()));
    extra["tiles"] = json!([]);
    assert_eq!(
        checked(&independent, &extra),
        error("answer: unknown field \"tiles\"")
    );

    // No other answer has the field, even an empty or a correct one.
    let plain = linked.shaded(None);
    let twelve = Reference::new(4, true, &linked.givens).grouped(&[]);
    let eleven = Reference::new(4, true, &linked.givens);
    for reference in [&linked, &plain, &twelve, &eleven] {
        assert_eq!(
            checked(reference, &even_answer(None)),
            json!({ "status": "valid" })
        );
        for shaded in [json!([]), even.clone(), json!(null)] {
            assert_eq!(
                checked(reference, &even_answer(Some(shaded))),
                error("answer: unknown field \"shaded\""),
                "{reference:?}"
            );
        }
    }
}

#[test]
fn the_checker_rejects_shading_it_cannot_read() {
    let linked = even_picture();
    let independent = reshaded(&linked, |shading| shading.digits = None);
    let answer = cells_of(EVEN_PICTURE_ANSWER);
    let even: &[usize] = &[1, 2, 4, 7, 8, 11, 13, 14];
    let verdict = |reference: &Reference, shaded: Option<&[usize]>| {
        check_digits(&decode(&reference.document()), &answer_of(&answer, shaded))
    };
    assert_eq!(verdict(&linked, None), Ok(()));
    assert_eq!(verdict(&independent, Some(even)), Ok(()));
    // The checker takes shaded cells in any order.
    assert_eq!(
        verdict(&independent, Some(&[14, 13, 11, 8, 7, 4, 2, 1])),
        Ok(())
    );
    assert_eq!(
        verdict(&independent, None),
        Err("the answer does not say which cells are shaded".to_owned())
    );
    assert_eq!(
        verdict(&independent, Some(&[1, 2, 4, 7, 8, 11, 13, 14, 16])),
        Err("shaded cell 16 is outside the 4x4 grid".to_owned())
    );
    assert_eq!(
        verdict(&independent, Some(&[1, 2, 4, 7, 8, 11, 13, 14, 14])),
        Err("cell 14 is listed as shaded more than once".to_owned())
    );
    assert_eq!(
        verdict(&linked, Some(even)),
        Err(
            "the answer lists shaded cells, but the digits of this puzzle decide which cells \
             are shaded"
                .to_owned()
        )
    );
    for reference in [
        linked.shaded(None),
        Reference::new(4, true, &linked.givens).grouped(&[]),
        Reference::new(4, true, &linked.givens),
    ] {
        assert_eq!(verdict(&reference, None), Ok(()));
        assert_eq!(
            verdict(&reference, Some(&[])),
            Err("the answer lists shaded cells, but the puzzle has no shading".to_owned())
        );
    }
}

#[test]
fn clues_shape_the_answers_in_the_ways_the_rules_say() {
    let base = Reference::new(4, true, &[(0, 1), (2, 4), (6, 1)]);
    let blank = ["-"; 4];
    let shaded_by = |rows: &[&str], columns: &[&str], digits: Option<&[u8]>| {
        base.shaded(Some(Shading::written(rows, columns, digits)))
    };

    // Clues on no line leave the digits as they were, whatever shades.
    for digits in [&[2_u8, 4][..], &[1], &[4, 3, 2, 1]] {
        assert_eq!(counted(&shaded_by(&blank, &blank, Some(digits))), 12);
    }
    // Every digit shading shades every cell, so each line is one run.
    let all: &[u8] = &[1, 2, 3, 4];
    assert_eq!(
        counted(&shaded_by(&["4", "4", "4", "4"], &["4"; 4], Some(all))),
        12
    );
    assert_eq!(
        counted(&shaded_by(&["-", "3", "-", "-"], &blank, Some(all))),
        0
    );
    assert_eq!(
        counted(&shaded_by(&blank, &["-", "-", "", "-"], Some(all))),
        0
    );

    // A row holds every digit once, so it has as many shaded cells as
    // digits shade: a line that must stay unshaded has no answer, and
    // neither has a clue of another total.
    assert_eq!(
        counted(&shaded_by(&["", "-", "-", "-"], &blank, Some(&[2, 4]))),
        0
    );
    assert_eq!(
        counted(&shaded_by(&blank, &["-", "1", "-", "-"], Some(&[2, 4]))),
        0
    );
    assert_eq!(
        counted(&shaded_by(&blank, &["-", "1 2", "-", "-"], Some(&[2, 4]))),
        0
    );
    // One digit shading puts one shaded cell in every line.
    assert_eq!(counted(&shaded_by(&["1"; 4], &["1"; 4], Some(&[3]))), 12);

    // Clues that fit no line of four cells are read and leave no answer,
    // on any budget, where digits shade and where they do not.
    for digits in [Some(&[2_u8, 4][..]), None] {
        for clue in ["4 4 4 4", "3 3", "2 2", "1 1 1", "4 1", "1 1 1 1"] {
            for row in [true, false] {
                let mut lines = blank;
                lines[1] = clue;
                let reference = if row {
                    shaded_by(&lines, &blank, digits)
                } else {
                    shaded_by(&blank, &lines, digits)
                };
                assert_eq!(counted(&reference), 0, "{clue}");
                assert_eq!(analyze(&reference, 0).status, Status::None, "{clue}");
            }
        }
    }

    // Independent shading multiplies the boards by the ways of shading:
    // free cells double them, a full line of clues that pin every cell
    // leaves one way, and a line that must stay unshaded is no obstacle.
    assert_eq!(count(&shaded_by(&blank, &blank, None)), 12 << 16);
    assert_eq!(
        counted(&shaded_by(&["4", "", "1 1", "-"], &blank, None)),
        12 * 3 * 16
    );
    let pinned = shaded_by(&["4", "", "4", ""], &["1 1"; 4], None);
    assert_eq!(counted(&pinned), 12);
    // With one board of digits and one shading, the pair is the one answer.
    let full = cells_of(EVEN_PICTURE_ANSWER);
    let givens: Vec<(usize, u8)> = full.iter().copied().enumerate().collect();
    let one = Reference::new(4, true, &givens).shaded(pinned.shading().cloned());
    assert_eq!(counted(&one), 1);
    let found = analyze(&one, 0);
    assert_eq!(found.status, Status::Unique);
    assert_eq!(
        found.solutions[0].shaded.as_deref(),
        Some([0, 1, 2, 3, 8, 9, 10, 11].as_slice())
    );
    // A second shading alone, or a second board alone, makes it several.
    let loose = Reference::new(4, true, &givens).shaded(Some(Shading::written(
        &["4", "", "4", "-"],
        &["1 1", "1 1", "1 1", "-"],
        None,
    )));
    assert_eq!(counted(&loose), 2);
    let found = analyze(&loose, DEFAULT_NODE_LIMIT);
    assert_eq!(board(&found.solutions[0]), board(&found.solutions[1]));
    assert_ne!(found.solutions[0].shaded, found.solutions[1].shaded);
    let boards_only = Reference::new(4, true, &givens[..4]).shaded(pinned.shading().cloned());
    let two = counted(&boards_only);
    assert!(two >= 2, "{two}");
    let found = analyze(&boards_only, DEFAULT_NODE_LIMIT);
    assert_ne!(board(&found.solutions[0]), board(&found.solutions[1]));
    assert_eq!(found.solutions[0].shaded, found.solutions[1].shaded);
    // No board of digits leaves no answer, however the cells are shaded.
    let clash = Reference::new(4, true, &[(0, 1), (1, 1)]).shaded(pinned.shading().cloned());
    assert_eq!(counted(&clash), 0);
    assert_eq!(analyze(&clash, 0).status, Status::None);
}

#[test]
fn every_clue_on_one_line_is_held_to_the_boards_it_leaves() {
    // Every list of up to four runs of 1 to 4, on each line in turn, for
    // every set of digits that can shade: 15 sets, 8 lines, and 341 clues.
    let base = Reference::new(4, true, &[(0, 1), (2, 4), (6, 1)]);
    let twelve = boards(&base.shaded(None));
    assert_eq!(twelve.len(), 12);
    let mut clues: Vec<Vec<usize>> = vec![Vec::new()];
    let mut longest = clues.clone();
    for _ in 0..4 {
        longest = longest
            .iter()
            .flat_map(|clue| {
                (1..=4).map(move |run| {
                    let mut longer = clue.clone();
                    longer.push(run);
                    longer
                })
            })
            .collect();
        clues.extend(longest.iter().cloned());
    }
    assert_eq!(clues.len(), 341);

    let mut seen = [0_usize; 3];
    for set in 1..16_u8 {
        let digits: Vec<u8> = (1..=4)
            .filter(|digit| set >> (digit - 1) & 1 == 1)
            .collect();
        for line in 0..8 {
            // The runs each of the twelve boards has on the line.
            let held: Vec<Vec<usize>> = twelve
                .iter()
                .map(|full| {
                    let shaded: Vec<bool> =
                        full.iter().map(|digit| digits.contains(digit)).collect();
                    let (rows, columns) = clues_of(4, &shaded);
                    if line < 4 {
                        rows[line].clone()
                    } else {
                        columns[line - 4].clone()
                    }
                })
                .collect();
            for clue in &clues {
                let mut shading = Shading::written(&["-"; 4], &["-"; 4], Some(&digits));
                if line < 4 {
                    shading.rows[line] = Some(clue.clone());
                } else {
                    shading.columns[line - 4] = Some(clue.clone());
                }
                let reference = base.shaded(Some(shading));
                let truth: Vec<&Vec<u8>> = twelve
                    .iter()
                    .zip(&held)
                    .filter(|(_, runs)| *runs == clue)
                    .map(|(full, _)| full)
                    .collect();
                let puzzle = decode(&reference.document());
                let analysis = solve_digits(&puzzle, DEFAULT_NODE_LIMIT);
                assert_eq!(
                    status_name(analysis.status),
                    status_of(truth.len()),
                    "{reference:?}"
                );
                assert_eq!(analysis.solutions.len(), truth.len().min(2));
                for answer in &analysis.solutions {
                    assert!(truth.contains(&&board(answer)), "{reference:?}");
                    assert_eq!(check_digits(&puzzle, answer), Ok(()));
                }
                seen[truth.len().min(2)] += 1;
            }
        }
    }
    assert!(seen.iter().all(|&count| count > 0), "{seen:?}");
}

#[test]
fn drawn_puzzles_whose_digits_shade_have_the_answers_counted_without_the_engine() {
    let mut sequence = Sequence(45);
    let mut seen = [0_usize; 3];
    for round in 0..400 {
        let reference = drawn(&mut sequence, false);
        let count = counted(&reference);
        // The reference's own search, which gives up a board as soon as a
        // line cannot hold its runs, finds the same boards.
        let mut searched = reference.answers(1_000);
        searched.sort();
        let mut picked = boards(&reference);
        picked.sort();
        assert_eq!(searched, picked, "{reference:?}");
        seen[count.min(2)] += 1;
        if round % 4 == 0 {
            sound_under_budgets(&reference, [0, 1, 2, 3, 5, 8, 13, 40]);
        }
    }
    assert!(seen.iter().all(|&count| count >= 20), "{seen:?}");
}

#[test]
fn drawn_puzzles_with_independent_shading_have_the_answers_counted_without_the_engine() {
    let mut sequence = Sequence(13);
    let mut seen = [0_usize; 3];
    for round in 0..60 {
        let mut reference = drawn(&mut sequence, true);
        if round % 3 == 0 {
            // One board of digits and the runs of every line of a picture,
            // so that the shading alone decides and often has one way.
            let full = &FOUR_BY_FOUR[usize::from(reference.boxed)];
            let base = full[sequence.next(full.len())];
            reference.givens = base.iter().copied().enumerate().collect();
            let picture: Vec<bool> = (0..16).map(|_| sequence.next(2) == 1).collect();
            let (rows, columns) = clues_of(4, &picture);
            reference = reference.shaded(Some(Shading {
                rows: rows.into_iter().map(Some).collect(),
                columns: columns.into_iter().map(Some).collect(),
                digits: None,
            }));
        }
        let count = counted(&reference);
        assert_eq!(
            shadings(&reference).min(2),
            reference.shadings(2).len(),
            "{reference:?}"
        );
        seen[count.min(2)] += 1;
        sound_under_budgets(&reference, [0, 1, 2, 3, 5, 8, 13, 40, 200]);

        // Some shadings of a board the digits allow, each given to the
        // checker, which reads the lines for itself.
        let puzzle = decode(&reference.document());
        if let Some(full) = boards(&reference).first() {
            for _ in 0..40 {
                let cells = cells_shaded(u32::try_from(sequence.next(1 << 16)).expect("small"));
                assert_eq!(
                    check_digits(&puzzle, &answer_of(full, Some(&cells))).is_ok(),
                    reference.accepts_with(full, Some(&cells)),
                    "{reference:?}: {cells:?}"
                );
            }
        }
    }
    assert!(seen.iter().all(|&count| count > 0), "{seen:?}");
}

#[test]
fn hints_are_unavailable_with_run_clues_and_unchanged_without() {
    let linked = even_picture();
    let independent = reshaded(&linked, |shading| shading.digits = None);
    let unclued = linked.shaded(Some(Shading::written(&["-"; 4], &["-"; 4], Some(&[2, 4]))));
    let unavailable = json!({ "status": "error", "message": HINTS_UNAVAILABLE });
    for reference in [&linked, &independent, &unclued] {
        let document = reference.document();
        // Whatever the entries and the budget are, readable or not.
        for entries in [
            json!([]),
            json!([[1, 2]]),
            json!([[0, 1]]),
            json!([[99, 9]]),
            json!(7),
        ] {
            assert_eq!(
                request(&json!({ "op": "hint", "puzzle": document, "entries": entries })),
                unavailable,
                "{reference:?}"
            );
        }
        assert_eq!(
            request(&json!({ "op": "hint", "puzzle": document, "entries": [], "limit": 1 })),
            unavailable
        );
        let error = hint_digits(&decode(&document), &[], DEFAULT_NODE_LIMIT)
            .expect_err("no hint with run clues");
        assert_eq!(error.path(), "puzzle.rules.shading");
        assert_eq!(error.problem(), HINTS_UNAVAILABLE);
    }
    // A request with a field of no hint request is still told so first.
    let response = request(&json!({
        "op": "hint", "puzzle": linked.document(), "entries": [], "answer": {},
    }));
    assert_eq!(
        response,
        json!({ "status": "error", "message": "request: unknown field \"answer\"" })
    );

    // Without shading, version 13 gets the hints of version 12.
    let cases = [
        (Reference::new(4, true, &linked.givens), vec![]),
        (Reference::new(4, true, &linked.givens), vec![(1, 2)]),
        (Reference::written(4, true, "123............."), vec![]),
        (
            Reference::new(4, false, &[]).grouped(&[&[0, 5, 10, 15]]),
            vec![(0, 1), (5, 2), (10, 3)],
        ),
        (Reference::written(9, true, CROSSING_NINE), vec![]),
        (Reference::new(4, true, &[(0, 1)]), vec![(1, 1)]),
    ];
    for (reference, entries) in cases {
        let entries: Vec<Value> = entries
            .into_iter()
            .map(|(cell, digit): (usize, u8)| json!([cell, digit]))
            .collect();
        let twelve = if reference.groups.is_some() {
            reference.clone()
        } else {
            reference.grouped(&[])
        };
        let thirteen = twelve.shaded(None);
        assert_eq!(thirteen.document()["version"], 13);
        let hint = |reference: &Reference| {
            request(&json!({
                "op": "hint", "puzzle": reference.document(), "entries": entries,
            }))
        };
        let response = hint(&thirteen);
        assert_eq!(response, hint(&twelve), "{reference:?}");
        assert!(
            response["status"] == "hint" || response["status"] == "no-hint",
            "{response}"
        );
    }
}

#[test]
fn a_version_13_puzzle_without_shading_is_searched_as_version_12_is() {
    let cases = [
        Reference::new(4, true, &[(0, 1), (2, 4), (6, 1)]).grouped(&[]),
        Reference::new(4, false, &[]).grouped(&[&[0, 5, 10, 15], &[3, 6]]),
        Reference::new(4, true, &[(0, 1), (1, 1)]).grouped(&[]),
        Reference::written(9, true, CROSSING_NINE).grouped(&[]),
        Reference::written(9, true, CROSSING_NINE).grouped(&[
            &[0, 10, 20, 30, 40, 50, 60, 70, 80],
            &[8, 16, 24, 32, 40, 48, 56, 64, 72],
        ]),
        Reference::new(9, true, &[]).grouped(&[]),
    ];
    for twelve in cases {
        let thirteen = twelve.shaded(None);
        for limit in [0, 1, 2, 5, 13, 40, 200, 5_000, DEFAULT_NODE_LIMIT] {
            let earlier = analyze(&twelve, limit);
            let later = analyze(&thirteen, limit);
            assert_eq!(earlier, later, "{twelve:?} at {limit}");
        }
    }
}

/// The run clues a full 9 by 9 board gives every line when some digits
/// shade.
fn nine_clues(answer: &[u8], digits: &[u8]) -> Shading {
    let shaded: Vec<bool> = answer.iter().map(|digit| digits.contains(digit)).collect();
    let (rows, columns) = clues_of(9, &shaded);
    Shading {
        rows: rows.into_iter().map(Some).collect(),
        columns: columns.into_iter().map(Some).collect(),
        digits: Some(digits.to_vec()),
    }
}

#[test]
fn run_clues_settle_a_nine_by_nine_puzzle_its_givens_leave_open() {
    let answer = cells_of(CROSSING_NINE_ANSWER);
    let open = Reference::written(9, true, CROSSING_NINE);
    assert_eq!(open.status(), "multiple");
    assert_eq!(analyze(&open, DEFAULT_NODE_LIMIT).status, Status::Multiple);

    // The runs of the even digits of one answer narrow the boards down to
    // three, and those of 1, 5 and 6 to that answer alone.
    let even = open.shaded(Some(nine_clues(&answer, &[2, 4, 6, 8])));
    let three = even.answers(4);
    assert_eq!(three.len(), 3);
    assert!(three.contains(&answer));
    let found = settled(&even, 3);
    assert!(
        found
            .solutions
            .iter()
            .all(|found| three.contains(&board(found)))
    );

    let shading = nine_clues(&answer, &[1, 5, 6]);
    let clued = open.shaded(Some(shading.clone()));
    assert_eq!(clued.answers(2), std::slice::from_ref(&answer));
    let found = settled(&clued, 1);
    assert_eq!(board(&found.solutions[0]), answer);
    // A few choices are enough, and fewer are never settled wrongly.
    assert_eq!(analyze(&clued, 200), found);
    sound_under_budgets(&clued, [0, 1, 2, 3, 5, 8, 13, 40, 200]);
    sound_under_budgets(&even, [0, 1, 2, 3, 5, 8, 13, 40, 200]);

    // One run made longer than the answer has leaves nothing, and a row
    // shaded from end to end, where every row holds three digits that
    // shade, is ruled out before any choice.
    let mut longer = shading.clone();
    let row = longer.rows[0].as_mut().expect("a clue");
    row[0] += 1;
    let none = open.shaded(Some(longer));
    assert_eq!(none.status(), "none");
    settled(&none, 0);
    let mut full = shading;
    full.rows[4] = Some(vec![9]);
    assert_eq!(analyze(&open.shaded(Some(full)), 0).status, Status::None);
}

#[test]
fn a_blank_nine_by_nine_with_run_clues_is_settled_within_the_default_budget() {
    let answer = cells_of(CROSSING_NINE_ANSWER);
    let blank = Reference::new(9, true, &[]);
    // No givens at all: the clues of every line narrow the search enough
    // to find two boards, or the lack of a second, well inside the budget.
    for digits in [
        &[2_u8, 4, 6, 8][..],
        &[1],
        &[1, 2, 3],
        &[5, 9],
        &[1, 2, 3, 4, 5, 6, 7, 8],
    ] {
        let reference = blank.shaded(Some(nine_clues(&answer, digits)));
        let found = analyze(&reference, 20_000);
        assert_ne!(found.status, Status::Inconclusive, "{digits:?}");
        assert_ne!(found.status, Status::None, "{digits:?}");
        assert_eq!(found, analyze(&reference, DEFAULT_NODE_LIMIT), "{digits:?}");
        // One choice is not enough to tell, and is not taken for an answer.
        assert_eq!(analyze(&reference, 1).status, Status::Inconclusive);
    }
    // Clues on a few lines only, and clues that contradict each other
    // across lines, which no single line shows.
    let mut few = nine_clues(&answer, &[2, 4, 6, 8]);
    for line in [1, 2, 4, 5, 7] {
        few.rows[line] = None;
        few.columns[line] = None;
    }
    let reference = blank.shaded(Some(few));
    assert_eq!(analyze(&reference, 20_000).status, Status::Multiple);

    // Rows 1 and 2 shade columns A to C, so with three digits shading no
    // box holds them all: every line fits, and the board does not.
    let mut lines = ["-"; 9];
    (lines[0], lines[1], lines[2]) = ("3", "3", "3");
    let crossed = blank.shaded(Some(Shading::written(&lines, &["3"; 9], Some(&[1, 2, 3]))));
    let found = analyze(&crossed, DEFAULT_NODE_LIMIT);
    assert_eq!(found.status, Status::None);
}

#[test]
fn independent_shading_on_a_nine_by_nine_is_searched_beside_the_digits() {
    let answer = cells_of(CROSSING_NINE_ANSWER);
    let unique = Reference::written(9, true, CROSSING_NINE).grouped(&[
        &[0, 10, 20, 30, 40, 50, 60, 70, 80],
        &[8, 16, 24, 32, 40, 48, 56, 64, 72],
    ]);
    assert_eq!(unique.answers(2), std::slice::from_ref(&answer));

    // A picture every line of which is clued, drawn from the even digits
    // of the answer but no longer tied to them.
    let mut picture = nine_clues(&answer, &[2, 4, 6, 8]);
    picture.digits = None;
    let reference = unique.shaded(Some(picture.clone()));
    let ways = reference.shadings(2).len();
    assert!(ways >= 1);
    let found = settled(&reference, ways);
    assert_eq!(board(&found.solutions[0]), answer);
    sound_under_budgets(&reference, [0, 1, 2, 3, 5, 8, 13, 40, 200, 5_000]);

    // The digits are searched first: with several boards the first two are
    // reported beside one shading.
    let open = Reference::written(9, true, CROSSING_NINE).shaded(Some(picture.clone()));
    let found = analyze(&open, DEFAULT_NODE_LIMIT);
    assert_eq!(found.status, Status::Multiple);
    assert_ne!(board(&found.solutions[0]), board(&found.solutions[1]));
    assert_eq!(found.solutions[0].shaded, found.solutions[1].shaded);

    // A picture no shading holds leaves no answer whatever the digits are,
    // and so do digits no board holds whatever the picture is. Neither
    // waits for the other search to finish.
    let mut broken = picture.clone();
    broken.rows[0] = Some(vec![9]);
    broken.columns[0] = Some(Vec::new());
    let blank = Reference::new(9, true, &[]);
    assert_eq!(analyze(&blank.shaded(Some(broken)), 1).status, Status::None);
    let clash = Reference::new(9, true, &[(0, 5), (8, 5)]);
    let free = Shading::written(&["-"; 9], &["-"; 9], None);
    assert_eq!(
        analyze(&clash.shaded(Some(free.clone())), 1).status,
        Status::None
    );

    // A blank board has more boards than a small budget can tell apart
    // from one, with any shading.
    let blank_free = blank.shaded(Some(free));
    assert_eq!(analyze(&blank_free, 3).status, Status::Inconclusive);
    assert_eq!(
        analyze(&blank_free, DEFAULT_NODE_LIMIT).status,
        Status::Multiple
    );
}
