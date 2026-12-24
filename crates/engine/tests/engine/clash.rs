//! Which rules are to blame when a puzzle has no answer.
use super::{puzzle, puzzles, read, verdict, within};
use logic_grids_engine::rules::{Broken, Kind, Place, Spot, What};
use logic_grids_engine::{Blame, Verdict, clash};
use serde_json::{Value, json};
use std::cell::Cell;

/// The rules that are to blame, by position. They have to be enough, and all of them needed.
fn blamed(name: &str, file: &Value) -> Vec<usize> {
    let Blame::Rules { rules, least } = clash(&read(file), &within(60)) else {
        panic!("{name} has no answer");
    };
    assert!(least, "{name}");
    let rules: Vec<_> = rules.iter().map(|one| position(one.what)).collect();
    let only = |left: &[usize]| {
        let mut fewer = file.clone();
        for (at, rule) in fewer["rules"]
            .as_array_mut()
            .unwrap()
            .iter_mut()
            .enumerate()
        {
            // Others may ask about one that isn't demanded.
            if !left.contains(&at) {
                rule["claim"] = json!(true);
            }
        }
        verdict(&fewer)
    };
    assert_eq!(only(&rules), Verdict::None, "{name}: {rules:?}");
    for rule in &rules {
        let others: Vec<_> = rules.iter().copied().filter(|one| one != rule).collect();
        assert_ne!(only(&others), Verdict::None, "{name}: {others:?}");
    }
    rules
}
fn position(what: What) -> usize {
    match what {
        What::Rule(rule) => rule,
        _ => panic!("{what:?} is not a rule"),
    }
}

/// Changes one entry of the only answer and prints it.
fn spoil(file: &mut Value) {
    let answer = file["answer"].as_object().unwrap().clone();
    let change = |(name, places): (&String, &Value)| {
        let layer = &file["layers"][name];
        let printed = |place: &String| !file["known"][name][place].is_null();
        let mut open = places.as_object()?.iter();
        let (place, value) = open.find(|(place, _)| !printed(place))?;
        let other = match value.as_i64() {
            None => json!(false),
            Some(value) if Some(value) == layer["to"].as_i64() => json!(value - 1),
            Some(value) => json!(value + 1),
        };
        Some((name.clone(), place.clone(), other))
    };
    let (name, place, value) = answer.iter().find_map(change).unwrap();
    file["known"][name][place] = value;
}

#[test]
fn a_puzzle_with_an_answer_has_nobody_to_blame() {
    for (name, file) in [puzzles::all("examples"), puzzles::all("mixed")].concat() {
        assert_eq!(clash(&read(&file), &within(60)), Blame::Nobody, "{name}");
    }
}

#[test]
fn spoiled_puzzles_name_rules_that_cannot_hold_together() {
    let mut most = 0;
    for (name, mut file) in [puzzles::all("examples"), puzzles::all("mixed")].concat() {
        spoil(&mut file);
        most = most.max(blamed(&name, &file).len());
    }
    assert!(most > 2, "{most}");
}

/// Three cells with digits.
fn digits(rules: &Value, known: &Value) -> Value {
    let digit = json!({ "on": "cell", "from": 1, "to": 3 });
    puzzle(
        ("square", 3, 1),
        &json!({ "layers": { "digit": digit }, "rules": rules, "known": { "digit": known } }),
    )
}

#[test]
fn only_places_that_are_in_the_way_are_named() {
    let digit = json!(["value", "digit", "c"]);
    let small = json!({ "each": ["c", ["every", "cell"]], "must": ["<", digit, 3] });
    let different = json!({ "must": ["distinct", "c", ["every", "cell"], digit] });
    let odd = json!({ "each": ["c", ["every", "cell"]], "must": ["!=", digit, 2] });

    // Three different digits take all of 1, 2 and 3.
    let file = digits(&json!([odd, small, different]), &json!({}));
    let first = blamed("different digits", &file);
    assert!(first == [0, 2] || first == [1, 2], "{first:?}");

    // One rule can be impossible alone, and one that only claims something is never to blame.
    let mut claim = different;
    claim["claim"] = json!(true);
    let file = digits(&json!([claim, small]), &json!({ "f:1,0": 3 }));
    let puzzle = read(&file);
    let place = Place {
        kind: Kind::Spot(Spot::Cell),
        index: 1,
    };
    assert_eq!(puzzle.name(place), "f:1,0");
    let rules = vec![Broken {
        what: What::Rule(1),
        places: vec![place],
    }];
    let least = true;
    assert_eq!(clash(&puzzle, &within(60)), Blame::Rules { rules, least });
}

#[test]
fn without_any_way_to_fill_in_the_board_no_rule_is_to_blame() {
    // One wall alone doesn't divide anything.
    let known = json!({ "wall": {
        "e:1,0,W": true, "e:1,1,W": false, "e:0,1,N": false, "e:1,1,N": false,
    } });
    let file = puzzle(
        ("square", 2, 2),
        &json!({
            "layers": { "wall": { "on": "inner side" } },
            "areas": { "area": { "walls": "wall" } },
            "rules": [{ "must": true }],
            "known": known,
        }),
    );
    let nothing = Blame::Rules {
        rules: vec![],
        least: true,
    };
    assert_eq!(clash(&read(&file), &within(60)), nothing);
}

#[test]
fn a_search_that_is_stopped_says_what_it_knows() {
    let digit = json!(["value", "digit", "c"]);
    let small = json!({ "each": ["c", ["every", "cell"]], "must": ["<", digit, 3] });
    let puzzle = read(&digits(&json!([small]), &json!({ "f:1,0": 3 })));
    assert!(matches!(clash(&puzzle, &|| true), Blame::Unknown(_)));
    for after in 1_u32..200 {
        let left = Cell::new(after);
        let stop = || left.replace(left.get().saturating_sub(1)) == 0;
        match clash(&puzzle, &stop) {
            Blame::Unknown(_) => {}
            Blame::Rules { rules, .. } => assert_eq!(rules.len(), 1),
            Blame::Nobody => panic!("there is no answer"),
        }
    }
}
