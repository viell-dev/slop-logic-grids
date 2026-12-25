//! Pieces that give a yes or no.
use super::Meaning;
use super::numbers::{WITH_VALUES, over, read_where};
use super::touching::{TOUCH, fits, touching};
use crate::form::{Given, Gives, Kind, Named, Place, Slot, Sort, Thing, missing_part, wrong};
use crate::say::{
    Frame, Many, Number, Parts, Phrase, Said, Truth, Words as SayWords, has, with_article, words,
};
use crate::walk::{
    Ask, Comparison, Fault, Mode, Read, Result, Seen, Value, ValueOf, Way, WebLink, bind,
};
use std::collections::HashMap;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Compare(pub Comparison);
impl Meaning for Compare {
    const TAKES: &'static [Slot] = &[Slot::VALUE, Slot::VALUE];
    fn name(self) -> &'static str {
        match self.0 {
            Comparison::Equal => "=",
            Comparison::Unequal => "!=",
            Comparison::Less => "<",
            Comparison::AtMost => "<=",
            Comparison::More => ">",
            Comparison::AtLeast => ">=",
        }
    }
    fn say(self, of: &Parts) -> Said {
        if of.is_truth(0) && of.is_truth(1) {
            let [one, other] = [0, 1].map(|k| of.truth(k).yes.tight());
            let same = words![&one, " exactly when ", &other];
            let words = match self.0 {
                Comparison::Equal => Some(same),
                Comparison::Unequal => {
                    Some(words!["either ", one, " or ", other, ", but not both"])
                }
                _ => None,
            };
            if let Some(words) = words {
                return Said::Truth(Truth::new(words, true));
            }
        }
        let [mut one, mut other] = [0, 1].map(|k| {
            let (number, beside) = (of.number(k), of.number(1 - k));
            let symbol = beside.symbols.zip(number.fixed);
            match symbol.and_then(|(layer, number)| of.symbol(layer, number)) {
                Some(symbol) => Number {
                    is: Number::new(symbol, false).is,
                    ..number
                },
                None => number,
            }
        });
        let mut how = self.0;
        // "The digit is more than 3" instead of "3 is less than the digit". Whatever ends in a part
        // of its own comes last as well.
        let ends_openly = |one: &Number, other: &Number| one.is.loose && !other.is.loose;
        if other.fixed.is_none() && (one.fixed.is_some() || ends_openly(&one, &other)) {
            std::mem::swap(&mut one, &mut other);
            how = how.swapped();
        }
        let say = |how| match (&one.count, other.fixed) {
            (Some(among), Some(count)) => there_are(among, how, count),
            (_, Some(_)) if how == Comparison::Equal && one.is.loose => {
                words![&other.is.words, " is ", &one.is.words]
            }
            _ => words![
                one.is.tight(),
                is(how, other.fixed.is_some()),
                &other.is.words
            ],
        };
        let truth = Truth::new(say(how), one.is.loose || other.is.loose);
        Said::Truth(if one.sure && other.sure {
            truth.or_no(say(how.opposite()))
        } else {
            truth
        })
    }
    fn tell(self, of: &Parts, seen: &Seen, wanted: bool) -> Option<SayWords> {
        let how = if wanted { self.0 } else { self.0.opposite() };
        match *seen {
            Seen::Nothing | Seen::Repeated(_) => None,
            Seen::Truths(hold) => {
                let phrase = |k: usize| {
                    let truth = of.truth(k);
                    let phrase = if hold[k] { Some(truth.yes) } else { truth.no };
                    phrase.map(|phrase| phrase.tight())
                };
                let (first, link) = if how == Comparison::Equal {
                    (usize::from(hold[1]), ", but ")
                } else {
                    (0, ", and ")
                };
                Some(words![phrase(first)?, link, phrase(1 - first)?])
            }
            Seen::Numbers { are, open } => {
                let sides = [0, 1].map(|k| of.number(k));
                let symbols = sides.iter().find_map(|side| side.symbols);
                let show = |number: i64| {
                    let symbol = symbols.and_then(|layer| of.symbol(layer, number));
                    symbol.map_or_else(|| number.to_string(), Into::into)
                };
                if let Some(k) = (0..2).find(|&k| are[k].is_none()) {
                    return Some(words![sides[k].is.tight(), " is missing"]);
                }
                let are = are.map(|number| number.map_or_default(show));
                if open == [true; 2] {
                    let [one, other] = sides.map(|side| side.is.tight());
                    return Some(if are[0] == are[1] {
                        words![one, " and ", other, " are both ", &are[0][..]]
                    } else {
                        words![
                            one,
                            " is ",
                            &are[0][..],
                            ", and ",
                            other,
                            " is ",
                            &are[1][..]
                        ]
                    });
                }
                // What the answer can change is told, and then what it should be.
                let (k, how) = if open[1] {
                    (1, how.swapped())
                } else {
                    (0, how)
                };
                let instead = match how {
                    Comparison::Unequal => String::new(),
                    Comparison::Equal => format!(" instead of {}", are[1 - k]),
                    _ => format!(" instead of{}{}", more_or_less(how), are[1 - k]),
                };
                Some(match &sides[k].count {
                    Some(among) if are[k] == "1" && instead.is_empty() => {
                        words!["there is 1 ", among.each(None)]
                    }
                    Some(among) => {
                        let there = if are[k] == "1" {
                            "there is "
                        } else {
                            "there are "
                        };
                        words![there, &are[k][..], instead, " ", among.bare()]
                    }
                    None => words![sides[k].is.tight(), " is ", &are[k][..], instead],
                })
            }
        }
    }
    fn block(self, of: &Parts) -> Frame {
        let word = match self.0 {
            Comparison::Equal if of.is_truth(0) && of.is_truth(1) => "exactly when",
            Comparison::Unequal if of.is_truth(0) && of.is_truth(1) => "is the opposite of",
            Comparison::Equal => "is",
            Comparison::Unequal => "is not",
            Comparison::Less => "is less than",
            Comparison::AtMost => "is at most",
            Comparison::More => "is more than",
            Comparison::AtLeast => "is at least",
        };
        format!("{{0}} {{={word}}} {{1}}").into()
    }
    fn help(self) -> &'static str {
        match self.0 {
            Comparison::Equal => {
                "Compares two numbers. The word in between can also say more, less or not. Between two conditions it says that one holds exactly when the other does."
            }
            _ => "",
        }
    }
    fn gives(self, given: &Given) -> Gives {
        let truths = [0, 1].iter().all(|&k| given.sort(k) == Some(Sort::Truth));
        if truths && !matches!(self.0, Comparison::Equal | Comparison::Unequal) {
            return wrong(
                "A yes or no is neither more nor less than another. Compare them with = or !=.",
            );
        }
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { mode, node, .. } = ask;
        if (0..2).all(|k| node.tree(k).sort == Sort::Truth) {
            let left = ask.truth(0, Way::Asked)?;
            let same = mode.same(left, ask.truth(1, Way::Asked)?)?;
            return Ok(Value::Truth(if self.0 == Comparison::Equal {
                same
            } else {
                mode.not(same)
            }));
        }
        let left = ask.number(0)?;
        Ok(Value::Truth(mode.compare(
            self.0,
            &left,
            &ask.number(1)?,
        )?))
    }
    fn fault<M: Mode>(self, ask: &Ask<M>, wanted: bool) -> Result<Fault> {
        let &Ask { mode, node, .. } = ask;
        let seen = if (0..2).all(|k| node.tree(k).sort == Sort::Truth) {
            let holds = |k| ask.truth(k, Way::Asked).map(|is| mode.known(&is));
            let holds = [holds(0)?, holds(1)?];
            // What the answer can't change is right, so the other one should be like that.
            let settled = (0..2).find(|&k| !node.tree(k).open);
            if let Some((k, is)) = settled.and_then(|k| Some((k, holds[k]?))) {
                let alike = wanted == (self.0 == Comparison::Equal);
                return ask.fault(1 - k, is == alike);
            }
            match holds {
                [Some(left), Some(right)] => Seen::Truths([left, right]),
                _ => Seen::Nothing,
            }
        } else {
            let number = |k| ask.number(k).map(|is| mode.printed(&is));
            Seen::Numbers {
                are: [number(0)?, number(1)?],
                open: [0, 1].map(|k| node.tree(k).open),
            }
        };
        Ok(Fault::here(seen, vec![]))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Join {
    And,
    Or,
}
impl Meaning for Join {
    const TAKES: &'static [Slot] = &[Slot::TRUTH, Slot::TRUTH.many()];
    fn name(self) -> &'static str {
        match self {
            Self::And => "and",
            Self::Or => "or",
        }
    }
    fn say(self, of: &Parts) -> Said {
        let [link, opposite] = match self {
            Self::And => [", and ", ", or "],
            Self::Or => [", or ", ", and "],
        };
        let all: Vec<_> = (0..of.count()).map(|k| of.truth(k)).collect();
        let [one] = &all[..] else {
            let join = |link: &str, all: Vec<&Phrase>| {
                let mut words = all[0].tight();
                for one in &all[1..] {
                    words.add(link);
                    words.add(one.tight());
                }
                words
            };
            let truth = Truth::new(join(link, all.iter().map(|one| &one.yes).collect()), true);
            // "Neither of them" is "not the one, and not the other".
            let no: Option<Vec<_>> = all.iter().map(|one| one.no.as_ref()).collect();
            return Said::Truth(match no {
                Some(no) => truth.or_no(join(opposite, no)),
                None => truth,
            });
        };
        Said::Truth(one.clone())
    }
    fn block(self, of: &Parts) -> Frame {
        let word = match self {
            Self::And => "and",
            Self::Or => "or",
        };
        let more = (2..of.count()).map(|k| format!(" {word} {{{k}}}"));
        let more = more.collect::<String>();
        format!("{{0}} {{={word}}} {{1}}{more}[ {{+}}]").into()
    }
    fn help(self) -> &'static str {
        match self {
            Self::And => "Holds when all of its parts do.",
            Self::Or => "Holds when at least one of its parts does.",
        }
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { mode, way, .. } = ask;
        let mut list = vec![];
        for k in 0..ask.node.parts().len() {
            let part = ask.truth(k, way)?;
            // What settles it ends it at once, and nothing is asked of the parts behind.
            if mode.known(&part) == Some(self == Self::Or) {
                return Ok(Value::Truth(part));
            }
            list.push(part);
        }
        Ok(Value::Truth(match self {
            Self::And => mode.and(&list)?,
            Self::Or => mode.or(&list)?,
        }))
    }
    fn fault<M: Mode>(self, ask: &Ask<M>, wanted: bool) -> Result<Fault> {
        let count = ask.node.parts().len();
        // One part is enough to spoil it.
        if count == 1 || wanted == (self == Self::And) {
            for k in 0..count {
                if ask.mode.known(&ask.truth(k, Way::Asked)?) == Some(!wanted) {
                    return ask.fault(k, wanted);
                }
            }
            return Ok(Fault::here(Seen::Nothing, vec![]));
        }
        // It takes all of them, so none is to blame alone.
        let mut places = vec![];
        for k in 0..count {
            places.extend(ask.fault(k, wanted)?.places);
        }
        Ok(Fault::here(Seen::Nothing, places))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Not;
impl Meaning for Not {
    const TAKES: &'static [Slot] = &[Slot::TRUTH];
    fn name(self) -> &'static str {
        "not"
    }
    fn say(self, of: &Parts) -> Said {
        Said::Truth(of.truth(0).opposite())
    }
    fn block(self, _: &Parts) -> Frame {
        "it is not so that {0}".into()
    }
    fn help(self) -> &'static str {
        "Holds when something doesn't."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { mode, way, .. } = ask;
        let truth = ask.truth(0, way.opposite())?;
        Ok(Value::Truth(mode.not(truth)))
    }
    fn fault<M: Mode>(self, ask: &Ask<M>, wanted: bool) -> Result<Fault> {
        ask.fault(0, !wanted)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct If;
impl Meaning for If {
    const TAKES: &'static [Slot] = &[Slot::TRUTH, Slot::TRUTH];
    fn name(self) -> &'static str {
        "if"
    }
    fn say(self, of: &Parts) -> Said {
        let (one, other) = (of.truth(0), of.truth(1));
        let words = words!["if ", &one.yes.words, ", then ", &other.yes.words];
        Said::Truth(Truth::new(words, true))
    }
    fn block(self, _: &Parts) -> Frame {
        "if {0}, then {1}".into()
    }
    fn help(self) -> &'static str {
        "Something that has to hold only when something else does."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask { mode, way, .. } = ask;
        let when = ask.truth(0, way.opposite())?;
        if mode.known(&when) == Some(false) {
            return Ok(Value::Truth(mode.truth(true)));
        }
        let then = ask.truth(1, way)?;
        Ok(Value::Truth(mode.or(&[mode.not(when), then])?))
    }
    fn fault<M: Mode>(self, ask: &Ask<M>, wanted: bool) -> Result<Fault> {
        if wanted {
            return ask.fault(1, true);
        }
        Ok(Fault::here(Seen::Nothing, vec![]))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum All {
    All,
    Some,
}
impl Meaning for All {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH];
    fn name(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Some => "some",
        }
    }
    fn say(self, of: &Parts) -> Said {
        let all = matches!(self, Self::All);
        Said::Truth(of.truth(2).over(of.name(0), &of.many(1), all))
    }
    fn block(self, _: &Parts) -> Frame {
        let which = match self {
            Self::All => "every",
            Self::Some => "at least one",
        };
        format!("for {{={which}}} {{0}} among {{1}}, {{2}}").into()
    }
    fn help(self) -> &'static str {
        match self {
            Self::All => "Holds when something is so at every one of several places.",
            Self::Some => "Holds when something is so at one of several places, or at more.",
        }
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            env,
            way,
        } = ask;
        let says = node.tree(2);
        let each = (node.tree(1), node.new_name(0));
        let all = self == Self::All;
        if let Some(holds) = walker.same_for_each(each, says, env, way, all)? {
            return Ok(Value::Truth(holds));
        }
        let asked = walker.asked(says, each, env, way, all)?;
        let list = ask.each(Some(says), |member, inside| {
            let holds = asked.truth(walker, inside)?;
            let on = member.on.clone();
            match self {
                Self::All => mode.or(&[mode.not(on), holds]),
                Self::Some => mode.and(&[on, holds]),
            }
        })?;
        Ok(Value::Truth(match self {
            Self::All => mode.and(&list)?,
            Self::Some => mode.or(&list)?,
        }))
    }
    fn fault<M: Mode>(self, ask: &Ask<M>, wanted: bool) -> Result<Fault> {
        // One place is enough to spoil it.
        let found = if wanted == (self == Self::All) {
            ask.fault_among(wanted)?
        } else {
            None
        };
        Ok(found.unwrap_or_else(|| Fault::here(Seen::Nothing, vec![])))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Distinct;
impl Meaning for Distinct {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::NUMBER];
    fn name(self) -> &'static str {
        "distinct"
    }
    fn say(self, of: &Parts) -> Said {
        let number = of.number(2);
        let over = number.over(of.name(0), &of.many(1));
        let words = match (over.loose, number.sure) {
            (false, true) => words![&over.words, " are all different"],
            (false, false) => words![&over.words, " are all different, and none is missing"],
            (true, true) => words!["there are no repeats among ", &over.words],
            (true, false) => words!["nothing repeats and nothing is missing among ", &over.words],
        };
        Said::Truth(Truth::new(words, over.loose || !number.sure))
    }
    fn tell(self, of: &Parts, seen: &Seen, _: bool) -> Option<SayWords> {
        let Seen::Repeated(is) = *seen else {
            return None;
        };
        let number = of.number(2);
        let symbol = number.symbols.and_then(|layer| of.symbol(layer, is));
        let is = symbol.map_or_else(|| is.to_string(), Into::into);
        let over = number.over(of.name(0), &of.many(1));
        Some(words![is, " comes more than once among ", over.words])
    }
    fn block(self, _: &Parts) -> Frame {
        "for every {0} among {1}, {2} is different".into()
    }
    fn help(self) -> &'static str {
        "Holds when no number comes twice, and none is missing."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let list = over(ask, false)?;
        Ok(Value::Truth(mode.distinct(&list)?))
    }
    fn fault<M: Mode>(self, ask: &Ask<M>, _: bool) -> Result<Fault> {
        let mode = ask.mode;
        let all = ask.each(None, |member, inside| {
            let is = ask.walker.number(ask.node.tree(2), inside)?;
            let counts = mode.known(&member.on) == Some(true);
            let is = mode.printed(&is).filter(|_| counts);
            Ok((member.place, is))
        })?;
        let mut with: HashMap<i64, Vec<Place>> = HashMap::new();
        for &(place, is) in &all {
            if let Some(is) = is {
                with.entry(is).or_default().push(place);
            }
        }
        let mut numbers = all.iter().filter_map(|&(_, is)| is);
        let repeated = numbers.find(|is| with[is].len() > 1);
        Ok(
            match repeated.and_then(|is| Some((is, with.remove(&is)?))) {
                Some((is, places)) => Fault::here(Seen::Repeated(is), places),
                None => Fault::here(Seen::Nothing, vec![]),
            },
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Connected;
impl Meaning for Connected {
    const TAKES: &'static [Slot] = &[
        Slot::new_name(1),
        Slot::AMONG,
        Slot::TRUTH.optional(),
        TOUCH,
    ];
    fn name(self) -> &'static str {
        "connected"
    }
    fn say(self, of: &Parts) -> Said {
        let mut among = of.many(1);
        if !of.is_left_out(2) {
            among = among.for_which(of.name(0), &of.truth(2));
        }
        let how = if of.is_left_out(3) {
            String::new()
        } else {
            format!(", touching {}", of.word(3))
        };
        let (cells, how) = (among.the(), &how[..]);
        Said::Truth(if among.loose {
            let comma = if how.is_empty() { "" } else { "," };
            let say = |pieces: &str| words![pieces, how, comma, " formed by ", &cells];
            Truth::new(say("one piece is"), true).or_no(say("more than one piece is"))
        } else {
            let say = |are: &str| words![&cells, are, how];
            Truth::new(say(" are in one piece"), !how.is_empty())
                .or_no(say(" are not in one piece"))
        })
    }
    fn block(self, _: &Parts) -> Frame {
        "the {many 0} among {1}[ where {2}] are in one piece[, touching {3}]".into()
    }
    fn help(self) -> &'static str {
        "Holds when all these places are in one piece."
    }
    fn gives(self, given: &Given) -> Gives {
        fits(given.kind(1), given.word(3), 3).map(|()| Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            way,
            ..
        } = ask;
        let grid = &walker.puzzle.grid;
        let list = ask.each(None, |member, inside| {
            let on = member.on.clone();
            let on = match node.maybe(2) {
                None => on,
                Some(says) => mode.and(&[on, walker.truth(says, inside, Way::Asked)?])?,
            };
            Ok((member.place, on))
        })?;
        let Some(&(
            Place {
                kind: Kind::Spot(spot),
                ..
            },
            _,
        )) = list.first()
        else {
            return Ok(Value::Truth(mode.truth(true)));
        };
        let next = touching(grid, spot, node.word(3));
        let position: HashMap<usize, usize> = list
            .iter()
            .enumerate()
            .map(|(k, (at, _))| (at.index, k))
            .collect();
        let mut links = vec![];
        for (k, (at, _)) in list.iter().enumerate() {
            let others = next[at.index]
                .iter()
                .filter_map(|other| position.get(other));
            links.extend(others.filter(|&&to| to > k).map(|&to| WebLink {
                a: k,
                b: to,
                joined: mode.truth(true),
            }));
        }
        let on: Vec<_> = list.into_iter().map(|(_, on)| on).collect();
        let web = mode.web(&on, links, true)?;
        Ok(Value::Truth(mode.connected(&web, way)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Has;
impl Meaning for Has {
    const TAKES: &'static [Slot] = &[WITH_VALUES, Slot::PLACE];
    fn name(self) -> &'static str {
        "has"
    }
    fn say(self, of: &Parts) -> Said {
        let word = of.word(0);
        Said::Truth(has(&of.one(1), &with_article(word), word))
    }
    fn block(self, _: &Parts) -> Frame {
        "{1} has {a 0}".into()
    }
    fn help(self) -> &'static str {
        "Whether there is such a mark or such a number at a place."
    }
    fn gives(self, given: &Given) -> Gives {
        read_where(given)?;
        match given.named(0) {
            Named::Layer(layer) if given.puzzle.layers[*layer].values.is_none() => {
                let name = &given.puzzle.layers[*layer].name;
                wrong(format!(
                    "'{name}' holds yes or no, and no numbers. Use 'value' to ask for that."
                ))
            }
            _ => Ok(Sort::Truth),
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker, mode, node, ..
        } = ask;
        let puzzle = walker.puzzle;
        let at = ask.place(1)?;
        Ok(Value::Truth(match node.named(0) {
            Named::Layer(layer) => match mode.value(&puzzle.layers[*layer], at.index)? {
                Read::Number(number) => mode.is_there(&number),
                Read::Truth(_) => unreachable!("the reader has made sure that it holds numbers"),
            },
            Named::Mark(mark) => mode.truth(puzzle.marks[*mark].at.contains_key(&at.index)),
            Named::Field(field) => mode.truth(puzzle.field(at, field).is_some()),
            _ => unreachable!("this part names something that can be read"),
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct In;
impl Meaning for In {
    const TAKES: &'static [Slot] = &[Slot::PLACE, Slot::PLACES];
    fn name(self) -> &'static str {
        "in"
    }
    fn say(self, of: &Parts) -> Said {
        let (one, among) = (of.one(0).is.tight(), of.many(1));
        let [is, not] = match among.only {
            Some(_) => [" is ", " is not "],
            None => [" is one of ", " is not one of "],
        };
        let say = |is: &str| words![&one, is, among.the()];
        Said::Truth(Truth::new(say(is), among.loose).or_no(say(not)))
    }
    fn block(self, _: &Parts) -> Frame {
        "{0} is one of {1}".into()
    }
    fn help(self) -> &'static str {
        "Whether a place is one of several others."
    }
    fn gives(self, given: &Given) -> Gives {
        given.same_kind(0, 1).map(|()| Sort::Truth)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let at = ask.place(0)?;
        if let Some((areas, cell)) = ask.walker.area_meant(ask.node.tree(1), ask.env)? {
            let web = ask.walker.web(areas)?;
            return Ok(Value::Truth(mode.together(&web.web, cell, at.index)?));
        }
        let members = ask.places(1)?.into_iter();
        let same: Vec<_> = members
            .filter(|member| member.place == at)
            .map(|member| member.on)
            .collect();
        Ok(Value::Truth(mode.or(&same)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Holds;
impl Meaning for Holds {
    const TAKES: &'static [Slot] = &[Slot::named(&[Thing::Rule]), Slot::PLACE.optional()];
    fn name(self) -> &'static str {
        "holds"
    }
    fn say(self, of: &Parts) -> Said {
        let (rule, at) = (
            of.word(0),
            if of.is_left_out(1) {
                words![""]
            } else {
                words![" for ", of.one(1).is.tight()]
            },
        );
        let say = |holds: &str| words!["'", rule, holds, &at];
        Said::Truth(Truth::new(say("' holds"), false).or_no(say("' does not hold")))
    }
    fn block(self, of: &Parts) -> Frame {
        if of.is_left_out(1) && of.speaks_about_all(0) {
            "{0} holds".into()
        } else {
            "{0} holds for {1}".into()
        }
    }
    fn help(self) -> &'static str {
        "Whether another rule holds."
    }
    fn gives(self, given: &Given) -> Gives {
        let name = given.other().name;
        let Some(about) = given.other().about else {
            return match given.sort(1) {
                None => Ok(Sort::Truth),
                Some(_) => wrong(format!(
                    "'{name}' speaks about the whole puzzle, not about one place."
                )),
            };
        };
        let places = about.describe(given.puzzle);
        match given.sort(1) {
            None => missing_part(
                1,
                format!("'{name}' speaks about {places}. Say for which one."),
            ),
            Some(at) if at.kind() == about.kind() => Ok(Sort::Truth),
            Some(at) => {
                let at = at.describe(given.puzzle);
                wrong(format!("'{name}' speaks about {places}, not about {at}."))
            }
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker, node, env, ..
        } = ask;
        let rule = walker.rule(node, 0);
        let inside = match node.maybe(1) {
            None => vec![],
            Some(at) => bind(&[], 0, walker.place(at, env)?),
        };
        Ok(Value::Truth(walker.truth(
            &rule.must,
            &inside,
            Way::Asked,
        )?))
    }
}

fn is(how: Comparison, with_fixed: bool) -> &'static str {
    match how {
        Comparison::Equal if with_fixed => " is ",
        Comparison::Equal => " equals ",
        Comparison::Unequal if with_fixed => " is not ",
        Comparison::Unequal => " differs from ",
        Comparison::Less => " is less than ",
        Comparison::AtMost => " is at most ",
        Comparison::More => " is more than ",
        Comparison::AtLeast => " is at least ",
    }
}
fn more_or_less(how: Comparison) -> &'static str {
    match how {
        Comparison::Equal => " ",
        Comparison::Unequal => " not ",
        Comparison::Less => " less than ",
        Comparison::AtMost => " at most ",
        Comparison::More => " more than ",
        Comparison::AtLeast => " at least ",
    }
}
/// `there are at most 2 cells with a star`
fn there_are(among: &Many, how: Comparison, count: i64) -> SayWords {
    let how = match how {
        Comparison::Equal if count == 0 => return words!["there is no ", among.each(None)],
        Comparison::Equal => "exactly ",
        Comparison::Unequal if count == 0 => {
            return words!["there is at least 1 ", among.each(None)];
        }
        Comparison::Unequal => "not exactly ",
        Comparison::Less => "fewer than ",
        Comparison::AtMost => "at most ",
        Comparison::More => "more than ",
        Comparison::AtLeast => "at least ",
    };
    let count_words = count.to_string();
    if count == 1 {
        words!["there is ", how, count_words, " ", among.each(None)]
    } else {
        words!["there are ", how, count_words, " ", among.bare()]
    }
}
