//! Says for the solver what hangs together. It has conditions of its own for areas, and for what
//! they add up to.
use super::builder::{Builder, Kept, NO, Sum, SumKey, YES};
use super::shapes::{Shapes, looks};
use logic_grids_rules::{Grid, How, Result, Step, WebLink, firsts};
use logic_grids_solver::{Condition, Integer, Link, Literal, Op};
use std::cell::OnceCell;
use std::rc::Rc;

/// Places that may hang together.
pub struct Web {
    pub on: Vec<Literal>,
    pub links: Vec<WebLink<Literal>>,
    /// Two linked places are in one part only when their own link is joined.
    exact: bool,
    parts: OnceCell<Parts>,
    labels: OnceCell<Labels>,
}

/// What the solver knows about the parts of a web.
struct Parts {
    /// The position of the condition that says which places lie in one part. It has a place for the
    /// size of every part.
    areas: usize,
    /// Links between points. These are the places and, where a link can lie inside of a part
    /// unjoined, the links too.
    walls: Vec<Link>,
    points: usize,
    /// Two places with different ones are never in the same part.
    far: Vec<usize>,
    /// The positions of the conditions that add something up over every part, by what is added.
    totals: Kept<Vec<(usize, SumKey)>, usize>,
    /// By what counts as the same shape, and the cells that belong to none.
    shapes: Kept<(How, Vec<usize>), Rc<Shapes>>,
}

struct Labels {
    /// Whether a place is the first of its part. Every place that isn't on is a part of its own.
    heads: Vec<Literal>,
    /// The position of the first place in the part of every place.
    firsts: Vec<Sum>,
}

impl Web {
    pub fn new(on: Vec<Literal>, links: Vec<WebLink<Literal>>, exact: bool) -> Self {
        Self {
            on,
            links,
            exact,
            parts: OnceCell::new(),
            labels: OnceCell::new(),
        }
    }

    fn parts(&self, model: &Builder) -> Result<&Parts> {
        if let Some(parts) = self.parts.get() {
            return Ok(parts);
        }
        let parts = self.make_parts(model)?;
        Ok(self.parts.get_or_init(|| parts))
    }
    fn make_parts(&self, model: &Builder) -> Result<Parts> {
        let size = self.on.len();
        let joined = self.links.iter().map(|link| {
            let joined = model.and(&[self.on[link.a], self.on[link.b], link.joined])?;
            Ok((link.a, link.b, joined))
        });
        let joined = joined.collect::<Result<Vec<_>>>()?;
        // Between two places that are not joined themselves but may still be in one part, the link
        // is a point of its own.
        let (points, walls) = if self.exact {
            let walls = joined
                .iter()
                .map(|&(a, b, on)| (a, b, -on))
                .collect::<Vec<_>>();
            (size, walls)
        } else {
            let both = |(k, &(a, b, on)): (usize, &Link)| [(a, size + k, -on), (size + k, b, -on)];
            let walls = joined.iter().enumerate().flat_map(both).collect();
            (size + joined.len(), walls)
        };
        let maybe = joined.iter().filter(|&&(_, _, on)| on != NO);
        let far = firsts(size, maybe.map(|&(a, b, _)| (a, b)));
        let areas = model.say(Condition::Areas {
            walls: walls.clone(),
            sizes: vec![None; points],
        })?;
        Ok(Parts {
            areas,
            walls,
            points,
            far,
            totals: Kept::default(),
            shapes: Kept::default(),
        })
    }

    /// Makes sure that no link lies unjoined inside of a part.
    pub fn say_exact(&self, model: &Builder) -> Result<()> {
        self.parts(model).map(|_| ())
    }

    /// Whether two places can be in one part at all.
    pub fn near(&self, model: &Builder, a: usize, b: usize) -> Result<bool> {
        let far = &self.parts(model)?.far;
        Ok(self.on[a] != NO && self.on[b] != NO && far[a] == far[b])
    }

    /// Adds up an amount for every place in the part of a place, which has to be on.
    pub fn total(&self, model: &Builder, amounts: &[(usize, Sum)], at: usize) -> Result<Sum> {
        let parts = self.parts(model)?;
        let far = &parts.far;
        let counts = |&&(place, ref sum): &&(usize, Sum)| {
            far[place] == far[at] && self.on[place] != NO && (sum.low != 0 || sum.high != 0)
        };
        let own: Vec<_> = amounts.iter().filter(counts).cloned().collect();
        match &own[..] {
            [] => return Ok(Sum::known(0)),
            [(place, sum)] if *place == at => return Ok(sum.clone()),
            _ => {}
        }
        let (mut low, mut high) = (0, 0);
        for (place, sum) in &own {
            low += if *place == at {
                sum.low
            } else {
                sum.low.min(0)
            };
            high += if *place == at {
                sum.high
            } else {
                sum.high.max(0)
            };
        }
        let alike = far.iter().filter(|&&one| one == far[at]).count();
        let is_one = |(_, sum): &(usize, Sum)| sum.is_known() && sum.k == 1;
        let condition = if self.exact && own.len() == alike && own.iter().all(is_one) {
            parts.areas
        } else {
            let key = own.iter().map(|(place, sum)| (*place, sum.key())).collect();
            parts.totals.or_make(key, || {
                let nothing = model.int(0, 0)?;
                let mut amounts = vec![nothing; parts.points];
                for (place, sum) in &own {
                    amounts[*place] = model.as_int(sum)?;
                }
                model.say(Condition::Totals {
                    walls: parts.walls.clone(),
                    amounts,
                    totals: vec![None; parts.points],
                })
            })?
        };
        Ok(model.of_int(slot(model, condition, at, low, high)?))
    }

    /// Compares the shapes of parts. The places of the web have to be the cells of the grid.
    pub fn shapes(
        &self,
        model: &Builder,
        grid: &Grid,
        how: How,
        without: &[usize],
    ) -> Result<Rc<Shapes>> {
        let parts = self.parts(model)?;
        parts.shapes.or_make((how, without.to_vec()), || {
            let (looks, walls) = (looks(grid, how), parts.walls.clone());
            Shapes::new(model, looks, walls, parts.points, without).map(Rc::new)
        })
    }

    fn labels(&self, model: &Builder) -> Result<&Labels> {
        if let Some(labels) = self.labels.get() {
            return Ok(labels);
        }
        let labels = self.make_labels(model)?;
        Ok(self.labels.get_or_init(|| labels))
    }
    fn make_labels(&self, model: &Builder) -> Result<Labels> {
        let far = &self.parts(model)?.far;
        // How many places before each one can be in one part with it.
        let mut seen = vec![0i64; far.len()];
        let mut ranks = vec![];
        for &one in far {
            ranks.push(seen[one]);
            seen[one] += 1;
        }
        // One place of every part is its head, and everyone adds up to the rank of the same head.
        // Nobody comes before it.
        let heads: Vec<_> = far
            .iter()
            .enumerate()
            .map(|(place, &one)| if one == place { YES } else { model.bool() })
            .collect();
        let ones: Vec<_> = heads
            .iter()
            .map(|&head| Sum::of_truth(head))
            .enumerate()
            .collect();
        let rank = |(place, &head): (usize, &Literal)| {
            Ok((place, model.only(head, &Sum::known(ranks[place]))?))
        };
        let ranked = heads
            .iter()
            .enumerate()
            .map(rank)
            .collect::<Result<Vec<_>>>()?;
        let first = |place: usize| {
            if self.on[place] == NO {
                return Ok(Sum::known(0));
            }
            model.compare(&self.total(model, &ones, place)?, Op::Equal, 1, None)?;
            let label = self.total(model, &ranked, place)?;
            model.compare(&label, Op::AtMost, ranks[place], None)?;
            Ok(label)
        };
        let firsts = (0..far.len()).map(first).collect::<Result<_>>()?;
        Ok(Labels { heads, firsts })
    }

    pub fn together(&self, model: &Builder, a: usize, b: usize) -> Result<Literal> {
        if !self.near(model, a, b)? {
            return Ok(NO);
        }
        if a == b {
            return Ok(self.on[a]);
        }
        let between = |link: &&WebLink<_>| [(a, b), (b, a)].contains(&(link.a, link.b));
        if self.exact
            && let Some(link) = self.links.iter().find(between)
        {
            return model.and(&[self.on[a], self.on[b], link.joined]);
        }
        let firsts = &self.labels(model)?.firsts;
        let apart = model.add(&[(1, firsts[a].clone()), (-1, firsts[b].clone())])?;
        model.and(&[self.on[a], self.on[b], model.equals(&apart, 0)?])
    }
    pub fn first(&self, model: &Builder, place: usize) -> Result<Literal> {
        if self.on[place] == NO {
            return Ok(NO);
        }
        model.and(&[self.on[place], self.labels(model)?.heads[place]])
    }
}

/// The number that a condition adds up for the part of this place.
fn slot(model: &Builder, condition: usize, at: usize, low: i64, high: i64) -> Result<Integer> {
    let mut conditions = model.conditions.borrow_mut();
    let (Condition::Areas { sizes: slots, .. } | Condition::Totals { totals: slots, .. }) =
        &mut conditions[condition]
    else {
        unreachable!("only these conditions add something up");
    };
    if let Some(int) = slots[at] {
        return Ok(int);
    }
    let int = model.int(low, high)?;
    slots[at] = Some(int);
    Ok(int)
}

/// Everything that can be reached, with a number of steps. Without that number, a ring could hold
/// itself up. When it is `exact`, it is the fewest steps. Otherwise it only grows on the way, which
/// is easier.
pub fn spread(
    model: &Builder,
    start: &[Literal],
    steps: &[Step<Literal>],
    exact: bool,
) -> Result<Vec<Sum>> {
    let open: Vec<_> = steps.iter().filter(|step| step.holds != NO).collect();
    let could = could_reach(start, &open);
    let most = could.iter().copied().map(i64::from).sum::<i64>() - 1;
    let reached: Vec<_> = start
        .iter()
        .zip(&could)
        .map(|(&on, &could)| match (on, could) {
            (YES, _) => YES,
            (_, true) => model.bool(),
            _ => NO,
        })
        .collect();
    let count = |&could: &bool| {
        if could {
            model.fresh(0, most)
        } else {
            Ok(Sum::known(0))
        }
    };
    let counts = could.iter().map(count).collect::<Result<Vec<_>>>()?;
    let mut into = vec![vec![]; start.len()];
    for step in open {
        if !could[step.from] || start[step.to] == YES {
            continue;
        }
        let taken = model.and(&[reached[step.from], step.holds])?;
        let back = [
            (1, counts[step.from].clone()),
            (-1, counts[step.to].clone()),
        ];
        let back = model.add(&back)?;
        model.require(&[-taken, reached[step.to]])?;
        if exact {
            model.require(&[
                -taken,
                model.at_most(&model.add(&[(-1, back.clone())])?, 1)?,
            ])?;
        }
        into[step.to].push(model.and(&[taken, model.at_most(&back, -1)?])?);
    }
    for (k, &on) in start.iter().enumerate() {
        if exact {
            model.require(&[-on, model.at_most(&counts[k], 0)?])?;
        }
        if on == YES || !could[k] {
            continue;
        }
        model.require(&[-on, reached[k]])?;
        let from: Vec<_> = [-reached[k], on]
            .into_iter()
            .chain(into[k].iter().copied())
            .collect();
        model.require(&from)?;
    }
    let sums = counts.iter().zip(&reached);
    Ok(sums.map(|(sum, &there)| sum.with(there)).collect())
}

/// Which places can be reached if every open step can be taken.
fn could_reach(start: &[Literal], open: &[&Step<Literal>]) -> Vec<bool> {
    let mut next = vec![vec![]; start.len()];
    for step in open {
        next[step.from].push(step.to);
    }
    let mut could: Vec<_> = start.iter().map(|&on| on != NO).collect();
    let mut now: Vec<_> = (0..start.len()).filter(|&k| could[k]).collect();
    while let Some(from) = now.pop() {
        for &to in &next[from] {
            if !could[to] {
                could[to] = true;
                now.push(to);
            }
        }
    }
    could
}
