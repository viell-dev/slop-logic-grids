//! Shorter ways to ask about the cells that areas have in common with something.
use super::apart::{ELSEWHERE, Part};
use super::mode::{Mode, Result, Way};
use super::walker::{Ask, Member, Walker, bind};
use crate::form::{Is, Kind, Named, Node, Place, Sort};
use crate::pieces::Piece;

/// Up to how many cells are compared with each other to tell their areas apart.
const FEW_CELLS: usize = 20;

impl<M: Mode> Walker<'_, M> {
    /// Whether something holds for all cells of an area, or for any of them, if it is the same for
    /// each. One cell is enough then.
    pub fn same_for_each(
        &self,
        (cells, name): (&Node, usize),
        says: &Node,
        env: &[Place],
        way: Way,
        all: bool,
    ) -> Result<Option<M::Truth>> {
        if !M::LOOSE {
            return Ok(None);
        }
        let Some((areas, cell)) = self.area_meant(cells, env)? else {
            return Ok(None);
        };
        let mode = self.mode;
        if self.is_steady(says, name, areas)? {
            // A cell that is in no area has no cells to ask about.
            let on = self.web(areas)?.on[cell].clone();
            let cell = Place {
                kind: Kind::CELL,
                index: cell,
            };
            let holds = self.truth(says, &bind(env, name, cell), way)?;
            let holds = if all {
                mode.or(&[mode.not(on), holds])
            } else {
                mode.and(&[on, holds])
            };
            return holds.map(Some);
        }
        // "One of these lies in that area" can be turned around.
        if !all
            && let Is::Piece {
                piece: Piece::In(_),
                ..
            } = says.is
            && matches!(says.tree(0).is, Is::Name(own) if own == name)
            && !says.tree(1).about.contains(&name)
            && let Some((other, to)) = self.area_meant(says.tree(1), env)?
            && self.splits(other, areas)?
        {
            let near = mode.together(&self.web(areas)?.web, cell, to)?;
            return mode.and(&[self.web(other)?.on[to].clone(), near]).map(Some);
        }
        Ok(None)
    }

    /// Whether a tree says the same for all cells that lie in one of these areas together. It may
    /// only ask for larger areas that such a cell lies in.
    pub(super) fn is_steady(&self, node: &Node, name: usize, areas: usize) -> Result<bool> {
        let is_name = |node: &Node| matches!(node.is, Is::Name(own) if own == name);
        let Is::Piece { piece, parts, .. } = &node.is else {
            return Ok(!is_name(node));
        };
        if !node.about.contains(&name) {
            return Ok(true);
        }
        for (k, part) in (0..parts.len()).filter_map(|k| Some((k, node.maybe(k)?))) {
            let steady = if !is_name(part) {
                self.is_steady(part, name, areas)?
            } else if let Some(larger) = match piece {
                Piece::AreaOf(_) => areas_of(node),
                Piece::In(_) if k == 0 => areas_of(node.tree(1)),
                _ => None,
            } {
                self.splits(areas, larger)?
            } else {
                false
            };
            if !steady {
                return Ok(false);
            }
        }
        Ok(true)
    }
    fn splits(&self, areas: usize, larger: usize) -> Result<bool> {
        self.mode
            .splits(&self.web(areas)?.web, &self.web(larger)?.web)
    }

    /// The areas for which something can hold, if only few cells matter. Each of them comes once, by
    /// one of these cells.
    pub fn few_areas(
        &self,
        (areas, name): (&Node, usize),
        says: &Node,
        env: &[Place],
    ) -> Result<Option<Vec<Member<M::Truth>>>> {
        let (Sort::Places(kind @ Kind::Area(number)), Is::Piece { piece, .. }) =
            (areas.sort, &areas.is)
        else {
            return Ok(None);
        };
        if !self.goes_by_cells(areas, name, says) {
            return Ok(None);
        }
        let elsewhere = Place {
            kind,
            index: ELSEWHERE,
        };
        let part = Part::whole(says, bind(env, name, elsewhere), false);
        let Some(mut cells) = self.mode.enough(&[part])?.remove(0) else {
            return Ok(None);
        };
        if cells.len() > FEW_CELLS {
            return Ok(None);
        }
        cells.sort_unstable();
        let Some(members) = piece.loose(&Ask {
            walker: self,
            mode: self.mode,
            node: areas,
            env,
            way: Way::Asked,
        })?
        else {
            return Ok(None);
        };
        let web = self.web(number)?;
        let mut few = vec![];
        for Member { place, on } in members {
            let Ok(k) = cells.binary_search(&place.index) else {
                continue;
            };
            let mut first = vec![on];
            for &before in &cells[..k] {
                let same = self.mode.together(&web.web, place.index, before)?;
                first.push(self.mode.not(same));
            }
            let on = self.mode.and(&first)?;
            few.push(Member { place, on });
        }
        Ok(Some(few))
    }
}

/// The areas by their number, if a tree gives the cells of one of them.
fn areas_of(node: &Node) -> Option<usize> {
    match &node.is {
        Is::Piece {
            piece: Piece::AreaOf(_),
            ..
        } => match node.named(0) {
            Named::Areas(areas) => Some(*areas),
            _ => None,
        },
        Is::Piece {
            piece: Piece::At(_),
            ..
        } => match node.tree(0).sort {
            Sort::Place(Kind::Area(areas)) => Some(areas),
            _ => None,
        },
        _ => None,
    }
}
