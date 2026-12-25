//! Says what is wrong where an answer breaks a rule.
use super::{Rule, Teller, Words, capital, sentence};
use crate::check::{Broken, What};
use crate::form::{Draft, Place, Puzzle, Step, read_text};
use crate::pieces::Piece;
use crate::ready::Filled;
use crate::walk::{Fault, Reads, Seen, Walker};
use crate::watch::Watch;
use serde_json::Value;

/// Why an answer breaks a rule at some place.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reason {
    pub text: String,
    /// Where it shows, such as the two cells that have the same number. The place that the rule is
    /// about isn't among them.
    pub places: Vec<Place>,
}

/// Tells why an answer breaks each of these rules, for its first places, and at most for so many. Of
/// a rule about the whole puzzle there is one reason. There is none where nothing can be told
/// that the author can't see already. `file` is the text that the puzzle was read from.
#[must_use]
pub fn reasons(
    (file, puzzle): (&str, &Puzzle),
    draft: &Draft,
    broken: &[Broken],
    most: usize,
    stop: &dyn Fn() -> bool,
) -> Vec<Vec<Option<Reason>>> {
    let file = read_text(file).unwrap_or_default();
    let rules = file.get("rules").and_then(Value::as_array);
    let rules: Vec<_> = rules.into_iter().flatten().map(Rule::read).collect();
    let watch = Watch::new(stop);
    let reads = Reads::draft(draft, &watch);
    let walker = Walker::new(puzzle, &reads);
    let why = |rule: usize, place: Option<Place>| {
        let Fault { path, seen, places } = walker.fault_of(&puzzle.rules()[rule], place).ok()?;
        let text = Teller::new(puzzle, &rules).why(&rules[rule], &path, &seen)?;
        Some(Reason { text, places })
    };
    let each = broken.iter().map(|Broken { what, places }| match *what {
        What::Rule(rule) if places.is_empty() => vec![why(rule, None)],
        What::Rule(rule) => {
            let first = places.iter().take(most);
            first.map(|&place| why(rule, Some(place))).collect()
        }
        What::Layer(_) | What::Areas(_) => vec![],
    });
    each.collect()
}

impl<'a> Teller<'a> {
    fn why(&self, rule: &'a Rule, path: &[(usize, bool)], seen: &Seen) -> Option<String> {
        let (each, mut scope) = self.each(rule);
        let mut tree = rule.must();
        // Every part gets its names, in the same order as in the whole sentence.
        self.tree(tree, &scope, 1);
        for &(k, _) in path {
            let list = tree.as_array()?;
            let piece = Piece::called(list.first()?.as_str()?)?;
            scope = self.parts(piece, list, &scope, 1).1.clone();
            tree = &list[k + 1];
        }
        let list = tree.as_array()?;
        let piece = Piece::called(list.first()?.as_str()?)?;
        let (parts, _) = &*self.parts(piece, list, &scope, 1);
        if let Some(filled) = &rule.filled {
            let symbols = (0..parts.count()).find_map(|k| parts.number(k).symbols);
            let show = |number: i64| {
                let symbol = symbols.and_then(|layer| parts.symbol(layer, number));
                symbol.map_or_else(|| number.to_string(), Into::into)
            };
            return self.ready_why(filled, path, seen, show);
        }
        if path.is_empty() && *seen == Seen::Nothing {
            // That would only turn the whole rule into its opposite.
            return None;
        }
        let wanted = path.last().is_none_or(|&(_, wanted)| wanted);
        let words: Words = piece.tell(parts, seen, wanted)?;
        Some(self.in_letters(rule, each.map(|(name, _)| name), &words))
    }

    /// The words of a ready-made rule for the innermost piece around the fault that has some.
    fn ready_why(
        &self,
        filled: &'a Filled,
        path: &[(usize, bool)],
        seen: &Seen,
        show: impl Fn(i64) -> String,
    ) -> Option<String> {
        let said = |depth: usize| {
            let steps = path[..depth].iter().map(|&(k, _)| Step::At(k + 1));
            let at: Vec<_> = std::iter::once("must".into()).chain(steps).collect();
            let wanted = depth == 0 || path[depth - 1].1;
            let number = |blank: &str| match (blank, seen) {
                // They belong to the innermost piece.
                _ if depth < path.len() => None,
                ("left", Seen::Numbers { are, .. }) => are[0],
                ("right", Seen::Numbers { are, .. }) => are[1],
                ("value", &Seen::Repeated(value)) => Some(value),
                _ => None,
            };
            let part = |(text, blank): (&str, Option<&str>)| {
                let blank = match blank {
                    None => String::new(),
                    Some(blank @ ("left" | "right" | "value")) => show(number(blank)?),
                    Some(blank @ ("left times" | "right times")) => {
                        match number(&blank[..blank.len() - 6])? {
                            1 => "once".into(),
                            2 => "twice".into(),
                            count => format!("{count} times"),
                        }
                    }
                    Some(blank @ ("are left" | "are right")) => match number(&blank[4..])? {
                        1 => "is 1".into(),
                        count => format!("are {count}"),
                    },
                    Some(blank) => {
                        let one = blank.strip_prefix("many ");
                        let given = filled.given(one.unwrap_or(blank));
                        self.finish(&self.filled(given, one.is_some()))
                    }
                };
                Some(format!("{text}{blank}"))
            };
            filled.told(&at, wanted)?.map(part).collect()
        };
        let said: String = (0..=path.len()).rev().find_map(said)?;
        Some(sentence(&capital(&said)))
    }
}
