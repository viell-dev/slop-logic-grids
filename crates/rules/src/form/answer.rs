//! Answers in a file. They are written like what is printed on a puzzle.
use super::problem::Problem;
use super::puzzle::{Answer, Entry, Layer, Place, Puzzle};
use super::read::{Read, names, read_entries};
use serde_json::{Map, Value};

impl Answer {
    /// Reads an answer to a puzzle. It names layers, and for each the places with what is on them,
    /// just as `known` does in the file of the puzzle. What is printed is part of every answer, so
    /// it can be left out. Any other place that is left out holds a no, or no number. A hidden
    /// layer that isn't named at all stays open.
    ///
    /// # Errors
    /// The first thing in it that this puzzle has no place for.
    pub fn read(puzzle: &Puzzle, text: &str) -> Result<Self, Problem> {
        let file = serde_json::from_str(text)
            .map_err(|error| Problem::from(format!("This is not an answer. {error}.")))?;
        read(puzzle, &file).map_err(Problem::from)
    }

    /// The answer as [`Answer::read`] takes it, with everything that it holds.
    #[must_use]
    pub fn write(&self, puzzle: &Puzzle) -> Value {
        let layer = |layer: &Layer| {
            let places = layer.places();
            let entry = |place: Place| {
                let value = match self.at(layer.index, place.index)? {
                    Entry::Truth(yes) => Value::from(yes),
                    Entry::Number(number) => Value::from(number),
                };
                Some((puzzle.name(place), value))
            };
            let entries: Map<_, _> = places.filter_map(entry).collect();
            (layer.name.clone(), Value::from(entries))
        };
        puzzle.layers.iter().map(layer).collect()
    }
}

fn read(puzzle: &Puzzle, file: &Value) -> Read<Answer> {
    let mut answer = Answer::printed(puzzle);
    for (name, entries) in names(Some(file), "An answer")? {
        let layer = puzzle.layers.iter().find(|layer| layer.name == *name);
        let layer = layer
            .ok_or_else(|| format!("The answer speaks of '{name}', but there is no such layer."))?;
        for (index, entry) in read_entries(puzzle, layer, Some(entries), "The answer")? {
            answer.0[layer.index][index] = Some(entry);
        }
    }
    for layer in &puzzle.layers {
        let is_open = layer.hidden && file.get(&layer.name).is_none();
        if layer.values.is_none() && !is_open {
            for place in layer.places() {
                answer.0[layer.index][place.index].get_or_insert(Entry::Truth(false));
            }
        }
    }
    Ok(answer)
}
