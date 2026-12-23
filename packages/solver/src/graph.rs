//! Connectivity is checked on the vertices still possible. A cut of
//! false vertices certifies that a second component cannot be selected.
//! Removing a mandatory bridge gives the same certificate for forcing it.
//! Loops use this test on the line graph (one vertex per link). Clauses
//! require at least one link and degree zero or two at every point.
use crate::{encode::Cnf, propagate::Step};

pub struct Connected {
    id: usize,
    pub literals: Vec<i32>,
    adj: Vec<Vec<usize>>,
}
impl Connected {
    pub fn new(id: usize, x: Vec<i32>, edges: impl Iterator<Item = (usize, usize)>) -> Self {
        let mut adj = vec![vec![]; x.len()];
        for (i, (a, b)) in edges.enumerate() {
            crate::tick(i);
            adj[a].push(b);
            adj[b].push(a);
        }
        Self {
            id,
            literals: x,
            adj,
        }
    }
    pub fn cycle(id: usize, n: usize, links: &[(usize, usize, i32)], c: &mut Cnf) -> Self {
        // Degree-zero points contribute nothing, even on a sparse graph.
        let mut touch = std::collections::BTreeMap::<usize, Vec<usize>>::new();
        let mut x = vec![];
        for (i, &(a, b, p)) in links.iter().enumerate() {
            debug_assert!(a < n && b < n);
            touch.entry(a).or_default().push(i);
            touch.entry(b).or_default().push(i);
            x.push(p);
        }
        c.add(x.clone());
        let mut edges = vec![];
        for (index, at) in touch.into_values().enumerate() {
            crate::tick(index);
            let ps: Vec<_> = at.iter().map(|&i| x[i]).collect();
            for (k, &i) in at.iter().enumerate() {
                let mut other = ps.clone();
                other[k] = -x[i];
                c.add(other);
                for &j in &at[..k] {
                    crate::tick(edges.len());
                    edges.push((i, j));
                }
            }
            if ps.len() > 2 {
                c.count(&ps, "<=", 2, 0);
            }
        }
        Self::new(id, x, edges.into_iter())
    }

    pub fn matches(&self, ps: impl ExactSizeIterator<Item = i32>) -> bool {
        ps.len() == self.literals.len() && ps.eq(self.literals.iter().copied())
    }
    // A connected set of at most k members cannot span k edges.
    // At distance k-1 at least one shortest-path predecessor must be live.
    pub fn limit(&self, k: usize, exact: bool, c: &mut Cnf) {
        // With at least two selected vertices, none can be isolated.
        if exact && k > 1 {
            for (i, &p) in self.literals.iter().enumerate() {
                let mut ps = vec![-p];
                ps.extend(self.adj[i].iter().map(|&j| self.literals[j]));
                c.add(ps);
            }
        }
        if self.literals.len() > 512 {
            return;
        }
        for (root, &p) in self.literals.iter().enumerate() {
            crate::poll();
            let mut dist = vec![usize::MAX; self.literals.len()];
            let mut queue = vec![root];
            dist[root] = 0;
            let mut i = 0;
            while i < queue.len() {
                let u = queue[i];
                i += 1;
                for &v in &self.adj[u] {
                    if dist[v] == usize::MAX {
                        dist[v] = dist[u] + 1;
                        queue.push(v);
                    }
                }
            }
            for (v, &q) in self.literals.iter().enumerate() {
                if v < root && dist[v] >= k {
                    c.add([-p, -q]);
                }
                if v != root && dist[v] == k - 1 {
                    let mut clause = vec![-p, -q];
                    clause.extend(
                        self.adj[v]
                            .iter()
                            .filter(|&&u| dist[u] < dist[v])
                            .map(|&u| self.literals[u]),
                    );
                    c.add(clause);
                }
            }
        }
    }

    // On any face the two colours cannot alternate four times. Otherwise
    // disjoint paths joining the two pairs would have to cross.
    pub fn planar_pair(&self, g: &Self, c: &mut Cnf) {
        if self.adj != g.adj
            || !self
                .literals
                .iter()
                .zip(&g.literals)
                .all(|(&a, &b)| a == -b)
        {
            return;
        }
        let Some(faces) = crate::faces::faces(&self.adj) else {
            return;
        };
        for face in faces {
            let x: Vec<_> = face.iter().map(|&i| self.literals[i]).collect();
            if x.len() < 4 {
                continue;
            }
            if let [a, b, d, e] = x[..] {
                c.add([a, -b, d, -e]);
                c.add([-a, b, -d, e]);
            } else {
                let rises: Vec<_> = (0..x.len())
                    .map(|i| c.mux(x[i], x[(i + 1) % x.len()], -c.yes))
                    .collect();
                c.count(&rises, "<=", 1, 0);
            }
        }
    }
    pub fn check(&self, val: &impl Fn(i32) -> i8, out: &mut Vec<Step>) {
        let Some(root) = self.literals.iter().position(|&x| val(x) > 0) else {
            return;
        };
        let mut d = Walk {
            g: self,
            values: self.literals.iter().map(|&x| val(x)).collect(),
            seen: vec![0; self.literals.len()],

            bridges: vec![],
        };
        d.visit(root);
        let mut outside = vec![];
        for (i, &v) in d.values.iter().enumerate() {
            if d.seen[i] > 0 || v < 0 {
                continue;
            }
            if v > 0 {
                let mut why = d.cut(i, root, None);
                why.extend([self.literals[i], self.literals[root]]);
                out.push(Step {
                    rule: self.id,
                    p: 0,
                    why,
                });
                return;
            }
            outside.push(i);
        }
        if !outside.is_empty() {
            let mut why = d.boundary(root, None);
            why.push(self.literals[root]);
            for i in outside {
                crate::tick(out.len());
                out.push(Step {
                    rule: self.id,
                    p: -self.literals[i],
                    why: why.clone(),
                });
            }
        }
        for &(bridge, target) in &d.bridges {
            crate::poll();
            let mut why = d.cut(target, root, Some(bridge));
            why.extend([self.literals[root], self.literals[target]]);
            out.push(Step {
                rule: self.id,
                p: self.literals[bridge],
                why,
            });
        }
    }
}

struct Walk<'a> {
    g: &'a Connected,
    values: Vec<i8>,
    seen: Vec<usize>,

    bridges: Vec<(usize, usize)>,
}
impl Walk<'_> {
    // DFS low-link number and a witness in the subtree. The root is
    // already true, so a separating child needs just one true descendant.
    fn visit(&mut self, root: usize) {
        // Use an explicit stack. Even a path can exceed the Wasm call stack.
        struct Visit {
            vertex: usize,
            next: usize,
            low: usize,
            witness: Option<usize>,
        }
        let mut clock = 1;
        self.seen[root] = clock;
        let mut stack = vec![Visit {
            vertex: root,
            next: 0,
            low: clock,
            witness: Some(root),
        }];
        while let Some(node) = stack.last_mut() {
            let u = node.vertex;
            if let Some(&v) = self.g.adj[u].get(node.next) {
                crate::tick(node.next);
                node.next += 1;
                if self.values[v] < 0 {
                    continue;
                }
                if self.seen[v] != 0 {
                    node.low = node.low.min(self.seen[v]);
                } else {
                    clock += 1;
                    crate::tick(clock);
                    self.seen[v] = clock;
                    stack.push(Visit {
                        vertex: v,
                        next: 0,
                        low: clock,
                        witness: (self.values[v] > 0).then_some(v),
                    });
                }
            } else {
                let child = stack.pop().unwrap();
                if let Some(parent) = stack.last_mut() {
                    let p = parent.vertex;
                    parent.low = parent.low.min(child.low);
                    if let Some(t) = child.witness {
                        parent.witness = Some(t);
                        if self.values[p] == 0 && child.low >= self.seen[p] {
                            self.bridges.push((p, t));
                        }
                    }
                }
            }
        }
    }
    // With the bridge removed, one closed boundary suffices as the cut.
    fn cut(&self, a: usize, b: usize, omit: Option<usize>) -> Vec<i32> {
        let left = self.boundary(a, omit);
        let right = self.boundary(b, omit);
        if left.len() <= right.len() {
            left
        } else {
            right
        }
    }
    fn boundary(&self, start: usize, omit: Option<usize>) -> Vec<i32> {
        let mut seen = vec![false; self.values.len()];
        let mut stack = vec![start];
        seen[start] = true;
        let mut cut = vec![];
        while let Some(u) = stack.pop() {
            for (j, &v) in self.g.adj[u].iter().enumerate() {
                crate::tick(j);
                if seen[v] || Some(v) == omit {
                    continue;
                }
                seen[v] = true;
                if self.values[v] < 0 {
                    cut.push(-self.g.literals[v]);
                } else {
                    stack.push(v);
                }
            }
        }
        cut
    }
}
