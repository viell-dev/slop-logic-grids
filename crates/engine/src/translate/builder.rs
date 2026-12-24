//! Takes down the conditions for the solver.
use indexmap::{IndexMap, IndexSet};
use logic_grids_rules::{Halt, Result, Watch};
use logic_grids_solver::{Comparison, Condition, Integer, Literal, Op};
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::hash::Hash;
use std::rc::Rc;

/// The first yes-or-no value of the solver is always yes.
pub const YES: Literal = 1;
pub const NO: Literal = -YES;

/// The solver counts up to here.
const LARGEST: i128 = 1_000_000_000;
/// It looks at every value that a number could have.
const MOST_VALUES: i64 = 100_000;
/// All numbers together can have so many.
const MOST_VALUES_IN_ALL: i64 = 1 << 27;
const MOST_CONDITIONS: usize = 2_000_000;

/// A number that the solver finds: `k` and the terms. `there` tells whether there is a number at
/// all.
#[derive(Clone, Debug)]
pub struct Sum {
    pub k: i64,
    pub terms: Rc<Terms>,
    /// The least and the greatest value it can have. Without terms, both are `k`.
    pub low: i64,
    pub high: i64,
    pub there: Literal,
}

/// What tells a sum from others. The range is not part of it, because the same sum can be known to lie
/// in a narrower one.
pub type SumKey = (i64, Rc<Terms>, Literal);

/// Numbers and yes-or-no values of the solver, each times its factor. A yes counts as 1.
#[derive(Debug, Default, PartialEq, Eq, Hash)]
pub struct Terms {
    pub ints: Vec<(i32, Integer)>,
    /// These literals are never negative.
    pub lits: Vec<(i32, Literal)>,
}

impl Sum {
    pub fn known(k: i64) -> Self {
        Self {
            k,
            terms: Rc::default(),
            low: k,
            high: k,
            there: YES,
        }
    }
    pub fn of_truth(lit: Literal) -> Self {
        if lit.abs() == YES {
            return Self::known((lit == YES).into());
        }
        let terms = Terms {
            ints: vec![],
            lits: vec![(lit.signum(), lit.abs())],
        };
        Self {
            k: (lit < 0).into(),
            terms: terms.into(),
            low: 0,
            high: 1,
            there: YES,
        }
    }
    pub fn key(&self) -> SumKey {
        (self.k, self.terms.clone(), self.there)
    }
    /// Whether it doesn't depend on the answer.
    pub fn is_known(&self) -> bool {
        self.terms.ints.is_empty() && self.terms.lits.is_empty()
    }
    /// The same number, but whether it is there is up to this literal.
    pub fn with(&self, there: Literal) -> Self {
        Self {
            there,
            ..self.clone()
        }
    }
    /// The same number, for whoever knows that it is there.
    pub fn given(&self) -> Self {
        self.with(YES)
    }
}

/// What was made before, so that nothing is said twice.
pub struct Kept<K, V>(RefCell<HashMap<K, V>>);

impl<K, V> Default for Kept<K, V> {
    fn default() -> Self {
        Self(RefCell::default())
    }
}
impl<K: Eq + Hash, V: Clone> Kept<K, V> {
    pub fn get(&self, key: &K) -> Option<V> {
        self.0.borrow().get(key).cloned()
    }
    pub fn or_make(&self, key: K, make: impl FnOnce() -> Result<V>) -> Result<V> {
        if let Some(known) = self.get(&key) {
            return Ok(known);
        }
        let made = make()?;
        self.0.borrow_mut().insert(key, made.clone());
        Ok(made)
    }
}

/// The positions of the conditions that say what follows when a helper is true, and when it is
/// false.
pub type Halves = [Vec<usize>; 2];

/// Numbers that all differ whenever `lit` holds.
#[derive(Debug)]
pub struct Distinct {
    pub lit: Literal,
    pub ints: Vec<Integer>,
    /// The positions of the conditions that say so value by value.
    pub says: Vec<usize>,
}

/// Takes down conditions, and makes the literals and numbers that they are about. A helper is a
/// literal that stands for something else, such as "both of these".
pub struct Builder<'a> {
    pub watch: &'a Watch<'a>,
    pub bools: Cell<i32>,
    pub ints: RefCell<Vec<(i32, i32)>>,
    pub show: RefCell<Vec<Literal>>,
    pub conditions: RefCell<Vec<Condition>>,
    pub helpers: RefCell<HashMap<Literal, Halves>>,
    pub distincts: RefCell<Vec<Distinct>>,
    values: Cell<i64>,
    is: Kept<(Integer, i32), Literal>,
    and: Kept<Vec<Literal>, Literal>,
    at_most: Kept<(i64, Rc<Terms>), Literal>,
    only: Kept<(Literal, i64, Rc<Terms>), Sum>,
    as_int: Kept<(i64, Rc<Terms>), Integer>,
}

/// Sums are kept smaller than what the solver can count.
pub fn small(number: impl TryInto<i32>) -> i32 {
    number
        .try_into()
        .unwrap_or_else(|_| unreachable!("every sum has been looked at"))
}

impl<'a> Builder<'a> {
    pub fn new(watch: &'a Watch<'a>) -> Self {
        Self {
            watch,
            bools: Cell::new(YES),
            ints: RefCell::default(),
            show: RefCell::default(),
            conditions: RefCell::new(vec![Condition::Or(vec![YES])]),
            helpers: RefCell::default(),
            distincts: RefCell::default(),
            values: Cell::new(0),
            is: Kept::default(),
            and: Kept::default(),
            at_most: Kept::default(),
            only: Kept::default(),
            as_int: Kept::default(),
        }
    }

    /// Gives the position of the condition.
    pub fn say(&self, condition: Condition) -> Result<usize> {
        self.watch.step()?;
        let mut conditions = self.conditions.borrow_mut();
        if conditions.len() >= MOST_CONDITIONS {
            return Err(Halt::CannotSay(
                "This takes more conditions than the solver can hold.",
            ));
        }
        conditions.push(condition);
        Ok(conditions.len() - 1)
    }
    /// One of these has to hold.
    pub fn require(&self, any_of: &[Literal]) -> Result<()> {
        if !any_of.contains(&YES) {
            let open = any_of.iter().copied().filter(|&lit| lit != NO);
            self.say(Condition::Or(open.collect()))?;
        }
        Ok(())
    }

    pub fn bool(&self) -> Literal {
        self.bools.set(self.bools.get() + 1);
        self.bools.get()
    }
    pub fn int(&self, low: i64, high: i64) -> Result<Integer> {
        self.values.set(self.values.get() + high - low);
        if self.values.get() > MOST_VALUES_IN_ALL {
            return Err(Halt::CannotSay(
                "The numbers in the rules could have more values together than can be looked at.",
            ));
        }
        let mut ints = self.ints.borrow_mut();
        ints.push((small(low), small(high)));
        Ok(ints.len() - 1)
    }
    fn range(&self, int: Integer) -> (i64, i64) {
        let (low, high) = self.ints.borrow()[int];
        (low.into(), high.into())
    }

    /// "This number has this value."
    pub fn is(&self, int: Integer, value: i64) -> Result<Literal> {
        let (low, high) = self.range(int);
        if value < low || value > high {
            return Ok(NO);
        }
        if low == high {
            return Ok(YES);
        }
        let value = small(value);
        self.is.or_make((int, value), || {
            let lit = self.bool();
            self.say(Condition::Is(lit, int, value))?;
            Ok(lit)
        })
    }

    pub fn and(&self, list: &[Literal]) -> Result<Literal> {
        let mut all = IndexSet::new();
        for &lit in list {
            if lit == NO || all.contains(&-lit) {
                return Ok(NO);
            }
            if lit != YES {
                all.insert(lit);
            }
        }
        let parts: Vec<_> = all.into_iter().collect();
        let (last, before) = match &parts[..] {
            [] => return Ok(YES),
            &[only] => return Ok(only),
            [before @ .., last] => (*last, before),
        };
        let sorted = |of: &[Literal]| {
            let mut of = of.to_vec();
            of.sort_unstable();
            of
        };
        self.and.or_make(sorted(&parts), || {
            // A list that is one longer than an earlier one builds on it, as with the cells that
            // are seen along a line.
            let shorter = self.and.get(&sorted(before));
            let from = shorter.map_or_else(|| parts.clone(), |shorter| vec![shorter, last]);
            let lit = self.bool();
            let each = from
                .iter()
                .map(|&part| self.say(Condition::Or(vec![-lit, part])));
            let if_true = each.collect::<Result<_>>()?;
            let back = from.iter().map(|part| -part);
            let if_false = self.say(Condition::Or([lit].into_iter().chain(back).collect()))?;
            self.helper(lit, [if_true, vec![if_false]]);
            Ok(lit)
        })
    }
    pub fn or(&self, list: &[Literal]) -> Result<Literal> {
        let not: Vec<_> = list.iter().map(|lit| -lit).collect();
        Ok(-self.and(&not)?)
    }
    /// Whether something holds wherever all of these do, as far as the helpers say so.
    pub fn implies(&self, all: &[Literal], other: Literal) -> bool {
        let (helpers, conditions) = (self.helpers.borrow(), self.conditions.borrow());
        let mut known: IndexSet<_> = all.iter().copied().collect();
        let mut next = 0;
        while let Some(&lit) = known.get_index(next) {
            if lit == NO || lit == other {
                return true;
            }
            next += 1;
            let halves = helpers.get(&lit.abs());
            let says = halves.map(|[if_true, if_false]| if lit > 0 { if_true } else { if_false });
            for &position in says.into_iter().flatten() {
                if let Condition::Or(parts) = &conditions[position]
                    && let [a, b] = parts[..]
                {
                    known.extend((a == -lit).then_some(b));
                    known.extend((b == -lit).then_some(a));
                }
            }
        }
        other == YES
    }
    /// Literals of which one has to hold if this one does, and at most about so many.
    pub fn ways(&self, lit: Literal, most: usize) -> Vec<Literal> {
        let (helpers, conditions) = (self.helpers.borrow(), self.conditions.borrow());
        let mut ways = IndexSet::from([lit]);
        let mut next = 0;
        while ways.len() < most
            && let Some(&lit) = ways.get_index(next)
        {
            let halves = helpers.get(&lit.abs());
            let says = halves.map(|[if_true, if_false]| if lit > 0 { if_true } else { if_false });
            if let Some(&[position]) = says.map(|says| &says[..])
                && let Condition::Or(parts) = &conditions[position]
            {
                ways.shift_remove_index(next);
                ways.extend(parts.iter().copied().filter(|&part| part != -lit));
            } else {
                next += 1;
            }
        }
        ways.into_iter().collect()
    }
    /// Tells what a helper means.
    pub fn helper(&self, lit: Literal, halves: Halves) {
        self.helpers.borrow_mut().insert(lit, halves);
    }

    pub fn of_int(&self, int: Integer) -> Sum {
        let (low, high) = self.range(int);
        if low == high {
            return Sum::known(low);
        }
        let terms = Terms {
            ints: vec![(1, int)],
            lits: vec![],
        };
        Sum {
            k: 0,
            terms: terms.into(),
            low,
            high,
            there: YES,
        }
    }
    pub fn fresh(&self, low: i64, high: i64) -> Result<Sum> {
        if high - low > MOST_VALUES {
            return Err(Halt::CannotSay(
                "A number in this rule could have more values than can be looked at.",
            ));
        }
        Ok(self.of_int(self.int(low, high)?))
    }

    /// One number of the solver that is a sum.
    pub fn as_int(&self, sum: &Sum) -> Result<Integer> {
        let &Sum {
            k,
            ref terms,
            low,
            high,
            ..
        } = sum;
        if let (0, &[(1, int)], []) = (k, &terms.ints[..], &terms.lits[..]) {
            return Ok(int);
        }
        self.as_int.or_make((k, terms.clone()), || {
            let int = self.int(low, high)?;
            match (&terms.ints[..], &terms.lits[..], low, high) {
                ([], &[(times, lit)], 0, 1) => {
                    self.say(Condition::Is(times * lit, int, 1))?;
                }
                _ if low == high => {}
                _ => {
                    let apart = self.add(&[(1, self.of_int(int)), (-1, sum.given())])?;
                    self.compare(&apart, Op::Equal, 0, None)?;
                }
            }
            Ok(int)
        })
    }

    /// Adds sums, each times its factor. The result is there when all of them are.
    pub fn add(&self, list: &[(i64, Sum)]) -> Result<Sum> {
        let mut k = 0i128;
        let mut ints: IndexMap<Integer, i128> = IndexMap::new();
        let mut lits: IndexMap<Literal, i128> = IndexMap::new();
        for (times, sum) in list {
            let times = i128::from(*times);
            k += times * i128::from(sum.k);
            for &(own, int) in &sum.terms.ints {
                *ints.entry(int).or_default() += times * i128::from(own);
            }
            for &(own, lit) in &sum.terms.lits {
                *lits.entry(lit).or_default() += times * i128::from(own);
            }
        }
        ints.retain(|_, times| *times != 0);
        lits.retain(|_, times| *times != 0);
        let (mut low, mut high) = (k, k);
        for (&int, times) in &ints {
            let (a, b) = self.range(int);
            let ends = [times * i128::from(a), times * i128::from(b)];
            low += ends[0].min(ends[1]);
            high += ends[0].max(ends[1]);
        }
        for &times in lits.values() {
            low += times.min(0);
            high += times.max(0);
        }
        if (-low).max(high).max(k.abs()) > LARGEST {
            return Err(Halt::TOO_LARGE);
        }
        let terms = Terms {
            ints: ints
                .iter()
                .map(|(&int, &times)| (small(times), int))
                .collect(),
            lits: lits
                .iter()
                .map(|(&lit, &times)| (small(times), lit))
                .collect(),
        };
        let there: Vec<_> = list.iter().map(|(_, sum)| sum.there).collect();
        Ok(Sum {
            k: small(k).into(),
            terms: terms.into(),
            low: small(low).into(),
            high: small(high).into(),
            there: self.and(&there)?,
        })
    }

    /// Asks for a sum to compare like this with a number, whenever `when` holds.
    pub fn compare(&self, sum: &Sum, op: Op, to: i64, when: Option<Literal>) -> Result<usize> {
        let Terms { ints, lits } = &*sum.terms;
        let target = small(to - sum.k);
        let compare = Comparison { op, target, when };
        self.say(Condition::Sum(lits.clone(), ints.clone(), compare))
    }

    /// "It is at most `to`", of a sum that is there.
    pub fn at_most(&self, sum: &Sum, to: i64) -> Result<Literal> {
        if sum.high <= to {
            return Ok(YES);
        }
        if sum.low > to {
            return Ok(NO);
        }
        if let ([], &[(times, lit)]) = (&sum.terms.ints[..], &sum.terms.lits[..]) {
            return Ok(if times > 0 { -lit } else { lit });
        }
        self.at_most.or_make((to - sum.k, sum.terms.clone()), || {
            let lit = self.bool();
            let if_true = self.compare(sum, Op::AtMost, to, Some(lit))?;
            let if_false = self.compare(sum, Op::AtLeast, to + 1, Some(-lit))?;
            self.helper(lit, [vec![if_true], vec![if_false]]);
            Ok(lit)
        })
    }
    /// "It is `to`", of a sum that is there.
    pub fn equals(&self, sum: &Sum, to: i64) -> Result<Literal> {
        if to < sum.low || to > sum.high {
            return Ok(NO);
        }
        if let (&[(times, int)], []) = (&sum.terms.ints[..], &sum.terms.lits[..]) {
            let (rest, times) = (to - sum.k, i64::from(times));
            return if rest % times == 0 {
                self.is(int, rest / times)
            } else {
                Ok(NO)
            };
        }
        let at_most = self.at_most(sum, to)?;
        self.and(&[
            at_most,
            self.at_most(&self.add(&[(-1, sum.clone())])?, -to)?,
        ])
    }

    /// The sum when `lit` holds, otherwise 0.
    pub fn only(&self, lit: Literal, sum: &Sum) -> Result<Sum> {
        if lit == YES {
            return Ok(sum.clone());
        }
        if lit == NO {
            return Ok(Sum::known(0));
        }
        match (sum.k, &sum.terms.ints[..], &sum.terms.lits[..]) {
            (k, [], []) => return self.add(&[(k, Sum::of_truth(lit))]),
            (0, [], &[(times, own)]) => {
                return self.add(&[(times.into(), Sum::of_truth(self.and(&[lit, own])?))]);
            }
            _ => {}
        }
        self.only.or_make((lit, sum.k, sum.terms.clone()), || {
            let out = self.fresh(sum.low.min(0), sum.high.max(0))?;
            let apart = self.add(&[(1, out.clone()), (-1, sum.given())])?;
            self.compare(&apart, Op::Equal, 0, Some(lit))?;
            self.compare(&out, Op::Equal, 0, Some(-lit))?;
            Ok(out)
        })
    }
}
