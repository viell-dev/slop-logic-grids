//! Compares the shapes of areas. An area is finished when only walls are left around it. Two
//! finished ones have the same shape or not. An area that has to become a certain shape has only
//! few ways to lie on the board. No way left is a contradiction, and what all of them have in
//! common is certain.
use crate::model::{Link, Other, Spot};
use crate::parts::{Part, Parts, Set};
use crate::propagate::Step;
use crate::watch::{Stopped, Watch};
use std::collections::HashMap;
use std::rc::Rc;

/// Forms with so many spots together are remembered before all of them are forgotten.
const MOST_SPOTS: usize = 1 << 21;

pub struct Shapes {
    id: usize,
    parts: Parts,
    board: Board,
    pairs: Vec<Pair>,
    /// The pairs that every place is in.
    of: Vec<Vec<usize>>,
    /// The pairs to look at: something followed from the last look, or something that it depended
    /// on has changed since.
    due: Set,
    /// The pairs that have `ways`.
    grown: Vec<usize>,
    forms: Forms,
}

/// The area of a place, and what it is compared with.
struct Pair {
    place: usize,
    with: With,
    /// Holds exactly when their shapes are the same.
    lit: i32,
    /// Few ever get that far.
    ways: Option<Box<Ways>>,
}
/// What the last look for ways that a shape can lie left behind.
struct Ways {
    /// All their places.
    on: Set,
    /// One that was possible. It usually still is.
    last: Vec<usize>,
}
enum With {
    /// The area of another place.
    Area(usize),
    Form(Rc<Form>),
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
        let pair = |(place, other, lit): &(usize, Other, i32)| Pair {
            place: *place,
            with: match other {
                Other::Area(other) => With::Area(*other),
                Other::Shape(turned) => With::Form(Form::new(turned.iter().cloned())),
            },
            lit: *lit,
            ways: None,
        };
        let mut of = vec![vec![]; spots.len()];
        let mut due = Set::new(same.len());
        for (k, (place, other, _)) in same.iter().enumerate() {
            due.insert(k);
            of[*place].push(k);
            if let Other::Area(other) = other {
                of[*other].push(k);
            }
        }
        Self {
            id,
            parts: Parts::new(spots.len(), walls),
            pairs: same.iter().map(pair).collect(),
            of,
            due,
            grown: vec![],
            board: Board {
                places: spots.iter().enumerate().filter_map(lies).collect(),
                spots,
            },
            forms: Forms {
                looks,
                known: HashMap::new(),
                spots: 0,
            },
        }
    }

    /// Numbers all inputs: first the walls, and then what tells whether two shapes are the same.
    pub fn inputs(&self, watch: impl FnMut((usize, i32))) {
        let walls = self.parts.walls.iter().map(|&(_, _, wall)| wall);
        let lits = self.pairs.iter().map(|pair| pair.lit);
        walls.chain(lits).enumerate().for_each(watch);
    }

    pub fn check(
        &mut self,
        val: &impl Fn(i32) -> i8,
        inputs: &mut Vec<usize>,
        out: &mut Vec<Step>,
        watch: &Watch,
    ) -> Result<(), Stopped> {
        watch.steps((self.parts.walls.len() + self.pairs.len()) as u32)?;
        let walls = self.parts.walls.len();
        self.parts.changed.clear();
        for input in inputs.drain(..) {
            match input.checked_sub(walls) {
                None => self.parts.look(input, val),
                Some(pair) => self.due.insert(pair),
            }
        }
        self.parts.find(val);
        let parts = &self.parts;
        let mut touched = Set::new(parts.list().len());
        for place in parts.changed.iter() {
            touched.insert(parts.at[place]);
        }
        for part in touched.iter() {
            for &place in &parts.list()[part].cells {
                self.due.extend(&self.of[place]);
            }
        }
        for &k in &self.grown {
            let ways = self.pairs[k].ways.as_ref();
            if ways.is_some_and(|ways| ways.on.meets(&parts.changed)) {
                self.due.insert(k);
            }
        }
        let mut search = Search {
            board: &self.board,
            parts,
            val,
            exits: vec![0; parts.list().len()],
            areas: vec![None; parts.list().len()],
            forms: &mut self.forms,
            inside: Set::new(parts.at.len()),
            watch,
        };
        for &(from, to, wall) in &parts.walls {
            let (from, to) = (parts.at[from], parts.at[to]);
            if from != to && val(wall) <= 0 {
                search.exits[from] += 1;
                search.exits[to] += 1;
            }
        }
        let due: Vec<_> = self.due.iter().collect();
        for k in due {
            let pair = &mut self.pairs[k];
            let (before, had_ways) = (out.len(), pair.ways.is_some());
            search.compare(pair, &mut |p, why| {
                out.push(Step {
                    rule: self.id,
                    p,
                    why,
                });
            })?;
            if out.len() == before {
                self.due.remove(k);
            }
            if pair.ways.is_some() && !had_ways {
                self.grown.push(k);
            }
        }
        Ok(())
    }
}

/// An area as far as it is known.
struct Area<'a> {
    part: &'a Part,
    /// Where it can still go on: the next place, and the wall that could be there.
    exits: Vec<(usize, i32)>,
    /// What makes it as it is: what holds it together, and the walls around it.
    why: Vec<i32>,
    /// Only for one that is finished or has a single exit left.
    form: Option<Rc<Form>>,
}

/// Looks for what follows from the shapes of areas.
struct Search<'a, F> {
    board: &'a Board,
    parts: &'a Parts,
    val: &'a F,
    /// How many exits every part still has.
    exits: Vec<usize>,
    /// The parts that somebody needed more about.
    areas: Vec<Option<Rc<Area<'a>>>>,
    forms: &'a mut Forms,
    /// The places of the way that is looked at.
    inside: Set,
    watch: &'a Watch<'a>,
}

impl<'a, F: Fn(i32) -> i8> Search<'a, F> {
    fn area(&mut self, k: usize) -> Rc<Area<'a>> {
        if let Some(area) = &self.areas[k] {
            return area.clone();
        }
        let part = &self.parts.list()[k];
        let (mut why, mut exits) = (part.tree.clone(), vec![]);
        for &cell in &part.cells {
            for &(next, wall) in &self.parts.adj[cell] {
                if self.parts.at[next] == k {
                    continue;
                }
                if (self.val)(wall) > 0 {
                    why.push(wall);
                } else {
                    exits.push((next, wall));
                }
            }
        }
        let area = Rc::new(Area {
            part,
            why,
            form: (exits.len() <= 1).then(|| self.forms.of(part)),
            exits,
        });
        self.areas[k] = Some(area.clone());
        area
    }

    /// What follows for two areas, or for one and a shape.
    fn compare(
        &mut self,
        pair: &mut Pair,
        say: &mut impl FnMut(i32, Vec<i32>),
    ) -> Result<(), Stopped> {
        let lit = pair.lit;
        let holds = (self.val)(lit);
        let one = self.parts.at[pair.place];
        let (area, form, why) = match &pair.with {
            With::Form(form) => (one, form.clone(), vec![]),
            With::Area(other) => {
                let other = self.parts.at[*other];
                if one == other {
                    if holds <= 0 {
                        say(lit, self.parts.list()[one].tree.clone());
                    }
                    return Ok(());
                }
                let (area, finished) = match (self.exits[one], self.exits[other]) {
                    (_, 0) => (one, other),
                    (0, _) => (other, one),
                    _ => return Ok(()),
                };
                // There can be many pairs, and few of them lead anywhere before that is known.
                if holds == 0 && self.exits[area] > 0 {
                    return Ok(());
                }
                let finished = self.area(finished);
                let form = finished.form.clone().expect("the area is finished");
                (area, form, finished.why.clone())
            }
        };
        if holds < 0 && self.exits[area] > 1 {
            return Ok(());
        }
        let area = self.area(area);
        let is = area.form.as_ref().is_some_and(|own| own.is(&form));
        match area.exits[..] {
            [] => {
                let lit = if is { lit } else { -lit };
                if (self.val)(lit) <= 0 {
                    say(lit, [area.why.clone(), why].concat());
                }
                Ok(())
            }
            [(_, wall)] if holds < 0 => {
                // It must not stop here if it has the shape already.
                if is {
                    say(-wall, [area.why.clone(), why, vec![-lit]].concat());
                }
                Ok(())
            }
            _ => self.grow(&area, &form, &why, pair, say),
        }
    }

    /// What follows for an area that isn't finished yet, and may or must get a shape.
    fn grow(
        &mut self,
        area: &Area,
        form: &Form,
        why: &[i32],
        pair: &mut Pair,
        say: &mut impl FnMut(i32, Vec<i32>),
    ) -> Result<(), Stopped> {
        let lit = pair.lit;
        let holds = (self.val)(lit);
        let spots = &self.board.spots;
        let cells = area.part.cells.iter().copied();
        let own: Vec<_> = cells.filter(|&place| spots[place].is_some()).collect();
        let Some(start) = own.first().and_then(|&place| spots[place]) else {
            return Ok(());
        };
        let Ways { on, last } = &mut **pair.ways.get_or_insert_with(|| {
            Box::new(Ways {
                on: Set::new(spots.len()),
                last: vec![],
            })
        });
        on.clear();
        if holds == 0 && !last.is_empty() && self.fits(&own, last, on)?.is_ok() {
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
                    match self.fits(&own, &way, on)? {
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
    fn fits(
        &mut self,
        own: &[usize],
        way: &[usize],
        on: &mut Set,
    ) -> Result<Result<(), Option<i32>>, Stopped> {
        self.watch.steps(way.len() as u32)?;
        on.extend(way);
        self.inside.clear();
        self.inside.extend(way);
        Ok(self.against(own, way))
    }
    fn against(&self, own: &[usize], way: &[usize]) -> Result<(), Option<i32>> {
        if !own.iter().all(|&place| self.inside.contains(place)) {
            return Err(None);
        }
        for &place in way {
            for &(next, wall) in &self.parts.adj[place] {
                let is = (self.val)(wall);
                if self.inside.contains(next) && is > 0 {
                    return Err(Some(wall));
                }
                if !self.inside.contains(next) && is < 0 && self.board.spots[next].is_some() {
                    return Err(Some(-wall));
                }
            }
        }
        Ok(())
    }
}
