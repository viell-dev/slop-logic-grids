//! Whether the rules that authors gave to their marks come first among the ready-made ones.
use super::puzzles::all;
use super::within;
use logic_grids_engine::rules::{About, Offer};
use serde_json::{Map, Value};

fn ready() -> Map<String, Value> {
    serde_json::from_str(include_str!("../../../rules/src/ready.json")).unwrap()
}
fn speaks_of(tree: &Value, name: &str) -> bool {
    match tree {
        Value::Array(list) => list.iter().any(|part| speaks_of(part, name)),
        other => *other == name,
    }
}
/// How often a mark is there, or how many items a set has.
fn count(things: &Value) -> usize {
    let list = things.as_array().map(Vec::len);
    list.or(things.as_object().map(Map::len)).unwrap_or(0)
}

/// A rule of a puzzle, and where it stands among those that are offered for the mark it is about.
struct Rank {
    what: String,
    /// The first one is 0.
    rank: Option<usize>,
}

/// Ranks the rules that are about marks which are there several times. A mark that is there only
/// once goes with many rules by chance.
fn ranks(puzzle: &str, file: &Value) -> Vec<Rank> {
    let ready = ready();
    let mut ranks = vec![];
    let marks = file["marks"].as_object().into_iter().flatten();
    let marks = marks.map(|(name, mark)| (name, count(&mark["at"])));
    let sets = file["sets"].as_object().into_iter().flatten();
    let sets = sets.map(|(name, items)| (name, count(items)));
    for (name, _) in marks.chain(sets).filter(|&(_, count)| count > 1) {
        let rules = file["rules"].as_array().unwrap().iter();
        let rules: Vec<_> = rules
            .filter(|rule| rule["claim"] != true)
            .filter_map(|rule| Some((rule["use"].as_str()?, rule["with"].as_object()?)))
            .filter(|(_, with)| with.values().any(|tree| speaks_of(tree, name)))
            .collect();
        let blanks = |rule: &str| ready[rule]["blanks"].as_object().unwrap();
        let is_ordered = |rule: &str| {
            let mut blanks = blanks(rule).values();
            blanks.any(|blank| blank["is"].as_str().unwrap().contains("in order"))
        };
        let about = About {
            name: Some(name),
            ordered: rules.iter().any(|(rule, _)| is_ordered(rule)),
        };
        let answer = file["answer"].to_string();
        let offers = Offer::weighed(&file.to_string(), about, &answer, &within(60)).unwrap();
        for (rule, with) in rules {
            let blanks = blanks(rule);
            let filled = |with: &Map<String, Value>| -> Vec<Value> {
                let value = |(name, blank): (&String, &Value)| {
                    with.get(name).unwrap_or(&blank["usual"]).clone()
                };
                blanks.iter().map(value).collect()
            };
            let is_same = |one: &Offer| one.name == rule && filled(&one.with) == filled(with);
            ranks.push(Rank {
                what: format!("'{rule}' for '{name}' in {puzzle}"),
                rank: offers.iter().position(is_same),
            });
        }
    }
    ranks
}

#[test]
fn the_rule_that_the_author_meant_is_among_the_first() {
    let files = ["", "examples", "mixed"].into_iter().flat_map(all);
    let files = files.filter(|(_, file)| !file["answer"].is_null());
    let ranks: Vec<_> = files
        .flat_map(|(puzzle, file)| ranks(&puzzle, &file))
        .collect();
    assert!(ranks.len() > 20, "only {} rules", ranks.len());
    let late = |first: usize| -> Vec<_> {
        let is_late = |one: &&Rank| one.rank.is_none_or(|rank| rank >= first);
        ranks.iter().filter(is_late).map(|one| &one.what).collect()
    };
    let none: Vec<&String> = vec![];
    assert_eq!(late(3), none, "of {}", ranks.len());
    // Three in four are even the very first.
    assert!(late(1).len() * 4 <= ranks.len(), "{:?}", late(1));
}
