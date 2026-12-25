//! What each place can hold.
use super::puzzle;
use logic_grids_engine::json;
use serde_json::{Value, json};
use std::cell::Cell;

/// Three different digits in a row. The first cell has a dot, so there is no 3 in it.
fn row(change: &Value) -> String {
    let mut file = puzzle(
        ("square", 3, 1),
        &json!({
            "layers": { "digit": { "on": "cell", "from": 1, "to": 3 } },
            "marks": { "dot": { "on": "cell", "at": ["f:0,0"] } },
            "rules": [
                { "must": ["distinct", "c", ["every", "cell"], ["value", "digit", "c"]] },
                { "each": ["c", ["given", "dot"]], "must": ["<", ["value", "digit", "c"], 3] },
            ],
        }),
    );
    for (name, value) in change.as_object().unwrap() {
        file[name] = value.clone();
    }
    file.to_string()
}
fn possible(file: &str) -> Value {
    json::possible(file, &|| false, &mut |_| {})
}

#[test]
fn a_place_tells_everything_that_it_holds_in_some_answer() {
    let digits = json!({ "f:0,0": { "can": [1, 2] }, "f:1,0": { "can": [1, 2, 3] }, "f:2,0": { "can": [1, 2, 3] } });
    assert_eq!(
        possible(&row(&json!({}))),
        json!({ "verdict": "known", "layers": { "digit": digits } })
    );
    // A printed place has nothing to tell.
    let printed = json!({ "known": { "digit": { "f:0,0": 2 } } });
    assert_eq!(
        possible(&row(&printed))["layers"]["digit"],
        json!({ "f:1,0": { "can": [1, 3] }, "f:2,0": { "can": [1, 3] } })
    );
}
#[test]
fn an_empty_place_and_a_yes_or_no_count_as_well() {
    // One of two cells is shaded, and the digit is in the other one.
    let shaded = |c: &str| json!(["value", "shade", c]);
    let file = puzzle(
        ("square", 2, 1),
        &json!({
            "layers": {
                "digit": { "on": "cell", "from": 1, "to": 1, "empty": true },
                "shade": { "on": "cell" },
                "secret": { "on": "cell", "hidden": true },
            },
            "rules": [
                { "must": ["=", 1, ["count", "c", ["every", "cell"], shaded("c")]] },
                { "each": ["c", ["every", "cell"]], "must": ["=", ["has", "digit", "c"], ["not", shaded("c")]] },
            ],
        }),
    );
    let digit = json!({ "can": [1, null] });
    let shade = json!({ "can": [false, true] });
    assert_eq!(
        possible(&file.to_string()),
        json!({ "verdict": "known", "layers": {
            "digit": { "f:0,0": digit, "f:1,0": digit },
            "shade": { "f:0,0": shade, "f:1,0": shade },
        } })
    );
}
#[test]
fn without_any_answer_there_is_nothing_for_any_place() {
    let printed = json!({ "known": { "digit": { "f:0,0": 3 } } });
    let nothing = json!({ "can": [] });
    assert_eq!(
        possible(&row(&printed)),
        json!({ "verdict": "known", "layers": { "digit": { "f:1,0": nothing, "f:2,0": nothing } } })
    );
}
#[test]
fn a_file_with_problems_says_so() {
    let gap = row(&json!({ "rules": [{ "must": null }] }));
    assert_eq!(possible(&gap), json::prove(&gap, &|| false));
    assert!(possible(&gap)["problems"].is_array());
}

/// Whether everything that is known fits the end, and what isn't known is said to be open.
fn is_part_of(known: &Value, end: &Value) -> bool {
    let list = |one: &Value, name: &str| one[name].as_array().cloned().unwrap_or_default();
    let places = end["digit"].as_object().unwrap();
    known["digit"].as_object().unwrap().len() == places.len()
        && places.iter().all(|(place, end)| {
            let known = &known["digit"][place];
            let (can, open, end) = (list(known, "can"), list(known, "open"), list(end, "can"));
            can.iter().all(|one| end.contains(one))
                && end
                    .iter()
                    .all(|one| can.contains(one) || open.contains(one))
        })
}
#[test]
fn what_is_known_stays_true_wherever_it_is_stopped() {
    let file = row(&json!({}));
    let end = possible(&file);
    let mut told = 0;
    for last in 1.. {
        let asked = Cell::new(0);
        let stop = || {
            asked.set(asked.get() + 1);
            asked.get() >= last
        };
        let mut hear = |known: &dyn Fn() -> Value| {
            assert!(is_part_of(&known(), &end["layers"]));
            told += 1;
        };
        let said = json::possible(&file, &stop, &mut hear);
        assert!(is_part_of(&said["layers"], &end["layers"]), "{said}");
        if said["verdict"] == "known" {
            assert_eq!(said, end);
            break;
        }
        assert_eq!(said["verdict"], "stopped");
    }
    assert!(told > 0);
}
