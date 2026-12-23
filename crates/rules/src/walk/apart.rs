//! Takes apart what is asked about every area.
//!
//! A translation goes through all cells instead of all areas, and asks the same about the area of
//! each. Most parts of a rule are about few cells, such as those around one corner. They hold for
//! every area that has none of these cells, and any other area is met at one of them. So nothing
//! has to be asked anywhere else.
use super::mode::{Mode, Result, Way};
use super::walker::{Walker, bind};
use crate::form::{Is, Kind, Node, Place, Sort};
use crate::pieces::{All, Join, Piece};

/// Stands for the cell of an area that has none of the cells that are asked about.
pub const ELSEWHERE: usize = usize::MAX;

/// Something that has to hold for every area, or must not.
#[derive(Clone)]
pub struct Part<'n, T> {
    pub node: &'n Node,
    /// The places that the names in use stand for. The area itself is [`ELSEWHERE`].
    pub env: Vec<Place>,
    pub want: bool,
    /// It is only asked where all of these hold, and for an area that has all of these cells.
    when: Vec<T>,
    cells: Vec<usize>,
}

impl<'n, T> Part<'n, T> {
    /// All that is asked, before it is taken apart.
    pub(super) fn whole(node: &'n Node, env: Vec<Place>, want: bool) -> Self {
        Self {
            node,
            env,
            want,
            when: vec![],
            cells: vec![],
        }
    }
}

/// What is asked about areas under a name.
pub struct Asked<'n, M: Mode> {
    node: &'n Node,
    name: usize,
    way: Way,
    want: bool,
    parts: Vec<Part<'n, M::Truth>>,
    /// By cell, which of the parts have to be asked there. Nothing if it is asked as a whole.
    by_cell: Option<Vec<Vec<usize>>>,
}

impl<M: Mode> Walker<'_, M> {
    /// Prepares what is asked about each of the places at `each`, which get a name. `want` tells
    /// whether it matters that all of them hold, or that none does.
    pub fn asked<'n>(
        &self,
        node: &'n Node,
        (each, name): (&Node, usize),
        env: &[Place],
        way: Way,
        want: bool,
    ) -> Result<Asked<'n, M>> {
        let mut asked = Asked {
            node,
            name,
            way,
            want,
            parts: vec![],
            by_cell: None,
        };
        let Sort::Places(kind @ Kind::Area(_)) = each.sort else {
            return Ok(asked);
        };
        if !self.goes_by_cells(each, name, node) {
            return Ok(asked);
        }
        let area = Place {
            kind,
            index: ELSEWHERE,
        };
        let whole = Part::whole(node, bind(env, name, area), want);
        self.take_apart(name, whole, &mut asked.parts)?;
        let mut by_cell = vec![vec![]; self.puzzle.count(Kind::CELL)];
        for (k, enough) in self.mode.enough(&asked.parts)?.into_iter().enumerate() {
            match (asked.parts[k].cells.first(), enough) {
                (Some(&cell), _) => by_cell[cell].push(k),
                (None, Some(cells)) => cells.iter().for_each(|&cell| by_cell[cell].push(k)),
                (None, None) => by_cell.iter_mut().for_each(|own| own.push(k)),
            }
        }
        asked.by_cell = Some(by_cell);
        Ok(asked)
    }

    /// Finds the smallest parts that have to be as they are wanted, each by itself.
    fn take_apart<'n>(
        &self,
        name: usize,
        part: Part<'n, M::Truth>,
        to: &mut Vec<Part<'n, M::Truth>>,
    ) -> Result<()> {
        self.mode.step()?;
        let (node, want) = (part.node, part.want);
        let inner = |k: usize, want: bool| Part {
            node: node.tree(k),
            want,
            ..part.clone()
        };
        match &node.is {
            Is::Piece {
                piece: Piece::Not(_),
                ..
            } => self.take_apart(name, inner(0, !want), to),
            Is::Piece {
                piece: Piece::If(_),
                ..
            } if !want => {
                self.take_apart(name, inner(0, true), to)?;
                self.take_apart(name, inner(1, false), to)
            }
            Is::Piece {
                piece: Piece::Join(join),
                parts,
                ..
            } if want == (*join == Join::And) => {
                (0..parts.len()).try_for_each(|k| self.take_apart(name, inner(k, want), to))
            }
            Is::Piece {
                piece: Piece::All(all),
                ..
            } if want == (*all == All::All) => {
                let (new, places) = (node.new_name(0), node.tree(1));
                let is_area = matches!(places.sort, Sort::Places(Kind::Area(_)));
                if let Some((areas, ELSEWHERE)) = self.area_meant(places, &part.env)? {
                    if self.is_steady(node.tree(2), new, areas)? {
                        to.push(part);
                        return Ok(());
                    }
                    for cell in self.puzzle.every(Kind::CELL) {
                        let mut inner = inner(2, want);
                        inner.env = bind(&part.env, new, cell);
                        if !inner.cells.contains(&cell.index) {
                            inner.cells.push(cell.index);
                        }
                        self.take_apart(name, inner, to)?;
                    }
                } else if is_area || places.about.contains(&name) {
                    to.push(part);
                } else {
                    for member in self.places(places, &part.env)? {
                        let mut inner = inner(2, want);
                        inner.env = bind(&part.env, new, member.place);
                        inner.when.push(member.on);
                        self.take_apart(name, inner, to)?;
                    }
                }
                Ok(())
            }
            _ => {
                to.push(part);
                Ok(())
            }
        }
    }
}

impl<M: Mode> Asked<'_, M> {
    /// Whether it holds for one of the places. What another cell of the same area is asked too
    /// doesn't count here.
    pub fn truth(&self, walker: &Walker<M>, env: &[Place]) -> Result<M::Truth> {
        let Some(by_cell) = &self.by_cell else {
            return walker.truth(self.node, env, self.way);
        };
        let (mode, place) = (walker.mode, env[self.name]);
        let Kind::Area(areas) = place.kind else {
            unreachable!("only areas are asked in parts");
        };
        let web = walker.web(areas)?;
        let mut all = vec![];
        for &k in &by_cell[place.index] {
            let part = &self.parts[k];
            let mut any: Vec<_> = part.when.iter().cloned().map(|on| mode.not(on)).collect();
            for &cell in part.cells.iter().filter(|&&cell| cell != place.index) {
                any.push(mode.not(mode.together(&web.web, place.index, cell)?));
            }
            let mut env = part.env.clone();
            env[self.name] = place;
            let way = if part.want == self.want {
                self.way
            } else {
                self.way.opposite()
            };
            let holds = walker.truth(part.node, &env, way)?;
            any.push(if part.want { holds } else { mode.not(holds) });
            all.push(mode.or(&any)?);
        }
        let all = mode.and(&all)?;
        Ok(if self.want { all } else { mode.not(all) })
    }
}
