//! Slips in a puzzle that can be used all the same.
use super::puzzle::{Links, Place, Puzzle};
use super::sort::{Kind, Sort};
use super::tree::{Named, Node, Part};
use crate::pieces::Piece;
use crate::say::Noun;
use std::collections::BTreeSet;
use std::fmt;

/// Something that the author should know, though nothing is wrong.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Note {
    /// A rule leaves out some items of a set, because this number isn't written on them.
    LeftOut {
        rule: usize,
        set: String,
        /// So many items are in the set.
        of: usize,
        number: String,
        places: Vec<Place>,
    },
    /// No rule speaks about this layer, mark, set or areas.
    Unused { name: String },
    /// Rules speak about these marks, or about the items of this set, but not about the number that
    /// is written on them. That of a mark has the same name as the mark.
    Unread { name: String, number: String },
    /// No other rule asks where this claim holds, so it changes nothing.
    Unasked { rule: usize },
}

impl fmt::Display for Note {
    /// Whole sentences for the author.
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::LeftOut {
                set,
                of,
                number,
                places,
                ..
            } => {
                let (have, them) = match places.len() {
                    1 => ("has", "it"),
                    _ => ("have", "them"),
                };
                if *of == 1 {
                    write!(f, "The {set}")?;
                } else {
                    write!(f, "{} of {of} {}", places.len(), Noun::of(set).many)?;
                }
                write!(f, " {have} no {number}, and this rule leaves {them} out.")
            }
            Self::Unused { name } => write!(f, "No rule speaks about '{name}'."),
            Self::Unread { name, number } if name == number => {
                write!(f, "No rule reads the number on '{name}'.")
            }
            Self::Unread { name, number } => {
                write!(f, "No rule reads the number '{number}' on '{name}'.")
            }
            Self::Unasked { .. } => {
                write!(
                    f,
                    "No other rule asks about this claim, so it changes nothing."
                )
            }
        }
    }
}

/// What the rules that have to hold speak about, also through areas and other rules. The numbers
/// are positions.
#[derive(Default)]
struct Spoken<'a> {
    layers: BTreeSet<usize>,
    marks: BTreeSet<usize>,
    sets: BTreeSet<usize>,
    areas: BTreeSet<usize>,
    rules: BTreeSet<usize>,
    /// Marks whose numbers are read, and the numbers on items, each with its set.
    clues: BTreeSet<usize>,
    numbers: BTreeSet<(usize, &'a str)>,
}

impl<'a> Spoken<'a> {
    fn rule(&mut self, puzzle: &'a Puzzle, rule: usize) {
        if self.rules.insert(rule) {
            let rule = &puzzle.rules[rule];
            rule.each.iter().for_each(|each| self.hear(puzzle, each));
            self.hear(puzzle, &rule.must);
        }
    }
    fn areas(&mut self, puzzle: &'a Puzzle, areas: usize) {
        if !self.areas.insert(areas) {
            return;
        }
        let areas = &puzzle.areas[areas];
        areas.of.iter().for_each(|of| self.hear(puzzle, of));
        match &areas.links {
            Links::All => {}
            Links::Walls(layer) => {
                self.layers.insert(*layer);
            }
            Links::Same(node) | Links::Join(node) => self.hear(puzzle, node),
        }
    }
    fn hear(&mut self, puzzle: &'a Puzzle, node: &'a Node) {
        let is_read = matches!(node.piece(), Some(Piece::Reading(_)));
        if let Some(Kind::Item(set)) = node.sort.kind() {
            self.sets.insert(set);
        }
        for part in node.parts() {
            match part {
                Part::Tree(inner) => self.hear(puzzle, inner),
                Part::Named(named) => match named {
                    Named::Layer(layer) => {
                        self.layers.insert(*layer);
                    }
                    Named::Mark(mark) => {
                        self.marks.insert(*mark);
                        if is_read {
                            self.clues.insert(*mark);
                        }
                    }
                    Named::Set(set) => {
                        self.sets.insert(*set);
                    }
                    Named::Field(field) => {
                        let of = node.maybe(1).and_then(|at| at.sort.kind());
                        if let (true, Some(Kind::Item(set))) = (is_read, of) {
                            self.numbers.insert((set, field));
                        }
                    }
                    Named::Areas(areas) => self.areas(puzzle, *areas),
                    Named::Rule(rule) => self.rule(puzzle, *rule),
                },
                Part::Word(_) | Part::New(_) | Part::LeftOut => {}
            }
        }
    }
}

impl Puzzle {
    /// What could be a slip of the author.
    #[must_use]
    pub fn notes(&self) -> Vec<Note> {
        let mut spoken = Spoken::default();
        for rule in self.required() {
            spoken.rule(self, rule);
        }
        for layer in &self.layers {
            spoken.marks.extend(layer.mark);
            if let Kind::Item(set) = layer.on {
                spoken.sets.insert(set);
            }
        }
        let mut notes: Vec<_> = (0..self.rules.len())
            .filter_map(|rule| self.left_out(rule))
            .collect();
        let unasked = (0..self.rules.len()).filter(|rule| !spoken.rules.contains(rule));
        notes.extend(unasked.map(|rule| Note::Unasked { rule }));

        let mut unused = |names: Vec<&String>, spoken: &BTreeSet<usize>| {
            let left = names.into_iter().enumerate();
            let left = left.filter(|(k, _)| !spoken.contains(k));
            notes.extend(left.map(|(_, name)| Note::Unused { name: name.clone() }));
        };
        unused(names(&self.layers, |one| &one.name), &spoken.layers);
        unused(names(&self.marks, |one| &one.name), &spoken.marks);
        unused(names(&self.sets, |one| &one.name), &spoken.sets);
        unused(names(&self.areas, |one| &one.name), &spoken.areas);

        for (k, mark) in self.marks.iter().enumerate() {
            let is_told = mark.at.values().any(Option::is_some);
            if is_told && spoken.marks.contains(&k) && !spoken.clues.contains(&k) {
                let (name, number) = (mark.name.clone(), mark.name.clone());
                notes.push(Note::Unread { name, number });
            }
        }
        for (k, set) in self.sets.iter().enumerate() {
            let unread = |field: &&String| !spoken.numbers.contains(&(k, field.as_str()));
            for field in set.fields.iter().filter(unread) {
                if spoken.sets.contains(&k) {
                    let (name, number) = (set.name.clone(), field.clone());
                    notes.push(Note::Unread { name, number });
                }
            }
        }
        notes
    }

    /// The items that a rule leaves out because they lack a number that others have.
    fn left_out(&self, rule: usize) -> Option<Note> {
        let each = self.rules[rule].each.as_ref()?;
        let (Some(Piece::Where(_)), Sort::Places(kind @ Kind::Item(set))) =
            (each.piece(), each.sort)
        else {
            return None;
        };
        let wanted = each.tree(2);
        let (Some(Piece::Has(_)), Named::Field(number)) = (wanted.piece(), wanted.named(0)) else {
            return None;
        };
        let has = |index: usize| {
            let fields = &self.sets[set].items[index].fields;
            fields.iter().any(|(name, _)| name == number)
        };
        let places: Vec<_> = self.every(kind).filter(|place| !has(place.index)).collect();
        (!places.is_empty()).then(|| Note::LeftOut {
            rule,
            set: self.sets[set].name.clone(),
            of: self.sets[set].items.len(),
            number: number.clone(),
            places,
        })
    }
}

fn names<T>(all: &[T], name: impl Fn(&T) -> &String) -> Vec<&String> {
    all.iter().map(name).collect()
}
