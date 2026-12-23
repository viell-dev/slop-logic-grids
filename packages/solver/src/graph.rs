use crate::{areas::Areas, encode::Cnf};

// Signed, one-based literals. A step says the conjunction of why implies p
// (zero denotes a conflict). The callback returns -1, 0, 1 for false, open, true.
pub type Read<'a> = dyn Fn(i32) -> i8 + 'a;
pub struct Step {
    pub rule: usize,
    pub p: i32,
    pub why: Vec<i32>,
}
pub struct Number {
    pub low: i64,
    pub bits: Vec<i32>,
}
impl Number {
    pub fn high(&self) -> i64 {
        self.low + self.bits.len() as i64
    }
    pub fn ge(&self, k: i64, yes: i32) -> i32 {
        if k <= self.low {
            yes
        } else if k > self.high() {
            -yes
        } else {
            self.bits[(k - self.low - 1) as usize]
        }
    }
    pub fn range(&self, val: &Read) -> (i64, i64) {
        (
            self.low + self.bits.partition_point(|&b| val(b) > 0) as i64,
            self.low + self.bits.partition_point(|&b| val(b) >= 0) as i64,
        )
    }
}
pub struct Rules {
    pub minima: Vec<[i32; 2]>,
    pub linear: Vec<crate::linear::Linear>,
    pub sums: Vec<(usize, Vec<i32>, i64)>,
    pub ints: Vec<Number>,
    pub connected: Vec<Connected>,
    pub areas: Vec<Areas>,
    pub yes: i32,
}
impl Rules {
    pub fn check(&mut self, val: &Read, out: &mut Vec<Step>) {
        self.minima.fill([-1; 2]);
        for sum in &self.linear {
            sum.check(val, out, &mut self.minima);
            if out.last().is_some_and(|s| s.p == 0) {
                return;
            }
        }
        // At either tight bound all remaining terms are forced. Keep
        // repeated terms in the count even if they name the same bit.
        for &(rule, ref xs, k) in &self.sums {
            let mut lo = 0;
            let mut hi = xs.len() as i64;
            for &x in xs {
                match val(x) {
                    1 => lo += 1,
                    -1 => hi -= 1,
                    _ => (),
                }
            }
            if lo < k && k < hi {
                continue;
            }
            let sign = if lo >= k { 1 } else { -1 };
            let why: Vec<_> = xs
                .iter()
                .map(|&x| x * sign)
                .filter(|&p| val(p) > 0)
                .collect();
            if lo > k || hi < k {
                out.push(Step { rule, p: 0, why });
                return;
            }
            for &x in xs {
                if val(x) == 0 {
                    out.push(Step {
                        rule,
                        p: -sign * x,
                        why: why.clone(),
                    })
                }
            }
        }
        for g in &mut self.connected {
            if g.cached.len() == g.x.len() && g.x.iter().zip(&g.cached).all(|(&x, &v)| val(x) == v)
            {
                continue;
            }
            let start = out.len();
            g.check(val, out);
            g.cached.clear();
            if out.len() == start {
                g.cached.extend(g.x.iter().map(|&x| val(x)));
            }

            if out.last().is_some_and(|s| s.p == 0) {
                return;
            }
        }
        for a in &mut self.areas {
            a.check(val, &self.ints, self.yes, out);
            if out.last().is_some_and(|s| s.p == 0) {
                return;
            }
        }
    }
}

pub struct Connected {
    cached: Vec<i8>,
    id: usize,
    x: Vec<i32>,
    adj: Vec<Vec<usize>>,
}
impl Connected {
    pub fn new(id: usize, x: Vec<i32>, edges: impl Iterator<Item = (usize, usize)>) -> Self {
        let mut adj = vec![vec![]; x.len()];
        for (a, b) in edges {
            adj[a].push(b);
            adj[b].push(a);
        }
        Self {
            id,
            x,
            adj,
            cached: vec![],
        }
    }
    pub fn cycle(id: usize, n: usize, links: &[(usize, usize, i32)], c: &mut Cnf) -> Self {
        let mut touch = vec![vec![]; n];
        let mut x = vec![];
        for (i, &(a, b, p)) in links.iter().enumerate() {
            touch[a].push(i);
            touch[b].push(i);
            x.push(p)
        }
        c.add(x.clone());
        let mut edges = vec![];
        for at in touch {
            let ps: Vec<_> = at.iter().map(|&i| x[i]).collect();
            for (k, &i) in at.iter().enumerate() {
                let mut other = ps.clone();
                other[k] = -x[i];
                c.add(other);
                for &j in &at[..k] {
                    edges.push((i, j))
                }
            }
            if ps.len() > 2 {
                c.count(&ps, "<=", 2, 0)
            }
        }
        Self::new(id, x, edges.into_iter())
    }

    pub fn matches(&self, ps: impl ExactSizeIterator<Item = i32>) -> bool {
        ps.len() == self.x.len() && ps.eq(self.x.iter().copied())
    }
    // A connected set of at most k members cannot span k edges.
    // At distance k-1 at least one shortest-path predecessor must be live.
    pub fn limit(&self, k: usize, exact: bool, c: &mut Cnf) {
        // With at least two selected vertices, none can be isolated.
        if exact && k > 1 {
            for (i, &p) in self.x.iter().enumerate() {
                let mut ps = vec![-p];
                ps.extend(self.adj[i].iter().map(|&j| self.x[j]));
                c.add(ps)
            }
        }
        if self.x.len() > 512 {
            return;
        }
        for (root, &p) in self.x.iter().enumerate() {
            let mut dist = vec![usize::MAX; self.x.len()];
            let mut queue = vec![root];
            dist[root] = 0;
            let mut i = 0;
            while i < queue.len() {
                let u = queue[i];
                i += 1;
                for &v in &self.adj[u] {
                    if dist[v] == usize::MAX {
                        dist[v] = dist[u] + 1;
                        queue.push(v)
                    }
                }
            }
            for (v, &q) in self.x.iter().enumerate() {
                if v < root && dist[v] >= k {
                    c.add([-p, -q])
                }
                if v != root && dist[v] == k - 1 {
                    let mut clause = vec![-p, -q];
                    clause.extend(
                        self.adj[v]
                            .iter()
                            .filter(|&&u| dist[u] < dist[v])
                            .map(|&u| self.x[u]),
                    );
                    c.add(clause);
                }
            }
        }
    }

    // On any face the two colours cannot alternate four times. Otherwise
    // disjoint paths joining the two pairs would have to cross.
    pub fn planar_pair(&self, g: &Self, c: &mut Cnf) {
        if self.adj != g.adj || !self.x.iter().zip(&g.x).all(|(&a, &b)| a == -b) {
            return;
        }
        let Some(faces) = crate::faces::faces(&self.adj) else {
            return;
        };
        for face in faces {
            let x: Vec<_> = face.iter().map(|&i| self.x[i]).collect();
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
    fn check(&self, val: &Read, out: &mut Vec<Step>) {
        let Some(root) = self.x.iter().position(|&x| val(x) > 0) else {
            return;
        };
        let mut d = Walk {
            g: self,
            values: self.x.iter().map(|&x| val(x)).collect(),
            seen: vec![0; self.x.len()],
            clock: 0,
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
                why.extend([self.x[i], self.x[root]]);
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
            why.push(self.x[root]);
            for i in outside {
                out.push(Step {
                    rule: self.id,
                    p: -self.x[i],
                    why: why.clone(),
                })
            }
        }
        for &(bridge, target) in &d.bridges {
            let mut why = d.cut(target, root, Some(bridge));
            why.extend([self.x[root], self.x[target]]);
            out.push(Step {
                rule: self.id,
                p: self.x[bridge],
                why,
            })
        }
    }
}

struct Walk<'a> {
    g: &'a Connected,
    values: Vec<i8>,
    seen: Vec<usize>,
    clock: usize,
    bridges: Vec<(usize, usize)>,
}
impl Walk<'_> {
    // DFS low-link number and a witness in the subtree. The root is
    // already true, so a separating child needs just one true descendant.
    fn visit(&mut self, u: usize) -> (usize, Option<usize>) {
        self.clock += 1;
        self.seen[u] = self.clock;
        let mut low = self.clock;
        let mut witness = (self.values[u] > 0).then_some(u);
        for &v in &self.g.adj[u] {
            if self.values[v] < 0 {
                continue;
            }
            if self.seen[v] != 0 {
                low = low.min(self.seen[v]);
                continue;
            }
            let (back, child) = self.visit(v);
            low = low.min(back);
            if let Some(t) = child {
                witness = Some(t);
                if self.values[u] == 0 && back >= self.seen[u] {
                    self.bridges.push((u, t))
                }
            }
        }
        (low, witness)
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
            for &v in &self.g.adj[u] {
                if seen[v] || Some(v) == omit {
                    continue;
                }
                seen[v] = true;
                if self.values[v] < 0 {
                    cut.push(-self.g.x[v])
                } else {
                    stack.push(v)
                }
            }
        }
        cut
    }
}
