//! Tells for every place what it holds in some answer, which says more than two answers do.
use crate::prove::{STOPPED, confirmed, makes_sense};
use crate::translate::translate;
use logic_grids_rules::{Entry, Halted, Place, Puzzle};
use logic_grids_solver::{Heard, solve_each};

/// What can stand on a place that isn't printed yet. The player sees its layer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Options {
    /// The position of the layer.
    pub layer: usize,
    pub place: Place,
    /// Whether some answer has this there, for everything that the layer can hold. `None` as long as
    /// nobody knows. An entry of `None` leaves the place empty.
    pub all: Vec<(Option<Entry>, Option<bool>)>,
}

/// Goes through everything that can stand somewhere. `hear` gets what is known whenever there is
/// more, so the caller can show it at once. In the end it says why it stopped, if it had to. What is
/// known by then stays true.
///
/// Each of the possibilities was seen in a whole answer, which the checker confirmed. Those of two
/// places needn't go together.
///
/// # Panics
/// When there is a mistake in the engine: the solver and the checker don't agree.
pub fn possible(
    puzzle: &Puzzle,
    stop: &dyn Fn() -> bool,
    hear: &mut dyn FnMut(&[Options]),
) -> (Vec<Options>, Option<Halted>) {
    let mut told = open(puzzle);
    let translation = match translate(puzzle, true, stop) {
        Ok(translation) => translation,
        Err(why) => return (told, Some(why)),
    };
    let mut questions = vec![];
    let mut about = vec![];
    for (i, Options { layer, place, all }) in told.iter().enumerate() {
        for (k, &(entry, _)) in all.iter().enumerate() {
            questions.push(translation.says(*layer, place.index, entry));
            about.push((i, k));
        }
    }
    let mut halted = None;
    let mut listen = |heard: Heard| {
        match heard {
            Heard::Never(question) => {
                let (i, k) = about[question];
                told[i].all[k].1 = Some(false);
            }
            Heard::Found(found) => {
                let answer = match confirmed(puzzle, translation.read(found), stop) {
                    Ok(answer) => answer,
                    Err(why) => {
                        halted = Some(why);
                        return false;
                    }
                };
                for Options { layer, place, all } in &mut told {
                    let own = answer.at(*layer, place.index);
                    let one = all.iter_mut().find(|(entry, _)| *entry == own);
                    one.expect("an answer has what the layer can hold").1 = Some(true);
                }
            }
        }
        hear(&told);
        true
    };
    let is_done = makes_sense(solve_each(
        &translation.model,
        &questions,
        stop,
        &mut listen,
    ));
    let why = halted.or((!is_done).then_some(STOPPED));
    (told, why)
}

/// Every place that the player fills, with nothing known.
fn open(puzzle: &Puzzle) -> Vec<Options> {
    let seen = puzzle.layers().iter().filter(|layer| !layer.hidden);
    let all = seen.flat_map(|layer| {
        let open = layer.places().filter(|p| layer.known[p.index].is_none());
        open.map(|place| Options {
            layer: layer.index,
            place,
            all: layer.options().into_iter().map(|one| (one, None)).collect(),
        })
    });
    all.collect()
}
