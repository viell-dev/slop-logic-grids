//! Finds a ready-made rule that means the same as a rule of an author.
//!
//! Hundreds of rules can come into question, and comparing each one would take too long. So there
//! are examples: answers that obey the author's rule, and answers that break it. A rule that sees one
//! of them in another way is out. Only what is left goes to the solver, and every difference that it
//! finds is one more example.
use crate::compare::{Found, look_for};
use logic_grids_rules::{
    Answer, Entry, Halt, Halted, Layer, Lookalikes, Offer, Problem, Puzzle, Random, What,
    check_rules,
};
use std::cell::Cell;

/// How often a search may ask whether to stop, before another rule gets its turn.
const PATIENCE: usize = 512;
/// How many answers are made up when there are two examples, and with every other one.
const MADE_UP: [usize; 2] = [200, 20];
/// Up to so many places are changed for that.
const CHANGES: usize = 5;

/// Whether an author's rule is a familiar one.
#[derive(Clone, Debug)]
pub enum Likeness {
    /// Proven: in this puzzle, it means the same as this rule.
    Same(Offer),
    /// Proven: it differs from every rule that came into question. Or it doesn't say anything, and
    /// then it is no use to know what else doesn't.
    None,
    /// It could not be told.
    Unknown(Halted),
}

/// Looks for a ready-made rule that means the same as a rule of a puzzle, which goes by its
/// position. What is printed of the solution doesn't count, and neither do the other rules. `stop`
/// is asked often.
///
/// # Errors
/// If there is no such rule, or if anything in the file is wrong or missing.
///
/// # Panics
/// When there is a mistake in the engine: the solver and the checker don't agree.
pub fn recognise(
    file: &str,
    rule: usize,
    stop: &dyn Fn() -> bool,
) -> Result<Likeness, Vec<Problem>> {
    let others = Lookalikes::read(file, rule)?;
    let puzzle = others.puzzle();
    let layers = puzzle.layers().iter();
    let places = layers.flat_map(|layer| layer.places().map(|place| (layer.index, place.index)));
    let mut look = Look {
        puzzle,
        rule,
        stop,
        others: others.rules().collect(),
        left_out: None,
        examples: vec![],
        places: places.collect(),
        options: puzzle.layers().iter().map(Layer::options).collect(),
        random: Random::new(1),
    };
    Ok(match look.through() {
        Ok(Some(same)) => Likeness::Same(others.offer(same)),
        Ok(None) => Likeness::None,
        Err(why) => Likeness::Unknown(why),
    })
}

struct Look<'a> {
    puzzle: &'a Puzzle,
    /// The author's rule.
    rule: usize,
    stop: &'a dyn Fn() -> bool,
    /// The rules that could still mean the same.
    others: Vec<usize>,
    /// Why one of them had to be left out without a comparison.
    left_out: Option<Halted>,
    examples: Vec<Example>,
    /// Every place that an answer fills in, with the position of its layer.
    places: Vec<(usize, usize)>,
    /// What can stand there, by the position of the layer.
    options: Vec<Vec<Option<Entry>>>,
    random: Random,
}

/// An answer, and whether the author's rule allows it.
struct Example {
    answer: Answer,
    obeys: bool,
}

/// What came out of comparing a rule with the author's.
enum Compared {
    Same,
    Different(Example),
    /// This took too long, or the rule can't be said.
    Unknown(Halted),
}

impl Look<'_> {
    fn through(&mut self) -> Result<Option<usize>, Halted> {
        let own = [self.rule];
        for obeys in [true, false] {
            let found = if obeys {
                look_for(self.puzzle, &own, None, self.stop)
            } else {
                look_for(self.puzzle, &[], Some(&own), self.stop)
            };
            match found {
                Found::Example(answer) => self.learn(Example { answer, obeys })?,
                Found::Nothing => return Ok(None),
                Found::Unknown(why) => return Err(why),
            }
        }
        self.make_up(MADE_UP[0])?;

        // One that takes long must not hold up the rest.
        let mut patience = PATIENCE;
        while !self.others.is_empty() {
            for other in self.others.clone() {
                if !self.others.contains(&other) {
                    continue;
                }
                match self.compare(other, patience) {
                    Compared::Same => return Ok(Some(other)),
                    Compared::Different(example) => {
                        self.learn(example)?;
                        self.make_up(MADE_UP[1])?;
                    }
                    Compared::Unknown(why) if (self.stop)() => return Err(why),
                    Compared::Unknown(why) if why.why == Halt::Stopped => {}
                    Compared::Unknown(why) => {
                        self.others.retain(|&one| one != other);
                        self.left_out = Some(why);
                    }
                }
            }
            patience *= 8;
        }
        self.left_out.map_or(Ok(None), Err)
    }

    /// Leaves out every rule that sees an example in another way.
    fn learn(&mut self, example: Example) -> Result<(), Halted> {
        let mut others = vec![];
        for &other in &self.others {
            match check_rules(self.puzzle, &[other], &example.answer, self.stop) {
                Ok(broken) if broken.is_empty() == example.obeys => others.push(other),
                Ok(_) => {}
                Err(why) if why.why == Halt::Stopped => return Err(why),
                Err(why) => self.left_out = Some(why),
            }
        }
        // Only an example that tells something is worth to be kept.
        if others.len() < self.others.len() || self.examples.len() < 2 {
            self.examples.push(example);
        }
        self.others = others;
        Ok(())
    }

    /// Changes something here and there in the examples. That takes hardly any time, and most rules
    /// already see one of these answers in another way.
    fn make_up(&mut self, times: usize) -> Result<(), Halted> {
        for _ in 0..times {
            if self.others.is_empty() {
                break;
            }
            let Self {
                random, examples, ..
            } = self;
            let mut answer = examples[random.below(examples.len())].answer.clone();
            for _ in 0..=random.below(CHANGES) {
                let (layer, place) = self.places[random.below(self.places.len())];
                let options = &self.options[layer];
                answer.0[layer][place] = options[random.below(options.len())];
            }
            let broken = check_rules(self.puzzle, &[self.rule], &answer, self.stop)?;
            // Something else can be wrong with it, such as a wall that ends inside of an area.
            if broken.iter().all(|one| matches!(one.what, What::Rule(_))) {
                let obeys = broken.is_empty();
                self.learn(Example { answer, obeys })?;
            }
        }
        Ok(())
    }

    fn compare(&self, other: usize, patience: usize) -> Compared {
        let left = Cell::new(patience);
        let stop = || {
            left.set(left.get().saturating_sub(1));
            left.get() == 0 || (self.stop)()
        };
        let mut unknown = None;
        for obeys in [false, true] {
            left.set(patience);
            let (holds, broken) = if obeys {
                (self.rule, other)
            } else {
                (other, self.rule)
            };
            match look_for(self.puzzle, &[holds], Some(&[broken]), &stop) {
                Found::Example(answer) => return Compared::Different(Example { answer, obeys }),
                Found::Nothing => {}
                Found::Unknown(why) => unknown = Some(why),
            }
        }
        unknown.map_or(Compared::Same, Compared::Unknown)
    }
}
