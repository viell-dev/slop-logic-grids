//! Areas and totals share the same bounds. A tree of open edges certifies
//! membership. A fence of walls and incompatible targets limits growth.
//! Size counts each member as one. For totals, include every possible
//! negative addition in the lower bound and every positive one in the
//! upper bound, even if they could not all be chosen together.
use crate::encode::Cnf;
use crate::model::Link;
use crate::parts::{Part, Parts, Places};
use crate::propagate::{Number, Step};
use crate::watch::{Stopped, Watch};

pub struct Areas {
    parts: Parts,
    id: usize,
    edges: Vec<Link>,
    targets: Vec<Option<usize>>,
    amounts: Option<Vec<usize>>,
    /// Whether an amount can be below zero.
    signed: bool,
    seen: Seen,
    /// By the first place of a part.
    looks: Vec<Look>,
}

/// What was true at the last check.
struct Seen {
    walls: Vec<i8>,
    targets: Vec<(i64, i64)>,
    amounts: Vec<(i64, i64)>,
    /// The number of the part that every place is in, and how many there are.
    fixed: Vec<usize>,
    count: usize,
    /// The least and the greatest sum of every part.
    sums: Vec<(i64, i64)>,
    /// The places at which something was different from the check before.
    changed: Places,
}

/// The last look at a part.
struct Look {
    /// Nothing followed from it, and nothing that it depended on has changed since.
    quiet: bool,
    /// It depended on these places, with all that touches them.
    on: Places,
}

impl Areas {
    /// Numbers all inputs: first the walls, then the target of every place, and then its amount.
    pub fn inputs(&self, ints: &[Number], mut watch: impl FnMut(i32, usize)) {
        for (k, &(_, _, wall)) in self.edges.iter().enumerate() {
            watch(wall, k);
        }
        let amounts = self.amounts.iter().flatten().copied().map(Some);
        for (k, int) in self.targets.iter().copied().chain(amounts).enumerate() {
            if let Some(&first) = int.and_then(|int| ints[int].bits.first()) {
                watch(first, self.edges.len() + k);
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
        for &(from, to, wall) in &edges {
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
        let places = targets.len();
        let whole = |int: usize| (ints[int].low, ints[int].high());
        let amount = |place: usize| amounts.as_ref().map_or((1, 1), |ints| whole(ints[place]));
        let target = |&int: &Option<usize>| int.map_or((0, 0), whole);
        let look = |_| Look {
            quiet: false,
            on: Places::new(places),
        };
        Ok(Self {
            parts: Parts::new(places, &edges),
            seen: Seen {
                walls: vec![0; edges.len()],
                targets: targets.iter().map(target).collect(),
                amounts: (0..places).map(amount).collect(),
                fixed: vec![],
                count: 0,
                sums: vec![],
                changed: Places::new(places),
            },
            looks: (0..places).map(look).collect(),
            signed: amounts.iter().flatten().any(|&int| ints[int].low < 0),
            id,
            edges,
            targets,
            amounts,
        })
    }
    /// Takes note of what has changed, and wakes the parts that depend on it.
    fn update(&mut self, val: &impl Fn(i32) -> i8, ints: &[Number], inputs: &mut Vec<usize>) {
        let seen = &mut self.seen;
        seen.changed.clear();
        let mut regroup = seen.count == 0;
        let mut add_up = false;
        for input in inputs.drain(..) {
            if let Some(&(from, to, wall)) = self.edges.get(input) {
                let now = val(wall);
                let was = std::mem::replace(&mut seen.walls[input], now);
                if was != now {
                    regroup |= was < 0 || now < 0;
                    seen.changed.insert(from);
                    seen.changed.insert(to);
                }
                continue;
            }
            let (places, k) = (self.targets.len(), input - self.edges.len());
            let place = k % places;
            let (int, seen_range) = match &self.amounts {
                Some(ints) if k >= places => (ints[place], &mut seen.amounts[place]),
                _ => (
                    self.targets[place].expect("this is an input"),
                    &mut seen.targets[place],
                ),
            };
            let now = ints[int].range(val);
            if std::mem::replace(seen_range, now) != now {
                seen.changed.insert(place);
                add_up |= k >= places;
            }
        }
        if regroup {
            (seen.fixed, seen.count) = self.parts.find(val);
        }
        if regroup || add_up {
            let amounts = &seen.amounts;
            let sum = |part: &Part| {
                part.cells.iter().fold((0, 0), |(low, high), &place| {
                    (low + amounts[place].0, high + amounts[place].1)
                })
            };
            seen.sums.clear();
            seen.sums
                .extend(self.parts.list[..seen.count].iter().map(sum));
        }
        for look in &mut self.looks {
            look.quiet &= !look.on.meets(&seen.changed);
        }
    }

    pub fn check(
        &mut self,
        val: &impl Fn(i32) -> i8,
        ints: &[Number],
        yes: i32,
        inputs: &mut Vec<usize>,
        out: &mut Vec<Step>,
        watch: &Watch,
    ) -> Result<(), Stopped> {
        watch.steps((self.targets.len() + self.edges.len()) as u32)?;
        self.update(val, ints, inputs);
        let (seen, looks) = (&self.seen, &mut self.looks);
        let groups = &self.parts.list[..seen.count];
        let step = |p, why| Step {
            rule: self.id,
            p,
            why,
        };
        let size = self.amounts.is_none();
        if size {
            for (&(a, b, w), &is) in self.edges.iter().zip(&seen.walls) {
                if is >= 0 && seen.fixed[a] == seen.fixed[b] {
                    out.push(step(-w, groups[seen.fixed[a]].tree.clone()));
                }
            }
        }
        let state = Components {
            parts: &self.parts,
            targets: &self.targets,
            amounts: self.amounts.as_deref(),
            id: self.id,
            seen,
            ints,
            yes,
            val,
            signed: self.signed,
            watch,
        };
        let mut work = Work::default();
        for (index, g) in groups.iter().enumerate() {
            let look = &mut looks[g.cells[0]];
            if look.quiet {
                continue;
            }
            look.on.clear();
            let Some(target) = state.target(g) else {
                look.quiet = true;
                g.cells.iter().for_each(|&place| look.on.insert(place));
                continue;
            };
            if target.lower > target.upper {
                let mut why = g.tree.clone();
                why.extend([target.low_lit, target.high_lit]);
                out.push(step(0, why));
                return Ok(());
            }
            let before = out.len();
            state.constrain(index, &target, &mut look.on, &mut work, out)?;
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
            look.quiet = out.len() == before;
        }
        Ok(())
    }
}

// One snapshot of the components linked by open edges. Every deduction
// below uses the same trail prefix, even when several share a variable.
struct Components<'a, F> {
    id: usize,
    parts: &'a Parts,
    targets: &'a [Option<usize>],
    amounts: Option<&'a [usize]>,
    seen: &'a Seen,
    ints: &'a [Number],
    yes: i32,
    val: &'a F,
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
    todo: Vec<usize>,
    why_lo: Vec<i32>,
    why_hi: Vec<i32>,
    fence: Vec<i32>,
}
impl<F: Fn(i32) -> i8> Components<'_, F> {
    fn step(&self, p: i32, why: Vec<i32>) -> Step {
        Step {
            rule: self.id,
            p,
            why,
        }
    }
    fn amount(&self, place: usize) -> Option<&Number> {
        self.amounts.map(|ints| &self.ints[ints[place]])
    }
    fn target(&self, part: &Part) -> Option<Target> {
        let (ints, yes) = (self.ints, self.yes);
        let mut lower = i64::MIN;
        let mut upper = i64::MAX;
        let mut low_lit = yes;
        let mut high_lit = yes;
        for &place in &part.cells {
            let Some(i) = self.targets[place] else {
                continue;
            };
            let number = &ints[i];
            let (minimum, maximum) = self.seen.targets[place];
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
        seen: &mut Places,
        work: &mut Work,
        out: &mut Vec<Step>,
    ) -> Result<(), Stopped> {
        let part = &self.parts.list[index];
        self.watch.steps(part.cells.len() as u32)?;
        let Target {
            lower,
            upper,
            low_lit,
            high_lit,
        } = *target;
        let (ints, yes) = (self.ints, self.yes);
        let bounds = |i: usize| self.seen.amounts[i];
        let Work {
            why_lo,
            why_hi,
            fence,
            todo,
        } = work;
        why_lo.clear();
        why_lo.extend_from_slice(&part.tree);
        why_hi.clear();
        why_hi.extend_from_slice(&part.tree);
        for &place in &part.cells {
            if let Some(number) = self.amount(place) {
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
            if let Some(i) = self.targets[place] {
                let number = &ints[i];
                let (minimum, maximum) = self.seen.targets[place];
                if minimum < lo {
                    out.push(self.step(number.ge(lo, yes), why_lo.clone()));
                }
                if maximum > hi {
                    out.push(self.step(-number.ge(hi + 1, yes), why_hi.clone()));
                }
            }
            if let Some(number) = self.amount(place) {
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

        if self.seen.sums[index].1 < lower || self.seen.sums[index].0 > upper {
            self.force_exit(index, target, out);
            if out.last().is_some_and(|s| s.p == 0) {
                return Ok(());
            }
        }
        if !self.signed {
            self.prevent_overflow(index, target, why_lo, seen, out)?;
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
        seen: &mut Places,
        todo: &mut Vec<usize>,
    ) -> Result<(i64, i64), Stopped> {
        let Target {
            lower,
            upper,
            low_lit,
            high_lit,
        } = *target;
        let part = &self.parts.list[index];
        let (ints, yes, val) = (self.ints, self.yes, self.val);
        let (mut lo, mut hi) = self.seen.sums[index];
        fence.extend([low_lit, high_lit]);
        todo.clear();
        todo.extend(&part.cells);
        for &place in todo.iter() {
            seen.insert(place);
        }

        let mut i = 0;
        while i < todo.len() {
            self.watch.step()?;
            if !self.signed && hi >= enough {
                return Ok((lo, i64::MAX));
            }
            let cell = todo[i];
            i += 1;
            for &(neighbor, wall) in &self.parts.adj[cell] {
                if seen.contains(neighbor) {
                    continue;
                }

                if val(wall) > 0 {
                    fence.push(wall);
                    continue;
                }
                seen.insert(neighbor);
                if let Some(t) = self.targets[neighbor] {
                    let number = &ints[t];
                    let (minimum, maximum) = self.seen.targets[neighbor];
                    if minimum > upper {
                        fence.push(number.ge(minimum, yes));
                        continue;
                    }
                    if maximum < lower {
                        fence.push(-number.ge(maximum + 1, yes));
                        continue;
                    }
                }
                let (minimum, maximum) = self.seen.amounts[neighbor];
                lo += minimum.min(0);
                hi += maximum.max(0);
                if let Some(number) = self.amount(neighbor) {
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
        let g = &self.parts.list[index];
        let (yes, val) = (self.yes, self.val);
        let below = self.seen.sums[index].1 < target.lower;
        let mut exit = None;
        for &v in &g.cells {
            for &(u, w) in &self.parts.adj[v] {
                if self.seen.fixed[u] != index && val(w) == 0 {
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
            if let Some(x) = self.amount(v) {
                let (a, b) = self.seen.amounts[v];
                why.push(if below {
                    -x.ge(b + 1, yes)
                } else {
                    x.ge(a, yes)
                });
            }
            for &(u, w) in &self.parts.adj[v] {
                if self.seen.fixed[u] != index && val(w) > 0 {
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
        seen: &mut Places,
        out: &mut Vec<Step>,
    ) -> Result<(), Stopped> {
        let g = &self.parts.list[index];
        for &v in &g.cells {
            for &(u, w) in &self.parts.adj[v] {
                let j = self.seen.fixed[u];
                if (self.val)(w) != 0 || j == index {
                    continue;
                }
                let other = &self.parts.list[j];
                other.cells.iter().for_each(|&place| seen.insert(place));
                if self.seen.sums[index].0 + self.seen.sums[j].0 > target.upper {
                    let mut why = why_lo.to_vec();
                    why.push(target.high_lit);
                    self.watch.steps((why.len() + other.cells.len()) as u32)?;
                    why.extend(&other.tree);
                    for &t in &other.cells {
                        if let Some(x) = self.amount(t) {
                            why.push(x.ge(self.seen.amounts[t].0, self.yes));
                        }
                    }
                    out.push(self.step(w, why));
                }
            }
        }
        Ok(())
    }
}
