//! Rules as blocks, and what fits into their gaps.
#[expect(dead_code, reason = "the other tests need more of it")]
mod cases;

use cases::board;
use logic_grids_rules::{Bit, Block, Build, Choice, Fills, Of, PathStep, Piece, Problem, Shows};
use serde_json::{Value, json};

fn path(steps: &Value) -> Vec<PathStep> {
    let step = |step: &Value| match step {
        Value::String(name) => name[..].into(),
        step => usize::try_from(step.as_u64().unwrap()).unwrap().into(),
    };
    steps.as_array().unwrap().iter().map(step).collect()
}
fn build(rules: Value, rule: usize) -> Result<Build, Problem> {
    let mut file = board();
    file["rules"] = rules;
    Build::read(&file.to_string(), rule)
}
fn text(rule: &Value) -> String {
    let blocks = build(json!([rule]), 0).unwrap().blocks();
    blocks.text(&blocks.root, None)
}
fn fills(rule: &Value, at: &Value) -> Fills {
    build(json!([rule]), 0).unwrap().fills(&path(at)).unwrap()
}
fn texts(fills: &Fills, of: Of) -> Vec<&str> {
    let all = fills.all.iter().filter(|one| one.of == of);
    all.map(|one| &one.text[..]).collect()
}
/// For every cell.
fn cells(must: &Value) -> Value {
    json!({ "each": ["$a", ["every", "cell"]], "must": must })
}

#[test]
fn a_rule_reads_well_on_its_blocks() {
    let row = json!(["at", "$r", "cell"]);
    for (rule, says) in [
        (json!({ "must": null }), "___"),
        (
            cells(&json!(["=", ["value", "digit", "$a"], null])),
            "for every cell among all cells, the digit of the cell is ___",
        ),
        (
            json!({ "each": ["$r", ["lines", "row"]], "must":
                ["<=", ["count", "$c", row, ["value", "shade", "$c"]], 2] }),
            "for every row among all rows, how many cells among cells in the row where the cell has a shade is at most 2",
        ),
        // Two places with the same word get letters. A condition that was left out isn't shown.
        (
            cells(&json!([
                "some",
                "$b",
                ["at", "$a", "cell"],
                ["connected", "$c", ["at", "$b", "cell"]]
            ])),
            "for every cell A among all cells, for at least one cell B among cells touching cell A by side, the cells C among cells touching cell B by side are in one piece, touching by side",
        ),
        // A ready-made rule is taken apart. What is missing in there is a gap.
        (
            json!({ "use": "add up", "with": { "digit": "digit", "group": ["given", "cage"] } }),
            "for every cage among those cages among all cages where the cage has ___, the ___ of the cage is the sum over every cell among those cells among cells in the cage where the cell has a digit of the digit of the cell",
        ),
        (
            json!({ "must": ["=", ["value", "total"], 9] }),
            "the total is 9",
        ),
        (
            json!({ "must": ["and", true, false, null] }),
            "always and never and ___",
        ),
        // Whatever is no piece of a rule can be taken out.
        (
            json!({ "must": ["not", ["rhymes"]] }),
            "it is not so that 'rhymes'",
        ),
        (json!({ "must": ["not", "x"] }), "it is not so that 'x'"),
    ] {
        assert_eq!(text(&rule), says, "{rule}");
    }
}

#[test]
fn a_block_shows_all_parts_of_its_piece() {
    fn paths(block: &Block, found: &mut Vec<Vec<PathStep>>) {
        found.push(block.path.clone());
        let Shows::Parts { parts, .. } = &block.shows else {
            return;
        };
        for part in parts {
            match part {
                Bit::Block(block) => paths(block, found),
                Bit::Choice(Choice { path, .. }) => found.push(path.clone()),
                _ => {}
            }
        }
    }
    let (cell, cells) = (
        json!(["first", ["every", "cell"]]),
        json!(["every", "cell"]),
    );
    let shaded = json!(["value", "shade", "$x"]);
    let digit = json!(["value", "digit", "$x"]);
    for tree in [
        json!(["in", cell, ["at", cell, "cell", "by side or corner"]]),
        json!(["in", cell, ["where", "$x", cells, shaded]]),
        json!(["in", cell, ["while", "$x", cells, shaded]]),
        json!(["in", cell, ["area", "patch", cell]]),
        json!(["in", cell, ["before", cell, cells]]),
        json!(["in", cell, ["ray", cell, ["direction", "up"], "cell"]]),
        json!(["in", cell, ["reach", "$x", "$y", cells, shaded, "by side"]]),
        json!([
            "=",
            1,
            ["steps", "$x", "$y", cells, shaded, cell, "by side"]
        ]),
        json!(["in", ["opposite", cell, cell], ["given", "clue"]]),
        json!(["same shape", cells, cells, "turned"]),
        json!(["shape on", cells, "clue", "turned"]),
        json!(["has", "digit", cell]),
        json!([
            "=",
            ["count", "$x", cells, shaded],
            ["sum", "$x", cells, digit]
        ]),
        json!([
            "=",
            ["product", "$x", cells, digit],
            ["different", "$x", cells, digit]
        ]),
        json!([
            "<",
            ["least", "$x", cells, digit],
            ["digits", "$x", cells, digit]
        ]),
        json!(["=", ["+", 1, 2, 3], ["-", 1, ["*", 2, ["apart", 3, 4]]]]),
        json!(["=", ["whole", 5, 2], ["rest", 5, ["either", true, 1, 2]]]),
        json!(["=", ["position", cell, cells], 1]),
        json!(["if", ["or", true, false, true], ["not", true]]),
        json!(["distinct", "$x", cells, digit]),
        json!(["connected", "$x", cells, shaded, "by side or corner"]),
    ] {
        let blocks = build(json!([{ "must": tree }]), 0).unwrap().blocks();
        let mut found = vec![];
        paths(&blocks.root, &mut found);
        let mut open = vec![(path(&json!(["must"])), &tree)];
        while let Some((at, tree)) = open.pop() {
            for (k, part) in tree.as_array().into_iter().flatten().enumerate().skip(1) {
                let mut own = at.clone();
                own.push(k.into());
                let is_name = part.as_str().is_some_and(|name| name.starts_with('$'));
                let is_shown = found.contains(&own);
                // The place where a name is new can't be changed.
                assert!(is_shown || is_name, "{own:?} in {tree}");
                open.push((own, part));
            }
        }
    }
}

/// Whatever a rule can be made of has to be within reach.
#[test]
fn every_piece_is_offered_or_can_be_exchanged_for_one_that_is() {
    let number = json!(["=", null, 1]);
    let gaps = [
        (json!(null), json!(["must"])),
        (number, json!(["must", 1])),
        (json!(["in", null, null]), json!(["must", 1])),
        (json!(["in", null, null]), json!(["must", 2])),
        (
            json!(["in", null, ["ray", null, null, "cell"]]),
            json!(["must", 2, 2]),
        ),
    ];
    let mut names = vec![];
    for (must, at) in gaps {
        let rules = json!([cells(&must), { "name": "calm", "each": ["$x", ["every", "side"]], "must": true }]);
        let fills = build(rules, 0).unwrap().fills(&path(&at)).unwrap();
        for fill in &fills.all {
            names.extend(fill.with[0].as_str().map(str::to_owned));
            assert_eq!(fill.help.is_empty(), fill.of == Of::Name, "{fill:?}");
        }
    }
    for piece in Piece::ALL {
        let is_there = |name: &str| names.iter().any(|one| one == name);
        let compares = ["!=", "<", "<=", ">", ">="].contains(&piece.name());
        assert!(is_there(piece.name()) || compares, "{piece:?}");
    }
    let blocks = build(json!([{ "must": ["=", 1, 2] }]), 0).unwrap().blocks();
    let Some(Block {
        shows: Shows::Parts { parts, .. },
        ..
    }) = blocks.find(&path(&json!(["must"])))
    else {
        panic!("{blocks:?}");
    };
    let Some(Bit::Choice(choice)) = parts.iter().find(|part| matches!(part, Bit::Choice(_))) else {
        panic!("{parts:?}");
    };
    let names: Vec<_> = choice.all.iter().map(|(with, _)| with.clone()).collect();
    assert_eq!(names, ["=", "!=", "<", "<=", ">", ">="]);
}

#[test]
fn only_what_fits_is_offered() {
    // A digit lies on cells, so a side is no place for one.
    let side =
        json!({ "each": ["$s", ["every", "side"]], "must": ["=", ["value", "digit", null], 1] });
    let fits = fills(&side, &json!(["must", 1, 2]));
    assert_eq!(texts(&fits, Of::Name), [""; 0]);
    assert!(
        texts(&fits, Of::Piece).contains(&"the first of cells at the side"),
        "{fits:?}"
    );
    assert!(!fits.number);
    let cell = cells(&json!(["=", ["value", "digit", null], 1]));
    assert_eq!(
        texts(&fills(&cell, &json!(["must", 1, 2])), Of::Name),
        ["the cell"]
    );
    // What is around the gap matters, even if there are other gaps in it.
    let before = cells(&json!(["in", "$a", ["before", null, null]]));
    let fits = fills(&before, &json!(["must", 2, 2]));
    let all: Vec<_> = fits.all.iter().map(|one| &one.text[..]).collect();
    assert!(
        all.contains(&"all cells") && !all.contains(&"all sides"),
        "{all:?}"
    );
    // A yes or no counts as a number, but is hardly meant.
    let number = cells(&json!(["+", null, 1]));
    let number = fills(
        &cells(&json!(["=", 1, number["must"]])),
        &json!(["must", 2, 1]),
    );
    assert!(
        number.number && texts(&number, Of::Counted).contains(&"the cell has a shade"),
        "{number:?}"
    );
    assert!(texts(&number, Of::Thing).contains(&"the digit of the cell"));
    assert_eq!(number.all.last().unwrap().of, Of::Counted);
    // Next to a yes or no, another one is meant.
    let shade = fills(
        &cells(&json!(["=", ["value", "shade", "$a"], null])),
        &json!(["must", 2]),
    );
    assert!(
        texts(&shade, Of::Thing).contains(&"the cell has a digit"),
        "{shade:?}"
    );
}

/// Nobody looks for a count of sides where they want to say that a line ends.
#[test]
fn a_few_words_can_stand_for_several_pieces() {
    let must = path(&json!(["must"]));
    let mut file = board();
    file["layers"]["line"] = json!({ "on": "inner side" });
    file["layers"]["path"] = json!({ "on": "side" });
    let mut on_blocks = |each: &str, must: &Value| {
        file["rules"] = json!([{ "each": ["$a", ["every", each]], "must": must }]);
        Build::read(&file.to_string(), 0).unwrap()
    };
    let mut phrase = |each: &str, text: &str| {
        let fills = on_blocks(each, &Value::Null).fills(&must).unwrap().all;
        let found = fills.into_iter().find(|fill| fill.text == text)?;
        let blocks = on_blocks(each, &found.with).blocks();
        Some(blocks.text(&blocks.root, None))
    };
    for (each, words, says) in [
        (
            "cell",
            "the line passes through the cell",
            "for at least one inner side among inner sides at the cell, the inner side has a line",
        ),
        (
            "cell",
            "the line ends at the cell",
            "how many inner sides among inner sides at the cell where the inner side has a line is 1",
        ),
        (
            "corner",
            "the path passes through the corner",
            "for at least one side among sides at the corner, the side has a path",
        ),
        (
            "cell",
            "___ is odd",
            "the remainder of ___ divided by 2 is 1",
        ),
        (
            "cell",
            "___ is even",
            "the remainder of ___ divided by 2 is 0",
        ),
    ] {
        let says = format!("for every {each} among all {each}s, {says}");
        assert_eq!(phrase(each, words), Some(says), "{words}");
    }
    // Such a line runs from cell to cell, and what divides areas isn't one at all.
    assert_eq!(phrase("corner", "the line passes through the corner"), None);
    assert_eq!(phrase("cell", "the fence passes through the cell"), None);
}

#[test]
fn words_can_be_exchanged_for_those_that_fit() {
    let choices = |rule: Value, at: Value| {
        fn find(block: &Block, at: &[PathStep]) -> Option<Choice> {
            let Shows::Parts { parts, .. } = &block.shows else {
                return None;
            };
            parts.iter().find_map(|part| match part {
                Bit::Choice(choice) if choice.path == at => Some(choice.clone()),
                Bit::Block(block) => find(block, at),
                _ => None,
            })
        }
        let blocks = build(json!([rule]), 0).unwrap().blocks();
        let choice = find(&blocks.root, &path(&at)).unwrap();
        let all: Vec<_> = choice.all.into_iter().map(|(_, text)| text).collect();
        (choice.text, all)
    };
    let digit = cells(&json!(["=", ["value", "digit", "$a"], 1]));
    let (text, all) = choices(digit, json!(["must", 1, 1]));
    assert_eq!(
        (text.as_deref(), &all[..]),
        (
            Some("digit"),
            &["digit".into(), "shade".into(), "clue".into()][..]
        )
    );
    // Without a word, cells touch by side. Sides can touch in two ways.
    let connected = |kind: &str| json!({ "must": ["connected", "$x", ["every", kind]] });
    let (text, all) = choices(connected("cell"), json!(["must", 4]));
    assert_eq!(
        (text.as_deref(), &all[..]),
        (
            Some("by side"),
            &["by side".into(), "by side or corner".into()][..]
        )
    );
    let (text, all) = choices(connected("side"), json!(["must", 4]));
    assert_eq!(
        (text, &all[..]),
        (None, &["at a cell".into(), "at a corner".into()][..])
    );
    // A yes or no is neither more nor less than another.
    let (_, all) = choices(json!({ "must": ["=", true, false] }), json!(["must", 0]));
    assert_eq!(all, ["exactly when", "is the opposite of"]);
}

#[test]
fn what_stood_there_stays_if_it_can() {
    let rule = cells(&json!(["value", "shade", "$a"]));
    let fits = fills(&rule, &json!(["must"]));
    let not = fits.all.iter().find(|one| one.with[0] == "not").unwrap();
    assert_eq!(
        (&not.text[..], &not.with),
        (
            "it is not so that …",
            &json!(["not", ["value", "shade", "$a"]])
        )
    );
    // And the other way around.
    let not = cells(&not.with);
    let fits = fills(&not, &json!(["must"]));
    let same = fits.all.iter().filter(|one| one.with == rule["must"]);
    let same: Vec<_> = same.collect();
    // It is there only once, though the piece would also fit on its own.
    assert_eq!(same.len(), 1);
    assert_eq!(
        (&same[0].text[..], same[0].of),
        ("the cell has a shade", Of::Part)
    );
    // A part can't stay without the piece that names its places.
    let all = cells(&json!([
        "all",
        "$b",
        ["at", "$a", "cell"],
        ["value", "shade", "$b"]
    ]));
    assert_eq!(texts(&fills(&all, &json!(["must"])), Of::Part), [""; 0]);
    // New names are not those that are there already.
    let some = fills(&all, &json!(["must"]));
    let some = some.all.iter().find(|one| one.with[0] == "some").unwrap();
    assert_eq!(some.with[1], "$c");
}

#[test]
fn a_number_can_stand_for_a_symbol() {
    let mut file = board();
    file["layers"]["sky"] = json!({ "on": "cell", "names": ["sun", "moon"] });
    file["rules"] = json!([cells(&json!(["=", ["value", "sky", "$a"], 2]))]);
    let build = Build::read(&file.to_string(), 0).unwrap();
    let blocks = build.blocks();
    assert_eq!(
        blocks.text(&blocks.root, None),
        "for every cell among all cells, the sky of the cell is moon"
    );
    let fits = build.fills(&path(&json!(["must", 2]))).unwrap();
    let sun = fits.all.iter().find(|one| one.with == 1).unwrap();
    assert_eq!((&sun.text[..], fits.number), ("sun", false));
}

#[test]
fn a_rule_can_be_said_for_each_of_some_places() {
    let fits = fills(&json!({ "must": null }), &json!(["each"]));
    let cages = fits.all.iter().find(|one| one.text == "all cages").unwrap();
    assert_eq!(cages.with, json!(["$a", ["given", "cage"]]));
    // What it says has to hold for the new places as well.
    let digit = cells(&json!(["has", "digit", "$a"]));
    let fits = fills(&digit, &json!(["each"]));
    let all: Vec<_> = fits.all.iter().map(|one| &one.text[..]).collect();
    assert!(
        all.contains(&"all clues") && !all.contains(&"all cages"),
        "{all:?}"
    );
    assert!(fits.all.iter().all(|one| one.with[0] == "$a"));
}

#[test]
fn a_question_about_nothing_gets_a_message() {
    assert!(build(json!([]), 0).is_err());
    assert!(build(json!([3]), 0).is_err());
    let build = build(json!([cells(&json!(["value", "shade", "$a"]))]), 0).unwrap();
    for at in [
        json!([]),
        json!(["text"]),
        json!(["each", 0]),
        json!(["must", 0]),
        json!(["must", 1]),
        json!(["must", 7]),
        json!(["must", 2, 1]),
    ] {
        assert!(build.fills(&path(&at)).is_err(), "{at}");
    }
    // A list has room for one more, but nobody can make it endless.
    let both = json!({ "must": ["and", null] });
    assert_eq!(fills(&both, &json!(["must", 2])).all[0].of, Of::Thing);
    let build = crate::build(json!([both]), 0).unwrap();
    let far = json!(["must", u64::from(u32::MAX)]);
    assert!(build.fills(&path(&far)).is_err());
}
