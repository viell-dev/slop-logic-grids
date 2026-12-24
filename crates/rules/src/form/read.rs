//! Reads the file of a puzzle: its grid, and everything on it except for areas and rules.
use super::problem::Problem;
use super::puzzle::{Entry, Item, Layer, Mark, Puzzle, Set};
use super::read_areas::read_areas;
use super::read_rules::read_rules;
use super::sort::Kind;
use super::spell::Spellings;
use crate::grids::{At, Grid, PATTERNS, Pattern, Pile, Spot, Stretch};
use serde_json::{Map, Value};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

/// Numbers in a file stay well below what the solver can count to.
const LARGEST: i32 = 1_000_000;
/// A grid of more cells is a mistake, and would only keep the computer busy.
const MOST_CELLS: i64 = 10_000;
/// So many numbers a layer can hold.
const MOST_VALUES: i32 = 1_000;

/// The error is a sentence that says why the rest of the file can't be read.
pub type Read<T> = Result<T, String>;

impl Puzzle {
    /// Reads the text of a file, and makes sure that the rules fit together: every piece gets what
    /// it takes, and nothing is asked of a place that can't have it.
    ///
    /// # Errors
    /// Every problem in the rules, not only the first one. If something else is wrong, only that.
    pub fn read(text: &str) -> Result<Self, Vec<Problem>> {
        let sentence = |text| vec![Problem::from(text)];
        let file = read_text(text).map_err(sentence)?;
        let problems = RefCell::new(vec![]);
        let puzzle = read(&file, &problems).map_err(sentence)?;
        let problems = problems.into_inner();
        if problems.is_empty() {
            Ok(puzzle)
        } else {
            Err(problems)
        }
    }
}

pub fn read_text(text: &str) -> Read<Map<String, Value>> {
    match serde_json::from_str(text) {
        Ok(Value::Object(file)) => Ok(file),
        Ok(_) => Err("This is not a puzzle.".into()),
        Err(error) => Err(format!("This is not a puzzle. {error}.")),
    }
}

/// Everything but the areas and rules.
pub fn read_board(file: &Map<String, Value>) -> Read<Puzzle> {
    if file.get("version") != Some(&Value::from(1)) {
        return Err("This puzzle was written for another version of the engine.".into());
    }
    let mut puzzle = Puzzle {
        grid: read_grid(file.get("grid"))?,
        layers: vec![],
        marks: vec![],
        sets: vec![],
        areas: vec![],
        rules: vec![],
    };
    for (name, mark) in names(file.get("marks"), "'marks'")? {
        let mark = read_mark(&puzzle, name, mark)?;
        puzzle.marks.push(mark);
    }
    for (name, set) in names(file.get("sets"), "'sets'")? {
        let set = read_set(&puzzle, name, set)?;
        puzzle.sets.push(set);
    }
    let known: HashMap<_, _> = names(file.get("known"), "'known'")?.collect();
    for (name, layer) in names(file.get("layers"), "'layers'")? {
        let layer = read_layer(&puzzle, name, layer, known.get(name).copied())?;
        puzzle.layers.push(layer);
    }
    if puzzle.layers.is_empty() {
        return Err("The puzzle has no layers, so there is nothing to enter.".into());
    }
    let lost = |name: &&String| puzzle.layers.iter().all(|layer| layer.name != **name);
    let mut known = names(file.get("known"), "'known'")?.map(|(name, _)| name);
    if let Some(name) = known.find(lost) {
        return Err(format!(
            "'known' speaks of '{name}', but there is no such layer."
        ));
    }
    Ok(puzzle)
}

fn read(file: &Map<String, Value>, problems: &RefCell<Vec<Problem>>) -> Read<Puzzle> {
    let spellings = Spellings::default();
    let mut puzzle = read_things(file, problems, &spellings)?;
    puzzle.rules = read_rules(&puzzle, rules_of(file)?, problems, &spellings, &[]);
    Ok(puzzle)
}

pub fn rules_of(file: &Map<String, Value>) -> Read<&[Value]> {
    match file.get("rules") {
        Some(Value::Array(rules)) => Ok(rules),
        _ => Err("The rules of the puzzle have to be a list.".into()),
    }
}

/// Everything but the rules.
pub fn read_things(
    file: &Map<String, Value>,
    problems: &RefCell<Vec<Problem>>,
    spellings: &Spellings,
) -> Read<Puzzle> {
    let mut puzzle = read_board(file)?;
    let areas: Vec<_> = names(file.get("areas"), "'areas'")?.collect();
    different_names(&puzzle, areas.iter().map(|&(name, _)| &name[..]))?;
    let areas = areas.into_iter().map(|(name, areas)| match areas {
        Value::Object(areas) => Ok(read_areas(&puzzle, name, areas, problems, spellings)),
        _ => Err(format!("The areas '{name}' have to say what makes them.")),
    });
    puzzle.areas = areas.collect::<Read<_>>()?;
    Ok(puzzle)
}

/// Every name stands for one thing.
fn different_names<'a>(puzzle: &'a Puzzle, areas: impl Iterator<Item = &'a str>) -> Read<()> {
    let layers = puzzle.layers.iter().map(|one| &one.name[..]);
    let marks = puzzle.marks.iter().map(|one| &one.name[..]);
    let sets = puzzle.sets.iter().map(|one| &one.name[..]);
    let mut seen = HashSet::new();
    for name in layers.clone().chain(marks.clone()).chain(sets).chain(areas) {
        if !seen.insert(name) {
            return Err(format!(
                "Two things are called '{name}'. Give one of them another name."
            ));
        }
    }
    // A rule reads the numbers of items in the same way as layers and marks.
    for (name, what) in layers
        .map(|name| (name, "layer"))
        .chain(marks.map(|name| (name, "mark")))
    {
        let written = |set: &&Set| set.fields.iter().any(|field| field == name);
        if let Some(Set { name: set, .. }) = puzzle.sets.iter().find(written) {
            return Err(format!(
                "'{name}' is a {what}, and also a number written on every {set}. Give one of them another name."
            ));
        }
    }
    Ok(())
}

/// A whole number that a file can hold.
pub fn whole(value: &Value) -> Option<i32> {
    let number = value.as_i64().or_else(|| {
        // Another program may write 3 as 3.0.
        let number = value.as_f64()?;
        #[expect(
            clippy::cast_possible_truncation,
            reason = "it is looked at right here"
        )]
        (number.fract() == 0.0 && number.abs() <= f64::from(LARGEST)).then_some(number as i64)
    })?;
    i32::try_from(number)
        .ok()
        .filter(|number| number.abs() <= LARGEST)
}

/// How a message shows something from the file.
pub fn quote(value: Option<&Value>) -> String {
    match value {
        None => "nothing".into(),
        Some(Value::String(text)) => format!("'{text}'"),
        Some(value) => value.to_string(),
    }
}

pub type Names<'a> = Box<dyn Iterator<Item = (&'a String, &'a Value)> + 'a>;

pub fn names<'a>(value: Option<&'a Value>, what: &str) -> Read<Names<'a>> {
    match value {
        None => Ok(Box::new(std::iter::empty())),
        Some(Value::Object(names)) => Ok(Box::new(names.iter())),
        Some(_) => Err(format!(
            "{what} has to be a list of names, each with what it stands for."
        )),
    }
}

/// A misspelled part would be left out without a word.
fn only(file: &Map<String, Value>, parts: &[&str], what: &str) -> Read<()> {
    match file.keys().find(|key| !parts.contains(&&key[..])) {
        None => Ok(()),
        Some(key) => Err(format!("{what} has no '{key}'.")),
    }
}

fn yes_or_no(file: &Map<String, Value>, key: &str, layer: &str) -> Read<bool> {
    match file.get(key) {
        None => Ok(false),
        Some(Value::Bool(value)) => Ok(*value),
        Some(_) => Err(format!("'{key}' of the layer '{layer}' is yes or no.")),
    }
}

fn read_grid(file: Option<&Value>) -> Read<Grid> {
    let Some(Value::Object(file)) = file else {
        return Err("The puzzle has no grid.".into());
    };
    let parts = ["kind", "wide", "high", "cells", "levels", "cut"];
    only(file, &parts, "A grid")?;
    let kind = file.get("kind");
    let pattern = PATTERNS
        .into_iter()
        .find(|one| kind.is_some_and(|kind| kind == one.name()));
    let pattern = pattern.ok_or_else(|| {
        let all: Vec<_> = PATTERNS.iter().map(|one| one.name()).collect();
        format!(
            "There is no grid of kind {}. There are: {}.",
            quote(kind),
            all.join(", ")
        )
    })?;
    let levels = match file.get("levels") {
        None => 1,
        Some(levels) => whole(levels)
            .filter(|&levels| levels >= 1)
            .ok_or("'levels' says how many levels the grid has. That is a whole number from 1.")?,
    };
    let stretches = read_stretches(pattern, file)?;
    if stretches.iter().map(length).sum::<i64>() * i64::from(levels) > MOST_CELLS {
        return Err(format!("A grid can have up to {MOST_CELLS} cells."));
    }
    let cut: Option<Vec<&str>> = match file.get("cut") {
        None => Some(vec![]),
        Some(Value::Array(list)) => list.iter().map(Value::as_str).collect(),
        Some(_) => None,
    };
    let cut = cut.ok_or("The cells that are cut out of a grid are written as a list of names.")?;
    let pile = Pile { pattern, levels };
    let gone: HashSet<&str> = cut.iter().copied().collect();
    let mut names = HashSet::new();
    let mut cells = vec![];
    for cell in pile.cells(&stretches) {
        let name = pile.spell(Spot::Cell, cell);
        if !gone.contains(&name[..]) {
            cells.push(cell);
        }
        if !names.insert(name) {
            return Err("The grid lists a cell twice.".into());
        }
    }
    if let Some(name) = cut.into_iter().find(|&name| !names.contains(name)) {
        return Err(format!(
            "'cut' names the cell '{name}', but the grid has no such cell."
        ));
    }
    if cells.is_empty() {
        return Err("The grid has no cells.".into());
    }
    Ok(Grid::new(pile, cells))
}

/// A list of `[line, first, last]`.
fn stretches(cells: &[Value]) -> Option<Vec<Stretch>> {
    let stretch = |one: &Value| -> Option<Stretch> {
        let numbers: Option<Vec<_>> = one.as_array()?.iter().map(whole).collect();
        let stretch: Stretch = numbers?.try_into().ok()?;
        (stretch[1] <= stretch[2]).then_some(stretch)
    };
    cells.iter().map(stretch).collect()
}
fn length([_, first, last]: &Stretch) -> i64 {
    i64::from(last - first) + 1
}

/// The corners of every cell in the shape that a mark shows.
fn read_shape(puzzle: &Puzzle, name: &str, file: &Value) -> Read<Vec<Vec<At>>> {
    let all = file.as_array().and_then(|cells| stretches(cells));
    let all = all.filter(|all| {
        let count: i64 = all.iter().map(length).sum();
        (1..=MOST_CELLS).contains(&count)
    });
    let all = all.ok_or_else(|| {
        format!("The shape of the mark '{name}' is written as a list of [line, first, last].")
    })?;
    let pile = Pile {
        pattern: puzzle.grid.pattern,
        levels: 1,
    };
    let cells: HashSet<_> = pile.cells(&all).collect();
    let mut shape: Vec<_> = cells
        .into_iter()
        .map(|cell| pile.outline(Spot::Cell, cell))
        .collect();
    shape.sort_unstable();
    Ok(shape)
}

fn read_stretches(pattern: &dyn Pattern, file: &Map<String, Value>) -> Read<Vec<Stretch>> {
    if let Some(Value::Array(cells)) = file.get("cells") {
        let all = stretches(cells);
        return all.ok_or("The cells of a grid are written as [line, first, last].".into());
    }
    let size = |key| file.get(key).and_then(whole).filter(|&size| size >= 1);
    let (Some(wide), Some(high)) = (size("wide"), size("high")) else {
        return Err("A grid needs its size as 'wide' and 'high', or its cells.".into());
    };
    if i64::from(wide) * i64::from(high) > MOST_CELLS {
        return Err(format!("A grid can have up to {MOST_CELLS} cells."));
    }
    Ok(pattern.board(wide, high))
}

fn find(puzzle: &Puzzle, spot: Spot, name: &Value, what: &str) -> Read<usize> {
    let found = name.as_str().and_then(|name| puzzle.grid.find(spot, name));
    found.ok_or_else(|| {
        let (name, spot) = (quote(Some(name)), spot.word());
        format!("{what} names the {spot} {name}, but the grid has no such {spot}.")
    })
}

fn find_direction(puzzle: &Puzzle, name: &Value, what: &str) -> Read<usize> {
    let all = &puzzle.grid.directions;
    all.iter().position(|one| name == one.name).ok_or_else(|| {
        let all: Vec<_> = all.iter().map(|one| one.name).collect();
        let name = quote(Some(name));
        format!(
            "{what} names the direction {name}. This grid has: {}.",
            all.join(", ")
        )
    })
}

fn read_mark(puzzle: &Puzzle, name: &str, file: &Value) -> Read<Mark> {
    let Some(on) = file["on"].as_str().and_then(Spot::called) else {
        return Err(format!(
            "The mark '{name}' has to say whether it lies on a cell, side or corner."
        ));
    };
    let mut mark = Mark {
        name: name.into(),
        on,
        places: vec![],
        at: HashMap::new(),
        numbered: !file["at"].is_array(),
        shape: file
            .get("shape")
            .map(|_| read_shape(puzzle, name, &file["shape"]))
            .transpose()?,
    };
    let what = format!("The mark '{name}'");
    if let Value::Object(file) = file {
        only(file, &["on", "at", "shape"], &what)?;
    }
    let mut add = |place: &Value, number: Option<i32>| {
        let index = find(puzzle, on, place, &what)?;
        mark.places.push(index);
        match mark.at.insert(index, number) {
            None => Ok(()),
            Some(_) => Err(format!(
                "{what} lies on the {} {} twice.",
                on.word(),
                quote(Some(place))
            )),
        }
    };
    if let Value::Array(places) = &file["at"] {
        for place in places {
            add(place, None)?;
        }
    } else {
        for (place, number) in names(file.get("at"), &format!("The places of the mark '{name}'"))? {
            let number = whole(number)
                .ok_or_else(|| format!("{what} needs a whole number on '{place}'."))?;
            add(&Value::from(&place[..]), Some(number))?;
        }
    }
    Ok(mark)
}

fn read_set(puzzle: &Puzzle, name: &str, file: &Value) -> Read<Set> {
    let Value::Array(items) = file else {
        return Err(format!("The set '{name}' has to be a list."));
    };
    let mut set = Set {
        name: name.into(),
        items: vec![],
        fields: vec![],
    };
    for (index, file) in items.iter().enumerate() {
        let own = format!("'{name} {}'", index + 1);
        let Value::Object(file) = file else {
            return Err(format!("{own} has to say which places belong to it."));
        };
        let mut item = Item::default();
        for (key, value) in file {
            let kind = match &key[..] {
                "cells" => Some(Kind::CELL),
                "sides" => Some(Kind::SIDE),
                "corners" => Some(Kind::Spot(Spot::Corner)),
                "directions" => Some(Kind::Direction),
                _ => None,
            };
            if let Some(kind) = kind {
                let places = value
                    .as_array()
                    .ok_or_else(|| format!("The {key} of {own} have to be a list."))?;
                let find = |place| match kind {
                    Kind::Spot(spot) => find(puzzle, spot, place, &own),
                    _ => find_direction(puzzle, place, &own),
                };
                item.holds
                    .push((kind, places.iter().map(find).collect::<Read<_>>()?));
            } else {
                // Without its number yet, or on purpose. Rules can still ask for it by name.
                if !value.is_null() {
                    let number = whole(value)
                        .ok_or_else(|| format!("'{key}' of {own} has to be a whole number."))?;
                    item.fields.push((key.clone(), number));
                }
                if !set.fields.contains(key) {
                    set.fields.push(key.clone());
                }
            }
        }
        set.items.push(item);
    }
    Ok(set)
}

/// The kind of the places that a layer lies on, whether it lies on each of them, and the mark that
/// says so.
fn read_on(puzzle: &Puzzle, name: &str, on: &Value) -> Read<(Kind, Vec<bool>, Option<usize>)> {
    let everywhere = |kind| (kind, vec![true; puzzle.count(kind)], None);
    let found = match on {
        Value::String(on) if on == "puzzle" => Some(everywhere(Kind::Puzzle)),
        Value::String(on) => match on.strip_prefix("inner ") {
            None => Spot::called(on).map(|spot| everywhere(Kind::Spot(spot))),
            Some(on) => Spot::called(on)
                .filter(|&spot| spot != Spot::Cell)
                .map(|spot| (Kind::Spot(spot), puzzle.grid.inner[spot].clone(), None)),
        },
        _ => {
            let given = &on["given"];
            let mark = puzzle.marks.iter().position(|mark| given == &mark.name);
            let set = puzzle.sets.iter().position(|set| given == &set.name);
            mark.map(|k| {
                let mark = &puzzle.marks[k];
                let places = 0..puzzle.count(Kind::Spot(mark.on));
                let lies = places.map(|i| mark.at.contains_key(&i)).collect();
                (Kind::Spot(mark.on), lies, Some(k))
            })
            .or_else(|| set.map(|set| everywhere(Kind::Item(set))))
        }
    };
    found.ok_or_else(|| {
        format!(
            "The layer '{name}' has to lie on every cell, side, corner, inner side or inner corner, on the puzzle, or on given marks or sets."
        )
    })
}

fn read_layer(puzzle: &Puzzle, name: &str, file: &Value, known: Option<&Value>) -> Read<Layer> {
    let Value::Object(file) = file else {
        return Err(format!("The layer '{name}' has to say where it lies."));
    };
    let parts = ["on", "from", "to", "values", "names", "empty", "hidden"];
    only(file, &parts, &format!("The layer '{name}'"))?;
    let (on, lies, mark) = read_on(puzzle, name, file.get("on").unwrap_or(&Value::Null))?;
    let names = read_value_names(name, file)?;
    let values = match &names {
        Some(names) => (1..).zip(names).map(|(number, _)| Some(number)).collect(),
        None => read_values(name, file)?,
    };
    let empty = yes_or_no(file, "empty", name)?;
    if empty && values.is_none() {
        return Err(format!(
            "The layer '{name}' holds yes or no, so a place cannot be empty as well."
        ));
    }
    let hidden = yes_or_no(file, "hidden", name)?;
    let mut layer = Layer {
        name: name.into(),
        index: puzzle.layers.len(),
        on,
        mark,
        known: vec![None; lies.len()],
        lies,
        values,
        names,
        empty,
        hidden,
    };
    for (index, entry) in read_entries(puzzle, &layer, known, "'known'")? {
        layer.known[index] = Some(entry);
    }
    Ok(layer)
}

/// The number of a place that a file names for a layer. `what` is the part of the file that does.
pub fn find_place(puzzle: &Puzzle, layer: &Layer, place: &str, what: &str) -> Read<usize> {
    let name = &layer.name;
    let index = match layer.on {
        Kind::Spot(spot) => puzzle.grid.find(spot, place),
        kind => puzzle.every(kind).position(|one| puzzle.name(one) == place),
    };
    let index = index.filter(|&index| layer.lies[index]);
    index.ok_or_else(|| {
        format!("{what} holds '{place}' for '{name}', but '{name}' does not lie there.")
    })
}

/// What a file writes on the places of a layer.
pub fn read_entries(
    puzzle: &Puzzle,
    layer: &Layer,
    file: Option<&Value>,
    what: &str,
) -> Read<Vec<(usize, Entry)>> {
    let name = &layer.name;
    let entry = |(place, value): (&String, &Value)| {
        let index = find_place(puzzle, layer, place, what)?;
        let entry = match &layer.values {
            None => value.as_bool().map(Entry::Truth),
            Some(values) => whole(value)
                .filter(|value| values.contains(value))
                .map(Entry::Number),
        };
        let entry = entry.ok_or_else(|| {
            format!("{what} says {value} for '{name}' on '{place}', which it cannot be.")
        })?;
        Ok((index, entry))
    };
    names(file, &format!("{what} for '{name}'"))?
        .map(entry)
        .collect()
}

fn read_value_names(name: &str, file: &Map<String, Value>) -> Read<Option<Vec<String>>> {
    let Some(names) = file.get("names") else {
        return Ok(None);
    };
    let list = names.as_array().into_iter().flatten();
    let names: Option<Vec<_>> = list.map(|name| Some(name.as_str()?.to_owned())).collect();
    let names = names.unwrap_or_default();
    let different: HashSet<_> = names.iter().collect();
    let most = usize::try_from(MOST_VALUES).unwrap_or_default();
    if names.is_empty() || different.len() < names.len() || names.len() > most {
        return Err(format!(
            "The names in the layer '{name}' have to be different texts, at most {MOST_VALUES} of them."
        ));
    }
    if ["from", "to", "values"]
        .iter()
        .any(|key| file.contains_key(*key))
    {
        return Err(format!("The layer '{name}' holds either numbers or names."));
    }
    Ok(Some(names))
}

fn read_values(name: &str, file: &Map<String, Value>) -> Read<Option<Vec<i32>>> {
    if let Some(values) = file.get("values") {
        let list = values.as_array().filter(|list| !list.is_empty());
        let numbers: Option<Vec<_>> = list.and_then(|list| list.iter().map(whole).collect());
        let mut numbers = numbers.unwrap_or_default();
        let count = numbers.len();
        numbers.sort_unstable();
        numbers.dedup();
        if numbers.is_empty() || numbers.len() < count {
            return Err(format!(
                "The values of the layer '{name}' have to be different whole numbers."
            ));
        }
        return Ok(Some(numbers));
    }
    let [from, to] = ["from", "to"].map(|key| file.get(key));
    if from.is_none() && to.is_none() {
        return Ok(None);
    }
    match (from.and_then(whole), to.and_then(whole)) {
        (Some(from), Some(to)) if from <= to && to - from < MOST_VALUES => {
            Ok(Some((from..=to).collect()))
        }
        _ => Err(format!(
            "The layer '{name}' needs whole numbers 'from' and 'to', at most {MOST_VALUES} of them."
        )),
    }
}
