//! An independent oracle. Enumerate full assignments, including hidden
//! choices. Only after checking all conditions do we project onto show.
use super::*;
use crate::model::Condition::*;
use std::cell::{Cell, RefCell};
use std::collections::HashSet;

thread_local! {
    static STEPS_SEEN: RefCell<Vec<Step>> = const { RefCell::new(Vec::new()) };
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
            STEPS_SEEN.with_borrow_mut(|all| all.push(step.clone()));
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
            when: (self.pick(2) != 0).then(|| self.literal()),
            target: self.pick(9) - 3,
            op: [Op::Equal, Op::AtMost, Op::AtLeast][self.pick(3) as usize],
        }
    }
    fn model(&mut self) -> Model {
        let mut conditions = vec![];
        let ints = (0..3)
            .map(|_| {
                let lo = self.pick(5) - 2;
                (lo, lo + self.pick(3))
            })
            .collect();
        for _ in 0..=self.pick(6) {
            let ps: Vec<_> = (0..self.pick(7)).map(|_| self.literal()).collect();
            let links: Vec<_> = (0..self.pick(6))
                .map(|_| (self.pick(4) as usize, self.pick(4) as usize, self.literal()))
                .collect();
            let condition = match self.pick(16) {
                0 => Or(ps),
                1 => Count(
                    (0..self.pick(16)).map(|_| self.literal()).collect(),
                    self.comparison(),
                ),
                2 => Sum(
                    ps.iter().map(|&p| (self.pick(7) - 3, p)).collect(),
                    (0..self.pick(6))
                        .map(|_| (self.pick(7) - 3, self.pick(3) as usize))
                        .collect(),
                    self.comparison(),
                ),
                3 => Is(self.literal(), self.pick(3) as usize, self.pick(6) - 2),
                4 => Different((0..self.pick(4)).map(|_| self.pick(3) as usize).collect()),
                5 => Machine {
                    of: ps,
                    next: (0..3)
                        .map(|_| [(); 2].map(|()| usize::try_from(self.pick(4) - 1).ok()))
                        .collect(),
                    start: self.pick(3) as usize,
                    accept: vec![self.pick(3) as usize],
                },
                6 | 7 => {
                    let links = links
                        .into_iter()
                        .filter(|&(a, b, _)| a < ps.len() && b < ps.len())
                        .map(|(a, b, _)| (a, b))
                        .collect();
                    Connected { places: ps, links }
                }
                8 => Loop { points: 5, links },
                9 | 10 => {
                    let targets = |rng: &mut Self| {
                        (0..4)
                            .map(|_| (rng.pick(2) == 0).then(|| rng.pick(3) as usize))
                            .collect()
                    };
                    conditions.push(Areas {
                        walls: links.clone(),
                        sizes: targets(self),
                    });
                    Totals {
                        walls: links,
                        amounts: (0..4).map(|_| self.pick(3) as usize).collect(),
                        totals: targets(self),
                    }
                }
                11 | 12 => {
                    conditions.push(Areas {
                        walls: links.clone(),
                        sizes: vec![None; 4],
                    });
                    self.shapes(links)
                }
                13 | 14 => {
                    conditions.push(Areas {
                        walls: links.clone(),
                        sizes: vec![None; 4],
                    });
                    Together {
                        walls: links,
                        pairs: (0..self.pick(4))
                            .map(|_| (self.pick(4) as usize, self.pick(4) as usize, self.literal()))
                            .collect(),
                        places: 4,
                    }
                }
                _ => Sum(
                    (0..12).map(|_| (1, self.literal())).collect(),
                    vec![],
                    exactly(self.pick(13)),
                ),
            };
            conditions.push(condition);
        }
        Model {
            bools: 5,
            ints,
            show: (1..=5).filter(|_| self.pick(2) == 0).collect(),
            conditions,
        }
    }
}

/// Every way to turn a square, or only some of them. Each also swaps the two kinds, or doesn't.
const TURNS: [&[[i64; 5]]; 4] = [
    &[[1, 0, 0, 1, 0]],
    &[[1, 0, 0, 1, 0], [-1, 0, 0, 1, 1]],
    &[
        [1, 0, 0, 1, 0],
        [0, -1, 1, 0, 1],
        [-1, 0, 0, -1, 0],
        [0, 1, -1, 0, 1],
    ],
    &[
        [1, 0, 0, 1, 0],
        [0, -1, 1, 0, 0],
        [-1, 0, 0, -1, 0],
        [0, 1, -1, 0, 0],
        [-1, 0, 0, 1, 0],
        [0, 1, 1, 0, 0],
        [1, 0, 0, -1, 0],
        [0, -1, -1, 0, 0],
    ],
];

impl Random {
    fn shapes(&mut self, walls: Vec<Link>) -> Condition {
        let turns = TURNS[self.pick(4) as usize];
        let turned = |cells: &[Option<[i64; 3]>]| -> Vec<Vec<Option<Spot>>> {
            let turn = |[a, b, c, d, swap]: [i64; 5], [x, y, kind]: [i64; 3]| Spot {
                kind: usize::try_from(kind ^ swap).unwrap(),
                at: (a * x + b * y) * 100 + c * x + d * y,
            };
            let look = |&by: &[i64; 5]| cells.iter().map(move |one| one.map(|one| turn(by, one)));
            turns.iter().map(|by| look(by).collect()).collect()
        };
        let mut cells: Vec<Option<[i64; 3]>> = vec![];
        while cells.len() < 4 {
            let cell = [self.pick(3), self.pick(2), self.pick(6) / 5].map(i64::from);
            if !cells.contains(&Some(cell)) {
                cells.push((self.pick(8) > 0).then_some(cell));
            }
        }
        let other = |rng: &mut Self| {
            if rng.pick(2) == 0 {
                return Other::Area(rng.pick(4) as usize);
            }
            let some: Vec<_> = cells.iter().filter(|_| rng.pick(2) == 0).copied().collect();
            let all = turned(&some).into_iter();
            Other::Shape(
                all.map(|look| look.into_iter().flatten().collect())
                    .collect(),
            )
        };
        let same = (0..=self.pick(4)).map(|_| (self.pick(4) as usize, other(self), self.literal()));
        Shapes {
            walls,
            same: same.collect(),
            looks: turned(&cells),
        }
    }
}

/// Whether a shift brings one onto the other. If there is one, it brings the first spot onto any of
/// them.
fn shifted(some: &[Spot], others: &[Spot]) -> bool {
    let Some(first) = some.first() else {
        return others.is_empty();
    };
    some.len() == others.len()
        && others.iter().any(|other| {
            let mut moved = some.iter().map(|spot| Spot {
                at: spot.at + other.at - first.at,
                ..*spot
            });
            moved.all(|spot| others.contains(&spot))
        })
}

fn exactly(target: i32) -> Comparison {
    Comparison {
        op: Op::Equal,
        target,
        when: None,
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
    #[expect(clippy::too_many_lines, reason = "one arm for every condition")]
    fn holds(&self, condition: &Condition) -> bool {
        let on = |&p: &i32| self.on(p);
        let int = |i: usize| self.ints[i];
        let compare = |v: i64, c: &Comparison| {
            let target = i64::from(c.target);
            c.when.is_some_and(|p| !self.on(p))
                || match c.op {
                    Op::Equal => v == target,
                    Op::AtMost => v <= target,
                    Op::AtLeast => v >= target,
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
        match condition {
            Or(ps) => ps.iter().any(on),
            Count(ps, c) => compare(ps.iter().copied().filter(on).count() as i64, c),
            Sum(bits, nums, c) => compare(
                bits.iter()
                    .filter(|t| self.on(t.1))
                    .map(|t| i64::from(t.0))
                    .sum::<i64>()
                    + nums
                        .iter()
                        .map(|&(w, i)| i64::from(w) * int(i))
                        .sum::<i64>(),
                c,
            ),
            Is(p, i, v) => on(p) == (int(*i) == i64::from(*v)),
            Different(ids) => ids
                .iter()
                .enumerate()
                .all(|(i, &a)| ids[..i].iter().all(|&b| int(a) != int(b))),
            Machine {
                of,
                next,
                start,
                accept,
            } => {
                let mut state = *start;
                for p in of {
                    let Some(s) = next[state][usize::from(on(p))] else {
                        return false;
                    };
                    state = s;
                }
                accept.contains(&state)
            }
            Connected { places: ps, links } => {
                let g = groups(
                    ps.len(),
                    links
                        .iter()
                        .copied()
                        .filter(|&(a, b)| on(&ps[a]) && on(&ps[b])),
                );
                let mut live = (0..ps.len()).filter(|&i| on(&ps[i]));
                live.next().is_none_or(|a| live.all(|b| g[a] == g[b]))
            }
            Loop { points: n, links } => {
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
            Areas {
                walls: links,
                sizes: targets,
            }
            | Totals {
                walls: links,
                totals: targets,
                ..
            } => {
                let g = parts(targets.len(), links);
                if matches!(condition, Areas { .. })
                    && links.iter().any(|&(a, b, p)| self.on(p) && g[a] == g[b])
                {
                    return false;
                }
                targets.iter().enumerate().all(|(i, t)| {
                    t.is_none_or(|k| {
                        int(k)
                            == (0..g.len())
                                .filter(|&j| g[i] == g[j])
                                .map(|j| match condition {
                                    Totals { amounts, .. } => int(amounts[j]),
                                    _ => 1,
                                })
                                .sum::<i64>()
                    })
                })
            }
            Together {
                walls,
                pairs,
                places,
            } => {
                let g = parts(*places, walls);
                walls.iter().all(|&(a, b, p)| !self.on(p) || g[a] != g[b])
                    && pairs.iter().all(|&(a, b, p)| self.on(p) == (g[a] == g[b]))
            }
            Shapes { walls, looks, same } => {
                let g = parts(looks[0].len(), walls);
                let area = |place: usize, look: &[Option<Spot>]| -> Vec<Spot> {
                    let own = (0..g.len()).filter(|&other| g[other] == g[place]);
                    own.filter_map(|other| look[other]).collect()
                };
                walls.iter().all(|&(a, b, p)| !self.on(p) || g[a] != g[b])
                    && same.iter().all(|(place, other, p)| {
                        let own = area(*place, &looks[0]);
                        let turned = match other {
                            Other::Area(other) => looks.iter().map(|l| area(*other, l)).collect(),
                            Other::Shape(turned) => turned.clone(),
                        };
                        self.on(*p) == turned.iter().any(|other| shifted(&own, other))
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
            if i <= hi - lo {
                return (value >= i64::from(lo + i)) == (p > 0);
            }
            i -= hi - lo;
        }
        panic!("unexpected auxiliary literal {p}");
    }
}

/// Checks each answer alone, and that a player could tell them apart.
fn shown(m: &Model, answers: &[Answer]) -> HashSet<Vec<bool>> {
    let mut found = HashSet::new();
    for answer in answers {
        assert_eq!(answer.bools.len(), m.bools as usize);
        assert_eq!(answer.ints.len(), m.ints.len());
        let a = Assignment {
            mask: answer
                .bools
                .iter()
                .rev()
                .fold(0, |mask, &b| mask * 2 + u32::from(b)),
            ints: answer.ints.iter().copied().map(i64::from).collect(),
        };
        assert!(
            answer
                .ints
                .iter()
                .zip(&m.ints)
                .all(|(v, (lo, hi))| lo <= v && v <= hi)
        );
        assert!(
            m.conditions.iter().all(|c| a.holds(c)),
            "bad answer {answer:?} for {m:?}"
        );
        assert!(found.insert(a.shown(m)));
    }
    found
}

fn check(m: &Model, counts: &mut [usize; 7]) {
    let outcome = solve(m, &|| false).unwrap();
    assert!(!outcome.stopped);
    let found = shown(m, &outcome.answers);
    let steps = STEPS_SEEN.take();
    for step in &steps {
        counts[match m.conditions[step.rule] {
            Sum(..) => 0,
            Connected { .. } => 1,
            Loop { .. } => 2,
            Areas { .. } => 3,
            Totals { .. } => 4,
            Shapes { .. } => 5,
            Together { .. } => 6,
            _ => unreachable!(),
        }] += 1;
    }
    let mut expected = HashSet::new();
    let mut a = Assignment {
        mask: 0,
        ints: m.ints.iter().map(|t| t.0.into()).collect(),
    };
    loop {
        for mask in 0..1 << m.bools {
            a.mask = mask;
            // Do not filter by any other condition before checking the implication.
            for s in &steps {
                if (s.p == 0 || !a.literal(m, s.p)) && s.why.iter().all(|&p| a.literal(m, p)) {
                    assert!(
                        !a.holds(&m.conditions[s.rule]),
                        "bad reason {s:?} in {m:?} at {mask} {:?}",
                        a.ints
                    );
                }
            }
            if m.conditions.iter().all(|c| a.holds(c)) {
                expected.insert(a.shown(m));
            }
        }
        let Some(i) = (0..m.ints.len()).find(|&i| a.ints[i] < m.ints[i].1.into()) else {
            break;
        };
        a.ints[i] += 1;
        for j in 0..i {
            a.ints[j] = m.ints[j].0.into();
        }
    }
    assert_eq!(found.len(), expected.len().min(2), "{m:?}");
}

#[test]
fn enumeration_and_reasons() {
    let mut rng = Random(0xfaca_de12);
    let mut counts = [0; 7];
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
        let model = Model {
            bools: 2,
            show: vec![1, 2],
            ints: vec![(0, 2)],
            conditions: vec![
                Is(1, 0, 1),
                Is(2, 0, 2),
                Sum([(1, 1), (2, 2)].repeat(6), vec![], exactly(target)),
            ],
        };
        check(&model, &mut [0; 7]);
        let digits = Model {
            bools: 2,
            show: vec![1, 2],
            ints: vec![(1, 4); 3],
            conditions: vec![
                Is(1, 0, 2),
                Is(2, 1, 1),
                Different(vec![0, 1, 2]),
                Sum(vec![], vec![(1, 0), (1, 1), (1, 2)], exactly(target)),
            ],
        };
        check(&digits, &mut [0; 7]);
    }
}

#[test]
fn connected_colours_on_squares_and_triangles() {
    let mut edges = vec![(0, 1), (1, 2), (2, 5), (5, 4), (4, 3), (3, 0), (1, 4)];
    for diagonal in [None, Some((0, 4)), Some((1, 5))] {
        edges.extend(diagonal);
        for mask in 0..64 {
            let mut conditions = vec![
                Connected {
                    places: (1..=6).collect(),
                    links: edges.clone(),
                },
                Connected {
                    places: (1..=6).map(|p| -p).collect(),
                    links: edges.clone(),
                },
                Count((1..=6).collect(), exactly(3)),
            ];
            for p in 1..=6 {
                conditions.push(Or(vec![if mask & (1 << (p - 1)) == 0 { p } else { -p }]));
            }
            check(
                &Model {
                    bools: 6,
                    ints: vec![],
                    show: (1..=6).collect(),
                    conditions,
                },
                &mut [0; 7],
            );
        }
    }
}

#[test]
fn negative_neighbor_can_reduce_a_total() {
    let walls = vec![(0, 1, 1)];
    let areas = |sizes| Areas {
        walls: walls.clone(),
        sizes,
    };
    let totals = |amounts, totals| Totals {
        walls: walls.clone(),
        amounts,
        totals,
    };
    let model = Model {
        bools: 1,
        ints: vec![(5, 5), (-3, 0), (2, 2)],
        show: vec![1],
        conditions: vec![
            areas(vec![None; 2]),
            totals(vec![0, 1], vec![Some(2), None]),
            areas(vec![Some(2); 2]),
            totals(vec![1, 0], vec![None, Some(2)]),
        ],
    };
    check(&model, &mut [0; 7]);
}

#[test]
fn only_what_is_shown_tells_answers_apart() {
    let count = |model| solve(&model, &|| false).unwrap().answers.len();
    assert_eq!(count(Model::default()), 1);
    let model = Model {
        bools: 2,
        ints: vec![(-5, 5)],
        ..Model::default()
    };
    assert_eq!(count(model.clone()), 1);
    let show = vec![2];
    assert_eq!(count(Model { show, ..model }), 2);
}

/// Stops at every possible moment. What was found until then must be right, and no search that was
/// cut short may look finished.
#[test]
fn a_search_that_is_stopped_never_looks_finished() {
    let mut rng = Random(0x57a9_0f3e);
    let (mut finished, mut kept_one) = (0, 0);
    for _ in 0..60 {
        let model = rng.model();
        let whole = solve(&model, &|| false).unwrap();
        for cutoff in 0.. {
            let asked = Cell::new(0);
            let stop = || {
                asked.set(asked.get() + 1);
                asked.get() > cutoff
            };
            let mut answers = vec![];
            // Ask at every single step.
            let done = search(&model, 2, &Watch::new(&stop, 0), |a| answers.push(a));
            shown(&model, &answers);
            assert!(answers.len() <= whole.answers.len());
            if done.is_ok() {
                assert_eq!(answers, whole.answers);
                finished += 1;
                break;
            }
            kept_one += answers.len();
        }
    }
    let _ = STEPS_SEEN.take();
    assert_eq!(finished, 60);
    assert!(kept_one > 0);
}

/// Whether a model has an answer in which all of these hold, without any wishes.
fn can_hold(model: &Model, literals: impl IntoIterator<Item = Literal>) -> bool {
    let mut model = model.clone();
    let wishes = literals.into_iter().map(|p| Or(vec![p]));
    model.conditions.extend(wishes);
    !solve_one(&model, &|| false).unwrap().answers.is_empty()
}

#[test]
fn one_of_several_is_found_if_any_can_hold() {
    let mut rng = Random(0x1b3d_6f21);
    let mut counts = [0; 4];
    for _ in 0..20_000 {
        let model = rng.model();
        let any_of: Vec<_> = (0..rng.pick(4)).map(|_| rng.literal()).collect();
        let Outcome { answers, stopped } = solve_any(&model, &any_of, &|| false).unwrap();
        assert!(!stopped);
        let first = any_of.iter().position(|&p| can_hold(&model, [p]));
        assert_eq!(first.is_some(), answers.len() == 1);
        if let Some(first) = first {
            assert!(answers[0].holds(any_of[first]));
            assert!(any_of[..first].iter().all(|&p| !answers[0].holds(p)));
            // It is an answer to the model as well.
            let own = (1..=model.bools).map(|p| if answers[0].holds(p) { p } else { -p });
            assert!(can_hold(&model, own));
        }
        counts[first.unwrap_or(3)] += 1;
    }
    let _ = STEPS_SEEN.take();
    assert!(counts.iter().all(|&count| count > 20), "{counts:?}");
}

#[test]
fn many_questions_are_answered_as_if_each_was_the_only_one() {
    let mut rng = Random(0x52e8_19c7);
    let (mut never, mut hopeless) = (0, 0);
    for round in 0..5_000 {
        let model = rng.model();
        // Sometimes more than are asked at once.
        let count = if round % 10 == 0 { 40 } else { rng.pick(6) };
        let mut question = || (0..rng.pick(4)).map(|_| rng.literal()).collect::<Vec<_>>();
        let questions: Vec<_> = (0..count).map(|_| question()).collect();
        let (mut answers, mut ruled_out) = (vec![], vec![]);
        let done = solve_each(&model, &questions, &|| false, &mut |heard| {
            match heard {
                Heard::Found(answer) => answers.push(answer.clone()),
                Heard::Never(k) => ruled_out.push(k),
            }
            true
        });
        assert!(done.unwrap());
        for (k, question) in questions.iter().enumerate() {
            let in_one = |answer: &Answer| question.iter().all(|&p| answer.holds(p));
            let is_seen = answers.iter().any(in_one);
            assert_ne!(is_seen, ruled_out.contains(&k));
            assert_eq!(is_seen, can_hold(&model, question.iter().copied()));
        }
        // Each answer has something new, and is one to the model as well.
        assert!(answers.len() <= questions.len() + 1);
        for answer in &answers {
            let own = (1..=model.bools).map(|p| if answer.holds(p) { p } else { -p });
            assert!(can_hold(&model, own));
        }
        never += ruled_out.len();
        hopeless += usize::from(answers.is_empty());
        // Whoever doesn't want to hear more is left alone.
        let mut heard = 0;
        let done = solve_each(&model, &questions, &|| false, &mut |_| {
            heard += 1;
            false
        });
        assert_eq!(done.unwrap(), heard == 0);
        assert!(heard <= 1);
    }
    let _ = STEPS_SEEN.take();
    assert!(never > 100 && hopeless > 100, "{never} {hopeless}");
}

#[test]
fn a_clash_names_the_fewest_groups_and_then_the_fewest_wishes() {
    let mut rng = Random(0x71c3_55ab);
    let (mut fine, mut hopeless, mut sizes) = (0, 0, [0; 5]);
    for _ in 0..20_000 {
        let model = rng.model();
        if !can_hold(&model, []) {
            hopeless += 1;
            if hopeless < 100 {
                let literals = vec![];
                let found = clash(&model, &[vec![1], vec![2, 3]], &|| false).unwrap();
                let least = true;
                assert_eq!(found, Clash::Between { literals, least });
            }
            continue;
        }
        let mut groups = vec![vec![]; 3];
        for p in 1..=4 {
            let p = if rng.pick(2) == 0 { p } else { -p };
            groups[rng.pick(3) as usize].push(p);
        }
        let Clash::Between { literals, least } = clash(&model, &groups, &|| false).unwrap() else {
            assert!(can_hold(&model, groups.concat()));
            fine += 1;
            continue;
        };
        assert!(least && !can_hold(&model, literals.iter().copied()));
        for left_out in &literals {
            let others = literals.iter().filter(|&p| p != left_out);
            assert!(can_hold(&model, others.copied()));
        }
        let blamed = |group: &&Vec<_>| group.iter().any(|p| literals.contains(p));
        let blamed: Vec<_> = groups.iter().filter(blamed).collect();
        for left_out in &blamed {
            let others = blamed.iter().filter(|&group| group != left_out);
            assert!(can_hold(&model, others.copied().flatten().copied()));
        }
        sizes[literals.len()] += 1;
    }
    let _ = STEPS_SEEN.take();
    assert!(
        fine > 500 && sizes[1] > 100 && sizes[2] > 100 && sizes[3] > 5,
        "{fine} {sizes:?}"
    );
}

#[test]
fn a_clash_that_is_stopped_is_still_one() {
    let mut rng = Random(0x3d11_9e02);
    let (mut early, mut unknown) = (0, 0);
    for _ in 0..40 {
        let model = rng.model();
        let groups: Vec<Vec<_>> = (0..3).map(|_| vec![rng.literal(), rng.literal()]).collect();
        // Not at every moment, as each takes a new search.
        for cutoff in (0..).step_by(7) {
            let asked = Cell::new(0);
            let stop = || {
                asked.set(asked.get() + 1);
                asked.get() > cutoff
            };
            let mut found = None;
            // Ask at every single step.
            let done = clash::look(&model, &groups, &Watch::new(&stop, 0), &mut found);
            if let Some(literals) = found {
                assert!(!can_hold(&model, literals));
                early += usize::from(done.is_err());
            } else if done.is_err() {
                unknown += 1;
            }
            if done.is_ok() {
                break;
            }
        }
    }
    let _ = STEPS_SEEN.take();
    assert!(early > 0 && unknown > 0);
}

#[test]
fn stops_soon_while_reading_a_huge_model() {
    let model = Model {
        ints: vec![(0, 100_000_000)],
        ..Model::default()
    };
    let start = std::time::Instant::now();
    let outcome = solve(&model, &|| start.elapsed().as_millis() >= 20).unwrap();
    assert!(outcome.stopped && outcome.answers.is_empty());
    assert!(start.elapsed().as_millis() < 500);
}

#[test]
fn the_largest_numbers_stay_exact() {
    let (min, max) = (i32::MIN, i32::MAX);
    let at_least_zero = Comparison {
        op: Op::AtLeast,
        target: 0,
        when: None,
    };
    let model = Model {
        ints: vec![(min, min), (max, max)],
        // The products are far beyond 32 bits, and together just above zero.
        conditions: vec![Sum(
            vec![],
            vec![(min, 0), (min, 0), (min, 0), (min, 1), (min, 1), (min, 1)],
            at_least_zero,
        )],
        ..Model::default()
    };
    assert_eq!(solve(&model, &|| false).unwrap().answers.len(), 1);
}

#[expect(clippy::too_many_lines, reason = "one case for every mistake")]
#[test]
fn refuses_what_does_not_exist() {
    let wrong = |condition: Condition| {
        let model = Model {
            bools: 2,
            ints: vec![(0, 1)],
            conditions: vec![Or(vec![1]), condition],
            ..Model::default()
        };
        solve(&model, &|| false).unwrap_err()
    };
    let compare = |when| Comparison { when, ..exactly(1) };
    let machine = |next, start, accept| Machine {
        of: vec![1],
        next,
        start,
        accept,
    };
    let spot = |at| Some(Spot { kind: 0, at });
    let shapes = |looks, same| Shapes {
        walls: vec![],
        looks,
        same,
    };
    let uneven = Other::Shape(vec![vec![], vec![Spot { kind: 0, at: 0 }]]);
    for condition in [
        Or(vec![0]),
        Or(vec![-3]),
        Or(vec![i32::MIN]),
        Count(vec![3], compare(None)),
        Count(vec![], compare(Some(3))),
        Sum(vec![(1, 3)], vec![], compare(None)),
        Sum(vec![], vec![(1, 1)], compare(None)),
        Is(3, 0, 0),
        Is(1, 1, 0),
        Different(vec![1]),
        machine(vec![], 0, vec![]),
        machine(vec![[None; 2]], 1, vec![]),
        machine(vec![[None; 2]], 0, vec![1]),
        machine(vec![[Some(1), None]], 0, vec![]),
        Connected {
            places: vec![1],
            links: vec![(0, 1)],
        },
        Loop {
            points: 1,
            links: vec![(0, 1, 1)],
        },
        Loop {
            points: 2,
            links: vec![(0, 1, 3)],
        },
        Areas {
            walls: vec![],
            sizes: vec![Some(1)],
        },
        Totals {
            walls: vec![],
            amounts: vec![0],
            totals: vec![],
        },
        Totals {
            walls: vec![],
            amounts: vec![1],
            totals: vec![None],
        },
        Together {
            walls: vec![(0, 1, 1)],
            pairs: vec![],
            places: 1,
        },
        Together {
            walls: vec![],
            pairs: vec![(0, 1, 3)],
            places: 2,
        },
        shapes(vec![], vec![]),
        shapes(vec![vec![spot(0)], vec![]], vec![]),
        shapes(vec![vec![spot(0)], vec![None]], vec![]),
        shapes(vec![vec![spot(0), spot(0)]], vec![]),
        shapes(vec![vec![spot(i64::MIN)]], vec![]),
        shapes(vec![vec![spot(0)]], vec![(1, Other::Area(0), 1)]),
        shapes(vec![vec![spot(0)]], vec![(0, Other::Area(1), 1)]),
        shapes(vec![vec![spot(0)]], vec![(0, Other::Area(0), 3)]),
        shapes(vec![vec![spot(0)]], vec![(0, Other::Shape(vec![]), 1)]),
        shapes(vec![vec![spot(0)]], vec![(0, uneven, 1)]),
    ] {
        let text = format!("{condition:?}");
        assert_eq!(wrong(condition).condition, Some(1), "{text}");
    }
    for model in [
        Model {
            bools: -1,
            ..Model::default()
        },
        Model {
            ints: vec![(1, 0)],
            ..Model::default()
        },
        Model {
            ints: vec![(i32::MIN, i32::MAX)],
            ..Model::default()
        },
        Model {
            show: vec![1],
            ..Model::default()
        },
    ] {
        assert_eq!(solve(&model, &|| false).unwrap_err().condition, None);
    }
}
