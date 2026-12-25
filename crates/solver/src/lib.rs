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
mod clash;
mod each;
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

pub use clash::{Clash, clash};
pub use each::{Heard, solve_each};
pub use model::{Comparison, Condition, Integer, Invalid, Link, Literal, Model, Op, Other, Spot};

use batsat::{Callbacks, Lit, Solver, SolverInterface, SolverOpts, Theory, TheoryArg, Var, lbool};
use propagate::{Rules, Step};
use std::collections::HashSet;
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

/// The same, for an answer in which at least one of these literals holds. It looks into one after the
/// other. A question about many places falls apart like that, and what the search learns at one of
/// them helps with the next.
///
/// # Errors
/// When the model names something that it doesn't have.
///
/// # Panics
/// When one of the literals is of something that the model doesn't have.
pub fn solve_any(
    model: &Model,
    any_of: &[Literal],
    stop: &dyn Fn() -> bool,
) -> Result<Outcome, Invalid> {
    model.check()?;
    assert!(
        any_of.iter().all(|p| (1..=model.bools).contains(&p.abs())),
        "a question about something that the model doesn't have"
    );
    let watch = Watch::new(stop, STEPS);
    let look = || -> Result<Option<Answer>, Stopped> {
        let mut search = Search::new(model, &watch)?;
        for &one in any_of {
            if search.ask(&[one])? {
                return Ok(Some(search.answer()));
            }
            search.rule_out(&[one]);
        }
        Ok(None)
    };
    let found = look();
    Ok(Outcome {
        stopped: found.is_err(),
        answers: found.into_iter().flatten().collect(),
    })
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
impl Adapter<'_> {
    fn lit(&self, x: i32) -> Lit {
        Lit::new(self.order[x.unsigned_abs() as usize], x > 0)
    }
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
    let mut search = Search::new(model, watch)?;
    for attempt in 1..=most {
        if !search.ask(&[])? {
            break;
        }
        found(search.answer());
        if attempt < most {
            search.block();
        }
    }
    Ok(())
}

/// A model that the solver is asked about several times. It keeps what it has learned.
struct Search<'a> {
    model: &'a Model,
    sat: Solver<Stopper<'a>>,
    theory: Adapter<'a>,
}

impl<'a> Search<'a> {
    fn new(model: &'a Model, watch: &'a Watch<'a>) -> Result<Self, Stopped> {
        let (cnf, rules) = encode::compile(model, watch)?;
        let mut sat = Solver::new(SolverOpts::default(), Stopper(watch));
        for i in 1..=cnf.n {
            watch.step()?;
            sat.new_var(lbool::UNDEF, i <= cnf.decisions);
        }
        let order = order(model, cnf.n, cnf.decisions);
        let theory = Adapter {
            schedule: schedule::Schedule::new(&rules, &order),
            order,
            reasons: vec![vec![]; cnf.n as usize],
            rules,
            steps: vec![],
            watch,
        };
        let mut buf = Vec::new();
        for c in cnf.clauses {
            watch.steps(c.len() as u32)?;
            buf.clear();
            buf.extend(c.into_iter().map(|x| theory.lit(x)));
            if !sat.add_clause_reuse(&mut buf) {
                break;
            }
        }
        Ok(Self { model, sat, theory })
    }

    /// Whether there is an answer in which all of these literals hold. If there is none, [`Search::why`]
    /// says which of them are to blame.
    fn ask(&mut self, literals: &[Literal]) -> Result<bool, Stopped> {
        let assumed: Vec<_> = literals.iter().map(|&p| self.theory.lit(p)).collect();
        self.assume(&assumed)
    }
    fn assume(&mut self, assumed: &[Lit]) -> Result<bool, Stopped> {
        self.theory.schedule.reset();
        let found = self.sat.solve_limited_th(&mut self.theory, assumed);
        self.theory.watch.check()?;
        assert_ne!(found, lbool::UNDEF);
        Ok(found == lbool::TRUE)
    }

    /// Whether there is an answer in which at least one of these holds.
    fn ask_any(&mut self, any_of: &[Lit]) -> Result<bool, Stopped> {
        // The clause counts for this question only.
        let now = self.helper();
        let mut clause = any_of.to_vec();
        clause.push(!now);
        self.sat.add_clause_reuse(&mut clause);
        let found = self.assume(&[now])?;
        self.sat.add_clause_reuse(&mut vec![!now]);
        Ok(found)
    }
    /// Something that can only hold when all of these do.
    fn all_of(&mut self, literals: &[Literal]) -> Lit {
        if let &[one] = literals {
            return self.theory.lit(one);
        }
        let helper = self.helper();
        for &p in literals {
            let p = self.theory.lit(p);
            self.sat.add_clause_reuse(&mut vec![!helper, p]);
        }
        helper
    }
    /// One more thing that can hold or not. No condition of the model is about it.
    fn helper(&mut self) -> Lit {
        self.theory.schedule.add();
        self.theory.reasons.push(vec![]);
        Lit::new(self.sat.new_var(lbool::UNDEF, true), true)
    }

    /// Some of the literals from the last question that can't all hold together.
    fn why(&self, literals: &[Literal]) -> Vec<Literal> {
        let blamed = self.sat.unsat_core();
        let blamed: HashSet<_> = blamed.iter().map(Lit::var).collect();
        let is_blamed = |&&p: &&Literal| blamed.contains(&self.theory.lit(p).var());
        literals.iter().filter(is_blamed).copied().collect()
    }

    /// Whether a literal holds in the answer that was just found.
    fn on(&self, literal: Literal) -> bool {
        self.sat.value_lit(self.theory.lit(literal)) == lbool::TRUE
    }
    fn answer(&self) -> Answer {
        let ints = self.theory.rules.ints.iter();
        Answer {
            bools: (1..=self.model.bools).map(|p| self.on(p)).collect(),
            ints: ints
                .map(|i| (i.low + i.bits.partition_point(|&b| self.on(b)) as i64) as i32)
                .collect(),
        }
    }
    /// Takes down that there is no answer in which all of these hold.
    fn rule_out(&mut self, literals: &[Literal]) {
        let mut clause = literals.iter().map(|&p| self.theory.lit(-p)).collect();
        self.sat.add_clause_reuse(&mut clause);
    }
    /// Rules out all answers that show the same as the one that was just found.
    fn block(&mut self) {
        let show = self.model.show.iter();
        let other = show.map(|&p| self.theory.lit(if self.on(p) { -p } else { p }));
        let mut clause = other.collect();
        self.sat.add_clause_reuse(&mut clause);
    }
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
