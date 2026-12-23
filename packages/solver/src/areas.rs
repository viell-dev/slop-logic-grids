//! Areas and totals share the same bounds. A tree of open edges certifies
//! membership. A fence of walls and incompatible targets limits growth.
//! Size counts each member as one. For totals, include every possible
//! negative addition in the lower bound and every positive one in the
//! upper bound, even if they could not all be chosen together.
use crate::encode::Cnf;
use crate::graph::{Number, Read, Step};
type Edge = (usize, usize, i32);
pub struct Areas {
    parts: Vec<Part>,
    id: usize,
    edges: Vec<Edge>,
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
    pub fn new(
        id: usize,
        edges: Vec<Edge>,
        targets: Vec<Option<usize>>,
        amounts: Option<Vec<usize>>,
        ints: &[Number],
        c: &mut Cnf,
    ) -> Self {
        let mut adj = vec![vec![]; targets.len()];
        for &(a, b, w) in &edges {
            adj[a].push((b, w));
            adj[b].push((a, w));
            // Two targets in the same area agree at every threshold.
            if let (Some(i), Some(j)) = (targets[a], targets[b]) {
                if i == j {
                    continue;
                }
                let (x, y) = (&ints[i], &ints[j]);
                if x.high() < y.low || y.high() < x.low {
                    c.add([w]);
                    continue;
                }
                for k in x.low.min(y.low) + 1..=x.high().max(y.high()) {
                    let (p, q) = (x.ge(k, c.yes), y.ge(k, c.yes));
                    c.add([w, -p, q]);
                    c.add([w, p, -q]);
                }
            }
        }
        Self {
            parts: (0..targets.len()).map(|_| Part::default()).collect(),
            id,
            edges,
            adj,
            targets,
            amounts,
        }
    }
    fn parts(&mut self, val: &Read) -> (Vec<usize>, usize) {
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
    pub fn check(&mut self, val: &Read, ints: &[Number], yes: i32, out: &mut Vec<Step>) {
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
        let amount = |v: usize| self.amounts.as_ref().map(|xs| &ints[xs[v]]);
        let amounts: Vec<_> = (0..fixed.len())
            .map(|v| amount(v).map_or((1, 1), |x| x.range(val)))
            .collect();
        let bounds = |v: usize| amounts[v];

        let mut seen = vec![false; fixed.len()];
        let mut todo: Vec<usize> = vec![];
        let mut why_lo = vec![];
        let mut why_hi = vec![];
        let mut fence = vec![];
        let mut sums = Vec::with_capacity(count);
        for g in groups {
            let mut lo = 0;
            let mut hi = 0;
            for &v in &g.cells {
                let (a, b) = bounds(v);
                lo += a;
                hi += b;
            }
            sums.push((lo, hi));
        }
        for (index, g) in groups.iter().enumerate() {
            crate::tick(index);
            let mut lower = i64::MIN;
            let mut upper = i64::MAX;
            let mut low_lit = yes;
            let mut high_lit = yes;
            for &v in &g.cells {
                let Some(i) = self.targets[v] else { continue };
                let x = &ints[i];
                let (a, b) = x.range(val);
                if a > lower {
                    lower = a;
                    low_lit = x.ge(a, yes);
                }
                if b < upper {
                    upper = b;
                    high_lit = -x.ge(b + 1, yes);
                }
            }
            if lower == i64::MIN {
                continue;
            }
            if lower > upper {
                let mut why = g.tree.clone();
                why.extend([low_lit, high_lit]);
                out.push(step(0, why));
                return;
            }

            why_lo.clear();
            why_lo.extend_from_slice(&g.tree);
            why_hi.clear();
            why_hi.extend_from_slice(&g.tree);
            for &v in &g.cells {
                if let Some(x) = amount(v) {
                    let (a, b) = bounds(v);
                    if a > x.low {
                        why_lo.push(x.ge(a, yes));
                    }
                    if b < x.high() {
                        why_hi.push(-x.ge(b + 1, yes));
                    }
                }
            }
            // Flood through unfixed walls. A cell whose target cannot
            // match ours is a barrier, even if its own walls are undecided.
            // Once the upper bound can neither reduce a target nor
            // raise a member's amount, positive additions need no more work.
            let mut flood = |enough: i64, fence: &mut Vec<i32>| {
                let (mut lo, mut hi) = sums[index];
                fence.extend([low_lit, high_lit]);
                seen.fill(false);
                todo.clear();
                todo.extend(&g.cells);
                for &v in &todo {
                    seen[v] = true;
                }

                let mut i = 0;
                while i < todo.len() {
                    crate::tick(i);
                    if !signed && hi >= enough {
                        return (lo, i64::MAX);
                    }
                    let v = todo[i];
                    i += 1;
                    for &(u, w) in &self.adj[v] {
                        if seen[u] {
                            continue;
                        }

                        if val(w) > 0 {
                            fence.push(w);
                            continue;
                        }
                        seen[u] = true;
                        if let Some(t) = self.targets[u] {
                            let x = &ints[t];
                            let (a, b) = x.range(val);
                            if a > upper {
                                fence.push(x.ge(a, yes));
                                continue;
                            }
                            if b < lower {
                                fence.push(-x.ge(b + 1, yes));
                                continue;
                            }
                        }
                        let (a, b) = bounds(u);
                        lo += a.min(0);
                        hi += b.max(0);
                        if let Some(x) = amount(u) {
                            if x.low < 0 && a > x.low {
                                fence.push(x.ge(a, yes));
                            }
                            if x.high() > 0 && b < x.high() {
                                fence.push(-x.ge(b + 1, yes));
                            }
                        }
                        todo.push(u);
                    }
                }
                (lo, hi)
            };
            fence.clear();
            let delta = g
                .cells
                .iter()
                .map(|&v| bounds(v).1 - bounds(v).0)
                .max()
                .unwrap();
            let (lo, hi) = flood(upper.max(lower + delta), &mut fence);
            if signed {
                why_lo.extend(&fence);
            }
            why_hi.extend_from_slice(&fence);
            for &v in &g.cells {
                if let Some(i) = self.targets[v] {
                    let x = &ints[i];
                    let (a, b) = x.range(val);
                    if a < lo {
                        out.push(step(x.ge(lo, yes), why_lo.clone()));
                    }
                    if b > hi {
                        out.push(step(-x.ge(hi + 1, yes), why_hi.clone()));
                    }
                }
                if let Some(x) = amount(v) {
                    let (a, b) = x.range(val);
                    if a + upper - lo < b {
                        let mut why = why_lo.clone();
                        why.push(high_lit);
                        out.push(step(-x.ge(a + upper - lo + 1, yes), why));
                    }
                    if hi != i64::MAX && b + lower - hi > a {
                        let mut why = why_hi.clone();
                        why.push(low_lit);
                        out.push(step(x.ge(b + lower - hi, yes), why));
                    }
                }
            }
            // If the present sum cannot suffice, at least one exit must open.
            if sums[index].1 < lower || sums[index].0 > upper {
                let mut exit = None;
                let mut several = false;
                for &v in &g.cells {
                    for &(u, w) in &self.adj[v] {
                        if fixed[u] != index && val(w) == 0 {
                            several |= exit.is_some();
                            exit = Some(w);
                        }
                    }
                }
                if !several {
                    let mut why = g.tree.clone();
                    let below = sums[index].1 < lower;
                    why.push(if below { low_lit } else { high_lit });
                    for &v in &g.cells {
                        if let Some(x) = amount(v) {
                            let (a, b) = bounds(v);
                            why.push(if below {
                                -x.ge(b + 1, yes)
                            } else {
                                x.ge(a, yes)
                            });
                        }
                        for &(u, w) in &self.adj[v] {
                            if fixed[u] != index && val(w) > 0 {
                                why.push(w);
                            }
                        }
                    }
                    out.push(step(-exit.unwrap_or(0), why));
                    if exit.is_none() {
                        return;
                    }
                }
            }
            // Joining another settled group can exceed a size or a positive sum.
            if !signed {
                for &v in &g.cells {
                    for &(u, w) in &self.adj[v] {
                        let j = fixed[u];
                        if val(w) == 0 && j != index && lo + sums[j].0 > upper {
                            let mut why = why_lo.clone();
                            why.push(high_lit);
                            why.extend(&groups[j].tree);
                            for &t in &groups[j].cells {
                                if let Some(x) = amount(t) {
                                    why.push(x.ge(x.range(val).0, yes));
                                }
                            }
                            out.push(step(w, why));
                        }
                    }
                }
            }
        }
    }
}
