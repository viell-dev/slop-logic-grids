//! Builds a rule piece by piece: shows it as blocks, and tells what fits into a gap.
mod fill;

pub use fill::{Fill, Fills, Of};

use crate::form::{
    Kind, Problem, Puzzle, Sample, Slot, Sort, Spellings, Step, Takes, read_rules, read_text,
    read_things, rules_of,
};
use crate::grids::Spot;
use crate::ready::Filled;
use crate::say::{Bit, Block, Blocks, Choice, Hole, Rule, Shows, Teller, slot_at};
use serde_json::{Map, Value};
use std::cell::RefCell;

/// So many samples are tried for the gaps of a rule. If none of them fits by then, one could.
const MOST_SAMPLES: usize = 500;

/// A rule on the workbench.
pub struct Build {
    puzzle: Puzzle,
    /// The rule in its own words, and then all others that it can ask about.
    rules: Vec<Value>,
}

impl Build {
    /// Takes the text of a file, and the position of a rule, which can be unfinished. A ready-made
    /// rule is taken apart.
    ///
    /// # Errors
    /// If anything but areas and rules can't be read, or if there is no such rule.
    pub fn read(text: &str, rule: usize) -> Result<Self, Problem> {
        let file = read_text(text)?;
        let problems = RefCell::default();
        let puzzle = read_things(&file, &problems, &Spellings::default())?;
        let rules = rules_of(&file)?;
        let own = rules.get(rule).filter(|own| own.is_object());
        let own = own.ok_or_else(|| format!("There is no rule at {rule} in this puzzle."))?;
        let own = Filled::read(own).map_or_else(|| own.clone(), Filled::in_own_words);
        let others = rules.iter().enumerate();
        let others = others.filter(|&(k, other)| k != rule && other["name"].is_string());
        let rules = std::iter::once(own).chain(others.map(|(_, other)| other.clone()));
        Ok(Self {
            puzzle,
            rules: rules.collect(),
        })
    }

    /// The rule, without the help of a ready-made one.
    #[must_use]
    pub fn rule(&self) -> &Value {
        &self.rules[0]
    }

    /// Everything that a word or a name could be exchanged for is there only if it fits.
    #[must_use]
    pub fn blocks(&self) -> Blocks {
        let mut blocks = self.show(self.rule());
        self.sort_out(&mut blocks.root);
        blocks
    }
    fn show(&self, rule: &Value) -> Blocks {
        Blocks::of(&self.puzzle, &self.rules[1..], rule)
    }

    fn sort_out(&self, block: &mut Block) {
        match &mut block.shows {
            Shows::Parts { parts, .. } => {
                for part in parts {
                    match part {
                        Bit::Block(block) => self.sort_out(block),
                        Bit::Choice(choice) => self.sort_out_words(choice),
                        _ => {}
                    }
                }
            }
            Shows::Choice(choice) => self.sort_out_words(choice),
            _ => {}
        }
    }
    fn sort_out_words(&self, choice: &mut Choice) {
        let without = put(self.rule(), &choice.path, Value::Null);
        let known = self.complaints(&without, &[]);
        let fits = |(with, _): &(Value, String)| {
            let rule = put(self.rule(), &choice.path, with.clone());
            self.fits(&rule, &choice.path, &known)
        };
        let path = choice.path.clone();
        choice.all.retain(fits);
        if choice.text.is_none() && choice.optional {
            let is_needed = self
                .problems(self.rule(), &[])
                .into_iter()
                .any(|one| one.path == path);
            let usual = choice.all.first().filter(|_| !is_needed);
            choice.text = usual.map(|(_, text)| text.clone());
        }
    }

    /// Everything that is wrong with a rule, and its gaps.
    fn problems(&self, rule: &Value, samples: &[Sample]) -> Vec<Problem> {
        let problems = RefCell::default();
        let mut rules = vec![rule.clone()];
        rules.extend_from_slice(&self.rules[1..]);
        let spellings = Spellings::default();
        read_rules(&self.puzzle, &rules, &problems, &spellings, samples);
        let mut problems = problems.into_inner();
        problems.retain(|one| one.rule == Some(0));
        problems
    }
    /// Everything that is wrong with a rule.
    fn complaints(&self, rule: &Value, samples: &[Sample]) -> Vec<Problem> {
        let mut problems = self.problems(rule, samples);
        problems.retain(|one| !one.gap);
        problems
    }

    /// Whether nothing else is wrong with a rule than what is known, and whether the gaps around
    /// something new in it and inside of it can be filled.
    fn fits(&self, rule: &Value, new: &[Step], known: &[Problem]) -> bool {
        let (gaps, wrong): (Vec<_>, Vec<_>) = self
            .problems(rule, &[])
            .into_iter()
            .partition(|one| one.gap);
        if wrong.iter().any(|one| !known.contains(one)) {
            return false;
        }
        let matters = |gap: &&Problem| {
            let around = &gap.path[..gap.path.len().saturating_sub(1)];
            gap.path.starts_with(new) || new.starts_with(around)
        };
        let samples = |gap: &Problem| {
            let slot = slot_at(rule, &gap.path)?;
            Some((gap.path.clone(), self.samples(&slot)?))
        };
        let gaps: Vec<_> = gaps.iter().filter(matters).filter_map(samples).collect();
        let count = gaps.iter().map(|(_, sorts)| sorts.len());
        let count = count.fold(1, usize::saturating_mul);
        let is_fine = |mut k: usize| {
            let pick = |(path, sorts): &(Vec<Step>, Vec<Sort>)| {
                let sort = sorts[k % sorts.len()];
                k /= sorts.len();
                (path.clone(), sort)
            };
            let samples: Vec<_> = gaps.iter().map(pick).collect();
            let wrong = self.complaints(rule, &samples);
            wrong.iter().all(|one| known.contains(one))
        };
        gaps.is_empty() || (0..count.min(MOST_SAMPLES)).any(is_fine) || count > MOST_SAMPLES
    }

    /// Every sort of thing that can go into a slot. Nothing for a word or a name.
    fn samples(&self, slot: &Slot) -> Option<Vec<Sort>> {
        let sets = (0..self.puzzle.sets.len()).map(Kind::Item);
        let areas = (0..self.puzzle.areas.len()).map(Kind::Area);
        let spots = [Spot::Cell, Spot::Side, Spot::Corner].map(Kind::Spot);
        let kinds = spots.into_iter().chain(sets).chain(areas);
        let kinds = kinds.chain([Kind::Line, Kind::Direction]);
        Some(match slot.is {
            Takes::Place => kinds.map(Sort::Place).collect(),
            Takes::Places => kinds.map(Sort::Places).collect(),
            Takes::Number | Takes::Value => vec![Sort::Number],
            Takes::Truth => vec![Sort::Truth],
            Takes::New { .. } | Takes::Word(..) | Takes::Name(_) => return None,
        })
    }

    fn hole(&self, rule: &Value, path: &[Step]) -> Option<Hole> {
        let rules: Vec<_> = self.rules[1..].iter().map(Rule::read).collect();
        Teller::new(&self.puzzle, &rules).hole(rule, path)
    }
}

/// The rule with something else at a path.
fn put(rule: &Value, path: &[Step], with: Value) -> Value {
    let mut rule = rule.clone();
    let mut tree = &mut rule;
    for step in path {
        tree = match step {
            Step::Name(name) => {
                if !tree.is_object() {
                    *tree = Map::new().into();
                }
                &mut tree[&name[..]]
            }
            Step::At(k) => {
                if !tree.is_array() {
                    *tree = Value::Array(vec![]);
                }
                if let Value::Array(list) = tree
                    && list.len() <= *k
                {
                    list.resize(k + 1, Value::Null);
                }
                &mut tree[*k]
            }
        };
    }
    *tree = with;
    rule
}
