//! What the calls with text in and JSON out say.
use super::puzzle;
use logic_grids_engine::json;
use serde_json::{Value, json};

/// Two cells with different digits, and a dot between them.
fn pair(change: &Value) -> String {
    let mut file = puzzle(
        ("square", 2, 1),
        &json!({
            "layers": { "digit": { "on": "cell", "from": 1, "to": 2, "empty": true } },
            "marks": { "dot": { "on": "side", "at": ["e:1,0,W"] } },
            "rules": [
                { "must": ["distinct", "c", ["every", "cell"], ["value", "digit", "c"]] },
                { "each": ["s", ["given", "dot"]], "must": ["=", 3, ["sum", "c", ["at", "s", "cell"], ["value", "digit", "c"]]] },
            ],
        }),
    );
    for (name, value) in change.as_object().unwrap() {
        file[name] = value.clone();
    }
    file.to_string()
}
fn prove(change: &Value) -> Value {
    json::prove(&pair(change), &|| false)
}
/// The reasons have tests of their own.
fn check(change: &Value, answer: &Value) -> Value {
    let mut told = json::check(&pair(change), &answer.to_string(), &|| false);
    let broken = told.get_mut("broken").and_then(Value::as_array_mut);
    for one in broken.into_iter().flatten() {
        one.as_object_mut().unwrap().remove("why");
    }
    told
}

#[test]
fn problems_name_the_rule_and_the_piece() {
    let fine = json!({ "problems": [], "notes": [] });
    assert_eq!(json::read(&pair(&json!({}))), fine);
    let broken = json!({
        "areas": { "zone": { "of": ["c", ["value", "digits", "c"]] } },
        "rules": [{ "must": true }, { "must": ["not", null] }],
    });
    let told = json::read(&pair(&broken));
    let [areas, gap] = &told["problems"].as_array().unwrap()[..] else {
        panic!("{told}");
    };
    assert_eq!(
        (&areas["areas"], &areas["path"]),
        (&json!("zone"), &json!(["of", 1, 1]))
    );
    assert_eq!(
        (&gap["rule"], &gap["path"]),
        (&json!(1), &json!(["must", 1]))
    );
    assert_eq!((&gap["gap"], &areas["gap"]), (&json!(true), &Value::Null));
    assert!(gap["text"].is_string());
    // Every other call says the same.
    assert_eq!(prove(&broken), told);
    assert_eq!(check(&broken, &json!({})), told);
}
#[test]
fn notes_say_what_they_are_about() {
    let cages = json!({ "cage": [{ "cells": ["f:0,0"], "sum": 1 }, { "cells": ["f:1,0"] }] });
    let add_up = json!({ "digit": "digit", "group": ["given", "cage"], "sum": "sum" });
    let same = json!({ "digit": "digit", "group": ["given", "cage"] });
    let notes = |rules: Value| {
        let told = json::read(&pair(&json!({ "sets": cages, "rules": rules })));
        assert_eq!(told["problems"], json!([]));
        told["notes"].clone()
    };
    let unused = json!({ "text": "No rule speaks about 'dot'.", "about": "dot" });
    let left_out = "1 of 2 cages has no sum, and this rule leaves it out.";
    assert_eq!(
        notes(json!([{ "use": "add up", "with": add_up }])),
        json!([{ "text": left_out, "rule": 0, "places": ["cage 2"] }, unused])
    );
    let unread = "No rule reads the number 'sum' on 'cage'.";
    assert_eq!(
        notes(json!([{ "use": "all the same", "with": same }])),
        json!([unused, { "text": unread, "about": "cage", "number": "sum" }])
    );
}
#[test]
fn a_file_that_makes_no_sense_has_one_problem_without_a_place() {
    let told = json::read("{");
    let problem = told["problems"][0].as_object().unwrap();
    assert_eq!(problem.keys().collect::<Vec<_>>(), ["text"]);
}
#[test]
fn rules_are_said_in_words() {
    let file = json!({
        "areas": { "zone": { "of": ["c", ["has", "digit", "c"]] } },
        "rules": [{ "must": ["not", null] }, { "use": "no repeats nearby", "with": { "digit": "digit" } }],
    });
    let told = json::say(&pair(&file));
    assert_eq!(told.as_object().unwrap().len(), 3, "{told}");
    assert!(told["areas"]["zone"].is_string(), "{told}");
    assert_eq!(
        told["rules"],
        json!([
            "It is not so that ___.",
            "Two cells that touch by side or corner never have the same digit."
        ])
    );
    let touch = json!({
        "blank": "touch",
        "text": "by side or corner",
        "choices": ["by side or corner", "by side"],
    });
    let digit = json!({ "blank": "digit", "text": "digit" });
    assert_eq!(
        told["parts"],
        json!([
            ["It is not so that ___."],
            [
                "Two cells that touch ",
                touch,
                " never have the same ",
                digit,
                "."
            ]
        ])
    );
    assert_eq!(json::say("{"), json::read("{"));
}
#[test]
fn rules_are_offered() {
    let file = pair(&json!({
        "marks": { "dot": { "on": "side", "at": [] } },
        "rules": [{ "must": null }],
    }));
    let told = json::offer(&file, &json!({ "about": "dot" }).to_string(), &|| false);
    assert_eq!(told.as_object().unwrap().len(), 1, "{told}");
    assert_eq!(
        told["offers"][2],
        json!({
            "use": "so many times",
            "with": { "where": "where", "dot": "dot", "digit": "digit", "times": 2 },
            "parts": [
                { "blank": "where", "text": "Where", "choices": ["where", "exactly where"] },
                " there is a ",
                { "blank": "dot", "text": "dot" },
                " between two cells, one ",
                { "blank": "digit", "text": "digit" },
                " is ",
                { "blank": "times", "text": "2", "number": true },
                " times the other",
                "."
            ],
        })
    );
    let everywhere = json::offer(&file, "{}", &|| false);
    assert_eq!(everywhere["offers"][0]["use"], "no repeats");

    assert_eq!(json::offer("{", "{}", &|| false), json::read("{"));
    let text = |question| json::offer(&file, question, &|| false)["problems"][0]["text"].clone();
    assert_eq!(
        text(r#"{ "about": "dots" }"#),
        "There are no marks, sets or areas called 'dots'."
    );
    let error = text("{");
    let error = error.as_str().unwrap();
    assert!(
        error.starts_with("This is not a question about a puzzle."),
        "{error}"
    );
}
#[test]
fn a_verdict_comes_with_its_answers() {
    let first = json!({ "digit": { "f:0,0": 1, "f:1,0": 2 } });
    let other = json!({ "digit": { "f:0,0": 2, "f:1,0": 1 } });
    let told = prove(&json!({}));
    assert_eq!(told["verdict"], "more");
    let answers = told["answers"].as_array().unwrap();
    assert!(answers.len() == 2 && answers.contains(&first) && answers.contains(&other));
    let known = |cells: Value| json!({ "known": { "digit": cells } });
    let one = json!({ "verdict": "one", "answers": [first] });
    assert_eq!(prove(&known(json!({ "f:0,0": 1 }))), one);
    let none = json!({ "verdict": "none", "answers": [] });
    assert_eq!(prove(&known(json!({ "f:0,0": 1, "f:1,0": 1 }))), none);
}
#[test]
fn a_clash_names_rules_and_places() {
    let clash = |change: Value| json::clash(&pair(&change), &|| false);
    assert_eq!(clash(json!({})), json!({ "verdict": "some" }));
    // Two and one more would do, but not two of the same.
    let twice = json!({ "known": { "digit": { "f:0,0": 2, "f:1,0": 2 } } });
    let told = clash(twice);
    assert_eq!(
        (&told["verdict"], &told["least"]),
        (&json!("none"), &json!(true))
    );
    let either = [
        json!([{ "rule": 0, "places": [] }]),
        json!([{ "rule": 1, "places": ["e:1,0,W"] }]),
    ];
    assert!(either.contains(&told["rules"]), "{told}");
    assert_eq!(json::clash("{", &|| false), json::read("{"));
}
#[test]
fn without_a_verdict_it_says_why() {
    let stopped = json::prove(&pair(&json!({})), &|| true);
    assert_eq!(stopped, json!({ "verdict": "stopped", "answers": [] }));
    let stopped = json::clash(&pair(&json!({})), &|| true);
    assert_eq!(stopped, json!({ "verdict": "stopped" }));
    let answer = json!({ "digit": { "f:0,0": 1 } }).to_string();
    let stopped = json::check(&pair(&json!({})), &answer, &|| true);
    assert_eq!(stopped, json!({ "verdict": "stopped" }));

    let mut large = json!(["value", "digit", ["first", ["every", "cell"]]]);
    for _ in 0..5 {
        large = json!(["*", large, 1_000_000]);
    }
    let rules = json!({ "rules": [{ "must": true }, { "must": ["=", large, 1] }] });
    for told in [
        prove(&rules),
        check(&rules, &json!({ "digit": { "f:0,0": 1 } })),
    ] {
        assert_eq!(
            [&told["verdict"], &told["text"], &told["rule"]],
            [
                &json!("cannot say"),
                &json!("The numbers in this rule can get too large."),
                &json!(1),
            ]
        );
    }
}
#[test]
fn a_wrong_answer_says_what_it_breaks() {
    let right = json!({ "digit": { "f:0,0": 1, "f:1,0": 2 } });
    assert_eq!(check(&json!({}), &right), json!({ "verdict": "right" }));
    let told = check(&json!({}), &json!({ "digit": { "f:0,0": 1, "f:1,0": 1 } }));
    let broken = json!([{ "rule": 0, "places": [] }, { "rule": 1, "places": ["e:1,0,W"] }]);
    assert_eq!(told, json!({ "verdict": "wrong", "broken": broken }));

    // The only wall ends in the middle, so both of its cells still hang together.
    let walls = json!({
        "grid": { "kind": "square", "wide": 2, "high": 2 },
        "marks": {},
        "layers": {
            "digit": { "on": "cell", "from": 1, "to": 2 },
            "wall": { "on": "inner side" },
        },
        "areas": { "zone": { "walls": "wall" } },
        "rules": [],
    });
    let digit = json!({ "f:0,0": 1, "f:0,1": 1, "f:1,0": 2 });
    let told = check(
        &walls,
        &json!({ "digit": digit, "wall": { "e:1,0,W": true } }),
    );
    let broken = json!([
        { "layer": "digit", "places": ["f:1,1"] },
        { "areas": "zone", "places": ["e:1,0,W"] },
    ]);
    assert_eq!(told, json!({ "verdict": "wrong", "broken": broken }));
}
#[test]
fn a_yes_or_no_that_is_left_out_is_a_no() {
    let shaded = json!(["count", "c", ["every", "cell"], ["value", "shade", "c"]]);
    let rule = json!([{ "must": ["=", 1, shaded] }]);
    let one = |hidden: bool| json!({ "layers": { "shade": { "on": "cell", "hidden": hidden } }, "rules": rule });
    let right = json!({ "verdict": "right" });
    let shade = json!({ "shade": { "f:0,0": true } });
    assert_eq!(check(&one(false), &shade), right);
    let broken = json!([{ "rule": 0, "places": [] }]);
    let wrong = json!({ "verdict": "wrong", "broken": broken });
    for nothing in [json!({}), json!({ "shade": {} })] {
        assert_eq!(check(&one(false), &nothing), wrong);
    }
    // Nobody has to name what is hidden.
    assert_eq!(check(&one(true), &json!({})), right);
}
#[test]
fn what_is_broken_depends_on_the_hidden_choices() {
    // One star, and another beside it that nobody sees.
    let change = json!({
        "layers": { "star": { "on": "cell" }, "partner": { "on": "cell", "hidden": true } },
        "rules": [
            { "must": ["=", 1, ["count", "c", ["every", "cell"], ["value", "star", "c"]]] },
            { "each": ["c", ["every", "cell"]], "must": ["!=", ["value", "star", "c"], ["value", "partner", "c"]] },
        ],
    });
    let both = json!({ "f:0,0": true, "f:1,0": true });
    let wrong = |broken: Value| json!({ "verdict": "wrong", "broken": broken });
    let open = check(&change, &json!({ "star": both }));
    assert_eq!(open, json!({ "verdict": "wrong" }));
    assert_eq!(
        check(&change, &json!({ "star": both, "partner": {} })),
        wrong(json!([{ "rule": 0, "places": [] }]))
    );
    assert_eq!(
        check(
            &change,
            &json!({ "star": both, "partner": { "f:0,0": true } })
        ),
        wrong(json!([{ "rule": 0, "places": [] }, { "rule": 1, "places": ["f:0,0"] }]))
    );
    // It isn't known yet whether the second cell has a hidden star, so nothing can be said there.
    assert_eq!(
        check(
            &change,
            &json!({ "star": both, "partner": { "f:0,0": true, "f:1,0": null } })
        ),
        wrong(json!([{ "rule": 0, "places": [] }, { "rule": 1, "places": ["f:0,0"] }]))
    );
    // Another choice makes this one right.
    let right = check(
        &change,
        &json!({ "star": { "f:0,0": true }, "partner": both }),
    );
    assert_eq!(right, json!({ "verdict": "right" }));
}
#[test]
fn an_answer_does_not_have_to_name_hidden_choices() {
    // One of the two cells is chosen, and holds a 2.
    let hidden = |rule: Value| {
        json!({
            "layers": {
                "digit": { "on": "cell", "from": 1, "to": 2 },
                "chosen": { "on": "cell", "hidden": true },
            },
            "rules": [{ "must": rule }],
        })
    };
    let rule = json!([
        "some",
        "c",
        ["every", "cell"],
        [
            "and",
            ["value", "chosen", "c"],
            ["=", ["value", "digit", "c"], 2]
        ]
    ]);
    let answer = |a: i32, b: i32| json!({ "digit": { "f:0,0": a, "f:1,0": b } });
    assert_eq!(
        check(&hidden(rule.clone()), &answer(1, 2)),
        json!({ "verdict": "right" })
    );
    assert_eq!(
        check(&hidden(rule.clone()), &answer(1, 1)),
        json!({ "verdict": "wrong" })
    );
    let known = json!({ "digit": { "f:0,0": 1 } });
    let mut file = hidden(rule);
    file["known"] = known;
    let told = prove(&file);
    assert_eq!(told["verdict"], "one");
    // The author sees the choice.
    assert_eq!(told["answers"][0]["chosen"]["f:1,0"], true);
}
#[test]
fn an_answer_has_to_fit_the_puzzle() {
    for (answer, text) in [
        (
            json!([]),
            "An answer has to be a list of names, each with what it stands for.",
        ),
        (
            json!({ "digits": {} }),
            "The answer speaks of 'digits', but there is no such layer.",
        ),
        (
            json!({ "digit": { "f:9,9": 1 } }),
            "The answer holds 'f:9,9' for 'digit', but 'digit' does not lie there.",
        ),
        (
            json!({ "digit": { "f:0,0": 3 } }),
            "The answer says 3 for 'digit' on 'f:0,0', which it cannot be.",
        ),
    ] {
        assert_eq!(
            check(&json!({}), &answer),
            json!({ "problems": [{ "text": text }] })
        );
    }
    let told = json::check(&pair(&json!({})), "", &|| false);
    let text = told["problems"][0]["text"].as_str().unwrap();
    assert!(text.starts_with("This is not an answer. "), "{text}");
}
#[test]
fn what_is_printed_is_part_of_every_answer() {
    let known = json!({ "known": { "digit": { "f:0,0": 1 } } });
    let digits = |cells: Value| json!({ "digit": cells });
    let right = json!({ "verdict": "right" });
    assert_eq!(check(&known, &digits(json!({ "f:1,0": 2 }))), right);
    let told = check(&known, &digits(json!({ "f:0,0": 2, "f:1,0": 1 })));
    let broken = json!([{ "layer": "digit", "places": ["f:0,0"] }]);
    assert_eq!(told, json!({ "verdict": "wrong", "broken": broken }));
}

fn compare(question: &str) -> Value {
    let digit = |cell: &str| json!(["value", "digit", cell]);
    let first = |piece: &str| json!([piece, ["every", "cell"]]);
    let [a, b] = ["first", "last"].map(|which| json!(["value", "digit", first(which)]));
    let rules = json!([
        { "must": ["<", a, b] },
        { "must": ["distinct", "c", ["every", "cell"], digit("c")] },
        { "must": [">", b, a], "claim": true },
    ]);
    // What is printed makes no difference.
    let known = json!({ "digit": { "f:0,0": 1 } });
    let file = pair(&json!({ "rules": rules, "known": known }));
    json::compare(&file, question, &|| false)
}
#[test]
fn a_comparison_comes_with_what_tells_the_rules_apart() {
    let same = json!({ "verdict": "same", "one": null, "other": null });
    assert_eq!(compare(r#"{ "one": [0], "other": [2] }"#), same);
    assert_eq!(
        compare(r#"{ "one": [1], "other": [2], "granted": [0] }"#),
        same
    );
    let different = json!({
        "verdict": "different", "one": { "digit": { "f:0,0": 2, "f:1,0": 1 } }, "other": null,
    });
    assert_eq!(compare(r#"{ "one": [1], "other": [0] }"#), different);
}
#[test]
fn a_question_has_to_name_rules_of_the_puzzle() {
    let first = |question: &str| compare(question)["problems"][0]["text"].clone();
    for (question, name) in [
        ("{}", "one"),
        (r#"{ "one": [0] }"#, "other"),
        (r#"{ "one": [0], "other": [3] }"#, "other"),
        (r#"{ "one": [0], "other": 1 }"#, "other"),
        (
            r#"{ "one": [0], "other": [1], "granted": ["1"] }"#,
            "granted",
        ),
    ] {
        let text = format!("'{name}' has to be a list of positions in the rules of the puzzle.");
        assert_eq!(first(question), text);
    }
    assert!(
        first("[")
            .as_str()
            .unwrap()
            .starts_with("This is not a question about rules.")
    );
}
#[test]
fn a_comparison_that_was_stopped_says_so() {
    let question = r#"{ "one": [0], "other": [1] }"#;
    let told = json::compare(&pair(&json!({})), question, &|| true);
    assert_eq!(told, json!({ "verdict": "stopped" }));
}
#[test]
fn a_familiar_rule_comes_with_its_name() {
    let ones = |number: i64| {
        json!([
            "count",
            "c",
            ["every", "cell"],
            ["=", number, ["value", "digit", "c"]]
        ])
    };
    let rules = json!([
        { "must": ["and", [">", 2, ones(1)], [">", 2, ones(2)]] },
        { "must": [">", 2, ones(1)] },
    ]);
    let file = pair(&json!({ "rules": rules }));
    let ask = |question: &str| json::recognise(&file, question, &|| false);
    let told = ask(r#"{ "rule": 0 }"#);
    assert_eq!(told["verdict"], "same");
    assert_eq!(told["offer"]["use"], "no repeats", "{told}");
    assert!(told["offer"]["parts"].is_array(), "{told}");
    assert_eq!(ask(r#"{ "rule": 1 }"#), json!({ "verdict": "different" }));
    let text = |question: &str| ask(question)["problems"][0]["text"].clone();
    assert_eq!(text(r#"{ "rule": 2 }"#), "The puzzle has no rule 2.");
    assert_eq!(text("{}"), "Say which rule, by its position.");
    let told = json::recognise(&file, r#"{ "rule": 0 }"#, &|| true);
    assert_eq!(told, json!({ "verdict": "stopped" }));
}
#[test]
fn an_answer_can_say_that_a_place_is_still_open() {
    let rules = json!({ "rules": [
        { "each": ["c", ["every", "cell"]], "must": [">", ["value", "digit", "c"], 1] },
        { "must": ["distinct", "c", ["every", "cell"], ["value", "digit", "c"]] },
    ] });
    let told = |cells: Value| check(&rules, &json!({ "digit": cells }));
    assert_eq!(
        told(json!({ "f:0,0": 2, "f:1,0": null })),
        json!({ "verdict": "open", "open": [0, 1] })
    );
    let broken = json!([{ "rule": 0, "places": ["f:0,0"] }]);
    assert_eq!(
        told(json!({ "f:0,0": 1, "f:1,0": null })),
        json!({ "verdict": "wrong", "broken": broken, "open": [1] })
    );
}
