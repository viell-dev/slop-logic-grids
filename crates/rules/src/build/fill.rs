//! What fits into a gap of a rule.
use super::{Build, put};
use crate::form::{Kind, Layer, Links, Problem, Slot, Step, Takes, step};
use crate::grids::Spot;
use crate::pieces::Piece;
use crate::say::{Hole, Rule, Teller, at, numbered};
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
        for fill in &mut fills.all {
            fill.with = json!([name, fill.with]);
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
        for (word, rest) in [("odd", 1), ("even", 0)] {
            phrases.push(Fill {
                with: json!(["=", ["rest", null, 2], rest]),
                text: format!("___ is {word}"),
                of: Of::Piece,
                help: "What is left of the number when it is divided by 2 tells that.",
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
                let blocks = self.build.show(&self.put(&passes));
                let place = step(&step(self.path, 2), 1);
                let place = blocks.find(&place).map(|block| blocks.text(block, None));
                let (line, place) = (&layer.name, place.unwrap_or_default());
                phrases.push(Fill {
                    with: passes,
                    text: format!("the {line} passes through {place}"),
                    of: Of::Thing,
                    help: "It is on at least one of the sides there.",
                });
                phrases.push(Fill {
                    with: json!(["=", ["count", one, sides, on], 1]),
                    text: format!("the {line} ends at {place}"),
                    of: Of::Thing,
                    help: "It is on exactly one of the sides there.",
                });
            }
        }
        phrases.retain(|fill| fill.with != *self.old && self.fits(&fill.with));
        phrases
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
        for (k, slot) in slots() {
            if !one.with[k].is_null() {
                continue;
            }
            // The innermost place is the one that the author was just speaking of.
            for name in self.hole.names().rev() {
                let name = Value::from(name);
                let likely = match slot.is {
                    Takes::Place => name,
                    // Among which places one is, only the author knows.
                    Takes::Places if !matches!(piece, Piece::In(_)) => json!(["at", name, "cell"]),
                    _ => continue,
                };
                if one.with.contains(&likely) {
                    continue;
                }
                if fill(&mut one, k, likely) {
                    break;
                }
            }
        }
        let Value::Array(with) = short(one.with) else {
            return None;
        };
        Some(Try { with, ..one })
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

/// Names that nothing in a rule has yet.
fn fresh_names(rule: &Value) -> impl Iterator<Item = String> + use<> {
    fn collect(tree: &Value, used: &mut HashSet<String>) {
        match tree {
            Value::String(name) => {
                used.insert(name.clone());
            }
            Value::Array(list) => list.iter().for_each(|part| collect(part, used)),
            Value::Object(parts) => parts.values().for_each(|part| collect(part, used)),
            _ => {}
        }
    }
    let mut used = HashSet::new();
    collect(rule, &mut used);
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
