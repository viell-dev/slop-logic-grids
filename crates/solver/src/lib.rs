//! Finds up to two answers to a list of conditions on yes-or-no values and numbers. When it finds
//! only one and isn't stopped, there is no other.
//!
//! ```
//! use logic_grids_solver::{Condition, Model, solve};
//!
//! let model = Model {
//!     bools: 2,
//!     show: vec![1],
//!     conditions: vec![Condition::Or(vec![1])],
//!     ..Model::default()
//! };
//! let outcome = solve(&model, &|| false)?;
//! assert!(!outcome.stopped);
//! // The second value can be yes or no, but nobody sees it.
//! assert_eq!(outcome.answers.len(), 1);
//! assert!(outcome.answers[0].holds(1));
//! # Ok::<(), logic_grids_solver::Invalid>(())
//! ```
mod areas;
mod encode;
mod faces;
mod graph;
mod linear;
mod model;
mod parts;
mod propagate;
mod schedule;
mod shapes;
mod together;
mod watch;

pub use model::{Comparison, Condition, Integer, Invalid, Link, Literal, Model, Op, Other, Spot};

use batsat::{Callbacks, Lit, Solver, SolverInterface, SolverOpts, Theory, TheoryArg, Var, lbool};
use propagate::{Rules, Step};
use watch::{Stopped, Watch};

/// The caller is asked again after about this many steps, which is well under a millisecond.
const STEPS: u32 = 1 << 14;

/// A value for everything in the model.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Answer {
    /// Whether each literal holds, beginning with literal 1.
    pub bools: Vec<bool>,
    pub ints: Vec<i32>,
}

impl Answer {
    /// # Panics
    /// When the model that this answers has no such literal.
    #[must_use]
    pub fn holds(&self, literal: Literal) -> bool {
        self.bools[literal.unsigned_abs() as usize - 1] == (literal > 0)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Outcome {
    /// At most two, which differ in something that [`Model::show`] names.
    pub answers: Vec<Answer>,
    /// The caller stopped the search. Then there can be more answers than these.
    pub stopped: bool,
}

/// Searches until it has two answers, or has ruled out all others, or `stop` returns true.
///
/// `stop` is asked often. It can look at a clock, at the memory in use, or at anything else.
///
/// # Errors
/// When the model names something that it doesn't have.
pub fn solve(model: &Model, stop: &dyn Fn() -> bool) -> Result<Outcome, Invalid> {
    find(model, 2, stop)
}

/// The same, but it is done with the first answer.
///
/// # Errors
/// When the model names something that it doesn't have.
pub fn solve_one(model: &Model, stop: &dyn Fn() -> bool) -> Result<Outcome, Invalid> {
    find(model, 1, stop)
}

fn find(model: &Model, most: usize, stop: &dyn Fn() -> bool) -> Result<Outcome, Invalid> {
    model.check()?;
    let mut answers = vec![];
    let done = search(model, most, &Watch::new(stop, STEPS), |answer| {
        answers.push(answer);
    });
    Ok(Outcome {
        answers,
        stopped: done.is_err(),
    })
}

struct Stopper<'a>(&'a Watch<'a>);
impl Callbacks for Stopper<'_> {
    fn stop(&self) -> bool {
        // Asked after every decision, which takes far longer than a step.
        self.0.steps(64).is_err()
    }
}

struct Adapter<'a> {
    order: Vec<Var>,
    schedule: schedule::Schedule,
    reasons: Vec<Vec<Lit>>,
    rules: Rules,
    steps: Vec<Step>,
    watch: &'a Watch<'a>,
}
impl Theory for Adapter<'_> {
    fn n_levels(&self) -> usize {
        self.schedule.levels()
    }
    fn create_level(&mut self) {
        self.schedule.guess();
    }
    fn pop_levels(&mut self, n: usize) {
        self.schedule.take_back(n);
    }
    fn explain_propagation(&mut self, p: Lit) -> &[Lit] {
        &self.reasons[p.var().idx() as usize]
    }
    fn final_check(&mut self, a: &mut TheoryArg) {
        self.schedule.reset();
        self.partial_check(a);
    }
    fn partial_check(&mut self, a: &mut TheoryArg) {
        let lit = |x: i32| Lit::new(self.order[x.unsigned_abs() as usize], x > 0);
        let val = |p: i32| {
            let v = a.value(lit(p).var());
            if v == lbool::UNDEF {
                0
            } else if (v == lbool::TRUE) == (p > 0) {
                1
            } else {
                -1
            }
        };
        self.steps.clear();
        self.schedule.update(a.model());
        let due = &mut self.schedule.due;
        let checked = self.rules.check(&val, &mut self.steps, due, self.watch);
        due.active.fill(false);
        if checked.is_err() {
            // The search looks at the watch before it believes any result.
            return;
        }
        #[cfg(test)]
        tests::record(&self.steps, &self.rules, &val);
        for Step {
            rule: _rule,
            p,
            mut why,
        } in self.steps.drain(..)
        {
            if p != 0 {
                let v = a.value(lit(p).var());
                if v == lbool::new(p > 0) {
                    continue;
                }
                if v == lbool::UNDEF {
                    // Overwrite only on a fresh enqueue. Earlier assignments retain
                    // their original trail-prefix explanations until backtracking.
                    let r = &mut self.reasons[lit(p).var().idx() as usize];
                    r.clear();
                    r.extend(why.iter().copied().map(lit));
                    assert!(a.propagate(lit(p)));
                    continue;
                }
                why.push(-p);
            }
            why.sort_unstable();
            why.dedup();
            if why.is_empty() {
                why.push(self.rules.yes);
            }
            let clause: Vec<_> = why.into_iter().map(|x| lit(-x)).collect();
            a.raise_conflict(&clause, false);
            break;
        }
    }
}

/// Hands over so many answers of a checked model, or all that there are. A search that was stopped
/// proves nothing.
fn search(
    model: &Model,
    most: usize,
    watch: &Watch,
    mut found: impl FnMut(Answer),
) -> Result<(), Stopped> {
    let (cnf, rules) = encode::compile(model, watch)?;
    let mut sat = Solver::new(SolverOpts::default(), Stopper(watch));
    for i in 1..=cnf.n {
        watch.step()?;
        sat.new_var(lbool::UNDEF, i <= cnf.decisions);
    }
    let order = order(model, cnf.n, cnf.decisions);
    let lit = |x: i32| Lit::new(order[x.unsigned_abs() as usize], x > 0);
    let mut buf = Vec::new();
    for c in cnf.clauses {
        watch.steps(c.len() as u32)?;
        buf.clear();
        buf.extend(c.into_iter().map(lit));
        if !sat.add_clause_reuse(&mut buf) {
            break;
        }
    }
    let mut th = Adapter {
        order: order.clone(),
        schedule: schedule::Schedule::new(&rules, &order),
        reasons: vec![vec![]; cnf.n as usize],
        rules,
        steps: vec![],
        watch,
    };
    for attempt in 1..=most {
        th.schedule.reset();
        let res = sat.solve_limited_th(&mut th, &[]);
        watch.check()?;
        if res == lbool::FALSE {
            break;
        }
        assert_eq!(res, lbool::TRUE);
        let on = |x: i32| sat.value_lit(lit(x)) == lbool::TRUE;
        found(Answer {
            bools: (1..=model.bools).map(on).collect(),
            ints: th
                .rules
                .ints
                .iter()
                .map(|i| (i.low + i.bits.partition_point(|&b| on(b)) as i64) as i32)
                .collect(),
        });
        if attempt < most {
            let mut block = model
                .show
                .iter()
                .map(|&p| lit(if on(p) { -p } else { p }))
                .collect();
            sat.add_clause_reuse(&mut block);
        }
    }
    Ok(())
}

/// The name in `BatSat` of every variable, by our number for it.
fn order(model: &Model, variables: i32, decisions: i32) -> Vec<Var> {
    let mut order: Vec<_> = (0..=variables)
        .map(|i| Var::unsafe_from_idx((i.max(1) - 1) as u32))
        .collect();
    // BatSat breaks initial activity ties with the heap root and then
    // the last item. Try visible choices before guessing the helpers
    // and number thresholds used by conditional sums.
    let is_guarded =
        |c: &Condition| matches!(c, Condition::Sum(_, _, compare) if compare.when.is_some());
    if model.conditions.iter().any(is_guarded) {
        let end = decisions as usize;
        let mut visible = vec![false; end + 1];
        for &p in &model.show {
            visible[p as usize] = true;
        }
        let mut perm: Vec<_> = (1..=end).collect();
        perm.sort_by_key(|&i| !visible[i]);
        for (i, p) in perm.into_iter().enumerate() {
            order[p] = Var::unsafe_from_idx(if i == 0 { 0 } else { (end - i) as u32 });
        }
    }
    order
}

#[cfg(test)]
mod tests;
