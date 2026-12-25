//! Says a rule in plain words that are made from its pieces, so that an author can compare them with
//! their own. It also works while the rule is unfinished, so it goes by the file and not by what
//! was read from it.
mod blocks;
mod phrase;
mod why;
mod words;

pub use blocks::{Bit, Block, Blocks, Choice, Frame, Hole, Named, Shows, at, numbered, slot_at};
pub use phrase::{GAP, Many, Noun, Number, One, Phrase, ReadAt, Said, Truth, has, with_article};
pub use why::{Reason, reasons};
pub use words::Words;
pub(crate) use words::words;

use crate::form::{Kind, Layer, Problem, Puzzle, Slot, Takes, Thing, read_board, read_text, whole};
use crate::grids::Grid;
use crate::pieces::Piece;
use crate::ready::Filled;
use phrase::plural;
use serde_json::{Map, Value};
use std::cell::RefCell;
use std::collections::HashMap;
use std::fmt;
use std::rc::Rc;
use words::Name;

/// A word for places, and what kind of places these are.
type Word = (Noun, Option<Kind>);

/// Deeper than any rule that can be read.
const DEEPEST: usize = 50;

/// A sentence for each thing in the list of rules, and some for each of the areas.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Sentences {
    pub areas: Vec<(String, String)>,
    pub rules: Vec<Sentence>,
}

/// What a rule says. That of a ready-made one also tells where its blanks are.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Sentence(pub Vec<Phrased>);

/// A piece of a sentence.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Phrased {
    pub text: String,
    pub blank: Option<Filling>,
}

/// The blank of a ready-made rule that a piece of its sentence stands for.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Filling {
    pub blank: &'static str,
    /// Everything that can go in there, if there are only some choices.
    pub choices: Vec<&'static str>,
    /// Whether any number can.
    pub number: bool,
}

impl fmt::Display for Sentence {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        self.0.iter().try_for_each(|one| f.write_str(&one.text))
    }
}

impl Sentences {
    /// Takes the text of a file. Its rules can be unfinished.
    ///
    /// # Errors
    /// If anything apart from the areas and rules can't be read.
    pub fn read(text: &str) -> Result<Self, Problem> {
        let file = read_text(text)?;
        let board = read_board(&file)?;
        Ok(sentences(&board, &file))
    }
}

fn sentences(board: &Puzzle, file: &Map<String, Value>) -> Sentences {
    let rules = file.get("rules").and_then(Value::as_array);
    let rules: Vec<_> = rules.into_iter().flatten().map(Rule::read).collect();
    let areas = file.get("areas").and_then(Value::as_object);
    let teller = || Teller::new(board, &rules);
    let areas = areas.into_iter().flatten().map(|(name, areas)| {
        let words = teller().areas(name, areas);
        (name.clone(), words)
    });
    Sentences {
        areas: areas.collect(),
        rules: rules.iter().map(|rule| teller().rule(rule)).collect(),
    }
}

/// A rule of the file.
pub struct Rule<'a> {
    file: &'a Value,
    filled: Option<Filled<'a>>,
}

impl<'a> Rule<'a> {
    pub fn read(file: &'a Value) -> Self {
        Self {
            file,
            filled: Filled::read(file),
        }
    }
    fn each(&self) -> Option<&Value> {
        match &self.filled {
            Some(filled) => filled.each.as_ref(),
            None => self.file.get("each"),
        }
    }
    fn must(&self) -> &Value {
        match &self.filled {
            Some(filled) => &filled.must,
            None => &self.file["must"],
        }
    }
}

/// `The digit is 3`
fn capital(text: &str) -> String {
    let start = text.find(|letter| letter != '(').unwrap_or_default();
    let (brackets, text) = text.split_at(start);
    let mut letters = text.chars();
    let first = letters.next().map(char::to_uppercase);
    let first = first.into_iter().flatten().collect::<String>();
    format!("{brackets}{first}{}", letters.as_str())
}
/// `The digit is 3.`
fn sentence(text: &str) -> String {
    capital(text) + "."
}

type Scope<'a> = Vec<(&'a str, usize)>;

pub struct Teller<'a> {
    board: &'a Puzzle,
    rules: &'a [Rule<'a>],
    names: RefCell<Vec<Name>>,
    /// What other rules speak about.
    about: RefCell<HashMap<usize, Option<Word>>>,
    /// The parts of every piece that was looked at, by its place in memory. Whoever comes back to one
    /// finds the same names there.
    known: RefCell<HashMap<*const Value, Known<'a>>>,
}

/// The parts of a piece, and the names that are known inside of it.
type Known<'a> = Rc<(Parts<'a>, Scope<'a>)>;

impl<'a> Teller<'a> {
    fn finish(&self, words: &Words) -> String {
        words.finish(&self.names.borrow(), &[])
    }

    fn rule(&self, rule: &'a Rule) -> Sentence {
        if let Some(filled) = &rule.filled {
            return self.ready(filled);
        }
        let (each, scope) = self.each(rule);
        let must = self.tree(rule.must(), &scope, 1).into_truth();
        let outer = each.as_ref().map(|(name, _)| *name);
        let said = match each {
            None => must,
            Some((name, among)) => must.over(Some(name), &among, true),
        };
        Sentence(vec![Phrased {
            text: self.in_letters(rule, outer, &said.yes.words),
            blank: None,
        }])
    }
    /// The name for each of the places that a rule is said for, and which ones these are.
    fn each(&self, rule: &'a Rule) -> (Option<(usize, Many)>, Scope<'a>) {
        let mut scope = Scope::new();
        let each = rule.each().map(|each| {
            let among = self.tree(&each[1], &scope, 1).into_many();
            let name = self.new_name(&each[0], &among, &mut scope);
            (name, among)
        });
        (each, scope)
    }
    /// A sentence about a rule in its own words, with the letters that its blocks have.
    fn in_letters(&self, rule: &'a Rule, outer: Option<usize>, words: &Words) -> String {
        let order = blocks::in_order(self, rule.file, outer);
        sentence(&words.finish(&self.names.borrow(), &order))
    }

    /// The sentence of a ready-made rule, with its blanks filled in.
    fn ready(&self, filled: &'a Filled) -> Sentence {
        let mut parts: Vec<Phrased> = vec![];
        let mut add = |text: String, blank| {
            if !text.is_empty() {
                let is_first = parts.is_empty();
                let text = if is_first { capital(&text) } else { text };
                parts.push(Phrased { text, blank });
            }
        };
        for (text, blank) in filled.says() {
            let Some(blank) = blank else {
                add(text.into(), None);
                continue;
            };
            let one = blank.strip_prefix("many ");
            let name = one.unwrap_or(blank);
            // Names in one blank are not known in another one, so each gets letters on its own.
            let words = self.filled(filled.given(name), one.is_some());
            add(
                match text.strip_suffix(" a ") {
                    Some(text) if words.take_an() => format!("{text} an "),
                    _ => text.into(),
                },
                None,
            );
            let choices = filled.choices(name).into_iter().flat_map(Map::keys);
            let filling = Filling {
                blank: name,
                choices: choices.map(|one| &one[..]).collect(),
                number: filled.takes_number(name),
            };
            add(self.finish(&words), Some(filling));
        }
        add(".".into(), None);
        Sentence(parts)
    }
    fn filled(&self, given: &'a Value, many: bool) -> Words {
        match (given, self.tree(given, &Scope::new(), 1)) {
            (Value::String(name), _) if many => plural(name).into(),
            (Value::String(name), _) => name[..].into(),
            (_, Said::Many(among)) => among.either(many),
            (_, said) => said.into_number().is.tight(),
        }
    }

    fn areas(&self, name: &str, areas: &'a Value) -> String {
        let named = |key: &str, noun: &str, spot: Kind| {
            let named = areas.get(key)?;
            let mut scope = Scope::new();
            let among = Many::new(Noun::of(noun), Some(spot));
            let name = self.new_name(&named[0], &among, &mut scope);
            Some((name, among, self.tree(&named[1], &scope, 1)))
        };
        // What neighbours need, and when they are in one of these areas.
        let [need, when] = if let Some(walls) = areas.get("walls") {
            let wall = with_article(walls.as_str().unwrap_or(GAP));
            [words![" without ", wall, " between them"], words![""]]
        } else if let Some((.., same)) = named("same", "cell", Kind::CELL) {
            let this = |what| words![" if this is the same for both: ", what];
            match same {
                Said::Truth(truth) => [words![""], this(words!["whether ", &truth.yes.words])],
                same => match same.into_number() {
                    Number {
                        read: Some(read), ..
                    } => [words![" with the same ", &read.noun.one[..]], words![""]],
                    number => [words![""], this(number.is.words)],
                },
            }
        } else if let Some((.., join)) = named("join", "side between them", Kind::SIDE) {
            [words![""], words![" if ", &join.into_truth().yes.words]]
        } else if areas.get("of").is_some() {
            [words![""], words![""]]
        } else {
            [words![" ", GAP], words![""]]
        };
        let together = words!["neighbours", need, " are in the same ", name, when];
        let mut said = sentence(&self.finish(&together));
        if let Some((cell, cells, of)) = named("of", "cell", Kind::CELL) {
            let cells = cells.for_which(Some(cell), &of.into_truth());
            let only = words!["only ", cells.bare(), " are in ", &plural(name)[..]];
            said = format!("{} {said}", sentence(&self.finish(&only)));
        }
        said
    }

    pub fn new(board: &'a Puzzle, rules: &'a [Rule<'a>]) -> Self {
        Self {
            board,
            rules,
            names: RefCell::default(),
            about: RefCell::default(),
            known: RefCell::default(),
        }
    }

    /// Gives a name to one of these places.
    fn new_name(&self, name: &'a Value, among: &Many, scope: &mut Scope<'a>) -> usize {
        // A list that is chosen by a condition has a name for each of its places already.
        let index = among.name.unwrap_or_else(|| self.fresh_name(among, scope));
        if let Some(name) = name.as_str() {
            scope.push((name, index));
        }
        index
    }
    fn fresh_name(&self, among: &Many, scope: &Scope<'a>) -> usize {
        let mut names = self.names.borrow_mut();
        let noun = if among.noun == Noun::missing() {
            "place".into()
        } else {
            among.noun.one.clone()
        };
        names.push(Name {
            noun,
            kind: among.kind,
            around: scope.iter().map(|&(_, name)| name).collect(),
        });
        names.len() - 1
    }

    fn tree(&self, tree: &'a Value, scope: &Scope<'a>, depth: usize) -> Said {
        match tree {
            Value::Number(_) => match whole(tree) {
                Some(number) => Said::Number(Number::fixed(number.into())),
                None => Said::Nothing,
            },
            Value::Bool(truth) => {
                let [yes, no] = if *truth {
                    ["always", "never"]
                } else {
                    ["never", "always"]
                };
                Said::Truth(Truth::new(yes, false).or_no(no))
            }
            Value::String(name) => {
                let known = scope.iter().find(|(known, _)| known == name);
                known.map_or(Said::Nothing, |&(_, name)| self.named(name))
            }
            Value::Array(list) if depth < DEEPEST => {
                let piece = list.first().and_then(Value::as_str).and_then(Piece::called);
                piece.map_or(Said::Nothing, |piece| {
                    piece.say(&self.parts(piece, list, scope, depth).0)
                })
            }
            _ => Said::Nothing,
        }
    }
    fn named(&self, name: usize) -> Said {
        let names = self.names.borrow();
        let Name { noun, kind, .. } = &names[name];
        Said::One(One {
            name: Some(name),
            ..One::new(Words::name(name), false, Noun::of(noun), *kind)
        })
    }
}

/// The parts of a piece, as they are said. Each piece asks for what it takes there.
pub struct Parts<'a> {
    board: &'a Puzzle,
    parts: Vec<Part<'a>>,
}

enum Part<'a> {
    Tree(Said),
    New(usize),
    /// A fixed word, or the name of something in the puzzle.
    Word(&'a str),
    Rule {
        name: &'a str,
        about: Option<Word>,
    },
    Missing,
    LeftOut,
}

impl<'a> Teller<'a> {
    /// Takes the whole list, with the name of the piece.
    fn parts(&self, piece: Piece, list: &'a [Value], scope: &Scope<'a>, depth: usize) -> Known<'a> {
        if let Some(known) = self.known.borrow().get(&list.as_ptr()) {
            return known.clone();
        }
        let parts = Rc::new(self.look_at(piece, &list[1..], scope, depth));
        let mut known = self.known.borrow_mut();
        known.insert(list.as_ptr(), parts.clone());
        parts
    }
    fn look_at(
        &self,
        piece: Piece,
        given: &'a [Value],
        scope: &Scope<'a>,
        depth: usize,
    ) -> (Parts<'a>, Scope<'a>) {
        let takes = piece.takes();
        let last = takes.len() - 1;
        let count = if takes[last].many {
            given.len().max(1)
        } else {
            takes.len()
        };
        let slots: Vec<_> = (0..count)
            .map(|k| (&takes[k.min(last)], given.get(k)))
            .collect();
        let tree = |tree: Option<&'a Value>, scope: &Scope<'a>| {
            tree.map_or(Said::Nothing, |tree| self.tree(tree, scope, depth + 1))
        };
        // The places come first, because a new name takes its word from them.
        let outside = slots
            .iter()
            .map(|(slot, given)| slot.outside.then(|| tree(*given, scope)));
        let outside: Vec<_> = outside.collect();
        let mut inside = scope.clone();
        let is_new = |(slot, _): &&(&Slot, _)| matches!(slot.is, Takes::New { .. });
        let is_step = slots.iter().filter(is_new).count() > 1;
        let mut names = vec![];
        for (slot, given) in &slots {
            names.push(if let Takes::New { from } = slot.is {
                let among = outside[from].clone().unwrap_or(Said::Nothing).into_many();
                // A step can lead away from the places where it begins.
                let among = if is_step { among.anywhere() } else { among };
                Some(self.new_name(given.unwrap_or(&Value::Null), &among, &mut inside))
            } else {
                None
            });
        }
        let parts = slots.iter().zip(outside).zip(names);
        let parts = parts.map(|((&(slot, given), outside), name)| {
            if let Some(said) = outside {
                return Part::Tree(said);
            }
            if let Some(name) = name {
                return Part::New(name);
            }
            match (slot.is, given) {
                (_, None | Some(Value::Null)) if slot.optional => Part::LeftOut,
                (Takes::Name([Thing::Rule]), Some(Value::String(name))) => Part::Rule {
                    name,
                    about: self.about(name, depth),
                },
                (Takes::Word(..) | Takes::Name(_), Some(Value::String(word))) => Part::Word(word),
                (Takes::Word(..) | Takes::Name(_), _) => Part::Missing,
                _ => Part::Tree(tree(given, &inside)),
            }
        });
        let parts = Parts {
            board: self.board,
            parts: parts.collect(),
        };
        (parts, inside)
    }

    /// The word for what another rule speaks about.
    fn about(&self, rule: &str, depth: usize) -> Option<Word> {
        let index = self.rules.iter().position(|one| one.file["name"] == rule)?;
        if let Some(known) = self.about.borrow().get(&index) {
            return known.clone();
        }
        // Rules that ask about each other in a circle find nothing here.
        self.about.borrow_mut().insert(index, None);
        let each = self.rules[index].each()?;
        let many = self.tree(&each[1], &Scope::new(), depth + 1).into_many();
        let about = Some((many.noun, many.kind));
        self.about.borrow_mut().insert(index, about.clone());
        about
    }
}

/// What a value can be read from.
pub enum Source<'a> {
    Layer(&'a Layer),
    Mark,
    Field,
    Unknown,
}

impl Parts<'_> {
    fn tree(&self, k: usize) -> Said {
        match self.parts.get(k) {
            Some(Part::Tree(said)) => said.clone(),
            _ => Said::Nothing,
        }
    }
    pub fn number(&self, k: usize) -> Number {
        self.tree(k).into_number()
    }
    pub fn truth(&self, k: usize) -> Truth {
        self.tree(k).into_truth()
    }
    pub fn one(&self, k: usize) -> One {
        self.tree(k).into_one()
    }
    pub fn many(&self, k: usize) -> Many {
        self.tree(k).into_many()
    }
    pub fn is_truth(&self, k: usize) -> bool {
        matches!(self.tree(k), Said::Truth(_))
    }
    /// How many parts there are, for a piece that takes any number of them.
    pub fn count(&self) -> usize {
        self.parts.len()
    }
    pub fn is_left_out(&self, k: usize) -> bool {
        matches!(self.parts.get(k), Some(Part::LeftOut))
    }
    pub fn name(&self, k: usize) -> Option<usize> {
        match self.parts.get(k) {
            Some(Part::New(name)) => Some(*name),
            _ => None,
        }
    }
    pub fn grid(&self) -> &Grid {
        &self.board.grid
    }
    /// A fixed word, or the name of something in the puzzle.
    pub fn word(&self, k: usize) -> &str {
        match self.parts.get(k) {
            Some(Part::Word(word) | Part::Rule { name: word, .. }) => word,
            _ => GAP,
        }
    }
    /// What the rule at this part speaks about.
    pub fn about(&self, k: usize) -> Many {
        match self.parts.get(k) {
            Some(Part::Rule {
                about: Some((noun, kind)),
                ..
            }) => Many::new(noun.clone(), *kind),
            _ => Many::new(Noun::of("place"), None),
        }
    }
    /// Whether the rule at this part speaks about the whole puzzle.
    pub fn speaks_about_all(&self, k: usize) -> bool {
        matches!(self.parts.get(k), Some(Part::Rule { about: None, .. }))
    }
    /// What kind of place a mark lies on, or a set consists of.
    pub fn kind_given(&self, k: usize) -> Option<Kind> {
        let name = self.word(k);
        let mark = self.board.marks.iter().find(|mark| mark.name == name);
        mark.map(|mark| Kind::Spot(mark.on)).or_else(|| {
            let set = self.board.sets.iter().position(|set| set.name == name);
            set.map(Kind::Item)
        })
    }
    /// The position of the layer at this part, if its numbers stand for something else.
    pub fn symbols(&self, k: usize) -> Option<usize> {
        let mut layers = self.board.layers.iter();
        layers.position(|one| one.name == self.word(k) && one.names.is_some())
    }
    /// What a number stands for in this layer.
    pub fn symbol(&self, layer: usize, number: i64) -> Option<&str> {
        let names = self.board.layers[layer].names.as_ref()?;
        let at = usize::try_from(number - 1).ok()?;
        names.get(at).map(|name| &name[..])
    }
    pub fn source(&self, k: usize) -> Source<'_> {
        let name = self.word(k);
        let layer = self.board.layers.iter().find(|one| one.name == name);
        if let Some(layer) = layer {
            Source::Layer(layer)
        } else if self.board.marks.iter().any(|one| one.name == name) {
            Source::Mark
        } else if self
            .board
            .sets
            .iter()
            .any(|set| set.fields.iter().any(|field| field == name))
        {
            Source::Field
        } else {
            Source::Unknown
        }
    }
}

#[cfg(test)]
mod tests;
