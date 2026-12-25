//! The same calls with text in and JSON out. The wrappers for other languages pass these on, so all
//! of them say the same. The README describes what comes out.
use crate::clash::Blame;
use crate::compare::{Difference, Found, Wordings};
use crate::possible::Options;
use crate::prove::{Judgement, Verdict, judge};
use crate::recognise::Likeness;
use logic_grids_rules::{
    About, Bit, Block, Blocks, Broken, Build, Choice, Draft, Elsewhere, Fill, Fit, Halt, Halted,
    Layer, Note, Of, Offer, PathStep, Phrased, Place, Problem, Puzzle, Reason, Sentence, Sentences,
    Shows, SoFar, What, check_draft, reasons,
};
use serde_json::{Map, Value, json};

/// Tells what is wrong with the file of a puzzle, or what could be a slip.
#[must_use]
pub fn read(file: &str) -> Value {
    match Puzzle::read(file) {
        Ok(puzzle) => {
            let notes: Vec<_> = puzzle
                .notes()
                .iter()
                .map(|one| note(&puzzle, one))
                .collect();
            with(told(&[]), "notes", notes)
        }
        Err(problems) => told(&problems),
    }
}
fn note(puzzle: &Puzzle, note: &Note) -> Value {
    let mut told = json!({ "text": note.to_string() });
    match note {
        Note::LeftOut { rule, places, .. } => {
            let places: Vec<_> = places.iter().map(|&place| puzzle.name(place)).collect();
            told["rule"] = json!(rule);
            told["places"] = json!(places);
        }
        Note::Unasked { rule } => told["rule"] = json!(rule),
        Note::Unused { name } => told["about"] = json!(name),
        Note::Unread { name, number } => {
            told["about"] = json!(name);
            told["number"] = json!(number);
        }
    }
    told
}

/// Says the rules in plain words, also those that are unfinished.
#[must_use]
pub fn say(file: &str) -> Value {
    match Sentences::read(file) {
        Ok(Sentences { areas, rules }) => {
            let areas: Map<_, _> = areas
                .into_iter()
                .map(|(name, text)| (name, text.into()))
                .collect();
            let texts: Vec<_> = rules.iter().map(ToString::to_string).collect();
            let parts: Vec<_> = rules.iter().map(parts).collect();
            json!({ "areas": areas, "rules": texts, "parts": parts })
        }
        Err(problem) => told(&[problem]),
    }
}

/// A sentence piece by piece. A piece is a text, or what stands in a blank of a ready-made rule.
fn parts(sentence: &Sentence) -> Value {
    let part = |Phrased { text, blank }: &Phrased| {
        let Some(filling) = blank else {
            return Value::from(&text[..]);
        };
        let mut part = json!({ "blank": filling.blank, "text": text });
        if !filling.choices.is_empty() {
            part["choices"] = json!(filling.choices);
        }
        if filling.number {
            part["number"] = true.into();
        }
        part
    };
    sentence.0.iter().map(part).collect()
}

/// Lists the ready-made rules that can be about something in the puzzle. `question` names it, as
/// `{"about": "cage"}`. With `"ordered": true`, the order of the cells in an item means something.
/// `{}` asks for rules that need nothing but the grid, areas, and what the player enters. With an
/// `answer`, those that it obeys come first, and it tells which numbers go into them.
#[must_use]
pub fn offer(file: &str, question: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = || -> Result<_, Problem> {
        let question: Value = serde_json::from_str(question)
            .map_err(|error| format!("This is not a question about a puzzle. {error}."))?;
        let about = About {
            name: question["about"].as_str(),
            ordered: question["ordered"] == true,
        };
        match question.get("answer") {
            None => Offer::all(file, about),
            Some(answer) => Offer::weighed(file, about, &answer.to_string(), stop),
        }
    };
    match ask() {
        Ok(offers) => json!({ "offers": offers.iter().map(offered).collect::<Vec<_>>() }),
        Err(problem) => told(&[problem]),
    }
}
fn offered(offer: &Offer) -> Value {
    let Offer {
        name,
        with: blanks,
        says,
        fit: found,
    } = offer;
    let told = json!({ "use": name, "with": blanks, "parts": parts(says) });
    match found {
        Some(found) => with(told, "fit", fit(found)),
        None => told,
    }
}

/// How a rule goes with an answer.
fn fit(fit: &Fit) -> Value {
    let Fit {
        obeyed,
        broken,
        open,
        places,
        elsewhere,
    } = fit;
    let told = json!({ "obeyed": obeyed, "broken": broken, "open": open, "places": places });
    match elsewhere {
        Some(Elsewhere { obeyed, broken }) => with(
            told,
            "elsewhere",
            json!({ "obeyed": obeyed, "broken": broken }),
        ),
        None => told,
    }
}

/// Shows a rule as blocks with gaps, also when it is unfinished. `question` names it by its
/// position, as `{"rule": 2}`. A ready-made rule is taken apart.
#[must_use]
pub fn build(file: &str, question: &str) -> Value {
    let ask = || -> Result<_, Problem> {
        let (build, _) = open(file, question)?;
        let blocks = build.blocks();
        Ok(json!({ "rule": build.rule(), "blocks": shown(&blocks, &blocks.root)["parts"] }))
    };
    ask().unwrap_or_else(|problem| told(&[problem]))
}

/// Lists what fits at a place of a rule, as `{"rule": 2, "path": ["must", 1]}`.
#[must_use]
pub fn fill(file: &str, question: &str) -> Value {
    let ask = || -> Result<_, Problem> {
        let (build, path) = open(file, question)?;
        let fills = build.fills(&path)?;
        let fits: Value = fills.all.iter().map(fitting).collect();
        Ok(json!({ "fits": fits, "number": fills.number }))
    };
    ask().unwrap_or_else(|problem| told(&[problem]))
}

fn fitting(fill: &Fill) -> Value {
    let of = match fill.of {
        Of::Name => "name",
        Of::Part => "part",
        Of::Thing => "thing",
        Of::Piece => "piece",
        Of::Counted => "counted",
    };
    let mut told = json!({ "with": fill.with, "text": fill.text, "of": of });
    if !fill.help.is_empty() {
        told["help"] = fill.help.into();
    }
    if !fill.alike.is_empty() {
        let alike = fill.alike.iter();
        told["alike"] = alike
            .map(|(with, text)| json!({ "with": with, "text": text }))
            .collect();
    }
    told
}

fn number(at: &Value) -> Option<usize> {
    at.as_u64().and_then(|at| usize::try_from(at).ok())
}
/// A question about a rule, and the position of the rule.
fn about_a_rule(question: &str) -> Result<(Value, usize), String> {
    let question: Value = serde_json::from_str(question)
        .map_err(|error| format!("This is not a question about a rule. {error}."))?;
    let rule = number(&question["rule"]);
    let rule = rule.ok_or_else(|| "Say which rule, by its position.".to_string())?;
    Ok((question, rule))
}

/// The rule that a question is about, and the path in it.
fn open(file: &str, question: &str) -> Result<(Build, Vec<PathStep>), Problem> {
    let (question, rule) = about_a_rule(question)?;
    let step = |step: &Value| match step {
        Value::String(name) => Some(PathStep::Name(name.clone())),
        step => number(step).map(PathStep::At),
    };
    let path = question["path"].as_array();
    let path = path.map(|path| path.iter().map(step).collect::<Option<_>>());
    let path = path.unwrap_or(Some(vec![]));
    let path = path.ok_or_else(|| "A path has names and positions.".to_string())?;
    Ok((Build::read(file, rule)?, path))
}

fn shown(blocks: &Blocks, block: &Block) -> Value {
    let mut told = json!({ "path": way(&block.path), "is": block.is });
    if block.extra {
        told["extra"] = true.into();
    }
    match &block.shows {
        Shows::Number(number) => told["number"] = json!(number),
        Shows::Name(name) => told["text"] = json!(blocks.called(*name)),
        Shows::Gap { takes, optional } => {
            told["gap"] = json!(takes);
            if *optional {
                told["optional"] = true.into();
            }
        }
        Shows::Choice(choice) => {
            told["text"] = json!(choice.text);
            told["choices"] = choices(choice);
        }
        Shows::Parts { parts, help } => {
            let part = |part: &Bit| match part {
                Bit::Text(text) | Bit::Lead(text) => json!(text),
                Bit::New(name) => json!({ "name": blocks.called(*name) }),
                Bit::Block(block) => shown(blocks, block),
                Bit::Choice(choice) => chosen(choice),
            };
            told["parts"] = parts.iter().map(part).collect();
            if !help.is_empty() {
                told["help"] = json!(help);
            }
        }
    }
    told
}
/// A word is only text if there is no other one.
fn chosen(choice: &Choice) -> Value {
    let told = json!({ "path": way(&choice.path), "choices": choices(choice) });
    match &choice.text {
        Some(text) if choice.all.iter().all(|(_, one)| one == text) => json!(text),
        Some(text) => with(told, "text", &text[..]),
        None => with(told, "gap", &choice.takes[..]),
    }
}
fn choices(choice: &Choice) -> Value {
    let one = |(with, text): &(Value, String)| json!({ "with": with, "text": text });
    choice.all.iter().map(one).collect()
}

/// For so many places of each broken rule it is told why.
const REASONS: usize = 6;

/// Tells whether an answer is right, and what it breaks.
#[must_use]
pub fn check(file: &str, answer: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = || -> Result<_, Vec<_>> {
        let puzzle = Puzzle::read(file)?;
        let draft = Draft::read(&puzzle, answer).map_err(|problem| vec![problem])?;
        let layers = puzzle.layers().iter().zip(&draft.open);
        let is_open = |(layer, open): (&Layer, &Vec<bool>)| !layer.hidden && open.contains(&true);
        let why = |broken: &[Broken]| explained((file, &puzzle), &draft, broken, stop);
        Ok(if layers.into_iter().any(is_open) {
            checked_so_far(&puzzle, &draft, why, stop)
        } else {
            checked(&puzzle, &draft, why, stop)
        })
    };
    ask().unwrap_or_else(|problems| told(&problems))
}

/// Tells how many answers a puzzle has.
#[must_use]
pub fn prove(file: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = |puzzle: Puzzle| {
        let (verdict, answers) = match crate::prove(&puzzle, stop) {
            Verdict::None => (json!({ "verdict": "none" }), vec![]),
            Verdict::One(one) => (json!({ "verdict": "one" }), vec![one]),
            Verdict::More(one, other) => (json!({ "verdict": "more" }), vec![one, other]),
            Verdict::Unknown { why, found } => (unknown(why), found.into_iter().collect()),
        };
        let answers: Vec<_> = answers.iter().map(|one| one.write(&puzzle)).collect();
        with(verdict, "answers", answers)
    };
    let said = Puzzle::read(file).map(ask);
    said.unwrap_or_else(|problems| told(&problems))
}

/// Tells for every place what it holds in some answer. `hear` is called whenever more is known, and can
/// have it as the `layers` of the last result.
#[must_use]
pub fn possible(
    file: &str,
    stop: &dyn Fn() -> bool,
    hear: &mut dyn FnMut(&dyn Fn() -> Value),
) -> Value {
    let ask = |puzzle: Puzzle| {
        let mut hear = |told: &[Options]| hear(&|| options(&puzzle, told));
        let (told, why) = crate::possible(&puzzle, stop, &mut hear);
        let verdict = match why {
            Some(why) => unknown(why),
            None => json!({ "verdict": "known" }),
        };
        with(verdict, "layers", options(&puzzle, &told))
    };
    let said = Puzzle::read(file).map(ask);
    said.unwrap_or_else(|problems| told(&problems))
}
fn options(puzzle: &Puzzle, told: &[Options]) -> Value {
    let mut layers = Map::new();
    for layer in puzzle.layers().iter().filter(|layer| !layer.hidden) {
        layers.insert(layer.name.clone(), json!({}));
    }
    for Options { layer, place, all } in told {
        let those = |wanted: Option<bool>| -> Vec<Value> {
            let some = all.iter().filter(|(_, known)| *known == wanted);
            some.map(|(entry, _)| json!(entry.map(Value::from)))
                .collect()
        };
        let mut one = json!({ "can": those(Some(true)) });
        let open = those(None);
        if !open.is_empty() {
            one["open"] = open.into();
        }
        layers[&puzzle.layers()[*layer].name][puzzle.name(*place)] = one;
    }
    layers.into()
}

/// Names a few rules that can't all hold together, with the places, if a puzzle has no answer.
#[must_use]
pub fn clash(file: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = |puzzle: Puzzle| match crate::clash(&puzzle, stop) {
        Blame::Nobody => json!({ "verdict": "some" }),
        Blame::Rules { rules, least } => {
            let rules: Vec<_> = rules.iter().map(|one| breaks(&puzzle, one)).collect();
            json!({ "verdict": "none", "rules": rules, "least": least })
        }
        Blame::Unknown(why) => unknown(why),
    };
    let said = Puzzle::read(file).map(ask);
    said.unwrap_or_else(|problems| told(&problems))
}

/// Tells whether two rules mean the same. `question` names them by their position, as
/// `{"one": [2], "other": [3, 4], "granted": [0]}`. Nothing else in the puzzle matters, not even
/// what is printed of its solution.
#[must_use]
pub fn compare(file: &str, question: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = || -> Result<_, Vec<_>> {
        let puzzle = Puzzle::read(file)?.unprinted();
        let [one, other, granted] =
            wordings(&puzzle, question).map_err(|text| vec![Problem::from(text)])?;
        let wordings = Wordings {
            one: &one,
            other: &other,
            granted: &granted,
        };
        Ok(compared(&puzzle, &crate::compare(&puzzle, wordings, stop)))
    };
    ask().unwrap_or_else(|problems| told(&problems))
}

fn wordings(puzzle: &Puzzle, question: &str) -> Result<[Vec<usize>; 3], String> {
    let question: Value = serde_json::from_str(question)
        .map_err(|error| format!("This is not a question about rules. {error}."))?;
    let read = |name: &str| -> Result<Vec<usize>, String> {
        let rule = |at: &Value| number(at).filter(|&at| at < puzzle.rules().len());
        let list = match question.get(name) {
            None if name == "granted" => return Ok(vec![]),
            list => list.and_then(Value::as_array),
        };
        let rules = list.and_then(|list| list.iter().map(rule).collect());
        rules.ok_or_else(|| {
            format!("'{name}' has to be a list of positions in the rules of the puzzle.")
        })
    };
    Ok([read("one")?, read("other")?, read("granted")?])
}

fn compared(puzzle: &Puzzle, difference: &Difference) -> Value {
    let mut said = match difference.is_none() {
        Ok(true) => json!({ "verdict": "same" }),
        Ok(false) => json!({ "verdict": "different" }),
        Err(why) => unknown(why),
    };
    for (name, found) in [
        ("one", &difference.only_one),
        ("other", &difference.only_other),
    ] {
        match found {
            Found::Nothing => said[name] = Value::Null,
            Found::Example(answer) => said[name] = answer.write(puzzle),
            Found::Unknown(_) => {}
        }
    }
    said
}

/// Looks for a ready-made rule that means the same as a rule of the author. `question` names that by
/// its position, as `{"rule": 2}`. Nothing else in the puzzle matters, just as for `compare`.
#[must_use]
pub fn recognise(file: &str, question: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = || -> Result<_, Vec<_>> {
        let (_, rule) = about_a_rule(question).map_err(|text| vec![Problem::from(text)])?;
        Ok(match crate::recognise(file, rule, stop)? {
            Likeness::Same(offer) => json!({ "verdict": "same", "offer": offered(&offer) }),
            Likeness::None => json!({ "verdict": "different" }),
            Likeness::Unknown(why) => unknown(why),
        })
    };
    ask().unwrap_or_else(|problems| told(&problems))
}

fn with(mut value: Value, key: &str, more: impl Into<Value>) -> Value {
    value[key] = more.into();
    value
}

fn way(path: &[PathStep]) -> Value {
    let step = |step: &PathStep| match step {
        PathStep::Name(name) => Value::from(&name[..]),
        PathStep::At(k) => Value::from(*k),
    };
    path.iter().map(step).collect()
}

fn told(problems: &[Problem]) -> Value {
    let one = |problem: &Problem| {
        let mut told = Map::from_iter([("text".to_string(), Value::from(&problem.text[..]))]);
        if let Some(rule) = problem.rule {
            told.insert("rule".into(), rule.into());
        }
        if let Some(areas) = &problem.areas {
            told.insert("areas".into(), areas[..].into());
        }
        if problem.rule.is_some() || problem.areas.is_some() {
            told.insert("path".into(), way(&problem.path));
        }
        if problem.gap {
            told.insert("gap".into(), true.into());
        }
        Value::from(told)
    };
    json!({ "problems": problems.iter().map(one).collect::<Vec<_>>() })
}

fn unknown(Halted { why, rule }: Halted) -> Value {
    let Halt::CannotSay(text) = why else {
        return json!({ "verdict": "stopped" });
    };
    let told = json!({ "verdict": "cannot say", "text": text });
    match rule {
        Some(rule) => with(told, "rule", rule),
        None => told,
    }
}

fn checked(
    puzzle: &Puzzle,
    draft: &Draft,
    explained: impl Fn(&[Broken]) -> Value,
    stop: &dyn Fn() -> bool,
) -> Value {
    // Only the solver can tell whether there is a hidden choice that goes with an answer. What a
    // wrong one breaks depends on the choice, so the answer has to hold one.
    let layers = puzzle.layers().iter();
    let mut hidden = layers.filter(|layer| layer.hidden).peekable();
    let answer = &draft.answer;
    let has_hidden = hidden.peek().is_some();
    if has_hidden {
        match judge(puzzle, answer, stop) {
            Judgement::Right => return json!({ "verdict": "right" }),
            Judgement::Unknown(why) => return unknown(why),
            Judgement::Wrong => {}
        }
        let holds = |layer: &Layer| {
            let mut places = layer.places();
            places.any(|place| answer.at(layer.index, place.index).is_some())
        };
        if !hidden.all(holds) {
            return json!({ "verdict": "wrong" });
        }
    }
    // Some of the hidden choices can still be open.
    match check_draft(puzzle, draft, stop) {
        Ok(SoFar { broken, .. }) if broken.is_empty() && !has_hidden => {
            json!({ "verdict": "right" })
        }
        Ok(SoFar { broken, .. }) => json!({ "verdict": "wrong", "broken": explained(&broken) }),
        Err(why) => unknown(why),
    }
}

fn checked_so_far(
    puzzle: &Puzzle,
    draft: &Draft,
    explained: impl Fn(&[Broken]) -> Value,
    stop: &dyn Fn() -> bool,
) -> Value {
    match check_draft(puzzle, draft, stop) {
        Ok(SoFar { broken, open }) if broken.is_empty() => {
            json!({ "verdict": "open", "open": open })
        }
        Ok(SoFar { broken, open }) => {
            json!({ "verdict": "wrong", "broken": explained(&broken), "open": open })
        }
        Err(why) => unknown(why),
    }
}

fn breaks(puzzle: &Puzzle, Broken { what, places }: &Broken) -> Value {
    let what = match *what {
        What::Rule(rule) => json!({ "rule": rule }),
        What::Layer(layer) => json!({ "layer": puzzle.layers()[layer].name }),
        What::Areas(areas) => json!({ "areas": puzzle.areas()[areas].name }),
    };
    with(what, "places", names(puzzle, places))
}
/// The same for all of them, with the reasons.
fn explained(
    (file, puzzle): (&str, &Puzzle),
    draft: &Draft,
    broken: &[Broken],
    stop: &dyn Fn() -> bool,
) -> Value {
    let why = |Reason { text, places }| json!({ "text": text, "places": names(puzzle, &places) });
    let all = reasons((file, puzzle), draft, broken, REASONS, stop);
    let each = broken.iter().zip(all).map(|(one, reasons)| {
        let told = breaks(puzzle, one);
        if reasons.iter().all(Option::is_none) {
            return told;
        }
        let reasons = reasons.into_iter().map(|one| one.map(why));
        with(told, "why", reasons.collect::<Vec<_>>())
    });
    each.collect()
}
fn names(puzzle: &Puzzle, places: &[Place]) -> Vec<String> {
    places.iter().map(|&place| puzzle.name(place)).collect()
}
