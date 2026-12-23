//! Tries the conditions on every value that their parts can have.
use super::builder::{Builder, NO, Sum, YES};
use super::simplify::{finish, settle};
use logic_grids_rules::{Halt, Result, Watch};
use logic_grids_solver::{Comparison, Condition, Integer, Literal, Op, solve};
use std::collections::BTreeSet;

/// Numbers that look random, and are the same every time.
struct Random(u64);

impl Random {
    fn below(&mut self, end: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        usize::try_from((self.0 >> 20) % end as u64).unwrap()
    }
    fn within(&mut self, low: i32, high: i32) -> i32 {
        let steps = self.below(usize::try_from(high - low + 1).unwrap());
        low + i32::try_from(steps).unwrap()
    }
    fn chance(&mut self) -> bool {
        self.below(2) == 0
    }
    fn one<T: Clone>(&mut self, of: &[T]) -> T {
        of[self.below(of.len())].clone()
    }
    fn some<T>(&mut self, most: usize, mut make: impl FnMut(&mut Self) -> T) -> Vec<T> {
        (0..=self.below(most)).map(|_| make(self)).collect()
    }
    fn op(&mut self) -> Op {
        self.one(&[Op::AtMost, Op::AtLeast, Op::Equal])
    }
}

/// Every way to choose one value from each range.
fn every_choice(ranges: &[(i32, i32)]) -> Vec<Vec<i32>> {
    ranges.iter().fold(vec![vec![]], |lists, &(low, high)| {
        let longer = |list: Vec<i32>| (low..=high).map(move |value| [&list[..], &[value]].concat());
        lists.into_iter().flat_map(longer).collect()
    })
}

/// The first yes-or-no value is always yes, and these come after it.
fn is(bools: &[i32], lit: Literal) -> bool {
    let value = lit.abs() == YES || bools[lit.unsigned_abs() as usize - 2] == 1;
    value == (lit > 0)
}
fn holds(condition: &Condition, bools: &[i32], ints: &[i32]) -> bool {
    match condition {
        Condition::Or(list) => list.iter().any(|&lit| is(bools, lit)),
        &Condition::Is(lit, int, value) => is(bools, lit) == (ints[int] == value),
        Condition::Different(list) => {
            let all: BTreeSet<_> = list.iter().map(|&int| ints[int]).collect();
            all.len() == list.len()
        }
        Condition::Sum(lits, numbers, Comparison { op, target, when }) => {
            let truths = lits
                .iter()
                .map(|&(times, lit)| times * i32::from(is(bools, lit)));
            let sum: i32 = truths
                .chain(numbers.iter().map(|&(times, int)| times * ints[int]))
                .sum();
            let right = match op {
                Op::AtMost => sum <= *target,
                Op::AtLeast => sum >= *target,
                Op::Equal => sum == *target,
            };
            right || when.is_some_and(|when| !is(bools, when))
        }
        _ => unreachable!("the test makes no others"),
    }
}

#[test]
fn shorter_conditions_allow_the_same() {
    const BOOLS: i32 = 4;
    let mut random = Random(1);
    let mut nothing_left = 0;
    for round in 0..5000 {
        let ints: Vec<_> = (0..2)
            .map(|_| (random.within(-2, 0), random.within(0, 2)))
            .collect();
        let lit = |random: &mut Random| {
            let lit = random.within(1, BOOLS + 1);
            if random.chance() { lit } else { -lit }
        };
        let times = |random: &mut Random| random.one(&[-2, -1, 1, 1, 2]);
        let mut all = vec![Condition::Or(vec![YES])];
        all.extend(random.some(6, |random| match random.below(8) {
            0..=1 => Condition::Or(random.some(3, lit)),
            2..=3 => Condition::Is(lit(random), random.below(2), random.within(-2, 2)),
            4 => Condition::Different(vec![0, 1]),
            _ => {
                let lits = random.below(3);
                let lits = (0..lits).map(|_| (times(random), lit(random))).collect();
                let numbers = (0..2).filter(|_| random.chance()).collect::<Vec<_>>();
                let numbers = numbers.iter().map(|&int| (times(random), int)).collect();
                let compare = Comparison {
                    op: random.op(),
                    target: random.within(-3, 3),
                    when: random.chance().then(|| lit(random)),
                };
                Condition::Sum(lits, numbers, compare)
            }
        }));
        let allowed = |conditions: &[Condition], ints: &[(i32, i32)]| {
            let mut allowed = vec![];
            for bools in every_choice(&[(0, 1); BOOLS as usize]) {
                for ints in every_choice(ints) {
                    if conditions.iter().all(|one| holds(one, &bools, &ints)) {
                        allowed.push((bools.clone(), ints));
                    }
                }
            }
            allowed
        };
        let before = allowed(&all, &ints);
        nothing_left += i32::from(before.is_empty());
        let positions: Vec<_> = (0..all.len()).collect();
        let mut narrower = ints.clone();
        let after = settle(all.clone(), &positions, &mut narrower, &[]);
        let same = allowed(&after, &narrower);
        assert_eq!(
            before, same,
            "{round}: {all:?} in {ints:?} became {after:?} in {narrower:?}"
        );
    }
    assert!((500..4500).contains(&nothing_left), "{nothing_left}");
}

#[test]
fn what_is_certain_is_not_asked_again() {
    let sum = |lits: &[(i32, Literal)], ints: &[(i32, Integer)], op, target, when| {
        Condition::Sum(
            lits.to_vec(),
            ints.to_vec(),
            Comparison { op, target, when },
        )
    };
    let all = vec![
        // The second is waited for by the one before it.
        Condition::Or(vec![-2, 3]),
        Condition::Or(vec![2]),
        Condition::Or(vec![-3, 4, 5]),
        Condition::Or(vec![3, 6]),
        // The first number is 2, so nothing else can be asked about it.
        Condition::Is(3, 0, 2),
        Condition::Is(7, 0, 3),
        Condition::Is(8, 0, 2),
        // The second one lies between 1 and 3.
        sum(&[], &[(1, 1)], Op::AtMost, 3, Some(3)),
        sum(&[(2, 3), (1, 7)], &[(1, 1)], Op::AtLeast, 3, None),
        sum(&[(1, 4)], &[(1, 1)], Op::AtMost, 4, Some(5)),
        sum(&[(1, 4)], &[(1, 1)], Op::Equal, 5, Some(9)),
        // It is as large as the third one.
        sum(&[], &[(1, 1), (-1, 2)], Op::AtMost, 0, None),
        sum(&[], &[(-1, 1), (1, 2)], Op::AtMost, 0, None),
    ];
    let mut ints = vec![(1, 4), (0, 9), (0, 9)];
    let positions: Vec<_> = (0..all.len()).collect();
    let left = settle(all, &positions, &mut ints, &[]);
    assert_eq!(ints, [(2, 2), (1, 3), (0, 9)]);
    let certain = [2, 3, -7, 8, -9].map(|lit| Condition::Or(vec![lit]));
    let mut expected = vec![
        Condition::Or(vec![4, 5]),
        sum(&[], &[(1, 1), (-1, 2)], Op::Equal, 0, None),
    ];
    expected.extend(certain);
    assert_eq!(left, expected);
}

/// Sums and yes or no that were built, each with its value for every choice of the few that they
/// are made of.
struct Built {
    truths: Vec<(Literal, Vec<bool>)>,
    sums: Vec<(Sum, Vec<i64>)>,
}

impl Built {
    fn truth(&self, random: &mut Random) -> (Literal, Vec<bool>) {
        let (lit, values) = random.one(&self.truths);
        if random.chance() {
            (lit, values)
        } else {
            (-lit, values.iter().map(|value| !value).collect())
        }
    }
    /// Compares every sum with some number.
    fn probe(&mut self, model: &Builder, random: &mut Random) -> Result<()> {
        for (sum, values) in &self.sums {
            let inside = |value| (sum.low..=sum.high).contains(value);
            assert!(values.iter().all(inside), "{sum:?} {values:?}");
            let to = random.one(values);
            let at_most = values.iter().map(|&value| value <= to).collect();
            self.truths.push((model.at_most(sum, to)?, at_most));
            let equals = values.iter().map(|&value| value == to).collect();
            self.truths.push((model.equals(sum, to)?, equals));
        }
        Ok(())
    }
    /// Builds one more of what is there already.
    fn grow(&mut self, model: &Builder, random: &mut Random) -> Result<()> {
        let choices = self.truths[0].1.len();
        let each = |value: &dyn Fn(usize) -> bool| (0..choices).map(value).collect::<Vec<_>>();
        match random.below(6) {
            which @ 0..=1 => {
                let parts = random.some(3, |random| self.truth(random));
                let lits: Vec<_> = parts.iter().map(|one| one.0).collect();
                self.truths.push(if which == 0 {
                    (
                        model.and(&lits)?,
                        each(&|k| parts.iter().all(|one| one.1[k])),
                    )
                } else {
                    (
                        model.or(&lits)?,
                        each(&|k| parts.iter().any(|one| one.1[k])),
                    )
                });
            }
            which @ 2..=3 => {
                let (sum, values) = random.one(&self.sums);
                let to = i64::from(random.within(-4, 4));
                self.truths.push(if which == 2 {
                    (model.at_most(&sum, to)?, each(&|k| values[k] <= to))
                } else {
                    (model.equals(&sum, to)?, each(&|k| values[k] == to))
                });
            }
            4 => {
                let k = random.within(-2, 2).into();
                let mut list = random.some(2, |random| {
                    (i64::from(random.within(-2, 2)), random.one(&self.sums))
                });
                list.push((1, (Sum::known(k), vec![k; choices])));
                let sums: Vec<_> = list
                    .iter()
                    .map(|(times, one)| (*times, one.0.clone()))
                    .collect();
                let value = |k: usize| list.iter().map(|(times, one)| times * one.1[k]).sum();
                self.sums
                    .push((model.add(&sums)?, (0..choices).map(value).collect()));
            }
            _ => {
                let (lit, on) = self.truth(random);
                let (sum, values) = random.one(&self.sums);
                let only = values
                    .iter()
                    .zip(&on)
                    .map(|(value, &on)| if on { *value } else { 0 });
                self.sums.push((model.only(lit, &sum)?, only.collect()));
                self.sums.push((model.of_int(model.as_int(&sum)?), values));
            }
        }
        Ok(())
    }
}

#[test]
fn the_builder_says_what_was_meant() {
    let watch = Watch::new(&|| false);
    let mut random = Random(2);
    let mut seen = BTreeSet::new();
    for round in 0..500 {
        let model = Builder::new(&watch);
        let bools = [(); 2].map(|()| model.bool());
        let ranges = [(); 2].map(|()| (random.within(-2, 0), random.within(0, 2)));
        let ints = ranges.map(|(low, high)| model.int(low.into(), high.into()).unwrap());
        let choices = every_choice(&[(0, 1), (0, 1), ranges[0], ranges[1]]);
        let mut fixed = vec![vec![]; choices.len()];
        let mut built = Built {
            truths: vec![],
            sums: vec![(Sum::known(1), vec![1; choices.len()])],
        };
        for (at, &lit) in bools.iter().enumerate() {
            let values: Vec<_> = choices.iter().map(|one| one[at] == 1).collect();
            let numbers = values.iter().map(|&on| on.into()).collect();
            for (fixed, &on) in fixed.iter_mut().zip(&values) {
                fixed.push(if on { lit } else { -lit });
            }
            built.sums.push((Sum::of_truth(lit), numbers));
            built.truths.push((lit, values));
            model.show.borrow_mut().push(lit);
        }
        for (at, &int) in ints.iter().enumerate() {
            let values: Vec<_> = choices.iter().map(|one| i64::from(one[at + 2])).collect();
            for (fixed, &value) in fixed.iter_mut().zip(&values) {
                let lit = model.is(int, value).unwrap();
                fixed.push(lit);
                model.show.borrow_mut().push(lit);
            }
            built.sums.push((model.of_int(int), values));
        }
        for _ in 0..8 {
            built.grow(&model, &mut random).unwrap();
        }
        // What nobody looks at is left out, so sometimes everything is looked at.
        let shown = if random.chance() {
            built.probe(&model, &mut random).unwrap();
            built.truths.clone()
        } else {
            vec![]
        };
        model
            .show
            .borrow_mut()
            .extend(shown.iter().map(|one| one.0.abs()));
        let asked = random.some(2, |random| built.truth(random));
        for (lit, _) in &asked {
            model.require(&[*lit]).unwrap();
        }
        let model = finish(model);
        for (k, fixed) in fixed.iter().enumerate() {
            let mut model = model.clone();
            let known = fixed.iter().map(|&lit| Condition::Or(vec![lit]));
            model.conditions.extend(known);
            let right = asked.iter().all(|(_, values)| values[k]);
            let found = solve(&model, &|| false).unwrap().answers;
            assert_eq!(found.len(), usize::from(right), "{round}: {:?}", choices[k]);
            for (lit, values) in found.iter().flat_map(|_| &shown) {
                assert_eq!(found[0].holds(*lit), values[k], "{round}: {lit}");
            }
            seen.insert(right);
        }
    }
    assert_eq!(seen.len(), 2);
}

/// "It holds wherever these do" can be missed, but it is never wrong.
#[test]
fn what_follows_from_helpers_follows() {
    let watch = Watch::new(&|| false);
    let model = Builder::new(&watch);
    let [a, b, c] = [(); 3].map(|()| model.bool());
    let both = model.and(&[a, b]).unwrap();
    let all = model.and(&[a, b, c]).unwrap();
    let some = model.or(&[a, -c]).unwrap();
    for (from, to, follows) in [
        (vec![both], a, true),
        (vec![all], b, true),
        (vec![all], both, true),
        (vec![all], some, false),
        (vec![a], a, true),
        (vec![a], both, false),
        (vec![b, all], c, true),
        (vec![-some], -a, true),
        (vec![-some], c, true),
        (vec![-some], -c, false),
        (vec![some], a, false),
        (vec![-both], -a, false),
        (vec![], YES, true),
        (vec![], NO, false),
        (vec![NO], b, true),
        (vec![both, a], -b, false),
    ] {
        assert_eq!(model.implies(&from, to), follows, "{from:?} to {to}");
    }

    let mut random = Random(3);
    let mut found = 0;
    for round in 0..300 {
        let model = Builder::new(&watch);
        let choices = every_choice(&[(0, 1); 3]);
        let truths = (0..3).map(|at| {
            let values = choices.iter().map(|one| one[at] == 1);
            (model.bool(), values.collect())
        });
        let sums = vec![(Sum::known(0), vec![0; choices.len()])];
        let mut built = Built {
            truths: truths.collect(),
            sums,
        };
        for _ in 0..8 {
            built.grow(&model, &mut random).unwrap();
        }
        for _ in 0..50 {
            let from = random.some(2, |random| built.truth(random));
            let (lit, to) = built.truth(&mut random);
            let lits: Vec<_> = from.iter().map(|one| one.0).collect();
            if model.implies(&lits, lit) {
                let wrong = |&k: &usize| from.iter().all(|one| one.1[k]) && !to[k];
                assert_eq!((0..choices.len()).find(wrong), None, "{round}");
                found += 1;
            }
        }
    }
    assert!(found > 1000, "{found}");
}

#[test]
fn numbers_that_are_too_large_are_refused() {
    let watch = Watch::new(&|| false);
    let model = Builder::new(&watch);
    let refused = |result: Result<Sum>| match result {
        Ok(_) => false,
        Err(Halt::CannotSay(_)) => true,
        Err(other) => panic!("{other:?}"),
    };
    let text = |halt: Halt| match halt {
        Halt::CannotSay(text) => text,
        other => panic!("{other:?}"),
    };
    for (low, high, too_many) in [
        (-50_000, 50_000, false),
        (400_000, 500_000, false),
        (-50_000, 50_001, true),
        (0, 100_001, true),
    ] {
        assert_eq!(refused(model.fresh(low, high)), too_many, "{low} to {high}");
    }
    assert_eq!(
        text(model.fresh(0, 100_001).err().unwrap()),
        "A number in this rule could have more values than can be looked at."
    );
    let one = model.fresh(-1, 1).unwrap();
    for (times, too_large) in [(1_000_000_000, false), (1_000_000_001, true)] {
        for times in [times, -times] {
            assert_eq!(
                refused(model.add(&[(times, one.clone())])),
                too_large,
                "{times}"
            );
            assert_eq!(
                refused(model.add(&[(times, Sum::known(1))])),
                too_large,
                "{times}"
            );
        }
    }
    // It can lie far away on one side only.
    for (low, high) in [(0, 1), (-1, 0)] {
        let one = model.fresh(low, high).unwrap();
        for times in [1_000_000_001, -1_000_000_001] {
            assert!(refused(model.add(&[(times, one.clone())])), "{times}");
        }
    }
    // Every number is small, but there are too many of them.
    let model = Builder::new(&watch);
    model.int(0, (1 << 27) - 1).unwrap();
    model.int(5, 6).unwrap();
    assert_eq!(
        text(model.int(5, 6).unwrap_err()),
        "The numbers in the rules could have more values together than can be looked at."
    );

    let conditions = (0..=2_000_000).find_map(|_| model.say(Condition::Or(vec![YES])).err());
    assert_eq!(
        text(conditions.unwrap()),
        "This takes more conditions than the solver can hold."
    );
}
