//! What an answer breaks, and what trying every answer gives.
use logic_grids_rules::{
    Answer, Draft, Entry, Halt, Puzzle, SoFar, What, check, check_draft, every_answer,
};
use serde_json::{Value, json};
use std::cell::Cell;

fn read(file: &Value) -> Puzzle {
    Puzzle::read(&file.to_string()).unwrap_or_else(|problems| panic!("{problems:?}"))
}
fn numbers(list: &[i32]) -> Vec<Option<Entry>> {
    list.iter()
        .map(|&number| Some(Entry::Number(number)))
        .collect()
}
/// Every row and column has the digits 1 to 3, and the first digit is printed.
fn latin() -> Value {
    json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 3 },
        "layers": { "digit": { "on": "cell", "from": 1, "to": 3 } },
        "known": { "digit": { "f:0,0": 1 } },
        "rules": [
            { "name": "odd", "claim": true, "must": false },
            { "each": ["l", ["lines", "any"]], "must": ["distinct", "c", ["at", "l", "cell"], ["value", "digit", "c"]] },
        ],
    })
}

#[test]
fn a_broken_answer_names_the_rules_and_the_places() {
    let puzzle = read(&latin());
    let broken = |digits: &[i32]| {
        let broken = check(&puzzle, &Answer(vec![numbers(digits)]), &|| false).unwrap();
        let places = |one: &[_]| {
            one.iter()
                .map(|&place| puzzle.name(place))
                .collect::<Vec<_>>()
        };
        broken
            .iter()
            .map(|one| (one.what, places(&one.places).join(", ")))
            .collect::<Vec<_>>()
    };
    let told = |what, places: &str| (what, places.to_string());
    assert_eq!(broken(&[1, 2, 3, 2, 3, 1, 3, 1, 2]), []);
    let swapped = [told(What::Rule(1), "row 1, column 2")];
    assert_eq!(broken(&[1, 3, 3, 2, 3, 1, 3, 1, 2]), swapped);
    // The printed digit has to stay, and a digit has to be one of 1 to 3.
    let printed = told(What::Layer(0), "f:0,0");
    assert_eq!(broken(&[2, 1, 3, 1, 3, 2, 3, 2, 1]), [printed]);
    let too_large = told(What::Layer(0), "f:2,2");
    assert_eq!(broken(&[1, 2, 3, 2, 3, 1, 3, 1, 4]), [too_large]);
}
#[test]
fn an_unfinished_answer_breaks_what_it_can_no_longer_obey() {
    let mut file = latin();
    file["layers"]["shade"] = json!({ "on": "cell" });
    let four = json!([
        "=",
        ["sum", "c", ["at", "l", "cell"], ["value", "digit", "c"]],
        4
    ]);
    let shaded = json!(["count", "c", ["at", "l", "cell"], ["value", "shade", "c"]]);
    let rules = file["rules"].as_array_mut().unwrap();
    rules.push(json!({ "each": ["l", ["lines", "row"]], "must": ["not", four] }));
    rules.push(json!({ "each": ["l", ["lines", "row"]], "must": ["=", 1, shaded] }));
    let puzzle = read(&file);
    let told = |answer: Value| {
        let draft = Draft::read(&puzzle, &answer.to_string()).unwrap();
        let SoFar { broken, open } = check_draft(&puzzle, &draft, &|| false).unwrap();
        let broken = broken.iter().map(|one| {
            let places = one.places.iter().map(|&place| puzzle.name(place));
            (one.what, places.collect::<Vec<_>>().join(", "))
        });
        (broken.collect::<Vec<_>>(), open, draft.is_finished())
    };
    let one_each = json!({ "f:0,0": true, "f:1,1": true, "f:2,2": true });
    // Nothing is known of three digits. In the first row, there are two of a kind anyway.
    let digits = json!({ "f:1,0": 1, "f:2,0": null, "f:0,1": 2, "f:1,1": 3, "f:2,1": 1, "f:0,2": null, "f:1,2": 2, "f:2,2": null });
    let (broken, open, is_finished) = told(json!({ "digit": digits, "shade": one_each }));
    assert_eq!(broken, [(What::Rule(1), "row 1".to_string())]);
    assert_eq!((open, is_finished), (vec![2], false));
    // A place that isn't named has nothing, which is wrong here. What is printed is always known.
    let digits = json!({ "f:0,0": null, "f:1,0": 2, "f:2,0": 3 });
    let (broken, open, is_finished) = told(json!({ "digit": digits, "shade": { "f:0,0": null } }));
    let missing = "f:0,1, f:1,1, f:2,1, f:0,2, f:1,2, f:2,2".to_string();
    assert_eq!(broken[0], (What::Layer(0), missing));
    assert_eq!(broken[2], (What::Rule(3), "row 2, row 3".to_string()));
    assert_eq!((open, is_finished), (vec![], false));

    let problem = Draft::read(&puzzle, r#"{ "digit": { "f:9,9": null } }"#).unwrap_err();
    assert_eq!(
        problem.text,
        "The answer holds 'f:9,9' for 'digit', but 'digit' does not lie there."
    );
    let nothing = Answer::read(&puzzle, r#"{ "digit": { "f:1,0": null } }"#).unwrap_err();
    assert!(
        nothing.text.starts_with("The answer says null"),
        "{}",
        nothing.text
    );
}

#[test]
fn a_number_of_an_item_can_be_left_open() {
    let mut file = latin();
    let has_sum = json!(["has", "sum", "x"]);
    file["rules"] = json!([{ "each": ["x", ["given", "cage"]], "must": has_sum }]);
    let digits = Answer(vec![numbers(&[1, 2, 3, 2, 3, 1, 3, 1, 2])]);
    let mut lack = |cages: Value| -> Vec<String> {
        file["sets"] = json!({ "cage": cages });
        let puzzle = read(&file);
        let broken = check(&puzzle, &digits, &|| false).unwrap();
        let places = broken.iter().flat_map(|one| &one.places);
        places.map(|&place| puzzle.name(place)).collect()
    };
    let cage = |sum: Value| json!({ "cells": ["f:0,0"], "sum": sum });
    let (open, given) = (cage(Value::Null), cage(json!(1)));
    assert_eq!(lack(json!([given, open])), ["cage 2"]);
    // The rule can also be there before any of the numbers.
    assert_eq!(lack(json!([open])), ["cage 1"]);
}
#[test]
fn an_answer_can_lack_anything() {
    let puzzle = read(&latin());
    for answer in [
        Answer(vec![]),
        Answer(vec![vec![]]),
        Answer(vec![numbers(&[1])]),
    ] {
        let broken = check(&puzzle, &answer, &|| false).unwrap();
        assert_eq!(broken[0].what, What::Layer(0));
    }
}

#[test]
fn a_wall_inside_of_an_area_is_wrong() {
    let puzzle = read(&json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 2, "high": 2 },
        "layers": { "wall": { "on": "inner side" } },
        "areas": { "room": { "walls": "wall" } },
        "rules": [],
    }));
    let every = every_answer(&puzzle, &|| false).unwrap();
    // Of the 16 ways to draw four walls, those with a single wall leave its two cells together.
    assert_eq!(every.len(), 12);
    let sides = |answer: &Answer| {
        answer.0[0]
            .iter()
            .filter(|one| **one == Some(Entry::Truth(true)))
            .count()
    };
    assert!(every.keys().all(|answer| sides(answer) != 1));
    let mut single = Answer::printed(&puzzle);
    for place in puzzle.layers()[0].places() {
        let first = single.0[0].iter().all(Option::is_none);
        single.0[0][place.index] = Some(Entry::Truth(first));
    }
    let broken = check(&puzzle, &single, &|| false).unwrap();
    assert_eq!(broken[0].what, What::Areas(0));
    assert_eq!(broken[0].places.len(), 1);
}

#[test]
fn every_answer_is_found() {
    // There are twelve Latin squares of three by three. A third of them starts with a 1.
    let every = every_answer(&read(&latin()), &|| false).unwrap();
    assert_eq!(every.len(), 4);
}
#[test]
fn hidden_layers_do_not_make_two_answers_out_of_one() {
    let mut file = latin();
    file["layers"]["secret"] = json!({ "on": "puzzle", "from": 0, "to": 2, "hidden": true });
    let every = every_answer(&read(&file), &|| false).unwrap();
    assert_eq!(every.len(), 4);
    assert!(
        every
            .iter()
            .all(|(seen, answer)| seen.0.len() == 1 && answer.0.len() == 2)
    );
}

#[test]
fn numbers_that_grow_too_large_are_not_compared() {
    let mut file = latin();
    let million = json!(["*", 1_000_000, 1_000_000]);
    file["rules"] = json!([{ "must": true }, { "must": ["=", 0, ["*", million, million]] }]);
    let puzzle = read(&file);
    let answer = Answer(vec![numbers(&[1; 9])]);
    let halted = check(&puzzle, &answer, &|| false).unwrap_err();
    assert_eq!((halted.why, halted.rule), (Halt::TOO_LARGE, Some(1)));
}

#[test]
fn the_caller_can_stop_it() {
    let mut file = latin();
    file["grid"] = json!({ "kind": "square", "wide": 30, "high": 30 });
    file["known"] = json!({});
    let puzzle = read(&file);
    let answer = Answer(vec![numbers(&[1; 900])]);
    // It asks again and again, so it can stop anywhere on the way.
    let asked = Cell::new(0);
    let stop_after = |most| {
        asked.set(0);
        let stop = || asked.replace(asked.get() + 1) >= most;
        check(&puzzle, &answer, &stop)
            .err()
            .map(|halted| halted.why)
    };
    assert_eq!(stop_after(u32::MAX), None);
    let times = asked.get();
    assert!(times > 3);
    // Asking can be slow, so it doesn't ask before every one of its many steps.
    assert!(times < 100, "{times}");
    for most in 0..times {
        assert_eq!(stop_after(most), Some(Halt::Stopped));
        assert_eq!(asked.get(), most + 1);
    }
    assert_eq!(every_answer(&puzzle, &|| true).unwrap_err(), Halt::Stopped);
}

/// The longest chain of the deepest rules has to fit into the little room that a thread in a browser
/// has.
#[test]
fn the_deepest_rules_can_be_checked() {
    let small = std::thread::Builder::new().stack_size(1 << 20);
    let run = small.spawn(|| {
        let cells = json!(["every", "cell"]);
        let wrapped = |inside: Value, depth: usize| {
            let wrap = |tree, k| json!(["some", format!("x{k}"), cells, tree]);
            (0..depth).fold(inside, wrap)
        };
        let mut file = latin();
        file["grid"] = json!({ "kind": "square", "wide": 1, "high": 1 });
        let rules = |depth: usize, length: usize| {
            let rule = |k: usize| {
                let next = json!(["holds", format!("r{}", k + 1)]);
                let last = k + 1 == length;
                let must = wrapped(if last { json!(true) } else { next }, depth);
                json!({ "name": format!("r{k}"), "must": must })
            };
            Value::from((0..length).map(rule).collect::<Vec<_>>())
        };
        // A long chain of short rules, a short one of long rules, and what lies between them.
        for (depth, length) in [(0, 61), (9, 7), (19, 4), (29, 3), (39, 2)] {
            file["rules"] = rules(depth, length + 1);
            assert!(Puzzle::read(&file.to_string()).is_err(), "{depth}");
            file["rules"] = rules(depth, length);
            let puzzle = read(&file);
            let answer = Answer(vec![numbers(&[1])]);
            assert_eq!(check(&puzzle, &answer, &|| false), Ok(vec![]));
        }
    });
    run.unwrap().join().unwrap();
}
