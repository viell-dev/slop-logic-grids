//! An independent oracle. Enumerate full assignments, including hidden
//! choices. Only after checking all conditions do we project onto show.
use super::{Step, solve};
use crate::model::{Comparison, Condition::*, Link, Model};
use std::cell::RefCell;
use std::collections::HashSet;

thread_local! {
    static STEPS: RefCell<Vec<Step>> = const { RefCell::new(Vec::new()) };
}

pub fn record(steps: &[Step], rules: &super::Rules, val: &impl Fn(i32) -> i8) {
    for step in steps {
        assert!(
            step.why.iter().all(|&p| val(p) > 0),
            "unassigned premise {step:?}"
        );
        if let Some((_, bits, k)) = rules.sums.iter().find(|(id, _, _)| *id == step.rule)
            && bits.iter().any(|p| p.abs() > rules.yes)
        {
            // A compiled count may contain disjunctions of mutually
            // exclusive digits. Check that count alone, even allowing
            // the auxiliary bits to vary independently of the clauses.
            let mut required: HashSet<_> = step.why.iter().copied().collect();
            if step.p != 0 {
                required.insert(-step.p);
            }
            let min = bits.iter().filter(|p| required.contains(p)).count() as i64;
            let max = bits.iter().filter(|&&p| !required.contains(&-p)).count() as i64;
            assert!(min > *k || max < *k, "bad count reason {step:?}");
        } else {
            STEPS.with_borrow_mut(|all| all.push(step.clone()));
        }
    }
}

struct Random(u64);
impl Random {
    fn pick(&mut self, n: i32) -> i32 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % n as u64) as i32
    }
    fn literal(&mut self) -> i32 {
        (1 + self.pick(4)) * (2 * self.pick(2) - 1)
    }
    fn comparison(&mut self) -> Comparison {
        Comparison {
            guard: if self.pick(2) == 0 { 0 } else { self.literal() },
            target: i64::from(self.pick(9) - 3),
            op: ["=", "<=", ">="][self.pick(3) as usize],
        }
    }
    fn model(&mut self) -> Model {
        let mut rules = vec![];
        let ints = (0..3)
            .map(|_| {
                let lo = i64::from(self.pick(5) - 2);
                (lo, lo + i64::from(self.pick(3)))
            })
            .collect();
        for _ in 0..=self.pick(6) {
            let ps: Vec<_> = (0..self.pick(7)).map(|_| self.literal()).collect();
            let links: Vec<_> = (0..self.pick(6))
                .map(|_| (self.pick(4) as usize, self.pick(4) as usize, self.literal()))
                .collect();
            let rule = match self.pick(12) {
                0 => Or(ps),
                1 => Count(
                    (0..self.pick(16)).map(|_| self.literal()).collect(),
                    self.comparison(),
                ),
                2 => Sum(
                    ps.iter()
                        .map(|&p| (i64::from(self.pick(7) - 3), p))
                        .collect(),
                    (0..self.pick(6))
                        .map(|_| (i64::from(self.pick(7) - 3), self.pick(3) as usize))
                        .collect(),
                    self.comparison(),
                ),
                3 => Is(
                    self.literal(),
                    self.pick(3) as usize,
                    i64::from(self.pick(6) - 2),
                ),
                4 => Different((0..self.pick(4)).map(|_| self.pick(3) as usize).collect()),
                5 => Machine(
                    ps,
                    (0..3)
                        .map(|_| [self.pick(4) - 1, self.pick(4) - 1])
                        .collect(),
                    0,
                    vec![self.pick(3) as usize],
                ),
                6 | 7 => {
                    let edges = links
                        .into_iter()
                        .filter(|&(a, b, _)| a < ps.len() && b < ps.len())
                        .map(|(a, b, _)| (a, b))
                        .collect();
                    Connected(ps, edges)
                }
                8 => Loop(5, links),
                9 | 10 => {
                    let targets = |rng: &mut Self| {
                        (0..4)
                            .map(|_| (rng.pick(2) == 0).then(|| rng.pick(3) as usize))
                            .collect()
                    };
                    rules.push(Areas(links.clone(), targets(self)));
                    Totals(
                        links,
                        (0..4).map(|_| self.pick(3) as usize).collect(),
                        targets(self),
                    )
                }
                _ => Sum(
                    (0..12).map(|_| (1, self.literal())).collect(),
                    vec![],
                    Comparison {
                        op: "=",
                        target: i64::from(self.pick(13)),
                        guard: 0,
                    },
                ),
            };
            rules.push(rule);
        }
        Model {
            bools: 5,
            ints,
            show: (1..=5).filter(|_| self.pick(2) == 0).collect(),
            rules,
        }
    }
}

// Merge labels by scanning every point, independently of the solver's walks.
fn groups(n: usize, edges: impl Iterator<Item = (usize, usize)>) -> Vec<usize> {
    let mut group: Vec<_> = (0..n).collect();
    for (a, b) in edges {
        let (old, new) = (group[b], group[a]);
        for x in &mut group {
            if *x == old {
                *x = new;
            }
        }
    }
    group
}

struct Assignment {
    mask: u32,
    ints: Vec<i64>,
}
impl Assignment {
    fn on(&self, p: i32) -> bool {
        (self.mask & (1 << (p.unsigned_abs() - 1)) != 0) == (p > 0)
    }
    fn shown(&self, m: &Model) -> Vec<bool> {
        m.show.iter().map(|&p| self.on(p)).collect()
    }
    fn holds(&self, rule: &crate::model::Condition) -> bool {
        let on = |&p: &i32| self.on(p);
        let int = |i: usize| self.ints[i];
        let compare = |v: i64, c: &Comparison| {
            (c.guard != 0 && !self.on(c.guard))
                || match c.op {
                    "=" => v == c.target,
                    "<=" => v <= c.target,
                    ">=" => v >= c.target,
                    _ => unreachable!(),
                }
        };
        let parts = |n, links: &[Link]| {
            groups(
                n,
                links
                    .iter()
                    .filter(|e| !self.on(e.2))
                    .map(|&(a, b, _)| (a, b)),
            )
        };
        match rule {
            Or(ps) => ps.iter().any(on),
            Count(ps, c) => compare(ps.iter().copied().filter(on).count() as i64, c),
            Sum(bits, nums, c) => compare(
                bits.iter()
                    .filter(|t| self.on(t.1))
                    .map(|t| t.0)
                    .sum::<i64>()
                    + nums.iter().map(|&(w, i)| w * int(i)).sum::<i64>(),
                c,
            ),
            Is(p, i, v) => on(p) == (int(*i) == *v),
            Different(ids) => ids
                .iter()
                .enumerate()
                .all(|(i, &a)| ids[..i].iter().all(|&b| int(a) != int(b))),
            Machine(ps, next, start, accept) => {
                let mut state = *start;
                for p in ps {
                    let Ok(s) = usize::try_from(next[state][usize::from(on(p))]) else {
                        return false;
                    };
                    state = s;
                }
                accept.contains(&state)
            }
            Connected(ps, edges) => {
                let g = groups(
                    ps.len(),
                    edges
                        .iter()
                        .copied()
                        .filter(|&(a, b)| on(&ps[a]) && on(&ps[b])),
                );
                let mut live = (0..ps.len()).filter(|&i| on(&ps[i]));
                live.next().is_none_or(|a| live.all(|b| g[a] == g[b]))
            }
            Loop(n, links) => {
                let mut degree = vec![0; *n];
                let g = groups(
                    *n,
                    links.iter().filter(|e| self.on(e.2)).map(|&(a, b, _)| {
                        degree[a] += 1;
                        degree[b] += 1;
                        (a, b)
                    }),
                );
                let Some(i) = degree.iter().position(|&d| d > 0) else {
                    return false;
                };
                (0..*n).all(|j| degree[j] == 0 || degree[j] == 2 && g[i] == g[j])
            }
            Areas(links, targets) | Totals(links, _, targets) => {
                let g = parts(targets.len(), links);
                if matches!(rule, Areas(..))
                    && links.iter().any(|&(a, b, p)| self.on(p) && g[a] == g[b])
                {
                    return false;
                }
                targets.iter().enumerate().all(|(i, t)| {
                    t.is_none_or(|k| {
                        int(k)
                            == (0..g.len())
                                .filter(|&j| g[i] == g[j])
                                .map(|j| match rule {
                                    Totals(_, amounts, _) => int(amounts[j]),
                                    _ => 1,
                                })
                                .sum::<i64>()
                    })
                })
            }
        }
    }

    // SAT literals beyond the Booleans are the true constant followed by
    // each integer's consecutive thresholds. No helper may enter a reason.
    fn literal(&self, m: &Model, p: i32) -> bool {
        let mut i = p.abs() - m.bools - 1;
        if i < 0 {
            return self.on(p);
        }
        if i == 0 {
            return p > 0;
        }
        for (&value, &(lo, hi)) in self.ints.iter().zip(&m.ints) {
            if i64::from(i) <= hi - lo {
                return (value >= lo + i64::from(i)) == (p > 0);
            }
            i -= (hi - lo) as i32;
        }
        panic!("unexpected auxiliary literal {p}");
    }
}

fn check(m: &Model, counts: &mut [usize; 5]) {
    let mut found = HashSet::new();
    solve(m, |bits, ints| {
        assert_eq!(bits.len(), m.bools as usize);
        assert_eq!(ints.len(), m.ints.len());
        let a = Assignment {
            mask: bits
                .bytes()
                .rev()
                .fold(0, |mask, b| mask * 2 + u32::from(b - b'0')),
            ints: ints.into_iter().map(i64::from).collect(),
        };
        assert!(
            a.ints
                .iter()
                .zip(&m.ints)
                .all(|(v, (lo, hi))| lo <= v && v <= hi)
        );
        assert!(
            m.rules.iter().all(|r| a.holds(r)),
            "bad answer {bits} {:?} for {m:?}",
            a.ints
        );
        assert!(found.insert(a.shown(m)));
    });
    let steps = STEPS.take();
    for step in &steps {
        counts[match m.rules[step.rule] {
            Sum(..) => 0,
            Connected(..) => 1,
            Loop(..) => 2,
            Areas(..) => 3,
            Totals(..) => 4,
            _ => unreachable!(),
        }] += 1;
    }
    let mut expected = HashSet::new();
    let mut a = Assignment {
        mask: 0,
        ints: m.ints.iter().map(|t| t.0).collect(),
    };
    loop {
        for mask in 0..1 << m.bools {
            a.mask = mask;
            // Do not filter by any other condition before checking the implication.
            for s in &steps {
                if (s.p == 0 || !a.literal(m, s.p)) && s.why.iter().all(|&p| a.literal(m, p)) {
                    assert!(
                        !a.holds(&m.rules[s.rule]),
                        "bad reason {s:?} in {m:?} at {mask} {:?}",
                        a.ints
                    );
                }
            }
            if m.rules.iter().all(|r| a.holds(r)) {
                expected.insert(a.shown(m));
            }
        }
        let Some(i) = (0..m.ints.len()).find(|&i| a.ints[i] < m.ints[i].1) else {
            break;
        };
        a.ints[i] += 1;
        for j in 0..i {
            a.ints[j] = m.ints[j].0;
        }
    }
    assert_eq!(found.len(), expected.len().min(2), "{m:?}");
}

#[test]
fn enumeration_and_reasons() {
    let mut rng = Random(0xfaca_de12);
    let mut counts = [0; 5];
    for _ in 0..1500 {
        check(&rng.model(), &mut counts);
    }
    assert!(counts.iter().all(|&n| n > 0), "{counts:?}");
    println!("reasons {counts:?}");
}

#[test]
fn compiled_counts_and_digit_subsets() {
    // Each pair contributes zero, one or two. The encoding replaces it
    // by two thresholds, so exercise reasons containing helper literals.
    for target in 0..=12 {
        let cmp = Comparison {
            op: "=",
            target,
            guard: 0,
        };
        let model = Model {
            bools: 2,
            show: vec![1, 2],
            ints: vec![(0, 2)],
            rules: vec![
                Is(1, 0, 1),
                Is(2, 0, 2),
                Sum([(1, 1), (2, 2)].repeat(6), vec![], cmp),
            ],
        };
        check(&model, &mut [0; 5]);
        let digits = Model {
            bools: 2,
            show: vec![1, 2],
            ints: vec![(1, 4); 3],
            rules: vec![
                Is(1, 0, 2),
                Is(2, 1, 1),
                Different(vec![0, 1, 2]),
                Sum(
                    vec![],
                    vec![(1, 0), (1, 1), (1, 2)],
                    Comparison {
                        op: "=",
                        target,
                        guard: 0,
                    },
                ),
            ],
        };
        check(&digits, &mut [0; 5]);
    }
}

#[test]
fn connected_colours_on_squares_and_triangles() {
    let mut edges = vec![(0, 1), (1, 2), (2, 5), (5, 4), (4, 3), (3, 0), (1, 4)];
    for diagonal in [None, Some((0, 4)), Some((1, 5))] {
        edges.extend(diagonal);
        for mask in 0..64 {
            let mut rules = vec![
                Connected((1..=6).collect(), edges.clone()),
                Connected((1..=6).map(|p| -p).collect(), edges.clone()),
                Count(
                    (1..=6).collect(),
                    Comparison {
                        op: "=",
                        target: 3,
                        guard: 0,
                    },
                ),
            ];
            for p in 1..=6 {
                rules.push(Or(vec![if mask & (1 << (p - 1)) == 0 { p } else { -p }]));
            }
            check(
                &Model {
                    bools: 6,
                    ints: vec![],
                    show: (1..=6).collect(),
                    rules,
                },
                &mut [0; 5],
            );
        }
    }
}

#[test]
fn negative_neighbor_can_reduce_a_total() {
    let links = vec![(0, 1, 1)];
    let model = Model {
        bools: 1,
        ints: vec![(5, 5), (-3, 0), (2, 2)],
        show: vec![1],
        rules: vec![
            Areas(links.clone(), vec![None; 2]),
            Totals(links.clone(), vec![0, 1], vec![Some(2), None]),
            Areas(links.clone(), vec![Some(2); 2]),
            Totals(links, vec![1, 0], vec![None, Some(2)]),
        ],
    };
    check(&model, &mut [0; 5]);
}
