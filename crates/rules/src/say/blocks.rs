//! Shows a rule as blocks: its words, with a place for each of its parts.
use super::phrase::{Said, plural, with_article};
use super::words::{Name, letter};
use super::{Rule, Scope, Teller};
use crate::form::{Kind, Puzzle, Slot, Step, Takes, Thing, quote, step, whole};
use crate::grids::Grid;
use crate::pieces::Piece;
use serde_json::Value;
use std::borrow::Cow;
use std::cell::RefCell;
use std::collections::HashMap;

/// The words on a block. `{0}` is its first part, `{many 0}` and `{a 0}` are the same for a word or
/// a name. `{=first}` is a word that can be exchanged for that of another piece, and `{+}` is room
/// for one more part. Something in `[]` is there only with the part in it.
pub type Frame = Cow<'static, str>;

/// A part of a rule, or a gap for one.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Block {
    /// The way to it from the rule.
    pub path: Vec<Step>,
    /// `number`, `truth`, `place` or `places`. A gap can also take a `value`, which is a number or a
    /// yes or no.
    pub is: &'static str,
    /// Whether its piece can do without it.
    pub extra: bool,
    pub shows: Shows,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Shows {
    Parts {
        parts: Vec<Bit>,
        /// What it is for. Nothing if the words say that already.
        help: &'static str,
    },
    Number(i32),
    /// A number that stands for something, or a yes or no.
    Choice(Choice),
    /// A place that the rule gave a name to.
    Name(Named),
    Gap {
        /// `a number`
        takes: String,
        optional: bool,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Bit {
    Text(String),
    /// Words that lead to the next part, which can be left out.
    Lead(String),
    Block(Block),
    Choice(Choice),
    /// Where a place gets its name.
    New(Named),
}

/// One of some words or names.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Choice {
    pub path: Vec<Step>,
    /// Nothing if it still has to be chosen.
    pub text: Option<String>,
    /// What it is: `a kind of place`.
    pub takes: String,
    /// Whether it also means something when nothing is chosen.
    pub optional: bool,
    /// What there is to choose from: how the file says it, and the word for it.
    pub all: Vec<(Value, String)>,
}

/// The name of a place, by its number. [`Blocks`] knows what it is called.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Named {
    name: usize,
    how: How,
}
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum How {
    /// `cell`, where it is new.
    One,
    /// `cells`, where it is new.
    Many,
    /// `the cell`
    The,
}

/// A whole rule.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Blocks {
    pub root: Block,
    /// What each name is called where it is new, also as the plural, and then where it is known.
    names: HashMap<usize, [String; 3]>,
}

/// A place in a rule for a part of it.
pub struct Hole {
    pub slot: Slot,
    /// What a file calls the places that are known there, the outermost first.
    names: Vec<(String, Name)>,
}

impl Hole {
    pub fn names(&self) -> impl DoubleEndedIterator<Item = &str> {
        self.names.iter().map(|(name, _)| &name[..])
    }
    /// What kind of place one of these stands for, if that is known.
    pub fn kind(&self, name: &str) -> Option<Kind> {
        let mut names = self.names.iter().rev();
        names.find(|(one, _)| one == name)?.1.kind
    }

    /// What something would be there, as [`Block::is`].
    pub fn is(&self, puzzle: &Puzzle, rules: &[Value], tree: &Value) -> &'static str {
        let rules: Vec<_> = rules.iter().map(Rule::read).collect();
        let teller = Teller::new(puzzle, &rules);
        let names = self.names.iter().map(|(_, place)| place.clone());
        teller.names.replace(names.collect());
        let scope = self.names.iter().zip(0..);
        let scope = scope.map(|((name, _), k)| (&name[..], k)).collect();
        teller.tree(tree, &scope, 1).is().unwrap_or("nothing")
    }
}

/// What stands at a path of a rule.
pub fn at<'a>(rule: &'a Value, path: &[Step]) -> &'a Value {
    path.iter().fold(rule, |tree, step| match step {
        Step::Name(name) => &tree[&name[..]],
        Step::At(k) => &tree[*k],
    })
}

/// What can stand at a path of a rule, without a look at the parts on the way.
pub fn slot_at(rule: &Value, path: &[Step]) -> Option<Slot> {
    let (mut slot, mut tree, steps) = match path {
        [Step::Name(each), Step::At(1), steps @ ..] if each == "each" => {
            (Slot::PLACES, &rule["each"][1], steps)
        }
        [Step::Name(must), steps @ ..] if must == "must" => (Slot::TRUTH, &rule["must"], steps),
        _ => return None,
    };
    for step in steps {
        let Step::At(k @ 1..) = step else { return None };
        let takes = tree[0].as_str().and_then(Piece::called)?.takes();
        // There is always room for one more, but not for a thousand.
        let room = tree.as_array().map_or(0, Vec::len) + takes.len();
        let last = takes.last().filter(|last| last.many && *k <= room);
        slot = *takes.get(k - 1).or(last)?;
        tree = &tree[*k];
    }
    Some(slot)
}

impl Blocks {
    /// Takes a rule with its own `each` and `must`, which can be unfinished.
    pub fn of(puzzle: &Puzzle, rules: &[Value], rule: &Value) -> Self {
        let rules: Vec<_> = rules.iter().map(Rule::read).collect();
        let teller = Teller::new(puzzle, &rules);
        let blocker = Blocker::new(&teller);
        let root = blocker.root(rule);
        Self {
            root,
            names: blocker.names(),
        }
    }

    #[must_use]
    pub fn called(&self, Named { name, how }: Named) -> &str {
        &self.names[&name][how as usize]
    }

    #[must_use]
    pub fn find(&self, path: &[Step]) -> Option<&Block> {
        let mut block = &self.root;
        while block.path != path {
            let Shows::Parts { parts, .. } = &block.shows else {
                return None;
            };
            block = parts.iter().find_map(|part| match part {
                Bit::Block(block) if path.starts_with(&block.path) => Some(block),
                _ => None,
            })?;
        }
        Some(block)
    }

    /// Every word on a block that another one can take the place of: the way to it, what the file says
    /// then, and all the words on the block then.
    #[must_use]
    pub fn exchanged(
        &self,
        block: &Block,
        kept: Option<&[Step]>,
    ) -> Vec<(Vec<Step>, Value, String)> {
        let Shows::Parts { parts, .. } = &block.shows else {
            return vec![];
        };
        let mut found = vec![];
        for (k, part) in parts.iter().enumerate() {
            let Bit::Choice(choice) = part else { continue };
            for (with, word) in &choice.all {
                if choice.text.as_ref() == Some(word) {
                    continue;
                }
                let mut other = block.clone();
                if let Shows::Parts { parts, .. } = &mut other.shows {
                    parts[k] = Bit::Text(word.clone());
                }
                let text = self.text(&other, kept);
                found.push((choice.path.clone(), with.clone(), text));
            }
        }
        found
    }

    /// All the words on it in a row, without what stands at `kept`.
    #[must_use]
    pub fn text(&self, block: &Block, kept: Option<&[Step]>) -> String {
        if kept == Some(&block.path) {
            return "…".into();
        }
        let chosen = |choice: &Choice| choice.text.clone().unwrap_or_else(|| super::GAP.into());
        match &block.shows {
            Shows::Number(number) => number.to_string(),
            Shows::Choice(choice) => chosen(choice),
            Shows::Name(name) => self.called(*name).into(),
            Shows::Gap { .. } => super::GAP.into(),
            Shows::Parts { parts, .. } => {
                let is_left_out = |part: &Bit| match part {
                    Bit::Block(block) => {
                        matches!(block.shows, Shows::Gap { optional: true, .. })
                    }
                    Bit::Choice(choice) => choice.optional && choice.text.is_none(),
                    _ => false,
                };
                let mut said = String::new();
                let mut lead = "";
                for part in parts {
                    if let Bit::Lead(words) = part {
                        lead = words;
                        continue;
                    }
                    let lead = std::mem::take(&mut lead);
                    if is_left_out(part) {
                        continue;
                    }
                    said += lead;
                    said += &match part {
                        Bit::Text(text) | Bit::Lead(text) => text.clone(),
                        Bit::Block(block) => self.text(block, kept),
                        Bit::Choice(choice) => chosen(choice),
                        Bit::New(name) => self.called(*name).into(),
                    };
                }
                said
            }
        }
    }
}

/// The names in a rule, in the order in which its blocks show them. `outer` is the one that the rule
/// is said for.
pub fn in_order<'a>(teller: &Teller<'a>, rule: &'a Value, outer: Option<usize>) -> Vec<usize> {
    let blocker = Blocker {
        outer,
        ..Blocker::new(teller)
    };
    blocker.root(rule);
    blocker.shown.into_inner()
}

struct Blocker<'t, 'a> {
    teller: &'t Teller<'a>,
    /// The name of each place that the rule is said for, if it has one already.
    outer: Option<usize>,
    /// The names that the blocks show, in this order.
    shown: RefCell<Vec<usize>>,
}

/// How a word or a name is written on a block.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Form {
    One,
    Many,
    WithArticle,
}

impl Form {
    fn say(self, word: &str) -> String {
        match self {
            Self::One => word.into(),
            Self::Many => plural(word),
            Self::WithArticle => with_article(word),
        }
    }
}

impl<'t, 'a> Blocker<'t, 'a> {
    fn new(teller: &'t Teller<'a>) -> Self {
        Self {
            teller,
            outer: None,
            shown: RefCell::default(),
        }
    }

    /// Places with the same word get letters.
    fn names(&self) -> HashMap<usize, [String; 3]> {
        let names = self.teller.names.borrow();
        let shown = self.shown.borrow();
        let mut called = HashMap::new();
        for &name in shown.iter() {
            let noun = &names[name].noun;
            let many = plural(noun);
            let mut alike = shown.iter().filter(|&&other| names[other].noun == *noun);
            let words = if alike.clone().count() > 1 {
                let at = alike.position(|&other| other == name);
                let letter = letter(at.unwrap_or_default());
                let one = format!("{noun} {letter}");
                [one.clone(), format!("{many} {letter}"), one]
            } else {
                [noun.clone(), many, format!("the {noun}")]
            };
            called.insert(name, words);
        }
        called
    }

    fn root(&self, rule: &'a Value) -> Block {
        let mut scope = Scope::new();
        let text = |text: &str| Bit::Text(text.into());
        let block = |tree, slot: &Slot, scope: &Scope<'a>, path: Vec<Step>| {
            Bit::Block(self.block(Some(tree), slot, scope, path, false))
        };
        let shows = if let Some(each) = rule.get("each") {
            let among = self.teller.tree(&each[1], &scope, 1).into_many();
            let path = vec!["each".into(), 1.into()];
            let places = block(&each[1], &Slot::PLACES, &scope, path);
            let name = if let Some(name) = self.outer {
                scope.extend(each[0].as_str().map(|word| (word, name)));
                name
            } else {
                self.teller.new_name(&each[0], &among, &mut scope)
            };
            let new = self.new_name(name, How::One);
            Shows::Parts {
                parts: vec![text("for every "), new, text(" among "), places],
                help: "The places that the rule is said for, one after the other.",
            }
        } else {
            Shows::Gap {
                takes: "places, if it is said for each of them".into(),
                optional: true,
            }
        };
        let mut parts = vec![Bit::Block(Block {
            path: vec!["each".into()],
            is: "places",
            extra: false,
            shows,
        })];
        if rule.get("each").is_some() {
            parts.push(text(", "));
        }
        let must = vec!["must".into()];
        let mut must = self.block(Some(&rule["must"]), &Slot::TRUTH, &scope, must, false);
        if let Shows::Gap { takes, .. } = &mut must.shows {
            *takes = "what has to hold".into();
        }
        parts.push(Bit::Block(must));
        Block {
            path: vec![],
            is: "truth",
            extra: false,
            shows: Shows::Parts { parts, help: "" },
        }
    }

    fn new_name(&self, name: usize, how: How) -> Bit {
        let mut shown = self.shown.borrow_mut();
        // Those that a condition chose have the same name behind it.
        if !shown.contains(&name) {
            shown.push(name);
        }
        Bit::New(Named { name, how })
    }

    fn block(
        &self,
        tree: Option<&'a Value>,
        slot: &Slot,
        scope: &Scope<'a>,
        path: Vec<Step>,
        extra: bool,
    ) -> Block {
        let is = tree.map_or(Said::Nothing, |tree| {
            self.teller.tree(tree, scope, path.len())
        });
        let is = is.is().unwrap_or(match slot.is {
            Takes::Place => "place",
            Takes::Places => "places",
            Takes::Truth => "truth",
            Takes::Value => "value",
            _ => "number",
        });
        let shows = self.shows(tree.unwrap_or(&Value::Null), slot, scope, &path);
        Block {
            path,
            is,
            extra,
            shows,
        }
    }

    fn shows(&self, tree: &'a Value, slot: &Slot, scope: &Scope<'a>, path: &[Step]) -> Shows {
        let known = |name: &str| scope.iter().find(|(known, _)| *known == name);
        match tree {
            Value::Null => Shows::Gap {
                takes: slot.describe(),
                // A place is only shown where it is needed.
                optional: slot.optional && !matches!(slot.is, Takes::Place),
            },
            Value::Number(_) if let Some(number) = whole(tree) => Shows::Number(number),
            Value::Bool(truth) => {
                let say = |truth: bool| if truth { "always" } else { "never" }.to_string();
                Shows::Choice(Choice {
                    path: path.to_vec(),
                    text: Some(say(*truth)),
                    takes: slot.describe(),
                    optional: false,
                    all: [true, false].map(|one| (one.into(), say(one))).into(),
                })
            }
            Value::String(name) if let Some(&(_, name)) = known(name) => Shows::Name(Named {
                name,
                how: How::The,
            }),
            Value::Array(list) => {
                let piece = list.first().and_then(Value::as_str).and_then(Piece::called);
                match piece {
                    Some(piece) if path.len() < super::DEEPEST => Shows::Parts {
                        parts: self.parts(piece, list, scope, path),
                        help: piece.help(),
                    },
                    _ => unknown(list.first()),
                }
            }
            _ => unknown(Some(tree)),
        }
    }

    fn parts(&self, piece: Piece, list: &'a [Value], scope: &Scope<'a>, path: &[Step]) -> Vec<Bit> {
        let known = self.teller.parts(piece, list, scope, path.len());
        let (of, inside) = &*known;
        let given = &list[1..];
        let takes = piece.takes();
        let slot = |k: usize| &takes[k.min(takes.len() - 1)];
        let is_more = takes[takes.len() - 1].many;
        let own_word = |piece: Piece| {
            let frame = piece.block(of);
            let word = frame
                .split_once("{=")
                .and_then(|(_, rest)| rest.split_once('}'));
            word.map_or_default(|(word, _)| word.to_string())
        };
        let hole = |hole: &str| {
            if hole.starts_with('=') {
                let all = piece.alike().iter();
                return Bit::Choice(Choice {
                    path: step(path, 0),
                    text: Some(own_word(piece)),
                    takes: "a word".into(),
                    optional: false,
                    all: all.map(|&one| (one.name().into(), own_word(one))).collect(),
                });
            }
            let block = |k: usize, extra| {
                let scope = if slot(k).outside { scope } else { inside };
                self.block(given.get(k), slot(k), scope, step(path, k + 1), extra)
            };
            if hole == "+" {
                let mut one_more = block(given.len().max(takes.len()), true);
                if let Shows::Gap { optional, .. } = &mut one_more.shows {
                    *optional = true;
                }
                return Bit::Block(one_more);
            }
            let (form, k) = hole.split_once(' ').unwrap_or(("", hole));
            let form = match form {
                "many" => Form::Many,
                "a" => Form::WithArticle,
                _ => Form::One,
            };
            let k = k.parse().expect("a frame names its parts by number");
            let choice = |all| Bit::Choice(chosen(given.get(k), slot(k), all, step(path, k + 1)));
            match slot(k).is {
                Takes::New { .. } => match of.name(k) {
                    Some(name) if form == Form::Many => self.new_name(name, How::Many),
                    Some(name) => self.new_name(name, How::One),
                    None => unreachable!("a new name is always there"),
                },
                Takes::Word(_, words) => {
                    let grid = &self.teller.board.grid;
                    choice(in_words(&words.all(grid), grid, form))
                }
                Takes::Name(things) => choice(self.things(things, form)),
                _ => {
                    let mut part = block(k, is_more && given.len() > takes.len());
                    if let (Shows::Number(number), Some(names)) =
                        (&part.shows, self.symbols(piece, given, k))
                        && let Some(shown) = usize::try_from(*number - 1)
                            .ok()
                            .and_then(|at| names.get(at))
                    {
                        part.shows = Shows::Choice(Choice {
                            path: part.path.clone(),
                            text: Some(shown.clone()),
                            takes: slot(k).describe(),
                            optional: false,
                            all: numbered(names),
                        });
                    }
                    Bit::Block(part)
                }
            }
        };
        let frame = piece.block(of);
        let mut parts = vec![];
        for part in frame.split_inclusive('}') {
            let part = part.strip_prefix(']').unwrap_or(part);
            let (text, name) = part.split_once('{').unwrap_or((part, ""));
            let (text, lead) = text.split_once('[').unwrap_or((text, ""));
            if !text.is_empty() {
                parts.push(Bit::Text(text.into()));
            }
            if !lead.is_empty() {
                parts.push(Bit::Lead(lead.into()));
            }
            if let Some(name) = name.strip_suffix('}') {
                parts.push(hole(name));
            }
        }
        parts
    }

    fn things(&self, things: &[Thing], form: Form) -> Vec<(Value, String)> {
        let names = self.teller.named_things(things);
        names.map(|name| (name.into(), form.say(name))).collect()
    }

    /// What the numbers at a part stand for, if it is compared with symbols, colours or letters.
    fn symbols(&self, piece: Piece, given: &[Value], k: usize) -> Option<&'a [String]> {
        if !matches!(piece, Piece::Compare(_)) {
            return None;
        }
        self.teller.symbols(given.get(1 - k)?)
    }
}

fn chosen(
    given: Option<&Value>,
    slot: &Slot,
    all: Vec<(Value, String)>,
    path: Vec<Step>,
) -> Choice {
    let given = given.unwrap_or(&Value::Null);
    let known = all.iter().find(|(value, _)| value == given);
    let text = match given {
        Value::Null => None,
        other => Some(known.map_or_else(|| quote(Some(other)), |(_, text)| text.clone())),
    };
    Choice {
        path,
        text,
        takes: slot.describe(),
        optional: slot.optional,
        all,
    }
}

fn in_words(words: &[&str], grid: &Grid, form: Form) -> Vec<(Value, String)> {
    let say = |word: &str| match word {
        // Lines of any family.
        "any" => form.say(&grid.any_line()),
        word => form.say(word),
    };
    words.iter().map(|&word| (word.into(), say(word))).collect()
}

/// Something that is no part of any rule. The reader complains about it.
fn unknown(tree: Option<&Value>) -> Shows {
    Shows::Parts {
        parts: vec![Bit::Text(quote(tree))],
        help: "",
    }
}

/// Symbols with the numbers that stand for them.
pub fn numbered(names: &[String]) -> Vec<(Value, String)> {
    let names = names.iter().zip(1..);
    names
        .map(|(name, number)| (number.into(), name.clone()))
        .collect()
}

impl<'a> Teller<'a> {
    /// Everything in the puzzle that a part can name.
    pub fn named_things(&self, things: &[Thing]) -> impl Iterator<Item = &'a str> {
        let Puzzle {
            layers,
            marks,
            sets,
            areas,
            ..
        } = self.board;
        let rules = self.rules;
        let names = things.iter().flat_map(move |thing| -> Vec<&'a str> {
            match thing {
                Thing::Layer => layers.iter().map(|one| &one.name[..]).collect(),
                Thing::Mark => marks.iter().map(|one| &one.name[..]).collect(),
                Thing::Shape => {
                    let shapes = marks.iter().filter(|one| one.shape.is_some());
                    shapes.map(|one| &one.name[..]).collect()
                }
                Thing::Set => sets.iter().map(|one| &one.name[..]).collect(),
                Thing::Field => sets
                    .iter()
                    .flat_map(|one| &one.fields)
                    .map(|one| &one[..])
                    .collect(),
                Thing::Areas => areas.iter().map(|one| &one.name[..]).collect(),
                Thing::Rule => rules
                    .iter()
                    .filter_map(|one| one.file["name"].as_str())
                    .collect(),
            }
        });
        let mut seen = std::collections::HashSet::new();
        names.filter(move |name| seen.insert(*name))
    }

    /// What the numbers of a tree stand for.
    pub fn symbols(&self, tree: &Value) -> Option<&'a [String]> {
        let layer = self
            .board
            .layers
            .iter()
            .find(|one| tree[1] == one.name[..])?;
        (tree[0] == "value").then_some(layer.names.as_deref()?)
    }

    /// What a path leads to in a rule, and the names that are known there.
    pub fn hole(&self, rule: &'a Value, path: &[Step]) -> Option<Hole> {
        let slot = slot_at(rule, path)?;
        let mut scope = Scope::new();
        let is_must = path[0] == "must".into();
        if let Some(each) = rule.get("each").filter(|_| is_must) {
            let among = self.tree(&each[1], &scope, 1).into_many();
            self.new_name(&each[0], &among, &mut scope);
        }
        let start = if is_must { 1 } else { 2 };
        for depth in start..path.len() {
            let slot = slot_at(rule, &path[..=depth])?;
            let list = at(rule, &path[..depth]).as_array()?;
            let piece = list[0].as_str().and_then(Piece::called)?;
            if !slot.outside {
                scope = self.parts(piece, list, &scope, depth).1.clone();
            }
        }
        let names = self.names.borrow();
        let names = scope
            .iter()
            .map(|&(name, k)| (name.into(), names[k].clone()));
        Some(Hole {
            slot,
            names: names.collect(),
        })
    }
}
