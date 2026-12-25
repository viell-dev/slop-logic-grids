//! Asks one model many questions, and looks at every answer for what it tells about the others.
use crate::watch::{Stopped, Watch};
use crate::{Answer, Invalid, Literal, Model, STEPS, Search};

/// So many questions are asked at once: is there an answer to any of them? Fewer make for more
/// searches that find nothing, and with more it takes longer until something is known.
const TOGETHER: usize = 16;

/// What came out about some questions.
#[derive(Clone, Copy, Debug)]
pub enum Heard<'a> {
    /// An answer. In it all literals of a question hold that nothing was known about, or of several
    /// such questions. The first one is just any answer.
    Found(&'a Answer),
    /// There is no answer in which all literals of the question at this position hold.
    Never(usize),
}

/// Tells for each of these questions whether all its literals hold together in some answer. `hear`
/// is told whatever is found out, as soon as it is, and says whether to go on. At the end it has
/// heard of every question. Gives whether it got there.
///
/// # Errors
/// When the model names something that it doesn't have.
///
/// # Panics
/// When a question names something that the model doesn't have.
pub fn solve_each(
    model: &Model,
    questions: &[Vec<Literal>],
    stop: &dyn Fn() -> bool,
    hear: &mut dyn FnMut(Heard) -> bool,
) -> Result<bool, Invalid> {
    model.check()?;
    let mut literals = questions.iter().flatten();
    assert!(
        literals.all(|p| (1..=model.bools).contains(&p.abs())),
        "a question about something that the model doesn't have"
    );
    Ok(ask_all(model, questions, &Watch::new(stop, STEPS), hear).is_ok())
}

fn ask_all(
    model: &Model,
    questions: &[Vec<Literal>],
    watch: &Watch,
    hear: &mut dyn FnMut(Heard) -> bool,
) -> Result<(), Stopped> {
    let mut hear = |heard: Heard| if hear(heard) { Ok(()) } else { Err(Stopped) };
    let mut search = Search::new(model, watch)?;
    let mut open: Vec<_> = (0..questions.len()).collect();
    let mut found = search.ask(&[])?;
    if !found {
        return open.into_iter().try_for_each(|k| hear(Heard::Never(k)));
    }
    let helpers: Vec<_> = questions.iter().map(|all| search.all_of(all)).collect();
    loop {
        if found {
            hear(Heard::Found(&search.answer()))?;
            open.retain(|&k| !questions[k].iter().all(|&p| search.on(p)));
        }
        if open.is_empty() {
            return Ok(());
        }
        let next = TOGETHER.min(open.len());
        let any_of: Vec<_> = open[..next].iter().map(|&k| helpers[k]).collect();
        found = search.ask_any(&any_of)?;
        if !found {
            for k in open.drain(..next) {
                search.rule_out(&questions[k]);
                hear(Heard::Never(k))?;
            }
        }
    }
}
