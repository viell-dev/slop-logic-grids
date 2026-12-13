//! Holds both puzzle families to the format of `authorHints`, the advice an
//! author writes for players, and to the promise that the engine carries it
//! without reading it.
//!
//! A document of any version, 1 to 13, may have the field. The tests here
//! build one of every version, and they add hints to the puzzles, answers and
//! hint requests of the shared files in `fixtures/` at the repository root to
//! compare each response with the one the same request gets without them.
//!
//! - `author-hints.json`: documents of both families as
//!   `{name, puzzle, valid}`, which the browser tests read too, with whether
//!   a decoder must accept them.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use puzzle_engine::protocol::{MAX_REQUEST_BYTES, respond};
use puzzle_engine::{
    DigitPuzzle, InputError, MAX_AUTHOR_HINT_CHARS, MAX_AUTHOR_HINTS, Puzzle, Status, check,
    check_digits, hint_digits, solve, solve_digits,
};
use serde_json::value::RawValue;
use serde_json::{Value, json};

/// Text that stands in every hint these tests add to a puzzle, so that a
/// response which repeated any of them would show it.
const MARKER: &str = "advice-7f3a91";

/// Every character with the Unicode `White_Space` property, written out from
/// the Unicode Character Database so that the tests do not lean on the
/// tables they check.
const WHITE_SPACE: [char; 25] = [
    '\u{9}', '\u{A}', '\u{B}', '\u{C}', '\u{D}', '\u{20}', '\u{85}', '\u{A0}', '\u{1680}',
    '\u{2000}', '\u{2001}', '\u{2002}', '\u{2003}', '\u{2004}', '\u{2005}', '\u{2006}', '\u{2007}',
    '\u{2008}', '\u{2009}', '\u{200A}', '\u{2028}', '\u{2029}', '\u{202F}', '\u{205F}', '\u{3000}',
];

/// The character U+1F9E9 as JSON can spell it: the two halves of its
/// surrogate pair, each as an escape of six bytes. The halves are joined here
/// so that this file holds the escapes and not the character.
const ESCAPED_PAIR: &str = concat!(r"\ud83e", r"\udde9");

/// The characters that leave a hint blank: white space, and U+FEFF.
fn blanks() -> Vec<char> {
    let mut blanks = WHITE_SPACE.to_vec();
    blanks.push('\u{FEFF}');
    blanks
}

/// The files of `{name, puzzle, status}` cases, for both families.
const EXAMPLES: [&str; 12] = [
    "modes.json",
    "shapes.json",
    "runs.json",
    "areas.json",
    "differences.json",
    "cell-shapes.json",
    "counts.json",
    "chains.json",
    "tiles.json",
    "digits.json",
    "digit-groups.json",
    "digit-runs.json",
];

/// Budgets on both sides of the point where a search can no longer finish,
/// and the default budget of a request without one.
const LIMITS: [Option<u64>; 6] = [Some(1), Some(2), Some(7), Some(60), Some(2000), None];

fn read(name: &str) -> Value {
    let path = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures")
        .join(name);
    let text = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    serde_json::from_str(&text)
        .unwrap_or_else(|error| panic!("{} is not JSON: {error}", path.display()))
}

fn cases(name: &str) -> Vec<Value> {
    let Value::Array(cases) = read(name) else {
        panic!("{name} should hold an array of cases");
    };
    assert!(!cases.is_empty(), "{name} has no cases");
    cases
}

/// The response to a request, as the text a host receives.
fn response_to(request: &Value) -> String {
    String::from_utf8(respond(request.to_string().as_bytes())).expect("responses are UTF-8")
}

fn request(request: &Value) -> Value {
    serde_json::from_str(&response_to(request)).expect("responses are JSON")
}

/// A small puzzle of the given version without hints. Versions 1 to 10 get
/// six cells to color in turn and to divide into two regions of three, which
/// takes a search. Versions 11 to 13 get the digit puzzle Four corners.
fn minimal(version: u64) -> Value {
    if version >= 11 {
        let mut document = json!({
            "version": version,
            "title": "Four corners",
            "width": 4,
            "height": 4,
            "givens": [[1, 2], [5, 4], [6, 1], [9, 1], [10, 2], [14, 4]],
            "rules": { "boxes": { "width": 2, "height": 2 } },
        });
        if version >= 12 {
            document["rules"]["groups"] = json!([]);
        }
        if version >= 13 {
            document["rules"]["shading"] = Value::Null;
        }
        return document;
    }
    let mut document = json!({
        "version": version,
        "title": "Two threes",
        "width": 3,
        "height": 2,
        "holes": [],
        "colors": [[0, "blue"]],
        "edges": [],
        "rules": { "alternate": true, "regionSize": 3 },
    });
    if version >= 2 {
        document["answerMode"] = json!("both");
        document["relations"] = json!([]);
    }
    if version >= 3 {
        document["rules"]["regionShape"] = Value::Null;
    }
    if version >= 4 {
        document["rules"]["runs"] = Value::Null;
    }
    for (name, first) in [
        ("areas", 5),
        ("differences", 6),
        ("shapes", 7),
        ("counts", 8),
        ("chains", 9),
    ] {
        if version >= first {
            document[name] = json!([]);
        }
    }
    if version >= 10 {
        document["tileRuns"] = Value::Null;
    }
    document
}

/// Hints that carry everything a decoder must leave alone: white space at
/// both ends, markup, quotes, a request, control characters, characters
/// outside the basic plane, and a repeat of the first hint.
fn advice() -> Value {
    json!([
        format!("{MARKER} Look at the two long diagonals."),
        format!("  \t{MARKER} keeps its white space \r\n"),
        format!("<script>alert('{MARKER}')</script> & <b>bold</b> &amp; \"quoted\" \\ back"),
        format!("{MARKER} Look at the two long diagonals."),
        format!("{{\"op\":\"solve\",\"limit\":1,\"{MARKER}\":[[0,1]]}}"),
        format!("{MARKER} \u{1F9E9} e\u{301} \u{200B}\u{0}\u{7}\u{FEFF}"),
    ])
}

fn with_hints(document: &Value, hints: Value) -> Value {
    let mut document = document.clone();
    document["authorHints"] = hints;
    document
}

/// The strings of a list of hints.
fn strings(hints: &Value) -> Vec<String> {
    let listed = hints.as_array().expect("a list of hints");
    let text = |hint: &Value| hint.as_str().expect("a hint is a string").to_owned();
    listed.iter().map(text).collect()
}

/// Whether a document says it is a digit puzzle, as the request format
/// decides it.
fn is_digit(document: &Value) -> bool {
    document["version"]
        .as_f64()
        .is_some_and(|version| (11.0..=13.0).contains(&version) && version.fract() == 0.0)
}

/// The hints a document decodes to, by the decoder of its family.
fn hints_of(document: &Value) -> Result<Vec<String>, InputError> {
    if is_digit(document) {
        DigitPuzzle::from_value(document).map(|puzzle| puzzle.author_hints().to_vec())
    } else {
        Puzzle::from_value(document).map(|puzzle| puzzle.author_hints().to_vec())
    }
}

/// Requires the decoder of the document's family, and every request that
/// carries the document, to refuse it at `path` for `problem`.
fn refused(document: &Value, path: &str, problem: &str) {
    let error = hints_of(document).expect_err(&format!("{path}: {problem} should not decode"));
    assert_eq!((error.path(), error.problem()), (path, problem));
    let failure = json!({ "status": "error", "message": format!("{path}: {problem}") });
    let mut requests = vec![
        json!({ "op": "solve", "puzzle": document }),
        json!({ "op": "check", "puzzle": document, "answer": {} }),
    ];
    if is_digit(document) {
        requests.push(json!({ "op": "hint", "puzzle": document, "entries": [] }));
    }
    for sent in requests {
        assert_eq!(request(&sent), failure, "{}", sent["op"]);
    }
}

#[test]
fn every_version_keeps_its_hints_as_written() {
    let hints = strings(&advice());
    for version in 1..=13 {
        let plain = minimal(version);
        let hinted = with_hints(&plain, advice());
        assert_eq!(hints_of(&plain), Ok(Vec::new()), "version {version}");
        // White space, order, repeats and markup come back untouched.
        assert_eq!(hints_of(&hinted).as_ref(), Ok(&hints), "version {version}");
        assert_eq!(hints[0], hints[3]);

        // The text of a document decodes as its value does.
        let text = hinted.to_string();
        if version >= 11 {
            let puzzle = DigitPuzzle::from_json(&text).expect("the text decodes");
            assert_eq!(Ok(&puzzle), DigitPuzzle::from_value(&hinted).as_ref());
            // The hints change neither the version nor anything else of the
            // document, and a puzzle without hints writes no field for them.
            assert_eq!(puzzle.version(), version);
            assert_eq!(puzzle.to_value(), hinted);
            let bare = DigitPuzzle::from_value(&plain).expect("the puzzle decodes");
            assert_eq!(bare.to_value(), plain);
            assert!(bare.to_value().get("authorHints").is_none());
            assert_ne!(puzzle, bare);
            assert_eq!(DigitPuzzle::from_value(&puzzle.to_value()), Ok(puzzle));
        } else {
            let puzzle = Puzzle::from_json(&text).expect("the text decodes");
            assert_eq!(Ok(&puzzle), Puzzle::from_value(&hinted).as_ref());
            assert_ne!(Ok(puzzle), Puzzle::from_value(&plain));
        }
    }
}

#[test]
fn hints_leave_a_document_in_its_version() {
    // A field a later version added is still unknown to an earlier one that
    // has hints, and a field a version requires is still required.
    for (version, place, name) in [
        (1, "", "answerMode"),
        (4, "", "areas"),
        (9, "", "tileRuns"),
        (2, "rules", "regionShape"),
        (11, "rules", "groups"),
        (12, "rules", "shading"),
    ] {
        let mut document = with_hints(&minimal(version), advice());
        let (fields, path) = if place.is_empty() {
            (&mut document, "puzzle".to_owned())
        } else {
            (&mut document[place], format!("puzzle.{place}"))
        };
        fields[name] = Value::Null;
        refused(&document, &path, &format!("unknown field {name:?}"));
    }
    for (version, place, name) in [
        (2, "", "answerMode"),
        (10, "", "tileRuns"),
        (12, "rules", "groups"),
        (13, "rules", "shading"),
    ] {
        let mut document = with_hints(&minimal(version), advice());
        let (fields, path) = if place.is_empty() {
            (&mut document, "puzzle".to_owned())
        } else {
            (&mut document[place], format!("puzzle.{place}"))
        };
        fields.as_object_mut().expect("an object").remove(name);
        refused(&document, &path, &format!("missing field {name:?}"));
    }
}

#[test]
fn hints_at_the_limits_are_accepted() {
    let longest = "\u{1F9E9}".repeat(MAX_AUTHOR_HINT_CHARS);
    assert_eq!(longest.len(), 4 * MAX_AUTHOR_HINT_CHARS);
    // As many hints as a puzzle can have, each as long as a hint can be.
    let mut fullest = vec!["x".repeat(MAX_AUTHOR_HINT_CHARS); MAX_AUTHOR_HINTS - 1];
    fullest.push(longest.clone());
    let accepted = [
        json!(["x"]),
        json!(["\u{1F9E9}"]),
        json!([longest]),
        json!(fullest),
        // One character that is not white space is enough, wherever it is.
        json!([" \t\u{A0}.\u{3000}\n"]),
        json!(["\u{FEFF}x"]),
        // These look empty and are not white space.
        json!([
            "\u{200B}", "\u{200C}", "\u{200D}", "\u{2060}", "\u{180E}", "\u{1F}", "\u{0}"
        ]),
        // A hint may repeat another and say anything at all.
        json!(["same", "same", "same"]),
        json!(["null", "[]", "{\"authorHints\":[]}", "\\ud800"]),
    ];
    for version in [1, 10, 11, 13] {
        for hints in &accepted {
            let document = with_hints(&minimal(version), hints.clone());
            assert_eq!(hints_of(&document), Ok(strings(hints)), "version {version}");
        }
    }
}

#[test]
fn malformed_hints_are_refused_where_they_stand() {
    let filled = |last: Value| {
        let mut hints = vec![json!("x"); MAX_AUTHOR_HINTS - 1];
        hints.push(last);
        Value::Array(hints)
    };
    let an_array = |found: &str| format!("expected an array, found {found}");
    let a_string = |found: &str| format!("expected a string, found {found}");
    let too_long = |length: usize| {
        format!("the hint has {length} characters; the limit is {MAX_AUTHOR_HINT_CHARS}")
    };
    let empty = "the hint is empty; a hint has at least one character that is not white space";
    let blank = "the hint is blank; a hint has at least one character that is not white space";
    let all_blank: String = blanks().into_iter().collect();
    let over = MAX_AUTHOR_HINT_CHARS + 1;
    let malformed: Vec<(Value, &str, String)> = vec![
        // The field is a list or it is not there.
        (Value::Null, "", an_array("null")),
        (json!("advice"), "", an_array("a string")),
        (json!({ "0": "advice" }), "", an_array("an object")),
        (json!(1), "", an_array("a number")),
        (json!(false), "", an_array("a boolean")),
        (
            json!([]),
            "",
            "expected 1 to 16 hints, found 0; a puzzle without hints leaves the field out"
                .to_owned(),
        ),
        (
            json!(vec!["x"; MAX_AUTHOR_HINTS + 1]),
            "",
            "expected 1 to 16 hints, found 17".to_owned(),
        ),
        // Every hint is a string.
        (json!([7]), "[0]", a_string("a number")),
        (json!(["x", null]), "[1]", a_string("null")),
        (json!(["x", "y", ["z"]]), "[2]", a_string("an array")),
        (json!(["x", { "text": "y" }]), "[1]", a_string("an object")),
        (json!([true, "x"]), "[0]", a_string("a boolean")),
        // Every hint says something.
        (json!([""]), "[0]", empty.to_owned()),
        (json!(["x", "y", ""]), "[2]", empty.to_owned()),
        (json!(["x", " "]), "[1]", blank.to_owned()),
        (json!([" \t\r\n"]), "[0]", blank.to_owned()),
        (json!([all_blank]), "[0]", blank.to_owned()),
        (filled(json!("\u{FEFF}")), "[15]", blank.to_owned()),
        // Every hint is short enough, counted in characters and not in the
        // units of any encoding.
        (json!(["x".repeat(over)]), "[0]", too_long(over)),
        (json!(["\u{1F9E9}".repeat(over)]), "[0]", too_long(over)),
        (json!(["x", " ".repeat(over)]), "[1]", too_long(over)),
        (filled(json!(MARKER.repeat(100))), "[15]", too_long(1300)),
        // The first problem is the one reported.
        (json!(["", 7]), "[0]", empty.to_owned()),
        (json!([7, ""]), "[0]", a_string("a number")),
    ];
    for version in [1, 10, 11, 13] {
        for (hints, place, problem) in &malformed {
            let document = with_hints(&minimal(version), hints.clone());
            refused(&document, &format!("puzzle.authorHints{place}"), problem);
            // What is wrong is said without the words of the hint.
            assert!(!problem.contains(MARKER), "{problem}");
        }
    }
}

#[test]
fn a_hint_is_blank_exactly_when_it_is_all_white_space() {
    let blanks = blanks();
    for document in [minimal(10), minimal(13)] {
        // Each blank character alone, and each beside the others.
        for &blank in &blanks {
            for hint in [blank.to_string(), format!("{blank}\u{20}{blank}")] {
                let error = hints_of(&with_hints(&document, json!(["x", hint])))
                    .expect_err(&format!("U+{:04X} is blank", u32::from(blank)));
                assert_eq!(error.path(), "puzzle.authorHints[1]");
            }
        }
        // Every other character alone is a hint, as many to a document as it
        // takes.
        let others: Vec<String> = (char::MIN..=char::MAX)
            .filter(|character| !blanks.contains(character))
            .map(String::from)
            .collect();
        assert_eq!(others.len(), 0x0011_0000 - 0x800 - blanks.len());
        for hints in others.chunks(MAX_AUTHOR_HINTS) {
            let decoded = hints_of(&with_hints(&document, json!(hints)));
            assert_eq!(decoded.as_deref(), Ok(hints), "{hints:?}");
        }
    }
}

#[test]
fn half_of_a_surrogate_pair_is_not_text() {
    for version in [1, 10, 11, 13] {
        let text = with_hints(&minimal(version), json!(["PLACE"])).to_string();
        let decode = |hint: &str| {
            let text = text.replace("PLACE", hint);
            let decoded = if version >= 11 {
                DigitPuzzle::from_json(&text).map(|puzzle| puzzle.author_hints().to_vec())
            } else {
                Puzzle::from_json(&text).map(|puzzle| puzzle.author_hints().to_vec())
            };
            let solve = format!(r#"{{"op":"solve","puzzle":{text}}}"#);
            let response: Value =
                serde_json::from_slice(&respond(solve.as_bytes())).expect("responses are JSON");
            assert_eq!(response["status"] == "error", decoded.is_err(), "{hint}");
            decoded
        };
        for half in [
            r"\ud800",
            r"\udc00",
            r"x\udbffy",
            r"\ud83e",
            r"\udde9\ud83e",
            concat!(r"\ud83e", r"\ud83e", r"\udde9"),
        ] {
            let error = decode(half).expect_err("half a pair is not text");
            assert_eq!(error.path(), "puzzle", "{half}");
            assert!(error.problem().starts_with("not valid JSON"), "{error}");
        }
        // A whole pair is one character, however it is written.
        assert_eq!(decode(ESCAPED_PAIR), Ok(vec!["\u{1F9E9}".to_owned()]));
        let pairs = ESCAPED_PAIR.repeat(MAX_AUTHOR_HINT_CHARS);
        assert_eq!(
            decode(&pairs),
            Ok(vec!["\u{1F9E9}".repeat(MAX_AUTHOR_HINT_CHARS)])
        );
        let error = decode(&format!("{pairs}{ESCAPED_PAIR}")).expect_err("one pair too many");
        assert_eq!(
            error.to_string(),
            "puzzle.authorHints[0]: the hint has 501 characters; the limit is 500"
        );
    }
}

#[test]
fn only_the_one_field_at_the_top_of_a_puzzle_is_known() {
    for version in [1, 10, 11, 13] {
        let plain = minimal(version);
        for name in [
            "authorhints",
            "AuthorHints",
            "author_hints",
            "hints",
            "authorHint",
        ] {
            let mut document = plain.clone();
            document[name] = advice();
            refused(&document, "puzzle", &format!("unknown field {name:?}"));
            // The right field beside it changes nothing.
            let document = with_hints(&document, advice());
            refused(&document, "puzzle", &format!("unknown field {name:?}"));
        }
        let mut document = plain.clone();
        document["rules"]["authorHints"] = advice();
        refused(&document, "puzzle.rules", "unknown field \"authorHints\"");

        // Hints belong to the puzzle, not to a request or an answer.
        let hinted = with_hints(&plain, advice());
        let solved = request(&json!({ "op": "solve", "puzzle": hinted }));
        let mut answer = solved["solutions"][0].clone();
        assert!(answer.is_object(), "{solved}");
        answer["authorHints"] = advice();
        assert_eq!(
            request(&json!({ "op": "check", "puzzle": hinted, "answer": answer })),
            json!({ "status": "error", "message": "answer: unknown field \"authorHints\"" })
        );
        assert_eq!(
            request(&json!({ "op": "solve", "puzzle": hinted, "authorHints": advice() })),
            json!({ "status": "error", "message": "request: unknown field \"authorHints\"" })
        );
    }
}

/// Sends the request `build` makes of a document, and of the same document
/// with hints, and requires one response to both that repeats no hint.
fn unchanged_by_hints(name: &str, document: &Value, build: impl Fn(&Value) -> Value) -> String {
    let plain = response_to(&build(document));
    let hinted = response_to(&build(&with_hints(document, advice())));
    assert_eq!(hinted, plain, "{name}");
    assert!(!hinted.contains(MARKER), "{name}: {hinted}");
    plain
}

/// A solve request about a document, with a budget or with the default one.
fn solve_request(document: &Value, limit: Option<u64>) -> Value {
    let mut sent = json!({ "op": "solve", "puzzle": document });
    if let Some(limit) = limit {
        sent["limit"] = json!(limit);
    }
    sent
}

#[test]
fn hints_change_no_analysis_at_any_budget() {
    let mut statuses = BTreeSet::new();
    let mut documents: Vec<(String, Value)> = ["multiple.json", "unique.json", "none.json"]
        .iter()
        .map(|&file| (file.to_owned(), read(file)))
        .collect();
    for file in EXAMPLES {
        for case in cases(file) {
            documents.push((format!("{file}: {}", case["name"]), case["puzzle"].clone()));
        }
    }
    for case in cases("accepted.json") {
        documents.push((format!("accepted: {}", case["name"]), case["input"].clone()));
    }
    let mut families = [0, 0];
    for (name, document) in &documents {
        families[usize::from(is_digit(document))] += 1;
        for limit in LIMITS {
            let name = format!("{name} at {limit:?}");
            let response =
                unchanged_by_hints(&name, document, |document| solve_request(document, limit));
            let response: Value = serde_json::from_str(&response).expect("responses are JSON");
            let status = response["status"].as_str().expect("a status").to_owned();
            assert_ne!(status, "error", "{name}");
            statuses.insert(status);
        }
    }
    // Both families were asked, and the budgets ended some searches early
    // and let others finish.
    assert!(families.iter().all(|&count| count > 20), "{families:?}");
    let seen: Vec<&str> = statuses.iter().map(String::as_str).collect();
    assert_eq!(seen, ["inconclusive", "multiple", "none", "unique"]);
}

#[test]
fn hints_change_no_verdict_on_an_answer() {
    let mut statuses = BTreeSet::new();
    for file in ["checks.json", "digit-checks.json"] {
        for case in cases(file) {
            let name = format!("{file}: {}", case["name"]);
            let document = match &case["puzzle"] {
                Value::String(example) => read(example),
                inline => inline.clone(),
            };
            // A puzzle that is no object has nowhere to put a hint.
            if !document.is_object() {
                continue;
            }
            let response = unchanged_by_hints(
                &name,
                &document,
                |document| json!({ "op": "check", "puzzle": document, "answer": case["answer"] }),
            );
            let response: Value = serde_json::from_str(&response).expect("responses are JSON");
            assert_eq!(response["status"], case["status"], "{name}");
            statuses.insert((file, response["status"].to_string()));
        }
    }
    // Each file gave every verdict, and the messages of the rejections were
    // compared above.
    assert_eq!(statuses.len(), 6, "{statuses:?}");
}

#[test]
fn hints_change_no_explained_digit() {
    let mut statuses = BTreeSet::new();
    for case in cases("digit-hints.json") {
        let name = case["name"].to_string();
        let sent = &case["request"];
        if !sent["puzzle"].is_object() {
            continue;
        }
        let response = unchanged_by_hints(&name, &sent["puzzle"], |document| {
            let mut sent = sent.clone();
            sent["puzzle"] = document.clone();
            sent
        });
        let response: Value = serde_json::from_str(&response).expect("responses are JSON");
        assert_eq!(response["status"], case["expected"]["status"], "{name}");
        statuses.insert(response["status"].to_string());
    }
    // The engine's own hints, its reasons for giving none, and its refusals
    // were all compared.
    assert_eq!(statuses.len(), 3, "{statuses:?}");
}

#[test]
fn hints_change_no_explanation_of_a_malformed_puzzle() {
    // Whatever else is wrong with a document is reported as it was: before
    // well-formed hints or after them, never instead of them.
    let mut compared = 0;
    for (file, field) in [
        ("malformed.json", "input"),
        ("digit-malformed.json", "puzzle"),
    ] {
        let path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../fixtures")
            .join(file);
        let text = std::fs::read_to_string(&path).expect("the file can be read");
        // One case of the digit file is no JSON this crate reads, so the
        // cases are taken one at a time.
        let listed: Vec<BTreeMap<String, Box<RawValue>>> =
            serde_json::from_str(&text).expect("an array of cases");
        for case in &listed {
            let Ok(document) = serde_json::from_str::<Value>(case[field].get()) else {
                continue;
            };
            if !document.is_object() {
                continue;
            }
            let name = format!("{file}: {}", case["name"].get());
            let response =
                unchanged_by_hints(&name, &document, |document| solve_request(document, None));
            assert!(
                response.contains(r#""status":"error""#),
                "{name}: {response}"
            );
            compared += 1;
        }
    }
    assert!(compared > 100, "{compared}");
}

#[test]
fn the_engine_gives_the_same_results_to_a_puzzle_with_hints() {
    // Without the request format: the same analyses, verdicts and hints, one
    // budget at a time across the point where the search first finishes.
    let mut statuses = [BTreeSet::new(), BTreeSet::new()];
    for version in 1..=10 {
        let plain = Puzzle::from_value(&minimal(version)).expect("the puzzle decodes");
        let hinted = Puzzle::from_value(&with_hints(&minimal(version), advice()))
            .expect("the puzzle decodes");
        for limit in 1..=120 {
            let analysis = solve(&plain, limit);
            assert_eq!(
                solve(&hinted, limit),
                analysis,
                "version {version} at {limit}"
            );
            for answer in &analysis.solutions {
                assert_eq!(check(&hinted, answer), Ok(()));
            }
            statuses[0].insert(format!("{:?}", analysis.status));
        }
        // A rejection is worded the same.
        let mut wrong = solve(&plain, 120).solutions.remove(0);
        wrong.colors[1].1 = wrong.colors[0].1;
        let verdict = check(&plain, &wrong);
        assert!(verdict.is_err(), "{verdict:?}");
        assert_eq!(check(&hinted, &wrong), verdict);
    }
    for version in 11..=13 {
        // A blank board takes a search, and Four corners none.
        let mut blank = minimal(version);
        blank["givens"] = json!([]);
        for document in [minimal(version), blank] {
            let plain = DigitPuzzle::from_value(&document).expect("the puzzle decodes");
            let hinted = DigitPuzzle::from_value(&with_hints(&document, advice()))
                .expect("the puzzle decodes");
            for limit in 1..=120 {
                let analysis = solve_digits(&plain, limit);
                assert_eq!(
                    solve_digits(&hinted, limit),
                    analysis,
                    "{version} at {limit}"
                );
                let hint = hint_digits(&plain, &[], limit);
                assert_eq!(
                    hint_digits(&hinted, &[], limit),
                    hint,
                    "{version} at {limit}"
                );
                let explained = format!("{hint:?}");
                assert!(!explained.contains(MARKER), "{explained}");
                for answer in &analysis.solutions {
                    assert_eq!(check_digits(&hinted, answer), Ok(()));
                    let mut wrong = answer.clone();
                    wrong.digits[0].1 = wrong.digits[1].1;
                    let verdict = check_digits(&plain, &wrong);
                    assert!(verdict.is_err(), "{verdict:?}");
                    assert_eq!(check_digits(&hinted, &wrong), verdict);
                }
                statuses[1].insert(format!("{:?}", analysis.status));
            }
        }
    }
    // The budgets ran from too small to large enough in both families.
    for seen in &statuses {
        assert!(
            seen.contains(&format!("{:?}", Status::Inconclusive)),
            "{seen:?}"
        );
        assert!(seen.len() > 1, "{seen:?}");
    }
}

#[test]
fn the_fullest_hints_fit_in_a_request() {
    // Sixteen hints of 500 characters, each character written the longest
    // way JSON has: twelve bytes for the two halves of a pair.
    let hint = format!("\"{}\"", ESCAPED_PAIR.repeat(MAX_AUTHOR_HINT_CHARS));
    let hints = format!("[{}]", vec![hint; MAX_AUTHOR_HINTS].join(","));
    assert!(hints.len() > 12 * MAX_AUTHOR_HINT_CHARS * MAX_AUTHOR_HINTS);
    let mut largest = 0;
    for (file, field) in [("accepted.json", "input"), ("digit-groups.json", "puzzle")] {
        for case in cases(file) {
            let name = &case["name"];
            let document = &case[field];
            let plain = json!({ "op": "solve", "limit": 50, "puzzle": document }).to_string();
            let puzzle = with_hints(document, json!("PLACE")).to_string();
            let puzzle = puzzle.replace("\"PLACE\"", &hints);
            let hinted = format!(r#"{{"op":"solve","limit":50,"puzzle":{puzzle}}}"#);
            largest = largest.max(hinted.len());
            let response = respond(hinted.as_bytes());
            assert_eq!(response, respond(plain.as_bytes()), "{name}");
            let response: Value = serde_json::from_slice(&response).expect("responses are JSON");
            assert_ne!(response["status"], "error", "{name}: {response}");
        }
    }
    // The largest puzzles of the shared files leave room to spare beside
    // them.
    assert!(
        largest > hints.len() && largest < MAX_REQUEST_BYTES / 2,
        "{largest}"
    );
}

#[test]
fn the_shared_hint_cases_decode_as_the_file_says() {
    // Counted by family, then by whether the case is valid.
    let mut seen = [[0_usize; 2]; 2];
    let mut hinted = 0;
    for case in cases("author-hints.json") {
        let name = &case["name"];
        let document = &case["puzzle"];
        let valid = case["valid"]
            .as_bool()
            .unwrap_or_else(|| panic!("{name}: valid should be true or false"));
        assert!(document.is_object(), "{name}: a case holds a full puzzle");
        seen[usize::from(is_digit(document))][usize::from(valid)] += 1;

        let mut stripped = document.clone();
        let listed = stripped
            .as_object_mut()
            .and_then(|fields| fields.remove("authorHints"));
        let decoded = hints_of(document);
        assert_eq!(decoded.is_ok(), valid, "{name}: {decoded:?}");
        let response = request(&json!({ "op": "solve", "puzzle": document }));
        match decoded {
            Ok(hints) => {
                // The hints are those of the file, and a puzzle without the
                // field has none.
                let expected = listed.as_ref().map_or_else(Vec::new, strings);
                assert_eq!(hints, expected, "{name}");
                hinted += usize::from(!hints.is_empty());
                // The analysis is that of the puzzle without them.
                assert_ne!(response["status"], "error", "{name}: {response}");
                let bare = request(&json!({ "op": "solve", "puzzle": stripped }));
                assert_eq!(response, bare, "{name}");
                if is_digit(document) {
                    let puzzle = DigitPuzzle::from_value(document).expect("it decoded above");
                    assert_eq!(&puzzle.to_value(), document, "{name}");
                    assert_eq!(
                        Some(puzzle.version()),
                        document["version"].as_u64(),
                        "{name}"
                    );
                }
            }
            Err(error) => {
                let failure = json!({ "status": "error", "message": error.to_string() });
                assert_eq!(response, failure, "{name}");
                // A puzzle that is sound without its hints is refused for
                // them, at the list or at one hint of it.
                if hints_of(&stripped).is_ok() {
                    assert!(
                        error.path().starts_with("puzzle.authorHints"),
                        "{name}: {error}"
                    );
                }
            }
        }
    }
    // Both families have cases to accept and cases to refuse.
    assert!(seen.iter().flatten().all(|&count| count > 0), "{seen:?}");
    assert!(hinted > 0, "author-hints.json has no puzzle with hints");
}
