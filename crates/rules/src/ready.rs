//! Ready-made rules. Each is an ordinary rule with a name, a sentence and blanks to fill in. They
//! are data in `ready.json`, and nothing else in the engine knows any of them.
//!
//! In there, `{digit}` stands for what is filled in. New names begin with `$`, so that they don't
//! get in the way of those in a file.
//!
//! A piece can end with words for an answer that breaks the rule right there: `{"fails": "…"}` if it
//! should hold, and `{"holds": "…"}` if it shouldn't. They can speak about the two numbers that it
//! compares, as `{left}` and `{right}`, `{left times}` or `{are left}`, and about the `{value}` that
//! repeats.
use crate::form::{Report, Step, missing, quote, step};
use serde_json::{Map, Value};
use std::sync::LazyLock;

/// What a blank is that takes any number.
pub const A_NUMBER: &str = "a number";

static ALL: LazyLock<Map<String, Value>> = LazyLock::new(|| {
    let text = include_str!("ready.json");
    serde_json::from_str(text).expect("the ready-made rules are JSON")
});

/// Something to fill in.
#[derive(Clone, Copy)]
pub struct Blank {
    pub name: &'static str,
    /// What goes in there, for an author.
    pub is: &'static str,
    pub usual: Option<&'static Value>,
    /// What stands for each of the choices in the rule, if there are only some.
    pub choices: Option<&'static Map<String, Value>>,
    /// For a number that an answer won't tell: whether it is most likely the `lowest` or the
    /// `highest` one that the player can enter.
    pub guess: Option<&'static str>,
    /// The lowest number that says something, for one that an answer can tell.
    pub from: i64,
}

/// Every ready-made rule, with its blanks.
pub fn all() -> impl Iterator<Item = (&'static str, Vec<Blank>)> {
    ALL.iter().map(|(name, ready)| {
        let blanks = ready["blanks"].as_object();
        let blanks = blanks.into_iter().flatten().map(|(name, blank)| Blank {
            name,
            is: blank["is"].as_str().unwrap_or_default(),
            usual: blank.get("usual"),
            choices: blank["choices"].as_object(),
            guess: blank["guess"].as_str(),
            from: blank["from"].as_i64().unwrap_or(0),
        });
        (&name[..], blanks.collect())
    })
}

/// A ready-made rule as a file uses it, with its blanks filled in.
pub struct Filled<'a> {
    rule: &'a Value,
    ready: Option<&'static Value>,
    pub each: Option<Value>,
    pub must: Value,
    /// Where blanks were filled in, and which ones.
    blanks: Vec<(Vec<Step>, &'static str)>,
    /// The words for an answer that breaks it at a piece.
    words: Vec<(Vec<Step>, &'static Value)>,
}

impl<'a> Filled<'a> {
    /// Gives nothing if this rule doesn't use a ready-made one.
    pub fn read(rule: &'a Value) -> Option<Self> {
        let name = rule.get("use")?;
        let ready = name.as_str().and_then(|name| ALL.get(name));
        let mut filled = Self {
            rule,
            ready,
            each: None,
            must: Value::Null,
            blanks: vec![],
            words: vec![],
        };
        if let Some(ready) = ready {
            let each = ready.get("each");
            filled.each = each.map(|each| filled.fill(each, &["each".into()]));
            filled.must = filled.fill(&ready["must"], &["must".into()]);
        }
        Some(filled)
    }

    /// The same rule without the help of a ready-made one.
    pub fn in_own_words(self) -> Value {
        let mut rule = self.rule.as_object().cloned().unwrap_or_default();
        rule.retain(|key, _| key != "use" && key != "with");
        rule.extend(self.each.map(|each| ("each".into(), each)));
        rule.insert("must".into(), self.must);
        rule.into()
    }

    fn fill(&mut self, tree: &'static Value, path: &[Step]) -> Value {
        if let Some(blank) = tree.as_str().and_then(|name| name.strip_prefix('{')) {
            let blank = blank.trim_end_matches('}');
            self.blanks.push((path.to_vec(), blank));
            let given = self.given(blank);
            let choice = self.choices(blank).zip(given.as_str());
            return choice
                .map_or(given, |(choices, choice)| &choices[choice])
                .clone();
        }
        let Value::Array(list) = tree else {
            return tree.clone();
        };
        let (words, parts): (Vec<_>, Vec<_>) = list.iter().partition(|part| part.is_object());
        self.words
            .extend(words.into_iter().map(|words| (path.to_vec(), words)));
        let part = |(k, part)| self.fill(part, &step(path, k));
        parts.into_iter().enumerate().map(part).collect()
    }
    /// The words for an answer that breaks it at this piece, in the parts of [`Self::says`].
    pub fn told(&self, path: &[Step], wanted: bool) -> Option<impl Iterator<Item = Said> + use<>> {
        let (_, words) = self.words.iter().find(|(at, _)| at == path)?;
        let text = words[if wanted { "fails" } else { "holds" }].as_str()?;
        Some(in_parts(text))
    }

    pub fn name(&self) -> String {
        quote(Some(&self.rule["use"]))
    }
    fn blank(&self, blank: &str) -> &'static Value {
        self.ready
            .map_or(&Value::Null, |ready| &ready["blanks"][blank])
    }
    pub fn choices(&self, blank: &str) -> Option<&'static Map<String, Value>> {
        self.blank(blank)["choices"].as_object()
    }
    /// Whether any number can go in there.
    pub fn takes_number(&self, blank: &str) -> bool {
        self.blank(blank)["is"] == A_NUMBER
    }
    /// What the file says for a blank, or what is usual there. Nothing else than the choices counts
    /// where there are some.
    pub fn given(&self, blank: &str) -> &Value {
        let given = self.rule["with"].get(blank);
        let given = given.unwrap_or(&self.blank(blank)["usual"]);
        match self.choices(blank) {
            Some(choices) if !is_one_of(choices, given) => &Value::Null,
            _ => given,
        }
    }

    /// Complains about everything that has nothing to do with the pieces.
    pub fn look_over(&self, grid: &str, report: &Report) {
        let Some(ready) = self.ready else {
            let path = ["use".into()];
            if self.rule["use"].is_null() {
                report.gap::<()>("the name of a ready-made rule", &path);
            } else {
                let text = format!("There is no ready-made rule called {}.", self.name());
                report.fail::<()>(text, &path);
            }
            return;
        };
        if let Some(only) = ready["grid"].as_str().filter(|&only| only != grid) {
            let text = format!("{} is only for a grid of {only}s.", self.name());
            return report.fail(text, &["use".into()]).unwrap_or_default();
        }
        let with = self.rule.get("with");
        if with.is_some_and(|with| !with.is_object()) {
            let text = "'with' holds what is filled in, by the names of the blanks.";
            report.fail::<()>(text, &["with".into()]);
        }
        let way = |blank: &str| ["with".into(), blank.into()];
        for (blank, given) in with.and_then(Value::as_object).into_iter().flatten() {
            let path = way(blank);
            if self.blank(blank).is_null() {
                let all = ready["blanks"].as_object().into_iter().flat_map(Map::keys);
                let all: Vec<_> = all.cloned().collect();
                let text = format!(
                    "{} has no blank called '{blank}'. It has: {}.",
                    self.name(),
                    all.join(", ")
                );
                report.fail::<()>(text, &path);
            } else if let Some(choices) = self.choices(blank)
                && !given.is_null()
                && !is_one_of(choices, given)
            {
                let all: Vec<_> = choices.keys().cloned().collect();
                let text = format!(
                    "{} is not a choice here. There are: {}.",
                    quote(Some(given)),
                    all.join(", ")
                );
                report.fail::<()>(text, &path);
            }
        }
        for blank in self.missing() {
            let needs = self.blank(blank)["is"].as_str().unwrap_or_default();
            report.gap::<()>(needs, &way(blank));
        }
    }

    /// The blanks that nothing is in.
    fn missing(&self) -> impl Iterator<Item = &'static str> {
        let blanks = self.ready.and_then(|ready| ready["blanks"].as_object());
        let names = blanks.into_iter().flat_map(Map::keys);
        names
            .map(|name| &name[..])
            .filter(|name| self.given(name).is_null())
    }

    /// Turns a problem at `path` of the whole rule into one with the file, which only shows the
    /// blanks. Nothing if the reader just stumbles over a blank that is missing elsewhere.
    pub fn tell(&self, text: String, path: &[Step], gap: bool) -> Option<(Vec<Step>, String)> {
        let is_filled = |key: &str| path.first() == Some(&key.into());
        if !is_filled("each") && !is_filled("must") {
            return Some((path.to_vec(), text));
        }
        let mut blanks = self.blanks.iter();
        let inside = blanks.clone().find(|(at, _)| path.starts_with(at));
        // A piece complains about what is filled in right below it.
        let below = || blanks.find(|(at, _)| at.len() == path.len() + 1 && at.starts_with(path));
        let Some((at, blank)) = inside.or_else(below) else {
            let is_whole = self.missing().next().is_none();
            let text = format!("{text} {} needs that.", self.name());
            return is_whole.then(|| (vec!["use".into()], text));
        };
        let deeper = path.get(at.len()..).unwrap_or_default();
        let mut way = vec!["with".into(), (*blank).into()];
        way.extend(deeper.iter().cloned());
        let needs = self.blank(blank)["is"].as_str();
        let text = match needs.filter(|_| deeper.is_empty()) {
            Some(needs) if gap => missing(needs),
            Some(needs) => format!("{text} Needed here is {needs}."),
            None => text,
        };
        Some((way, text))
    }

    /// The parts of its sentence: some text, and the blank that follows it. `{many digit}` stands
    /// for the plural.
    pub fn says(&self) -> impl Iterator<Item = Said> {
        let says = self.ready.and_then(|ready| ready["says"].as_str());
        in_parts(says.unwrap_or("{}"))
    }
}

/// Some text, and the blank that follows it.
type Said = (&'static str, Option<&'static str>);
fn in_parts(text: &'static str) -> impl Iterator<Item = Said> {
    let parts = text.split_inclusive('}');
    parts.map(|part| match part.split_once('{') {
        Some((text, blank)) => (text, Some(blank.trim_end_matches('}'))),
        None => (part, None),
    })
}

fn is_one_of(choices: &Map<String, Value>, given: &Value) -> bool {
    given
        .as_str()
        .is_some_and(|given| choices.contains_key(given))
}
