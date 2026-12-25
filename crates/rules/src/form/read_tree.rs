//! Reads one tree, and reports everything in it that doesn't fit.
use super::problem::{Report, Step, step};
use super::puzzle::Puzzle;
use super::read::{quote, whole};
use super::slot::{Given, Other, Slot, Takes, Thing, Wrong};
use super::sort::{Kind, Sort};
use super::spell::Spellings;
use super::tree::{Is, Named, Node, Part};
use crate::pieces::Piece;
use serde_json::Value;

/// Pieces can lie in each other this deep. Whoever works them out goes as deep as that.
const DEEPEST: usize = 40;

/// The names in use. A name whose places could not be read has no sort.
pub type Scope = Vec<(String, Option<Sort>)>;

/// The other rules, for a tree that asks about them.
pub trait Others {
    fn find(&self, name: &str) -> Option<usize>;
    /// What a rule speaks about.
    fn ask(&self, rule: usize, path: &[Step]) -> Asked;
}

/// Something of this sort at the end of this path, in place of a gap. It shows what could go there.
pub type Sample = (Vec<Step>, Sort);

#[derive(Clone, Copy)]
pub enum Asked {
    /// It could not be read. That has been reported then.
    Unreadable,
    Puzzle,
    Places {
        sort: Sort,
        /// Whether it depends on the answer which places these are.
        open: bool,
    },
}

pub struct TreeReader<'a> {
    pub puzzle: &'a Puzzle,
    pub report: &'a Report<'a>,
    pub spellings: &'a Spellings,
    /// Without them, the tree can ask neither about rules nor about areas.
    pub others: Option<&'a dyn Others>,
    pub samples: &'a [Sample],
}

fn is_missing(tree: Option<&Value>) -> bool {
    tree.is_none_or(Value::is_null)
}

fn is_long(part: &Part) -> bool {
    match part {
        Part::Tree(node) => matches!(&node.is, Is::Piece { spelled, .. } if spelled.is_some()),
        _ => false,
    }
}

impl TreeReader<'_> {
    /// Gives nothing when something in it didn't fit. That has been reported then.
    pub fn read(
        &self,
        tree: Option<&Value>,
        want: &Slot,
        scope: &Scope,
        path: &[Step],
    ) -> Option<Node> {
        let Some(tree) = tree.filter(|tree| !tree.is_null()) else {
            let sample = self.sample(path);
            return sample.or_else(|| self.report.gap(&want.describe(), path));
        };
        if path.len() > DEEPEST {
            return self
                .report
                .fail("The pieces lie too deep in each other here.", path);
        }
        let node = self.read_any(tree, scope, path)?;
        if want.accepts(node.sort) {
            return Some(node);
        }
        let (is, needed) = (node.sort.describe(self.puzzle), want.describe());
        self.report
            .fail(format!("This is {is}, but {needed} is needed here."), path)
    }

    fn sample(&self, path: &[Step]) -> Option<Node> {
        let (_, sort) = self.samples.iter().find(|(at, _)| at == path)?;
        Some(Node {
            // Nobody works it out.
            is: Is::Truth(false),
            sort: *sort,
            about: vec![],
            open: false,
        })
    }

    /// Reads what gives a new name to something, such as `each`: the name, and the tree behind it.
    pub fn read_named<'a>(
        &self,
        file: &'a Value,
        path: &[Step],
        complaint: &str,
    ) -> Option<(Option<&'a str>, &'a Value)> {
        match file.as_array().map(|list| &list[..]) {
            Some([Value::String(name), tree]) => Some((Some(name), tree)),
            Some([Value::Null, tree]) => {
                self.report.gap::<()>("a new name", &step(path, 0));
                Some((None, tree))
            }
            _ => self.report.fail(complaint, path),
        }
    }

    fn read_any(&self, tree: &Value, scope: &Scope, path: &[Step]) -> Option<Node> {
        let fixed = |is, sort| {
            Some(Node {
                is,
                sort,
                about: vec![],
                open: false,
            })
        };
        match tree {
            Value::Number(_) => match whole(tree) {
                Some(number) => fixed(Is::Number(number), Sort::Number),
                None => self.report.fail(
                    format!("{tree} is not a whole number up to a million."),
                    path,
                ),
            },
            Value::Bool(truth) => fixed(Is::Truth(*truth), Sort::Truth),
            Value::String(name) => {
                if let Some(k) = scope.iter().position(|(known, _)| known == name) {
                    return Some(Node {
                        is: Is::Name(k),
                        sort: scope[k].1?,
                        about: vec![k],
                        open: false,
                    });
                }
                // Nobody needs to know those from inside of a ready-made rule.
                let names = scope.iter().map(|(name, _)| &name[..]);
                let names: Vec<_> = names.filter(|name| !name.starts_with('$')).collect();
                let known = match &names[..] {
                    [] => String::new(),
                    names => format!(" Known names: {}.", names.join(", ")),
                };
                let text = format!("Nothing is called '{name}' here.{known}");
                self.report.fail(text, path)
            }
            Value::Array(list) if list.is_empty() || list[0].is_null() => {
                self.report.gap("a piece", path)
            }
            Value::Array(list) => self.read_piece(list, scope, path),
            _ => self.report.fail(
                format!("{} is not a piece of a rule.", quote(Some(tree))),
                path,
            ),
        }
    }

    fn read_piece(&self, tree: &[Value], scope: &Scope, path: &[Step]) -> Option<Node> {
        let Some(piece) = tree[0].as_str().and_then(Piece::called) else {
            return self.report.fail(
                format!("There is no piece called {}.", quote(Some(&tree[0]))),
                path,
            );
        };
        let given = &tree[1..];
        let takes = piece.takes();
        let last = takes[takes.len() - 1];
        if given.len() > takes.len() && !last.many {
            let text = format!(
                "'{}' takes {} part{}, not {}.",
                piece.name(),
                takes.len(),
                if takes.len() == 1 { "" } else { "s" },
                given.len()
            );
            return self.report.fail(text, path);
        }
        let parts = self.read_parts(takes, given, scope, path)?;
        let mut asked = Asked::Puzzle;
        let mut other = None;
        for (part, tree) in parts.iter().zip(given) {
            if let (Part::Named(Named::Rule(rule)), Some(others)) = (part, self.others) {
                asked = others.ask(*rule, path);
                let name = tree.as_str().unwrap_or_default();
                other = Some(Other {
                    name,
                    about: asked.sort(),
                });
            }
        }
        if matches!(asked, Asked::Unreadable) {
            return None;
        }
        let sort = piece.gives(&Given {
            puzzle: self.puzzle,
            parts: &parts,
            other,
        });
        let complain = |Wrong { text, missing }| match missing {
            Some(at) => self.report.needs(text, &step(path, at + 1)),
            None => self.report.fail(text, path),
        };
        let sort = sort.map_or_else(complain, Some)?;

        let mut about = vec![];
        for part in &parts {
            if let Part::Tree(node) = part {
                about.extend(node.about.iter().filter(|&&name| name < scope.len()));
            }
        }
        about.sort_unstable();
        about.dedup();
        let asks_rule = matches!(asked, Asked::Places { open: true, .. })
            || (sort == Sort::Truth
                && parts
                    .iter()
                    .any(|part| matches!(part, Part::Named(Named::Rule(_)))));
        // It is worth keeping what it gives when something in it goes through places.
        let goes_through = |slot: &Slot| matches!(slot.is, Takes::New { .. } | Takes::Places);
        let is_long = matches!(sort, Sort::Places(_))
            || takes.iter().any(goes_through)
            || parts.iter().any(is_long);
        Some(Node {
            sort,
            about,
            open: asks_rule || parts.iter().any(|part| self.is_open(part)),
            is: Is::Piece {
                spelled: is_long.then(|| self.spellings.spell(piece, &parts)),
                piece,
                parts,
            },
        })
    }

    fn is_open(&self, part: &Part) -> bool {
        match part {
            // Which cells lie in an area depends on the answer, even when it is certain which area
            // is meant.
            Part::Tree(node) => match node.sort.kind() {
                Some(Kind::Area(areas)) => node.open || self.puzzle.areas[areas].open,
                _ => node.open,
            },
            Part::Named(Named::Layer(_)) => true,
            Part::Named(Named::Areas(areas)) => self.puzzle.areas[*areas].open,
            _ => false,
        }
    }

    fn read_parts(
        &self,
        takes: &[Slot],
        given: &[Value],
        scope: &Scope,
        path: &[Step],
    ) -> Option<Vec<Part>> {
        let count = takes.len().max(given.len());
        let slot = |k: usize| &takes[k.min(takes.len() - 1)];
        let mut parts: Vec<Option<Part>> = (0..count).map(|_| Some(Part::LeftOut)).collect();
        // The places come first, because a new name takes its kind from them.
        for (k, part) in parts.iter_mut().enumerate() {
            if slot(k).outside {
                let tree = self.read(given.get(k), slot(k), scope, &step(path, k + 1));
                *part = tree.map(Part::Tree);
            }
        }
        let mut inside = scope.clone();
        for k in 0..count {
            if let Takes::New { from } = slot(k).is {
                let sort = match &parts[from] {
                    Some(Part::Tree(among)) => Some(among.sort.single()),
                    _ => None,
                };
                parts[k] = self.read_new(given.get(k), sort, &mut inside, &step(path, k + 1));
            }
        }
        for (k, part) in parts.iter_mut().enumerate() {
            let slot = slot(k);
            let path = step(path, k + 1);
            let is_left_out = slot.optional
                && is_missing(given.get(k))
                && self.samples.iter().all(|(at, _)| *at != path)
                || slot.many && k > 0 && k >= given.len();
            if slot.outside || matches!(slot.is, Takes::New { .. }) || is_left_out {
                continue;
            }
            *part = self.read_part(given.get(k), slot, &inside, &path);
        }
        let mut parts = parts.into_iter().collect::<Option<Vec<_>>>()?;
        // Of a piece that takes any number of parts, those that were not given are not there at all.
        if slot(count).many {
            parts.truncate(given.len().max(1));
        }
        Some(parts)
    }

    fn read_new(
        &self,
        tree: Option<&Value>,
        sort: Option<Sort>,
        inside: &mut Scope,
        path: &[Step],
    ) -> Option<Part> {
        if is_missing(tree) {
            return self.report.gap("a new name", path);
        }
        let Some(name) = tree.and_then(Value::as_str).filter(|name| !name.is_empty()) else {
            return self.report.fail(
                format!("A new name is needed here, not {}.", quote(tree)),
                path,
            );
        };
        if inside.iter().any(|(known, _)| known == name) {
            let text =
                format!("'{name}' already stands for something else here. Take another name.");
            return self.report.fail(text, path);
        }
        inside.push((name.into(), sort));
        Some(Part::New(inside.len() - 1))
    }

    fn read_part(
        &self,
        tree: Option<&Value>,
        slot: &Slot,
        scope: &Scope,
        path: &[Step],
    ) -> Option<Part> {
        match slot.is {
            Takes::Word(..) | Takes::Name(_) if is_missing(tree) => {
                self.report.gap(&slot.describe(), path)
            }
            Takes::Word(what, words) => {
                let words = words.all(&self.puzzle.grid);
                let found = words
                    .iter()
                    .find(|&&word| tree.is_some_and(|tree| tree == word));
                if let Some(word) = found {
                    return Some(Part::Word(word));
                }
                let (tree, words) = (quote(tree), words.join(", "));
                self.report.fail(
                    format!("{tree} is not a {what} here. There are: {words}."),
                    path,
                )
            }
            Takes::Name(things) => {
                if self.others.is_none() && matches!(things, [Thing::Rule | Thing::Areas]) {
                    let text =
                        "Which cells form an area cannot depend on a rule or on other areas.";
                    return self.report.fail(text, path);
                }
                let found = tree
                    .and_then(Value::as_str)
                    .and_then(|name| self.find(things, name));
                if let Some(named) = found {
                    return Some(Part::Named(named));
                }
                let numbers = if things.contains(&Thing::Field) && self.report.filled.is_none() {
                    ", and no item has a number of that name"
                } else {
                    ""
                };
                let (things, tree) = (Thing::list(things), quote(tree));
                let text = format!("The puzzle has no {things} called {tree}{numbers}.");
                self.report.fail(text, path)
            }
            _ => self.read(tree, slot, scope, path).map(Part::Tree),
        }
    }

    fn find(&self, things: &[Thing], name: &str) -> Option<Named> {
        let Puzzle {
            layers,
            marks,
            sets,
            areas,
            ..
        } = self.puzzle;
        let find = |thing: &Thing| match thing {
            Thing::Layer => layers
                .iter()
                .position(|one| one.name == name)
                .map(Named::Layer),
            Thing::Mark => marks
                .iter()
                .position(|one| one.name == name)
                .map(Named::Mark),
            Thing::Shape => marks
                .iter()
                .position(|one| one.name == name && one.shape.is_some())
                .map(Named::Mark),
            Thing::Set => sets.iter().position(|one| one.name == name).map(Named::Set),
            Thing::Areas => areas
                .iter()
                .position(|one| one.name == name)
                .map(Named::Areas),
            Thing::Rule => self.others?.find(name).map(Named::Rule),
            // A set without items doesn't tell yet which numbers belong to them. The piece looks at
            // that later.
            Thing::Field => {
                let has = |field: &String| field == name;
                let any = sets
                    .iter()
                    .any(|set| set.items.is_empty() || set.fields.iter().any(has));
                any.then(|| Named::Field(name.into()))
            }
        };
        things.iter().find_map(find)
    }
}
