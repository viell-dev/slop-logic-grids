//! The same calls with text in and JSON out. The wrappers for other languages pass these on, so all
//! of them say the same. The README describes what comes out.
use crate::prove::{Judgement, Verdict, judge};
use logic_grids_rules::{
    Answer, Broken, Halt, Halted, PathStep, Place, Problem, Puzzle, What, check as find_broken,
};
use serde_json::{Map, Value, json};

/// Tells what is wrong with the file of a puzzle.
#[must_use]
pub fn read(file: &str) -> Value {
    let problems = Puzzle::read(file).err().unwrap_or_default();
    told(&problems)
}

/// Tells whether an answer is right, and what it breaks.
#[must_use]
pub fn check(file: &str, answer: &str, stop: &dyn Fn() -> bool) -> Value {
    let ask = || -> Result<_, Vec<_>> {
        let puzzle = Puzzle::read(file)?;
        let answer = Answer::read(&puzzle, answer).map_err(|problem| vec![problem])?;
        Ok(checked(&puzzle, &answer, stop))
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
    // Only the solver can tell whether there is a hidden choice that goes with an answer. Then
    // there is no telling what a wrong one breaks, because that depends on the choice.
    if puzzle.layers().iter().any(|layer| layer.hidden) {
        return match judge(puzzle, answer, stop) {
            Judgement::Right => json!({ "verdict": "right" }),
            Judgement::Wrong => json!({ "verdict": "wrong" }),
            Judgement::Unknown(why) => unknown(why),
        };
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

fn breaks(puzzle: &Puzzle, Broken { what, places }: &Broken) -> Value {
    let what = match *what {
        What::Rule(rule) => json!({ "rule": rule }),
        What::Layer(layer) => json!({ "layer": puzzle.layers()[layer].name }),
        What::Areas(areas) => json!({ "areas": puzzle.areas()[areas].name }),
    };
    let name = |place: &Place| puzzle.name(*place);
    with(what, "places", places.iter().map(name).collect::<Vec<_>>())
}
