//! How ready-made rules go with an answer. Many of them fit by chance, so a rule is also looked at
//! where nobody has asked for it.
use super::Try;
use crate::check::is_obeyed;
use crate::form::{Draft, Item, Kind, Mark, Place, Puzzle, Set};
use crate::grids::Grid;
use crate::walk::{Mode, Reads, Walker, Way};
use crate::watch::Watch;
use std::collections::{HashMap, HashSet};
use std::mem;

/// How a rule goes with an answer. It counts the places that the rule is about, such as the dots. A
/// rule about the whole puzzle has one.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Fit {
    pub obeyed: usize,
    pub broken: usize,
    /// Where the answer doesn't tell yet.
    pub open: usize,
    /// The names of all places where it is broken. There can be others than those that are counted,
    /// as when a rule says that there would have to be a dot.
    pub places: Vec<String>,
    /// How it would go if the thing that it is about lay in other places, if it can.
    pub elsewhere: Option<Elsewhere>,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Elsewhere {
    pub obeyed: usize,
    pub broken: usize,
}

impl Fit {
    /// Whether the answer says anything about it.
    #[must_use]
    pub fn is_told(&self) -> bool {
        self.obeyed + self.broken > 0
    }
    #[must_use]
    pub fn is_broken(&self) -> bool {
        self.broken > 0 || !self.places.is_empty()
    }
}

/// How a rule goes with an answer, if anybody can tell.
pub struct Weight {
    /// Its position among those that were tried.
    pub rule: usize,
    pub fit: Option<Fit>,
}

/// So many other places are enough to tell how common something is.
const MOST_ELSEWHERE: usize = 400;
/// How often the answer is mixed up for the same.
const ROUNDS: usize = 8;

pub struct Scales<'a> {
    puzzle: Puzzle,
    thing: Thing,
    draft: &'a Draft,
    stop: &'a dyn Fn() -> bool,
    random: Random,
}

/// What the rules are about, by its position.
#[derive(Clone, Copy)]
enum Thing {
    Entered,
    Mark(usize),
    Set(usize),
    Areas(usize),
}

/// What a rule says about an answer.
#[derive(Default)]
struct Count {
    obeyed: usize,
    broken: usize,
    open: usize,
    /// Whether these are the places of the thing.
    is_own: bool,
    places: Vec<Place>,
}
impl Count {
    fn told(&self) -> usize {
        self.obeyed + self.broken
    }
    fn is_broken(&self) -> bool {
        self.wrong() > 0
    }
    /// A rule about the whole puzzle names no place.
    fn wrong(&self) -> usize {
        self.broken.max(self.places.len())
    }
}

impl<'a> Scales<'a> {
    pub fn new(
        puzzle: Puzzle,
        about: Option<&str>,
        draft: &'a Draft,
        stop: &'a dyn Fn() -> bool,
    ) -> Self {
        let find = |name: &str| {
            let mark = puzzle.marks.iter().position(|one| one.name == name);
            let set = puzzle.sets.iter().position(|one| one.name == name);
            let areas = puzzle.areas.iter().position(|one| one.name == name);
            let thing = mark.map(Thing::Mark).or(set.map(Thing::Set));
            thing.or(areas.map(Thing::Areas))
        };
        let thing = about.and_then(find).unwrap_or(Thing::Entered);
        Self {
            puzzle,
            thing,
            draft,
            stop,
            random: Random(1),
        }
    }

    /// Finds the best ways to fill in each rule, and puts the rules in order.
    pub fn weigh(mut self, tries: &[Try]) -> Vec<Weight> {
        let all: Vec<_> = (0..tries.len()).collect();
        let mut counts = self.counts(self.draft, &all);
        let groups = all.chunk_by(|&a, &b| tries[a].way == tries[b].way);
        let picked: Vec<_> = groups.flat_map(|own| best(tries, &counts, own)).collect();
        let elsewhere = self.elsewhere(&picked);
        let mixed = self.mixed_up(&picked);

        let mut weights = vec![];
        for ((&rule, elsewhere), mixed) in picked.iter().zip(elsewhere).zip(mixed) {
            let Some(count) = counts[rule].take() else {
                let nothing = Weight { rule, fit: None };
                weights.push((Rank::Untold, nothing));
                continue;
            };
            let rank = rank(&count, elsewhere.as_ref().or(mixed.as_ref()), &tries[rule]);
            let name = |place: &Place| self.puzzle.name(*place);
            let fit = Fit {
                obeyed: count.obeyed,
                broken: count.broken,
                open: count.open,
                places: count.places.iter().map(name).collect(),
                elsewhere: elsewhere
                    .map(|Count { obeyed, broken, .. }| Elsewhere { obeyed, broken }),
            };
            let fit = Some(fit);
            weights.push((rank, Weight { rule, fit }));
        }
        weights.sort_by(|(a, _), (b, _)| a.key().partial_cmp(&b.key()).expect("they are numbers"));
        weights.into_iter().map(|(_, weight)| weight).collect()
    }

    /// Goes through some rules. Nothing comes out of one that nobody can tell anything about.
    fn counts(&self, draft: &Draft, rules: &[usize]) -> Vec<Option<Count>> {
        let watch = Watch::new(self.stop);
        let reads = Reads::draft(draft, &watch);
        let walker = Walker::new(&self.puzzle, &reads);
        let count = |&rule: &usize| self.count(&walker, rule);
        rules.iter().map(count).collect()
    }
    fn count(&self, walker: &Walker<Reads>, rule: usize) -> Option<Count> {
        let cases = walker.cases(&self.puzzle.rules[rule], Way::Required).ok()?;
        let is_own = |place: Option<Place>| place.is_some_and(|place| self.is_own(place));
        let mut count = Count {
            is_own: cases.iter().any(|case| is_own(case.place)),
            ..Count::default()
        };
        for case in &cases {
            if walker.mode.known(&case.on) == Some(false) {
                continue;
            }
            let is_obeyed = is_obeyed(walker.mode, case);
            if is_own(case.place) || !count.is_own {
                match is_obeyed {
                    Some(true) => count.obeyed += 1,
                    Some(false) => count.broken += 1,
                    None => count.open += 1,
                }
            }
            if is_obeyed == Some(false) {
                count.places.extend(case.place);
            }
        }
        Some(count)
    }
    fn is_own(&self, Place { kind, index }: Place) -> bool {
        match self.thing {
            Thing::Entered => false,
            Thing::Mark(mark) => {
                let Mark { on, at, .. } = &self.puzzle.marks[mark];
                kind == Kind::Spot(*on) && at.contains_key(&index)
            }
            Thing::Set(set) => kind == Kind::Item(set),
            Thing::Areas(areas) => kind == Kind::Area(areas),
        }
    }

    /// How rules would go if their thing lay in other places. Nothing for those that don't go
    /// through it.
    fn elsewhere(&mut self, rules: &[usize]) -> Vec<Option<Count>> {
        let grid = &self.puzzle.grid;
        let counts = match self.thing {
            Thing::Mark(mark) => {
                let others = other_places(grid, &self.puzzle.marks[mark], &mut self.random);
                let own = mem::replace(&mut self.puzzle.marks[mark], others);
                let counts = self.counts(self.draft, rules);
                self.puzzle.marks[mark] = own;
                counts
            }
            Thing::Set(set) => {
                let others = other_items(grid, &self.puzzle.sets[set], &mut self.random);
                let own = mem::replace(&mut self.puzzle.sets[set].items, others);
                let counts = self.counts(self.draft, rules);
                self.puzzle.sets[set].items = own;
                counts
            }
            Thing::Entered | Thing::Areas(_) => return rules.iter().map(|_| None).collect(),
        };
        let says = |count: &Count| count.is_own && count.told() > 0;
        counts.into_iter().map(|count| count.filter(says)).collect()
    }

    /// How rules go with answers that hold the same, but in other places.
    fn mixed_up(&mut self, rules: &[usize]) -> Vec<Option<Count>> {
        let mut sums: Vec<Option<Count>> = rules.iter().map(|_| None).collect();
        for _ in 0..ROUNDS {
            let mut draft = self.draft.clone();
            for (own, open) in draft.answer.0.iter_mut().zip(&draft.open) {
                let (mut places, mut holds) = (vec![], vec![]);
                for (index, entry) in own.iter().enumerate().filter(|&(index, _)| !open[index]) {
                    places.push(index);
                    holds.push(*entry);
                }
                self.random.shuffle(&mut holds);
                for (index, entry) in places.into_iter().zip(holds) {
                    own[index] = entry;
                }
            }
            for (sum, count) in sums.iter_mut().zip(self.counts(&draft, rules)) {
                if let Some(count) = count {
                    let sum = sum.get_or_insert_default();
                    sum.obeyed += count.obeyed;
                    sum.broken += count.broken;
                }
            }
        }
        sums
    }
}

/// The best ways to fill in one rule: one for each choice that the answer obeys, or else the one
/// that it breaks in the fewest places.
fn best(tries: &[Try], counts: &[Option<Count>], own: &[usize]) -> Vec<usize> {
    let told = own.iter().copied().filter_map(|rule| {
        let count = counts[rule].as_ref()?;
        (count.told() > 0).then_some((rule, count))
    });
    // The largest number that fits says the most.
    let mut fits: Vec<usize> = vec![];
    for (rule, _) in told.clone().filter(|(_, count)| !count.is_broken()) {
        let is_same = |other: &usize| tries[*other].choice == tries[rule].choice;
        match fits.iter_mut().find(|other| is_same(other)) {
            Some(other) => *other = rule,
            None => fits.push(rule),
        }
    }
    if fits.is_empty() {
        let nearest = told.min_by_key(|(_, count)| count.wrong());
        fits.extend(nearest.map(|(rule, _)| rule).or(own.first().copied()));
    }
    fits
}

/// Where a rule stands in the list.
enum Rank {
    /// The logarithm of how likely it is that the answer obeys it by chance.
    Obeyed(f64),
    Untold,
    /// The share of places where it is broken, and how common it is elsewhere that it is obeyed.
    Broken(f64, f64),
}
impl Rank {
    fn key(&self) -> (u8, f64, f64) {
        match *self {
            Self::Obeyed(chance) => (0, chance, 0.0),
            Self::Untold => (1, 0.0, 0.0),
            Self::Broken(share, common) => (2, share, common),
        }
    }
}

/// How much more an unusual choice has to explain, as a logarithm like the rank. So one shape that is
/// only turned doesn't say yet that no shape may be flipped.
const UNUSUAL: f64 = 1.0;

/// `others` tells how common it is that the rule is obeyed at a place. Numbers that were tried until
/// they fit explain as many places.
fn rank(count: &Count, others: Option<&Count>, one: &Try) -> Rank {
    let float = |number: usize| f64::from(u32::try_from(number).unwrap_or(u32::MAX));
    let (obeyed, told) = others.map_or((0, 0), |others| (others.obeyed, others.told()));
    let common = (float(obeyed) + 0.5) / (float(told) + 1.0);
    if count.is_broken() {
        Rank::Broken(float(count.wrong()) / float(count.told().max(1)), common)
    } else if count.told() == 0 {
        Rank::Untold
    } else {
        let chance = float(count.obeyed.saturating_sub(one.numbers)) * common.ln();
        Rank::Obeyed(chance + UNUSUAL * float(one.unusual))
    }
}

/// The mark in all places where it isn't, on sides inside of the grid only if it is on no others. It
/// can lie where it is, if it has another number there.
fn other_places(grid: &Grid, mark: &Mark, random: &mut Random) -> Mark {
    let inner = &grid.inner[mark.on];
    let is_inside = mark.places.iter().all(|&place| inner[place]);
    let numbers: Vec<_> = mark.places.iter().map(|place| mark.at[place]).collect();
    let mut places: Vec<_> = (0..inner.len())
        .filter(|&place| inner[place] || !is_inside)
        .collect();
    random.shuffle(&mut places);
    let mut at = HashMap::new();
    let mut next = numbers.iter().cycle();
    for place in places {
        let own = mark.at.get(&place);
        let mut others = next.by_ref().take(numbers.len());
        if let Some(number) = others.find(|&number| own != Some(number))
            && at.len() < MOST_ELSEWHERE
        {
            at.insert(place, *number);
        }
    }
    let mut places: Vec<_> = at.keys().copied().collect();
    places.sort_unstable();
    Mark {
        name: mark.name.clone(),
        places,
        at,
        shape: mark.shape.clone(),
        ..*mark
    }
}

/// The items in all places where they aren't, not turned. One can lie where another one of the same
/// form is, if that has other numbers.
fn other_items(grid: &Grid, set: &Set, random: &mut Random) -> Vec<Item> {
    let key = |item: &Item| {
        let mut holds = item.holds.clone();
        for (_, places) in &mut holds {
            places.sort_unstable();
        }
        (holds, item.fields.clone())
    };
    let mut seen: HashSet<_> = set.items.iter().map(key).collect();
    let mut others = vec![];
    for item in &set.items {
        let first = item.holds.iter().find_map(|(kind, places)| match kind {
            Kind::Spot(spot) => Some((*spot, *places.first()?)),
            _ => None,
        });
        let Some((spot, from)) = first else { continue };
        for to in 0..grid.names[spot].len() {
            let step = grid.step(spot, from, to);
            let shifted = item.holds.iter().map(|(kind, places)| {
                let Kind::Spot(spot) = kind else { return None };
                let places = places.iter().map(|&place| grid.shifted(*spot, place, step));
                Some((*kind, places.collect::<Option<Vec<_>>>()?))
            });
            if let Some(holds) = shifted.collect() {
                let fields = item.fields.clone();
                let other = Item { holds, fields };
                if seen.insert(key(&other)) {
                    others.push(other);
                }
            }
        }
    }
    random.shuffle(&mut others);
    others.truncate(MOST_ELSEWHERE);
    others
}

/// Always the same numbers, so that the same puzzle always gets the same offers.
struct Random(u64);
impl Random {
    fn below(&mut self, end: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        let end = u64::try_from(end).unwrap_or(u64::MAX);
        usize::try_from((self.0 >> 32) % end).unwrap_or(0)
    }
    fn shuffle<T>(&mut self, list: &mut [T]) {
        for k in (1..list.len()).rev() {
            list.swap(k, self.below(k + 1));
        }
    }
}
