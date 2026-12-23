//! Leaves out and shortens conditions before the solver sees them.
use super::builder::{Builder, Distinct, Halves, small};
use indexmap::IndexMap;
use logic_grids_solver::{Comparison, Condition, Integer, Literal, Model, Op};
use std::collections::{HashMap, HashSet};

/// Gives the solver what it needs of everything that was taken down.
pub fn finish(builder: Builder) -> Model {
    let (all, show) = (builder.conditions.into_inner(), builder.show.into_inner());
    let mut ints = builder.ints.into_inner();
    let needed = needed(&all, &show, &builder.helpers.into_inner());
    let conditions = settle(all, &needed, &mut ints, &builder.distincts.into_inner());
    Model {
        bools: builder.bools.get(),
        ints,
        show,
        conditions,
    }
}

/// The positions of the conditions that something leans on. The others are halves of a helper's
/// meaning, and can be left out.
///
/// A condition leans on "when the helper is true, …" where a true helper helps to satisfy it, and
/// on the other half where a false one does. What the player sees stays the same, because a helper
/// can always be given the value that a left-out half asks for.
fn needed(
    conditions: &[Condition],
    show: &[Literal],
    helpers: &HashMap<Literal, Halves>,
) -> Vec<usize> {
    let mut owner = vec![None; conditions.len()];
    for (&lit, halves) in helpers {
        for &condition in halves.iter().flatten() {
            owner[condition] = Some(lit);
        }
    }
    let mut kept = vec![false; conditions.len()];
    let mut queue: Vec<_> = (0..conditions.len())
        .filter(|&k| owner[k].is_none())
        .collect();
    let mut wanted = HashSet::new();
    let mut lean = |lit: Literal, queue: &mut Vec<usize>| {
        if wanted.insert(lit)
            && let Some(halves) = helpers.get(&lit.abs())
        {
            queue.extend(&halves[usize::from(lit < 0)]);
        }
    };
    for &lit in show {
        lean(lit, &mut queue);
        lean(-lit, &mut queue);
    }
    while let Some(k) = queue.pop() {
        if kept[k] {
            continue;
        }
        kept[k] = true;
        for lit in leans_on(&conditions[k]) {
            if Some(lit.abs()) != owner[k] {
                lean(lit, &mut queue);
            }
        }
    }
    (0..conditions.len()).filter(|&k| kept[k]).collect()
}

/// The literals that help to satisfy a condition when they are true.
fn leans_on(condition: &Condition) -> Vec<Literal> {
    let both = |lit: Literal| [lit, -lit];
    let compared = |up: Vec<Literal>, compare: &Comparison| {
        let down: Vec<_> = up.iter().map(|lit| -lit).collect();
        let mut all = vec![];
        if compare.op != Op::AtMost {
            all.extend(up);
        }
        if compare.op != Op::AtLeast {
            all.extend(down);
        }
        all.extend(compare.when.map(|when| -when));
        all
    };
    match condition {
        Condition::Or(list) => list.clone(),
        Condition::Count(list, compare) => compared(list.clone(), compare),
        Condition::Sum(list, _, compare) => {
            let up = list
                .iter()
                .map(|&(times, lit)| if times > 0 { lit } else { -lit });
            compared(up.collect(), compare)
        }
        &Condition::Is(lit, ..) => both(lit).into(),
        Condition::Different(_) => vec![],
        Condition::Machine { of: list, .. } | Condition::Connected { places: list, .. } => {
            list.iter().copied().flat_map(both).collect()
        }
        Condition::Loop { links, .. }
        | Condition::Areas { walls: links, .. }
        | Condition::Totals { walls: links, .. } => {
            links.iter().flat_map(|&(_, _, lit)| both(lit)).collect()
        }
        Condition::Together { walls, pairs, .. } => {
            let lits = walls.iter().chain(pairs).map(|&(_, _, lit)| lit);
            lits.flat_map(both).collect()
        }
        Condition::Shapes { walls, same, .. } => {
            let walls = walls.iter().map(|&(_, _, lit)| lit);
            let lits = walls.chain(same.iter().map(|&(_, _, lit)| lit));
            lits.flat_map(both).collect()
        }
    }
}

/// What is left of a condition.
enum Left {
    /// It holds in any case.
    Nothing,
    AsItWas,
    Shorter(Condition),
}

/// Works out what is certain before the search starts, and says the rest more plainly. A helper that
/// must be true disappears from the conditions that wait for it, and numbers get narrower ranges.
///
/// Takes all conditions with the positions of those that are needed. Gives the conditions, and
/// changes the ranges.
pub fn settle(
    all: Vec<Condition>,
    needed: &[usize],
    ints: &mut [(i32, i32)],
    distincts: &[Distinct],
) -> Vec<Condition> {
    let mut certain = Certain {
        ints: ints
            .iter()
            .map(|&(low, high)| (low.into(), high.into()))
            .collect(),
        lits: IndexMap::new(),
        moved: true,
        clash: false,
    };
    // Those that got shorter, and the position of every one that is still needed.
    let mut shorter: HashMap<usize, Condition> = HashMap::new();
    let mut open = needed.to_vec();
    while certain.moved && !certain.clash {
        certain.moved = false;
        open.retain(
            |&k| match certain.reduce(shorter.get(&k).unwrap_or(&all[k])) {
                Left::Nothing => false,
                Left::AsItWas => true,
                Left::Shorter(condition) => {
                    shorter.insert(k, condition);
                    true
                }
            },
        );
    }
    let mut all: Vec<_> = all.into_iter().map(Some).collect();
    let mut take = |k: usize| all[k].take().expect("every condition is taken once");
    if certain.clash {
        // Conditions that contradict each other stay as they were, and the solver finds that at
        // once.
        return needed.iter().map(|&k| take(k)).collect();
    }

    // The solver has a rule of its own for numbers that all differ. It takes the place of the
    // counts for every value.
    let whole = distincts
        .iter()
        .filter(|one| certain.known(one.lit) == Some(true));
    let whole: Vec<_> = whole.collect();
    let replaced: HashSet<_> = whole.iter().flat_map(|one| &one.says).collect();
    open.retain(|k| !replaced.contains(k));
    let left = open
        .into_iter()
        .map(|k| shorter.remove(&k).unwrap_or_else(|| take(k)));
    let mut left = join_sums(left);
    left.extend(
        whole
            .iter()
            .map(|one| Condition::Different(one.ints.clone())),
    );
    let lits = certain.lits.iter();
    left.extend(lits.map(|(&lit, &on)| Condition::Or(vec![if on { lit } else { -lit }])));
    for (range, &(low, high)) in ints.iter_mut().zip(&certain.ints) {
        *range = (small(low), small(high));
    }
    left
}

struct Certain {
    /// The least and the greatest value of every number.
    ints: Vec<(i64, i64)>,
    lits: IndexMap<Literal, bool>,
    /// Whether anything became certain in this round.
    moved: bool,
    /// Whether the conditions contradict each other.
    clash: bool,
}

impl Certain {
    fn known(&self, lit: Literal) -> Option<bool> {
        let value = self.lits.get(&lit.abs())?;
        Some(*value == (lit > 0))
    }
    fn say(&mut self, lit: Literal) {
        match self.known(lit) {
            Some(true) => {}
            Some(false) => self.clash = true,
            None => {
                self.lits.insert(lit.abs(), lit > 0);
                self.moved = true;
            }
        }
    }
    fn narrow(&mut self, int: Integer, low: i64, high: i64) {
        let range = &mut self.ints[int];
        if low <= range.0 && high >= range.1 {
            return;
        }
        *range = (range.0.max(low), range.1.min(high));
        self.moved = true;
        self.clash |= range.0 > range.1;
    }

    fn reduce(&mut self, condition: &Condition) -> Left {
        match condition {
            Condition::Or(list) => self.reduce_or(list),
            Condition::Sum(lits, ints, compare) => self.reduce_sum(lits, ints, *compare),
            &Condition::Is(lit, int, value) => self.reduce_is(lit, int, value.into()),
            _ => Left::AsItWas,
        }
    }
    fn reduce_or(&mut self, list: &[Literal]) -> Left {
        if list.iter().any(|&lit| self.known(lit) == Some(true)) {
            return Left::Nothing;
        }
        let open = list
            .iter()
            .copied()
            .filter(|&lit| self.known(lit).is_none());
        let left: Vec<_> = open.collect();
        match left[..] {
            [] => self.clash = true,
            [only] => self.say(only),
            _ if left.len() == list.len() => return Left::AsItWas,
            _ => return Left::Shorter(Condition::Or(left)),
        }
        Left::Nothing
    }
    fn reduce_is(&mut self, lit: Literal, int: Integer, value: i64) -> Left {
        let (low, high) = self.ints[int];
        match self.known(lit) {
            _ if value < low || value > high => self.say(-lit),
            _ if low == high => self.say(lit),
            Some(true) => self.narrow(int, value, value),
            Some(false) if value == low => self.narrow(int, low + 1, high),
            Some(false) if value == high => self.narrow(int, low, high - 1),
            _ => return Left::AsItWas,
        }
        Left::Nothing
    }
    fn reduce_sum(
        &mut self,
        lits: &[(i32, Literal)],
        ints: &[(i32, Integer)],
        Comparison { op, target, when }: Comparison,
    ) -> Left {
        let guard = match when.map(|when| self.known(when)) {
            Some(Some(false)) => return Left::Nothing,
            Some(Some(true)) => None,
            _ => when,
        };
        let mut left = vec![];
        let mut rest = i64::from(target);
        let (mut low, mut high) = (0, 0);
        for &(times, lit) in lits {
            let own = i64::from(times);
            match self.known(lit) {
                Some(true) => rest -= own,
                Some(false) => {}
                None => {
                    left.push((times, lit));
                    low += own.min(0);
                    high += own.max(0);
                }
            }
        }
        for &(times, int) in ints {
            let times = i64::from(times);
            let (a, b) = self.ints[int];
            low += (times * a).min(times * b);
            high += (times * a).max(times * b);
        }
        let (always, never) = match op {
            Op::AtMost => (high <= rest, low > rest),
            Op::AtLeast => (low >= rest, high < rest),
            Op::Equal => (low == rest && high == rest, rest < low || rest > high),
        };
        if always {
            return Left::Nothing;
        }
        if never {
            match guard {
                Some(guard) => self.say(-guard),
                None => self.clash = true,
            }
            return Left::Nothing;
        }
        if let (None, [], &[(times @ (1 | -1), int)]) = (guard, &left[..], ints) {
            let value = rest * i64::from(times);
            match (op, times > 0) {
                (Op::Equal, _) => self.narrow(int, value, value),
                (Op::AtMost, true) | (Op::AtLeast, false) => self.narrow(int, i64::MIN, value),
                _ => self.narrow(int, value, i64::MAX),
            }
            return Left::Nothing;
        }
        if left.len() == lits.len() && guard == when {
            return Left::AsItWas;
        }
        // What is left to reach lies between the least and the greatest sum.
        let target = small(rest);
        let compare = Comparison {
            op,
            target,
            when: guard,
        };
        Left::Shorter(Condition::Sum(left, ints.to_vec(), compare))
    }
}

/// "At most" and "at least" of the same sum become "is".
fn join_sums(conditions: impl Iterator<Item = Condition>) -> Vec<Condition> {
    let mut sums = HashMap::new();
    let mut out: Vec<Condition> = vec![];
    for condition in conditions {
        let Condition::Sum(mut lits, mut ints, mut compare) = condition else {
            out.push(condition);
            continue;
        };
        // The same sum can be written with all signs the other way round.
        let first = lits
            .first()
            .map(|one| one.0)
            .or(ints.first().map(|one| one.0));
        if first.is_some_and(|first| first < 0) {
            for times in lits
                .iter_mut()
                .map(|one| &mut one.0)
                .chain(ints.iter_mut().map(|one| &mut one.0))
            {
                *times = -*times;
            }
            compare.target = -compare.target;
            compare.op = match compare.op {
                Op::AtMost => Op::AtLeast,
                Op::AtLeast => Op::AtMost,
                Op::Equal => Op::Equal,
            };
        }
        let key = (lits.clone(), ints.clone(), compare.target, compare.when);
        let next = out.len();
        let k = *sums.entry(key).or_insert(next);
        if let Some(Condition::Sum(_, _, other)) = out.get_mut(k) {
            if other.op != compare.op {
                other.op = Op::Equal;
            }
        } else {
            out.push(Condition::Sum(lits, ints, compare));
        }
    }
    out
}
