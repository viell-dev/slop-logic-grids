//! The mode in which a yes or no is a literal of the solver, and a number a sum.
use super::builder::{Builder, Distinct, Kept, NO, Sum, SumKey, YES};
use super::pairs::{Choice, Pairs};
use super::shapes::{self, Group};
use super::webs::{Web, Whole, spread};
use indexmap::IndexMap;
use logic_grids_rules::{
    AskedPart, Comparison, Counted, Entry, Extreme, Grid, How, Layer, Member, Mode, Node, Place,
    Puzzle, Read, Result, Step, Term, Way, WebLink,
};
use logic_grids_solver::{Condition, Integer, Link, Literal, Op};
use std::rc::Rc;

/// Counting value by value pays off only for few values.
const FEW_VALUES: i64 = 40;
/// Up to how many other places are asked about one by one to add something up in an area.
const FEW_PLACES: usize = 8;

/// Where the solver keeps what stands on a place.
pub enum Held {
    Printed(Entry),
    Truth(Literal),
    Number {
        int: Integer,
        there: Literal,
        /// The literal of every value that the layer can hold, in the same order.
        values: Vec<Literal>,
    },
}

/// A yes or no.
#[derive(Clone)]
pub enum Truth {
    Is(Literal),
    Near(Near),
}

/// "One place lies in the same part of a web as another one, and `rest` holds", or its opposite. It
/// is kept like this as long as possible. Something that is added up over a whole part takes the
/// solver one condition for all its places, while asking about two single places takes many.
#[derive(Clone)]
pub struct Near {
    web: Rc<Web>,
    from: usize,
    to: usize,
    rest: Literal,
    not: bool,
}

pub struct Open<'a> {
    pub model: Builder<'a>,
    puzzle: &'a Puzzle,
    /// By the position of the layer and the number of the place. Nothing where the layer doesn't
    /// lie.
    pub held: Vec<Vec<Option<Held>>>,
    /// Finds shorter ways, if they are wanted.
    pairs: Option<Pairs<'a>>,
    divided: Kept<(i64, SumKey), (Sum, Sum)>,
    /// Whether every part of one web lies in one part of another.
    splits: Kept<(*const Web, *const Web), bool>,
    /// By the places that are on, the links and whether they are exact.
    webs: Kept<(Vec<Literal>, Vec<Link>, bool), Rc<Web>>,
}

type Item = Counted<Truth, Sum>;

impl<'a> Open<'a> {
    pub fn new(puzzle: &'a Puzzle, model: Builder<'a>, short: bool) -> Result<Self> {
        let hold = |layer: &Layer| {
            let places = layer.lies.iter().enumerate();
            let held = places.map(|(k, &lies)| lies.then(|| hold(&model, layer, k)).transpose());
            held.collect::<Result<Vec<_>>>()
        };
        Ok(Self {
            held: puzzle.layers().iter().map(hold).collect::<Result<_>>()?,
            model,
            puzzle,
            pairs: short.then(|| Pairs::new(puzzle)),
            divided: Kept::default(),
            splits: Kept::default(),
            webs: Kept::default(),
        })
    }

    /// Something has to hold wherever `on` does.
    pub fn require(&self, on: &Truth, holds: &Truth) -> Result<()> {
        let not_on = -self.settle(on)?;
        self.model.require(&[not_on, self.settle(holds)?])
    }

    /// All that a place can hold.
    fn choices(&self, (layer, index): (usize, usize)) -> Result<Vec<Choice>> {
        let truth = |yes: bool, lit: Literal| (Some(Entry::Truth(yes)), lit);
        match &self.held[layer][index] {
            None => unreachable!("only places of the layer are read"),
            Some(Held::Printed(entry)) => Ok(vec![(Some(*entry), YES)]),
            &Some(Held::Truth(lit)) => Ok(vec![truth(false, -lit), truth(true, lit)]),
            Some(Held::Number { there, values, .. }) => {
                let numbers = self.puzzle.layers()[layer]
                    .values
                    .iter()
                    .flatten()
                    .zip(values);
                let numbers = numbers.map(|(&number, &is)| {
                    Ok((Some(Entry::Number(number)), self.model.and(&[*there, is])?))
                });
                let nothing = (*there != YES).then_some(Ok((None, -there)));
                nothing.into_iter().chain(numbers).collect()
            }
        }
    }

    /// Asks about the two places after all.
    pub fn settle(&self, truth: &Truth) -> Result<Literal> {
        match truth {
            Truth::Is(lit) => Ok(*lit),
            Truth::Near(near) => {
                let Near {
                    web,
                    from,
                    to,
                    rest,
                    not,
                } = near;
                let together = web.together(&self.model, *from, *to)?;
                let lit = self.model.and(&[together, *rest])?;
                Ok(if *not { -lit } else { lit })
            }
        }
    }
    fn settle_all(&self, list: &[Truth]) -> Result<Vec<Literal>> {
        list.iter().map(|one| self.settle(one)).collect()
    }

    /// That every one of these holds, which all say that something does not. Many about the part of
    /// one place are counted there.
    fn all_not(&self, nears: Vec<Near>) -> Result<Vec<Literal>> {
        let groups = by_part(nears, |near| near);
        let none = groups.into_iter().map(|group| {
            let (web, from) = (&group[0].web, group[0].from);
            if let [alone] = &group[..] {
                return self.settle(&Truth::Near(alone.clone()));
            }
            let amounts = group.iter().map(|near| (near.to, Sum::of_truth(near.rest)));
            let sum = self.over(amounts, web, from)?;
            self.model
                .or(&[-web.on[from], self.model.at_most(&sum, 0)?])
        });
        none.collect()
    }
    /// Adds up amounts in the part of a place that is on.
    fn over(
        &self,
        list: impl Iterator<Item = (usize, Sum)>,
        web: &Web,
        from: usize,
    ) -> Result<Sum> {
        let mut amounts: IndexMap<usize, Sum> = IndexMap::new();
        for (to, is) in list {
            let sum = match amounts.get(&to) {
                None => is,
                Some(before) => self.model.add(&[(1, before.clone()), (1, is)])?,
            };
            amounts.insert(to, sum);
        }
        web.total(&self.model, &amounts.into_iter().collect::<Vec<_>>(), from)
    }

    /// Whether every number that counts is there.
    fn all_there<'b>(&self, list: impl Iterator<Item = (&'b Truth, &'b Sum)>) -> Result<Literal> {
        let there = list.map(|(on, is)| self.or(&[self.not(on.clone()), Truth::Is(is.there)]));
        self.settle(&self.and(&there.collect::<Result<Vec<_>>>()?)?)
    }
    fn all_of_them_there(&self, list: &[Item]) -> Result<Literal> {
        self.all_there(list.iter().map(|one| (&one.on, &one.is)))
    }

    /// Compares two numbers that are there.
    fn compared(&self, op: Comparison, a: &Sum, b: &Sum) -> Result<Literal> {
        let model = &self.model;
        let apart = model.add(&[(1, a.given()), (-1, b.given())])?;
        let back = || model.add(&[(-1, apart.clone())]);
        match op {
            Comparison::Equal => model.equals(&apart, 0),
            Comparison::Unequal => Ok(-model.equals(&apart, 0)?),
            Comparison::AtMost => model.at_most(&apart, 0),
            Comparison::Less => model.at_most(&apart, -1),
            Comparison::AtLeast => model.at_most(&back()?, 0),
            Comparison::More => model.at_most(&back()?, -1),
        }
    }

    /// The same cells, if they are always the same ones, or all lie in one area.
    fn group(&self, members: &[Member<Truth>]) -> Result<Option<Group>> {
        let mut cells = vec![];
        let mut area: Option<(&Rc<Web>, usize)> = None;
        for Member { place, on } in members {
            match on {
                Truth::Is(NO) => continue,
                Truth::Is(YES) if area.is_none() => {}
                Truth::Near(Near {
                    web,
                    from,
                    to,
                    rest: YES,
                    not: false,
                }) if *to == place.index
                    && area.map_or(cells.is_empty(), |(own, of)| {
                        Rc::ptr_eq(own, web) && of == *from
                    }) =>
                {
                    area = Some((web, *from));
                }
                _ => return Ok(None),
            }
            cells.push(place.index);
        }
        cells.sort_unstable();
        if cells.windows(2).any(|two| two[0] == two[1]) {
            return Ok(None);
        }
        let Some((web, of)) = area else {
            return Ok(Some(Group::Fixed(cells)));
        };
        let mut without = vec![];
        for cell in 0..web.on.len() {
            if cells.binary_search(&cell).is_err() && web.near(&self.model, of, cell)? {
                without.push(cell);
            }
        }
        let web = web.clone();
        Ok(Some(Group::Area { web, of, without }))
    }

    fn spread(&self, start: &[Truth], steps: &[Step<Truth>], exact: bool) -> Result<Vec<Sum>> {
        let start = self.settle_all(start)?;
        let steps = steps.iter().map(
            |&Step {
                 from,
                 to,
                 ref holds,
             }| {
                Ok(Step {
                    from,
                    to,
                    holds: self.settle(holds)?,
                })
            },
        );
        spread(
            &self.model,
            &start,
            &steps.collect::<Result<Vec<_>>>()?,
            exact,
        )
    }
}

/// Makes what a place of a layer can hold.
fn hold(model: &Builder, layer: &Layer, index: usize) -> Result<Held> {
    if let Some(printed) = layer.known[index] {
        return Ok(Held::Printed(printed));
    }
    let show = |lit: Literal| {
        if !layer.hidden && lit != YES {
            model.show.borrow_mut().push(lit);
        }
    };
    let Some(numbers) = &layer.values else {
        let truth = model.bool();
        show(truth);
        return Ok(Held::Truth(truth));
    };
    let (low, high) = (i64::from(numbers[0]), i64::from(numbers[numbers.len() - 1]));
    let int = model.int(low, high)?;
    let there = if layer.empty { model.bool() } else { YES };
    if there != YES {
        // An empty place has one spelling for the solver, so that it is not mistaken for several.
        model.require(&[there, model.is(int, low)?])?;
        show(there);
    }
    let mut values = vec![];
    let mut next = numbers.iter().copied().map(i64::from).peekable();
    for value in low..=high {
        let is = model.is(int, value)?;
        if next.next_if_eq(&value).is_some() {
            show(is);
            values.push(is);
        } else {
            model.require(&[-is])?;
        }
    }
    Ok(Held::Number { int, there, values })
}

/// Puts together what is about the part of the same place.
fn by_part<T>(list: Vec<T>, near: impl Fn(&T) -> &Near) -> Vec<Vec<T>> {
    let mut parts: IndexMap<*const Web, IndexMap<usize, Vec<T>>> = IndexMap::new();
    for item in list {
        let &Near { ref web, from, .. } = near(&item);
        let own = parts.entry(Rc::as_ptr(web)).or_default();
        own.entry(from).or_default().push(item);
    }
    let groups = parts.into_values().flat_map(IndexMap::into_values);
    groups.collect()
}

/// The least and the greatest value that one of the numbers can have.
fn range(items: &[Item]) -> Option<(i64, i64)> {
    let low = items.iter().map(|one| one.is.low).min()?;
    Some((low, items.iter().map(|one| one.is.high).max()?))
}

impl Mode for Open<'_> {
    type Truth = Truth;
    type Number = Sum;
    type Web = Rc<Web>;

    const LOOSE: bool = true;

    fn step(&self) -> Result<()> {
        self.model.watch.step()
    }
    fn short(&self, node: &Node, env: &[Place]) -> Result<Option<Truth>> {
        let Some(pairs) = &self.pairs else {
            return Ok(None);
        };
        let short = pairs.truth(&self.model, node, env, |place| self.choices(place))?;
        Ok(short.map(Truth::Is))
    }
    fn enough(&self, asked: &[AskedPart<Truth>]) -> Result<Vec<Option<Vec<usize>>>> {
        match &self.pairs {
            None => Ok(vec![None; asked.len()]),
            Some(pairs) => pairs.enough(&self.model, asked),
        }
    }
    fn splits(&self, one: &Rc<Web>, larger: &Rc<Web>) -> Result<bool> {
        if self.pairs.is_none() {
            return Ok(false);
        }
        self.splits
            .or_make((Rc::as_ptr(one), Rc::as_ptr(larger)), || {
                Ok(one.splits(&self.model, larger))
            })
    }
    fn same_shape(
        &self,
        grid: &Grid,
        how: How,
        [first, second]: [&[Member<Truth>]; 2],
    ) -> Result<Option<Truth>> {
        let (Some(first), Some(second)) = (self.group(first)?, self.group(second)?) else {
            return Ok(None);
        };
        let lit = shapes::compare(&self.model, grid, how, [&first, &second])?;
        Ok(lit.map(Truth::Is))
    }

    fn truth(&self, value: bool) -> Truth {
        Truth::Is(if value { YES } else { NO })
    }
    fn known(&self, truth: &Truth) -> Option<bool> {
        match truth {
            Truth::Is(lit) => (lit.abs() == YES).then_some(*lit == YES),
            Truth::Near(Near {
                web,
                from,
                to,
                rest,
                not,
            }) => (from == to && *rest == YES && web.on[*from] == YES).then_some(!not),
        }
    }
    fn not(&self, truth: Truth) -> Truth {
        match truth {
            Truth::Is(lit) => Truth::Is(-lit),
            Truth::Near(near) => Truth::Near(Near {
                not: !near.not,
                ..near
            }),
        }
    }
    fn and(&self, list: &[Truth]) -> Result<Truth> {
        let (mut lits, mut nears) = (vec![], vec![]);
        for one in list {
            match one {
                Truth::Is(lit) => lits.push(*lit),
                Truth::Near(near) => nears.push(near.clone()),
            }
        }
        let lit = self.model.and(&lits)?;
        if lit == NO || nears.is_empty() {
            return Ok(Truth::Is(lit));
        }
        if let [near] = &nears[..] {
            if near.not && lit == YES {
                return Ok(Truth::Near(near.clone()));
            }
            if !near.not {
                let rest = self.model.and(&[near.rest, lit])?;
                return Ok(if rest == NO {
                    Truth::Is(NO)
                } else {
                    Truth::Near(Near {
                        rest,
                        ..near.clone()
                    })
                });
            }
        }
        let (not, near): (Vec<_>, Vec<_>) = nears.into_iter().partition(|near| near.not);
        let mut all = vec![lit];
        for near in near {
            all.push(self.settle(&Truth::Near(near))?);
        }
        all.extend(self.all_not(not)?);
        Ok(Truth::Is(self.model.and(&all)?))
    }
    fn or(&self, list: &[Truth]) -> Result<Truth> {
        let not: Vec<_> = list.iter().map(|one| self.not(one.clone())).collect();
        Ok(self.not(self.and(&not)?))
    }
    fn same(&self, a: Truth, b: Truth) -> Result<Truth> {
        let (a, b) = (self.settle(&a)?, self.settle(&b)?);
        let both = self.model.and(&[a, b])?;
        let neither = self.model.and(&[-a, -b])?;
        Ok(Truth::Is(self.model.or(&[both, neither])?))
    }

    fn number(&self, value: Option<i32>) -> Sum {
        match value {
            Some(value) => Sum::known(value.into()),
            None => Sum::known(0).with(NO),
        }
    }
    fn printed(&self, number: &Sum) -> Option<i64> {
        (number.is_known() && number.there == YES).then_some(number.k)
    }
    fn as_number(&self, truth: Truth) -> Result<Sum> {
        Ok(Sum::of_truth(self.settle(&truth)?))
    }
    fn is_there(&self, number: &Sum) -> Truth {
        Truth::Is(number.there)
    }

    fn total(&self, list: &[Term<Truth, Sum>]) -> Result<Sum> {
        let model = &self.model;
        let (mut nears, mut parts) = (vec![], vec![]);
        for Term { on, times, is } in list {
            match on {
                Truth::Near(near) if !near.not => nears.push((near.clone(), *times, is)),
                _ => parts.push((i64::from(*times), model.only(self.settle(on)?, is)?.given())),
            }
        }
        for group in by_part(nears, |(near, ..)| near) {
            let Near { web, from, .. } = &group[0].0;
            let amounts = group.iter().map(|(near, times, is)| {
                let own = model.only(near.rest, is)?.given();
                Ok((near.to, model.add(&[((*times).into(), own)])?))
            });
            let amounts = amounts.collect::<Result<Vec<_>>>()?;
            let sum = self.over(amounts.into_iter(), web, *from)?;
            parts.push((1, model.only(web.on[*from], &sum)?));
        }
        let sum = model.add(&parts)?;
        Ok(sum.with(self.all_there(list.iter().map(|one| (&one.on, &one.is)))?))
    }

    fn times(&self, a: &Sum, b: &Sum) -> Result<Sum> {
        let model = &self.model;
        let there = model.and(&[a.there, b.there])?;
        if a.is_known() {
            return Ok(model.add(&[(a.k, b.clone())])?.with(there));
        }
        if b.is_known() {
            return Ok(model.add(&[(b.k, a.clone())])?.with(there));
        }
        let (few, other) = if a.high - a.low <= b.high - b.low {
            (a, b)
        } else {
            (b, a)
        };
        let other = other.given();
        let mut parts = vec![];
        if few.terms.ints.is_empty() {
            // A sum of yes or no counts the other number once for each yes.
            for &(times, lit) in &few.terms.lits {
                parts.push((times.into(), model.only(lit, &other)?));
            }
            parts.insert(0, (few.k, other));
        } else {
            // Otherwise one of them is taken value by value, and the other counts that often.
            for value in (few.low..=few.high).filter(|&value| value != 0) {
                parts.push((value, model.only(model.equals(few, value)?, &other)?));
            }
        }
        Ok(model.add(&parts)?.with(there))
    }

    fn either(&self, when: Truth, then: Sum, other: Sum) -> Result<Sum> {
        let model = &self.model;
        let when = self.settle(&when)?;
        if when.abs() == YES {
            return Ok(if when == YES { then } else { other });
        }
        let first = model.and(&[when, then.there])?;
        let there = model.or(&[first, model.and(&[-when, other.there])?])?;
        // Where a number is missing, its value doesn't matter.
        if other.there == NO {
            return Ok(then.with(there));
        }
        if then.there == NO {
            return Ok(other.with(there));
        }
        // The part that both have in common doesn't depend on the choice.
        let common = Sum::known(other.k);
        let rest = |sum: &Sum| model.add(&[(1, sum.given()), (-1, common.clone())]);
        let sum = [
            (1, common.clone()),
            (1, model.only(when, &rest(&then)?)?),
            (1, model.only(-when, &rest(&other)?)?),
        ];
        Ok(model.add(&sum)?.with(there))
    }

    fn divide(&self, number: &Sum, by: i64) -> Result<(Sum, Sum)> {
        let model = &self.model;
        let split = |whole: Sum| {
            let rest = model.add(&[(1, number.given()), (-by, whole.clone())])?;
            let rest = Sum {
                low: rest.low.max(0),
                high: rest.high.min(by - 1),
                there: number.there,
                ..rest
            };
            Ok((whole.with(number.there), rest))
        };
        let (low, high) = (number.low.div_euclid(by), number.high.div_euclid(by));
        if low == high {
            return split(Sum::known(low));
        }
        self.divided.or_make((by, number.key()), || {
            let (whole, rest) = split(model.fresh(low, high)?)?;
            model.compare(&rest, Op::AtLeast, 0, None)?;
            model.compare(&rest, Op::AtMost, by - 1, None)?;
            Ok((whole, rest))
        })
    }

    fn different(&self, list: &[Item]) -> Result<Sum> {
        let model = &self.model;
        let there = self.all_of_them_there(list)?;
        let items = that_count(list);
        let Some((low, high)) = range(&items).filter(|_| there != NO) else {
            return Ok(Sum::known(0).with(there));
        };
        let mut ones = vec![];
        if high - low < FEW_VALUES {
            // Every value counts once if it is there at all.
            for value in low..=high {
                let has = |one: &Item| {
                    self.and(&[one.on.clone(), Truth::Is(model.equals(&one.is, value)?)])
                };
                ones.push(self.or(&items.iter().map(has).collect::<Result<Vec<_>>>()?)?);
            }
        } else {
            // With many values, every number counts that is the first of its kind.
            for (k, one) in items.iter().enumerate() {
                let mut first = vec![one.on.clone()];
                for other in &items[..k] {
                    let same = Truth::Is(self.compared(Comparison::Equal, &other.is, &one.is)?);
                    first.push(self.not(self.and(&[other.on.clone(), same])?));
                }
                ones.push(self.and(&first)?);
            }
        }
        let ones = ones.into_iter().map(|one| Ok((1, self.as_number(one)?)));
        Ok(model.add(&ones.collect::<Result<Vec<_>>>()?)?.with(there))
    }

    fn extreme(&self, which: Extreme, list: &[Item]) -> Result<Sum> {
        let model = &self.model;
        let any: Vec<_> = list.iter().map(|one| one.on.clone()).collect();
        let any = self.settle(&self.or(&any)?)?;
        let there = model.and(&[any, self.all_of_them_there(list)?])?;
        let items = that_count(list);
        let ons = items
            .iter()
            .map(|one| self.settle(&one.on))
            .collect::<Result<Vec<_>>>()?;
        let Some((low, high)) = range(&items).filter(|_| there != NO) else {
            return Ok(self.number(None));
        };
        if let [only] = &items[..] {
            return Ok(only.is.with(there));
        }
        if ons.iter().all(|&on| on == YES) && items.iter().all(|one| one.is.is_known()) {
            let extreme = if which == Extreme::Least { low } else { high };
            return Ok(Sum::known(extreme).with(there));
        }
        // The least of all lies between the least values that they can have, and the same goes for
        // the most.
        let out = model.fresh(low, high)?;
        let beyond = match which {
            Extreme::Least => Comparison::AtMost,
            Extreme::Most => Comparison::AtLeast,
        };
        for (&on, one) in ons.iter().zip(&items) {
            model.require(&[-on, self.compared(beyond, &out, &one.is)?])?;
        }
        // It is one of them, unless there is none.
        let mut one_of = vec![-there];
        for (&on, one) in ons.iter().zip(&items) {
            one_of.push(model.and(&[on, self.compared(Comparison::Equal, &out, &one.is)?])?);
        }
        model.require(&one_of)?;
        Ok(out.with(there))
    }

    fn compare(&self, op: Comparison, a: &Sum, b: &Sum) -> Result<Truth> {
        let there = self.model.and(&[a.there, b.there])?;
        if there == NO {
            return Ok(Truth::Is(NO));
        }
        let holds = self.compared(op, a, b)?;
        Ok(Truth::Is(self.model.and(&[there, holds])?))
    }

    fn distinct(&self, list: &[Item]) -> Result<Truth> {
        let model = &self.model;
        let there = self.all_of_them_there(list)?;
        let items = that_count(list);
        let Some((low, high)) = range(&items).filter(|_| items.len() > 1 && there != NO) else {
            return Ok(Truth::Is(there));
        };
        if high - low >= FEW_VALUES {
            let mut all = vec![Truth::Is(there)];
            for (k, a) in items.iter().enumerate() {
                for b in &items[k + 1..] {
                    let differ = Truth::Is(self.compared(Comparison::Unequal, &a.is, &b.is)?);
                    all.push(self.or(&[self.not(a.on.clone()), self.not(b.on.clone()), differ])?);
                }
            }
            return Ok(Truth::Is(self.settle(&self.and(&all)?)?));
        }
        let mut once = vec![];
        for value in low..=high {
            let has = |one: &Item| {
                let is = Truth::Is(model.equals(&one.is, value)?);
                let on = self.and(&[one.on.clone(), Truth::Is(one.is.there), is])?;
                Ok(Term {
                    on,
                    times: 1,
                    is: Sum::known(1),
                })
            };
            let count = self.total(&items.iter().map(has).collect::<Result<Vec<_>>>()?)?;
            once.push(model.at_most(&count, 1)?);
        }
        let lit = model.and(&once)?;
        // The solver has a rule of its own for numbers that all differ.
        if let Some(ints) = plain_numbers(&items) {
            let helpers = model.helpers.borrow();
            let says = once.iter().filter_map(|one| helpers.get(one));
            let says = says.flat_map(|[if_true, _]| if_true).copied().collect();
            model
                .distincts
                .borrow_mut()
                .push(Distinct { lit, ints, says });
        }
        Ok(Truth::Is(model.and(&[there, lit])?))
    }

    fn value(&self, layer: &Layer, index: usize) -> Result<Read<Truth, Sum>> {
        Ok(match &self.held[layer.index][index] {
            None if layer.values.is_some() => Read::Number(self.number(None)),
            None => Read::Truth(Truth::Is(NO)),
            Some(Held::Printed(Entry::Truth(truth))) => Read::Truth(self.truth(*truth)),
            Some(Held::Printed(Entry::Number(number))) => Read::Number(self.number(Some(*number))),
            Some(Held::Truth(lit)) => Read::Truth(Truth::Is(*lit)),
            Some(Held::Number { int, there, .. }) => {
                Read::Number(self.model.of_int(*int).with(*there))
            }
        })
    }

    fn web(&self, on: &[Truth], links: Vec<WebLink<Truth>>, exact: bool) -> Result<Rc<Web>> {
        let on = self.settle_all(on)?;
        let few = if self.pairs.is_some() { FEW_PLACES } else { 0 };
        let links = links.into_iter();
        let links = links.map(|link| Ok((link.a, link.b, self.settle(&link.joined)?)));
        let links = links.collect::<Result<Vec<_>>>()?;
        self.webs.or_make((on.clone(), links.clone(), exact), || {
            let links = links.into_iter();
            let links = links.map(|(a, b, joined)| WebLink { a, b, joined });
            Ok(Rc::new(Web::new(on, links.collect(), exact, few)))
        })
    }
    fn together(&self, web: &Rc<Web>, a: usize, b: usize) -> Result<Truth> {
        Ok(if web.near(&self.model, a, b)? {
            let web = web.clone();
            Truth::Near(Near {
                web,
                from: a,
                to: b,
                rest: YES,
                not: false,
            })
        } else {
            Truth::Is(NO)
        })
    }
    fn first(&self, web: &Rc<Web>, place: usize) -> Result<Truth> {
        Ok(Truth::Is(web.first(&self.model, place)?))
    }
    fn connected(&self, web: &Rc<Web>, way: Way) -> Result<Truth> {
        let model = &self.model;
        if web.on.iter().all(|&lit| lit == NO) {
            return Ok(Truth::Is(YES));
        }
        // The solver has a fast condition of its own, but it can only be required.
        if way != Way::Required || web.links.iter().any(|link| link.joined != YES) {
            let firsts = (0..web.on.len()).map(|k| Ok((1, Sum::of_truth(web.first(model, k)?))));
            let count = model.add(&firsts.collect::<Result<Vec<_>>>()?)?;
            let whole = model.at_most(&count, 1)?;
            web.say_whole(model, Whole::Asked(whole))?;
            return Ok(Truth::Is(whole));
        }
        let lit = model.bool();
        let places = web.on.iter().map(|&one| model.and(&[lit, one]));
        let places = places.collect::<Result<_>>()?;
        let links = web.links.iter().map(|link| (link.a, link.b)).collect();
        model.say(Condition::Connected { places, links })?;
        web.say_whole(model, Whole::Required(lit))?;
        Ok(Truth::Is(lit))
    }
    fn reached(&self, start: &[Truth], steps: &[Step<Truth>]) -> Result<Vec<Truth>> {
        let counts = self.spread(start, steps, false)?;
        Ok(counts.iter().map(|count| Truth::Is(count.there)).collect())
    }
    fn distances(&self, start: &[Truth], steps: &[Step<Truth>]) -> Result<Vec<Sum>> {
        self.spread(start, steps, true)
    }
}

/// Those that can be on, and there.
fn that_count(list: &[Item]) -> Vec<Item> {
    let counts = |one: &&Item| !matches!(one.on, Truth::Is(NO)) && one.is.there != NO;
    list.iter().filter(counts).cloned().collect()
}
/// The numbers of the solver, if these are nothing else, all with the same amount added.
fn plain_numbers(items: &[Item]) -> Option<Vec<Integer>> {
    let own = items.iter().map(|Counted { on, is }| {
        let alone = matches!(on, Truth::Is(YES)) && is.there == YES && is.k == items[0].is.k;
        match (&is.terms.ints[..], &is.terms.lits[..]) {
            (&[(1, int)], []) if alone => Some(int),
            _ => None,
        }
    });
    own.collect()
}
