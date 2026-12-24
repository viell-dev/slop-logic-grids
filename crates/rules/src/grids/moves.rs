//! The ways to move a pattern of cells onto itself.
use super::pattern::{Pattern, Table};
use super::pile::At;
use std::collections::HashMap;

/// Which moves count.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum How {
    /// Along the grid only, or to another level.
    Moved,
    Turned,
    TurnedOrFlipped,
}

impl How {
    pub const WORDS: &'static [&'static str] = &["moved", "turned", "turned or flipped"];

    /// Takes one of the words above.
    #[must_use]
    pub fn called(word: &str) -> Self {
        match word {
            "moved" => Self::Moved,
            "turned" => Self::Turned,
            _ => Self::TurnedOrFlipped,
        }
    }
}

/// Moves the whole pattern: turns or flips it first, and then shifts it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Move {
    table: usize,
    step: At,
}

/// The first corner of a cell, and the number of its form. The form tells how the others lie from
/// there.
pub type Told = (At, usize);

pub struct Moves {
    /// Every way to turn or flip the pattern, with all its cells after that. The first one changes
    /// nothing.
    tables: Vec<Vec<Told>>,
    /// The same ways, as what becomes of a corner.
    ways: Vec<Table>,
    /// Those that only turn it.
    turns: Vec<usize>,
    /// How the corners of a cell lie from the first one, with the number of the form.
    forms: HashMap<Vec<At>, usize>,
    cells: HashMap<Told, usize>,
}

/// A corner stays on its level.
fn apply(table: Table, [x, y, level]: At) -> At {
    let [x, y] = table.map(|row| row[0] * x + row[1] * y);
    [x, y, level]
}
fn minus(a: At, b: At) -> At {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn plus(a: At, b: At) -> At {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
/// The first corner of a cell after a turn, and how the others lie from there.
fn turned(table: Table, corners: &[At]) -> (At, Vec<At>) {
    let mut at: Vec<At> = corners.iter().map(|&at| apply(table, at)).collect();
    at.sort_unstable();
    let first = at[0];
    (first, at.into_iter().map(|one| minus(one, first)).collect())
}

/// Every table that these make together, beginning with the one that changes nothing.
fn together(tables: &[Table]) -> Vec<Table> {
    let mut all: Vec<Table> = vec![[[1, 0], [0, 1]]];
    let mut k = 0;
    while k < all.len() {
        let first = all[k];
        for second in tables {
            let column = |i: usize| apply(*second, [first[0][i], first[1][i], 0]);
            let [left, right] = [column(0), column(1)];
            let both = [[left[0], right[0]], [left[1], right[1]]];
            if !all.contains(&both) {
                all.push(both);
            }
        }
        k += 1;
    }
    all
}

impl Moves {
    pub fn new(pattern: &dyn Pattern, corners: &[Vec<At>]) -> Self {
        let mut forms: HashMap<Vec<At>, usize> = HashMap::new();
        let mut told = |table: Table, corners: &Vec<At>| -> Told {
            let next = forms.len();
            let (first, form) = turned(table, corners);
            (first, *forms.entry(form).or_insert(next))
        };
        let ways = together(&[pattern.turn(), pattern.flip()]);
        let position = |turn: Table| ways.iter().position(|&one| one == turn);
        let tables: Vec<Vec<Told>> = ways
            .iter()
            .map(|&table| corners.iter().map(|own| told(table, own)).collect())
            .collect();
        Self {
            turns: together(&[pattern.turn()])
                .into_iter()
                .filter_map(position)
                .collect(),
            cells: tables[0]
                .iter()
                .enumerate()
                .map(|(i, &told)| (told, i))
                .collect(),
            tables,
            forms,
            ways,
        }
    }

    fn tables(&self, how: How) -> Vec<usize> {
        match how {
            How::Moved => vec![0],
            How::Turned => self.turns.clone(),
            How::TurnedOrFlipped => (0..self.tables.len()).collect(),
        }
    }
    pub fn turned(&self, how: How) -> Vec<Vec<Told>> {
        let tables = self.tables(how).into_iter();
        tables.map(|table| self.tables[table].clone()).collect()
    }

    pub fn between(&self, how: How, from: usize, to: usize) -> Vec<Move> {
        let (goal, form) = self.tables[0][to];
        let fits = |table: usize| {
            let (start, own) = self.tables[table][from];
            (own == form).then(|| Move {
                table,
                step: minus(goal, start),
            })
        };
        self.tables(how).into_iter().filter_map(fits).collect()
    }

    pub fn land(&self, Move { table, step }: Move, cell: usize) -> Option<usize> {
        let (first, form) = self.tables[table][cell];
        self.cells.get(&(plus(first, step), form)).copied()
    }

    /// Some cells with a shape that is given by the corners of each of its cells, if there are any.
    pub fn lay(&self, how: How, shape: &[Vec<At>]) -> Option<Vec<usize>> {
        self.tables(how).into_iter().find_map(|table| {
            let cell = |corners: &Vec<At>| -> Option<Told> {
                let (first, form) = turned(self.ways[table], corners);
                Some((first, *self.forms.get(&form)?))
            };
            let told: Vec<Told> = shape.iter().map(cell).collect::<Option<_>>()?;
            let (start, own) = *told.first()?;
            let here = self.tables[0].iter().filter(|&&(_, form)| form == own);
            here.map(|&(goal, _)| minus(goal, start)).find_map(|step| {
                let land = |&(first, form): &Told| self.cells.get(&(plus(first, step), form));
                told.iter().map(|one| land(one).copied()).collect()
            })
        })
    }
}
