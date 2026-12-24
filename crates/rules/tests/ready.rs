//! Ready-made rules: what they say, what is wrong with a blank, and whether all of them are in order.
//! The tests of the engine compare each of them with a second wording.
use logic_grids_rules::{Problem, Puzzle, Sentences};
use serde_json::{Map, Value, json};
use std::collections::BTreeSet;

fn all() -> Map<String, Value> {
    serde_json::from_str(include_str!("../src/ready.json")).unwrap()
}
fn board(rules: &Value) -> String {
    let file = json!({
        "version": 1,
        "grid": { "kind": "square", "wide": 3, "high": 3 },
        "layers": {
            "digit": { "on": "cell", "from": 1, "to": 3 },
            "star": { "on": "cell" },
            "line": { "on": "inner side" },
        },
        "marks": { "dot": { "on": "side", "at": ["e:1,0,W"] } },
        "sets": {
            "cage": [{ "cells": ["f:0,0", "f:1,0"], "goal": 4 }],
            "arrow": [{ "cells": ["f:0,1", "f:1,1"], "length": 4 }],
            "unit": [{ "cells": ["f:0,1", "f:1,1"], "size": 4 }],
        },
        "rules": rules,
    });
    file.to_string()
}
fn problems(rule: &Value) -> Vec<Problem> {
    let read = Puzzle::read(&board(&json!([rule])));
    read.err().unwrap_or_default()
}
fn path(problem: &Problem) -> String {
    let steps: Vec<_> = problem.path.iter().map(ToString::to_string).collect();
    steps.join("/")
}
fn say(rule: &Value) -> String {
    let read = Sentences::read(&board(&json!([rule])));
    read.unwrap().rules.remove(0).to_string()
}

#[test]
fn what_was_filled_in_is_part_of_the_sentence() {
    let large = json!([
        "where",
        "g",
        ["given", "cage"],
        [">", ["value", "goal", "g"], 3]
    ]);
    for (name, with, text) in [
        (
            "no repeats",
            json!({ "digit": "digit" }),
            "No digit repeats in a row or column.",
        ),
        (
            "no repeats",
            json!({ "digit": "digit", "group": large }),
            "No digit repeats in a (cage where the goal written on the cage is more than 3).",
        ),
        (
            "in order",
            json!({ "digit": "digit", "line": ["given", "cage"], "rise": "never fall" }),
            "The digits along a cage never fall.",
        ),
        (
            "differ by",
            json!({ "digit": "digit", "dot": "dot" }),
            "Where there is a dot between two cells, their digits differ by 1.",
        ),
        (
            "add up",
            json!({ "digit": "digit", "group": ["given", "arrow"], "sum": "length" }),
            "The digits in an arrow add up to its length.",
        ),
        (
            "add up",
            json!({ "digit": "digit", "group": ["given", "unit"], "sum": "size" }),
            "The digits in a unit add up to its size.",
        ),
        (
            "in order",
            json!({ "rise": "jump" }),
            "The ___ along a ___ ___.",
        ),
    ] {
        assert_eq!(say(&json!({ "use": name, "with": with })), text);
    }
    for name in [json!("nothing"), json!(null), json!(3)] {
        assert_eq!(say(&json!({ "use": name })), "___.");
    }
}

#[test]
fn other_rules_can_ask_about_it() {
    let rules = json!([
        { "name": "sums", "claim": true, "use": "add up",
          "with": { "digit": "digit", "group": ["given", "cage"], "sum": "goal" } },
        { "must": ["=", 1, ["count", "x", ["about", "sums"], ["not", ["holds", "sums", "x"]]]] },
    ]);
    assert!(Puzzle::read(&board(&rules)).is_ok());
    let said = Sentences::read(&board(&rules)).unwrap().rules;
    assert_eq!(
        said[1].to_string(),
        "There is exactly 1 cage that 'sums' is about where 'sums' does not hold for the cage."
    );
}

#[test]
fn a_message_names_the_blank() {
    for (rule, told) in [
        (
            json!({ "use": "one lop" }),
            &["use: There is no ready-made rule called 'one lop'."][..],
        ),
        (
            json!({ "use": 3 }),
            &["use: There is no ready-made rule called 3."],
        ),
        (
            json!({ "use": null }),
            &["use: Something is missing here: the name of a ready-made rule."],
        ),
        (
            json!({ "use": "one loop", "with": { "line": "line" }, "must": true }),
            &["must: A ready-made rule has no 'must'."],
        ),
        (
            json!({ "with": { "line": "line" }, "must": true }),
            &["with: A rule has no 'with'."],
        ),
        (
            json!({ "use": "one loop", "with": "line" }),
            &[
                "with: 'with' holds what is filled in, by the names of the blanks.",
                "with/line: Something is missing here: a layer of yes or no on the inner sides.",
            ],
        ),
        (
            json!({ "use": "one loop", "with": { "loop": "line", "line": "line" } }),
            &["with/loop: 'one loop' has no blank called 'loop'. It has: line."],
        ),
        // It is in several places of the rule, but there is only one message.
        (
            json!({ "use": "one loop" }),
            &["with/line: Something is missing here: a layer of yes or no on the inner sides."],
        ),
        (
            json!({ "use": "one loop", "with": { "line": "lines" } }),
            &[
                "with/line: The puzzle has no layer or mark called 'lines'. Needed here is a layer of yes or no on the inner sides.",
            ],
        ),
        // Its own pieces need more than what is missing, but the file only shows the blanks.
        (
            json!({ "use": "runs", "with": { "clue": null } }),
            &[
                "with/clue: Something is missing here: clues in order along a line.",
                "with/star: Something is missing here: a layer of yes or no on the cells.",
            ],
        ),
        (
            json!({ "use": "runs", "with": { "clue": ["given", "cage"], "star": "star" } }),
            &["use: The puzzle has no layer or mark called 'number of runs'. 'runs' needs that."],
        ),
        // The piece above the blank complains about this one.
        (
            json!({ "use": "one loop", "with": { "line": "star" } }),
            &[
                "with/line: 'star' lies on cells, not on a side. Needed here is a layer of yes or no on the inner sides.",
            ],
        ),
        (
            json!({ "use": "even or odd", "with": { "digit": "digit", "place": ["every", "cell"], "even": "both" } }),
            &["with/even: 'both' is not a choice here. There are: even, odd."],
        ),
        // The names inside of the rule can't be used, and are not listed.
        (
            json!({ "use": "no repeats", "with": { "digit": "digit", "group": ["at", "g", "cell"] } }),
            &["with/group/1: Nothing is called 'g' here."],
        ),
        (
            json!({ "use": "so many in each", "with": { "star": "star", "number": ["value", "goal", "x"] } }),
            &["with/number/2: Nothing is called 'x' here."],
        ),
    ] {
        let problems = problems(&rule);
        let texts: Vec<_> = problems
            .iter()
            .map(|one| format!("{}: {}", path(one), one.text))
            .collect();
        assert_eq!(texts, told, "{rule}");
    }
    let gap = |rule: Value| problems(&rule).iter().all(|one| one.gap);
    assert!(gap(json!({ "use": null })));
    assert!(gap(
        json!({ "use": "in order", "with": { "digit": null, "rise": null } })
    ));
}

/// Every blank that such a rule uses.
fn blanks(tree: &Value, found: &mut BTreeSet<String>) {
    match tree {
        Value::String(text) => {
            for part in text.split('{').skip(1) {
                let (blank, _) = part.split_once('}').unwrap();
                found.insert(blank.trim_start_matches("many ").into());
            }
        }
        Value::Array(list) => list.iter().for_each(|one| blanks(one, found)),
        _ => {}
    }
}
/// The new names have to begin with `$`.
fn look_at_names(tree: &Value) {
    let Value::Array(list) = tree else { return };
    list.iter().for_each(look_at_names);
    let through = [
        "all", "some", "count", "sum", "most", "least", "where", "while", "distinct",
    ];
    let new = match list[0].as_str() {
        Some("reach" | "steps") => 1..3,
        Some(name) if through.contains(&name) || name == "connected" => 1..2,
        _ => 0..0,
    };
    for name in &list[new] {
        assert!(name.as_str().unwrap().starts_with('$'), "{tree}");
    }
}

#[test]
fn every_ready_made_rule_is_in_order() {
    let page = include_str!("../READY.md");
    let page: Vec<_> = page.split_whitespace().collect();
    let page = page.join(" ");
    for (name, rule) in all() {
        let given = rule["blanks"].as_object().unwrap();
        let known: BTreeSet<_> = given.keys().cloned().collect();
        for keys in [&["says"][..], &["each", "must"]] {
            let mut used = BTreeSet::new();
            for key in keys {
                blanks(&rule[*key], &mut used);
                look_at_names(&rule[*key]);
            }
            assert_eq!(used, known, "{name}: {keys:?}");
        }

        // With nothing filled in, it lacks what has no usual answer, and nothing else.
        let unusual = given.iter().filter(|(_, blank)| blank["usual"].is_null());
        let unusual: BTreeSet<_> = unusual.map(|(blank, _)| format!("with/{blank}")).collect();
        let problems = problems(&json!({ "use": name }));
        assert!(problems.iter().all(|one| one.gap), "{name}: {problems:?}");
        assert_eq!(
            problems.iter().map(path).collect::<BTreeSet<_>>(),
            unusual,
            "{name}"
        );

        let row = row(&name, &rule);
        assert!(page.contains(&row), "READY.md needs this row: {row}");
    }
}

/// How the page shows it.
fn row(name: &str, rule: &Value) -> String {
    let mut says = String::new();
    for part in rule["says"].as_str().unwrap().split_inclusive('}') {
        let (text, blank) = part.split_once('{').unwrap_or((part, ""));
        let (blank, end) = match blank.trim_end_matches('}').strip_prefix("many ") {
            Some(blank) => (blank, "**s"),
            None => (blank.trim_end_matches('}'), "**"),
        };
        says += text;
        if !blank.is_empty() {
            says.extend(["**", blank, end]);
        }
    }
    let blank = |(name, blank): (&String, &Value)| {
        let more = match (&blank["choices"], &blank["usual"]) {
            (Value::Object(choices), _) => {
                let choices: Vec<_> = choices.keys().map(|one| format!("`{one}`")).collect();
                format!(": {}", choices.join(" or "))
            }
            (_, Value::Null) => String::new(),
            (_, Value::String(usual)) => format!(", usually `{usual}`"),
            (_, usual) => format!(", usually `{usual}`"),
        };
        format!("`{name}`: {}{more}", blank["is"].as_str().unwrap())
    };
    let blanks: Vec<_> = rule["blanks"]
        .as_object()
        .unwrap()
        .iter()
        .map(blank)
        .collect();
    format!("| `{name}` | {says}. | {} |", blanks.join("<br>"))
}
