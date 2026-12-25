//! What fits into a gap of a rule.
use super::{Build, put};
use crate::form::{Kind, Layer, Links, Problem, Slot, Step, Takes, step};
use crate::grids::Spot;
use crate::pieces::Piece;
use crate::say::{Hole, Rule, Teller, at, numbered, slot_at};
use serde_json::{Value, json};
use std::collections::HashSet;

/// Something that fits somewhere in a rule.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fill {
    pub with: Value,
    /// The words on its block. What stood there before is `…`, if it is a part of this now.
    pub text: String,
    pub of: Of,
    /// What it is for. Nothing if the words say that already.
    pub help: &'static str,
    /// The same with another word on its block, as an author may look for that one: how the file says
    /// it, and the words on the block.
    pub alike: Vec<(Value, String)>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Of {
    /// A place that the rule gave a name to.
    Name,
    /// What is left when only this part of what stands there stays.
    Part,
    /// It speaks about something in the puzzle.
    Thing,
    Piece,
    /// A yes or no where a number is needed. It counts as 1 or 0.
    Counted,
}

/// Everything that fits somewhere in a rule, the likeliest first.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fills {
    pub all: Vec<Fill>,
    /// Whether any number fits as well.
    pub number: bool,
}

impl Build {
    /// What fits at a path of the rule, in place of what stands there.
    ///
    /// # Errors
    /// If no such path leads to a part of the rule.
    pub fn fills(&self, path: &[Step]) -> Result<Fills, Problem> {
        if path != ["each".into()] {
            return self.fills_in(self.rule(), path);
        }
        // For which places the rule is said. They get a new name.
        let name = &at(self.rule(), path)[0];
        let name = match name {
            Value::Null => fresh_names(self.rule()).next().into(),
            name => name.clone(),
        };
        let places = &at(self.rule(), path)[1];
        let rule = put(self.rule(), path, json!([name, places]));
        let mut fills = self.fills_in(&rule, &["each".into(), 1.into()])?;
        let named = |with: &mut Value| *with = json!([name, with]);
        for fill in &mut fills.all {
            named(&mut fill.with);
            fill.alike.iter_mut().for_each(|(with, _)| named(with));
        }
        Ok(fills)
    }

    fn fills_in(&self, rule: &Value, path: &[Step]) -> Result<Fills, Problem> {
        let hole = self.hole(rule, path).filter(|hole| takes_tree(&hole.slot));
        let hole = hole.ok_or_else(|| "Nothing can be put in there.".to_string())?;
        let empty = put(rule, path, Value::Null);
        let gap = Gap {
            build: self,
            known: self.complaints(&empty, &[]),
            old: at(rule, path),
            rule: &empty,
            path,
            hole,
        };
        Ok(gap.fills())
    }
}

fn takes_tree(slot: &Slot) -> bool {
    !matches!(
        slot.is,
        Takes::New { .. } | Takes::Word(..) | Takes::Name(_)
    )
}

/// A place in a rule that something new goes into.
struct Gap<'a> {
    build: &'a Build,
    /// The rule with nothing there, and what is wrong with it.
    rule: &'a Value,
    known: Vec<Problem>,
    path: &'a [Step],
    hole: Hole,
    /// What stands there so far.
    old: &'a Value,
}

/// A piece on its way into the gap.
struct Try {
    with: Vec<Value>,
    /// The position of what stood there before, if it is a part of this now.
    kept: Option<usize>,
}

impl Gap<'_> {
    fn fills(&self) -> Fills {
        let mut all = vec![];
        let mut add = |of, with: Value, help| {
            if with != *self.old && self.fits(&with) {
                all.push(self.fill(of, with, None, help));
            }
        };
        for name in self.hole.names().rev() {
            add(Of::Name, name.into(), "");
        }
        let symbols = self.symbols();
        for (number, _) in &symbols {
            add(Of::Thing, number.clone(), "");
        }
        for part in self.old.as_array().into_iter().flatten().skip(1) {
            if part.is_array() {
                add(Of::Part, part.clone(), "");
            }
        }
        for &piece in Piece::ALL {
            if piece.help().is_empty() {
                continue;
            }
            let has_name = |slot: &Slot| matches!(slot.is, Takes::Name(_));
            let of = if piece.takes().iter().any(has_name) {
                Of::Thing
            } else {
                Of::Piece
            };
            for with in self.ways(piece) {
                if let Some(Try { with, kept }) = self.complete(piece, with) {
                    all.push(self.fill(of, with.into(), kept, piece.help()));
                }
            }
        }
        all.extend(self.phrases());
        all.sort_by_key(|fill| fill.of);
        let mut known: Vec<Value> = vec![];
        all.retain(|fill| {
            let is_new = !known.contains(&fill.with);
            known.push(fill.with.clone());
            is_new
        });
        for fill in &mut all {
            fill.alike.retain(|(with, _)| !known.contains(with));
        }
        Fills {
            all,
            number: symbols.is_empty() && self.fits(&1.into()),
        }
    }

    /// What authors say in a few words and rules in several pieces. Its own words don't stand on the
    /// block, which shows the pieces.
    fn phrases(&self) -> Vec<Fill> {
        if !matches!(self.hole.slot.is, Takes::Truth) {
            return vec![];
        }
        let puzzle = &self.build.puzzle;
        let mut new = fresh_names(&self.put(self.old));
        let one = new.next().unwrap_or_default();
        let mut phrases = vec![];
        let likely = self.likely_names();
        let mut cells = likely
            .iter()
            .filter(|name| self.hole.kind(name) == Some(Kind::CELL));
        if let Some(cell) = cells.next() {
            // What a symbol is called says more than the layer that it is a number of.
            for layer in puzzle.layers.iter().filter(|layer| layer.on == Kind::CELL) {
                for (number, symbol) in numbered(layer.names.as_deref().unwrap_or_default()) {
                    phrases.push(Fill {
                        with: json!(["=", ["value", layer.name, cell], number]),
                        text: format!("{} is {symbol}", self.called(cell)),
                        of: Of::Thing,
                        help: "It holds this one of the symbols or colours.",
                        alike: vec![],
                    });
                }
            }
            if let Some(other) = cells.next() {
                for areas in &puzzle.areas {
                    let area = &areas.name;
                    phrases.push(Fill {
                        with: json!(["in", cell, ["area", area, other]]),
                        text: format!(
                            "{} is in the same {area} as {}",
                            self.called(cell),
                            self.called(other)
                        ),
                        of: Of::Thing,
                        help: "Both cells lie in one area.",
                        alike: vec![],
                    });
                }
            }
        }
        for (word, rest) in [("odd", 1), ("even", 0)] {
            phrases.push(Fill {
                with: json!(["=", ["rest", null, 2], rest]),
                text: format!("___ is {word}"),
                of: Of::Piece,
                help: "What is left of the number when it is divided by 2 tells that.",
                alike: vec![],
            });
        }
        let is_wall = |layer: &Layer| {
            let mut areas = puzzle.areas.iter();
            areas.any(|areas| matches!(areas.links, Links::Walls(walls) if walls == layer.index))
        };
        let lines = puzzle.layers.iter().filter(|layer| {
            layer.on == Kind::SIDE && layer.values.is_none() && !layer.hidden && !is_wall(layer)
        });
        for layer in lines {
            // One that never lies on the edge goes from cell to cell, and any other along the sides.
            let (kind, at) = if layer.lies.iter().all(|&lies| lies) {
                (Kind::Spot(Spot::Corner), "side")
            } else {
                (Kind::CELL, "inner side")
            };
            for name in self.hole.names().rev() {
                if self.hole.kind(name) != Some(kind) {
                    continue;
                }
                let sides = json!(["at", name, at]);
                let on = json!(["value", layer.name, one]);
                let passes = json!(["some", one, sides, on]);
                let (line, place) = (&layer.name, self.called(name));
                phrases.push(Fill {
                    with: passes,
                    text: format!("the {line} passes through {place}"),
                    of: Of::Thing,
                    help: "It is on at least one of the sides there.",
                    alike: vec![],
                });
                phrases.push(Fill {
                    with: json!(["=", ["count", one, sides, on], 1]),
                    text: format!("the {line} ends at {place}"),
                    of: Of::Thing,
                    help: "It is on exactly one of the sides there.",
                    alike: vec![],
                });
            }
        }
        phrases.retain(|fill| fill.with != *self.old && self.fits(&fill.with));
        phrases
    }

    /// What the blocks call a place that is known here: `the cell` or `cell B`.
    fn called(&self, name: &str) -> String {
        let blocks = self.build.show(&self.put(&json!(["in", name, null])));
        let block = blocks.find(&step(self.path, 1));
        block.map_or_default(|block| blocks.text(block, None))
    }
    fn put(&self, with: &Value) -> Value {
        put(self.rule, self.path, with.clone())
    }
    fn fits(&self, with: &Value) -> bool {
        self.build.fits(&self.put(with), self.path, &self.known)
    }

    fn fill(&self, of: Of, with: Value, kept: Option<usize>, help: &'static str) -> Fill {
        let blocks = self.build.show(&self.put(&with));
        let kept = kept.map(|k| step(self.path, k));
        let block = blocks.find(self.path);
        let text = block.map(|block| blocks.text(block, kept.as_deref()));
        let alike = block.map_or_default(|block| blocks.exchanged(block, kept.as_deref()));
        let alike = alike.into_iter().map(|(path, word, text)| {
            let path = &path[self.path.len()..];
            (put(&with, path, word), text)
        });
        let alike = alike.filter(|(with, _)| self.fits(with)).collect();
        // The other side of a comparison tells what is likely here.
        let beside = self.beside().and_then(|path| blocks.find(&path));
        let is_counted = match (self.hole.slot.is, block, beside) {
            (Takes::Number, Some(block), _) => block.is == "truth",
            (Takes::Value, Some(block), Some(beside)) => {
                beside.is != "value" && beside.is != block.is
            }
            _ => false,
        };
        Fill {
            with,
            text: text.unwrap_or_default(),
            of: if is_counted { Of::Counted } else { of },
            help,
            alike,
        }
    }

    /// The way to what this is compared with.
    fn beside(&self) -> Option<Vec<Step>> {
        let (last, piece) = self.path.split_last()?;
        let piece_there = at(self.rule, piece)[0].as_str().and_then(Piece::called)?;
        match (piece_there, last) {
            (Piece::Compare(_), Step::At(k @ (1 | 2))) => Some(step(piece, 3 - k)),
            _ => None,
        }
    }
    /// The symbols that this is compared with, with their numbers.
    fn symbols(&self) -> Vec<(Value, String)> {
        let teller = Teller::new(&self.build.puzzle, &[]);
        let beside = self.beside().map(|path| at(self.rule, &path));
        let names = beside.and_then(|beside| teller.symbols(beside));
        names.map_or_default(numbered)
    }

    /// A piece with every choice of words and names, and nothing in its other parts.
    fn ways(&self, piece: Piece) -> Vec<Vec<Value>> {
        let rules: Vec<_> = self.build.rules[1..].iter().map(Rule::read).collect();
        let teller = Teller::new(&self.build.puzzle, &rules);
        let grid = &self.build.puzzle.grid;
        let mut new = fresh_names(&self.put(self.old));
        let mut ways = vec![vec![piece.name().into()]];
        for slot in piece.takes() {
            let choices: Vec<Value> = match slot.is {
                Takes::New { .. } => vec![new.next().into()],
                Takes::Word(_, words) if !slot.optional => {
                    words.all(grid).into_iter().map(Into::into).collect()
                }
                Takes::Name(things) => teller.named_things(things).map(Into::into).collect(),
                _ => vec![Value::Null],
            };
            let longer = ways.iter().flat_map(|way| {
                let one_longer = |choice: &Value| {
                    let mut way: Vec<Value> = way.clone();
                    way.push(choice.clone());
                    way
                };
                choices.iter().map(one_longer).collect::<Vec<_>>()
            });
            ways = longer.collect();
        }
        ways
    }

    /// Fills in what stood there before, and what is most likely meant. Nothing if it doesn't fit.
    fn complete(&self, piece: Piece, with: Vec<Value>) -> Option<Try> {
        let takes = piece.takes();
        let short = |mut with: Vec<Value>| {
            while with.last().is_some_and(Value::is_null) && takes[with.len() - 2].optional {
                with.pop();
            }
            Value::from(with)
        };
        let plain = short(with.clone());
        if !self.is_of_use(&plain) || !self.fits(&plain) {
            return None;
        }
        let mut one = Try { with, kept: None };
        let fill = |one: &mut Try, k: usize, part: Value| {
            let mut with = one.with.clone();
            with[k] = part;
            let fits = self.fits(&short(with.clone()));
            if fits {
                one.with = with;
            }
            fits
        };
        let slots = || (1..).zip(takes);
        for (k, slot) in slots() {
            if one.kept.is_none() && self.is_for_old(slot) && fill(&mut one, k, self.old.clone()) {
                one.kept = Some(k);
            }
        }
        let parts = self.old.as_array().map_or(&[][..], |old| &old[1..]);
        for (k, slot) in slots() {
            if !one.with[k].is_null() {
                continue;
            }
            // The places that it was about so far. A piece that was put into another has its own.
            let same = parts.iter().filter(|part| {
                let is = self.is(part);
                one.kept.is_none()
                    && match slot.is {
                        Takes::Place => is == "place",
                        Takes::Places => is == "places",
                        _ => false,
                    }
            });
            let names = self
                .likely_names()
                .into_iter()
                .filter_map(|name| match slot.is {
                    Takes::Place => Some(name.into()),
                    // Among which places one is, only the author knows.
                    Takes::Places if !matches!(piece, Piece::In(_)) => {
                        Some(json!(["at", name, "cell"]))
                    }
                    _ => None,
                });
            let likely = same.cloned().chain(names).collect::<Vec<_>>();
            for part in likely {
                if !one.with.contains(&part) && fill(&mut one, k, part) {
                    break;
                }
            }
        }
        let Value::Array(with) = short(one.with) else {
            return None;
        };
        Some(Try { with, ..one })
    }

    /// The names of the places that could be meant, the likeliest first. The innermost one is what the
    /// author was just speaking of. But nobody compares a place with itself.
    fn likely_names(&self) -> Vec<&str> {
        let (beside, others): (Vec<_>, Vec<_>) = {
            let known = self.names_beside();
            let names = self.hole.names().rev();
            names.partition(|name| known.contains(name))
        };
        [others, beside].concat()
    }
    /// The places that the other side of a comparison or a calculation is about.
    fn names_beside(&self) -> HashSet<&str> {
        let mut path = self.path;
        while let Some((Step::At(k), around)) = path.split_last() {
            let slot = slot_at(self.rule, path);
            // Conditions one after the other are rather about the same place.
            if slot.is_none_or(|slot| matches!(slot.is, Takes::Truth)) {
                break;
            }
            let parts = at(self.rule, around).as_array().into_iter().flatten();
            let mut used = HashSet::new();
            for (at, part) in parts.enumerate().skip(1) {
                if at != *k {
                    strings_in(part, &mut used);
                }
            }
            let names = self.hole.names().filter(|&name| used.contains(name));
            let names: HashSet<_> = names.collect();
            if !names.is_empty() {
                return names;
            }
            path = around;
        }
        HashSet::new()
    }

    /// Whether it gives a number where one is needed, and so on. This is quick, and leaves out most.
    fn is_of_use(&self, with: &Value) -> bool {
        let is = self.is(with);
        match self.hole.slot.is {
            Takes::Place => is == "place",
            Takes::Places => is == "places" || is == "place",
            Takes::Truth => is == "truth",
            _ => is == "truth" || is == "number",
        }
    }
    fn is(&self, with: &Value) -> &'static str {
        let Build { puzzle, rules } = self.build;
        self.hole.is(puzzle, &rules[1..], with)
    }

    /// Whether what stood there is what this takes. A yes or no would also do for a number, but
    /// nobody means that.
    fn is_for_old(&self, slot: &Slot) -> bool {
        if self.old.is_null() {
            return false;
        }
        let is = self.is(self.old);
        match slot.is {
            Takes::Place => is == "place",
            Takes::Places => is == "places",
            Takes::Truth => is == "truth",
            Takes::Number | Takes::Value => is == "number",
            _ => false,
        }
    }
}

fn strings_in(tree: &Value, found: &mut HashSet<String>) {
    match tree {
        Value::String(name) => {
            found.insert(name.clone());
        }
        Value::Array(list) => list.iter().for_each(|part| strings_in(part, found)),
        Value::Object(parts) => parts.values().for_each(|part| strings_in(part, found)),
        _ => {}
    }
}

/// Names that nothing in a rule has yet.
fn fresh_names(rule: &Value) -> impl Iterator<Item = String> + use<> {
    let mut used = HashSet::new();
    strings_in(rule, &mut used);
    let rounds = (1..).flat_map(|round: usize| {
        let end = if round == 1 {
            String::new()
        } else {
            round.to_string()
        };
        ('a'..='z').map(move |letter| format!("${letter}{end}"))
    });
    rounds.filter(move |name| !used.contains(name))
}
