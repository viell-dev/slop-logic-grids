//! Ready-made rules that could mean the same as a rule of an author.
use super::shelf::{Shelf, Thing};
use super::{File, Filled, Offer, Try, areas_and_walls, said, sound, tries};
use crate::form::{Problem, Puzzle, read_board, read_text};
use crate::ready;
use serde_json::Value;
use std::collections::HashSet;
use std::ops::Range;

/// A puzzle that has these rules after its own, and nothing printed of its solution. Which of them
/// means the same is for a solver to tell.
pub struct Lookalikes {
    file: File,
    puzzle: Puzzle,
    first: usize,
    all: Vec<Filled>,
}

impl Lookalikes {
    /// Lists every rule that speaks about the same marks and layers, with every choice, and with
    /// every number that is worth trying. Those with the usual choices come first.
    ///
    /// # Errors
    /// If there is no such rule, or if anything in the file is wrong or missing.
    pub fn read(text: &str, rule: usize) -> Result<Self, Vec<Problem>> {
        let mut file = read_text(text).map_err(one)?;
        // Without this, what is wrong with a rule would be told for one of ours.
        Puzzle::read(text)?;
        let own = file["rules"].as_array().cloned().unwrap_or_default();
        let Some(about) = own.get(rule) else {
            return Err(one(format!("The puzzle has no rule {rule}.")));
        };
        let names = Names::of(about, &own);

        let ways = ways(&file, &names).map_err(one)?;
        let board = read_board(&file).map_err(one)?;
        let mut all: Vec<_> = ways
            .iter()
            .flat_map(|way| tries(&board, way, &names.numbers))
            .collect();
        all.sort_by_key(|one| one.unusual);
        let all = sound(&mut file, all, |one: &Try| &one.filled).map_err(one)?;
        let all: Vec<_> = all.into_iter().map(|one| one.filled).collect();

        let rules = own.iter().cloned().chain(all.iter().map(Filled::rule));
        file.insert("rules".into(), rules.collect());
        Ok(Self {
            puzzle: Puzzle::read(&Value::from(file.clone()).to_string())?.unprinted(),
            file,
            first: own.len(),
            all,
        })
    }

    #[must_use]
    pub fn puzzle(&self) -> &Puzzle {
        &self.puzzle
    }
    /// Their positions among the rules of the puzzle.
    #[must_use]
    pub fn rules(&self) -> Range<usize> {
        self.first..self.first + self.all.len()
    }
    /// One of them, by its position.
    ///
    /// # Panics
    /// When there is something else at that position.
    #[must_use]
    pub fn offer(&self, rule: usize) -> Offer {
        let one = (self.all[rule - self.first].clone(), None);
        let offers = said(&mut self.file.clone(), vec![one]);
        offers.expect("the puzzle can be read").swap_remove(0)
    }
}

fn one(problem: impl Into<Problem>) -> Vec<Problem> {
    vec![problem.into()]
}

/// What some rules speak about.
#[derive(Default)]
struct Names {
    words: HashSet<String>,
    numbers: Vec<i64>,
    /// As they are written, such as `["lines", "row"]`.
    lines: Vec<Value>,
}
impl Names {
    /// What a rule speaks about. It can ask whether another rule holds, which then belongs to it.
    fn of(about: &Value, rules: &[Value]) -> Self {
        let mut names = Self::default();
        names.read(about);
        let mut rest: Vec<_> = rules.iter().collect();
        while let Some(k) = rest.iter().position(|rule| {
            let name = rule["name"].as_str();
            name.is_some_and(|name| names.has(name))
        }) {
            names.read(rest.swap_remove(k));
        }
        names
    }
    fn read(&mut self, tree: &Value) {
        match tree {
            Value::Array(parts) => {
                if parts.first().is_some_and(|head| head == "lines") {
                    self.lines.push(tree.clone());
                }
                for part in parts {
                    self.read(part);
                }
            }
            Value::Object(parts) => parts.values().for_each(|part| self.read(part)),
            Value::String(word) => {
                self.words.insert(word.clone());
            }
            Value::Number(number) => self.numbers.extend(number.as_i64()),
            _ => {}
        }
    }
    fn has(&self, name: &str) -> bool {
        self.words.contains(name)
    }
}

/// The rules that speak about nothing else, with what is usual in their blanks.
fn ways(file: &File, names: &Names) -> Result<Vec<Filled>, Problem> {
    let board = read_board(file)?;
    let (areas, _) = areas_and_walls(file)?;
    let marks = board.marks.iter().filter(|one| names.has(&one.name));
    let sets = board.sets.iter().filter(|one| names.has(&one.name));
    let things = [Thing::Entered].into_iter();
    let things = things
        .chain(marks.map(Thing::Mark))
        .chain(sets.map(Thing::Set))
        .chain(areas.iter().map(|name| Thing::Areas(name)));
    // Areas depend on layers that the rule doesn't have to name.
    let has_areas = areas.iter().any(|name| names.has(name));
    let is_known = |value: &Value| {
        let mut layers = board.layers.iter();
        let layer = layers.find(|layer| *value == layer.name[..]);
        layer.is_none_or(|layer| has_areas || names.has(&layer.name))
    };
    let mut ways: Vec<Filled> = vec![];
    for thing in things {
        let shelf = Shelf {
            board: &board,
            areas: &areas,
            // The rule can be about the walls themselves.
            walls: &[],
            thing,
            // If it doesn't, no rule of the author means the same as one about their order.
            ordered: true,
            lines: &names.lines,
        };
        for (name, blanks) in ready::all() {
            for with in shelf.ways(&blanks) {
                let way = Filled { name, with };
                if way.with.values().all(is_known) && !ways.contains(&way) {
                    ways.push(way);
                }
            }
        }
    }
    let mut file = file.clone();
    sound(&mut file, ways, |way| way)
}
