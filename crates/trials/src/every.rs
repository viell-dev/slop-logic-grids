//! Compares the engine with trying every answer.
use crate::boards::{TINY, planted_puzzle, random_puzzle, read};
use crate::chances::Chances;
use crate::{Outcome, demand, print, within};
use logic_grids_engine::rules::{
    Answer, Broken, Halt, Kind, Place, Puzzle, What, check_rules, every_answer,
};
use logic_grids_engine::solver::{Model, solve};
use logic_grids_engine::{
    Blame, Found, Judgement, Options, Verdict, Wordings, json::check, judge, possible, prove,
    translate,
};
use serde_json::{Value, json};
use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};

/// What the checker finds by trying everything: what the player sees, with the whole answer.
type Every = BTreeMap<Answer, Answer>;

/// So many answers are tried at most.
const MOST: usize = 2_000;
/// The solver has far more time than such puzzles take.
const SECONDS: u64 = 20;

/// Compares the verdict on a random puzzle with what trying every answer gives, and then asks about
/// single answers.
///
/// # Errors
/// When they don't agree.
pub fn compare(seed: u64) -> Result<Outcome, String> {
    let mut file = if seed.is_multiple_of(3) {
        random_puzzle(seed)
    } else {
        planted_puzzle(seed, &TINY).0
    };
    let mut by = Chances::new(!seed);
    let (outcome, mut every) = compare_file(&file, &mut by)?;
    // Rules without any answer tell little, so the last one goes until there is one.
    while every == Some(0)
        && file["rules"]
            .as_array()
            .is_some_and(|rules| rules.len() > 1)
    {
        file["rules"].as_array_mut().and_then(Vec::pop);
        every = compare_file(&file, &mut by)?.1;
    }
    Ok(outcome)
}

/// Gives the outcome, and how many answers there are if the engine could tell.
fn compare_file(file: &Value, by: &mut Chances) -> Result<(Outcome, Option<usize>), String> {
    let mut file = file.clone();
    print_some(&mut file, by);
    let puzzle = read(&file);
    let every = match every_answer(&puzzle, &|| false) {
        Ok(every) => every,
        Err(Halt::CannotSay(_)) => return Ok((Outcome::CannotSay, None)),
        Err(halt) => return Err(format!("the checker gave up: {halt:?}")),
    };
    let right = Outcome::of(every.len());
    let verdict = prove(&puzzle, &within(SECONDS));
    let outcome = Outcome::from(&verdict);
    if outcome.is_unknown() {
        return Ok((outcome, None));
    }
    demand(outcome == right, || {
        format!("{} answers, but the verdict is {outcome:?}", every.len())
    })?;
    if let Verdict::One(one) | Verdict::More(one, _) = &verdict {
        demand(every.contains_key(&one.seen(&puzzle)), || {
            format!("{one:?} is no answer")
        })?;
    }
    said_the_long_way(&puzzle, every.len())?;
    possibilities(&puzzle, &every, by)?;
    blame(&file, &puzzle, every.is_empty())?;
    if by.percent(30) {
        two_wordings(&file, &puzzle, by)?;
    }
    if every.is_empty() {
        return Ok((outcome, Some(0)));
    }
    single_answers(&file, &puzzle, &every, by)?;
    if every.len() > 1 {
        return Ok((print_answer(file, &puzzle, &every, by)?, Some(every.len())));
    }
    Ok((outcome, Some(1)))
}

/// Prints something at random until few enough answers are left to try them all.
fn print_some(file: &mut Value, by: &mut Chances) {
    let puzzle = read(file);
    let mut open = vec![];
    for layer in puzzle.layers() {
        let options = layer.options();
        open.extend(layer.places().map(|place| (layer, place, options.clone())));
    }
    let ways = |open: &[(_, _, Vec<_>)]| {
        let count = open.iter().map(|(.., options)| options.len());
        count.fold(1, usize::saturating_mul)
    };
    while ways(&open) > MOST {
        let (layer, place, options) = open.swap_remove(by.below(open.len()));
        let printable: Vec<_> = options.into_iter().flatten().collect();
        let entry = *by.pick(&printable);
        print(file, &layer.name, &puzzle.name(place), entry);
    }
}
/// The answers that are left, up to two, or nothing when that takes too long.
fn solutions(model: &Model) -> Result<Option<usize>, String> {
    let found = solve(model, &within(SECONDS)).map_err(|invalid| invalid.to_string())?;
    Ok((!found.stopped).then_some(found.answers.len()))
}
/// Rules about few places have to mean the same when they are said like all others.
fn said_the_long_way(puzzle: &Puzzle, count: usize) -> Result<(), String> {
    let Ok(translation) = translate(puzzle, false, &within(SECONDS)) else {
        return Ok(());
    };
    let found = solutions(&translation.model)?;
    demand(found.is_none_or(|found| found == count.min(2)), || {
        format!("{count} answers, but {found:?} without shorter ways")
    })
}

/// What is said about every place has to be what some answer has there, from the first time that
/// something is known, and also when the search is stopped somewhere.
fn possibilities(puzzle: &Puzzle, every: &Every, by: &mut Chances) -> Result<(), String> {
    let mut right = BTreeSet::new();
    for answer in every.values() {
        for layer in puzzle.layers() {
            let seen = layer.places().map(|place| place.index);
            right.extend(seen.map(|k| (layer.index, k, answer.at(layer.index, k))));
        }
    }
    let agree = |told: &[Options]| {
        told.iter().try_for_each(|Options { layer, place, all }| {
            all.iter().try_for_each(|&(entry, known)| {
                let is = right.contains(&(*layer, place.index, entry));
                demand(known.is_none_or(|known| known == is), || {
                    format!("{entry:?} in layer {layer} at {place:?} is {is}, not {known:?}")
                })
            })
        })
    };
    let ask = |stop: &dyn Fn() -> bool| {
        let mut heard = Ok(());
        let (told, why) = possible(puzzle, stop, &mut |told| {
            if heard.is_ok() {
                heard = agree(told);
            }
        });
        heard.and_then(|()| agree(&told))?;
        let is_all = told
            .iter()
            .all(|one| one.all.iter().all(|(_, known)| known.is_some()));
        demand(is_all || why.is_some(), || "something is left open".into())
    };
    let count = Cell::new(0);
    ask(&|| {
        count.set(count.get() + 1);
        false
    })?;
    let last = by.below(count.get());
    count.set(0);
    ask(&|| {
        count.set(count.get() + 1);
        count.get() > last
    })
}

/// Everything that could be an answer if there were no rules. Hidden layers count like all others.
fn without_rules(file: &Value) -> Result<Every, String> {
    let mut free = file.clone();
    free["rules"] = json!([]);
    for layer in free["layers"].as_object_mut().into_iter().flatten() {
        layer.1["hidden"] = json!(false);
    }
    every_answer(&read(&free), &|| false).map_err(|halt| format!("{halt:?}"))
}

/// Every rule with every one of its places, or alone when it is about the whole grid or about areas.
fn one_by_one(rules: &[Broken]) -> BTreeSet<String> {
    let name = |Broken { what, places }: &Broken| match &places[..] {
        []
        | [
            Place {
                kind: Kind::Area(_),
                ..
            },
            ..,
        ] => vec![format!("{what:?}")],
        places => places
            .iter()
            .map(|place| format!("{what:?} at {place:?}"))
            .collect(),
    };
    rules.iter().flat_map(name).collect()
}

/// When there is no answer, some rules are to blame. Everything else has to break one of them at one
/// of the places that are named, and for each of these there is something that breaks only that one.
fn blame(file: &Value, puzzle: &Puzzle, is_hopeless: bool) -> Result<(), String> {
    let (rules, least) = match logic_grids_engine::clash(puzzle, &within(SECONDS)) {
        Blame::Unknown(_) => return Ok(()),
        Blame::Nobody => return demand(!is_hopeless, || "nobody is to blame".into()),
        Blame::Rules { rules, least } => (rules, least),
    };
    demand(is_hopeless, || {
        format!("there are answers in spite of {rules:?}")
    })?;
    let blamed = one_by_one(&rules);
    let positions = rules.iter().filter_map(|one| match one.what {
        What::Rule(rule) => Some(rule),
        _ => None,
    });
    let positions: Vec<_> = positions.collect();
    let mut alone = BTreeSet::new();
    for answer in without_rules(file)?.values() {
        let Ok(broken) = check_rules(puzzle, &positions, answer, &|| false) else {
            return Ok(());
        };
        if broken.iter().any(|one| !matches!(one.what, What::Rule(_))) {
            continue;
        }
        let hit = &one_by_one(&broken) & &blamed;
        demand(!hit.is_empty(), || {
            format!("{answer:?} breaks nothing of {rules:?}")
        })?;
        if hit.len() == 1 {
            alone.extend(hit);
        }
    }
    demand(!least || alone == blamed, || {
        format!("it doesn't take all of {rules:?}")
    })
}

/// Asks whether some rules mean the same as others, or as nothing at all.
fn two_wordings(file: &Value, puzzle: &Puzzle, by: &mut Chances) -> Result<(), String> {
    let mut sides = [vec![], vec![], vec![]];
    for rule in 0..puzzle.rules().len() {
        sides[by.below(3)].push(rule);
    }
    let [one, other, granted] = &sides;
    let difference = logic_grids_engine::compare(
        puzzle,
        Wordings {
            one,
            other,
            granted,
        },
        &within(SECONDS),
    );
    let all = without_rules(file)?;
    let mut right = [false; 2];
    for answer in all.values() {
        let holds = |rules: &[usize]| {
            let broken = check_rules(puzzle, rules, answer, &|| false);
            broken.map(|broken| !broken.iter().any(|one| matches!(one.what, What::Rule(_))))
        };
        let Ok([true, one, other]) = [holds(granted), holds(one), holds(other)]
            .into_iter()
            .collect::<Result<Vec<_>, _>>()
            .map(|all| [all[0], all[1], all[2]])
        else {
            continue;
        };
        right[0] |= one && !other;
        right[1] |= other && !one;
    }
    for (found, right) in [&difference.only_one, &difference.only_other]
        .into_iter()
        .zip(right)
    {
        let agree = match found {
            Found::Nothing => !right,
            Found::Example(_) => right,
            Found::Unknown(_) => true,
        };
        demand(agree, || {
            format!("{sides:?}: {right} is right, but there is {found:?}")
        })?;
    }
    Ok(())
}

/// Asks about some right answers, and about those that differ from them in one place.
fn single_answers(
    file: &Value,
    puzzle: &Puzzle,
    every: &Every,
    by: &mut Chances,
) -> Result<(), String> {
    let Ok(translation) = translate(puzzle, true, &within(SECONDS)) else {
        return Ok(());
    };
    let right: Vec<_> = every.values().collect();
    let seen = puzzle.layers().iter().filter(|layer| !layer.hidden);
    let open = seen.flat_map(|layer| {
        let places = layer.places().map(|place| place.index);
        let open = places.filter(|&index| layer.known[index].is_none());
        open.map(move |index| (layer, index))
    });
    let open: Vec<_> = open.collect();
    for k in 0..4 {
        let mut answer = (*by.pick(&right)).clone();
        if k > 0 && !open.is_empty() {
            let &(layer, index) = by.pick(&open);
            answer.0[layer.index][index] = *by.pick(&layer.options());
        }
        let expected = every.contains_key(&answer.seen(puzzle));
        let judged = judge(puzzle, &answer, &within(SECONDS));
        let right = match judged {
            Judgement::Right => Some(true),
            Judgement::Wrong => Some(false),
            Judgement::Unknown(_) => None,
        };
        demand(right.is_none_or(|right| right == expected), || {
            format!("{judged:?}, but {expected} is right for {answer:?}")
        })?;
        let found = solutions(&translation.fixed(&answer))?;
        demand(found.is_none_or(|found| (found == 1) == expected), || {
            format!("the conditions find {found:?}, but {expected} is right for {answer:?}")
        })?;
        if !expected {
            reasons(file, puzzle, &answer, by)?;
        }
    }
    Ok(())
}

/// What is wrong with an answer is said in whole sentences. While some of it is still open, nothing
/// else is broken than what is broken in the end.
fn reasons(file: &Value, puzzle: &Puzzle, answer: &Answer, by: &mut Chances) -> Result<(), String> {
    let mut answer = answer.write(puzzle);
    let told = |answer: &Value| check(&file.to_string(), &answer.to_string(), &|| false);
    let one_by_one = |told: &Value| {
        let mut all = BTreeSet::new();
        for one in told["broken"].as_array().into_iter().flatten() {
            let places = one["places"].as_array().into_iter().flatten();
            all.extend(places.map(|place| format!("{} at {place}", one["rule"])));
            for why in one["why"].as_array().into_iter().flatten() {
                let Some(text) = why["text"].as_str() else {
                    demand(why.is_null(), || format!("{why} is no reason"))?;
                    continue;
                };
                let is_whole = text.ends_with('.') && !text.contains("___") && !text.contains('{');
                demand(is_whole, || format!("{text:?} is no sentence"))?;
            }
        }
        Ok::<_, String>(all)
    };
    let in_the_end = one_by_one(&told(&answer))?;
    for layer in puzzle.layers() {
        for place in layer.places() {
            if layer.known[place.index].is_none() && by.percent(30) {
                answer[&layer.name][puzzle.name(place)] = Value::Null;
            }
        }
    }
    let so_far = one_by_one(&told(&answer))?;
    demand(so_far.is_subset(&in_the_end), || {
        format!("{so_far:?} is broken in {answer}, but {in_the_end:?} in the end")
    })
}

/// With one answer printed in part, others go away, until a single one is left at some point.
fn print_answer(
    mut file: Value,
    puzzle: &Puzzle,
    every: &Every,
    by: &mut Chances,
) -> Result<Outcome, String> {
    let answers: Vec<_> = every.values().collect();
    let answer = *by.pick(&answers);
    for layer in puzzle.layers().iter().filter(|layer| !layer.hidden) {
        for place in layer.places() {
            if let Some(entry) = answer.at(layer.index, place.index)
                && by.percent(60)
            {
                print(&mut file, &layer.name, &puzzle.name(place), entry);
            }
        }
    }
    let printed = read(&file);
    let left = every_answer(&printed, &|| false).map_err(|halt| format!("{halt:?}"))?;
    let outcome = Outcome::from(&prove(&printed, &within(SECONDS)));
    let agree = outcome.is_unknown() || outcome == Outcome::of(left.len());
    demand(agree && !left.is_empty(), || {
        let known = &file["known"];
        format!(
            "{} answers with {known}, but the verdict is {outcome:?}",
            left.len()
        )
    })?;
    Ok(outcome)
}
