//! Rules as blocks, and what fits into their gaps.
use super::puzzles::all;
use logic_grids_engine::json;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::thread;

/// Somebody who has a rule in mind, and builds it only from what is offered.
struct Author {
    file: Value,
    rule: usize,
    /// What the names in the rule in mind are called here.
    names: HashMap<String, Value>,
}

fn at<'a>(rule: &'a Value, path: &[Value]) -> &'a Value {
    path.iter().fold(rule, |tree, step| match step {
        Value::String(name) => &tree[&name[..]],
        step => &tree[usize::try_from(step.as_u64().unwrap()).unwrap()],
    })
}
fn step(path: &[Value], next: usize) -> Vec<Value> {
    [path, &[json!(next)]].concat()
}

impl Author {
    fn rule(&mut self) -> &mut Value {
        &mut self.file["rules"][self.rule]
    }
    fn put(&mut self, path: &[Value], with: Value) {
        let mut tree = self.rule();
        for step in path {
            tree = match step {
                Value::String(name) => &mut tree[&name[..]],
                step => {
                    let k = usize::try_from(step.as_u64().unwrap()).unwrap();
                    let list = tree.as_array_mut().unwrap();
                    list.resize(list.len().max(k + 1), Value::Null);
                    &mut list[k]
                }
            };
        }
        *tree = with;
    }
    fn fills(&self, path: &[Value]) -> Value {
        let question = json!({ "rule": self.rule, "path": path });
        json::fill(&self.file.to_string(), &question.to_string())
    }
    /// What a word on a block can be exchanged for.
    fn choices(&self, path: &[Value]) -> Vec<Value> {
        fn find(part: &Value, path: &Value) -> Option<Vec<Value>> {
            if part["path"] == *path && part["choices"].is_array() {
                let choices = part["choices"].as_array().unwrap();
                return Some(choices.iter().map(|one| one["with"].clone()).collect());
            }
            let parts = part["parts"].as_array().into_iter().flatten();
            parts.into_iter().find_map(|part| find(part, path))
        }
        let question = json!({ "rule": self.rule }).to_string();
        let built = json::build(&self.file.to_string(), &question);
        let root = json!({ "parts": built["blocks"] });
        find(&root, &json!(path)).unwrap_or_default()
    }

    /// Builds what stands at a path of the rule in mind.
    fn build(&mut self, path: &[Value], mind: &Value) {
        let mind = match mind {
            Value::String(name) => &self.names[name].clone(),
            other => other,
        };
        if at(self.rule(), path) == mind {
            return;
        }
        self.put(path, Value::Null);
        let told = self.fills(path);
        let fits = told["fits"].as_array().unwrap_or_else(|| panic!("{told}"));
        let context = |what: &str| {
            let texts: Vec<_> = fits.iter().map(|fit| &fit["text"]).collect();
            let rule = &self.file["rules"][self.rule];
            format!("{what}: {mind}\nat {path:?} of {rule}\nThere are {texts:#?}")
        };
        match mind {
            Value::Number(_) => {
                let is_there =
                    told["number"] == true || fits.iter().any(|fit| fit["with"] == *mind);
                assert!(is_there, "{}", context("no number"));
                self.put(path, mind.clone());
            }
            Value::Bool(_) => self.put(path, mind.clone()),
            Value::String(_) => {
                assert!(
                    fits.iter().any(|fit| fit["with"] == *mind),
                    "{}",
                    context("no name")
                );
                self.put(path, mind.clone());
            }
            Value::Array(parts) => {
                let compares = ["!=", "<", "<=", ">", ">="];
                let is_one = |name: &Value| compares.iter().any(|one| name == one);
                let is_same = |fit: &&Value| {
                    let fit = &fit["with"];
                    let name = if is_one(&parts[0]) {
                        &json!("=")
                    } else {
                        &parts[0]
                    };
                    // What is chosen has to be the same. It is a word that isn't a name in the rule.
                    let is_chosen = |k: usize| {
                        parts[k].is_string() && !self.names.contains_key(parts[k].as_str().unwrap())
                    };
                    fit[0] == *name
                        && (1..parts.len()).all(|k| {
                            !is_chosen(k)
                                || fit[k].is_null()
                                || fit[k] == parts[k]
                                || fit[k].as_str().is_some_and(|name| name.starts_with('$'))
                        })
                };
                // A few words that stand for several pieces are no help here.
                let same = fits.iter().filter(is_same);
                let fit = same.min_by_key(|fit| fit["with"].to_string().len());
                let fit = fit.unwrap_or_else(|| panic!("{}", context("not there")));
                let with = fit["with"].clone();
                self.put(path, with.clone());
                self.parts(path, parts, &with);
            }
            _ => panic!("{mind} is no part of a rule"),
        }
    }

    fn parts(&mut self, path: &[Value], mind: &[Value], with: &Value) {
        let around = self.names.clone();
        // A piece that gives names to places takes those right behind the names, and they come first.
        let gives = match mind[0].as_str().unwrap() {
            "reach" | "steps" => 2,
            "where" | "while" | "count" | "sum" | "product" | "least" | "most" | "different"
            | "digits" | "all" | "some" | "distinct" | "connected" => 1,
            _ => 0,
        };
        for k in 1..=gives {
            let name = mind[k].as_str().unwrap();
            self.names.insert(name.into(), with[k].clone());
        }
        let mut ks: Vec<_> = (gives + 1..mind.len()).collect();
        if mind[0] == "steps" {
            ks.swap(1, 2);
        }
        for k in ks {
            let own = step(path, k);
            match &mind[k] {
                Value::String(word) if !self.names.contains_key(word) => {
                    if with[k] != mind[k] {
                        self.exchange(&own, &mind[k]);
                    }
                }
                part => self.build(&own, part),
            }
        }
        if with[0] != mind[0] {
            self.exchange(&step(path, 0), &mind[0]);
        }
        self.names = around;
    }
    fn exchange(&mut self, path: &[Value], word: &Value) {
        let choices = self.choices(path);
        let rule = &self.file["rules"][self.rule];
        assert!(
            choices.contains(word),
            "{word} is not in {choices:?} for {rule}"
        );
        self.put(path, word.clone());
    }
}

/// Empties a rule and builds it again. A ready-made one is taken apart first.
fn build_again(file: &Value, rule: usize) {
    let question = json!({ "rule": rule }).to_string();
    let mind = json::build(&file.to_string(), &question)["rule"].clone();
    let mut empty = mind.clone();
    empty["must"] = Value::Null;
    empty.as_object_mut().unwrap().remove("each");
    let mut author = Author {
        file: file.clone(),
        rule,
        names: HashMap::new(),
    };
    *author.rule() = empty;
    if let Some(each) = mind.get("each") {
        let path = [json!("each")];
        let told = author.fills(&path);
        let new = &told["fits"][0]["with"][0];
        author
            .names
            .insert(each[0].as_str().unwrap().into(), new.clone());
        author.put(&path, json!([new, null]));
        author.build(&[json!("each"), json!(1)], &each[1]);
    }
    author.build(&[json!("must")], &mind["must"]);
    let said = |file: &Value| json::say(&file.to_string())["rules"][rule].clone();
    let mut meant = file.clone();
    meant["rules"][rule] = mind;
    assert_eq!(said(&author.file), said(&meant));
    let told = json::read(&author.file.to_string());
    assert_eq!(told["problems"], json!([]));
}

fn build_all_again(folder: &str) {
    thread::scope(|scope| {
        for (name, file) in all(folder) {
            scope.spawn(move || {
                for rule in 0..file["rules"].as_array().unwrap().len() {
                    println!("{name}, rule {rule}");
                    build_again(&file, rule);
                }
            });
        }
    });
}

#[test]
fn every_rule_of_the_examples_can_be_built_from_what_fits() {
    build_all_again("examples");
}
#[test]
fn every_rule_of_the_mixed_puzzles_can_be_built_from_what_fits() {
    build_all_again("mixed");
}
