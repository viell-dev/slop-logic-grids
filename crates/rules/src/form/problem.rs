//! What is wrong with a file, and where.
use std::cell::RefCell;
use std::fmt;

/// One step on the way from a rule to one of its pieces.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Step {
    Name(String),
    /// A position in a list.
    At(usize),
}
impl fmt::Display for Step {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::Name(name) => f.write_str(name),
            Self::At(k) => write!(f, "{k}"),
        }
    }
}
impl From<&str> for Step {
    fn from(name: &str) -> Self {
        Self::Name(name.into())
    }
}
impl From<usize> for Step {
    fn from(k: usize) -> Self {
        Self::At(k)
    }
}

/// The way that is one step longer.
pub fn step(path: &[Step], next: impl Into<Step>) -> Vec<Step> {
    let mut path = path.to_vec();
    path.push(next.into());
    path
}

/// Something that doesn't fit, or that is still missing.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Problem {
    /// Whole sentences for the author.
    pub text: String,
    /// The position in the list of rules, if it is about a rule.
    pub rule: Option<usize>,
    /// The name of the areas, if it is about those.
    pub areas: Option<String>,
    /// The way from there to the piece: `must`, 2, 1.
    pub path: Vec<Step>,
    /// Nothing is wrong, but something has not been filled in yet.
    pub gap: bool,
}

impl From<String> for Problem {
    fn from(text: String) -> Self {
        Self {
            text,
            ..Self::default()
        }
    }
}

/// Takes down the problems of one rule or of some areas.
pub struct Report<'a> {
    pub problems: &'a RefCell<Vec<Problem>>,
    pub rule: Option<usize>,
    pub areas: Option<&'a str>,
}

impl Report<'_> {
    fn add(&self, text: String, path: &[Step], gap: bool) {
        self.problems.borrow_mut().push(Problem {
            text,
            rule: self.rule,
            areas: self.areas.map(Into::into),
            path: path.to_vec(),
            gap,
        });
    }
    /// Gives nothing back, as whoever reads something that doesn't fit.
    pub fn fail<T>(&self, text: impl Into<String>, path: &[Step]) -> Option<T> {
        self.add(text.into(), path, false);
        None
    }
    pub fn gap<T>(&self, what: &str, path: &[Step]) -> Option<T> {
        self.add(format!("Something is missing here: {what}."), path, true);
        None
    }
}
