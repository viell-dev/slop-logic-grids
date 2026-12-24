//! The meaning of every piece, on a board that was worked out by hand.
mod cases;

use cases::{answer, board, cells, digit, digits, first, steps};
use logic_grids_rules::{Piece, Puzzle, What, check};
use serde_json::{Value, json};
use std::collections::HashSet;

/// Whether this holds on the board, or what is wrong with it.
fn try_with(rules: &[Value], must: &Value) -> Result<bool, String> {
    let mut file = board();
    file["rules"] = rules
        .iter()
        .cloned()
        .chain([json!({ "must": must })])
        .collect();
    let puzzle = Puzzle::read(&file.to_string());
    let puzzle =
        puzzle.map_err(|problems| problems.into_iter().map(|one| one.text).collect::<String>())?;
    let broken = check(&puzzle, &answer(&puzzle), &|| false).expect("nothing stops this");
    let own = What::Rule(rules.len());
    assert!(
        broken.iter().all(|one| one.what == own),
        "{must}: {broken:?}"
    );
    Ok(broken.is_empty())
}
#[track_caller]
fn holds(must: &Value) -> bool {
    try_with(&[], must).unwrap_or_else(|text| panic!("{must}: {text}"))
}
#[track_caller]
fn refused(must: &Value, because: &str) {
    let text = try_with(&[], must).expect_err("this does not fit together");
    assert!(text.contains(because), "{must}: {text}");
}

#[test]
fn numbers() {
    for (tree, value) in cases::numbers() {
        assert!(holds(&json!(["=", tree, value])), "{tree} is {value}");
        assert!(!holds(&json!(["=", tree, value + 1])), "{tree} is {value}");
    }
}
#[test]
fn truths() {
    for (tree, value) in cases::truths() {
        assert_eq!(holds(&tree), value, "{tree}");
        assert_eq!(holds(&json!(["not", tree])), !value, "not {tree}");
    }
}
#[test]
fn a_missing_number() {
    for (tree, value) in cases::missing() {
        let without = json!(["where", "w", cells(), ["not", ["has", "digit", "w"]]]);
        assert_eq!(holds(&json!(["all", "m", without, tree])), value, "{tree}");
    }
}

#[test]
fn a_number_that_is_missing_among_others_is_not_ignored() {
    let nothing = json!(["where", "w", cells(), false]);
    for must in [
        json!(["=", ["sum", "c", cells(), digit("c")], 9]),
        json!(["=", ["most", "c", cells(), digit("c")], 3]),
        json!([
            "distinct",
            "c",
            ["given", "cage"],
            ["sum", "d", ["at", "c", "cell"], digit("d")]
        ]),
        json!(["=", ["least", "c", nothing, digit("c")], 0]),
        json!([">", ["different", "c", cells(), digit("c")], 0]),
        json!(["=", ["product", "c", cells(), digit("c")], 12]),
    ] {
        assert!(!holds(&must), "{must}");
    }
}

#[test]
fn nothing_is_found_nowhere() {
    let nowhere = json!(["first", ["where", "w", cells(), false]]);
    for must in [
        json!(["has", "digit", nowhere]),
        json!(["value", "shade", nowhere]),
        json!(["=", digit(nowhere.clone()), digit(nowhere.clone())]),
        json!(["in", nowhere, cells()]),
    ] {
        assert!(!holds(&must), "{must}");
    }
    assert!(holds(&json!([
        "=",
        0,
        ["count", "c", ["at", nowhere, "cell"]]
    ])));
    assert!(holds(&json!(["=", 0, ["count", "c", nowhere]])));
}

#[test]
fn what_does_not_fit_is_refused() {
    let one = |count: Value| json!(["=", 1, ["count", "c", count]]);
    let corner = json!(["first", ["every", "corner"]]);
    let row = json!(["first", ["lines", "row"]]);
    let shaded = json!(["where", "w", cells(), ["value", "shade", "w"]]);
    let right = json!(["direction", "right"]);
    for (must, because) in [
        (
            json!(["has", "digit", ["first", shaded]]),
            "depends on the answer",
        ),
        (
            json!(["=", ["rest", 5, ["value", "total"]], 0]),
            "cannot depend on the answer",
        ),
        (
            json!(["in", first(), ["every", "side"]]),
            "never a cell among sides",
        ),
        (
            json!(["connected", "s", ["every", "side"]]),
            "Say which one is meant",
        ),
        (
            json!(["connected", "c", cells(), true, "at a cell"]),
            "not at a cell",
        ),
        (json!(["connected", "l", ["lines", "row"]]), "not lines"),
        (
            one(json!(["at", ["first", ["areas", "yard"]], "side"])),
            "depends on the answer",
        ),
        (
            one(json!(["area", "yard", ["first", ["every", "side"]]])),
            "Only a cell",
        ),
        (
            one(json!(["ray", corner, right, "cell"])),
            "not from a corner",
        ),
        (
            one(json!(["ray", first(), first(), "cell"])),
            "direction is needed",
        ),
        (
            one(json!(["ray", first(), ["direction", "up right"], "cell"])),
            "There are: right, left, down, up",
        ),
        (
            json!(["=", 1, steps(first(), true, corner.clone())]),
            "never lead to a corner",
        ),
        (
            one(json!(["before", corner, cells()])),
            "never a corner among cells",
        ),
        (
            json!(["same shape", cells(), ["every", "side"], "moved"]),
            "not sides",
        ),
        (
            json!(["shape on", ["every", "side"], "clue", "moved"]),
            "not sides",
        ),
        (
            json!(["in", ["opposite", row, first()], ["lines", "row"]]),
            "not a line",
        ),
        (one(json!(["at", first(), "direction"])), "no directions"),
    ] {
        refused(&must, because);
    }
}

#[test]
fn a_rule_can_ask_about_another_one() {
    let sum = json!(["sum", "c", ["at", "g", "cell"], digit("c")]);
    let cage = json!({
        "name": "cage", "claim": true, "each": ["g", ["given", "cage"]],
        "must": ["=", ["value", "sum", "g"], sum],
    });
    let ask = |must| try_with(std::slice::from_ref(&cage), &must).unwrap();
    // The first cage holds 1 and 2. A digit is missing in the second one.
    assert!(ask(json!([
        "=",
        1,
        ["count", "g", ["given", "cage"], ["holds", "cage", "g"]]
    ])));
    assert!(!ask(json!([
        "all",
        "g",
        ["given", "cage"],
        ["holds", "cage", "g"]
    ])));
    assert!(ask(json!([
        "=",
        1,
        [
            "count",
            "g",
            ["about", "cage"],
            ["not", ["holds", "cage", "g"]]
        ]
    ])));
    let whole = json!({ "name": "whole", "claim": true, "must": true });
    let text = try_with(&[whole], &json!(["some", "g", ["about", "whole"], true])).unwrap_err();
    assert!(text.contains("whole puzzle"), "{text}");
}

#[test]
fn a_rule_can_speak_about_one_place() {
    let one =
        json!({ "name": "one", "claim": true, "each": ["c", ["first", digits()]], "must": true });
    let must = json!(["=", 1, ["count", "c", ["about", "one"]]]);
    let text = try_with(std::slice::from_ref(&one), &must).unwrap_err();
    assert!(text.contains("depends on the answer"), "{text}");
    let mut one = one;
    one["each"] = json!(["c", first()]);
    assert_eq!(try_with(&[one], &must), Ok(true));
}

fn names(tree: &Value, found: &mut HashSet<String>) {
    if let Value::Array(list) = tree {
        found.extend(list.first().and_then(Value::as_str).map(Into::into));
        for part in list {
            names(part, found);
        }
    }
}
#[test]
fn every_piece_is_tested_here() {
    let mut used = HashSet::from(["holds".into(), "about".into()]);
    for (tree, _) in cases::numbers() {
        names(&tree, &mut used);
    }
    for (tree, _) in cases::truths() {
        names(&tree, &mut used);
    }
    let missing: Vec<_> = Piece::ALL
        .iter()
        .filter(|piece| !used.contains(piece.name()))
        .collect();
    assert!(missing.is_empty(), "{missing:?}");
}
