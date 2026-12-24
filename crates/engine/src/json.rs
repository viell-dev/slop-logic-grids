//! The same calls with text in and JSON out. The wrappers for other languages pass these on, so all
//! of them say the same. The README describes what comes out.
use crate::clash::Blame;
use crate::compare::{Difference, Found, Wordings};
use crate::prove::{Judgement, Verdict, judge};
use logic_grids_rules::{
    About, Answer, Broken, Draft, Elsewhere, Fit, Halt, Halted, Layer, Note, Offer, PathStep,
    Phrased, Place, Problem, Puzzle, Sentence, Sentences, SoFar, What, check as find_broken,
    check_draft,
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
        Ok(offers) => {
            let offers = offers.iter().map(|one| {
                let Offer {
                    name, with, says, ..
                } = one;
                let offer = json!({ "use": name, "with": with, "parts": parts(says) });
                match &one.fit {
                    Some(one) => crate::json::with(offer, "fit", fit(one)),
                    None => offer,
                }
            });
            json!({ "offers": offers.collect::<Vec<_>>() })
        }
        Err(problem) => told(&[problem]),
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

/// Tells whether an answer is right, and what it breaks.
#[must_use]
pub fn check(file: &str, answer: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = || -> Result<_, Vec<_>> {
        let puzzle = Puzzle::read(file)?;
        let draft = Draft::read(&puzzle, answer).map_err(|problem| vec![problem])?;
        let layers = puzzle.layers().iter().zip(&draft.open);
        let is_open = |(layer, open): (&Layer, &Vec<bool>)| !layer.hidden && open.contains(&true);
        Ok(if layers.into_iter().any(is_open) {
            checked_so_far(&puzzle, &draft, stop)
        } else {
            checked(&puzzle, &draft.answer, stop)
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
        let rule = |at: &Value| {
            let at = at.as_u64().and_then(|at| usize::try_from(at).ok());
            at.filter(|&at| at < puzzle.rules().len())
        };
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

fn with(mut value: Value, key: &str, more: impl Into<Value>) -> Value {
    value[key] = more.into();
    value
}

fn told(problems: &[Problem]) -> Value {
    let one = |problem: &Problem| {
        let step = |step: &PathStep| match step {
            PathStep::Name(name) => Value::from(&name[..]),
            PathStep::At(k) => Value::from(*k),
        };
        let mut told = Map::from_iter([("text".to_string(), Value::from(&problem.text[..]))]);
        if let Some(rule) = problem.rule {
            told.insert("rule".into(), rule.into());
        }
        if let Some(areas) = &problem.areas {
            told.insert("areas".into(), areas[..].into());
        }
        if problem.rule.is_some() || problem.areas.is_some() {
            told.insert("path".into(), problem.path.iter().map(step).collect());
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

fn checked(puzzle: &Puzzle, answer: &Answer, stop: &dyn Fn() -> bool) -> Value {
    // Only the solver can tell whether there is a hidden choice that goes with an answer. What a
    // wrong one breaks depends on the choice, so the answer has to hold one.
    let mut hidden = puzzle
        .layers()
        .iter()
        .filter(|layer| layer.hidden)
        .peekable();
    if hidden.peek().is_some() {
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
    match find_broken(puzzle, answer, stop) {
        Ok(broken) if broken.is_empty() => json!({ "verdict": "right" }),
        Ok(broken) => {
            let broken: Vec<_> = broken.iter().map(|one| breaks(puzzle, one)).collect();
            json!({ "verdict": "wrong", "broken": broken })
        }
        Err(why) => unknown(why),
    }
}

fn checked_so_far(puzzle: &Puzzle, draft: &Draft, stop: &dyn Fn() -> bool) -> Value {
    match check_draft(puzzle, draft, stop) {
        Ok(SoFar { broken, open }) if broken.is_empty() => {
            json!({ "verdict": "open", "open": open })
        }
        Ok(SoFar { broken, open }) => {
            let broken: Vec<_> = broken.iter().map(|one| breaks(puzzle, one)).collect();
            json!({ "verdict": "wrong", "broken": broken, "open": open })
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
    let name = |place: &Place| puzzle.name(*place);
    with(what, "places", places.iter().map(name).collect::<Vec<_>>())
}
