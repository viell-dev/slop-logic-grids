//! A second opinion that shares nothing with our own conditions and solver. It writes the rules down
//! for [MiniZinc](https://www.minizinc.org) in the plainest way, and other people's solvers answer.
use crate::Outcome;
use logic_grids_engine::rules::{
    Answer, Comparison, Counted, Entry, Extreme, Layer, Links, Mode, Puzzle, Read, Result, Step,
    Term, Walker, Way, WebLink,
};
use serde_json::Value;
use std::cell::{Cell, OnceCell, RefCell};
use std::fmt::Display;
use std::io::Write;
use std::process::{Command, Stdio};

/// A yes or no in the language of MiniZinc.
type Truth = String;
/// A number, which has some value even where it is missing.
#[derive(Clone)]
struct Number {
    is: String,
    there: Truth,
}

/// No number of a puzzle comes near.
const FAR: i32 = 1_000_000_000;

/// The mode in which everything is written down.
struct Words {
    lines: RefCell<Vec<String>>,
    made: Cell<usize>,
    /// By the position of the layer and the number of the place.
    held: Vec<Vec<Option<Read<Truth, Number>>>>,
}

struct Web {
    on: Vec<Truth>,
    links: Vec<WebLink<Truth>>,
    /// The number of the first place in the part of every place.
    firsts: OnceCell<Vec<String>>,
}

fn list<T: Display>(parts: impl IntoIterator<Item = T>, between: &str) -> String {
    let parts: Vec<_> = parts.into_iter().map(|one| one.to_string()).collect();
    parts.join(between)
}

impl Words {
    fn new(puzzle: &Puzzle) -> Self {
        let mut words = Self {
            lines: RefCell::new(vec!["include \"globals.mzn\";".into()]),
            made: Cell::new(0),
            held: vec![],
        };
        let hold = |layer: &Layer| {
            let places = layer.lies.iter().enumerate();
            places
                .map(|(k, &lies)| lies.then(|| words.hold(layer, k)))
                .collect()
        };
        words.held = puzzle.layers().iter().map(hold).collect();
        words
    }
    fn hold(&self, layer: &Layer, index: usize) -> Read<Truth, Number> {
        match (layer.known[index], &layer.values) {
            (Some(Entry::Truth(yes)), _) => Read::Truth(self.truth(yes)),
            (Some(Entry::Number(number)), _) => Read::Number(self.number(Some(number))),
            (None, None) => Read::Truth(self.make("bool")),
            (None, Some(values)) => {
                let is = self.make(&format!("{{{}}}", list(values, ", ")));
                let there = if layer.empty {
                    self.make("bool")
                } else {
                    self.truth(true)
                };
                Read::Number(Number { is, there })
            }
        }
    }

    fn line(&self, line: String) {
        self.lines.borrow_mut().push(line);
    }
    fn require(&self, truth: impl Display) {
        self.line(format!("constraint {truth};"));
    }
    /// A new variable.
    fn make(&self, kind: &str) -> String {
        self.made.set(self.made.get() + 1);
        let name = format!("x{}", self.made.get());
        self.line(format!("var {kind}: {name};"));
        name
    }
    /// A new variable that stands for something.
    fn stand(&self, kind: &str, of: impl Display) -> String {
        let name = self.make(kind);
        self.require(format!("{name} = ({of})"));
        name
    }
    fn bool(&self, of: impl Display) -> Truth {
        self.stand("bool", of)
    }
    fn int(&self, of: impl Display, there: Truth) -> Number {
        let is = self.stand("int", of);
        Number { is, there }
    }
    fn all(&self, list: impl IntoIterator<Item = Truth>) -> Truth {
        self.join(list, "false", "true", " /\\ ")
    }
    fn any(&self, list: impl IntoIterator<Item = Truth>) -> Truth {
        self.join(list, "true", "false", " \\/ ")
    }
    fn join(
        &self,
        parts: impl IntoIterator<Item = Truth>,
        settles: &str,
        idle: &str,
        how: &str,
    ) -> Truth {
        let parts: Vec<_> = parts.into_iter().filter(|one| one != idle).collect();
        if parts.iter().any(|one| one == settles) {
            return settles.into();
        }
        match &parts[..] {
            [] => idle.into(),
            [only] => only.clone(),
            _ => self.bool(list(&parts, how)),
        }
    }
    fn all_there(&self, list: &[Counted<Truth, Number>]) -> Truth {
        let there = |one: &Counted<Truth, Number>| {
            self.any([self.not(one.on.clone()), one.is.there.clone()])
        };
        self.all(list.iter().map(there))
    }

    /// Every place has the first one of its part, and is closer to it than some neighbour.
    fn firsts<'a>(&self, web: &'a Web) -> &'a [String] {
        web.firsts.get_or_init(|| {
            let size = web.on.len();
            let first: Vec<_> = (0..size).map(|k| self.make(&format!("0..{k}"))).collect();
            let steps: Vec<_> = (0..size)
                .map(|_| self.make(&format!("0..{size}")))
                .collect();
            let mut closer: Vec<_> = first
                .iter()
                .enumerate()
                .map(|(k, first)| vec![format!("{first} = {k}")])
                .collect();
            for WebLink { a, b, joined } in &web.links {
                let holds = self.all([web.on[*a].clone(), web.on[*b].clone(), joined.clone()]);
                self.require(format!("{holds} -> {} = {}", first[*a], first[*b]));
                for (near, far) in [(*a, *b), (*b, *a)] {
                    closer[far].push(format!("({holds} /\\ {} < {})", steps[near], steps[far]));
                }
            }
            for ways in closer {
                self.require(list(ways, " \\/ "));
            }
            first
        })
    }
    /// No link lies unjoined inside of a part.
    fn say_exact(&self, web: &Web) {
        let first = self.firsts(web);
        for WebLink { a, b, joined } in &web.links {
            let apart = self.bool(format!("{} != {}", first[*a], first[*b]));
            let [not_a, not_b] = [a, b].map(|&place| self.not(web.on[place].clone()));
            self.require(self.any([joined.clone(), not_a, not_b, apart]));
        }
    }
}

impl Mode for Words {
    type Truth = Truth;
    type Number = Number;
    type Web = Web;

    fn step(&self) -> Result<()> {
        Ok(())
    }

    fn truth(&self, value: bool) -> Truth {
        value.to_string()
    }
    fn known(&self, truth: &Truth) -> Option<bool> {
        truth.parse().ok()
    }
    fn not(&self, truth: Truth) -> Truth {
        match self.known(&truth) {
            Some(known) => self.truth(!known),
            None => format!("(not {truth})"),
        }
    }
    fn and(&self, list: &[Truth]) -> Result<Truth> {
        Ok(self.all(list.iter().cloned()))
    }
    fn or(&self, list: &[Truth]) -> Result<Truth> {
        Ok(self.any(list.iter().cloned()))
    }
    fn same(&self, a: Truth, b: Truth) -> Result<Truth> {
        Ok(self.bool(format!("{a} <-> {b}")))
    }

    fn number(&self, value: Option<i32>) -> Number {
        Number {
            // A minus sign can't follow everywhere.
            is: format!("({})", value.unwrap_or(0)),
            there: self.truth(value.is_some()),
        }
    }
    fn printed(&self, number: &Number) -> Option<i64> {
        let there = self.known(&number.there) == Some(true);
        let is = number.is.strip_prefix('(')?.strip_suffix(')')?;
        there.then(|| is.parse().ok()).flatten()
    }
    fn as_number(&self, truth: Truth) -> Result<Number> {
        Ok(match self.known(&truth) {
            Some(known) => self.number(Some(known.into())),
            None => Number {
                is: format!("bool2int({truth})"),
                there: self.truth(true),
            },
        })
    }
    fn is_there(&self, number: &Number) -> Truth {
        number.there.clone()
    }
    fn total(&self, list: &[Term<Truth, Number>]) -> Result<Number> {
        let part = |Term { on, times, is }: &Term<Truth, Number>| {
            format!("if {on} then {times} * {} else 0 endif", is.is)
        };
        let sum = format!("sum([{}])", self::list(list.iter().map(part), ", "));
        let counted = list.iter().map(|Term { on, is, .. }| Counted {
            on: on.clone(),
            is: is.clone(),
        });
        Ok(self.int(sum, self.all_there(&counted.collect::<Vec<_>>())))
    }
    fn times(&self, a: &Number, b: &Number) -> Result<Number> {
        let there = self.all([a.there.clone(), b.there.clone()]);
        Ok(self.int(format!("{} * {}", a.is, b.is), there))
    }
    fn either(&self, when: Truth, then: Number, other: Number) -> Result<Number> {
        let first = self.all([when.clone(), then.there]);
        let second = self.all([self.not(when.clone()), other.there]);
        let is = format!("if {when} then {} else {} endif", then.is, other.is);
        Ok(self.int(is, self.any([first, second])))
    }
    fn divide(&self, number: &Number, by: i64) -> Result<(Number, Number)> {
        let whole = self.make("int");
        let rest = self.make(&format!("0..{}", by - 1));
        self.require(format!("{} = {by} * {whole} + {rest}", number.is));
        let with = |is| Number {
            is,
            there: number.there.clone(),
        };
        Ok((with(whole), with(rest)))
    }
    fn extreme(&self, which: Extreme, list: &[Counted<Truth, Number>]) -> Result<Number> {
        if list.is_empty() {
            return Ok(self.number(None));
        }
        let (name, none) = match which {
            Extreme::Least => ("min", FAR),
            Extreme::Most => ("max", -FAR),
        };
        let part = |one: &Counted<Truth, Number>| {
            format!("if {} then {} else {none} endif", one.on, one.is.is)
        };
        let of = format!("{name}([{}])", self::list(list.iter().map(part), ", "));
        let any = self.any(list.iter().map(|one| one.on.clone()));
        Ok(self.int(of, self.all([any, self.all_there(list)])))
    }
    fn different(&self, list: &[Counted<Truth, Number>]) -> Result<Number> {
        // Each one counts that is not the same as one before it.
        let first = |(k, one): (usize, &Counted<Truth, Number>)| {
            let new = list[..k].iter().map(|other| {
                let same = self.bool(format!("{} = {}", other.is.is, one.is.is));
                self.not(self.all([other.on.clone(), same]))
            });
            let new: Vec<_> = new.collect();
            self.all([one.on.clone()].into_iter().chain(new))
        };
        let firsts = list.iter().enumerate().map(first);
        let firsts: Vec<_> = firsts.map(|one| format!("bool2int({one})")).collect();
        let count = format!("sum([{}])", self::list(firsts, ", "));
        Ok(self.int(count, self.all_there(list)))
    }
    fn compare(&self, op: Comparison, a: &Number, b: &Number) -> Result<Truth> {
        let op = match op {
            Comparison::Equal => "=",
            Comparison::Unequal => "!=",
            Comparison::Less => "<",
            Comparison::AtMost => "<=",
            Comparison::More => ">",
            Comparison::AtLeast => ">=",
        };
        let holds = self.bool(format!("{} {op} {}", a.is, b.is));
        Ok(self.all([a.there.clone(), b.there.clone(), holds]))
    }
    fn distinct(&self, list: &[Counted<Truth, Number>]) -> Result<Truth> {
        let mut all = vec![self.all_there(list)];
        for (k, a) in list.iter().enumerate() {
            for b in &list[k + 1..] {
                let differ = self.bool(format!("{} != {}", a.is.is, b.is.is));
                let not_on = [a, b].map(|one| self.not(one.on.clone()));
                all.push(self.any(not_on.into_iter().chain([differ])));
            }
        }
        Ok(self.all(all))
    }

    fn value(&self, layer: &Layer, index: usize) -> Result<Read<Truth, Number>> {
        Ok(match &self.held[layer.index][index] {
            Some(held) => held.clone(),
            None if layer.values.is_some() => Read::Number(self.number(None)),
            None => Read::Truth(self.truth(false)),
        })
    }

    fn web(&self, on: &[Truth], links: Vec<WebLink<Truth>>, _exact: bool) -> Result<Web> {
        Ok(Web {
            on: on.to_vec(),
            links,
            firsts: OnceCell::new(),
        })
    }
    fn together(&self, web: &Web, a: usize, b: usize) -> Result<Truth> {
        let first = self.firsts(web);
        let same = self.bool(format!("{} = {}", first[a], first[b]));
        Ok(self.all([web.on[a].clone(), web.on[b].clone(), same]))
    }
    fn first(&self, web: &Web, place: usize) -> Result<Truth> {
        let is_first = self.bool(format!("{} = {place}", self.firsts(web)[place]));
        Ok(self.all([web.on[place].clone(), is_first]))
    }
    fn connected(&self, web: &Web, _way: Way) -> Result<Truth> {
        let firsts = (0..web.on.len()).map(|place| self.first(web, place));
        let firsts = firsts.collect::<Result<Vec<_>>>()?;
        let count = list(firsts.iter().map(|one| format!("bool2int({one})")), ", ");
        // MiniZinc 2.11.1 crashes on "not at most one of these", unless the count has a name.
        let count = self.stand("int", format!("sum([{count}])"));
        Ok(self.bool(format!("{count} <= 1")))
    }
    fn reached(&self, start: &[Truth], steps: &[Step<Truth>]) -> Result<Vec<Truth>> {
        let far = self.distances(start, steps)?;
        Ok(far.into_iter().map(|one| one.there).collect())
    }
    fn distances(&self, start: &[Truth], steps: &[Step<Truth>]) -> Result<Vec<Number>> {
        let far: Vec<_> = start
            .iter()
            .map(|_| Number {
                is: self.make(&format!("0..{}", start.len())),
                there: self.make("bool"),
            })
            .collect();
        let mut into: Vec<_> = start.iter().map(|on| vec![on.clone()]).collect();
        for Step { from, to, holds } in steps {
            let (near, next) = (&far[*from], &far[*to]);
            let taken = format!("{} /\\ {holds}", near.there);
            let one_more = format!("{} + 1", near.is);
            self.require(format!(
                "({taken}) -> ({} /\\ {} <= {one_more})",
                next.there, next.is
            ));
            into[*to].push(format!("({taken} /\\ {} = {one_more})", next.is));
        }
        for ((on, far), into) in start.iter().zip(&far).zip(into) {
            self.require(format!("{on} -> ({} /\\ {} = 0)", far.there, far.is));
            self.require(format!("{} -> ({})", far.there, list(into, " \\/ ")));
        }
        Ok(far)
    }
}

/// What MiniZinc says, with the answers it found.
pub struct Opinion {
    pub outcome: Outcome,
    pub found: Vec<Answer>,
}

/// Asks a solver of MiniZinc how many answers a puzzle has. It takes MiniZinc and the program
/// `timeout` of Linux, because MiniZinc doesn't always keep to its own limit. The variable
/// `MINIZINC` says where it is, if it isn't on the path.
///
/// # Errors
/// When it fails.
pub fn ask(puzzle: &Puzzle, solver: &str, seconds: u64) -> std::result::Result<Opinion, String> {
    let words = Words::new(puzzle);
    say_rules(puzzle, &words).map_err(|halt| format!("{halt:?}"))?;
    let held: Vec<_> = words.held.iter().flatten().flatten().collect();
    // What stands on each place is printed as three lists: whether it is there, whether it is a yes,
    // and its number.
    let there = held.iter().map(|one| match one {
        Read::Truth(_) => "true",
        Read::Number(number) => &number.there,
    });
    let truths = held.iter().map(|one| match one {
        Read::Truth(truth) => truth,
        Read::Number(_) => "false",
    });
    let numbers = held.iter().map(|one| match one {
        Read::Truth(_) => "0",
        Read::Number(number) => &number.is,
    });
    let shown = [list(there, ", "), list(truths, ", "), list(numbers, ", ")];
    let shown = shown.map(|one| format!("show([{one}])"));
    words.line(format!(
        "solve satisfy;\noutput [{}];",
        shown.join(" ++ \";\" ++ ")
    ));

    let mut found: Vec<Answer> = vec![];
    while found.len() < 2 {
        let model = words.lines.borrow().join("\n");
        let told = run(&model, solver, seconds)?;
        if told.contains("=====UNSATISFIABLE=====") {
            let outcome = Outcome::of(found.len());
            return Ok(Opinion { outcome, found });
        }
        let Some(line) = told.lines().find(|line| line.starts_with('[')) else {
            let outcome = Outcome::TooSlow;
            return Ok(Opinion { outcome, found });
        };
        let answer = read_answer(puzzle, line).ok_or_else(|| format!("it said: {line}"))?;
        words.require(differs(puzzle, &words, &answer));
        found.push(answer);
    }
    let outcome = Outcome::More;
    Ok(Opinion { outcome, found })
}

fn say_rules(puzzle: &Puzzle, words: &Words) -> Result<()> {
    let walker = Walker::new(puzzle, words);
    for (k, areas) in puzzle.areas().iter().enumerate() {
        if matches!(areas.links, Links::Walls(_)) {
            words.say_exact(&walker.web(k)?.web);
        }
    }
    for rule in puzzle.rules().iter().filter(|rule| !rule.claim) {
        for case in walker.cases(rule, Way::Required)? {
            words.require(words.any([words.not(case.on), case.holds]));
        }
    }
    Ok(())
}

fn run(model: &str, solver: &str, seconds: u64) -> std::result::Result<String, String> {
    let program = std::env::var("MINIZINC").unwrap_or_else(|_| "minizinc".into());
    let child = Command::new("timeout")
        .args(["--kill-after=2", &(2 * seconds).to_string(), &program])
        .args(["--solver", solver, "--time-limit"])
        .args([&(1000 * seconds).to_string(), "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    let mut child = child.map_err(|error| error.to_string())?;
    if let Some(mut input) = child.stdin.take() {
        // When it ends early, what it says tells more than this.
        let _ = input.write_all(model.as_bytes());
    }
    let output = child
        .wait_with_output()
        .map_err(|error| error.to_string())?;
    let told = String::from_utf8_lossy(&output.stdout).into_owned();
    let failed = String::from_utf8_lossy(&output.stderr);
    // This is how `timeout` says that it had to step in.
    let stopped = matches!(output.status.code(), Some(124 | 137));
    if told.trim().is_empty() && !stopped && !failed.trim().is_empty() {
        return Err(failed.chars().take(500).collect());
    }
    Ok(told)
}

/// Reads the three lists.
fn read_answer(puzzle: &Puzzle, line: &str) -> Option<Answer> {
    let lists = line.split(';').map(serde_json::from_str::<Vec<Value>>);
    let lists = lists.collect::<std::result::Result<Vec<_>, _>>().ok()?;
    let [there, truths, numbers] = <[Vec<Value>; 3]>::try_from(lists).ok()?;
    let mut answer = Answer::printed(puzzle);
    let mut k = 0;
    for layer in puzzle.layers() {
        for place in layer.places() {
            answer.0[layer.index][place.index] = if layer.values.is_none() {
                Some(Entry::Truth(truths.get(k)?.as_bool()?))
            } else if there.get(k)?.as_bool()? {
                let number = numbers.get(k)?.as_i64()?;
                Some(Entry::Number(number.try_into().ok()?))
            } else {
                None
            };
            k += 1;
        }
    }
    Some(answer)
}

/// That something which the player sees differs from an answer.
fn differs(puzzle: &Puzzle, words: &Words, answer: &Answer) -> String {
    let mut ways = vec!["false".to_string()];
    for layer in puzzle.layers().iter().filter(|layer| !layer.hidden) {
        for place in layer.places() {
            let entry = answer.at(layer.index, place.index);
            ways.push(match (&words.held[layer.index][place.index], entry) {
                (Some(Read::Truth(truth)), Some(Entry::Truth(yes))) => {
                    format!("({truth} != {yes})")
                }
                (Some(Read::Number(number)), Some(Entry::Number(is))) => {
                    format!("(not ({} /\\ {} = {is}))", number.there, number.is)
                }
                (Some(Read::Number(number)), None) => number.there.clone(),
                _ => unreachable!("an answer fits its layers"),
            });
        }
    }
    list(ways, " \\/ ")
}
