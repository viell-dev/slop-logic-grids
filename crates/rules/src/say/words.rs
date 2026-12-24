use super::phrase::starts_with_vowel;
use crate::form::Kind;
use std::collections::{BTreeSet, HashMap};

/// Text that also speaks about places by name. What it calls them is decided at the end, when it is
/// clear which other ones it could be mistaken for.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Words(Vec<Token>);

#[derive(Clone, Debug, PartialEq, Eq)]
enum Token {
    Text(String),
    /// `the cell` or `cell A`.
    Name(usize),
    /// Follows the word for a place that gets this name: nothing or ` A`.
    New(usize),
    /// Says nothing, but what stands there could be taken for something about this place.
    Unsaid(usize),
}

impl From<&str> for Words {
    fn from(text: &str) -> Self {
        Self(vec![Token::Text(text.into())])
    }
}
impl From<String> for Words {
    fn from(text: String) -> Self {
        Self(vec![Token::Text(text)])
    }
}
impl From<&Words> for Words {
    fn from(words: &Words) -> Self {
        words.clone()
    }
}

/// Puts words one after the other.
macro_rules! words {
    ($($part:expr),+ $(,)?) => {{
        let mut words = $crate::say::Words::default();
        $(words.add($part);)+
        words
    }};
}
pub(crate) use words;

/// A place that a rule gives a name to.
#[derive(Clone)]
pub struct Name {
    pub kind: Option<Kind>,
    /// The word for such a place.
    pub noun: String,
    /// The names that are known where this one is new.
    pub around: Vec<usize>,
}

impl Words {
    pub fn name(name: usize) -> Self {
        Self(vec![Token::Name(name)])
    }
    pub fn new_name(name: Option<usize>) -> Self {
        Self(name.map(Token::New).into_iter().collect())
    }
    /// Follows what is said for each place of a list. If it is only about other places, nobody would
    /// notice while all of them are `the cell`.
    pub fn unsaid(&self, name: Option<usize>) -> Self {
        let names = || {
            self.0.iter().filter_map(|token| match token {
                Token::Name(name) => Some(*name),
                _ => None,
            })
        };
        let name = name.filter(|&own| names().next().is_some() && names().all(|one| one != own));
        Self(name.map(Token::Unsaid).into_iter().collect())
    }
    pub fn add(&mut self, more: impl Into<Self>) {
        self.0.extend(more.into().0);
    }
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
    /// Whether they go with `an` instead of `a`.
    pub fn take_an(&self) -> bool {
        matches!(self.0.first(), Some(Token::Text(text)) if starts_with_vowel(text))
    }

    /// What follows a name, if the name comes first and nowhere else.
    pub fn after(&self, name: usize) -> Option<Self> {
        let (first, rest) = self.0.split_first()?;
        let only = *first == Token::Name(name) && !rest.contains(first);
        only.then(|| Self(rest.to_vec()))
    }
    /// Whether it begins like `has no star` or `is not one of them`.
    pub fn is_no(&self) -> bool {
        let is_no = |text: &String| {
            [" has no ", " is not "]
                .iter()
                .any(|no| text.starts_with(no))
        };
        matches!(self.0.first(), Some(Token::Text(text)) if is_no(text))
    }
    /// Puts other words in place of those that it begins with.
    pub fn instead(&self, start: &str, other: &str) -> Option<Self> {
        let (Token::Text(first), rest) = self.0.split_first()? else {
            return None;
        };
        let first = first.strip_prefix(start)?;
        let mut words = Self::from(format!("{other}{first}"));
        words.0.extend(rest.iter().cloned());
        Some(words)
    }

    /// Two places with the same word get letters if both are known at once. They are those that the
    /// blocks of the rule have, which show the names in this order.
    pub fn finish(&self, names: &[Name], order: &[usize]) -> String {
        let used: BTreeSet<_> = self
            .0
            .iter()
            .filter_map(|token| match token {
                Token::Name(name) | Token::Unsaid(name) => Some(*name),
                _ => None,
            })
            .collect();
        let clash = |&a: &usize, &b: &usize| {
            names[a].noun == names[b].noun
                && (names[a].around.contains(&b) || names[b].around.contains(&a))
        };
        let needs_letter = |name: &&usize| used.iter().any(|other| clash(name, other));
        let mut lettered: BTreeSet<_> = used.iter().filter(needs_letter).copied().collect();
        // Nobody should look for a cell A where there is a cell B and a cell C.
        for name in lettered.clone() {
            let around = names[name].around.iter();
            lettered.extend(around.filter(|&&other| names[other].noun == names[name].noun));
        }
        let named = self.0.iter().filter_map(|token| match token {
            Token::Name(name) | Token::New(name) => Some(name),
            _ => None,
        });
        let mut all: Vec<usize> = vec![];
        for name in order.iter().chain(named) {
            if !all.contains(name) {
                all.push(*name);
            }
        }
        let letters: HashMap<_, _> = lettered
            .into_iter()
            .filter_map(|name| {
                let mut alike = all
                    .iter()
                    .filter(|&&other| names[other].noun == names[name].noun);
                Some((name, letter(alike.position(|&other| other == name)?)))
            })
            .collect();
        let say = |token: &Token| match token {
            Token::Text(text) => text.clone(),
            Token::Name(name) => match (letters.get(name), &names[*name].noun) {
                (Some(letter), noun) => format!("{noun} {letter}"),
                (None, noun) => format!("the {noun}"),
            },
            Token::New(name) => match letters.get(name) {
                Some(letter) => format!(" {letter}"),
                None => String::new(),
            },
            Token::Unsaid(_) => String::new(),
        };
        self.0.iter().map(say).collect()
    }
}

/// `A` to `Z`, and then `A2`.
pub fn letter(k: usize) -> String {
    let letter = char::from(b"ABCDEFGHIJKLMNOPQRSTUVWXYZ"[k % 26]);
    match k / 26 {
        0 => letter.into(),
        round => format!("{letter}{}", round + 1),
    }
}
