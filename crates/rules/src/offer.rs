//! Which ready-made rules can say something about a thing in a puzzle, for an author to choose from.
mod like;
mod shelf;
mod weigh;

pub use like::Lookalikes;
pub use weigh::{Elsewhere, Fit};

use crate::form::{Draft, Layer, Problem, Puzzle, names, read_board, read_text};
use crate::grids::Spot;
use crate::ready::{self, Blank};
use crate::say::{Sentence, Sentences};
use serde_json::{Map, Value, json};
use shelf::{Shelf, Thing};
use weigh::{Scales, Weight};

/// What the rules should be about.
#[derive(Clone, Copy, Debug, Default)]
pub struct About<'a> {
    /// The name of a mark, a set or areas. Without one, it is what the player enters.
    pub name: Option<&'a str>,
    /// Whether the order of the cells in an item means something, as on a line. In a cage it
    /// doesn't.
    pub ordered: bool,
}

/// A ready-made rule with its blanks filled in. Those that nothing is usual for stay empty.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Offer {
    pub name: &'static str,
    pub with: Map<String, Value>,
    pub says: Sentence,
    /// How it goes with the answer, if there is one and that could be worked out.
    pub fit: Option<Fit>,
}

type File = Map<String, Value>;

/// A ready-made rule with some of its blanks filled in.
#[derive(Clone, PartialEq)]
struct Filled {
    name: &'static str,
    with: Map<String, Value>,
}
impl Filled {
    fn rule(&self) -> Value {
        json!({ "use": self.name, "with": self.with })
    }
}

impl Offer {
    /// Takes the text of a file. Its own rules make no difference, and can be unfinished.
    ///
    /// # Errors
    /// If anything but the rules can't be read, or if there is no such thing.
    pub fn all(text: &str, about: About) -> Result<Vec<Self>, Problem> {
        let mut file = read_text(text)?;
        let ways = ways(&mut file, about)?;
        said(&mut file, ways.into_iter().map(|way| (way, None)).collect())
    }

    /// The same, but the answer tells which choices and numbers go into the blanks. Those that it
    /// obeys come first, and among them those that it would hardly obey by chance. A rule can come
    /// several times if several choices fit.
    ///
    /// # Errors
    /// The same, and if the answer doesn't fit the puzzle.
    pub fn weighed(
        text: &str,
        about: About,
        answer: &str,
        stop: &dyn Fn() -> bool,
    ) -> Result<Vec<Self>, Problem> {
        let mut file = read_text(text)?;
        let ways = ways(&mut file, about)?;
        let board = read_board(&file)?;
        let tries = ways.iter().enumerate().flat_map(|(way, filled)| {
            let tries = tries(&board, filled, &[]).into_iter();
            tries.map(move |one| Try { way, ..one })
        });
        let tries = sound(&mut file, tries.collect(), |one| &one.filled)?;
        let puzzle = Puzzle::read(&Value::from(file.clone()).to_string());
        let puzzle = puzzle.map_err(|mut problems| problems.swap_remove(0))?;
        let draft = Draft::read(&puzzle, answer)?;

        let weighed = Scales::new(puzzle, about.name, &draft, stop).weigh(&tries);
        let picked = weighed.into_iter().map(|Weight { rule, fit }| {
            let Try { way, filled, .. } = &tries[rule];
            // An answer that says nothing yet can't tell what goes in there.
            let is_told = fit.as_ref().is_some_and(Fit::is_told);
            let filled = if is_told { filled } else { &ways[*way] };
            (filled.clone(), fit)
        });
        said(&mut file, picked.collect())
    }
}

/// One way to fill in the choices and numbers.
#[derive(Clone)]
struct Try {
    /// The position of the rule that it was made from.
    way: usize,
    filled: Filled,
    /// Those with other choices have another number here.
    choice: usize,
    /// How many of its choices are not the usual ones.
    unusual: usize,
    /// How many of its numbers were tried.
    numbers: usize,
}

/// Every rule that can be about something, with what is usual in its blanks. They are the rules of
/// the file after that.
fn ways(file: &mut File, about: About) -> Result<Vec<Filled>, Problem> {
    let board = read_board(file)?;
    let (areas, walls) = areas_and_walls(file)?;
    let shelf = Shelf {
        board: &board,
        areas: &areas,
        walls: &walls,
        thing: match about.name {
            None => Thing::Entered,
            Some(name) => Thing::find(&board, &areas, name)?,
        },
        ordered: about.ordered,
        lines: &[],
    };
    let ways = ready::all().flat_map(|(name, blanks)| {
        let ways = shelf.ways(&blanks);
        ways.into_iter().map(move |with| Filled { name, with })
    });
    sound(file, ways.collect(), |way| way)
}

/// The names of all areas, and the layer that holds the walls of each.
fn areas_and_walls(file: &File) -> Result<(Vec<String>, Vec<Option<String>>), Problem> {
    let areas = names(file.get("areas"), "'areas'")?;
    let walls = |areas: &Value| areas["walls"].as_str().map(str::to_owned);
    Ok(areas
        .map(|(name, areas)| (name.clone(), walls(areas)))
        .unzip())
}

/// Makes some rules those of the file, without those that don't work there. A grid can lack what a
/// rule needs.
fn sound<T>(
    file: &mut File,
    rules: Vec<T>,
    filled: impl Fn(&T) -> &Filled,
) -> Result<Vec<T>, Problem> {
    let write = |file: &mut File, rules: &[T]| {
        let rules = rules.iter().map(|one| filled(one).rule());
        file.insert("rules".into(), rules.collect());
        Value::from(file.clone()).to_string()
    };
    let text = write(file, &rules);
    let problems = Puzzle::read(&text).err().unwrap_or_default();
    let is_elsewhere = |one: &&Problem| one.rule.is_none() && one.areas.is_none();
    if let Some(problem) = problems.iter().find(is_elsewhere) {
        return Err(problem.clone());
    }
    let fits = |rule| problems.iter().all(|one| one.gap || one.rule != Some(rule));
    let rules = rules.into_iter().enumerate();
    let rules: Vec<_> = rules
        .filter(|&(k, _)| fits(k))
        .map(|(_, one)| one)
        .collect();
    write(file, &rules);
    Ok(rules)
}

/// Every way to fill in the choices and numbers of a rule. `more` numbers go into every blank for
/// one, also where an answer couldn't tell.
fn tries(board: &Puzzle, filled: &Filled, more: &[i64]) -> Vec<Try> {
    let blanks = ready::all().find(|(name, _)| *name == filled.name);
    let blanks = blanks.map_or_default(|(_, blanks)| blanks);
    let mut tries = vec![Try {
        way: 0,
        filled: filled.clone(),
        choice: 0,
        unusual: 0,
        numbers: 0,
    }];
    for Blank {
        name,
        is,
        choices,
        guess,
        from,
        ..
    } in blanks
    {
        let (list, is_number): (Vec<Value>, _) = if let Some(choices) = choices {
            (choices.keys().map(|key| key[..].into()).collect(), false)
        } else if is == ready::A_NUMBER && (guess.is_none() || !more.is_empty()) {
            let guessed = filled.with.get(name).and_then(Value::as_i64);
            let mut numbers: Vec<_> = match guess {
                Some(_) => guessed.into_iter().collect(),
                None => (from..=highest(board, filled)).collect(),
            };
            for &number in more.iter().filter(|&&number| number >= from) {
                if !numbers.contains(&number) {
                    numbers.push(number);
                }
            }
            (numbers.into_iter().map(Value::from).collect(), true)
        } else {
            continue;
        };
        let longer = tries.iter().flat_map(|one| {
            list.iter().enumerate().map(|(k, value)| {
                let mut one = one.clone();
                one.filled.with.insert(name.into(), value.clone());
                if is_number {
                    one.numbers += 1;
                } else {
                    one.choice = one.choice * list.len() + k;
                    // The first choice is the usual one.
                    one.unusual += usize::from(k > 0);
                }
                one
            })
        });
        tries = longer.collect();
    }
    tries
}

/// The highest number that is worth trying: what two cells can add up to, or how many cells there
/// are.
fn highest(board: &Puzzle, filled: &Filled) -> i64 {
    let is_used = |layer: &&Layer| filled.with.values().any(|value| *value == layer.name[..]);
    let layers = board.layers.iter().filter(is_used);
    let values = layers.filter_map(|layer| layer.values.as_ref()?.last().copied());
    let most = values.max().map(|most| 2 * i64::from(most));
    let cells = || i64::try_from(board.grid.names[Spot::Cell].len()).unwrap_or(MOST);
    most.unwrap_or_else(cells).min(MOST)
}
const MOST: i64 = 100;

/// Some rules with their sentences.
fn said(file: &mut File, rules: Vec<(Filled, Option<Fit>)>) -> Result<Vec<Offer>, Problem> {
    let list = rules.iter().map(|(filled, _)| filled.rule());
    file.insert("rules".into(), list.collect());
    let sentences = Sentences::read(&Value::from(file.clone()).to_string())?.rules;
    let offer = |((Filled { name, with }, fit), says)| Offer {
        name,
        with,
        says,
        fit,
    };
    Ok(rules.into_iter().zip(sentences).map(offer).collect())
}
