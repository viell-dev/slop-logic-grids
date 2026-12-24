//! Whole puzzles, each with the one answer that it was made for.
use super::within;
use logic_grids_engine::json;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

/// The puzzles in a folder, by name.
pub fn all(folder: &str) -> Vec<(String, Value)> {
    let folder = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/puzzles")).join(folder);
    let files = fs::read_dir(folder)
        .unwrap()
        .map(|file| file.unwrap().path());
    let puzzles = files.filter(|path| path.extension().is_some_and(|end| end == "json"));
    let read = |path: PathBuf| {
        let name = path.file_stem().unwrap().to_string_lossy().into_owned();
        let text = fs::read_to_string(path).unwrap();
        (name, serde_json::from_str(&text).unwrap())
    };
    puzzles.map(read).collect()
}
/// The answer in the file leaves out the places that hold a no.
fn has_only_its_answer(name: &str, file: &Value) {
    let told = json::check(&file.to_string(), &file["answer"].to_string(), &within(60));
    assert_eq!(told["verdict"], "right", "{name}: {told}");
    let mut told = json::prove(&file.to_string(), &within(60));
    assert_eq!(told["verdict"], "one", "{name}: {told}");
    let answer = &mut told["answers"][0];
    for layer in answer.as_object_mut().unwrap().values_mut() {
        let places = layer.as_object_mut().unwrap();
        places.retain(|_, value| *value != false);
    }
    assert_eq!(*answer, file["answer"], "{name}");
}

/// Those of the designer, in `apps/designer/examples`. A script beside each of them proves in its
/// own way that the answer here is the only one.
#[test]
fn the_engine_agrees_with_the_scripts_of_the_examples() {
    let examples = all("examples");
    assert_eq!(examples.len(), 24);
    for (name, file) in examples {
        has_only_its_answer(&name, &file);
    }
}

/// Each mixes another set of rules, and one of them uses what comes out of another.
#[test]
fn mixed_puzzles_need_every_one_of_their_rules() {
    let mixed = all("mixed");
    assert_eq!(mixed.len(), 17);
    for (name, file) in mixed {
        has_only_its_answer(&name, &file);
        let rules = file["rules"].as_array().unwrap();
        // Others ask about those that only claim something.
        let demands = (0..rules.len()).filter(|&rule| rules[rule]["claim"] != true);
        for rule in demands {
            let mut fewer = file.clone();
            fewer["rules"].as_array_mut().unwrap().remove(rule);
            let told = json::prove(&fewer.to_string(), &within(60));
            assert_eq!(told["verdict"], "more", "{name} without {}", rules[rule]);
        }
    }
}
