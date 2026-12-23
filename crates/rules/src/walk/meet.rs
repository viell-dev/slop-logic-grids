//! Shorter ways to ask which areas have cells in common with something.
use super::apart::{ELSEWHERE, Part};
use super::mode::{Mode, Result, Way};
use super::walker::{Ask, Member, Walker, bind};
use crate::form::{Is, Kind, Node, Place, Sort};
use crate::pieces::Piece;

/// Up to how many cells are compared with each other to tell their areas apart.
const FEW_CELLS: usize = 20;

impl<M: Mode> Walker<'_, M> {
    /// Whether something holds for one of some places, if that asks whether two areas have a cell in
    /// common.
    pub fn meet(
        &self,
        (places, name): (&Node, usize),
        says: &Node,
        env: &[Place],
    ) -> Result<Option<M::Truth>> {
        let Is::Piece {
            piece: Piece::In(_),
            ..
        } = says.is
        else {
            return Ok(None);
        };
        let (cell, other) = (says.tree(0), says.tree(1));
        if !matches!(cell.is, Is::Name(own) if own == name) || other.about.contains(&name) {
            return Ok(None);
        }
        let (Some((one, at)), Some((other, to))) =
            (self.area_meant(places, env)?, self.area_meant(other, env)?)
        else {
            return Ok(None);
        };
        self.mode
            .meet((&self.web(one)?.web, at), (&self.web(other)?.web, to))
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
        let members = piece.loose(&Ask {
            walker: self,
            mode: self.mode,
            node: areas,
            env,
            way: Way::Asked,
        })?;
        let web = self.web(number)?;
        let mut few = vec![];
        for Member { place, on } in members.into_iter().flatten() {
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
