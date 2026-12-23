use crate::areas::Areas;
use crate::graph::{Connected, Number, Rules};
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};

fn num(x: &Value) -> i64 {
    x.as_i64().unwrap()
}
fn idx(x: &Value) -> usize {
    num(x) as usize
}
fn list(x: &Value) -> &[Value] {
    x.as_array().unwrap()
}
fn lits(x: &Value) -> Vec<i32> {
    list(x).iter().map(|p| num(p) as i32).collect()
}

pub struct Cnf {
    pub clauses: Vec<Vec<i32>>,
    pub n: i32,
    pub decisions: i32,
    pub yes: i32,
}
impl Cnf {
    fn var(&mut self) -> i32 {
        self.n += 1;
        self.n
    }
    pub fn add(&mut self, c: impl Into<Vec<i32>>) {
        let mut c = c.into();
        if !c.contains(&self.yes) {
            c.retain(|&x| x != -self.yes);
            self.clauses.push(c)
        }
    }
    pub fn mux(&mut self, x: i32, a: i32, b: i32) -> i32 {
        if a == b {
            return a;
        }
        if a == -self.yes && b == self.yes {
            return x;
        }
        if b == -self.yes && a == self.yes {
            return -x;
        }
        let z = self.var();
        for (p, t) in [(x, a), (-x, b)] {
            self.add([p, -z, t]);
            self.add([p, z, -t]);
        }
        self.add([-z, a, b]);
        self.add([z, -a, -b]);
        z
    }
    fn any(&mut self, mut ps: Vec<i32>) -> i32 {
        if ps.len() == 1 {
            return ps[0];
        }
        let p = self.var();
        for &q in &ps {
            self.add([-q, p]);
        }
        ps.push(-p);
        self.add(ps);
        p
    }
    fn machine(&mut self, of: &[i32], m: &Value) {
        let next = list(&m["next"]);
        let mut ok = vec![-self.yes; next.len()];
        for v in list(&m["accept"]) {
            ok[idx(v)] = self.yes
        }
        for &x in of.iter().rev() {
            let dead = -self.yes;
            let to = |v: &Value| *ok.get(idx(v)).unwrap_or(&dead);
            ok = next
                .iter()
                .map(|pair| self.mux(x, to(&pair[0]), to(&pair[1])))
                .collect();
        }
        self.add([ok[idx(&m["start"])]]);
    }
    pub fn count(&mut self, xs: &[i32], op: &str, k: i64, when: i32) {
        if op == "<=" && k == 1 && xs.len() <= 12 {
            for (i, &x) in xs.iter().enumerate() {
                for &y in &xs[..i] {
                    self.add([-x, -y, if when == 0 { -self.yes } else { -when }])
                }
            }
            return;
        }
        self.sum(xs.iter().map(|&x| (1, x)).collect(), op, k, when);
    }
    fn sum(&mut self, mut terms: Vec<(i64, i32)>, op: &str, mut k: i64, when: i32) {
        // Each node chooses whether to subtract this term from the remaining target.
        for (w, p) in &mut terms {
            if *w < 0 {
                k -= *w;
                *w = -*w;
                *p = -*p;
            }
        }
        terms.retain(|&(w, _)| w > 0);
        let mut suffix = vec![0; terms.len() + 1];
        for i in (0..terms.len()).rev() {
            suffix[i] = suffix[i + 1] + terms[i].0
        }
        let mut memo = HashMap::new();
        let root = self.decision(&terms, &suffix, op, k, &mut memo);
        self.add([root, if when == 0 { -self.yes } else { -when }]);
    }
    fn decision(
        &mut self,
        ts: &[(i64, i32)],
        left: &[i64],
        op: &str,
        k: i64,
        memo: &mut HashMap<(usize, i64), i32>,
    ) -> i32 {
        if (k < 0 && op != ">=") || (k > left[0] && op != "<=") {
            return -self.yes;
        }
        if ts.is_empty() || (k >= left[0] && op == "<=") || (k <= 0 && op == ">=") {
            return self.yes;
        }
        let key = (ts.len(), k);
        if let Some(&v) = memo.get(&key) {
            return v;
        }
        let (w, p) = ts[0];
        let a = self.decision(&ts[1..], &left[1..], op, k, memo);
        let b = self.decision(&ts[1..], &left[1..], op, k - w, memo);
        let z = self.mux(p, a, b);
        memo.insert(key, z);
        z
    }
}
// Adjacent terms implying distinct values of one digit are exclusive.
// Their weighted sum is the sum of thresholds on a single contribution.
fn thresholds(
    c: &mut Cnf,
    terms: &[(i64, i32)],
    known: &HashMap<i32, (usize, i64)>,
    cache: &mut HashMap<Vec<(i64, i32)>, Vec<(i64, i32)>>,
) -> Vec<(i64, i32)> {
    let mut result = vec![];

    let mut rest = terms;
    while let Some(&(w, x)) = rest.first() {
        let mut end = 1;
        if let Some(&(i, v)) = known.get(&x) {
            while end < rest.len()
                && rest[end].0 == w + end as i64
                && known.get(&rest[end].1) == Some(&(i, v + end as i64))
            {
                end += 1;
            }
        }
        let key = &rest[..end];
        if let Some(previous) = cache.get(key) {
            result.extend_from_slice(previous);
        } else {
            let mut suffix = -c.yes;
            for j in (0..end).rev() {
                suffix = if suffix == -c.yes {
                    rest[j].1
                } else {
                    c.mux(rest[j].1, suffix, c.yes)
                };
                result.push((if j == 0 { w } else { 1 }, suffix));
            }
            if end > 1 {
                cache.insert(key.to_vec(), result[result.len() - end..].to_vec());
            }
        }
        rest = &rest[end..];
    }
    result
}

pub fn compile(model: &Value, n: i32) -> (Cnf, Rules) {
    let yes = n + 1;
    let mut c = Cnf {
        clauses: vec![vec![yes]],
        yes,
        n: yes,
        decisions: 0,
    };
    let ints: Vec<_> = list(&model["ints"])
        .iter()
        .map(|range| {
            let low = num(&range[0]);
            let high = num(&range[1]);
            let bits: Vec<_> = (low..high).map(|_| c.var()).collect();
            for w in bits.windows(2) {
                c.add([w[0], -w[1]])
            }
            Number { low, bits }
        })
        .collect();
    c.decisions = c.n;
    let end = c.decisions;
    let mut values = HashMap::new();
    let mut is = |c: &mut Cnf, i: usize, v: i64| {
        *values.entry((i, v)).or_insert_with(|| {
            let a = ints[i].ge(v, yes);
            let b = ints[i].ge(v + 1, yes);
            if a == yes {
                return -b;
            }
            if b == -yes {
                return a;
            }
            c.mux(a, -yes, -b)
        })
    };
    let rules = list(&model["rules"]);
    let mut clashes = std::collections::HashSet::new();
    let mut known = HashMap::new();
    for r in rules {
        if r[0] == "is" {
            known.insert(num(&r[1]) as i32, (idx(&r[2]), num(&r[3])));
        }
    }
    for r in rules {
        if r[0] == "or" && list(&r[1]).len() == 2 {
            let pair = lits(&r[1]);
            clashes.insert((-pair[0], -pair[1]));
            clashes.insert((-pair[1], -pair[0]));
            for j in 0..2 {
                if let Some(&v) = known.get(&pair[j]) {
                    known.insert(-pair[1 - j], v);
                }
            }
        }
    }
    let mut cache = HashMap::new();
    let mut sums = vec![];
    let mut linear = vec![];
    let mut connected = vec![];
    let mut areas = vec![];
    for (id, r) in list(&model["rules"]).iter().enumerate() {
        match r[0].as_str().unwrap() {
            "or" => c.add(lits(&r[1])),
            "count" => {
                let mut xs = lits(&r[1]);
                // A disjoint pair known never to be true together counts as one OR.
                if xs.len() >= 8 && num(&r[3]) > 1 {
                    let mut i = 0;
                    while i < xs.len() {
                        if let Some(j) =
                            (i + 1..xs.len()).find(|&j| clashes.contains(&(xs[i], xs[j])))
                        {
                            let other = xs.remove(j);
                            xs[i] = c.mux(xs[i], other, yes);
                        }
                        i += 1;
                    }
                }
                c.count(&xs, r[2].as_str().unwrap(), num(&r[3]), num(&r[4]) as i32)
            }
            "sum" => {
                let mut terms: Vec<_> = list(&r[1])
                    .iter()
                    .map(|t| (num(&t[0]), num(&t[1]) as i32))
                    .collect();
                // If each weight can occur only once, count it once for
                // the whole line, regardless of which position supplies it.
                if terms.len() > 1 {
                    let mut groups = BTreeMap::<i64, Vec<i32>>::new();
                    for &(w, x) in &terms {
                        groups.entry(w).or_default().push(x)
                    }
                    let exclusive = groups.iter().all(|(&w, ps)| {
                        let mut ids = vec![];
                        for p in ps {
                            let Some(&(i, v)) = known.get(p) else {
                                return false;
                            };
                            if v != w || ids.contains(&i) {
                                return false;
                            }
                            ids.push(i)
                        }
                        rules.iter().any(|d| {
                            d[0] == "different"
                                && ids.iter().all(|i| list(&d[1]).iter().any(|j| idx(j) == *i))
                        })
                    });
                    if exclusive {
                        terms = groups.into_iter().map(|(w, ps)| (w, c.any(ps))).collect();
                    }
                }
                terms = thresholds(&mut c, &terms, &known, &mut cache);
                let k = num(&r[4]);
                // For short all-different sums, choose the subset of used values.
                if r[3] == "="
                    && num(&r[5]) == 0
                    && terms.is_empty()
                    && list(&r[2]).iter().all(|t| num(&t[0]) == 1)
                {
                    let ids: Vec<_> = list(&r[2]).iter().map(|t| idx(&t[1])).collect();
                    if rules.iter().any(|d| {
                        d[0] == "different" && list(&d[1]).iter().map(idx).eq(ids.iter().copied())
                    }) && ids.iter().all(|&i| ints[i].low >= 1 && ints[i].high() <= 9)
                    {
                        let mut present = vec![];
                        for v in 1..=9 {
                            let ps = ids.iter().map(|&i| is(&mut c, i, v)).collect();
                            present.push(c.any(ps))
                        }
                        let mut choices = vec![];
                        for mask in 0u32..512 {
                            if mask.count_ones() as usize != ids.len()
                                || (1..=9).filter(|v| mask & (1 << (v - 1)) != 0).sum::<i64>() != k
                            {
                                continue;
                            }
                            let p = c.var();
                            let mut reverse = vec![p];
                            for (j, &q) in present.iter().enumerate() {
                                let t = if mask & (1 << j) != 0 { q } else { -q };
                                c.add([-p, t]);
                                reverse.push(-t)
                            }
                            c.add(reverse);
                            choices.push(p)
                        }
                        c.add(choices);
                        continue;
                    }
                }
                let when = num(&r[5]) as i32;
                // A count equal to a small number has only a few reachable
                // subtotals. Keep the diagram and its shared partial counts.
                if let [t] = list(&r[2]) {
                    let target = &ints[idx(&t[1])];
                    if when == 0
                        && r[3] == "="
                        && k == 0
                        && num(&t[0]) == -1
                        && target.low >= 0
                        && target.high() <= 8
                        && (3..=128).contains(&terms.len())
                        && terms.iter().all(|t| t.0 == 1)
                    {
                        terms.extend(target.bits.iter().map(|&p| (-1, p)));
                        c.sum(terms, "=", target.low, 0);
                        continue;
                    }
                }
                // Keep grouped digits and long unit counts on their existing paths.
                // For bounds use the original terms, so reasons cite just this rule.
                let grouped = terms.len() < list(&r[1]).len();
                let unit_count = when == 0 && r[3] == "=" && terms.iter().all(|t| t.0 == 1);
                if !list(&r[2]).is_empty() || (terms.len() > 10 && !grouped && !unit_count) {
                    let numbers: Vec<_> = list(&r[2])
                        .iter()
                        .map(|t| (num(&t[0]), &ints[idx(&t[1])]))
                        .collect();
                    let raw: Vec<_> = list(&r[1])
                        .iter()
                        .map(|t| (num(&t[0]), num(&t[1]) as i32))
                        .collect();
                    crate::linear::Linear::post(
                        &mut c,
                        &mut linear,
                        id,
                        when,
                        &raw,
                        &numbers,
                        r[3].as_str().unwrap(),
                        k,
                    );
                    continue;
                }
                // Long unit-weight equalities need only a lower and an upper count.
                if unit_count && terms.len() >= 12 {
                    sums.push((id, terms.into_iter().map(|t| t.1).collect(), k));
                    continue;
                }
                c.sum(terms, r[3].as_str().unwrap(), k, num(&r[5]) as i32)
            }
            "is" => {
                let p = num(&r[1]) as i32;
                let v = is(&mut c, idx(&r[2]), num(&r[3]));
                c.add([-p, v]);
                c.add([p, -v]);
            }
            "different" => {
                let mut buckets = BTreeMap::<i64, Vec<i32>>::new();
                for x in list(&r[1]) {
                    let i = idx(x);
                    for v in ints[i].low..=ints[i].high() {
                        buckets.entry(v).or_default().push(is(&mut c, i, v));
                    }
                }
                let tight = buckets.len() == list(&r[1]).len();
                for ps in buckets.into_values() {
                    c.count(&ps, "<=", 1, 0);
                    if tight {
                        c.add(ps)
                    }
                }
            }
            "machine" => c.machine(&lits(&r[1]), &r[2]),
            "connected" => connected.push(Connected::new(
                id,
                lits(&r[1]),
                list(&r[2]).iter().map(|e| (idx(&e[0]), idx(&e[1]))),
            )),
            "loop" => connected.push(Connected::cycle(id, idx(&r[1]), &links(&r[2]), &mut c)),
            "areas" | "totals" => {
                let total = r[0] == "totals";
                let targets = list(&r[if total { 4 } else { 3 }])
                    .iter()
                    .map(|v| v.as_u64().map(|i| i as usize))
                    .collect();
                let amounts = total.then(|| list(&r[3]).iter().map(idx).collect());
                areas.push(Areas::new(
                    id,
                    links(&r[2]),
                    targets,
                    amounts,
                    &ints,
                    &mut c,
                ));
            }
            _ => panic!("unknown rule"),
        }
    }
    for (i, g) in connected.iter().enumerate() {
        for r in rules {
            if r[0] == "count"
                && num(&r[4]) == 0
                && r[3].as_i64().is_some_and(|k| k > 0 && k <= 32)
                && r[2] != ">="
                && g.matches(list(&r[1]).iter().map(|p| num(p) as i32))
            {
                g.limit(idx(&r[3]), r[2] == "=", &mut c)
            }
        }
        for other in &connected[..i] {
            g.planar_pair(other, &mut c)
        }
    }
    (
        c,
        Rules {
            ints,
            sums,
            minima: if linear.is_empty() {
                vec![]
            } else {
                vec![[-1; 2]; end as usize + 1]
            },
            linear,
            connected,
            areas,
            yes,
        },
    )
}
fn links(v: &Value) -> Vec<(usize, usize, i32)> {
    list(v)
        .iter()
        .map(|e| (idx(&e[0]), idx(&e[1]), num(&e[2]) as i32))
        .collect()
}
