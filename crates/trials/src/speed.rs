//! Proves the puzzles of the speed list, each in its three states, and prints how long that takes.
use crate::boards::read;
use crate::{Outcome, within};
use logic_grids_engine::prove;
use serde_json::{Value, json};
use std::path::Path;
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

/// Runs the puzzles with `only` in their name, one after another. Gives the number of wrong
/// verdicts.
///
/// # Panics
/// When the list can't be read.
#[must_use]
pub fn run(seconds: u64, only: &str) -> usize {
    let folder = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/speed"));
    let all = load(&folder.join("states.json"));
    let (mut wrong, mut slow, mut count) = (0, 0, 0);
    let ids = all.as_object().expect("it names every puzzle");
    for (id, state) in ids.iter().filter(|(id, _)| id.contains(only)) {
        let file = load(&folder.join(format!("{id}.json")));
        let told = states(&file, state).map(|(right, file)| {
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
