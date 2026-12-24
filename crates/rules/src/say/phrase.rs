//! What the pieces of a sentence are made of.
use super::words::{Words, words};
use crate::form::Kind;

/// Stands where something has not been filled in yet, or doesn't fit.
pub const GAP: &str = "___";

/// What a piece says about itself.
#[derive(Clone)]
pub enum Said {
    Number(Number),
    Truth(Truth),
    One(One),
    Many(Many),
    Nothing,
}

impl Said {
    /// What sort of thing it is, for the block that shows it.
    pub fn is(&self) -> Option<&'static str> {
        match self {
            Self::Number(_) => Some("number"),
            Self::Truth(_) => Some("truth"),
            Self::One(_) => Some("place"),
            Self::Many(_) => Some("places"),
            Self::Nothing => None,
        }
    }
    pub fn into_number(self) -> Number {
        match self {
            Self::Number(number) => number,
            Self::Truth(truth) => Number::counted(&truth),
            _ => Number::missing(),
        }
    }
    pub fn into_truth(self) -> Truth {
        match self {
            Self::Truth(truth) => truth,
            _ => Truth::missing(),
        }
    }
    pub fn into_one(self) -> One {
        match self {
            Self::One(one) => one,
            _ => One::missing(),
        }
    }
    pub fn into_many(self) -> Many {
        match self {
            Self::Many(many) => many,
            Self::One(one) => Many::single(&one),
            _ => Many::missing(),
        }
    }
}

/// Words that something can follow, or that end in a part of their own. Before anything that could
/// be taken for a part of that, they get brackets.
#[derive(Clone)]
pub struct Phrase {
    pub words: Words,
    pub loose: bool,
}

impl Phrase {
    /// For any place in a sentence but the last.
    pub fn tight(&self) -> Words {
        if self.loose {
            words!["(", &self.words, ")"]
        } else {
            self.words.clone()
        }
    }
}

#[derive(Clone)]
pub struct Number {
    pub is: Phrase,
    /// Whether it is calculated from others, as in `2 plus 3`.
    pub joined: bool,
    /// Whether there always is such a number. An empty cell has none.
    pub sure: bool,
    pub fixed: Option<i64>,
    pub read: Option<ReadAt>,
    /// The layer that it comes from, if its numbers stand for something else.
    pub symbols: Option<usize>,
    /// If it counts places: which ones.
    pub count: Option<Many>,
}

/// Reads the number of one name. "The digit of the cell" becomes "the digits of the cells".
#[derive(Clone)]
pub struct ReadAt {
    pub noun: Noun,
    /// ` of ` or ` at `.
    pub link: &'static str,
    pub name: usize,
}

impl Number {
    pub fn new(words: impl Into<Words>, loose: bool) -> Self {
        let words = words.into();
        Self {
            is: Phrase { words, loose },
            joined: false,
            sure: false,
            fixed: None,
            read: None,
            symbols: None,
            count: None,
        }
    }
    pub fn joined(words: impl Into<Words>, sure: bool) -> Self {
        Self {
            joined: true,
            sure,
            ..Self::new(words, false)
        }
    }
    pub fn fixed(number: i64) -> Self {
        Self {
            sure: true,
            fixed: Some(number),
            ..Self::new(number.to_string(), false)
        }
    }
    pub fn count(among: Many) -> Self {
        Self {
            sure: true,
            ..Self::new(words!["the number of ", among.bare()], among.loose)
        }
        .counting(among)
    }
    fn counting(self, among: Many) -> Self {
        Self {
            count: Some(among),
            ..self
        }
    }
    pub fn sure(self, sure: bool) -> Self {
        Self { sure, ..self }
    }
    /// For a calculation.
    pub fn part(&self) -> Words {
        if self.joined {
            words!["(", &self.is.words, ")"]
        } else {
            self.is.tight()
        }
    }
    pub fn missing() -> Self {
        Self::new(GAP, false)
    }
    /// A yes counts as 1, and a no as 0.
    pub fn counted(truth: &Truth) -> Self {
        Self::new(words!["1 if ", &truth.yes.words, ", otherwise 0"], true).sure(true)
    }

    /// This number for each of some places.
    pub fn over(&self, name: Option<usize>, among: &Many) -> Phrase {
        match &self.read {
            Some(read) if Some(read.name) == name => Phrase {
                words: words!["the ", &read.noun.many[..], read.link, among.the()],
                loose: among.loose,
            },
            _ => Phrase {
                words: words![
                    self.part(),
                    " for every ",
                    among.each(name),
                    self.is.words.unsaid(name)
                ],
                loose: true,
            },
        }
    }
}

#[derive(Clone)]
pub struct Truth {
    pub yes: Phrase,
    /// How to say the opposite, if there is a short way.
    pub no: Option<Phrase>,
}

impl Truth {
    pub fn new(words: impl Into<Words>, loose: bool) -> Self {
        let words = words.into();
        Self {
            yes: Phrase { words, loose },
            no: None,
        }
    }
    pub fn or_no(mut self, words: impl Into<Words>) -> Self {
        self.no = Some(Phrase {
            words: words.into(),
            loose: self.yes.loose,
        });
        self
    }
    pub fn missing() -> Self {
        Self::new(GAP, false)
    }
    pub fn opposite(self) -> Self {
        let no = self.no.unwrap_or_else(|| Phrase {
            words: words!["it is not so that ", self.yes.tight()],
            loose: false,
        });
        Self {
            yes: no,
            no: Some(self.yes),
        }
    }

    /// Whether it holds for each of some places, or for at least one.
    pub fn over(&self, name: Option<usize>, among: &Many, all: bool) -> Self {
        let [yes, no] = if all {
            ["every ", "not every "]
        } else {
            ["at least one ", "no "]
        };
        let each = among.each(name);
        // "Every cell has a star" instead of "for every cell, the cell has a star".
        let short = name.filter(|_| !among.loose);
        let rest = |is: &Phrase| short.and_then(|name| is.words.after(name));
        if let Some(own) = rest(&self.yes) {
            // "No cell has a star" instead of "every cell has no star".
            let opposite = self.no.as_ref().filter(|_| all && own.is_no());
            let ([yes, no], own) = match opposite.and_then(rest) {
                Some(own) => (["no ", "at least one "], own),
                None => ([yes, no], own),
            };
            let say = |start: &str| words![start, &each, &own];
            return Self::new(say(yes), self.yes.loose).or_no(say(no));
        }
        let unsaid = self.yes.words.unsaid(name);
        let say = |start: &str| words![start, &each, ", ", &self.yes.words, &unsaid];
        let long = Self::new(words!["for ", say(yes)], true);
        if all {
            long
        } else {
            long.or_no(words!["for ", say(no)])
        }
    }
}

/// One place.
#[derive(Clone)]
pub struct One {
    pub is: Phrase,
    /// The word for such a place.
    pub noun: Noun,
    pub kind: Option<Kind>,
    /// If it only is a name, and not found by its place.
    pub name: Option<usize>,
    /// Whether it is a fixed word, such as `right`.
    pub fixed: bool,
}

impl One {
    pub fn new(words: impl Into<Words>, loose: bool, noun: Noun, kind: Option<Kind>) -> Self {
        Self {
            is: Phrase {
                words: words.into(),
                loose,
            },
            noun,
            kind,
            name: None,
            fixed: false,
        }
    }
    pub fn missing() -> Self {
        Self::new(GAP, false, Noun::missing(), None)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Noun {
    pub one: String,
    pub many: String,
}

impl Noun {
    /// Authors give names in the singular, in any language.
    pub fn of(word: &str) -> Self {
        Self {
            one: word.into(),
            many: plural(word),
        }
    }
    pub fn missing() -> Self {
        Self {
            one: GAP.into(),
            many: GAP.into(),
        }
    }
}

pub fn plural(word: &str) -> String {
    // `rows and columns` for `row or column`.
    if let Some((first, last)) = word.split_once(" or ")
        && let words = first.split(", ").chain([last])
        && words.clone().all(|word| !word.contains(' '))
    {
        let words: Vec<_> = words.map(plural).collect();
        let (last, first) = words.split_last().expect("there are at least two");
        return format!("{} and {last}", first.join(", "));
    }
    // `clues in a ring` for `clue in a ring`.
    let tails = [" (", " in ", " on ", " with ", " without ", " of "];
    if let Some(at) = tails.iter().filter_map(|tail| word.find(tail)).min() {
        let (thing, tail) = word.split_at(at);
        return plural(thing) + tail;
    }
    let ends = |ends: &[&str]| ends.iter().any(|end| word.ends_with(end));
    if let Some(start) = word.strip_suffix('y')
        && !ends(&["ay", "ey", "oy", "uy"])
        && !start.is_empty()
    {
        return format!("{start}ies");
    }
    let more = if ends(&["s", "x", "z", "ch", "sh"]) {
        "es"
    } else {
        "s"
    };
    format!("{word}{more}")
}

/// A list of places.
#[derive(Clone)]
pub struct Many {
    pub noun: Noun,
    pub kind: Option<Kind>,
    /// What tells them from others of the kind, such as ` next to cell A`.
    pub tail: Words,
    /// Whether that ends in a part of its own.
    pub loose: bool,
    /// The name that the tail uses for one of them.
    pub name: Option<usize>,
    /// If the list is a single place.
    pub only: Option<Words>,
}

impl Many {
    pub fn new(noun: Noun, kind: Option<Kind>) -> Self {
        Self {
            noun,
            kind,
            tail: Words::default(),
            loose: false,
            name: None,
            only: None,
        }
    }
    pub fn missing() -> Self {
        Self::new(Noun::missing(), None)
    }
    pub fn with_tail(mut self, tail: impl Into<Words>, loose: bool) -> Self {
        self.tail = tail.into();
        self.loose = loose;
        self
    }
    pub fn single(one: &One) -> Self {
        Self {
            only: Some(one.is.words.clone()),
            ..Self::new(one.noun.clone(), one.kind)
                .with_tail(words![" that is ", &one.is.words], one.is.loose)
        }
    }

    fn after(&self, noun: &str, name: Option<usize>) -> Words {
        words![noun, Words::new_name(name.or(self.name)), &self.tail]
    }
    /// `cell next to cell A`.
    pub fn each(&self, name: Option<usize>) -> Words {
        self.after(&self.noun.one, name)
    }
    /// `cells next to cell A`.
    pub fn bare(&self) -> Words {
        self.after(&self.noun.many, None)
    }
    /// One or the other, for any place in a sentence but the last.
    pub fn either(&self, many: bool) -> Words {
        let words = if many { self.bare() } else { self.each(None) };
        let loose = self.loose;
        Phrase { words, loose }.tight()
    }
    /// `the cells next to cell A`, or `all cells`.
    pub fn the(&self) -> Words {
        match &self.only {
            Some(words) => words.clone(),
            None if self.noun == Noun::missing() => self.bare(),
            None if self.tail.is_empty() => words!["all ", self.bare()],
            None => words!["the ", self.bare()],
        }
    }

    /// `any cell next to cell A`, before something else.
    pub fn any(&self) -> Words {
        let any = || words!["any ", self.each(None)];
        let words = self.only.clone().unwrap_or_else(any);
        let loose = self.loose;
        Phrase { words, loose }.tight()
    }
    /// For any place in a sentence but the last.
    pub fn tight(&self) -> Words {
        Phrase {
            words: self.the(),
            loose: self.loose,
        }
        .tight()
    }

    /// All places of this kind.
    pub fn anywhere(&self) -> Self {
        let noun = match self.kind {
            Some(Kind::Spot(spot)) => Noun::of(spot.word()),
            _ => self.noun.clone(),
        };
        Self::new(noun, self.kind)
    }
    /// Those that lie somewhere, such as ` before cell A`.
    pub fn that(self, lie: &Words) -> Self {
        let tail = if self.loose || self.only.is_some() {
            words![lie, ", out of ", self.the()]
        } else {
            words![&self.tail, lie]
        };
        let loose = self.loose;
        Self { only: None, ..self }.with_tail(tail, loose)
    }
    /// Those for which something holds.
    pub fn for_which(self, name: Option<usize>, holds: &Truth) -> Self {
        let rest = name.and_then(|name| holds.yes.words.after(name));
        let with = rest.and_then(|rest| {
            rest.instead(" has no ", " without ")
                .or_else(|| rest.instead(" has ", " with "))
        });
        let (tail, loose) = match with {
            Some(with) if !self.loose && self.only.is_none() && !holds.yes.loose => {
                (words![with, &self.tail], false)
            }
            _ if self.loose || self.only.is_some() => {
                let tail = words![" where ", holds.yes.tight(), ", out of ", self.the()];
                (tail, true)
            }
            _ => (words![&self.tail, " where ", &holds.yes.words], true),
        };
        let unsaid = holds.yes.words.unsaid(name);
        Self {
            name,
            only: None,
            ..self
        }
        .with_tail(words![tail, unsaid], loose)
    }
}

/// `a star` or `an arrow`.
pub fn with_article(word: &str) -> String {
    let article = if starts_with_vowel(word) { "an" } else { "a" };
    format!("{article} {word}")
}

/// The way it is spoken: `an unused`, but `a used` and `a unit`.
pub fn starts_with_vowel(word: &str) -> bool {
    let is_spoken = !word.starts_with("us") && !word.starts_with("uni");
    word.starts_with(['a', 'e', 'i', 'o', 'u']) && is_spoken
}

/// Whether there is something at a place.
pub fn has(at: &One, one: &str, none: &str) -> Truth {
    let at = at.is.tight();
    Truth::new(words![&at, " has ", one], false).or_no(words![&at, " has no ", none])
}
