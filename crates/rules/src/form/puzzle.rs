//! A puzzle whose rules fit together.
use super::sort::Kind;
use super::tree::Node;
use crate::grids::{At, Grid, Spot};
use std::collections::HashMap;

/// One place, by its kind and its number among those.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct Place {
    pub kind: Kind,
    pub index: usize,
}

/// What stands on a place.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Entry {
    Truth(bool),
    Number(i32),
}

/// What the solution consists of. The player enters it, except for hidden layers.
#[derive(Debug)]
pub struct Layer {
    pub name: String,
    /// Its position among the layers.
    pub index: usize,
    pub on: Kind,
    /// The marks that it lies on, by position, if it only lies on those.
    pub mark: Option<usize>,
    /// By the number of the place: whether the layer lies there, and what is printed.
    pub lies: Vec<bool>,
    pub known: Vec<Option<Entry>>,
    /// The numbers it can hold in order, or nothing if it holds yes or no.
    pub values: Option<Vec<i32>>,
    /// What its numbers stand for, if they only are names. The first one is 1.
    pub names: Option<Vec<String>>,
    /// Whether a place may stay without a number.
    pub empty: bool,
    /// Something that the rules need and nobody enters.
    pub hidden: bool,
}

impl Layer {
    pub fn places(&self) -> impl Iterator<Item = Place> {
        let on = self.on;
        let own = self.lies.iter().enumerate().filter(|&(_, &lies)| lies);
        own.map(move |(index, _)| Place { kind: on, index })
    }
    /// Everything that a place without anything printed can hold.
    #[must_use]
    pub fn options(&self) -> Vec<Option<Entry>> {
        match &self.values {
            None => vec![Some(Entry::Truth(false)), Some(Entry::Truth(true))],
            Some(values) => {
                let numbers = values.iter().map(|&value| Some(Entry::Number(value)));
                numbers.chain(self.empty.then_some(None)).collect()
            }
        }
    }
}

#[derive(Debug)]
pub struct Mark {
    pub name: String,
    pub on: Spot,
    /// In the order of the file.
    pub places: Vec<usize>,
    /// The number at each of them, if the mark has numbers.
    pub at: HashMap<usize, Option<i32>>,
    pub numbered: bool,
    /// What it shows, as the corners of each cell. That needn't be anywhere on the grid.
    pub shape: Option<Vec<Vec<At>>>,
}

/// Printed groups of places, such as cages.
#[derive(Debug)]
pub struct Set {
    pub name: String,
    pub items: Vec<Item>,
    /// The names of all numbers written on its items.
    pub fields: Vec<String>,
}

#[derive(Debug, Default)]
pub struct Item {
    /// The places that belong to it, in order.
    pub holds: Vec<(Kind, Vec<usize>)>,
    pub fields: Vec<(String, i32)>,
}

/// Groups of cells that depend on the answer. The trees know one name, for the cell or side that
/// they are about.
#[derive(Debug)]
pub struct Areas {
    pub name: String,
    pub links: Links,
    /// Which cells lie in areas at all, if not all of them do.
    pub of: Option<Node>,
    /// Whether anything about them depends on the answer.
    pub open: bool,
}

/// Which neighbours belong to one area.
#[derive(Debug)]
pub enum Links {
    All,
    /// Those without a wall between them. The number is the layer of the walls.
    Walls(usize),
    /// Those with the same value.
    Same(Node),
    /// The two cells of a side for which this holds.
    Join(Node),
}

#[derive(Debug)]
pub struct Rule {
    pub name: Option<String>,
    /// What the player reads. The engine never does.
    pub text: Option<String>,
    /// A claim doesn't have to hold. Other rules can ask where it does.
    pub claim: bool,
    /// The places it is said for.
    pub each: Option<Node>,
    pub must: Node,
}

/// A puzzle whose rules fit together. [`Puzzle::read`] makes one from a file.
pub struct Puzzle {
    pub(crate) grid: Grid,
    pub(crate) layers: Vec<Layer>,
    pub(crate) marks: Vec<Mark>,
    pub(crate) sets: Vec<Set>,
    pub(crate) areas: Vec<Areas>,
    pub(crate) rules: Vec<Rule>,
}

impl Puzzle {
    #[must_use]
    pub fn grid(&self) -> &Grid {
        &self.grid
    }
    #[must_use]
    pub fn layers(&self) -> &[Layer] {
        &self.layers
    }
    #[must_use]
    pub fn areas(&self) -> &[Areas] {
        &self.areas
    }
    #[must_use]
    pub fn rules(&self) -> &[Rule] {
        &self.rules
    }

    /// The rules that have to hold, by their position. Claims don't have to.
    #[must_use]
    pub fn required(&self) -> Vec<usize> {
        let rules = self.rules.iter().enumerate();
        rules
            .filter(|(_, rule)| !rule.claim)
            .map(|(k, _)| k)
            .collect()
    }

    /// The same puzzle, with nothing printed of its solution. A comparison of two rules should not
    /// depend on that.
    #[must_use]
    pub fn unprinted(mut self) -> Self {
        for layer in &mut self.layers {
            layer.known.fill(None);
        }
        self
    }

    /// What a place is called in the file, or in a message when the file has no name for it.
    #[must_use]
    pub fn name(&self, Place { kind, index }: Place) -> String {
        match kind {
            Kind::Spot(spot) => self.grid.names[spot][index].clone(),
            Kind::Direction => self.grid.directions[index].name.into(),
            Kind::Line => self.grid.lines[index].name.clone(),
            Kind::Item(set) => format!("{} {}", self.sets[set].name, index + 1),
            Kind::Area(areas) => {
                let cell = &self.grid.names[Spot::Cell][index];
                format!("the {} of {cell}", self.areas[areas].name)
            }
            Kind::Puzzle => "the puzzle".into(),
        }
    }

    /// How many places of a kind there are. Areas have one for every cell, which stands for the area
    /// that the cell is the first of.
    pub(crate) fn count(&self, kind: Kind) -> usize {
        match kind {
            Kind::Spot(spot) => self.grid.names[spot].len(),
            Kind::Direction => self.grid.directions.len(),
            Kind::Line => self.grid.lines.len(),
            Kind::Item(set) => self.sets[set].items.len(),
            Kind::Area(_) => self.grid.names[Spot::Cell].len(),
            Kind::Puzzle => 1,
        }
    }
    pub(crate) fn every(&self, kind: Kind) -> impl Iterator<Item = Place> + use<> {
        (0..self.count(kind)).map(move |index| Place { kind, index })
    }

    /// The places of a kind that lie at a place or belong to it. Nothing if such a place never has
    /// any. The cells of an area depend on the answer, so they aren't found here.
    pub(crate) fn at(&self, place: Place, what: Kind) -> Option<&[usize]> {
        match (place.kind, what) {
            (Kind::Spot(from), Kind::Spot(to)) => Some(&self.grid.at[from][to][place.index]),
            (Kind::Line, Kind::CELL) => Some(&self.grid.lines[place.index].cells),
            (Kind::Item(set), _) => {
                let holds = &self.sets[set].items[place.index].holds;
                holds
                    .iter()
                    .find(|(kind, _)| *kind == what)
                    .map(|(_, list)| &list[..])
            }
            _ => None,
        }
    }
    /// A number written on an item.
    pub(crate) fn field(&self, place: Place, name: &str) -> Option<i32> {
        let Kind::Item(set) = place.kind else {
            return None;
        };
        let fields = &self.sets[set].items[place.index].fields;
        fields
            .iter()
            .find(|(field, _)| field == name)
            .map(|&(_, number)| number)
    }
}

/// What a solution holds, or a part of it. By the position of the layer and the number of the place.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Answer(pub Vec<Vec<Option<Entry>>>);

impl Answer {
    /// What is printed, and nothing anywhere else.
    #[must_use]
    pub fn printed(puzzle: &Puzzle) -> Self {
        Self(
            puzzle
                .layers
                .iter()
                .map(|layer| layer.known.clone())
                .collect(),
        )
    }
    #[must_use]
    pub fn at(&self, layer: usize, index: usize) -> Option<Entry> {
        *self.0.get(layer)?.get(index)?
    }
    /// What a player would see of it. Two answers that look the same are one answer.
    #[must_use]
    pub fn seen(&self, puzzle: &Puzzle) -> Self {
        let open = self
            .0
            .iter()
            .zip(&puzzle.layers)
            .filter(|(_, layer)| !layer.hidden);
        Self(open.map(|(list, _)| list.clone()).collect())
    }
}
