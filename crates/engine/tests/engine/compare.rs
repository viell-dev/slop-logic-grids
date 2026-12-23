//! Whether two rules mean the same.
use super::{puzzle, read, within};
use logic_grids_engine::rules::{Answer, Halt, Puzzle};
use logic_grids_engine::{Difference, Found, Wordings, compare};
use serde_json::{Value, json};

fn ask(puzzle: &Puzzle, one: &[usize], other: &[usize]) -> Difference {
    let wordings = Wordings {
        one,
        other,
        granted: &[],
    };
    compare(puzzle, wordings, &within(60))
}
fn is_same(file: &Value) -> bool {
    let same = ask(&read(file), &[0], &[1]).is_none();
    same.unwrap_or_else(|why| panic!("{why:?}"))
}
/// The one example of a difference, in the form of a file.
fn example(puzzle: &Puzzle, found: &Found) -> Value {
    match found {
        Found::Example(answer) => answer.write(puzzle),
        _ => panic!("there is an example: {found:?}"),
    }
}

fn digits(grid: (&str, i32, i32), to: i32, rules: &Value) -> Value {
    let digit = json!({ "on": "cell", "from": 1, "to": to });
    puzzle(
        grid,
        &json!({ "layers": { "digit": digit }, "rules": rules }),
    )
}
fn digit(of: &Value) -> Value {
    json!(["value", "digit", of])
}

#[test]
fn a_dot_in_other_words_is_the_same_dot() {
    let cells = json!(["at", "s", "cell"]);
    let [x, y] = ["first", "last"].map(|which| digit(&json!([which, cells])));
    let [least, most] =
        ["least", "most"].map(|which| json!([which, "c", cells, digit(&json!("c"))]));
    let each = json!(["s", ["every", "inner side"]]);
    let double = json!({ "each": each, "must": ["=", most, ["*", 2, least]] });
    let sum = json!({ "each": each, "must": ["=", ["+", x, y], ["*", 3, ["apart", x, y]]] });
    assert!(is_same(&digits(("square", 3, 2), 9, &json!([double, sum]))));
}

#[test]
fn a_rule_that_only_looks_the_same_comes_with_an_example() {
    let [a, b] = ["first", "last"].map(|which| digit(&json!([which, ["every", "cell"]])));
    let apart = json!({ "must": [">=", ["apart", a, b], 5] });
    let sides =
        json!({ "must": ["and", ["!=", a, 5], ["!=", b, 5], ["!=", ["<", a, 5], ["<", b, 5]]] });
    let puzzle = read(&digits(("square", 2, 1), 9, &json!([apart, sides])));
    let difference = ask(&puzzle, &[0], &[1]);
    assert_eq!(difference.is_none(), Ok(false));
    // Digits that are five apart always lie on two sides of the 5, but not the other way around.
    assert_eq!(difference.only_one, Found::Nothing);
    let example = example(&puzzle, &difference.only_other);
    let [a, b] = ["f:0,0", "f:1,0"].map(|cell| example["digit"][cell].as_i64().unwrap());
    assert!((a - b).abs() < 5 && (a < 5) != (b < 5) && a != 5 && b != 5);
}

#[test]
fn it_depends_on_the_grid_what_a_rule_means() {
    // Four different digits in every two by two block, or no digit repeated a king's move away.
    let blocks = json!({
        "each": ["v", ["where", "w", ["every", "corner"], ["=", ["count", "x", ["at", "w", "cell"]], 4]]],
        "must": ["distinct", "c", ["at", "v", "cell"], digit(&json!("c"))],
    });
    let king = json!({
        "each": ["c", ["every", "cell"]],
        "must": ["all", "d", ["at", "c", "cell", "by side or corner"], ["!=", digit(&json!("c")), digit(&json!("d"))]],
    });
    let rules = json!([blocks, king]);
    assert!(is_same(&digits(("square", 4, 4), 5, &rules)));
    // In a single row there is no such block.
    assert!(!is_same(&digits(("square", 4, 1), 5, &rules)));
}

/// "One loop" as several rules, and the last of them in two ways.
fn loops(wide: i32, high: i32) -> Puzzle {
    let line = json!(["value", "line", "s"]);
    let at_corner = json!(["count", "s", ["at", "v", "side"], line]);
    let each = json!(["v", ["every", "corner"]]);
    read(&puzzle(
        ("square", wide, high),
        &json!({
            "layers": { "line": { "on": "side" } },
            "rules": [
                { "must": ["connected", "s", ["every", "side"], line, "at a corner"] },
                { "must": ["some", "s", ["every", "side"], line] },
                { "each": each, "must": ["or", ["=", at_corner, 0], ["=", at_corner, 2]] },
                { "each": each, "must": ["=", ["rest", at_corner, 2], 0] },
            ],
        }),
    ))
}
#[test]
fn several_rules_can_be_compared_with_several_others() {
    // Only a line that crosses itself tells them apart, and it needs two cells in both ways.
    let puzzle = loops(2, 2);
    let difference = ask(&puzzle, &[0, 1, 3], &[0, 1, 2]);
    assert_eq!(difference.only_other, Found::Nothing);
    let eight = example(&puzzle, &difference.only_one);
    let count = eight["line"].as_object().unwrap().values();
    assert_eq!(count.filter(|&on| on == true).count(), 8);
    assert_eq!(
        ask(&loops(3, 1), &[0, 1, 3], &[0, 1, 2]).is_none(),
        Ok(true)
    );
}

#[test]
fn what_is_granted_holds_on_both_sides() {
    let [a, b] = ["first", "last"].map(|which| digit(&json!([which, ["every", "cell"]])));
    let rules = json!([
        { "must": ["<", a, b], "claim": true },
        { "must": ["!=", a, b] },
        { "must": ["<=", a, b] },
    ]);
    let puzzle = read(&digits(("square", 2, 1), 3, &rules));
    assert_eq!(ask(&puzzle, &[0], &[1]).is_none(), Ok(false));
    let ask = |one: &[usize], other: &[usize], granted: &[usize]| {
        let wordings = Wordings {
            one,
            other,
            granted,
        };
        compare(&puzzle, wordings, &within(60)).is_none()
    };
    assert_eq!(ask(&[0], &[1], &[2]), Ok(true));
    // A rule that means the same as no rule at all says nothing new.
    assert_eq!(ask(&[2], &[], &[0]), Ok(true));
    assert_eq!(ask(&[0], &[], &[2]), Ok(false));
}

#[test]
fn what_is_printed_can_hide_a_difference() {
    let [a, b] = ["first", "last"].map(|which| digit(&json!([which, ["every", "cell"]])));
    let mut file = digits(
        ("square", 2, 1),
        3,
        &json!([{ "must": ["<", a, b] }, { "must": ["!=", a, b] }]),
    );
    file["known"] = json!({ "digit": { "f:0,0": 1 } });
    assert!(is_same(&file));
    let difference = ask(&read(&file).unprinted(), &[0], &[1]);
    assert_eq!(difference.is_none(), Ok(false));
}

#[test]
fn a_search_that_was_stopped_tells_nothing() {
    let puzzle = loops(2, 2);
    let wordings = Wordings {
        one: &[0, 1, 3],
        other: &[0, 1, 2],
        granted: &[],
    };
    let Difference {
        only_one,
        only_other,
    } = compare(&puzzle, wordings, &|| true);
    for found in [&only_one, &only_other] {
        assert!(matches!(found, Found::Unknown(why) if why.why == Halt::Stopped));
    }
    let difference = |only_one: &Found, only_other: &Found| Difference {
        only_one: only_one.clone(),
        only_other: only_other.clone(),
    };
    let example = Found::Example(Answer(vec![]));
    for other in [&Found::Nothing, &only_other] {
        assert!(difference(&only_one, other).is_none().is_err());
        assert!(difference(other, &only_one).is_none().is_err());
        assert_eq!(difference(&example, other).is_none(), Ok(false));
        assert_eq!(difference(other, &example).is_none(), Ok(false));
    }
}
