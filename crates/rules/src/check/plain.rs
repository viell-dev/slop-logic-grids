use crate::form::{Answer, Entry, Layer};
use crate::walk::{
    Comparison, Counted, Extreme, Halt, Mode, Read, Result, Step, Term, Way, WebLink, firsts,
};
use crate::watch::Watch;
use std::collections::HashSet;

/// The first mode: a yes or no is just that, a number is a number, and a missing one is nothing.
#[derive(Clone, Copy)]
pub struct Plain<'a> {
    /// With the hidden layers.
    answer: &'a Answer,
    watch: &'a Watch<'a>,
}

impl<'a> Plain<'a> {
    #[must_use]
    pub fn new(answer: &'a Answer, watch: &'a Watch<'a>) -> Self {
        Self { answer, watch }
    }
}

pub struct PlainWeb {
    on: Vec<bool>,
    /// The first place of the part of every place. A place that is not on is alone here.
    firsts: Vec<usize>,
}

type Number = Option<i64>;

/// Numbers that are on. Nothing if one of them is missing.
fn all_there(list: &[Counted<bool, Number>]) -> Option<Vec<i64>> {
    list.iter().filter(|one| one.on).map(|one| one.is).collect()
}

impl Mode for Plain<'_> {
    type Truth = bool;
    type Number = Number;
    type Web = PlainWeb;

    fn step(&self) -> Result<()> {
        self.watch.step()
    }

    fn truth(&self, value: bool) -> bool {
        value
    }
    fn known(&self, truth: &bool) -> Option<bool> {
        Some(*truth)
    }
    fn not(&self, truth: bool) -> bool {
        !truth
    }
    fn and(&self, list: &[bool]) -> Result<bool> {
        Ok(!list.contains(&false))
    }
    fn or(&self, list: &[bool]) -> Result<bool> {
        Ok(list.contains(&true))
    }
    fn same(&self, a: bool, b: bool) -> Result<bool> {
        Ok(a == b)
    }

    fn number(&self, value: Option<i32>) -> Number {
        value.map(Into::into)
    }
    fn printed(&self, number: &Number) -> Option<i64> {
        *number
    }
    fn as_number(&self, truth: bool) -> Result<Number> {
        Ok(Some(truth.into()))
    }
    fn is_there(&self, number: &Number) -> bool {
        number.is_some()
    }
    fn total(&self, list: &[Term<bool, Number>]) -> Result<Number> {
        let mut sum = 0i64;
        for one in list.iter().filter(|one| one.on) {
            let Some(is) = one.is else { return Ok(None) };
            let own = is.checked_mul(one.times.into());
            sum = own
                .and_then(|own| sum.checked_add(own))
                .ok_or(Halt::TOO_LARGE)?;
        }
        Ok(Some(sum))
    }
    fn times(&self, a: &Number, b: &Number) -> Result<Number> {
        let product = a
            .zip(*b)
            .map(|(a, b)| a.checked_mul(b).ok_or(Halt::TOO_LARGE));
        product.transpose()
    }
    fn either(&self, when: bool, then: Number, other: Number) -> Result<Number> {
        Ok(if when { then } else { other })
    }
    fn divide(&self, number: &Number, by: i64) -> Result<(Number, Number)> {
        Ok(number
            .map(|number| (number.div_euclid(by), number.rem_euclid(by)))
            .unzip())
    }
    fn extreme(&self, which: Extreme, list: &[Counted<bool, Number>]) -> Result<Number> {
        let numbers = all_there(list).unwrap_or_default().into_iter();
        Ok(match which {
            Extreme::Least => numbers.min(),
            Extreme::Most => numbers.max(),
        })
    }
    fn different(&self, list: &[Counted<bool, Number>]) -> Result<Number> {
        let numbers = all_there(list).map(|numbers| numbers.into_iter().collect::<HashSet<_>>());
        Ok(numbers.and_then(|numbers| i64::try_from(numbers.len()).ok()))
    }
    fn compare(&self, op: Comparison, a: &Number, b: &Number) -> Result<bool> {
        Ok(a.zip(*b).is_some_and(|(a, b)| match op {
            Comparison::Equal => a == b,
            Comparison::Unequal => a != b,
            Comparison::Less => a < b,
            Comparison::AtMost => a <= b,
            Comparison::More => a > b,
            Comparison::AtLeast => a >= b,
        }))
    }
    fn distinct(&self, list: &[Counted<bool, Number>]) -> Result<bool> {
        let mut seen = HashSet::new();
        Ok(all_there(list)
            .is_some_and(|numbers| numbers.into_iter().all(|number| seen.insert(number))))
    }

    fn value(&self, layer: &Layer, index: usize) -> Result<Read<bool, Number>> {
        let entry = self.answer.at(layer.index, index);
        Ok(if layer.values.is_none() {
            Read::Truth(entry == Some(Entry::Truth(true)))
        } else {
            Read::Number(match entry {
                Some(Entry::Number(number)) => Some(number.into()),
                _ => None,
            })
        })
    }

    fn web(&self, on: &[bool], links: Vec<WebLink<bool>>, _exact: bool) -> Result<PlainWeb> {
        let joined = links
            .iter()
            .filter(|link| link.joined && on[link.a] && on[link.b]);
        Ok(PlainWeb {
            firsts: firsts(on.len(), joined.map(|link| (link.a, link.b))),
            on: on.to_vec(),
        })
    }
    fn together(&self, web: &PlainWeb, a: usize, b: usize) -> Result<bool> {
        Ok(web.on[a] && web.on[b] && web.firsts[a] == web.firsts[b])
    }
    fn first(&self, web: &PlainWeb, place: usize) -> Result<bool> {
        Ok(web.on[place] && web.firsts[place] == place)
    }
    fn connected(&self, web: &PlainWeb, _way: Way) -> Result<bool> {
        let parts = web
            .firsts
            .iter()
            .enumerate()
            .filter(|&(k, &first)| web.on[k] && first == k);
        Ok(parts.count() <= 1)
    }
    fn reached(&self, start: &[bool], steps: &[Step<bool>]) -> Result<Vec<bool>> {
        let distances = self.distances(start, steps)?;
        Ok(distances.iter().map(Option::is_some).collect())
    }
    fn distances(&self, start: &[bool], steps: &[Step<bool>]) -> Result<Vec<Number>> {
        let mut next = vec![vec![]; start.len()];
        for step in steps.iter().filter(|step| step.holds) {
            next[step.from].push(step.to);
        }
        let mut far: Vec<Number> = start.iter().map(|on| on.then_some(0)).collect();
        let mut now: Vec<usize> = (0..start.len()).filter(|&k| start[k]).collect();
        let mut steps = 0;
        while !now.is_empty() {
            steps += 1;
            let mut then = vec![];
            for &to in now.iter().flat_map(|&one| &next[one]) {
                if far[to].is_none() {
                    far[to] = Some(steps);
                    then.push(to);
                }
            }
            now = then;
        }
        Ok(far)
    }
}
