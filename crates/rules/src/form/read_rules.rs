//! Reads the list of rules.
use super::problem::{Problem, Report, Step, step};
use super::puzzle::{Puzzle, Rule};
use super::read_tree::{Asked, Others, Sample, Scope, TreeReader};
use super::slot::Slot;
use super::sort::Sort;
use super::spell::Spellings;
use super::tree::Node;
use crate::ready::Filled;
use serde_json::Value;
use std::cell::{Cell, RefCell};

/// Rules that ask about each other in a chain can do so this deep, all together. Whoever works them
/// out goes as deep as that, and then into the last one.
const DEEPEST_CHAIN: usize = 60;

/// A rule on its way from the file.
#[derive(Default)]
struct Draft<'a> {
    name: Option<&'a str>,
    text: Option<&'a str>,
    claim: bool,
    must: Option<&'a Value>,
    each: Option<&'a Value>,
    /// Whether something in it, apart from `must`, didn't fit. That has been reported then.
    failed: Cell<bool>,
    /// The places it is said for, and their new name. They are read when somebody asks for them,
    /// because rules can ask about later ones.
    places: RefCell<Places>,
}

#[derive(Default)]
enum Places {
    #[default]
    NotRead,
    BeingRead,
    Read {
        name: Option<String>,
        places: Option<Node>,
    },
}

/// Collects everything that doesn't fit. What it gives is only of use if nothing did. The first rule
/// can have samples in its gaps.
pub fn read_rules(
    puzzle: &Puzzle,
    file: &[Value],
    problems: &RefCell<Vec<Problem>>,
    spellings: &Spellings,
    samples: &[Sample],
) -> Vec<Rule> {
    let filled: Vec<_> = file.iter().map(Filled::read).collect();
    let mut reader = RulesReader {
        puzzle,
        problems,
        spellings,
        filled: &filled,
        samples,
        drafts: vec![],
        asks: RefCell::new(vec![vec![]; file.len()]),
        chain: Cell::new(0),
    };
    for rule in file {
        let draft = reader.read_draft(rule);
        reader.drafts.push(draft);
    }
    let musts: Vec<_> = (0..file.len()).map(|rule| reader.read_must(rule)).collect();
    reader.look_at_chains();
    let rules = reader.drafts.into_iter().zip(musts);
    let rules = rules.filter_map(|(draft, must)| {
        let each = match draft.places.into_inner() {
            Places::Read { places, .. } => places,
            _ => None,
        };
        Some(Rule {
            name: draft.name.map(Into::into),
            text: draft.text.map(Into::into),
            claim: draft.claim,
            each,
            must: must?,
        })
    });
    rules.collect()
}

/// Another rule, and where it is asked about.
type Asks = (usize, Vec<Step>);

struct RulesReader<'a> {
    puzzle: &'a Puzzle,
    problems: &'a RefCell<Vec<Problem>>,
    spellings: &'a Spellings,
    /// Those that are ready-made, with their blanks filled in.
    filled: &'a [Option<Filled<'a>>],
    /// What to put into the gaps of the first rule.
    samples: &'a [Sample],
    drafts: Vec<Draft<'a>>,
    /// Which rules every rule asks about, and where.
    asks: RefCell<Vec<Vec<Asks>>>,
    /// How deep the rules lie in each other that are being read because another one asked for them.
    chain: Cell<usize>,
}

impl<'a> RulesReader<'a> {
    fn report(&self, rule: usize) -> Report<'a> {
        Report {
            problems: self.problems,
            rule: Some(rule),
            areas: None,
            filled: self.filled[rule].as_ref(),
        }
    }

    fn read_draft(&self, file: &'a Value) -> Draft<'a> {
        let report = self.report(self.drafts.len());
        let read = || -> Option<Draft> {
            let Value::Object(file) = file else {
                return report.fail("A rule needs something that must hold.", &[]);
            };
            let (what, own) = match report.filled {
                Some(_) => ("A ready-made rule", ["use", "with"]),
                None => ("A rule", ["each", "must"]),
            };
            for key in file.keys() {
                if !["name", "text", "claim"].contains(&&key[..]) && !own.contains(&&key[..]) {
                    // The way to it is the one in the file.
                    let own = Report {
                        filled: None,
                        ..report
                    };
                    own.fail::<()>(format!("{what} has no '{key}'."), &[key[..].into()]);
                }
            }
            let text = |key: &str| match file.get(key) {
                None => Some(None),
                Some(Value::String(text)) => Some(Some(&text[..])),
                Some(_) => report.fail(
                    format!("The {key} of a rule has to be text."),
                    &[key.into()],
                ),
            };
            let (name, sentence) = (text("name")?, text("text")?);
            let claim = match file.get("claim") {
                None => false,
                Some(Value::Bool(claim)) => *claim,
                Some(_) => return report.fail("'claim' is yes or no.", &["claim".into()]),
            };
            if let Some(name) = name
                && self.drafts.iter().any(|other| other.name == Some(name))
            {
                let text = format!("Two rules are called '{name}'. Give one of them another name.");
                return report.fail(text, &["name".into()]);
            }
            let (each, must) = match report.filled {
                Some(filled) => {
                    filled.look_over(self.puzzle.grid.pattern.name(), &report);
                    (filled.each.as_ref(), Some(&filled.must))
                }
                None => (file.get("each"), file.get("must")),
            };
            if must.is_none() {
                report.fail::<()>("A rule needs something that must hold.", &["must".into()]);
            }
            Some(Draft {
                name,
                text: sentence,
                claim,
                must,
                each,
                failed: Cell::new(must.is_none()),
                places: RefCell::default(),
            })
        };
        read().unwrap_or_default()
    }

    fn read_must(&self, rule: usize) -> Option<Node> {
        self.read_each(rule);
        let draft = &self.drafts[rule];
        let scope = match &*draft.places.borrow() {
            Places::Read {
                name: Some(name),
                places,
            } => {
                let sort = places.as_ref().map(|places| places.sort.single());
                vec![(name.clone(), sort)]
            }
            _ => Scope::new(),
        };
        let others = Asking { rules: self, rule };
        let report = self.report(rule);
        let must = self.trees(&report, &others).read(
            Some(draft.must?),
            &Slot::TRUTH,
            &scope,
            &["must".into()],
        );
        must.filter(|_| !draft.failed.get())
    }

    fn trees<'b>(&'b self, report: &'b Report<'b>, others: &'b Asking<'b>) -> TreeReader<'b> {
        TreeReader {
            puzzle: self.puzzle,
            report,
            spellings: self.spellings,
            others: Some(others),
            samples: if others.rule == 0 { self.samples } else { &[] },
        }
    }

    /// The places that a rule speaks about. Another rule may have asked for them already.
    fn read_each(&self, rule: usize) {
        let draft = &self.drafts[rule];
        let Some(each) = draft.each else { return };
        if !matches!(*draft.places.borrow(), Places::NotRead) {
            return;
        }
        draft.places.replace(Places::BeingRead);
        let report = self.report(rule);
        let others = Asking { rules: self, rule };
        let trees = self.trees(&report, &others);
        let path = ["each".into()];
        let named = trees.read_named(
            each,
            &path,
            "'each' needs a new name, and the places it stands for.",
        );
        let (name, tree) = named.unzip();
        let read = |tree| trees.read(Some(tree), &Slot::PLACES, &Scope::new(), &step(&path, 1));
        let places = tree.and_then(read);
        let name = name.flatten().map(Into::into);
        if name.is_none() || places.is_none() {
            draft.failed.set(true);
        }
        draft.places.replace(Places::Read { name, places });
    }

    /// Complains about rules that ask about themselves, directly or through others, and about chains
    /// of rules that are too long to follow.
    fn look_at_chains(&self) {
        let asks = self.asks.borrow();
        // A rule comes off when all those that it asks about have. What is left goes in circles.
        let mut waits: Vec<usize> = asks.iter().map(Vec::len).collect();
        let mut deep = vec![0; asks.len()];
        let mut asked_by = vec![vec![]; asks.len()];
        for (rule, asks) in asks.iter().enumerate() {
            for (to, path) in asks {
                asked_by[*to].push((rule, path.len()));
            }
        }
        let mut free: Vec<usize> = (0..asks.len()).filter(|&rule| waits[rule] == 0).collect();
        while let Some(rule) = free.pop() {
            for &(by, depth) in &asked_by[rule] {
                deep[by] = deep[by].max(deep[rule] + depth);
                waits[by] -= 1;
                if waits[by] == 0 {
                    free.push(by);
                }
            }
        }
        for (rule, own) in asks.iter().enumerate() {
            let Some((_, path)) = own.first() else {
                continue;
            };
            if waits[rule] > 0 && self.asks_about_itself(rule) {
                self.report(rule)
                    .fail::<()>("This rule asks about itself.", path);
            }
            let too_deep = |rule: usize| waits[rule] == 0 && deep[rule] > DEEPEST_CHAIN;
            if too_deep(rule) && !own.iter().any(|&(to, _)| too_deep(to)) {
                self.report(rule).fail::<()>(TOO_LONG, path);
            }
        }
    }

    fn asks_about_itself(&self, rule: usize) -> bool {
        let asks = self.asks.borrow();
        let mut seen = vec![false; asks.len()];
        let mut open = vec![rule];
        while let Some(one) = open.pop() {
            for &(to, _) in &asks[one] {
                if to == rule {
                    return true;
                }
                if !std::mem::replace(&mut seen[to], true) {
                    open.push(to);
                }
            }
        }
        false
    }
}

const TOO_LONG: &str = "Too many rules ask about each other in a chain here.";

/// What the trees of one rule can ask about the other rules.
struct Asking<'a> {
    rules: &'a RulesReader<'a>,
    rule: usize,
}

impl Others for Asking<'_> {
    fn find(&self, name: &str) -> Option<usize> {
        self.rules
            .drafts
            .iter()
            .position(|draft| draft.name == Some(name))
    }

    fn ask(&self, asked: usize, path: &[Step]) -> Asked {
        let rules = self.rules;
        rules.asks.borrow_mut()[self.rule].push((asked, path.to_vec()));
        let chain = rules.chain.get();
        if chain + path.len() > DEEPEST_CHAIN {
            rules.report(self.rule).fail::<()>(TOO_LONG, path);
            return Asked::Unreadable;
        }
        rules.chain.set(chain + path.len());
        rules.read_each(asked);
        rules.chain.set(chain);
        let draft = &rules.drafts[asked];
        match &*draft.places.borrow() {
            Places::BeingRead => Asked::Unreadable,
            _ if draft.failed.get() => Asked::Unreadable,
            Places::Read {
                places: Some(places),
                ..
            } => Asked::Places {
                sort: places.sort,
                open: places.open,
            },
            _ => Asked::Puzzle,
        }
    }
}

impl Asked {
    /// What the rule speaks about, unless that is the whole puzzle.
    pub fn sort(self) -> Option<Sort> {
        match self {
            Self::Places { sort, .. } => Some(sort),
            _ => None,
        }
    }
}
