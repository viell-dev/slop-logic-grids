use crate::areas::Areas;
use crate::graph::Connected;
use crate::linear::Linear;
use crate::model::{Comparison, Condition, Integer, Literal, Model, Op};
use crate::propagate::{Number, Rules};
use crate::shapes::Shapes;
use crate::together::Together;
use crate::watch::{Stopped, Watch};
use std::collections::{BTreeMap, HashMap, HashSet};

pub type Terms = Vec<(i64, i32)>;
type Done<T = ()> = Result<T, Stopped>;

/// Conjunctive normal form. Each clause is a disjunction, and all must
/// hold. The original Booleans and threshold bits are decision variables.
/// The remaining variables are functions of those decisions.
pub struct Cnf<'a> {
    pub watch: &'a Watch<'a>,
    pub clauses: Vec<Vec<i32>>,
    pub n: i32,
    pub decisions: i32,
    pub yes: i32,
}
impl Cnf<'_> {
    fn var(&mut self) -> Done<i32> {
        self.watch.step()?;
        self.n += 1;
        Ok(self.n)
    }
    pub fn add(&mut self, c: impl Into<Vec<i32>>) -> Done {
        self.watch.step()?;
        let mut c = c.into();
        if !c.contains(&self.yes) {
            c.retain(|&x| x != -self.yes);
            self.clauses.push(c);
        }
        Ok(())
    }
    // Return a when x is false and b when x is true.
    pub fn mux(&mut self, x: i32, a: i32, b: i32) -> Done<i32> {
        if a == b {
            return Ok(a);
        }
        if a == -self.yes && b == self.yes {
            return Ok(x);
        }
        if b == -self.yes && a == self.yes {
            return Ok(-x);
        }
        let z = self.var()?;
        for (p, t) in [(x, a), (-x, b)] {
            self.add([p, -z, t])?;
            self.add([p, z, -t])?;
        }
        self.add([-z, a, b])?;
        self.add([z, -a, -b])?;
        Ok(z)
    }
    fn any(&mut self, mut ps: Vec<i32>) -> Done<i32> {
        if ps.len() == 1 {
            return Ok(ps[0]);
        }
        let p = self.var()?;
        for &q in &ps {
            self.add([-q, p])?;
        }
        ps.push(-p);
        self.add(ps)?;
        Ok(p)
    }
    // Work backwards: ok[state] recognizes an accepting suffix.
    fn machine(
        &mut self,
        of: &[i32],
        next: &[[Option<usize>; 2]],
        start: usize,
        accept: &[usize],
    ) -> Done {
        let mut ok = vec![-self.yes; next.len()];
        for &v in accept {
            ok[v] = self.yes;
        }
        for &x in of.iter().rev() {
            let dead = -self.yes;
            let to = |v: Option<usize>| v.map_or(dead, |v| ok[v]);
            ok = next
                .iter()
                .map(|pair| {
                    self.watch.step()?;
                    self.mux(x, to(pair[0]), to(pair[1]))
                })
                .collect::<Done<_>>()?;
        }
        self.add([ok[start]])
    }
    /// A `when` of 0 means always.
    pub fn count(&mut self, xs: &[i32], op: Op, k: i64, when: i32) -> Done {
        if op == Op::AtMost && k == 1 && xs.len() <= 12 {
            for (i, &x) in xs.iter().enumerate() {
                for &y in &xs[..i] {
                    self.add([-x, -y, if when == 0 { -self.yes } else { -when }])?;
                }
            }
            return Ok(());
        }
        self.sum(xs.iter().map(|&x| (1, x)).collect(), op, k, when)
    }
    fn sum(&mut self, mut terms: Terms, op: Op, mut k: i64, when: i32) -> Done {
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
            suffix[i] = suffix[i + 1] + terms[i].0;
        }
        let mut memo = HashMap::new();
        // Do a postorder walk on the heap: the depth can be the
        // full length of a user-supplied count.
        let mut pending = vec![(0, k)];
        while let Some(&(i, budget)) = pending.last() {
            self.watch.step()?;
            let left = suffix[i];
            let literal =
                if (budget < 0 && op != Op::AtLeast) || (budget > left && op != Op::AtMost) {
                    -self.yes
                } else if i == terms.len()
                    || (budget >= left && op == Op::AtMost)
                    || (budget <= 0 && op == Op::AtLeast)
                {
                    self.yes
                } else {
                    let (weight, p) = terms[i];
                    let no = (i + 1, budget);
                    let yes = (i + 1, budget - weight);
                    let Some(&a) = memo.get(&no) else {
                        pending.push(no);
                        continue;
                    };
                    let Some(&b) = memo.get(&yes) else {
                        pending.push(yes);
                        continue;
                    };
                    self.mux(p, a, b)?
                };
            memo.insert((i, budget), literal);
            pending.pop();
        }
        let root = memo[&(0, k)];
        self.add([root, if when == 0 { -self.yes } else { -when }])
    }
}
// Adjacent terms implying distinct values of one digit are exclusive.
// Their weighted sum is the sum of thresholds on a single contribution.
fn thresholds(
    c: &mut Cnf,
    terms: &[(i64, i32)],
    known: &HashMap<i32, (usize, i64)>,
    cache: &mut HashMap<Terms, Terms>,
) -> Done<Terms> {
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
                    c.mux(rest[j].1, suffix, c.yes)?
                };
                result.push((if j == 0 { w } else { 1 }, suffix));
            }
            if end > 1 {
                cache.insert(key.to_vec(), result[result.len() - end..].to_vec());
            }
        }
        rest = &rest[end..];
    }
    Ok(result)
}

#[expect(clippy::too_many_lines, reason = "one arm for every condition")]
pub fn compile<'a>(model: &Model, watch: &'a Watch<'a>) -> Done<(Cnf<'a>, Rules)> {
    let yes = model.bools + 1;
    let mut c = Cnf {
        watch,
        clauses: vec![vec![yes]],
        yes,
        n: yes,
        decisions: 0,
    };
    let ints: Vec<_> = model
        .ints
        .iter()
        .map(|&(low, high)| {
            let mut bits = vec![];
            for _ in low..high {
                bits.push(c.var()?);
            }
            for w in bits.windows(2) {
                c.add([w[0], -w[1]])?;
            }
            Ok(Number {
                low: low.into(),
                bits,
            })
        })
        .collect::<Done<_>>()?;
    c.decisions = c.n;
    let end = c.decisions;
    let mut values = Values {
        ints: &ints,
        bits: HashMap::new(),
    };
    let mut arithmetic = Arithmetic::new(&model.conditions, watch)?;
    let mut connected = vec![];
    let mut together = vec![];
    let mut areas = vec![];
    let mut shapes = vec![];
    for (id, condition) in model.conditions.iter().enumerate() {
        watch.step()?;
        match condition {
            Condition::Or(ps) => c.add(ps.clone())?,
            Condition::Count(ps, cmp) => arithmetic.count(&mut c, ps, cmp)?,
            Condition::Sum(bits, nums, cmp) => {
                arithmetic.sum(&mut c, &mut values, id, bits, nums, cmp)?;
            }
            Condition::Is(p, i, value) => {
                let v = values.equal(&mut c, *i, i64::from(*value))?;
                c.add([-*p, v])?;
                c.add([*p, -v])?;
            }
            Condition::Different(ids) => values.different(&mut c, ids)?,
            Condition::Machine {
                of,
                next,
                start,
                accept,
            } => c.machine(of, next, *start, accept)?,
            Condition::Connected { places, links } => {
                connected.push(Connected::new(id, places.clone(), links, watch)?);
            }
            Condition::Loop { links, .. } => connected.push(Connected::cycle(id, links, &mut c)?),
            Condition::Areas { walls, sizes } => areas.push(Areas::new(
                id,
                walls.clone(),
                sizes.clone(),
                None,
                &ints,
                &mut c,
            )?),
            Condition::Totals {
                walls,
                amounts,
                totals,
            } => areas.push(Areas::new(
                id,
                walls.clone(),
                totals.clone(),
                Some(amounts.clone()),
                &ints,
                &mut c,
            )?),
            Condition::Together {
                walls,
                pairs,
                places,
            } => together.push(Together::new(id, walls, pairs, *places)),
            Condition::Shapes { walls, looks, same } => {
                shapes.push(Shapes::new(id, walls.clone(), looks.clone(), same));
            }
        }
    }
    strengthen(&connected, &model.conditions, &mut c)?;
    Ok((
        c,
        Rules {
            ints,
            sums: arithmetic.sums,
            minima: if arithmetic.linear.is_empty() {
                vec![]
            } else {
                vec![[-1; 2]; end as usize + 1]
            },
            linear: arithmetic.linear,
            connected,
            together,
            areas,
            shapes,
            yes,
        },
    ))
}

#[derive(Default)]
struct Arithmetic<'a> {
    known: HashMap<i32, (usize, i64)>,
    clashes: HashSet<(i32, i32)>,
    distinct: Vec<&'a [usize]>,
    cache: HashMap<Terms, Terms>,
    linear: Vec<Linear>,
    sums: Vec<(usize, Vec<i32>, i64)>,
}
impl<'a> Arithmetic<'a> {
    fn new(conditions: &'a [Condition], watch: &Watch) -> Done<Self> {
        let mut result = Self::default();
        for condition in conditions {
            watch.step()?;
            match condition {
                Condition::Is(p, id, v) => {
                    result.known.insert(*p, (*id, i64::from(*v)));
                }
                Condition::Different(ids) => result.distinct.push(ids),
                _ => (),
            }
        }
        for condition in conditions {
            watch.step()?;
            if let Condition::Or(pair) = condition
                && let [a, b] = pair[..]
            {
                for (p, q) in [(a, b), (b, a)] {
                    result.clashes.insert((-p, -q));
                    if let Some(&v) = result.known.get(&p) {
                        result.known.insert(-q, v);
                    }
                }
            }
        }
        Ok(result)
    }
    fn count(&self, c: &mut Cnf, ps: &[Literal], cmp: &Comparison) -> Done {
        let mut xs = ps.to_vec();
        // Mutually exclusive literals contribute exactly their disjunction.
        if (8..=1024).contains(&xs.len()) && cmp.target > 1 {
            let mut i = 0;
            while i < xs.len() {
                c.watch.steps(xs.len() as u32)?;
                if let Some(j) = (i + 1..xs.len()).find(|&j| self.clashes.contains(&(xs[i], xs[j])))
                {
                    let other = xs.remove(j);
                    xs[i] = c.mux(xs[i], other, c.yes)?;
                }
                i += 1;
            }
        }
        c.count(&xs, cmp.op, cmp.target.into(), cmp.when.unwrap_or(0))
    }
    fn sum(
        &mut self,
        c: &mut Cnf,
        values: &mut Values,
        id: usize,
        bits: &[(i32, Literal)],
        nums: &[(i32, Integer)],
        cmp: &Comparison,
    ) -> Done {
        let op = cmp.op;
        let k = i64::from(cmp.target);
        let when = cmp.when.unwrap_or(0);
        let bits: Terms = bits.iter().map(|&(w, p)| (i64::from(w), p)).collect();
        let ints = values.ints;
        let known = &self.known;
        let mut terms = bits.clone();
        // If each weight can occur only once, count it once for
        // the whole line, regardless of which position supplies it.
        if (2..=512).contains(&terms.len()) {
            c.watch.steps(self.distinct.len() as u32)?;
            let mut groups = BTreeMap::<i64, Vec<i32>>::new();
            for &(w, x) in &terms {
                groups.entry(w).or_default().push(x);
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
                    ids.push(i);
                }
                self.distinct
                    .iter()
                    .any(|d| ids.iter().all(|i| d.contains(i)))
            });
            if exclusive {
                terms = groups
                    .into_iter()
                    .map(|(w, ps)| Ok((w, c.any(ps)?)))
                    .collect::<Done<_>>()?;
            }
        }
        if terms.len() <= 512 {
            terms = thresholds(c, &terms, known, &mut self.cache)?;
        }

        // For short all-different sums, choose the subset of used values.
        if op == Op::Equal && when == 0 && terms.is_empty() && nums.iter().all(|t| t.0 == 1) {
            let ids: Vec<_> = nums.iter().map(|t| t.1).collect();
            if ids.len() <= 9
                && self.distinct.contains(&ids.as_slice())
                && ids.iter().all(|&i| ints[i].low >= 1 && ints[i].high() <= 9)
            {
                let mut present = vec![];
                for v in 1..=9 {
                    let ps = ids
                        .iter()
                        .map(|&i| values.equal(c, i, v))
                        .collect::<Done<_>>()?;
                    present.push(c.any(ps)?);
                }
                let mut choices = vec![];
                for mask in 0u32..512 {
                    if mask.count_ones() as usize != ids.len()
                        || (1..=9).filter(|v| mask & (1 << (v - 1)) != 0).sum::<i64>() != k
                    {
                        continue;
                    }
                    let p = c.var()?;
                    let mut reverse = vec![p];
                    for (j, &q) in present.iter().enumerate() {
                        let t = if mask & (1 << j) != 0 { q } else { -q };
                        c.add([-p, t])?;
                        reverse.push(-t);
                    }
                    c.add(reverse)?;
                    choices.push(p);
                }
                return c.add(choices);
            }
        }

        // A count equal to a small number has only a few reachable
        // subtotals. Keep the diagram and its shared partial counts.
        if let [t] = nums {
            let target = &ints[t.1];
            if when == 0
                && op == Op::Equal
                && k == 0
                && t.0 == -1
                && target.low >= 0
                && target.high() <= 8
                && (3..=128).contains(&terms.len())
                && terms.iter().all(|t| t.0 == 1)
            {
                terms.extend(target.bits.iter().map(|&p| (-1, p)));
                return c.sum(terms, Op::Equal, target.low, 0);
            }
        }
        // Keep grouped digits and long unit counts on their existing paths.
        // For bounds use the original terms, so reasons cite just this rule.
        let grouped = terms.len() < bits.len();
        let unit_count = when == 0 && op == Op::Equal && terms.iter().all(|t| t.0 == 1);
        if !nums.is_empty() || terms.len() > 512 || (terms.len() > 10 && !grouped && !unit_count) {
            let numbers: Vec<_> = nums.iter().map(|t| (i64::from(t.0), &ints[t.1])).collect();
            return Linear::post(c, &mut self.linear, id, &bits, &numbers, cmp);
        }
        // A count over threshold literals explains each bound solely
        // from that count. The defining clauses tie the bits to the inputs.
        if unit_count && terms.len() >= 12 {
            self.sums
                .push((id, terms.into_iter().map(|t| t.1).collect(), k));
            return Ok(());
        }
        c.sum(terms, op, k, when)
    }
}

// These extra clauses follow from pairs of conditions and help pruning.
// Correctness of each individual condition is independent of this pass.
fn strengthen(connected: &[Connected], conditions: &[Condition], c: &mut Cnf) -> Done {
    for (i, g) in connected.iter().enumerate() {
        for condition in conditions {
            c.watch.step()?;
            if let Condition::Count(
                ps,
                Comparison {
                    op,
                    target,
                    when: None,
                },
            ) = condition
                && (1..=32).contains(target)
                && *op != Op::AtLeast
                && g.matches(ps.iter().copied())
            {
                g.limit(*target as usize, *op == Op::Equal, c)?;
            }
        }
        for other in &connected[..i] {
            g.planar_pair(other, c)?;
        }
    }
    Ok(())
}

struct Values<'a> {
    ints: &'a [Number],
    bits: HashMap<(usize, i64), i32>,
}
impl Values<'_> {
    // x = v iff x >= v and not x >= v+1. Reuse the same bit everywhere.
    fn equal(&mut self, c: &mut Cnf, i: usize, v: i64) -> Done<i32> {
        if let Some(&p) = self.bits.get(&(i, v)) {
            return Ok(p);
        }
        let lower = self.ints[i].ge(v, c.yes);
        let above = self.ints[i].ge(v + 1, c.yes);
        let p = if lower == c.yes {
            -above
        } else if above == -c.yes {
            lower
        } else {
            c.mux(lower, -c.yes, -above)?
        };
        self.bits.insert((i, v), p);
        Ok(p)
    }

    // Each value occurs at most once. When there are just enough values,
    // every one must occur.
    fn different(&mut self, c: &mut Cnf, ids: &[Integer]) -> Done {
        let mut buckets = BTreeMap::<i64, Vec<i32>>::new();
        for &i in ids {
            for v in self.ints[i].low..=self.ints[i].high() {
                c.watch.step()?;
                buckets.entry(v).or_default().push(self.equal(c, i, v)?);
            }
        }
        let tight = buckets.len() == ids.len();
        for ps in buckets.into_values() {
            c.count(&ps, Op::AtMost, 1, 0)?;
            if tight {
                c.add(ps)?;
            }
        }
        Ok(())
    }
}
