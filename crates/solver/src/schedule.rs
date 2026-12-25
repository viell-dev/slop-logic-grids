//! A condition whose inputs have not changed cannot give a new deduction, so only the others are
//! checked. `BatSat` appends assignments and takes the last ones back. Before it guesses, everything
//! has followed that can follow. So after it takes back a guess, only what is new since then counts.
use crate::propagate::Rules;
use batsat::{Lit, Var};

#[derive(Default)]
pub struct Schedule {
    owner: Vec<usize>,
    watching: Vec<Vec<Watcher>>,
    /// The assignments at the last check.
    seen: Vec<Lit>,
    /// How many of them came before each guess.
    guesses: Vec<usize>,
    pub due: Due,
}

/// What has to be checked.
#[derive(Default)]
pub struct Due {
    /// By condition.
    pub active: Vec<bool>,
    /// By condition: its inputs that changed since it was checked. Only some conditions want to know
    /// that. They have the last places.
    pub inputs: Vec<Vec<usize>>,
}

#[derive(Clone, Copy)]
struct Watcher {
    rule: usize,
    /// The place of its list of inputs, and which one this is.
    input: Option<(usize, usize)>,
}

impl Schedule {
    pub fn new(rules: &Rules, order: &[Var]) -> Self {
        // Index all the thresholds of a number together. A long range
        // should not need a separate list of conditions for every value.
        let mut owner = vec![0; order.len()];
        for (i, &var) in order.iter().enumerate().skip(1) {
            owner[var.idx() as usize] = i;
        }
        let key = |p: i32| order[p.unsigned_abs() as usize].idx() as usize;
        for number in &rules.ints {
            for &bit in &number.bits {
                owner[key(bit)] = number.bits[0] as usize;
            }
        }
        let mut watching = vec![vec![]; order.len()];
        let mut watch = |p, rule, input| {
            watching[owner[key(p)]].push(Watcher { rule, input });
        };
        let mut rule = 0;
        for sum in &rules.linear {
            sum.inputs(|p| watch(p, rule, None));
            rule += 1;
        }
        for (_, lits, _) in &rules.sums {
            for &p in lits {
                watch(p, rule, None);
            }
            rule += 1;
        }
        for graph in &rules.connected {
            for &p in &graph.literals {
                watch(p, rule, None);
            }
            rule += 1;
        }
        for together in &rules.together {
            together.inputs(|p| watch(p, rule, None));
            rule += 1;
        }
        let mut list = 0;
        for areas in &rules.areas {
            areas.inputs(&rules.ints, |p, input| watch(p, rule, Some((list, input))));
            (rule, list) = (rule + 1, list + 1);
        }
        for shapes in &rules.shapes {
            shapes.inputs(|(input, p)| watch(p, rule, Some((list, input))));
            (rule, list) = (rule + 1, list + 1);
        }
        Self {
            owner,
            watching,
            seen: vec![],
            guesses: vec![],
            due: Due {
                active: vec![true; rule],
                inputs: vec![vec![]; list],
            },
        }
    }

    /// There is one more variable. No condition is about it.
    pub fn add(&mut self) {
        // Number 0 stands for nothing, so nobody watches it.
        self.owner.push(0);
    }
    pub fn levels(&self) -> usize {
        self.guesses.len()
    }
    /// A guess comes next.
    pub fn guess(&mut self) {
        self.guesses.push(self.seen.len());
    }
    pub fn take_back(&mut self, guesses: usize) {
        let first = self.guesses.len() - guesses;
        let before = self.guesses[first];
        self.guesses.truncate(first);
        for p in self.seen.drain(before..) {
            for watcher in &self.watching[self.owner[p.var().idx() as usize]] {
                if let Some((list, input)) = watcher.input {
                    self.due.inputs[list].push(input);
                }
            }
        }
        // They were as good as checked before the guess.
        self.due.active.fill(false);
    }
    /// Asks for everything.
    pub fn reset(&mut self) {
        self.due.active.fill(true);
    }

    /// Takes note of the assignments as they are now.
    pub fn update(&mut self, trail: &[Lit]) {
        debug_assert!(trail.starts_with(&self.seen));
        for p in &trail[self.seen.len()..] {
            for watcher in &self.watching[self.owner[p.var().idx() as usize]] {
                self.due.active[watcher.rule] = true;
                if let Some((list, input)) = watcher.input {
                    self.due.inputs[list].push(input);
                }
            }
        }
        self.seen.extend_from_slice(&trail[self.seen.len()..]);
    }
}
