//! Finds out which places of the solution something depends on.
use super::apart::ELSEWHERE;
use super::mode::{Comparison, Counted, Extreme, Halt, Mode, Read, Result, Step, Term, Way};
use super::web::WebLink;
use crate::check::{Plain, PlainWeb};
use crate::form::{Draft, Layer};
use crate::watch::Watch;
use std::cell::RefCell;

/// A number, unless it depends on the answer.
#[derive(Clone, Copy, Debug)]
pub enum Count {
    Open,
    Is(Option<i64>),
}

/// Stops when it has read more than `most` places. Whatever is certain without them is worked out,
/// so a place that can't matter isn't read. A truth that depends on the answer is nothing here.
pub struct Reads<'a> {
    plain: Plain<'a>,
    /// Which places it knows nothing about. Without this it knows only what is printed.
    open: Option<&'a [Vec<bool>]>,
    most: usize,
    /// The layer and the place of all that was read, in order.
    found: RefCell<Vec<(usize, usize)>>,
    /// The cells that somebody asked whether they are in the area [`ELSEWHERE`].
    elsewhere: RefCell<Vec<usize>>,
}

impl<'a> Reads<'a> {
    #[must_use]
    pub fn new(printed: Plain<'a>, most: usize) -> Self {
        Self {
            plain: printed,
            open: None,
            most,
            found: RefCell::default(),
            elsewhere: RefCell::default(),
        }
    }
    /// Reads all that is known of an answer.
    #[must_use]
    pub fn draft(draft: &'a Draft, watch: &'a Watch<'a>) -> Self {
        Self {
            open: Some(&draft.open),
            ..Self::new(Plain::new(&draft.answer, watch), usize::MAX)
        }
    }
    #[must_use]
    pub fn found(self) -> Vec<(usize, usize)> {
        self.found.into_inner()
    }
    /// The cells that were asked for in an area that has none of them, since the last time.
    #[must_use]
    pub fn not_elsewhere(&self) -> Vec<usize> {
        self.elsewhere.take()
    }

    /// The numbers that count, if all of them are certain.
    fn settled(list: &[Counted<Option<bool>, Count>]) -> Option<Vec<Counted<bool, Option<i64>>>> {
        let counts = list.iter().filter(|one| one.on != Some(false));
        let settled = counts.map(|one| match one.is {
            Count::Is(is) => Some(Counted { on: one.on?, is }),
            Count::Open => None,
        });
        settled.collect()
    }
    fn settled_steps(
        start: &[Option<bool>],
        steps: &[Step<Option<bool>>],
    ) -> Option<(Vec<bool>, Vec<Step<bool>>)> {
        let start = start.iter().copied().collect::<Option<_>>()?;
        let steps = steps.iter().map(|&Step { from, to, holds }| {
            Some(Step {
                from,
                to,
                holds: holds?,
            })
        });
        Some((start, steps.collect::<Option<_>>()?))
    }
}

impl Mode for Reads<'_> {
    type Truth = Option<bool>;
    type Number = Count;
    type Web = Option<PlainWeb>;

    fn step(&self) -> Result<()> {
        self.plain.step()
    }

    fn truth(&self, value: bool) -> Option<bool> {
        Some(value)
    }
    fn known(&self, truth: &Option<bool>) -> Option<bool> {
        *truth
    }
    fn not(&self, truth: Option<bool>) -> Option<bool> {
        truth.map(|truth| !truth)
    }
    fn and(&self, list: &[Option<bool>]) -> Result<Option<bool>> {
        let all = list.iter().all(|&one| one == Some(true));
        Ok(if list.contains(&Some(false)) {
            Some(false)
        } else {
            all.then_some(true)
        })
    }
    fn or(&self, list: &[Option<bool>]) -> Result<Option<bool>> {
        let none = list.iter().all(|&one| one == Some(false));
        Ok(if list.contains(&Some(true)) {
            Some(true)
        } else {
            none.then_some(false)
        })
    }
    fn same(&self, a: Option<bool>, b: Option<bool>) -> Result<Option<bool>> {
        Ok(a.zip(b).map(|(a, b)| a == b))
    }

    fn number(&self, value: Option<i32>) -> Count {
        Count::Is(self.plain.number(value))
    }
    fn printed(&self, number: &Count) -> Option<i64> {
        match number {
            Count::Open => None,
            Count::Is(number) => *number,
        }
    }
    fn as_number(&self, truth: Option<bool>) -> Result<Count> {
        Ok(truth.map_or(Count::Open, |truth| Count::Is(Some(truth.into()))))
    }
    fn is_there(&self, number: &Count) -> Option<bool> {
        match number {
            Count::Open => None,
            Count::Is(number) => Some(number.is_some()),
        }
    }
    fn total(&self, list: &[Term<Option<bool>, Count>]) -> Result<Count> {
        let counts = list.iter().filter(|one| one.on != Some(false));
        let terms = counts.map(|one| match one.is {
            Count::Is(is) => Some(Term {
                on: one.on?,
                times: one.times,
                is,
            }),
            Count::Open => None,
        });
        match terms.collect::<Option<Vec<_>>>() {
            Some(terms) => self.plain.total(&terms).map(Count::Is),
            None => Ok(Count::Open),
        }
    }
    fn times(&self, a: &Count, b: &Count) -> Result<Count> {
        match (a, b) {
            (Count::Is(a), Count::Is(b)) => self.plain.times(a, b).map(Count::Is),
            _ => Ok(Count::Open),
        }
    }
    fn either(&self, when: Option<bool>, then: Count, other: Count) -> Result<Count> {
        Ok(match when {
            None => Count::Open,
            Some(true) => then,
            Some(false) => other,
        })
    }
    fn divide(&self, number: &Count, by: i64) -> Result<(Count, Count)> {
        match number {
            Count::Open => Ok((Count::Open, Count::Open)),
            Count::Is(number) => {
                let (whole, rest) = self.plain.divide(number, by)?;
                Ok((Count::Is(whole), Count::Is(rest)))
            }
        }
    }
    fn extreme(&self, which: Extreme, list: &[Counted<Option<bool>, Count>]) -> Result<Count> {
        match Self::settled(list) {
            Some(list) => self.plain.extreme(which, &list).map(Count::Is),
            None => Ok(Count::Open),
        }
    }
    fn different(&self, list: &[Counted<Option<bool>, Count>]) -> Result<Count> {
        match Self::settled(list) {
            Some(list) => self.plain.different(&list).map(Count::Is),
            None => Ok(Count::Open),
        }
    }
    fn compare(&self, op: Comparison, a: &Count, b: &Count) -> Result<Option<bool>> {
        match (a, b) {
            (Count::Is(a), Count::Is(b)) => self.plain.compare(op, a, b).map(Some),
            _ => Ok(None),
        }
    }
    fn distinct(&self, list: &[Counted<Option<bool>, Count>]) -> Result<Option<bool>> {
        let counts = || list.iter().filter(|one| one.on != Some(false));
        let certain = counts().filter_map(|one| match one.is {
            Count::Is(is) => one.on.map(|on| Counted { on, is }),
            Count::Open => None,
        });
        let certain: Vec<_> = certain.collect();
        // Two equal ones are enough to tell.
        Ok(if self.plain.distinct(&certain)? {
            (certain.len() == counts().count()).then_some(true)
        } else {
            Some(false)
        })
    }

    fn value(&self, layer: &Layer, index: usize) -> Result<Read<Option<bool>, Count>> {
        let is_open = self.open.map_or_else(
            || layer.lies[index] && layer.known[index].is_none(),
            |open| open[layer.index][index],
        );
        if !is_open {
            return Ok(match self.plain.value(layer, index)? {
                Read::Truth(truth) => Read::Truth(Some(truth)),
                Read::Number(number) => Read::Number(Count::Is(number)),
            });
        }
        let mut found = self.found.borrow_mut();
        if !found.contains(&(layer.index, index)) {
            if found.len() == self.most {
                return Err(Halt::TooManyPlaces);
            }
            found.push((layer.index, index));
        }
        Ok(if layer.values.is_some() {
            Read::Number(Count::Open)
        } else {
            Read::Truth(None)
        })
    }

    fn web(
        &self,
        on: &[Option<bool>],
        links: Vec<WebLink<Option<bool>>>,
        exact: bool,
    ) -> Result<Option<PlainWeb>> {
        let on: Option<Vec<bool>> = on.iter().copied().collect();
        let links = links.into_iter().map(|WebLink { a, b, joined }| {
            Some(WebLink {
                a,
                b,
                joined: joined?,
            })
        });
        let (Some(on), Some(links)) = (on, links.collect()) else {
            return Ok(None);
        };
        self.plain.web(&on, links, exact).map(Some)
    }
    fn together(&self, web: &Option<PlainWeb>, a: usize, b: usize) -> Result<Option<bool>> {
        if a == ELSEWHERE {
            let mut elsewhere = self.elsewhere.borrow_mut();
            if !elsewhere.contains(&b) {
                elsewhere.push(b);
            }
            return Ok(Some(false));
        }
        web.as_ref()
            .map(|web| self.plain.together(web, a, b))
            .transpose()
    }
    fn first(&self, web: &Option<PlainWeb>, place: usize) -> Result<Option<bool>> {
        web.as_ref()
            .map(|web| self.plain.first(web, place))
            .transpose()
    }
    fn connected(&self, web: &Option<PlainWeb>, way: Way) -> Result<Option<bool>> {
        web.as_ref()
            .map(|web| self.plain.connected(web, way))
            .transpose()
    }
    fn reached(
        &self,
        start: &[Option<bool>],
        steps: &[Step<Option<bool>>],
    ) -> Result<Vec<Option<bool>>> {
        let Some((settled, steps)) = Self::settled_steps(start, steps) else {
            return Ok(vec![None; start.len()]);
        };
        let reached = self.plain.reached(&settled, &steps)?;
        Ok(reached.into_iter().map(Some).collect())
    }
    fn distances(
        &self,
        start: &[Option<bool>],
        steps: &[Step<Option<bool>>],
    ) -> Result<Vec<Count>> {
        let Some((settled, steps)) = Self::settled_steps(start, steps) else {
            return Ok(vec![Count::Open; start.len()]);
        };
        let distances = self.plain.distances(&settled, &steps)?;
        Ok(distances.into_iter().map(Count::Is).collect())
    }
}
