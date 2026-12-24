//! Pieces that give a number.
use super::Meaning;
use crate::form::{Given, Gives, Kind, Named, Place, Slot, Sort, Thing, missing_part, wrong};
use crate::say::{
    Frame, Noun, Number, Parts, ReadAt, Said, Source, Truth, has, with_article, words,
};
use crate::walk::{
    Ask, Comparison, Counted, Extreme, Member, Mode, Read, Result, Term, Value, ValueOf, Way, bind,
};

/// Something with a value for each of its places, or a number written on an item.
pub const WITH_VALUES: Slot = Slot::named(&[Thing::Layer, Thing::Mark, Thing::Field]);

/// Goes through places, with a number for each.
const OVER: &[Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::NUMBER];

/// The numbers of a piece that goes through places. It can make no difference to it that a place
/// comes several times.
pub fn over<M: Mode>(ask: &Ask<M>, can_repeat: bool) -> Result<Vec<Counted<M::Truth, M::Number>>> {
    let number = ask.node.tree(2);
    ask.each(can_repeat.then_some(number), |member, inside| {
        Ok(Counted {
            on: member.on.clone(),
            is: ask.walker.number(number, inside)?,
        })
    })
}

/// Complains when what the first part names has no value at the place of the second one.
pub fn read_where(given: &Given) -> Gives<()> {
    let puzzle = given.puzzle;
    let (name, on) = match given.named(0) {
        Named::Layer(layer) => (&puzzle.layers[*layer].name, puzzle.layers[*layer].on),
        Named::Mark(mark) => (
            &puzzle.marks[*mark].name,
            Kind::Spot(puzzle.marks[*mark].on),
        ),
        Named::Field(field) => return written_there(given, field),
        _ => unreachable!("this part names something that can be read"),
    };
    let places = Sort::Places(on).describe(puzzle);
    match given.sort(1) {
        None if on == Kind::Puzzle => Ok(()),
        None => missing_part(1, format!("'{name}' lies on {places}. Say on which one.")),
        Some(at) if at.kind() == Some(on) => Ok(()),
        Some(at) => wrong(format!(
            "'{name}' lies on {places}, not on {}.",
            at.describe(puzzle)
        )),
    }
}
fn written_there(given: &Given, field: &str) -> Gives<()> {
    let sets = &given.puzzle.sets;
    let has = |field: &str, set: usize| sets[set].fields.iter().any(|own| own == field);
    // While a set has no items, they could have any number.
    if let Kind::Item(set) = given.kind(1)
        && (sets[set].items.is_empty() || has(field, set))
    {
        return Ok(());
    }
    let owners = (0..sets.len()).filter(|&set| has(field, set));
    let owners: Vec<_> = owners
        .map(|set| format!("every {}", sets[set].name))
        .collect();
    if given.sort(1).is_none() {
        let owners = owners.join(" and ");
        return missing_part(
            1,
            format!("'{field}' is written on {owners}. Say on which one."),
        );
    }
    let here = given.describe(1);
    wrong(if owners.is_empty() {
        format!("Nothing called '{field}' is written on {here}.")
    } else {
        format!(
            "'{field}' is written on {}, not on {here}.",
            owners.join(" and ")
        )
    })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reading;
impl Meaning for Reading {
    const TAKES: &'static [Slot] = &[WITH_VALUES, Slot::PLACE.optional()];
    fn name(self) -> &'static str {
        "value"
    }
    fn say(self, of: &Parts) -> Said {
        let word = of.word(0);
        let source = of.source(0);
        let is_truth = matches!(source, Source::Layer(layer) if layer.values.is_none());
        if of.is_left_out(1) {
            return if is_truth {
                let yes = words!["there is ", with_article(word)];
                Said::Truth(Truth::new(yes, false).or_no(words!["there is no ", word]))
            } else {
                Said::Number(Number {
                    symbols: of.symbols(0),
                    ..Number::new(words!["the ", word], false)
                })
            };
        }
        let at = of.one(1);
        if is_truth {
            return Said::Truth(has(&at, word, word));
        }
        // A mark is the word for its places as well: "the number on the clue".
        let (noun, link) = match source {
            Source::Mark if at.name.is_some() && at.noun.one == word => ("number", " on "),
            Source::Mark => (word, " at "),
            Source::Field => (word, " written on "),
            _ => (word, " of "),
        };
        let sure = match source {
            Source::Layer(layer) => !layer.empty && layer.lies.iter().all(|&lies| lies),
            _ => false,
        };
        let words = words!["the ", noun, link, &at.is.words];
        let number = Number {
            read: at.name.map(|name| ReadAt {
                noun: Noun::of(noun),
                link,
                name,
            }),
            symbols: of.symbols(0),
            ..Number::new(words, at.is.loose)
        };
        Said::Number(number.sure(sure && at.name.is_some()))
    }
    fn block(self, of: &Parts) -> Frame {
        let at = of.one(1);
        let is_whole = of.is_left_out(1);
        match of.source(0) {
            Source::Layer(layer) if layer.values.is_none() => match layer.on {
                Kind::Puzzle if is_whole => "there is {a 0}",
                _ => "{1} has {a 0}",
            },
            Source::Layer(layer) if layer.on == Kind::Puzzle && is_whole => "the {0}",
            Source::Mark if at.name.is_some() && at.noun.one == of.word(0) => "the number on {1}",
            Source::Mark => "the number of the {0} at {1}",
            Source::Field => "the {0} written on {1}",
            _ => "the {0} of {1}",
        }
        .into()
    }
    fn help(self) -> &'static str {
        "What the player enters at a place, or the number that is printed there."
    }
    fn gives(self, given: &Given) -> Gives {
        read_where(given)?;
        match given.named(0) {
            Named::Layer(layer) if given.puzzle.layers[*layer].values.is_none() => Ok(Sort::Truth),
            Named::Mark(mark) if !given.puzzle.marks[*mark].numbered => {
                let name = &given.puzzle.marks[*mark].name;
                wrong(format!(
                    "'{name}' is a mark without a number. Use 'has' to ask whether it is there."
                ))
            }
            _ => Ok(Sort::Number),
        }
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            env,
            ..
        } = ask;
        let puzzle = walker.puzzle;
        let whole = Place {
            kind: Kind::Puzzle,
            index: 0,
        };
        let at = node
            .maybe(1)
            .map_or(Ok(whole), |at| walker.place(at, env))?;
        Ok(match node.named(0) {
            Named::Layer(layer) => match mode.value(&puzzle.layers[*layer], at.index)? {
                Read::Truth(truth) => Value::Truth(truth),
                Read::Number(number) => Value::Number(number),
            },
            Named::Mark(mark) => {
                let number = puzzle.marks[*mark].at.get(&at.index).copied().flatten();
                Value::Number(mode.number(number))
            }
            Named::Field(field) => Value::Number(mode.number(puzzle.field(at, field))),
            _ => unreachable!("this part names something that can be read"),
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Count;
impl Meaning for Count {
    const TAKES: &'static [Slot] = &[Slot::new_name(1), Slot::AMONG, Slot::TRUTH.optional()];
    fn name(self) -> &'static str {
        "count"
    }
    fn say(self, of: &Parts) -> Said {
        let mut among = of.many(1);
        if !of.is_left_out(2) {
            among = among.for_which(of.name(0), &of.truth(2));
        }
        Said::Number(Number::count(among))
    }
    fn block(self, _: &Parts) -> Frame {
        "how many {many 0} among {1}[ where {2}]".into()
    }
    fn help(self) -> &'static str {
        "How many places there are, or for how many of them something holds."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            env,
            ..
        } = ask;
        let (name, says) = (node.new_name(0), node.maybe(2));
        let counts = |member: &Member<M::Truth>, inside: &[Place]| {
            let on = member.on.clone();
            let on = match says {
                None => on,
                Some(says) => mode.and(&[on, walker.truth(says, inside, Way::Asked)?])?,
            };
            Ok(once(on, mode.number(Some(1))))
        };
        if let Some(says) = says
            && let Some(few) = walker.few_areas((node.tree(1), name), says, env)?
        {
            let few = few.iter();
            let list = few.map(|one| counts(one, &bind(env, name, one.place)));
            return Ok(Value::Number(
                mode.total(&list.collect::<Result<Vec<_>>>()?)?,
            ));
        }
        Ok(Value::Number(mode.total(&ask.each(None, counts)?)?))
    }
}

fn once<T, N>(on: T, is: N) -> Term<T, N> {
    Term { on, times: 1, is }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Sum;
impl Meaning for Sum {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "sum"
    }
    fn say(self, of: &Parts) -> Said {
        let number = of.number(2);
        let over = number.over(of.name(0), &of.many(1));
        let words = words!["the sum of ", &over.words];
        Said::Number(Number::new(words, over.loose).sure(number.sure))
    }
    fn block(self, _: &Parts) -> Frame {
        "the sum over every {0} among {1} of {2}".into()
    }
    fn help(self) -> &'static str {
        "Adds up a number over several places."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let list = over(ask, false)?.into_iter();
        let list: Vec<_> = list.map(|one| once(one.on, one.is)).collect();
        Ok(Value::Number(mode.total(&list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Product;
impl Meaning for Product {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "product"
    }
    fn say(self, of: &Parts) -> Said {
        let over = of.number(2).over(of.name(0), &of.many(1));
        Said::Number(Number::new(
            words!["the product of ", &over.words],
            over.loose,
        ))
    }
    fn block(self, _: &Parts) -> Frame {
        "the product over every {0} among {1} of {2}".into()
    }
    fn help(self) -> &'static str {
        "Multiplies a number over several places."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker, mode, node, ..
        } = ask;
        let number = node.tree(2);
        let list = ask.each(None, |member, inside| {
            let is = walker.number(number, inside)?;
            mode.either(member.on.clone(), is, mode.number(Some(1)))
        })?;
        let mut all = mode.number(Some(1));
        for one in &list {
            all = mode.times(&all, one)?;
        }
        Ok(Value::Number(all))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Different;
impl Meaning for Different {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "different"
    }
    fn say(self, of: &Parts) -> Said {
        let over = of.number(2).over(of.name(0), &of.many(1));
        let words = words!["the number of different values among ", &over.words];
        Said::Number(Number::new(words, over.loose))
    }
    fn block(self, _: &Parts) -> Frame {
        "the number of different values over every {0} among {1} of {2}".into()
    }
    fn help(self) -> &'static str {
        "How many different numbers there are at several places."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let list = over(ask, true)?;
        Ok(Value::Number(mode.different(&list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Digits;
impl Meaning for Digits {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        "digits"
    }
    fn say(self, of: &Parts) -> Said {
        let over = of.number(2).over(of.name(0), &of.many(1));
        let words = words!["the number that is written with ", &over.words];
        Said::Number(Number::new(words, over.loose))
    }
    fn block(self, _: &Parts) -> Frame {
        "the number whose digits are, for every {0} among {1}, {2}".into()
    }
    fn help(self) -> &'static str {
        "Reads the digits at several places as one number."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let mut all = mode.number(Some(0));
        for Counted { on, is } in over(ask, false)? {
            let is_digit = mode.and(&[
                mode.compare(Comparison::AtLeast, &is, &mode.number(Some(0)))?,
                mode.compare(Comparison::AtMost, &is, &mode.number(Some(9)))?,
            ])?;
            let longer = mode.total(&[
                Term {
                    on: mode.truth(true),
                    times: 10,
                    is: all.clone(),
                },
                once(
                    mode.truth(true),
                    mode.either(is_digit, is, mode.number(None))?,
                ),
            ])?;
            all = mode.either(on, longer, all)?;
        }
        Ok(Value::Number(all))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Least(pub Extreme);
impl Meaning for Least {
    const TAKES: &'static [Slot] = OVER;
    fn name(self) -> &'static str {
        match self.0 {
            Extreme::Least => "least",
            Extreme::Most => "most",
        }
    }
    fn say(self, of: &Parts) -> Said {
        let over = of.number(2).over(of.name(0), &of.many(1));
        let which = match self.0 {
            Extreme::Least => "the smallest of ",
            Extreme::Most => "the largest of ",
        };
        Said::Number(Number::new(words![which, &over.words], over.loose))
    }
    fn block(self, _: &Parts) -> Frame {
        let which = match self.0 {
            Extreme::Least => "smallest",
            Extreme::Most => "largest",
        };
        format!("the {{={which}}} over every {{0}} among {{1}} of {{2}}").into()
    }
    fn help(self) -> &'static str {
        match self.0 {
            Extreme::Least => "The smallest number at several places.",
            Extreme::Most => "The largest number at several places.",
        }
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let list = over(ask, true)?;
        Ok(Value::Number(mode.extreme(self.0, &list)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Plus;
impl Meaning for Plus {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER.many()];
    fn name(self) -> &'static str {
        "+"
    }
    fn say(self, of: &Parts) -> Said {
        let all: Vec<_> = (0..of.count()).map(|k| of.number(k)).collect();
        let sure = all.iter().all(|one| one.sure);
        let [one] = &all[..] else {
            let mut words = all[0].part();
            for one in &all[1..] {
                words.add(" plus ");
                words.add(one.part());
            }
            return Said::Number(Number::joined(words, sure));
        };
        Said::Number(one.clone())
    }
    fn block(self, of: &Parts) -> Frame {
        let more = (1..of.count()).map(|k| format!(" plus {{{k}}}"));
        format!("{{0}}{}[ {{+}}]", more.collect::<String>()).into()
    }
    fn help(self) -> &'static str {
        "Adds numbers."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let parts = 0..ask.node.parts().len();
        let list = parts.map(|k| Ok(once(mode.truth(true), ask.number(k)?)));
        Ok(Value::Number(
            mode.total(&list.collect::<Result<Vec<_>>>()?)?,
        ))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Minus;
impl Meaning for Minus {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "-"
    }
    fn say(self, of: &Parts) -> Said {
        let [one, other] = [0, 1].map(|k| of.number(k));
        let words = words![one.part(), " minus ", other.part()];
        Said::Number(Number::joined(words, one.sure && other.sure))
    }
    fn block(self, _: &Parts) -> Frame {
        "{0} minus {1}".into()
    }
    fn help(self) -> &'static str {
        "Takes one number away from another."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let from = ask.number(0)?;
        let away = ask.number(1)?;
        Ok(Value::Number(minus(mode, &from, &away)?))
    }
}
fn minus<M: Mode>(mode: &M, from: &M::Number, away: &M::Number) -> Result<M::Number> {
    let on = mode.truth(true);
    mode.total(&[
        once(on.clone(), from.clone()),
        Term {
            on,
            times: -1,
            is: away.clone(),
        },
    ])
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Times;
impl Meaning for Times {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "*"
    }
    fn say(self, of: &Parts) -> Said {
        let [one, other] = [0, 1].map(|k| of.number(k));
        let words = words![one.part(), " times ", other.part()];
        Said::Number(Number::joined(words, one.sure && other.sure))
    }
    fn block(self, _: &Parts) -> Frame {
        "{0} times {1}".into()
    }
    fn help(self) -> &'static str {
        "Multiplies two numbers."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let first = ask.number(0)?;
        let second = ask.number(1)?;
        Ok(Value::Number(mode.times(&first, &second)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Apart;
impl Meaning for Apart {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "apart"
    }
    fn say(self, of: &Parts) -> Said {
        let [one, other] = [0, 1].map(|k| of.number(k));
        let words = words!["the difference between ", one.part(), " and ", other.part()];
        Said::Number(Number::new(words, false).sure(one.sure && other.sure))
    }
    fn block(self, _: &Parts) -> Frame {
        "the difference between {0} and {1}".into()
    }
    fn help(self) -> &'static str {
        "How far two numbers are apart, whichever is larger."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let first = ask.number(0)?;
        let second = ask.number(1)?;
        let both = [(&first, &second), (&second, &first)].map(|(from, away)| {
            Ok(Counted {
                on: mode.truth(true),
                is: minus(mode, from, away)?,
            })
        });
        let both = both.into_iter().collect::<Result<Vec<_>>>()?;
        Ok(Value::Number(mode.extreme(Extreme::Most, &both)?))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Divide {
    Whole,
    Rest,
}
impl Meaning for Divide {
    const TAKES: &'static [Slot] = &[Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        match self {
            Self::Whole => "whole",
            Self::Rest => "rest",
        }
    }
    fn say(self, of: &Parts) -> Said {
        let [one, by] = [0, 1].map(|k| of.number(k));
        let words = match self {
            Self::Whole => words!["how often ", by.part(), " goes into ", one.part()],
            Self::Rest => words!["the remainder of ", one.part(), " divided by ", by.part()],
        };
        Said::Number(Number::new(words, false).sure(one.sure && by.sure))
    }
    fn block(self, _: &Parts) -> Frame {
        match self {
            Self::Whole => "how often {1} goes into {0}",
            Self::Rest => "the remainder of {0} divided by {1}",
        }
        .into()
    }
    fn help(self) -> &'static str {
        match self {
            Self::Whole => "How often one number goes into another.",
            Self::Rest => {
                "What is left when one number is divided by another. For an odd number and 2, that is 1."
            }
        }
    }
    fn gives(self, given: &Given) -> Gives {
        if given.is_open(1) {
            return wrong(
                "What it is divided by has to be printed or fixed, and cannot depend on the answer.",
            );
        }
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let by = mode.printed(&ask.number(1)?);
        let Some(by) = by.filter(|&by| by >= 1) else {
            return Ok(Value::Number(mode.number(None)));
        };
        let (whole, rest) = mode.divide(&ask.number(0)?, by)?;
        Ok(Value::Number(match self {
            Self::Whole => whole,
            Self::Rest => rest,
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Either;
impl Meaning for Either {
    const TAKES: &'static [Slot] = &[Slot::TRUTH, Slot::NUMBER, Slot::NUMBER];
    fn name(self) -> &'static str {
        "either"
    }
    fn say(self, of: &Parts) -> Said {
        let words = words![
            of.number(1).is.tight(),
            " if ",
            &of.truth(0).yes.words,
            ", otherwise ",
            &of.number(2).is.words,
        ];
        Said::Number(Number::new(words, true))
    }
    fn block(self, _: &Parts) -> Frame {
        "{1} if {0}, otherwise {2}".into()
    }
    fn help(self) -> &'static str {
        "One number if something holds, and another one if not."
    }
    fn gives(self, _: &Given) -> Gives {
        Ok(Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let when = ask.truth(0, Way::Asked)?;
        Ok(Value::Number(match mode.known(&when) {
            Some(true) => ask.number(1)?,
            Some(false) => ask.number(2)?,
            None => mode.either(when, ask.number(1)?, ask.number(2)?)?,
        }))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Position;
impl Meaning for Position {
    const TAKES: &'static [Slot] = &[Slot::PLACE, Slot::PLACES];
    fn name(self) -> &'static str {
        "position"
    }
    fn say(self, of: &Parts) -> Said {
        let among = of.many(1);
        let words = words![
            "the position of ",
            of.one(0).is.tight(),
            " among ",
            among.the()
        ];
        Said::Number(Number::new(words, among.loose))
    }
    fn block(self, _: &Parts) -> Frame {
        "the position of {0} among {1}".into()
    }
    fn help(self) -> &'static str {
        "Which place of a list this is, counted from 1. For the second one, that is 2."
    }
    fn gives(self, given: &Given) -> Gives {
        given.same_kind(0, 1).map(|()| Sort::Number)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let mode = ask.mode;
        let at = ask.place(0)?;
        let list = ask.places(1)?;
        let Some(k) = list.iter().position(|member| member.place == at) else {
            return Ok(Value::Number(mode.number(None)));
        };
        let before = list[..=k]
            .iter()
            .map(|member| once(member.on.clone(), mode.number(Some(1))));
        let before = mode.total(&before.collect::<Vec<_>>())?;
        Ok(Value::Number(mode.either(
            list[k].on.clone(),
            before,
            mode.number(None),
        )?))
    }
}
