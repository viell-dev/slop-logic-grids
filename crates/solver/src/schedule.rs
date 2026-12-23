//! Between backtracks `BatSat` only appends assignments. A condition whose
//! inputs have not changed cannot give a new deduction. This shortcut is
//! confined to partial checks. Always check everything before accepting a
//! model, after a backtrack and at the start of each search.
use crate::propagate::Rules;
use batsat::{Lit, Var};

#[derive(Default)]
pub struct Schedule {
    checked: Option<usize>,
    owner: Vec<usize>,
    watching: Vec<Vec<usize>>,
    active: Vec<bool>,
}

impl Schedule {
    pub fn new(rules: &Rules, order: &[Var]) -> Self {
        let n = rules.linear.len()
            + rules.sums.len()
            + rules.connected.len()
            + rules.areas.len()
            + rules.shapes.len();
        if n == 0 {
            return Self::default();
        }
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
        let mut id = 0;
        for sum in &rules.linear {
            sum.inputs(|p| watching[owner[key(p)]].push(id));
            id += 1;
        }
        for (_, lits, _) in &rules.sums {
            for &p in lits {
                watching[owner[key(p)]].push(id);
            }
            id += 1;
        }
        for graph in &rules.connected {
            for &p in &graph.literals {
                watching[owner[key(p)]].push(id);
            }
            id += 1;
        }
        for areas in &rules.areas {
            areas.inputs(&rules.ints, |p| watching[owner[key(p)]].push(id));
            id += 1;
        }
        for shapes in &rules.shapes {
            shapes.inputs(|p| watching[owner[key(p)]].push(id));
            id += 1;
        }
        Self {
            owner,
            watching,
            active: vec![true; n],
            checked: None,
        }
    }

    pub fn reset(&mut self) {
        self.checked = None;
    }

    pub fn changed(&mut self, trail: &[Lit]) -> &[bool] {
        let previous = self.checked.replace(trail.len());
        if self.active.is_empty() {
            return &[];
        }
        if let Some(start) = previous
            && start <= trail.len()
        {
            self.active.fill(false);
            for p in &trail[start..] {
                for &id in &self.watching[self.owner[p.var().idx() as usize]] {
                    self.active[id] = true;
                }
            }
        } else {
            self.active.fill(true);
        }
        &self.active
    }
}
