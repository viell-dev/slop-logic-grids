//! Shapes of areas. The solver compares them itself, because trying every way to bring one area onto
//! another takes too many conditions on all but the smallest boards.
use super::builder::{Builder, Kept, NO, Sum, YES};
use super::webs::Web;
use logic_grids_rules::{At, Grid, How, Result};
use logic_grids_solver::{Condition, Link, Literal, Op, Other, Spot};
use std::rc::Rc;

/// Cells that have a shape.
pub enum Group {
    /// The same ones for every answer.
    Fixed(Vec<usize>),
    /// The area of a cell, apart from some cells that never count.
    Area {
        web: Rc<Web>,
        of: usize,
        without: Vec<usize>,
    },
}

/// Whether two groups have the same shape, if the solver can compare them itself.
pub fn compare(
    model: &Builder,
    grid: &Grid,
    how: How,
    groups: [&Group; 2],
) -> Result<Option<Literal>> {
    match groups {
        [Group::Area { web, of, without }, Group::Fixed(cells)]
        | [Group::Fixed(cells), Group::Area { web, of, without }] => {
            let on = web.on[*of];
            let shapes = web.shapes(model, grid, how, without)?;
            let is = shapes.compare(model, *of, With::Cells(cells.clone()))?;
            if cells.is_empty() {
                return model.or(&[-on, is]).map(Some);
            }
            // The solver sees more when it also knows how large the area has to be.
            let counts = (0..web.on.len()).filter(|cell| !without.contains(cell));
            let ones: Vec<_> = counts.map(|cell| (cell, Sum::known(1))).collect();
            let size = web.total(model, &ones, *of)?;
            let many = cells.iter().map(|_| 1).sum();
            model.compare(&size, Op::Equal, many, Some(is))?;
            model.and(&[on, is]).map(Some)
        }
        [
            Group::Area { web, of, without },
            Group::Area {
                web: other_web,
                of: other,
                without: other_without,
            },
        ] if Rc::ptr_eq(web, other_web) && without == other_without => {
            let [on, other_on] = [web.on[*of], web.on[*other]];
            let shapes = web.shapes(model, grid, how, without)?;
            let is = shapes.compare(model, *of.min(other), With::Area(*of.max(other)))?;
            if on == YES && other_on == YES {
                return Ok(Some(is));
            }
            // An area that isn't there has no cells, and neither has one of which none count.
            let empty = |cell: usize, on: Literal| {
                let none = if without.is_empty() {
                    NO
                } else {
                    shapes.compare(model, cell, With::Cells(vec![]))?
                };
                model.or(&[-on, none])
            };
            let neither = model.and(&[empty(*of, on)?, empty(*other, other_on)?])?;
            let both = model.and(&[on, other_on, is])?;
            model.or(&[both, neither]).map(Some)
        }
        _ => Ok(None),
    }
}

/// What the area of a cell is compared with.
#[derive(Clone, PartialEq, Eq, Hash)]
enum With {
    Area(usize),
    Cells(Vec<usize>),
}

/// A condition of the solver that compares the areas of a web.
pub struct Shapes {
    condition: usize,
    looks: Vec<Vec<Spot>>,
    known: Kept<(usize, With), Literal>,
}

impl Shapes {
    /// `points` counts the cells, and whatever else hangs together in the web after them.
    pub fn new(
        model: &Builder,
        looks: Vec<Vec<Spot>>,
        walls: Vec<Link>,
        points: usize,
        without: &[usize],
    ) -> Result<Self> {
        let lie = |look: &Vec<Spot>| {
            let mut lie: Vec<_> = look.iter().copied().map(Some).collect();
            lie.resize(points, None);
            for &cell in without {
                lie[cell] = None;
            }
            lie
        };
        let condition = model.say(Condition::Shapes {
            walls,
            looks: looks.iter().map(lie).collect(),
            same: vec![],
        })?;
        Ok(Self {
            condition,
            looks,
            known: Kept::default(),
        })
    }

    fn compare(&self, model: &Builder, cell: usize, with: With) -> Result<Literal> {
        self.known.or_make((cell, with.clone()), || {
            model.watch.step()?;
            let other = match with {
                With::Area(other) => Other::Area(other),
                With::Cells(cells) => {
                    let lie = |look: &Vec<Spot>| cells.iter().map(|&cell| look[cell]).collect();
                    Other::Shape(self.looks.iter().map(lie).collect())
                }
            };
            let lit = model.bool();
            let mut conditions = model.conditions.borrow_mut();
            let Condition::Shapes { same, .. } = &mut conditions[self.condition] else {
                unreachable!("this condition compares shapes");
            };
            same.push((cell, other, lit));
            Ok(lit)
        })
    }
}

/// Where every cell lies after each turn, with one number for its position.
pub fn looks(grid: &Grid, how: How) -> Vec<Vec<Spot>> {
    let turned = grid.turned(how);
    // No two positions get the same number, not even after a shift.
    let room = |k: usize| {
        let all = turned.iter().flatten().map(|(at, _)| i64::from(at[k]));
        let (low, high) = all.fold((0, 0), |(low, high), at| (low.min(at), high.max(at)));
        2 * (high - low) + 1
    };
    let [line, levels] = [room(1), room(2)];
    let spot = |&(at, kind): &(At, usize)| {
        let [x, y, level] = at.map(i64::from);
        Spot {
            kind,
            at: (x * line + y) * levels + level,
        }
    };
    turned
        .iter()
        .map(|look| look.iter().map(spot).collect())
        .collect()
}
