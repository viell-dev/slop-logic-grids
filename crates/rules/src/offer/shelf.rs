//! What can go into the blanks of ready-made rules, so that they are about a thing in a puzzle.
use crate::form::{Item, Kind, Layer, Mark, Puzzle, Set};
use crate::grids::Spot;
use crate::ready::{self, Blank};
use serde_json::{Map, Value, json};

/// What the rules should be about.
#[derive(Clone, Copy)]
pub enum Thing<'a> {
    Entered,
    Mark(&'a Mark),
    Set(&'a Set),
    Areas(&'a str),
}

impl<'a> Thing<'a> {
    pub fn find(board: &'a Puzzle, areas: &'a [String], name: &str) -> Result<Self, String> {
        let mark = board.marks.iter().find(|one| one.name == name);
        let set = board.sets.iter().find(|one| one.name == name);
        let areas = areas.iter().find(|one| *one == name);
        mark.map(Self::Mark)
            .or(set.map(Self::Set))
            .or(areas.map(|name| Self::Areas(name)))
            .ok_or_else(|| format!("There are no marks, sets or areas called '{name}'."))
    }
}

/// What can go into the blanks.
pub struct Shelf<'a> {
    pub board: &'a Puzzle,
    pub areas: &'a [String],
    /// The layer that holds the walls of each. Rules are about the areas, and not about these.
    pub walls: &'a [Option<String>],
    pub thing: Thing<'a>,
    /// Whether the order of the cells in an item means something.
    pub ordered: bool,
    /// Lines that rules can be about, besides the usual ones.
    pub lines: &'a [Value],
}

/// Something that goes into a blank.
struct Filling {
    value: Value,
    /// Whether it is the thing that the rules should be about.
    is_thing: bool,
    /// Whether it depends on the answer.
    is_open: bool,
}

impl Filling {
    fn new(value: Value) -> Self {
        Self {
            value,
            is_thing: false,
            is_open: false,
        }
    }
    fn thing(self) -> Self {
        Self {
            is_thing: true,
            ..self
        }
    }
    fn open(self) -> Self {
        Self {
            is_open: true,
            ..self
        }
    }
}

/// A rule whose blanks are filled in up to one of them.
#[derive(Clone, Default)]
struct Way {
    with: Map<String, Value>,
    is_about: bool,
    is_open: bool,
}

impl Shelf<'_> {
    /// Every way to fill in a rule so that it is about the thing and the answer.
    pub fn ways(&self, blanks: &[Blank]) -> Vec<Map<String, Value>> {
        let mut ways = vec![Way::default()];
        for blank in blanks {
            let fits = self.fits(blank);
            let mut longer = vec![];
            for way in ways {
                let guess = self.guess(blank, &way.with);
                for fit in guess.as_ref().map_or(&fits[..], std::slice::from_ref) {
                    let mut way = way.clone();
                    if !fit.value.is_null() {
                        way.with.insert(blank.name.into(), fit.value.clone());
                    }
                    way.is_about |= fit.is_thing;
                    way.is_open |= fit.is_open;
                    longer.push(way);
                }
            }
            ways = longer;
        }
        let entered = matches!(self.thing, Thing::Entered);
        ways.retain(|way| way.is_open && (way.is_about || entered));
        ways.into_iter().map(|way| way.with).collect()
    }

    /// The lowest or the highest number of what is filled in already, if that is the usual thing.
    fn guess(&self, blank: &Blank, with: &Map<String, Value>) -> Option<Filling> {
        let guess = blank.guess?;
        let layer = |layer: &&Layer| with.values().any(|value| *value == layer.name[..]);
        let values = self.board.layers.iter().find(layer)?.values.as_ref()?;
        let number = if guess == "lowest" {
            values.first()
        } else {
            values.last()
        };
        number.map(|&number| Filling::new(number.into()))
    }

    fn fits(&self, blank: &Blank) -> Vec<Filling> {
        let usual = || blank.usual.map(|usual| Filling::new(usual.clone()));
        let thing = |value: Value| vec![Filling::new(value).thing()];
        let holds_numbers = |layer: &Layer| layer.on == Kind::CELL && layer.values.is_some();
        let is_line = |layer: &Layer| layer.on == Kind::SIDE && layer.values.is_none();
        let lies_everywhere = |layer: &Layer| layer.lies.iter().all(|&lies| lies);
        match (blank.is, self.thing) {
            _ if blank.choices.is_some() => usual().into_iter().collect(),
            (ready::A_NUMBER, _) => vec![usual().unwrap_or_else(|| Filling::new(Value::Null))],

            ("a layer of numbers on the cells", _) => {
                self.layers(|layer| holds_numbers(layer) && layer.names.is_none())
            }
            ("a layer of numbers or names on the cells", _) => self.layers(holds_numbers),
            ("a layer that can leave cells empty", _) => {
                self.layers(|layer| holds_numbers(layer) && layer.empty)
            }
            ("a layer of yes or no on the cells", _) => {
                self.layers(|layer| layer.on == Kind::CELL && layer.values.is_none())
            }
            ("a layer of yes or no on any sides", _) => self.layers(is_line),
            ("a layer of yes or no on the inner sides", _) => {
                self.layers(|layer| is_line(layer) && !lies_everywhere(layer))
            }
            ("a layer of yes or no on the sides", _) => {
                self.layers(|layer| is_line(layer) && lies_everywhere(layer))
            }

            ("a mark on the sides", Thing::Mark(mark)) if mark.on == Spot::Side => {
                thing(mark.name[..].into())
            }
            ("a mark with numbers on the sides or corners", Thing::Mark(mark))
                if mark.on != Spot::Cell && mark.numbered =>
            {
                thing(mark.name[..].into())
            }
            ("a mark with numbers on the cells", Thing::Mark(mark))
                if mark.on == Spot::Cell && mark.numbered =>
            {
                thing(mark.name[..].into())
            }
            ("a mark with a shape on the cells", Thing::Mark(mark))
                if mark.on == Spot::Cell && mark.shape.is_some() =>
            {
                thing(mark.name[..].into())
            }
            ("a mark on the cells, or a layer of numbers", Thing::Mark(mark))
                if mark.on == Spot::Cell =>
            {
                thing(mark.name[..].into())
            }
            // Where no cell may stay empty, there is a number in every cell.
            ("a mark on the cells, or a layer of numbers", _) => {
                self.layers(|layer| holds_numbers(layer) && layer.empty)
            }
            ("cells", Thing::Mark(mark)) if mark.on == Spot::Cell => {
                thing(json!(["given", mark.name]))
            }
            ("cells", _) => usual().into_iter().collect(),

            ("items that have cells in order", _) if !self.ordered => vec![],
            (
                "items that have cells"
                | "items that have cells in order"
                | "places that have cells",
                Thing::Set(set),
            ) if has_cells(set) => thing(json!(["given", set.name])),
            ("items without a number", Thing::Set(set))
                if has_cells(set) && set.fields.iter().all(|name| name == START) =>
            {
                thing(json!(["given", set.name]))
            }
            ("items of two cells in order", Thing::Set(set))
                if self.ordered && all_items(set, |item| cells(item) == 2) =>
            {
                thing(json!(["given", set.name]))
            }
            ("lines that begin with several cells", Thing::Set(set))
                if self.ordered && has_cells(set) && tells(set, &[START]) =>
            {
                thing(json!(["given", set.name]))
            }
            ("clues in order along a line", Thing::Set(set)) if tells(set, &RUN) => {
                thing(json!(["given", set.name]))
            }
            ("coloured clues in order along a line", Thing::Set(set))
                if tells(set, &RUN) && tells(set, &[COLOUR]) =>
            {
                thing(json!(["given", set.name]))
            }
            ("a number that is written on the items", Thing::Set(set)) => {
                let is_no_clue = |name: &&String| {
                    [COLOUR, START].contains(&&name[..]) || RUN[1..].contains(&&name[..])
                };
                let fields = set.fields.iter().filter(|name| !is_no_clue(name));
                fields.map(|name| Filling::new(name[..].into())).collect()
            }

            ("places that have cells", _) => {
                let areas = self.areas(|name| json!(["areas", name]));
                let lines = self.lines.iter().cloned().map(Filling::new);
                usual().into_iter().chain(areas).chain(lines).collect()
            }
            ("areas", _) => self.areas(|name| name.into()).collect(),
            _ => vec![],
        }
    }

    /// Those that the player enters.
    fn layers(&self, fits: impl Fn(&Layer) -> bool) -> Vec<Filling> {
        let layers = self.board.layers.iter();
        let is_wall = |layer: &Layer| self.walls.iter().flatten().any(|name| *name == layer.name);
        let layers = layers.filter(|layer| !layer.hidden && !is_wall(layer) && fits(layer));
        let fit = |layer: &Layer| Filling::new(layer.name[..].into()).open();
        layers.map(fit).collect()
    }
    fn areas(&self, value: impl Fn(&str) -> Value) -> impl Iterator<Item = Filling> {
        self.areas.iter().map(move |name| {
            let fit = Filling::new(value(name)).open();
            match self.thing {
                Thing::Areas(thing) if thing == name => fit.thing(),
                _ => fit,
            }
        })
    }
}

/// What a clue for a run of cells says: how long it is, which one on its line, and of how many.
const RUN: [&str; 3] = ["number", "run number", "number of runs"];
/// What the cells of the run hold.
const COLOUR: &str = "clue colour";
/// How many of its first cells hold one number, on a line such as an arrow with two digits in its
/// ring.
const START: &str = "number of start cells";

fn cells(item: &Item) -> usize {
    let mut holds = item.holds.iter();
    let cells = holds.find(|(kind, _)| *kind == Kind::CELL);
    cells.map_or(0, |(_, cells)| cells.len())
}
fn has_cells(set: &Set) -> bool {
    set.items.iter().any(|item| cells(item) > 0)
}
fn all_items(set: &Set, holds: impl Fn(&Item) -> bool) -> bool {
    !set.items.is_empty() && set.items.iter().all(holds)
}
fn tells(set: &Set, fields: &[&str]) -> bool {
    fields
        .iter()
        .all(|name| set.fields.iter().any(|field| field == name))
}
