//! Tells which wishes can't all come true, when a model has no answer with all of them.
use crate::watch::{Stopped, Watch};
use crate::{Invalid, Literal, Model, STEPS, Search};

/// Why there is no answer in which all wishes come true.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Clash {
    /// There is one.
    Nothing,
    Between {
        /// Wishes that can't all come true together. None are left if the model has no answer at all.
        literals: Vec<Literal>,
        /// Whether all the others can come true if any one of these doesn't, and no group of them
        /// can be left out as a whole. Otherwise the search was stopped, and there can be fewer.
        least: bool,
    },
    /// The search was stopped before anything was found out.
    Unknown,
}

/// Looks for a few literals that can't all hold together in any answer. They come in groups. As few
/// groups as possible are more important than few literals.
///
/// # Errors
/// When the model names something that it doesn't have.
///
/// # Panics
/// When a wish names something that the model doesn't have.
pub fn clash(
    model: &Model,
    groups: &[Vec<Literal>],
    stop: &dyn Fn() -> bool,
) -> Result<Clash, Invalid> {
    model.check()?;
    let mut wishes = groups.iter().flatten();
    assert!(
        wishes.all(|p| (1..=model.bools).contains(&p.abs())),
        "a wish for something that the model doesn't have"
    );
    let mut found = None;
    let done = look(model, groups, &Watch::new(stop, STEPS), &mut found);
    Ok(match (done, found) {
        (Err(Stopped), None) => Clash::Unknown,
        (Ok(()), None) => Clash::Nothing,
        (done, Some(literals)) => Clash::Between {
            literals,
            least: done.is_ok(),
        },
    })
}

/// Keeps the fewest literals that were found so far in `found`.
pub(crate) fn look(
    model: &Model,
    groups: &[Vec<Literal>],
    watch: &Watch,
    found: &mut Option<Vec<Literal>>,
) -> Result<(), Stopped> {
    let mut search = Search::new(model, watch)?;
    let all = groups.concat();
    if search.ask(&all)? {
        return Ok(());
    }
    let mut left = search.why(&all);
    *found = Some(left.clone());

    // Leaving out a group can need more of the others than before, so those are asked for whole.
    let blamed = |left: &[Literal], group: &[Literal]| group.iter().any(|p| left.contains(p));
    let mut kept: Vec<_> = groups.iter().filter(|group| blamed(&left, group)).collect();
    let mut k = 0;
    while k < kept.len() {
        let group = kept.remove(k);
        let others: Vec<_> = kept.iter().copied().flatten().copied().collect();
        if search.ask(&others)? {
            kept.insert(k, group);
            k += 1;
        } else {
            left = search.why(&others);
            kept.retain(|group| blamed(&left, group));
            *found = Some(left.clone());
        }
    }

    let mut k = 0;
    while k < left.len() {
        let mut others = left.clone();
        others.remove(k);
        if search.ask(&others)? {
            k += 1;
        } else {
            left = search.why(&others);
            *found = Some(left.clone());
        }
    }
    Ok(())
}
