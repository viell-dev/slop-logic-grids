//! Verdicts on whole puzzles.
use super::{puzzle, read, verdict, within};
use logic_grids_engine::rules::{Answer, Entry, Halt, Puzzle, Spot, check};
use logic_grids_engine::solver::Model;
use logic_grids_engine::{Judgement, Verdict, judge, prove, translate};
use serde_json::{Value, json};
use std::cell::Cell;
use std::time::{Duration, Instant};

fn load(name: &str) -> Value {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/puzzles");
    let text = std::fs::read_to_string(format!("{folder}/{name}.json")).unwrap();
    serde_json::from_str(&text).unwrap()
}
fn rules(file: &mut Value) -> &mut Vec<Value> {
    file["rules"].as_array_mut().unwrap()
}
fn with_rule(mut file: Value, rule: Value) -> Value {
    rules(&mut file).push(rule);
    file
}
/// What the player sees, in the order of the grid.
fn shown(puzzle: &Puzzle, answer: &Answer) -> String {
    let show = |entry: &Option<Entry>| match entry {
        Some(Entry::Number(number)) => number.to_string(),
        Some(Entry::Truth(true)) => "#".into(),
        Some(Entry::Truth(false)) => ".".into(),
        None => "-".into(),
    };
    let entries: Vec<_> = answer.seen(puzzle).0.iter().flatten().map(show).collect();
    entries.join(" ")
}

/// The answers were checked by hand against the rules of each puzzle. The wrong sign of the campers
/// is the one of the first column.
const PUZZLES: [(&str, &str); 3] = [
    ("dots-and-shade", "1 2 3 - 2 - 1 3 - 3 2 1 3 1 - 2"),
    ("rosettes", "4 6 2 5 2 4 1 3 5 1 5 3 6 4 2 6"),
    (
        "campers",
        "# . . # . . . . . . . . . . . # . . . # . . # . .",
    ),
];

#[test]
fn a_puzzle_has_exactly_one_answer() {
    for (name, right) in PUZZLES {
        let puzzle = read(&load(name));
        let Verdict::One(answer) = prove(&puzzle, &within(60)) else {
            panic!("{name} has one answer");
        };
        assert_eq!(shown(&puzzle, &answer), right);
        assert_eq!(check(&puzzle, &answer, &|| false), Ok(vec![]));
    }
}
#[test]
fn a_puzzle_has_no_answer_when_a_rule_contradicts_the_others() {
    for (name, _) in PUZZLES {
        let file = with_rule(load(name), json!({ "must": ["=", 1, 2] }));
        assert_eq!(verdict(&file), Verdict::None, "{name}");
    }
}
#[test]
fn a_puzzle_has_more_answers_without_its_last_rule() {
    for (name, _) in PUZZLES {
        let mut file = load(name);
        rules(&mut file).pop();
        let puzzle = read(&file);
        let Verdict::More(one, other) = prove(&puzzle, &within(60)) else {
            panic!("{name} has more answers then");
        };
        assert_ne!(shown(&puzzle, &one), shown(&puzzle, &other));
    }
}
#[test]
fn nothing_is_said_about_a_puzzle_when_the_caller_stops() {
    for (name, _) in PUZZLES {
        let verdict = prove(&read(&load(name)), &|| true);
        let Verdict::Unknown { why, found: None } = verdict else {
            panic!("{name} can't be known: {verdict:?}");
        };
        assert_eq!(why.why, Halt::Stopped);
    }
}

/// What comes out when the caller stops at the first question whether to go on, at the second, and
/// so on, until there are no more questions.
fn stopped_at_each<T>(work: impl Fn(&dyn Fn() -> bool) -> T) -> Vec<T> {
    let mut all = vec![];
    for last in 1.. {
        let asked = Cell::new(0);
        let stop = || {
            asked.set(asked.get() + 1);
            asked.get() >= last
        };
        all.push(work(&stop));
        if asked.get() < last {
            break;
        }
    }
    all
}
#[test]
fn stopping_never_changes_what_is_said() {
    let mut contradicts = load("campers");
    rules(&mut contradicts).push(json!({ "must": ["=", 1, 2] }));
    let mut open = load("campers");
    rules(&mut open).pop();
    for file in [load("campers"), contradicts, open] {
        let puzzle = read(&file);
        let right = prove(&puzzle, &within(60));
        let all = stopped_at_each(|stop| prove(&puzzle, stop));
        let (whole, early) = all.split_last().unwrap();
        assert_eq!(*whole, right);
        assert!(early.len() > 3, "it asks now and then");
        for verdict in early {
            let Verdict::Unknown { why, found } = verdict else {
                panic!("it can't know that yet: {verdict:?}");
            };
            assert_eq!(why.why, Halt::Stopped);
            if let (Verdict::One(right), Some(found)) = (&right, found) {
                assert_eq!(right.seen(&puzzle), found.seen(&puzzle));
            }
        }
    }
}

fn conditions(must: &Value) -> Model {
    let mut file = load("dots-and-shade");
    rules(&mut file).truncate(3);
    let file = with_rule(
        file,
        json!({ "each": ["s", ["given", "dot"]], "must": must }),
    );
    translate(&read(&file), true, &|| false).unwrap().model
}
#[test]
fn a_rule_in_other_words_becomes_the_same_conditions() {
    let digit = |of: Value| json!(["value", "digit", of]);
    let [x, y] = ["first", "last"].map(|which| digit(json!([which, ["at", "s", "cell"]])));
    let smaller = json!(["least", "c", ["at", "s", "cell"], digit(json!("c"))]);
    let ways = json!(["every", "direction"]);
    let square = json!([
        "product",
        "k",
        ways,
        ["either", ["<=", ["position", "k", ways], 2], smaller, 1]
    ]);
    let original = conditions(&load("dots-and-shade")["rules"][3]["must"]);
    for same in [
        json!(["or", ["=", x, ["*", 2, y]], ["=", y, ["*", 2, x]]]),
        // Their product is twice the square of the smaller one.
        json!(["=", ["*", x, y], ["*", 2, square]]),
        // They are as far apart as the smaller one is from zero.
        json!([
            "and",
            ["has", "digit", ["first", ["at", "s", "cell"]]],
            ["=", ["apart", x, y], smaller]
        ]),
    ] {
        assert_eq!(conditions(&same), original, "{same}");
    }
    assert_ne!(conditions(&json!(["=", ["apart", x, y], 1])), original);
}

/// The colours of three cells in a row that get past these rules.
fn passing(rules: &Value) -> Vec<String> {
    let numbers = |colours: &[i32; 3]| json!({ "f:0,0": colours[0], "f:1,0": colours[1], "f:2,0": colours[2] });
    let all = (0..8).map(|k| [1 + (k >> 2 & 1), 1 + (k >> 1 & 1), 1 + (k & 1)]);
    let passes = |colours: &[i32; 3]| {
        let rest = json!({
            "layers": { "colour": { "on": "cell", "values": [1, 2] } },
            "known": { "colour": numbers(colours) },
            "rules": rules,
        });
        let puzzle = read(&puzzle(("square", 3, 1), &rest));
        let row = colours.iter().map(|&colour| Some(Entry::Number(colour)));
        let broken = check(&puzzle, &Answer(vec![row.collect()]), &|| false).unwrap();
        let verdict = prove(&puzzle, &within(60));
        assert_eq!(matches!(verdict, Verdict::One(_)), broken.is_empty());
        assert_eq!(verdict == Verdict::None, !broken.is_empty());
        broken.is_empty()
    };
    all.filter(passes)
        .map(|colours| colours.map(|colour| colour.to_string()).concat())
        .collect()
}
/// A clue says that the colour changes at both steps between three cells, and it has to be wrong.
#[test]
fn one_wrong_step_makes_a_clue_wrong() {
    let colour = |which: &str| json!(["value", "colour", [which, ["at", "s", "cell"]]]);
    let step = json!(["!=", colour("first"), colour("last")]);
    let sides = json!(["every", "inner side"]);
    let whole = passing(&json!([
        { "name": "changes", "claim": true, "must": ["all", "s", sides, step] },
        { "must": ["not", ["holds", "changes"]] },
    ]));
    assert_eq!(whole, ["111", "112", "122", "211", "221", "222"]);
    // That is not the same as every step being wrong.
    let each = passing(&json!([
        { "name": "changes", "claim": true, "each": ["s", sides], "must": step },
        { "each": ["s", sides], "must": ["not", ["holds", "changes", "s"]] },
    ]));
    assert_eq!(each, ["111", "222"]);
}

/// Four cells in a row. A number says how large the area of its cell is, and the player draws the
/// walls.
fn row(clues: &Value, more: &[Value]) -> Value {
    let size = json!(["count", "x", ["area", "room", "c"]]);
    let rule =
        json!({ "each": ["c", ["given", "clue"]], "must": ["=", ["value", "clue", "c"], size] });
    let rules: Vec<_> = std::iter::once(&rule).chain(more).collect();
    let rest = json!({
        "layers": { "wall": { "on": "inner side" } },
        "marks": { "clue": { "on": "cell", "at": clues } },
        "areas": { "room": { "walls": "wall" } },
        "rules": rules,
    });
    puzzle(("square", 4, 1), &rest)
}
/// The walls of the only answer.
fn walls(file: &Value) -> Vec<String> {
    let Verdict::One(answer) = verdict(file) else {
        panic!("{file} has one answer");
    };
    let puzzle = read(file);
    let drawn = |(k, entry): (usize, &Option<Entry>)| {
        let drawn = *entry == Some(Entry::Truth(true));
        drawn.then(|| puzzle.grid().names[Spot::Side][k].clone())
    };
    answer.0[0].iter().enumerate().filter_map(drawn).collect()
}
#[test]
fn numbers_divide_a_row_into_areas() {
    let ends = json!({ "f:0,0": 1, "f:3,0": 3 });
    assert_eq!(walls(&row(&ends, &[])), ["e:1,0,W"]);
    // It doesn't matter which cell of an area has the number.
    for cell in ["f:1,0", "f:2,0"] {
        assert_eq!(
            walls(&row(&json!({ "f:0,0": 1, cell: 3 }), &[])),
            ["e:1,0,W"]
        );
    }
    let second = json!(["last", ["at", ["first", ["every", "inner side"]], "cell"]]);
    let joined =
        [json!({ "must": ["in", ["first", ["every", "cell"]], ["area", "room", second]] })];
    assert_eq!(verdict(&row(&ends, &joined)), Verdict::None);
    assert_eq!(walls(&row(&json!({ "f:3,0": 2 }), &joined)), ["e:2,0,W"]);
    let little = verdict(&row(&json!({ "f:0,0": 1 }), &[]));
    assert!(matches!(little, Verdict::More(..)));
}

#[test]
fn numbers_that_grow_are_given_up_before_the_solver_miscounts() {
    for piece in ["digits", "product"] {
        let all = json!([piece, "c", ["every", "cell"], ["value", "digit", "c"]]);
        let file = with_rule(load("rosettes"), json!({ "must": ["=", 7, all] }));
        let Verdict::Unknown { why, found: None } = verdict(&file) else {
            panic!("{piece} grows too large");
        };
        assert!(matches!(why.why, Halt::CannotSay(_)));
        assert_eq!(why.rule, Some(3));
    }
}
#[test]
fn rules_that_take_long_to_translate_can_be_stopped() {
    let group = |layer: &str| json!(["where", "x", ["every", "cell"], ["value", layer, "x"]]);
    let rest = json!({
        "layers": { "shade": { "on": "cell" }, "dot": { "on": "cell" } },
        "rules": [{ "must": ["same shape", group("shade"), group("dot"), "turned or flipped"] }],
    });
    let puzzle = read(&puzzle(("square", 40, 40), &rest));
    let start = Instant::now();
    let verdict = prove(&puzzle, &|| start.elapsed() > Duration::from_millis(200));
    let Verdict::Unknown { why, found: None } = verdict else {
        panic!("nobody has seen an answer: {verdict:?}");
    };
    assert_eq!(why.why, Halt::Stopped);
    // It asks far more often than that, but a busy computer can be slow.
    assert!(start.elapsed() < Duration::from_secs(5));
}

#[test]
fn hidden_choices_do_not_make_two_answers_out_of_one() {
    // Two tents beside two trees can belong to them in two ways, and the player sees one picture.
    let mut file = load("campers");
    file["grid"] = json!({ "kind": "square", "wide": 2, "high": 2 });
    file["marks"]["tree"]["at"] = json!(["f:0,0", "f:1,1"]);
    file["sets"]["sign"] = json!([]);
    let apart = "Tents do not touch each other, not even at a corner.";
    let wrong = "Exactly one sign is wrong.";
    rules(&mut file).retain(|rule| rule["text"] != apart && rule["text"] != wrong);
    assert_eq!(rules(&mut file).len(), 4);
    assert!(matches!(verdict(&file), Verdict::One(_)));
}
#[test]
fn an_answer_can_be_judged_without_its_hidden_choices() {
    let puzzle = read(&load("campers"));
    let Verdict::One(full) = prove(&puzzle, &within(60)) else {
        panic!("this has one answer");
    };
    // The paths come second. Whoever solves the puzzle never sees them.
    let mut made = full.clone();
    made.0[1].fill(None);
    assert_eq!(judge(&puzzle, &made, &within(60)), Judgement::Right);
    let stopped = judge(&puzzle, &made, &|| true);
    assert!(matches!(stopped, Judgement::Unknown(why) if why.why == Halt::Stopped));
    let mut wrong = made.clone();
    wrong.0[0][7] = Some(Entry::Truth(true));
    let judged = stopped_at_each(|stop| judge(&puzzle, &wrong, stop));
    let (whole, early) = judged.split_last().unwrap();
    assert_eq!(*whole, Judgement::Wrong);
    let unknown = |one: &Judgement| matches!(one, Judgement::Unknown(_));
    assert!(early.len() > 1 && early.iter().all(unknown));
    wrong.0[0][7] = None;
    assert_eq!(judge(&puzzle, &wrong, &within(60)), Judgement::Wrong);
}
#[test]
fn what_is_printed_belongs_to_an_answer() {
    let mut file = load("campers");
    file["known"] = json!({ "tent": { "f:0,0": true } });
    // Without its rules, nothing else is wrong with any answer.
    let campers = read(&file);
    let Verdict::One(mut made) = prove(&campers, &within(60)) else {
        panic!("this has one answer");
    };
    rules(&mut file).clear();
    let puzzle = read(&file);
    assert_eq!(judge(&puzzle, &made, &within(60)), Judgement::Right);
    made.0[0][0] = Some(Entry::Truth(false));
    assert_eq!(judge(&puzzle, &made, &within(60)), Judgement::Wrong);
}
#[test]
fn an_answer_without_hidden_choices_is_only_checked() {
    let puzzle = read(&load("rosettes"));
    let Verdict::One(right) = prove(&puzzle, &within(60)) else {
        panic!("this has one answer");
    };
    assert_eq!(judge(&puzzle, &right, &|| false), Judgement::Right);
    let mut wrong = right;
    wrong.0[0][0] = Some(Entry::Number(5));
    assert_eq!(judge(&puzzle, &wrong, &|| false), Judgement::Wrong);
    let stopped = judge(&puzzle, &wrong, &|| true);
    assert!(matches!(stopped, Judgement::Unknown(why) if why.why == Halt::Stopped));
}
