//! Every ready-made rule in a second wording. The engine compares the two, also on boards that are
//! large enough for the odd cases, such as two loops, or a loop that crosses itself.
use super::{count, puzzle, read, verdict, within};
use logic_grids_engine::{Found, Verdict, Wordings, compare};
use serde_json::{Map, Value, json};

pub fn parse(text: &str) -> Map<String, Value> {
    serde_json::from_str(text).unwrap()
}
pub fn list(value: &Value) -> impl Iterator<Item = &Value> {
    value.as_array().into_iter().flatten()
}

/// An example on one of its grids: the ready-made rule, the same in other words, and then what both
/// can rely on.
pub fn board(name: &str, example: &Value, grid: &Value) -> Value {
    let kind = grid[0].as_str().unwrap();
    let size = |k: usize| i32::try_from(grid[k].as_i64().unwrap()).unwrap();
    let mut rules = vec![json!({ "use": name, "with": example["with"] })];
    rules.extend(
        list(&example["same"])
            .chain(list(&example["granted"]))
            .cloned(),
    );
    let mut rest = json!({ "rules": rules });
    let own = &example["each grid"][kind];
    for part in ["layers", "marks", "sets", "areas"] {
        if let Some(there) = own.get(part).or_else(|| example.get(part)) {
            rest[part] = there.clone();
        }
    }
    puzzle((kind, size(1), size(2)), &rest)
}

fn look_at(name: &str, example: &Value, grid: &Value) {
    let file = board(name, example, grid);
    let puzzle = read(&file);
    let same = 1 + list(&example["same"]).count();
    let granted: Vec<_> = (same..puzzle.rules().len()).collect();
    let ask = |other: &[usize]| {
        let wordings = Wordings {
            one: &[0],
            other,
            granted: &granted,
        };
        compare(&puzzle, wordings, &within(100))
    };
    let difference = ask(&(1..same).collect::<Vec<_>>());
    assert_eq!(difference.is_none(), Ok(true), "{difference:?} in {file}");
    // It forbids something, but not everything.
    assert!(matches!(ask(&[]).only_other, Found::Example(_)), "{file}");
    assert!(!matches!(verdict(&file), Verdict::None), "{file}");
}

#[test]
fn every_ready_made_rule_is_the_same_in_other_words() {
    let all = parse(include_str!("ready.json"));
    let ready = parse(include_str!("../../../rules/src/ready.json"));
    assert!(all.keys().eq(ready.keys()));
    for (name, examples) in &all {
        for example in list(examples) {
            for grid in list(&example["grids"]) {
                look_at(name, example, grid);
            }
        }
        // Every choice has an example.
        for (blank, about) in ready[name]["blanks"].as_object().unwrap() {
            let given = |example: &Value| {
                let given = example["with"].get(blank);
                given.unwrap_or(&about["usual"]).clone()
            };
            let given: Vec<_> = list(examples).map(given).collect();
            for choice in about["choices"].as_object().into_iter().flat_map(Map::keys) {
                assert!(given.contains(&json!(choice)), "'{choice}' of '{name}'");
            }
        }
    }
}

/// The first grid of each example is small enough to try everything.
#[test]
fn every_ready_made_rule_has_as_many_answers_as_there_are() {
    for (name, examples) in &parse(include_str!("ready.json")) {
        for example in list(examples) {
            let mut file = board(name, example, &example["grids"][0]);
            file["rules"] = json!([file["rules"][0]]);
            count(&file);
        }
    }
}
