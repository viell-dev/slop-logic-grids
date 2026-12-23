mod areas;
mod encode;
mod faces;
mod graph;
mod linear;
use batsat::{BasicSolver, Lit, SolverInterface, Theory, TheoryArg, Var, lbool};
use graph::{Rules, Step};
use serde_json::{Value, json};

struct Adapter {
    order: Vec<Var>,
    levels: usize,
    reasons: Vec<Vec<Lit>>,
    rules: Rules,
    steps: Vec<Step>,
}
impl Theory for Adapter {
    fn n_levels(&self) -> usize {
        self.levels
    }
    fn create_level(&mut self) {
        self.levels += 1;
    }
    fn pop_levels(&mut self, n: usize) {
        self.levels -= n;
    }
    fn explain_propagation(&mut self, p: Lit) -> &[Lit] {
        &self.reasons[p.var().idx() as usize]
    }
    fn final_check(&mut self, a: &mut TheoryArg) {
        self.partial_check(a)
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
        self.rules.check(&val, &mut self.steps);
        for Step {
            rule: _,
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
                why.push(self.rules.yes)
            }
            let clause: Vec<_> = why.into_iter().map(|x| lit(-x)).collect();
            a.raise_conflict(&clause, false);
            break;
        }
    }
}
pub fn solve(model: &Value, mut answer: impl FnMut(Value)) {
    let n = model["bools"].as_i64().unwrap() as i32;
    let (cnf, rules) = encode::compile(model, n);
    let mut sat = BasicSolver::default();
    sat.cb_mut().set_stop(|| {
        poll();
        false
    });
    for i in 1..=cnf.n {
        sat.new_var(lbool::UNDEF, i <= cnf.decisions);
    }
    let mut order: Vec<_> = (0..=cnf.n)
        .map(|i| Var::unsafe_from_idx((i.max(1) - 1) as u32))
        .collect();
    // BatSat breaks initial activity ties with the heap root and then
    // the last item. Try visible choices before guessing the helpers
    // and number thresholds used by conditional sums.
    if model["rules"]
        .as_array()
        .unwrap()
        .iter()
        .any(|r| r[0] == "sum" && r[5] != 0)
    {
        let end = cnf.decisions as usize;
        let mut visible = vec![false; end + 1];
        for p in model["show"].as_array().unwrap() {
            visible[p.as_u64().unwrap() as usize] = true;
        }
        let mut perm: Vec<_> = (1..=end).collect();
        perm.sort_by_key(|&i| !visible[i]);
        for (i, p) in perm.into_iter().enumerate() {
            order[p] = Var::unsafe_from_idx(if i == 0 { 0 } else { (end - i) as u32 });
        }
    }
    let lit = |x: i32| Lit::new(order[x.unsigned_abs() as usize], x > 0);
    let mut buf = Vec::new();
    for c in cnf.clauses {
        buf.clear();
        buf.extend(c.into_iter().map(lit));
        if !sat.add_clause_reuse(&mut buf) {
            break;
        }
    }
    let mut th = Adapter {
        order: order.clone(),
        levels: 0,
        reasons: vec![vec![]; cnf.n as usize],
        rules,
        steps: vec![],
    };
    for attempt in 0..2 {
        let res = sat.solve_limited_th(&mut th, &[]);

        if res == lbool::FALSE {
            break;
        }
        assert_eq!(res, lbool::TRUE);
        let on = |x: i32| sat.value_lit(lit(x)) == lbool::TRUE;
        let bools: String = (1..=n).map(|p| if on(p) { '1' } else { '0' }).collect();
        let ints: Vec<_> = th
            .rules
            .ints
            .iter()
            .map(|i| i.low + i.bits.iter().filter(|&&b| on(b)).count() as i64)
            .collect();
        answer(json!({"bools":bools,"ints":ints}));
        if attempt == 0 {
            let mut block = model["show"]
                .as_array()
                .unwrap()
                .iter()
                .map(|x| {
                    let p = x.as_i64().unwrap() as i32;
                    lit(if on(p) { -p } else { p })
                })
                .collect();
            sat.add_clause_reuse(&mut block);
        }
    }
}

#[cfg(target_arch = "wasm32")]
mod wasm;
#[inline]
fn poll() {
    #[cfg(target_arch = "wasm32")]
    wasm::poll();
}
