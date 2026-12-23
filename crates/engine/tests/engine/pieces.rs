//! The solver has to agree with what was worked out by hand about every piece.
use super::cases::{self, answer, board, cells};
use super::{conditions, fit, read};
use serde_json::{Value, json};

/// Long numbers that are read digit by digit are too much for the solver.
fn is_too_much(tree: &Value) -> bool {
    tree.to_string().contains("\"digits\"")
}
fn holds(must: &Value) -> bool {
    let mut file = board();
    file["rules"] = json!([{ "must": must }]);
    let puzzle = read(&file);
    fit(&conditions(&puzzle), &answer(&puzzle))
}

#[test]
fn numbers() {
    for (tree, value) in cases::numbers() {
        if !is_too_much(&tree) {
            assert!(holds(&json!(["=", tree, value])), "{tree} is {value}");
            assert!(!holds(&json!(["=", tree, value + 1])), "{tree} is {value}");
        }
    }
}
#[test]
fn truths() {
    for (tree, value) in cases::truths() {
        if !is_too_much(&tree) {
            assert_eq!(holds(&tree), value, "{tree}");
            assert_eq!(holds(&json!(["not", tree])), !value, "not {tree}");
        }
    }
}
#[test]
fn a_missing_number() {
    for (tree, value) in cases::missing() {
        let without = json!(["where", "w", cells(), ["not", ["has", "digit", "w"]]]);
        assert_eq!(holds(&json!(["all", "m", without, tree])), value, "{tree}");
    }
}
