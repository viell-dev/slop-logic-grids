//! Answers in a file. They are written like what is printed on a puzzle.
use super::problem::Problem;
use super::puzzle::{Answer, Entry, Layer, Place, Puzzle};
use super::read::{Read, find_place, names, read_entries};
use serde_json::{Map, Value};

impl From<Entry> for Value {
    fn from(entry: Entry) -> Self {
        match entry {
            Entry::Truth(yes) => yes.into(),
            Entry::Number(number) => number.into(),
        }
    }
}

impl Answer {
    /// Reads an answer to a puzzle. It names layers, and for each the places with what is on them,
    /// just as `known` does in the file of the puzzle. What is printed is part of every answer, so
    /// it can be left out. Any other place that is left out holds a no, or no number. A hidden
    /// layer that isn't named at all stays open.
    ///
    /// # Errors
    /// The first thing in it that this puzzle has no place for.
    pub fn read(puzzle: &Puzzle, text: &str) -> Result<Self, Problem> {
        read(puzzle, &parsed(text)?).map_err(Problem::from)
    }

    /// The answer as [`Answer::read`] takes it, with everything that it holds.
    #[must_use]
    pub fn write(&self, puzzle: &Puzzle) -> Value {
        let layer = |layer: &Layer| {
            let places = layer.places();
            let entry = |place: Place| {
                let entry = self.at(layer.index, place.index)?;
                Some((puzzle.name(place), entry.into()))
            };
            let entries: Map<_, _> = places.filter_map(entry).collect();
            (layer.name.clone(), Value::from(entries))
        };
        puzzle.layers.iter().map(layer).collect()
    }
}

/// An answer that somebody still works on.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Draft {
    pub answer: Answer,
    /// Where nobody knows yet what it holds. By the position of the layer and the number of the
    /// place.
    pub open: Vec<Vec<bool>>,
}

impl Draft {
    /// Reads an answer like [`Answer::read`]. It can also have `null` for a place, which says that
    /// nothing is known about it yet. Of a hidden layer that isn't named at all, nothing is known.
    ///
    /// # Errors
    /// The first thing in it that this puzzle has no place for.
    pub fn read(puzzle: &Puzzle, text: &str) -> Result<Self, Problem> {
        let mut file = parsed(text)?;
        let open = take_open(puzzle, &mut file)?;
        let answer = read(puzzle, &file)?;
        Ok(Self { answer, open })
    }
    #[must_use]
    pub fn is_finished(&self) -> bool {
        !self.open.iter().flatten().any(|&open| open)
    }
}

fn parsed(text: &str) -> Result<Value, Problem> {
    serde_json::from_str(text)
        .map_err(|error| Problem::from(format!("This is not an answer. {error}.")))
}

/// Takes every `null` out of an answer.
fn take_open(puzzle: &Puzzle, file: &mut Value) -> Read<Vec<Vec<bool>>> {
    let mut open = vec![];
    for layer in &puzzle.layers {
        let is_open = layer.hidden && file.get(&layer.name).is_none();
        let mut own = vec![is_open; layer.lies.len()];
        if let Some(Value::Object(entries)) = file.get_mut(&layer.name) {
            for (place, _) in entries.iter().filter(|(_, value)| value.is_null()) {
                own[find_place(puzzle, layer, place, "The answer")?] = true;
            }
            entries.retain(|_, value| !value.is_null());
        }
        for (open, (lies, known)) in own.iter_mut().zip(layer.lies.iter().zip(&layer.known)) {
            *open &= *lies && known.is_none();
        }
        open.push(own);
    }
    Ok(open)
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
