//! Which ready-made rules can say something about a thing in a puzzle, for an author to choose from.
use crate::form::{Item, Kind, Layer, Mark, Problem, Puzzle, Set, names, read_board, read_text};
use crate::grids::Spot;
use crate::ready::{self, Blank};
use crate::say::{Sentence, Sentences};
use serde_json::{Map, Value, json};

/// What the rules should be about.
#[derive(Clone, Copy, Debug, Default)]
pub struct About<'a> {
    /// The name of a mark, a set or areas. Without one, it is what the player enters.
    pub name: Option<&'a str>,
    /// Whether the order of the cells in an item means something, as on a line. In a cage it
    /// doesn't.
    pub ordered: bool,
}

/// A ready-made rule with its blanks filled in. Those that nothing is usual for stay empty.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Offer {
    pub name: &'static str,
    pub with: Map<String, Value>,
    pub says: Sentence,
}

impl Offer {
    /// Takes the text of a file. Its own rules make no difference, and can be unfinished.
    ///
    /// # Errors
    /// If anything but the rules can't be read, or if there is no such thing.
    pub fn all(text: &str, about: About) -> Result<Vec<Self>, Problem> {
        let mut file = read_text(text)?;
        let board = read_board(&file)?;
        let areas = names(file.get("areas"), "'areas'")?;
        let (areas, walls): (Vec<_>, Vec<_>) = areas
            .map(|(name, areas)| (name.clone(), areas["walls"].as_str().map(str::to_owned)))
            .unzip();
        let shelf = Shelf {
            board: &board,
            areas: &areas,
            walls: &walls,
            thing: match about.name {
                None => Thing::Entered,
                Some(name) => Thing::find(&board, &areas, name)?,
            },
            ordered: about.ordered,
        };
        let ways = ready::all().flat_map(|(name, blanks)| {
            let ways = shelf.ways(&blanks);
            ways.into_iter().map(move |with| (name, with))
        });
        let ways: Vec<_> = ways.collect();
        let rules = ways
            .iter()
            .map(|(name, with)| json!({ "use": name, "with": with }));
        file.insert("rules".into(), rules.collect());

        let text = Value::from(file).to_string();
        let problems = Puzzle::read(&text).err().unwrap_or_default();
        let is_elsewhere = |one: &&Problem| one.rule.is_none() && one.areas.is_none();
        if let Some(problem) = problems.iter().find(is_elsewhere) {
            return Err(problem.clone());
        }
        // A grid can lack what a rule needs.
        let fits = |rule| problems.iter().all(|one| one.gap || one.rule != Some(rule));
        let offers = ways.into_iter().zip(Sentences::read(&text)?.rules);
        let offers = offers.enumerate().filter(|&(rule, _)| fits(rule));
        let offer = |(_, ((name, with), says))| Self { name, with, says };
        Ok(offers.map(offer).collect())
    }
}

#[derive(Clone, Copy)]
enum Thing<'a> {
    Entered,
    Mark(&'a Mark),
    Set(&'a Set),
    Areas(&'a str),
}

impl<'a> Thing<'a> {
    fn find(board: &'a Puzzle, areas: &'a [String], name: &str) -> Result<Self, String> {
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
struct Shelf<'a> {
    board: &'a Puzzle,
    areas: &'a [String],
    /// The layer that holds the walls of each. Rules are about the areas, and not about these.
    walls: &'a [Option<String>],
    thing: Thing<'a>,
    ordered: bool,
}

/// Something that goes into a blank.
struct Fit {
    value: Value,
    /// Whether it is the thing that the rules should be about.
    is_thing: bool,
    /// Whether it depends on the answer.
    is_open: bool,
}

impl Fit {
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
    fn ways(&self, blanks: &[Blank]) -> Vec<Map<String, Value>> {
        let mut ways = vec![Way::default()];
        for blank in blanks {
            let fits = self.fits(blank);
            let longer = ways.iter().flat_map(|way| {
                fits.iter().map(|fit| {
                    let mut way = way.clone();
                    if !fit.value.is_null() {
                        way.with.insert(blank.name.into(), fit.value.clone());
                    }
                    way.is_about |= fit.is_thing;
                    way.is_open |= fit.is_open;
                    way
                })
            });
            ways = longer.collect();
        }
        let entered = matches!(self.thing, Thing::Entered);
        ways.retain(|way| way.is_open && (way.is_about || entered));
        ways.into_iter().map(|way| way.with).collect()
    }

    fn fits(&self, blank: &Blank) -> Vec<Fit> {
        let usual = || blank.usual.map(|usual| Fit::new(usual.clone()));
        let thing = |value: Value| vec![Fit::new(value).thing()];
        let holds_numbers = |layer: &Layer| layer.on == Kind::CELL && layer.values.is_some();
        let is_line = |layer: &Layer| layer.on == Kind::SIDE && layer.values.is_none();
        let lies_everywhere = |layer: &Layer| layer.lies.iter().all(|&lies| lies);
        match (blank.is, self.thing) {
            _ if blank.choices.is_some() => usual().into_iter().collect(),
            (ready::A_NUMBER, _) => vec![usual().unwrap_or_else(|| Fit::new(Value::Null))],

            ("a layer of numbers on the cells", _) => {
                self.layers(|layer| holds_numbers(layer) && layer.names.is_none())
            }
            ("a layer of numbers or names on the cells", _) => self.layers(holds_numbers),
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
            ("a mark on the cells, or a layer of numbers", Thing::Mark(mark))
                if mark.on == Spot::Cell =>
            {
                thing(mark.name[..].into())
            }
            // Where no cell may stay empty, there is a number in every cell.
            ("a mark on the cells, or a layer of numbers", Thing::Set(_) | Thing::Areas(_)) => {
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
            ("items of two cells in order", Thing::Set(set))
                if self.ordered && all_items(set, |item| cells(item) == 2) =>
            {
                thing(json!(["given", set.name]))
            }
            ("clues in order along a line", Thing::Set(set)) if tells(set, &RUN) => {
                thing(json!(["given", set.name]))
            }
            ("coloured clues in order along a line", Thing::Set(set))
                if tells(set, &RUN) && tells(set, &[KIND]) =>
            {
                thing(json!(["given", set.name]))
            }
            ("a number that is written on the items", Thing::Set(set)) => {
                let is_for_runs =
                    |name: &&String| name[..] == *KIND || RUN[1..].contains(&&name[..]);
                let fields = set.fields.iter().filter(|name| !is_for_runs(name));
                fields.map(|name| Fit::new(name[..].into())).collect()
            }

            ("places that have cells", _) => {
                let areas = self.areas(|name| json!(["areas", name]));
                usual().into_iter().chain(areas).collect()
            }
            ("areas", _) => self.areas(|name| name.into()).collect(),
            _ => vec![],
        }
    }

    /// Those that the player enters.
    fn layers(&self, fits: impl Fn(&Layer) -> bool) -> Vec<Fit> {
        let layers = self.board.layers.iter();
        let is_wall = |layer: &Layer| self.walls.iter().flatten().any(|name| *name == layer.name);
        let layers = layers.filter(|layer| !layer.hidden && !is_wall(layer) && fits(layer));
        let fit = |layer: &Layer| Fit::new(layer.name[..].into()).open();
        layers.map(fit).collect()
    }
    fn areas(&self, value: impl Fn(&str) -> Value) -> impl Iterator<Item = Fit> {
        self.areas.iter().map(move |name| {
            let fit = Fit::new(value(name)).open();
            match self.thing {
                Thing::Areas(thing) if thing == name => fit.thing(),
                _ => fit,
            }
        })
    }
}

/// What a clue for a run of cells says: how long it is, the how manieth on its line, and of how many.
const RUN: [&str; 3] = ["number", "nth", "of"];
/// What the cells of the run hold.
const KIND: &str = "kind";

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
