//! Compares the shapes of areas. An area is finished when only walls are left around it. Two
//! finished ones have the same shape or not. An area that has to become a certain shape has only
//! few ways to lie on the board. No way left is a contradiction, and what all of them have in
//! common is certain.
use crate::model::{Link, Other, Spot};
use crate::parts::{Part, Parts};
use crate::propagate::Step;
use crate::watch::{Stopped, Watch};
use std::collections::HashMap;
use std::rc::Rc;

/// Forms with so many spots together are remembered before all of them are forgotten.
const MOST_SPOTS: usize = 1 << 21;

pub struct Shapes {
    id: usize,
    walls: Vec<Link>,
    parts: Parts,
    board: Board,
    /// By the first place: the second one, and what holds exactly when their shapes are the same.
    pairs: Vec<Vec<(usize, i32)>>,
    fixed: Vec<Fixed>,
    forms: Forms,
}

/// What holds exactly when the area of a place has a certain shape.
struct Fixed {
    place: usize,
    form: Rc<Form>,
    lit: i32,
    /// Where the shape could lie when somebody last looked. It usually still can.
    last: Vec<usize>,
}

/// Where the places lie before anything is turned. Some don't belong to any shape.
struct Board {
    spots: Vec<Option<Spot>>,
    places: HashMap<Spot, usize>,
}

/// A shape in every way that it can be turned, each of them once, and all beginning at 0. The least
/// one stands for the shape.
struct Form(Vec<Vec<Spot>>);

impl Form {
    fn new(turned: impl Iterator<Item = Vec<Spot>>) -> Rc<Self> {
        let begin = |mut spots: Vec<Spot>| {
            let start = spots.iter().map(|spot| spot.at).min().unwrap_or_default();
            for spot in &mut spots {
                spot.at -= start;
            }
            spots.sort_unstable();
            spots
        };
        let mut all: Vec<_> = turned.map(begin).collect();
        all.sort_unstable();
        all.dedup();
        Rc::new(Self(all))
    }
    fn is(&self, other: &Self) -> bool {
        self.0[0] == other.0[0]
    }
}

/// The forms of areas that came up before, by their places.
struct Forms {
    /// Where every place lies, once for each way to turn the whole.
    looks: Vec<Vec<Option<Spot>>>,
    known: HashMap<Vec<usize>, Rc<Form>>,
    /// How many spots the known ones have together.
    spots: usize,
}

impl Forms {
    fn of(&mut self, part: &Part) -> Rc<Form> {
        let mut places = part.cells.clone();
        places.sort_unstable();
        if let Some(form) = self.known.get(&places) {
            return form.clone();
        }
        let looks = self.looks.iter();
        let form = Form::new(looks.map(|look| places.iter().filter_map(|&k| look[k]).collect()));
        self.spots += form.0.iter().map(Vec::len).sum::<usize>();
        if self.spots > MOST_SPOTS {
            self.known.clear();
            self.spots = 0;
        }
        self.known.insert(places, form.clone());
        form
    }
}

impl Shapes {
    pub fn new(
        id: usize,
        walls: Vec<Link>,
        looks: Vec<Vec<Option<Spot>>>,
        same: &[(usize, Other, i32)],
    ) -> Self {
        let spots = looks[0].clone();
        let lies = |(place, spot): (usize, &Option<Spot>)| spot.map(|spot| (spot, place));
        let mut pairs = vec![vec![]; spots.len()];
        let mut fixed = vec![];
        for (place, other, lit) in same {
            match other {
                Other::Area(other) => pairs[*place].push((*other, *lit)),
                Other::Shape(turned) => fixed.push(Fixed {
                    place: *place,
                    form: Form::new(turned.iter().cloned()),
                    lit: *lit,
                    last: vec![],
                }),
            }
        }
        Self {
            id,
            parts: Parts::new(spots.len(), &walls),
            walls,
            board: Board {
                places: spots.iter().enumerate().filter_map(lies).collect(),
                spots,
            },
            pairs,
            fixed,
            forms: Forms {
                looks,
                known: HashMap::new(),
                spots: 0,
            },
        }
    }

    pub fn inputs(&self, mut watch: impl FnMut(i32)) {
        self.walls.iter().for_each(|&(_, _, wall)| watch(wall));
        self.pairs.iter().flatten().for_each(|&(_, lit)| watch(lit));
        self.fixed.iter().for_each(|one| watch(one.lit));
    }

    pub fn check(
        &mut self,
        val: &impl Fn(i32) -> i8,
        out: &mut Vec<Step>,
        watch: &Watch,
    ) -> Result<(), Stopped> {
        watch.steps((self.walls.len() + self.board.spots.len()) as u32)?;
        let (at, count) = self.parts.find(val);
        let Self { parts, forms, .. } = self;
        let areas: Vec<_> = (0..count)
            .map(|k| Area::new(k, parts, &at, val, forms))
            .collect();
        let mut look = Look {
            board: &self.board,
            parts,
            val,
            inside: vec![false; at.len()],
            watch,
        };
        let mut say = |p, why| {
            out.push(Step {
                rule: self.id,
                p,
                why,
            });
        };
        for (place, others) in self.pairs.iter().enumerate() {
            watch.steps(others.len() as u32)?;
            let one = &areas[at[place]];
            for &(other, lit) in others {
                let holds = val(lit);
                if at[place] == at[other] {
                    if holds <= 0 {
                        say(lit, one.part.tree.clone());
                    }
                    continue;
                }
                let other = &areas[at[other]];
                match (one.is_finished(), other.is_finished()) {
                    (true, true) => {
                        let lit = one.compare(other.form(), lit);
                        if val(lit) <= 0 {
                            say(lit, [one.why(), other.why()].concat());
                        }
                    }
                    (true, false) if holds != 0 => {
                        look.grow(other, one.form(), lit, &one.why(), &mut vec![], &mut say)?;
                    }
                    (false, true) if holds != 0 => {
                        look.grow(one, other.form(), lit, &other.why(), &mut vec![], &mut say)?;
                    }
                    _ => {}
                }
            }
        }
        for fixed in &mut self.fixed {
            let area = &areas[at[fixed.place]];
            if area.is_finished() {
                let lit = area.compare(&fixed.form, fixed.lit);
                if val(lit) <= 0 {
                    say(lit, area.why());
                }
            } else {
                let Fixed {
                    form, lit, last, ..
                } = fixed;
                look.grow(area, form, *lit, &[], last, &mut say)?;
            }
        }
        Ok(())
    }
}

/// An area as far as it is known.
struct Area<'a> {
    part: &'a Part,
    /// The walls around it.
    walls: Vec<i32>,
    /// Where it can still go on: the next place, and the wall that could be there.
    exits: Vec<(usize, i32)>,
    /// Only for one that is finished or has a single exit left.
    form: Option<Rc<Form>>,
}

impl<'a> Area<'a> {
    fn new(
        k: usize,
        parts: &'a Parts,
        at: &[usize],
        val: &impl Fn(i32) -> i8,
        forms: &mut Forms,
    ) -> Self {
        let part = &parts.list[k];
        let (mut walls, mut exits) = (vec![], vec![]);
        for &cell in &part.cells {
            for &(next, wall) in &parts.adj[cell] {
                if at[next] == k {
                    continue;
                }
                if val(wall) > 0 {
                    walls.push(wall);
                } else {
                    exits.push((next, wall));
                }
            }
        }
        Self {
            part,
            walls,
            form: (exits.len() <= 1).then(|| forms.of(part)),
            exits,
        }
    }
    fn is_finished(&self) -> bool {
        self.exits.is_empty()
    }
    fn form(&self) -> &Form {
        self.form.as_ref().expect("the area is finished")
    }
    /// What makes it as it is.
    fn why(&self) -> Vec<i32> {
        [&self.part.tree[..], &self.walls].concat()
    }
    /// `lit` if this finished area has a shape, and otherwise the opposite.
    fn compare(&self, form: &Form, lit: i32) -> i32 {
        if self.form().is(form) { lit } else { -lit }
    }
}

/// Looks for ways that a shape can lie.
struct Look<'a, F> {
    board: &'a Board,
    parts: &'a Parts,
    val: &'a F,
    /// The places of the way that is looked at.
    inside: Vec<bool>,
    watch: &'a Watch<'a>,
}

impl<F: Fn(i32) -> i8> Look<'_, F> {
    /// What follows for an area that isn't finished yet when `lit` tells whether it gets this
    /// shape. `last` is a way that may still fit.
    fn grow(
        &mut self,
        area: &Area,
        form: &Form,
        lit: i32,
        why: &[i32],
        last: &mut Vec<usize>,
        say: &mut impl FnMut(i32, Vec<i32>),
    ) -> Result<(), Stopped> {
        let holds = (self.val)(lit);
        if holds < 0 {
            // It must not stop here if it has the shape already.
            if let (&[(_, wall)], Some(own)) = (&area.exits[..], &area.form)
                && own.is(form)
            {
                say(-wall, [&area.why(), why, &[-lit]].concat());
            }
            return Ok(());
        }
        let spots = &self.board.spots;
        let lies = |place: &&usize| spots[**place].is_some();
        let own: Vec<_> = area
            .part
            .cells
            .iter()
            .copied()
            .filter(|k| lies(&k))
            .collect();
        let Some(start) = own.first().and_then(|&place| spots[place]) else {
            return Ok(());
        };
        if holds == 0 && !last.is_empty() && self.fits(&own, last)?.is_ok() {
            return Ok(());
        }
        let mut ways: Vec<Vec<usize>> = vec![];
        let mut against = vec![];
        if own.len() <= form.0[0].len() {
            for turned in &form.0 {
                for one in turned.iter().filter(|one| one.kind == start.kind) {
                    let shifted = turned.iter().map(|spot| Spot {
                        at: spot.at - one.at + start.at,
                        ..*spot
                    });
                    let places = shifted.map(|spot| self.board.places.get(&spot).copied());
                    let Some(way) = places.collect::<Option<Vec<_>>>() else {
                        continue;
                    };
                    match self.fits(&own, &way)? {
                        Err(clash) => against.extend(clash),
                        Ok(()) if holds == 0 => {
                            *last = way;
                            return Ok(());
                        }
                        Ok(()) => ways.push(way),
                    }
                }
            }
        }
        let mut why = [&area.part.tree, why, &against].concat();
        if ways.is_empty() {
            say(-lit, why);
            return Ok(());
        }
        why.push(lit);
        for &(next, wall) in &area.exits {
            if self.board.spots[next].is_none() {
                continue;
            }
            let those = ways.iter().filter(|way| way.contains(&next)).count();
            if those == 0 {
                say(wall, why.clone());
            } else if those == ways.len() {
                say(-wall, why.clone());
            }
        }
        Ok(())
    }

    /// Whether an area with these places can be this one. If it can't, says which wall is against
    /// it, unless one of its places lies outside.
    fn fits(&mut self, own: &[usize], way: &[usize]) -> Result<Result<(), Option<i32>>, Stopped> {
        self.watch.steps(way.len() as u32)?;
        for &place in way {
            self.inside[place] = true;
        }
        let fits = self.compare(own, way);
        for &place in way {
            self.inside[place] = false;
        }
        Ok(fits)
    }
    fn compare(&self, own: &[usize], way: &[usize]) -> Result<(), Option<i32>> {
        if !own.iter().all(|&place| self.inside[place]) {
            return Err(None);
        }
        for &place in way {
            for &(next, wall) in &self.parts.adj[place] {
                let is = (self.val)(wall);
                if self.inside[next] && is > 0 {
                    return Err(Some(wall));
                }
                if !self.inside[next] && is < 0 && self.board.spots[next].is_some() {
                    return Err(Some(-wall));
                }
            }
        }
        Ok(())
    }
}
