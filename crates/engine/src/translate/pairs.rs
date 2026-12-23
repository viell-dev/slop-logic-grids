//! Rules about one or two places. They are tried on every pair of values, and only the pairs that
//! work are kept. Two wordings of one rule give the same list of pairs then, and so the same
//! conditions.
use super::builder::{Builder, Kept, NO, YES};
use logic_grids_rules::{
    Answer, AskedPart, Entry, Halt, Node, Place, Plain, Puzzle, Reads, Result,
};
use logic_grids_rules::{Walker, Way};
use logic_grids_solver::{Condition, Literal};
use std::cell::RefCell;
use std::collections::HashSet;

/// Trying every pair pays off up to here, as for two numbers from 0 to 20.
const MOST_PAIRS: usize = 441;

/// Something that a place can hold, and the literal that says so.
pub type Choice = (Option<Entry>, Literal);

pub struct Pairs<'a> {
    puzzle: &'a Puzzle,
    /// What is printed. The two places are filled in while they are tried.
    answer: RefCell<Answer>,
    tables: Kept<Table, Literal>,
}

/// Which pairs work. Exactly one literal of the rows is true, and exactly one of the columns.
#[derive(Clone, PartialEq, Eq, Hash)]
struct Table {
    rows: Vec<Literal>,
    columns: Vec<Literal>,
    works: Vec<Vec<bool>>,
}

impl<'a> Pairs<'a> {
    pub fn new(puzzle: &'a Puzzle) -> Self {
        Self {
            puzzle,
            answer: RefCell::new(Answer::printed(puzzle)),
            tables: Kept::default(),
        }
    }

    /// Whether a yes or no holds, if it is about at most two places and one of them has a number.
    /// `choices` gives all that a place can hold.
    pub fn truth(
        &self,
        model: &Builder,
        node: &Node,
        env: &[Place],
        choices: impl Fn((usize, usize)) -> Result<Vec<Choice>>,
    ) -> Result<Option<Literal>> {
        let puzzle = self.puzzle;
        let mut answer = self.answer.borrow_mut();
        let reads = Reads::new(Plain::new(&answer, model.watch), 2);
        match Walker::new(puzzle, &reads).truth(node, env, Way::Asked) {
            Err(Halt::TooManyPlaces) => return Ok(None),
            Err(halt) => return Err(halt),
            Ok(Some(certain)) => return Ok(Some(if certain { YES } else { NO })),
            Ok(None) => {}
        }
        let found = reads.found();
        let has_values = |&(layer, _): &(usize, usize)| puzzle.layers()[layer].values.is_some();
        if !found.iter().any(has_values) {
            return Ok(None);
        }
        let choices = found
            .iter()
            .map(|&one| choices(one))
            .collect::<Result<Vec<_>>>()?;
        if choices.iter().map(Vec::len).product::<usize>() > MOST_PAIRS {
            return Ok(None);
        }
        let mut works = |entries: &[Option<Entry>]| {
            for (&(layer, index), &entry) in found.iter().zip(entries) {
                answer.0[layer][index] = entry;
            }
            let plain = Plain::new(&answer, model.watch);
            Walker::new(puzzle, &plain).truth(node, env, Way::Asked)
        };
        let literals = |choices: &[Choice]| choices.iter().map(|one| one.1).collect::<Vec<_>>();
        let table = match &choices[..] {
            [only] => Table {
                rows: literals(only),
                columns: vec![YES],
                works: only
                    .iter()
                    .map(|one| Ok(vec![works(&[one.0])?]))
                    .collect::<Result<_>>()?,
            },
            [first, second] => Table {
                rows: literals(first),
                columns: literals(second),
                works: first
                    .iter()
                    .map(|one| {
                        second
                            .iter()
                            .map(|other| works(&[one.0, other.0]))
                            .collect()
                    })
                    .collect::<Result<_>>()?,
            },
            _ => unreachable!("one or two places were read"),
        };
        for (layer, index) in found {
            answer.0[layer][index] = None;
        }
        self.say(model, &table).map(Some)
    }

    /// For everything that is asked about all areas: the cells, if it is as wanted for every area
    /// that has none of them.
    pub fn enough<T>(
        &self,
        model: &Builder,
        asked: &[AskedPart<T>],
    ) -> Result<Vec<Option<Vec<usize>>>> {
        let answer = self.answer.borrow();
        let reads = Reads::new(Plain::new(&answer, model.watch), usize::MAX);
        let walker = Walker::new(self.puzzle, &reads);
        let enough = asked.iter().map(|part| {
            walker.forget();
            let certain = walker.truth(part.node, &part.env, Way::Asked)?;
            let cells = reads.not_elsewhere();
            Ok((certain == Some(part.want)).then_some(cells))
        });
        enough.collect()
    }

    /// A literal that is true for exactly the pairs that work.
    fn say(&self, model: &Builder, table: &Table) -> Result<Literal> {
        let Table {
            rows,
            columns,
            works,
        } = table;
        // When one of the two doesn't matter, only the other is looked at.
        if works.iter().all(|row| row.iter().all(|one| *one == row[0])) {
            let first: Vec<_> = works.iter().map(|row| row[0]).collect();
            return one_of(model, rows, &first);
        }
        if works.iter().all(|row| *row == works[0]) {
            return one_of(model, columns, &works[0]);
        }
        self.tables.or_make(table.clone(), || {
            let lit = model.bool();
            let halves = [
                say_half(model, table, lit, true)?,
                say_half(model, table, -lit, false)?,
            ];
            model.helper(lit, halves);
            Ok(lit)
        })
    }
}

fn one_of(model: &Builder, choices: &[Literal], works: &[bool]) -> Result<Literal> {
    let those = |want: bool| {
        let own = choices
            .iter()
            .zip(works)
            .filter(|&(_, &works)| works == want);
        own.map(|(&lit, _)| lit).collect::<Vec<_>>()
    };
    let (right, wrong) = (those(true), those(false));
    if right.len() <= wrong.len() {
        model.or(&right)
    } else {
        Ok(-model.or(&wrong)?)
    }
}

/// Whenever `when` holds, only pairs are left that work, or only those that don't. Gives the
/// positions of the conditions.
fn say_half(model: &Builder, table: &Table, when: Literal, want: bool) -> Result<Vec<usize>> {
    let Table {
        rows,
        columns,
        works,
    } = table;
    let mut conditions: Vec<Vec<Literal>> = vec![];
    let mut across = |own: &[Literal], others: &[Literal], fits: &dyn Fn(usize, usize) -> bool| {
        for (i, &one) in own.iter().enumerate() {
            let (right, wrong): (Vec<_>, Vec<_>) = (0..others.len()).partition(|&j| fits(i, j));
            match wrong[..] {
                [] => {}
                [only] => conditions.push(vec![-when, -one, -others[only]]),
                _ => {
                    let right = right.into_iter().map(|j| others[j]);
                    conditions.push([-when, -one].into_iter().chain(right).collect());
                }
            }
        }
    };
    across(rows, columns, &|i, j| works[i][j] == want);
    across(columns, rows, &|j, i| works[i][j] == want);
    let mut seen = HashSet::new();
    conditions.retain(|condition| {
        let mut key = condition.clone();
        key.sort_unstable();
        seen.insert(key)
    });
    conditions
        .into_iter()
        .map(|condition| model.say(Condition::Or(condition)))
        .collect()
}
