//! Says a puzzle in plain conditions that a solver understands.
mod builder;
mod open;
mod pairs;
mod shapes;
mod simplify;
#[cfg(test)]
mod tests;
mod webs;

use builder::{Builder, NO, YES};
use logic_grids_rules::{
    Answer, Case, Entry, Halt, Halted, Kind, Links, Mode, Place, Puzzle, Result, Walker, Watch, Way,
};
use logic_grids_solver::{Condition, Literal, Model};
use open::{Held, Open, Truth};

/// A puzzle as the solver sees it.
pub struct Translation<'a> {
    /// What the solver is asked. What the player enters tells two of its answers apart.
    pub model: Model,
    /// If a rule has to be broken, one of these has to hold for that.
    pub breaks: Vec<Literal>,
    puzzle: &'a Puzzle,
    held: Vec<Vec<Option<Held>>>,
}

/// A question falls into about so many at most.
const MOST_BREAKS: usize = 1000;

/// Says a puzzle in conditions. With `short`, rules about few places get shorter ones. Otherwise
/// they go the same way as all others, which the tests compare.
///
/// # Errors
/// When `stop` says so, or a rule can't be said.
pub fn translate<'a>(
    puzzle: &'a Puzzle,
    short: bool,
    stop: &dyn Fn() -> bool,
) -> std::result::Result<Translation<'a>, Halted> {
    translate_rules(puzzle, &puzzle.required(), None, short, stop)
}

/// The same for only some of the rules, by their position. With `broken`, at least one of those must
/// not hold.
///
/// # Errors
/// When `stop` says so, or a rule can't be said.
pub fn translate_rules<'a>(
    puzzle: &'a Puzzle,
    hold: &[usize],
    broken: Option<&[usize]>,
    short: bool,
    stop: &dyn Fn() -> bool,
) -> std::result::Result<Translation<'a>, Halted> {
    let say = |open: &Open, walker: &Walker<Open>| {
        for &k in hold {
            let require = || -> Result<()> {
                for case in walker.cases(&puzzle.rules()[k], Way::Required)? {
                    open.require(&case.on, &case.holds)?;
                }
                Ok(())
            };
            require().map_err(about(k))?;
        }
        let Some(broken) = broken else {
            return Ok(vec![]);
        };
        let mut breaks = vec![];
        for &k in broken {
            let mut look = || -> Result<()> {
                for case in walker.cases(&puzzle.rules()[k], Way::Refused)? {
                    breaks.push(open.and(&[case.on, open.not(case.holds)])?);
                }
                Ok(())
            };
            look().map_err(about(k))?;
        }
        let any = open.or(&breaks).and_then(|any| {
            let any = open.settle(&any)?;
            open.model.require(&[any])?;
            Ok(any)
        });
        let any = any.map_err(|why| Halted { why, rule: None })?;
        Ok(open.model.ways(any, MOST_BREAKS))
    };
    let (translation, breaks) = translate_with(puzzle, short, stop, say)?;
    Ok(Translation {
        breaks,
        ..translation
    })
}

/// What one rule says about one place, or about the whole puzzle. All that it says about areas is
/// together, because nobody can tell which areas there are before there is an answer.
pub struct Said {
    pub rule: usize,
    pub place: Option<Place>,
    /// It has to hold only where the solver says yes to this.
    pub when: Literal,
}

/// The same for some of the rules, which the solver can leave out one place at a time.
///
/// # Errors
/// When `stop` says so, or a rule can't be said.
pub fn translate_apart<'a>(
    puzzle: &'a Puzzle,
    rules: &[usize],
    stop: &dyn Fn() -> bool,
) -> std::result::Result<(Translation<'a>, Vec<Said>), Halted> {
    translate_with(puzzle, true, stop, |open, walker| {
        let mut said = vec![];
        for &k in rules {
            let mut wish = || -> Result<()> {
                for Case { place, on, holds } in walker.cases(&puzzle.rules()[k], Way::Required)? {
                    let place = place.filter(|place| !matches!(place.kind, Kind::Area(_)));
                    let same = said.last();
                    let same = same.filter(|one: &&Said| (one.rule, one.place) == (k, place));
                    let when = same.map_or_else(|| open.model.bool(), |one| one.when);
                    if same.is_none() {
                        let rule = k;
                        said.push(Said { rule, place, when });
                    }
                    open.require(&open.and(&[Truth::Is(when), on])?, &holds)?;
                }
                Ok(())
            };
            wish().map_err(about(k))?;
        }
        Ok(said)
    })
}

fn about(rule: usize) -> impl Fn(Halt) -> Halted {
    move |why| Halted {
        why,
        rule: Some(rule),
    }
}

/// Says the grid, the layers and the areas, and then whatever `say` does.
fn translate_with<'a, T>(
    puzzle: &'a Puzzle,
    short: bool,
    stop: &dyn Fn() -> bool,
    say: impl FnOnce(&Open, &Walker<Open>) -> std::result::Result<T, Halted>,
) -> std::result::Result<(Translation<'a>, T), Halted> {
    let watch = Watch::new(stop);
    let open = Open::new(puzzle, Builder::new(&watch), short);
    let open = open.map_err(|why| Halted { why, rule: None })?;
    let walker = Walker::new(puzzle, &open);
    // A wall inside of an area is an error, whether or not a rule asks about the areas.
    for (k, areas) in puzzle.areas().iter().enumerate() {
        if matches!(areas.links, Links::Walls(_)) {
            let exact = walker.web(k).and_then(|web| web.web.say_exact(&open.model));
            exact.map_err(|why| Halted { why, rule: None })?;
        }
    }
    let said = say(&open, &walker)?;
    drop(walker);
    let Open { model, held, .. } = open;
    let translation = Translation {
        model: simplify::finish(model),
        puzzle,
        held,
        breaks: vec![],
    };
    Ok((translation, said))
}

impl Translation<'_> {
    /// Reads an answer of the solver, with the hidden layers.
    #[must_use]
    pub fn read(&self, found: &logic_grids_solver::Answer) -> Answer {
        let entry = |held: &Option<Held>| match held.as_ref()? {
            Held::Printed(entry) => Some(*entry),
            Held::Truth(lit) => Some(Entry::Truth(found.holds(*lit))),
            Held::Number { int, there, .. } => {
                found.holds(*there).then(|| Entry::Number(found.ints[*int]))
            }
        };
        Answer(
            self.held
                .iter()
                .map(|list| list.iter().map(entry).collect())
                .collect(),
        )
    }

    /// The same question, with the solution fixed to an answer. Only its hidden layers are still
    /// open.
    #[must_use]
    pub fn fixed(&self, answer: &Answer) -> Model {
        let mut model = self.model.clone();
        for (layer, held) in self.puzzle.layers().iter().zip(&self.held) {
            if layer.hidden {
                continue;
            }
            for (k, held) in held.iter().enumerate() {
                if held.is_none() {
                    continue;
                }
                let says = self.says(layer.index, k, answer.at(layer.index, k));
                model
                    .conditions
                    .extend(says.into_iter().map(|lit| Condition::Or(vec![lit])));
            }
        }
        model
    }

    /// What holds when this stands on a place of a layer.
    ///
    /// # Panics
    /// When the layer has no such place.
    #[must_use]
    pub fn says(&self, layer: usize, place: usize, entry: Option<Entry>) -> Vec<Literal> {
        let numbers = self.puzzle.layers()[layer].values.as_deref();
        let held = self.held[layer][place].as_ref();
        says(numbers, held.expect("it holds something"), entry)
    }
}

/// What holds when this stands on a place.
fn says(numbers: Option<&[i32]>, held: &Held, entry: Option<Entry>) -> Vec<Literal> {
    match (held, entry) {
        (Held::Printed(printed), _) if entry == Some(*printed) => vec![YES],
        (Held::Truth(lit), Some(Entry::Truth(yes))) => vec![if yes { *lit } else { -lit }],
        (Held::Number { there, .. }, None) => vec![-there],
        (Held::Number { there, values, .. }, Some(Entry::Number(number))) => {
            let k = numbers
                .unwrap_or_default()
                .iter()
                .position(|&own| own == number);
            vec![*there, k.map_or(NO, |k| values[k])]
        }
        _ => vec![NO],
    }
}
