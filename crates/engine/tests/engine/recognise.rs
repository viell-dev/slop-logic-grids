//! Rules of an author that mean the same as a ready-made one.
use super::ready::{board, list, parse};
use super::{puzzle, read, within};
use logic_grids_engine::rules::{Answer, Lookalikes, Random, check_rules, every_answer};
use logic_grids_engine::{Likeness, recognise};
use serde_json::{Value, json};
use std::collections::BTreeMap;

/// The ready-made rule that means the same as the first rule of a file.
fn familiar(file: &Value) -> Option<(&'static str, Value)> {
    match recognise(&file.to_string(), 0, &within(100)) {
        Ok(Likeness::Same(offer)) => Some((offer.name, offer.with.into())),
        Ok(Likeness::None) => None,
        other => panic!("{file}: {other:?}"),
    }
}

/// On a board, one rule can be the same as another one that isn't meant.
#[test]
fn every_ready_made_rule_is_recognised_in_other_words() {
    let mut others = vec![];
    for (name, examples) in &parse(include_str!("ready.json")) {
        for example in list(examples) {
            // It takes more than one rule to say these.
            if list(&example["same"]).count() > 1 || example.get("granted").is_some() {
                continue;
            }
            for grid in list(&example["grids"]) {
                let mut file = board(name, example, grid);
                file["rules"].as_array_mut().unwrap().remove(0);
                let found = familiar(&file);
                let (found, _) = found.unwrap_or_else(|| panic!("'{name}' on {grid}"));
                if found != name {
                    others.push((name.clone(), found));
                }
            }
        }
    }
    others.dedup();
    let others: Vec<_> = others
        .iter()
        .map(|(one, other)| (&one[..], *other))
        .collect();
    let expected = [
        // A triangle that is two wide is a line, and all of its cells touch.
        ("no repeats nearby", "no repeats"),
        // A sign has two cells.
        ("points to", "in order"),
        // None are so many too.
        ("none in it", "so many in each"),
    ];
    assert_eq!(others, expected);
}

/// A puzzle with a digit from 1 to 4 in every cell, and with these rules.
fn digits(rules: &Value) -> Value {
    let layers = json!({ "digit": { "on": "cell", "from": 1, "to": 4 } });
    puzzle(
        ("square", 4, 4),
        &json!({ "layers": layers, "rules": rules }),
    )
}
fn digit(cell: &str) -> Value {
    json!(["value", "digit", cell])
}

#[test]
fn a_rule_about_some_lines_is_not_one_about_all_lines() {
    let ten = |family: &str| {
        let sum = json!(["sum", "c", ["at", "l", "cell"], digit("c")]);
        let differ = json!(["distinct", "c", ["at", "l", "cell"], digit("c")]);
        digits(
            &json!([{ "each": ["l", ["lines", family]], "must": ["and", ["=", 10, sum], differ] }]),
        )
    };
    let expected = |family: &str| json!({ "digit": "digit", "group": ["lines", family] });
    assert_eq!(familiar(&ten("any")), Some(("no repeats", expected("any"))));
    assert_eq!(familiar(&ten("row")), Some(("no repeats", expected("row"))));
}

#[test]
fn what_says_nothing_or_too_much_is_not_familiar() {
    for must in [json!([">", digit("c"), 0]), json!([">", digit("c"), 4])] {
        let file = digits(&json!([{ "each": ["c", ["every", "cell"]], "must": must }]));
        assert_eq!(familiar(&file), None);
    }
}

#[test]
fn the_other_rules_and_what_is_printed_make_no_difference() {
    let rows = json!({ "use": "no repeats", "with": { "digit": "digit" } });
    let near = json!(["at", "c", "cell", "by side"]);
    let differ = json!({ "each": ["c", ["every", "cell"]],
        "must": ["not", ["some", "d", near, ["=", digit("c"), digit("d")]]] });
    let mut file = digits(&json!([differ, rows]));
    file["known"] = json!({ "digit": { "f:0,0": 1, "f:1,0": 2, "f:2,0": 3, "f:3,0": 4 } });
    let expected = json!({ "digit": "digit", "touch": "by side" });
    assert_eq!(familiar(&file), Some(("no repeats nearby", expected)));
}

/// The clue is only named in the claim.
#[test]
fn a_rule_can_ask_whether_another_one_holds() {
    let around = json!([
        "count",
        "d",
        ["at", "c", "cell", "by side or corner"],
        ["value", "star", "d"]
    ]);
    let file = puzzle(
        ("square", 4, 4),
        &json!({
            "layers": { "star": { "on": "cell" } },
            "marks": { "clue": { "on": "cell", "at": { "f:0,0": 1, "f:2,2": 3 } } },
            "rules": [
                { "must": ["not", ["some", "c", ["about", "right"], ["not", ["holds", "right", "c"]]]] },
                { "name": "right", "claim": true, "each": ["c", ["given", "clue"]],
                    "must": ["=", ["value", "clue", "c"], around] },
            ],
        }),
    );
    let expected = json!({ "clue": "clue", "star": "star", "touch": "by side or corner" });
    assert_eq!(familiar(&file), Some(("count around", expected)));
}

/// Written by someone who only knew what a file and the ready-made rules look like. `is` is the rule
/// that is meant.
#[test]
fn rules_in_disguise_are_recognised_and_lookalikes_are_not() {
    let all = parse(include_str!("disguised.json"));
    for one in list(&all["disguised"]) {
        let (found, with) = familiar(&one["file"]).unwrap_or_else(|| panic!("{}", one["note"]));
        assert_eq!(
            json!({ "use": found, "with": with }),
            one["is"],
            "{}",
            one["note"]
        );
    }
    for one in list(&all["different"]) {
        assert_eq!(familiar(&one["file"]), None, "{}", one["note"]);
    }
    // It takes some counting to see through this one, which the solver isn't good at.
    let file = &all["too hard"]["file"];
    let found = recognise(&file.to_string(), 0, &within(1));
    assert!(matches!(found, Ok(Likeness::Unknown(_))), "{found:?}");
}

/// Goes through all parts of a rule, always in the same order.
fn each_part(tree: &mut Value, visit: &mut dyn FnMut(&mut Value)) {
    visit(tree);
    match tree {
        Value::Array(parts) => parts.iter_mut().for_each(|part| each_part(part, visit)),
        Value::Object(parts) => parts.values_mut().for_each(|part| each_part(part, visit)),
        _ => {}
    }
}
/// What could stand there instead without looking out of place.
fn instead(part: &Value) -> Vec<Value> {
    const WORDS: [&[&str]; 6] = [
        &["=", "!=", "<", "<=", ">", ">="],
        &["and", "or", "if"],
        &["some", "all"],
        &["least", "most", "sum", "different"],
        &["by side", "by side or corner", "only by corner"],
        &["any", "row", "column"],
    ];
    match part {
        Value::Number(number) => {
            let number = number.as_i64().unwrap();
            vec![json!(number - 1), json!(number + 1)]
        }
        Value::String(word) => {
            let words = WORDS.iter().find(|words| words.contains(&&word[..]));
            let words = words.into_iter().copied().flatten();
            words
                .filter(|other| *other != word)
                .map(|word| json!(word))
                .collect()
        }
        _ => vec![],
    }
}
/// A rule that looks almost the same, and often means something else.
fn changed(rule: &Value, random: &mut Random) -> Value {
    let mut rule = rule.clone();
    let mut choices = vec![];
    let mut at = 0;
    each_part(&mut rule, &mut |part| {
        choices.extend(instead(part).into_iter().map(|other| (at, other)));
        at += 1;
    });
    if !choices.is_empty() {
        let (chosen, other) = choices.swap_remove(random.below(choices.len()));
        let mut at = 0;
        each_part(&mut rule, &mut |part| {
            if at == chosen {
                part.clone_from(&other);
            }
            at += 1;
        });
    }
    rule
}

/// What is told has to be so for every answer that there is, and if nothing is told, there has to be
/// an answer that tells the rule from each of the others.
#[test]
fn whatever_is_told_is_true_for_every_answer() {
    let mut random = Random::new(3);
    let mut told = BTreeMap::new();
    for example in parse(include_str!("ready.json")).values().flat_map(list) {
        let mut free = board("", example, &example["grids"][0]);
        free["rules"] = json!([]);
        let answers = every_answer(&read(&free), &|| false).unwrap();
        let times = (12_000 / answers.len()).clamp(1, 6);
        let rules = list(&example["same"]).flat_map(|rule| vec![rule; times]);
        for rule in rules {
            let mut file = free.clone();
            file["rules"] = json!([changed(rule, &mut random)]);
            // Not everything makes sense any more.
            if let Ok(others) = Lookalikes::read(&file.to_string(), 0) {
                let is_familiar = hold_against(&file, &others, &answers);
                *told.entry(is_familiar).or_insert(0) += 1;
            }
        }
    }
    println!("{told:?}");
    assert!(told[&true] > 50 && told[&false] > 200, "{told:?}");
}
/// Whether the first rule of a file is a familiar one, after a look at all answers.
fn hold_against(file: &Value, others: &Lookalikes, answers: &BTreeMap<Answer, Answer>) -> bool {
    let puzzle = others.puzzle();
    let obeys = |rule: usize, answer: &Answer| {
        let broken = check_rules(puzzle, &[rule], answer, &|| false);
        broken.unwrap().is_empty()
    };
    let allowed: Vec<_> = answers.values().map(|one| (one, obeys(0, one))).collect();
    let says_something = allowed.iter().any(|one| one.1) && !allowed.iter().all(|one| one.1);
    let is_same = |rule: usize| {
        allowed
            .iter()
            .all(|&(one, allowed)| obeys(rule, one) == allowed)
    };
    let mut same = others.rules().filter(|&rule| is_same(rule));
    let same = says_something.then(|| same.next()).flatten();
    let same = same.map(|rule| others.offer(rule));
    // If several mean the same, any of them will do.
    let found = familiar(file);
    assert_eq!(
        found.is_some(),
        same.is_some(),
        "{found:?} and not {same:?} in {file}"
    );
    if let Some((name, with)) = &found {
        let named = |rule: &usize| {
            let offer = others.offer(*rule);
            offer.name == *name && Value::from(offer.with) == *with
        };
        assert!(
            others.rules().find(named).is_some_and(is_same),
            "{name} in {file}"
        );
    }
    found.is_some()
}
