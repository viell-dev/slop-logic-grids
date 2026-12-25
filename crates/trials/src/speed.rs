//! The puzzles of the speed list, each in its three states: proves them and prints how long that
//! takes, or prints them for something else that does.
use crate::boards::read;
use crate::{Outcome, within};
use logic_grids_engine::{Options, json, possible, prove};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::time::Instant;

fn load(path: &Path) -> Value {
    let text = std::fs::read_to_string(path).expect("a file of the list can be read");
    serde_json::from_str(&text).expect("it holds JSON")
}

/// The puzzle in its three states: as it is, without some clues, and with one false given.
fn states(file: &Value, state: &Value) -> [(Outcome, Value); 3] {
    let mut more = file.clone();
    let clues = state["more without"].as_array().into_iter().flatten();
    let clues: Vec<_> = clues.map(|clue| (clue[0].as_str(), &clue[1])).collect();
    // From the back, so that the positions in a set stay right.
    let mut items: Vec<_> = clues
        .iter()
        .filter_map(|(name, at)| Some(((*name)?, at.as_u64()?)))
        .collect();
    items.sort_unstable_by(|a, b| b.cmp(a));
    for (name, at) in items {
        let list = more["sets"][name].as_array_mut().expect("a set has items");
        list.remove(usize::try_from(at).expect("a small number"));
    }
    for (name, at) in clues {
        if let (Some(name), Some(place)) = (name, at.as_str()) {
            for printed in [format!("/known/{name}"), format!("/marks/{name}/at")] {
                if let Some(Value::Object(printed)) = more.pointer_mut(&printed) {
                    printed.shift_remove(place);
                }
            }
        }
    }
    let mut none = file.clone();
    let [layer, place, value] = [0, 1, 2].map(|k| &state["none with"][k]);
    if let (Some(layer), Some(place)) = (layer.as_str(), place.as_str()) {
        none["known"][layer][place] = value.clone();
    }
    [
        (Outcome::One, file.clone()),
        (Outcome::More, more),
        (Outcome::None, none),
    ]
}

/// The puzzles with `only` in their name.
fn list(only: &str) -> impl Iterator<Item = (String, [(Outcome, Value); 3])> {
    let folder = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/speed"));
    let Value::Object(all) = load(&folder.join("states.json")) else {
        panic!("it names every puzzle");
    };
    let own = all.into_iter().filter(move |(id, _)| id.contains(only));
    own.map(move |(id, state)| {
        let file = load(&folder.join(format!("{id}.json")));
        (id, states(&file, &state))
    })
}

/// Runs the puzzles with `only` in their name, one after another. Gives the number of wrong
/// verdicts.
///
/// # Panics
/// When the list can't be read.
#[must_use]
pub fn run(seconds: u64, only: &str) -> usize {
    let (mut wrong, mut slow, mut count) = (0, 0, 0);
    for (id, states) in list(only) {
        let told = states.map(|(right, file)| {
            let puzzle = read(&file);
            let start = Instant::now();
            let outcome = Outcome::from(&prove(&puzzle, &within(seconds)));
            let ms = start.elapsed().as_millis();
            count += 1;
            if outcome == right {
                format!("{right:?} {ms} ms")
            } else if outcome.is_unknown() {
                slow += 1;
                format!("{right:?} -")
            } else {
                wrong += 1;
                format!("{right:?} WRONG: {outcome:?}")
            }
        });
        let told = told.map(|one| format!("{one:<16}"));
        println!("{id:<18}{}", told.concat().trim_end());
    }
    println!(
        "{}",
        json!({ "all": count, "without a verdict": slow, "wrong": wrong })
    );
    wrong
}

/// Goes through what can stand where in the puzzles with `only` in their name, each without some
/// clues. Prints how long that takes, for how many places everything was known, and how many of them
/// are the same in every answer.
pub fn run_possible(seconds: u64, only: &str) {
    for (id, [_, (_, file), _]) in list(only) {
        let puzzle = read(&file);
        let start = Instant::now();
        let mut first = None;
        let (told, why) = possible(&puzzle, &within(seconds), &mut |told| {
            if told.iter().any(is_known) {
                first.get_or_insert_with(|| start.elapsed().as_millis());
            }
        });
        let ms = start.elapsed().as_millis();
        let known = told.iter().filter(|&one| is_known(one));
        let sure = known
            .clone()
            .filter(|one| one.all.iter().filter(|(_, can)| *can == Some(true)).count() == 1);
        println!(
            "{id:<18}{:<10}{} of {} places known, {} the same in every answer, the first after {first:?} ms",
            if why.is_some() {
                "-".into()
            } else {
                format!("{ms} ms")
            },
            known.count(),
            told.len(),
            sure.count(),
        );
    }
}
fn is_known(one: &Options) -> bool {
    one.all.iter().all(|(_, can)| can.is_some())
}

/// Every puzzle below a folder, in the same order each time.
fn puzzles(folder: &Path) -> Vec<PathBuf> {
    let entries = std::fs::read_dir(folder).expect("the folder can be read");
    let mut paths: Vec<_> = entries
        .map(|entry| entry.expect("the folder can be read").path())
        .collect();
    paths.sort();
    let below = paths.into_iter().flat_map(|path| {
        if path.is_dir() {
            puzzles(&path)
        } else if path.extension().is_some_and(|kind| kind == "json") {
            vec![path]
        } else {
            vec![]
        }
    });
    below.collect()
}

/// Prints the puzzles of the list, and those that come with the engine, for a comparison with
/// another build. Every line has a name, the puzzle, and what this build says about it.
///
/// # Panics
/// When one of them can't be read.
pub fn print_all() {
    let tell = |name: &str, puzzle: &Value| {
        let said = json::prove(&puzzle.to_string(), &|| false);
        let name = json!(name);
        println!("{{\"name\":{name},\"puzzle\":{puzzle},\"said\":{said}}}");
    };
    for (id, states) in list("") {
        for (right, puzzle) in states {
            tell(&format!("speed/{id} {right:?}"), &puzzle);
        }
    }
    let engine = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../engine/puzzles"));
    for path in puzzles(engine) {
        let name = path.strip_prefix(engine).expect("it lies in there");
        tell(&format!("puzzles/{}", name.display()), &load(&path));
    }
}
