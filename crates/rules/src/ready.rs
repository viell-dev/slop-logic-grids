//! Ready-made rules. Each is an ordinary rule with a name, a sentence and blanks to fill in. They
//! are data in `ready.json`, and nothing else in the engine knows any of them.
//!
//! In there, `{digit}` stands for what is filled in. New names begin with `$`, so that they don't
//! get in the way of those in a file.
use crate::form::{Report, Step, quote, step};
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
        };
        if let Some(ready) = ready {
            let each = ready.get("each");
            filled.each = each.map(|each| filled.fill(each, &["each".into()]));
            filled.must = filled.fill(&ready["must"], &["must".into()]);
        }
        Some(filled)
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
        let part = |(k, part)| self.fill(part, &step(path, k));
        list.iter().enumerate().map(part).collect()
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
    pub fn look_over(&self, report: &Report) {
        let name = &self.rule["use"];
        let Some(ready) = self.ready else {
            let path = ["use".into()];
            if name.is_null() {
                report.gap::<()>("the name of a ready-made rule", &path);
            } else {
                let text = format!("There is no ready-made rule called {}.", quote(Some(name)));
                report.fail::<()>(text, &path);
            }
            return;
        };
        let with = match self.rule.get("with") {
            None => return,
            Some(Value::Object(with)) => with,
            Some(_) => {
                let text = "'with' holds what is filled in, by the names of the blanks.";
                return report.fail(text, &["with".into()]).unwrap_or_default();
            }
        };
        let blanks = ready["blanks"].as_object();
        for (blank, given) in with {
            let path = ["with".into(), blank[..].into()];
            let known = blanks.is_some_and(|blanks| blanks.contains_key(blank));
            if !known {
                let all = blanks.into_iter().flat_map(Map::keys).cloned();
                let all: Vec<_> = all.collect();
                let text = format!(
                    "{} has no blank called '{blank}'. It has: {}.",
                    quote(Some(name)),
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
    }

    /// The way in the file to what the reader has found at `path` of the whole rule. If that is a
    /// blank, it also says what goes in there.
    pub fn way(&self, path: &[Step]) -> (Vec<Step>, Option<&'static str>) {
        let is_filled = |key: &str| path.first() == Some(&key.into());
        if !is_filled("each") && !is_filled("must") {
            return (path.to_vec(), None);
        }
        let mut blanks = self.blanks.iter();
        let inside = blanks.clone().find(|(at, _)| path.starts_with(at));
        // A piece complains about what is filled in right below it.
        let below = || blanks.find(|(at, _)| at.len() == path.len() + 1 && at.starts_with(path));
        let Some((at, blank)) = inside.or_else(below) else {
            return (vec!["use".into()], None);
        };
        let deeper = path.get(at.len()..).unwrap_or_default();
        let mut way = vec!["with".into(), (*blank).into()];
        way.extend(deeper.iter().cloned());
        let needs = self.blank(blank)["is"].as_str();
        (way, needs.filter(|_| deeper.is_empty()))
    }

    /// The parts of its sentence: some text, and the blank that follows it. `{many digit}` stands
    /// for the plural.
    pub fn says(&self) -> impl Iterator<Item = (&'static str, Option<&'static str>)> {
        let says = self.ready.and_then(|ready| ready["says"].as_str());
        let parts = says.unwrap_or("{}").split_inclusive('}');
        parts.map(|part| match part.split_once('{') {
            Some((text, blank)) => (text, Some(blank.trim_end_matches('}'))),
            None => (part, None),
        })
    }
}

fn is_one_of(choices: &Map<String, Value>, given: &Value) -> bool {
    given
        .as_str()
        .is_some_and(|given| choices.contains_key(given))
}
