//! Areas and totals share the same bounds. A tree of open edges certifies
//! membership. A fence of walls and incompatible targets limits growth.
//! Size counts each member as one. For totals, include every possible
//! negative addition in the lower bound and every positive one in the
//! upper bound, even if they could not all be chosen together.
use crate::encode::Cnf;
use crate::model::Link;
use crate::propagate::{Number, Step};
use crate::watch::{Stopped, Watch};

pub struct Areas {
    parts: Vec<Part>,
    id: usize,
    edges: Vec<Link>,
    adj: Vec<Vec<(usize, i32)>>,
    targets: Vec<Option<usize>>,
    amounts: Option<Vec<usize>>,
}
#[derive(Default)]
struct Part {
    cells: Vec<usize>,
    tree: Vec<i32>,
}
impl Areas {
    pub fn inputs(&self, ints: &[Number], mut watch: impl FnMut(i32)) {
        for &(_, _, wall) in &self.edges {
            watch(wall);
        }
        for &i in self
            .targets
            .iter()
            .flatten()
            .chain(self.amounts.iter().flatten())
        {
            if let Some(&first) = ints[i].bits.first() {
                watch(first);
            }
        }
    }

    pub fn new(
        id: usize,
        edges: Vec<Link>,
        targets: Vec<Option<usize>>,
        amounts: Option<Vec<usize>>,
        ints: &[Number],
        cnf: &mut Cnf,
    ) -> Result<Self, Stopped> {
        let mut adj = vec![vec![]; targets.len()];
        for &(from, to, wall) in &edges {
            adj[from].push((to, wall));
            adj[to].push((from, wall));
            // Two targets in the same area agree at every threshold.
            if let (Some(i), Some(j)) = (targets[from], targets[to]) {
                if i == j {
                    continue;
                }
                let (left, right) = (&ints[i], &ints[j]);
                if left.high() < right.low || right.high() < left.low {
                    cnf.add([wall])?;
                    continue;
                }
                for threshold in left.low.min(right.low) + 1..=left.high().max(right.high()) {
                    let (lhs, rhs) = (left.ge(threshold, cnf.yes), right.ge(threshold, cnf.yes));
                    cnf.add([wall, -lhs, rhs])?;
                    cnf.add([wall, lhs, -rhs])?;
                }
            }
        }
        Ok(Self {
            parts: (0..targets.len()).map(|_| Part::default()).collect(),
            id,
            edges,
            adj,
            targets,
            amounts,
        })
    }
    fn parts(&mut self, val: &impl Fn(i32) -> i8) -> (Vec<usize>, usize) {
        let mut labels = vec![usize::MAX; self.adj.len()];
        let mut count = 0;
        for root in 0..labels.len() {
            if labels[root] != usize::MAX {
                continue;
            }
            labels[root] = count;
            let Part { cells, tree } = &mut self.parts[count];
            cells.clear();
            tree.clear();
            cells.push(root);

            let mut i = 0;
            while i < cells.len() {
                for &(v, w) in &self.adj[cells[i]] {
                    if val(w) < 0 && labels[v] == usize::MAX {
                        labels[v] = count;
                        cells.push(v);
                        tree.push(-w);
                    }
                }
                i += 1;
            }
            count += 1;
        }
        (labels, count)
    }
    pub fn check(
        &mut self,
        val: &impl Fn(i32) -> i8,
        ints: &[Number],
        yes: i32,
        out: &mut Vec<Step>,
        watch: &Watch,
    ) -> Result<(), Stopped> {
        watch.steps((self.adj.len() + self.edges.len()) as u32)?;
        let (fixed, count) = self.parts(val);
        let groups = &self.parts[..count];
        let signed = self.amounts.iter().flatten().any(|&i| ints[i].low < 0);
        let step = |p, why| Step {
            rule: self.id,
            p,
            why,
        };
        let size = self.amounts.is_none();
        if size {
            for &(a, b, w) in &self.edges {
                if fixed[a] == fixed[b] && val(w) >= 0 {
                    out.push(step(-w, groups[fixed[a]].tree.clone()));
                }
            }
        }
        let amounts: Vec<_> = (0..fixed.len())
            .map(|v| self.amount(v, ints).map_or((1, 1), |x| x.range(val)))
            .collect();
        let sums = groups
            .iter()
            .map(|g| {
                g.cells.iter().fold((0, 0), |(lo, hi), &v| {
                    (lo + amounts[v].0, hi + amounts[v].1)
                })
            })
            .collect();
        let state = Components {
            areas: self,
            ints,
            yes,
            val,
            fixed,
            amounts,
            sums,
            signed,
            watch,
        };
        let mut work = Work::default();
        work.seen.resize(state.fixed.len(), false);
        for (index, g) in groups.iter().enumerate() {
            let Some(target) = state.target(g) else {
                continue;
            };
            if target.lower > target.upper {
                let mut why = g.tree.clone();
                why.extend([target.low_lit, target.high_lit]);
                out.push(step(0, why));
                return Ok(());
            }
            state.constrain(index, &target, &mut work, out)?;
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
        }
        Ok(())
    }

    fn amount<'a>(&self, v: usize, ints: &'a [Number]) -> Option<&'a Number> {
        self.amounts.as_ref().map(|xs| &ints[xs[v]])
    }
}

// One snapshot of the components linked by open edges. Every deduction
// below uses the same trail prefix, even when several share a variable.
struct Components<'a, F> {
    areas: &'a Areas,
    ints: &'a [Number],
    yes: i32,
    val: &'a F,
    fixed: Vec<usize>,
    amounts: Vec<(i64, i64)>,
    sums: Vec<(i64, i64)>,
    signed: bool,
    watch: &'a Watch<'a>,
}
struct Target {
    lower: i64,
    upper: i64,
    low_lit: i32,
    high_lit: i32,
}
#[derive(Default)]
struct Work {
    seen: Vec<bool>,
    todo: Vec<usize>,
    why_lo: Vec<i32>,
    why_hi: Vec<i32>,
    fence: Vec<i32>,
}
impl<F: Fn(i32) -> i8> Components<'_, F> {
    fn step(&self, p: i32, why: Vec<i32>) -> Step {
        Step {
            rule: self.areas.id,
            p,
            why,
        }
    }
    fn target(&self, part: &Part) -> Option<Target> {
        let (ints, yes, val) = (self.ints, self.yes, self.val);
        let mut lower = i64::MIN;
        let mut upper = i64::MAX;
        let mut low_lit = yes;
        let mut high_lit = yes;
        for &place in &part.cells {
            let Some(i) = self.areas.targets[place] else {
                continue;
            };
            let number = &ints[i];
            let (minimum, maximum) = number.range(val);
            if minimum > lower {
                lower = minimum;
                low_lit = number.ge(minimum, yes);
            }
            if maximum < upper {
                upper = maximum;
                high_lit = -number.ge(maximum + 1, yes);
            }
        }

        (lower != i64::MIN).then_some(Target {
            lower,
            upper,
            low_lit,
            high_lit,
        })
    }

    fn constrain(
        &self,
        index: usize,
        target: &Target,
        work: &mut Work,
        out: &mut Vec<Step>,
    ) -> Result<(), Stopped> {
        let part = &self.areas.parts[index];
        self.watch.steps(part.cells.len() as u32)?;
        let Target {
            lower,
            upper,
            low_lit,
            high_lit,
        } = *target;
        let (ints, yes, val) = (self.ints, self.yes, self.val);
        let bounds = |i: usize| self.amounts[i];
        let amount = |place| self.areas.amount(place, ints);
        let Work {
            why_lo,
            why_hi,
            fence,
            seen,
            todo,
        } = work;
        why_lo.clear();
        why_lo.extend_from_slice(&part.tree);
        why_hi.clear();
        why_hi.extend_from_slice(&part.tree);
        for &place in &part.cells {
            if let Some(number) = amount(place) {
                let (minimum, maximum) = bounds(place);
                if minimum > number.low {
                    why_lo.push(number.ge(minimum, yes));
                }
                if maximum < number.high() {
                    why_hi.push(-number.ge(maximum + 1, yes));
                }
            }
        }
        fence.clear();
        let delta = part
            .cells
            .iter()
            .map(|&place| bounds(place).1 - bounds(place).0)
            .max()
            .unwrap();
        let (lo, hi) = self.flood(index, target, upper.max(lower + delta), fence, seen, todo)?;
        if self.signed {
            why_lo.extend_from_slice(fence);
        }
        why_hi.extend_from_slice(fence);
        for &place in &part.cells {
            if let Some(i) = self.areas.targets[place] {
                let number = &ints[i];
                let (minimum, maximum) = number.range(val);
                if minimum < lo {
                    out.push(self.step(number.ge(lo, yes), why_lo.clone()));
                }
                if maximum > hi {
                    out.push(self.step(-number.ge(hi + 1, yes), why_hi.clone()));
                }
            }
            if let Some(number) = amount(place) {
                let (minimum, maximum) = bounds(place);
                if minimum + upper - lo < maximum {
                    let mut why = why_lo.clone();
                    why.push(high_lit);
                    out.push(self.step(-number.ge(minimum + upper - lo + 1, yes), why));
                }
                if hi != i64::MAX && maximum + lower - hi > minimum {
                    let mut why = why_hi.clone();
                    why.push(low_lit);
                    out.push(self.step(number.ge(maximum + lower - hi, yes), why));
                }
            }
        }

        if self.sums[index].1 < lower || self.sums[index].0 > upper {
            self.force_exit(index, target, out);
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
        }
        if !self.signed {
            self.prevent_overflow(index, target, why_lo, out)?;
        }
        Ok(())
    }

    // Flood through unfixed walls. A cell whose target cannot
    // match ours is a barrier, even if its own walls are undecided. Once
    // the upper bound can neither reduce a target nor raise a member's
    // amount, positive additions need no more work.
    fn flood(
        &self,
        index: usize,
        target: &Target,
        enough: i64,
        fence: &mut Vec<i32>,
        seen: &mut [bool],
        todo: &mut Vec<usize>,
    ) -> Result<(i64, i64), Stopped> {
        let Target {
            lower,
            upper,
            low_lit,
            high_lit,
        } = *target;
        let part = &self.areas.parts[index];
        let (ints, yes, val) = (self.ints, self.yes, self.val);
        let amount = |place| self.areas.amount(place, ints);
        let (mut lo, mut hi) = self.sums[index];
        fence.extend([low_lit, high_lit]);
        seen.fill(false);
        todo.clear();
        todo.extend(&part.cells);
        for &place in todo.iter() {
            seen[place] = true;
        }

        let mut i = 0;
        while i < todo.len() {
            self.watch.step()?;
            if !self.signed && hi >= enough {
                return Ok((lo, i64::MAX));
            }
            let cell = todo[i];
            i += 1;
            for &(neighbor, wall) in &self.areas.adj[cell] {
                if seen[neighbor] {
                    continue;
                }

                if val(wall) > 0 {
                    fence.push(wall);
                    continue;
                }
                seen[neighbor] = true;
                if let Some(t) = self.areas.targets[neighbor] {
                    let number = &ints[t];
                    let (minimum, maximum) = number.range(val);
                    if minimum > upper {
                        fence.push(number.ge(minimum, yes));
                        continue;
                    }
                    if maximum < lower {
                        fence.push(-number.ge(maximum + 1, yes));
                        continue;
                    }
                }
                let (minimum, maximum) = self.amounts[neighbor];
                lo += minimum.min(0);
                hi += maximum.max(0);
                if let Some(number) = amount(neighbor) {
                    if number.low < 0 && minimum > number.low {
                        fence.push(number.ge(minimum, yes));
                    }
                    if number.high() > 0 && maximum < number.high() {
                        fence.push(-number.ge(maximum + 1, yes));
                    }
                }
                todo.push(neighbor);
            }
        }
        Ok((lo, hi))
    }
    // A component outside the target interval needs at least one open exit.
    // Cite every closed exit and the offending bound to force its last one.
    fn force_exit(&self, index: usize, target: &Target, out: &mut Vec<Step>) {
        let g = &self.areas.parts[index];
        let (yes, val) = (self.yes, self.val);
        let below = self.sums[index].1 < target.lower;
        let mut exit = None;
        for &v in &g.cells {
            for &(u, w) in &self.areas.adj[v] {
                if self.fixed[u] != index && val(w) == 0 {
                    if exit.is_some() {
                        return;
                    }
                    exit = Some(w);
                }
            }
        }
        let mut why = g.tree.clone();
        why.push(if below {
            target.low_lit
        } else {
            target.high_lit
        });
        for &v in &g.cells {
            if let Some(x) = self.areas.amount(v, self.ints) {
                let (a, b) = self.amounts[v];
                why.push(if below {
                    -x.ge(b + 1, yes)
                } else {
                    x.ge(a, yes)
                });
            }
            for &(u, w) in &self.areas.adj[v] {
                if self.fixed[u] != index && val(w) > 0 {
                    why.push(w);
                }
            }
        }
        out.push(self.step(-exit.unwrap_or(0), why));
    }

    // With nonnegative amounts, both trees and their minimum amounts
    // prove the merged component would already exceed the target.
    fn prevent_overflow(
        &self,
        index: usize,
        target: &Target,
        why_lo: &[i32],
        out: &mut Vec<Step>,
    ) -> Result<(), Stopped> {
        let g = &self.areas.parts[index];
        for &v in &g.cells {
            for &(u, w) in &self.areas.adj[v] {
                let j = self.fixed[u];
                if (self.val)(w) == 0
                    && j != index
                    && self.sums[index].0 + self.sums[j].0 > target.upper
                {
                    let mut why = why_lo.to_vec();
                    why.push(target.high_lit);
                    let other = &self.areas.parts[j];
                    self.watch.steps((why.len() + other.cells.len()) as u32)?;
                    why.extend(&other.tree);
                    for &t in &other.cells {
                        if let Some(x) = self.areas.amount(t, self.ints) {
                            why.push(x.ge(self.amounts[t].0, self.yes));
                        }
                    }
                    out.push(self.step(w, why));
                }
            }
        }
        Ok(())
    }
}
