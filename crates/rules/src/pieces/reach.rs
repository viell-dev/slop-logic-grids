//! Pieces that go from place to place by steps that the rule describes.
use super::Meaning;
use super::touching::{TOUCH, fits, touching};
use crate::form::{Given, Kind, Place, Slot, Sort};
use crate::walk::{Ask, Member, Mode, Result, Step, Value, ValueOf, Way, bind};

type Gives = std::result::Result<Sort, String>;

/// Where one starts, by the number of the place, and every step that the rule may allow.
struct GoingOn<T> {
    kind: Kind,
    start: Vec<T>,
    steps: Vec<Step<T>>,
}

fn going_on<M: Mode>(ask: &Ask<M>, how: Option<&str>) -> Result<GoingOn<M::Truth>> {
    let &Ask {
        walker,
        mode,
        node,
        env,
        ..
    } = ask;
    let puzzle = walker.puzzle;
    let Some(kind @ Kind::Spot(spot)) = node.tree(2).sort.kind() else {
        unreachable!("the reader has made sure that these places touch each other");
    };
    let mut start = vec![mode.truth(false); puzzle.count(kind)];
    for Member { place, on } in ask.places(2)? {
        start[place.index] = mode.or(&[start[place.index].clone(), on])?;
    }
    let mut steps = vec![];
    for (from, next) in touching(&puzzle.grid, spot, how).iter().enumerate() {
        let first = bind(env, node.new_name(0), Place { kind, index: from });
        for &to in next {
            let both = bind(&first, node.new_name(1), Place { kind, index: to });
            let holds = walker.truth(node.tree(3), &both, Way::Asked)?;
            steps.push(Step { from, to, holds });
        }
    }
    Ok(GoingOn { kind, start, steps })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reach;
impl Meaning for Reach {
    const TAKES: &'static [Slot] = &[
        Slot::new_name(2),
        Slot::new_name(2),
        Slot::AMONG,
        Slot::TRUTH,
        TOUCH,
    ];
    fn name(self) -> &'static str {
        "reach"
    }
    fn say(self) -> &'static str {
        "everything reached from {2} by steps from {0} to {1}{4: } where {3}"
    }
    fn gives(self, given: &Given) -> Gives {
        fits(given.kind(2), given.word(4)).map(|()| Sort::Places(given.kind(2)))
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            env,
            ..
        } = ask;
        walker.once(node, env, Way::Asked, || {
            let GoingOn { kind, start, steps } = going_on(ask, node.word(4))?;
            let reached = mode.reached(&start, &steps)?.into_iter().enumerate();
            let member = |(index, on)| Member {
                place: Place { kind, index },
                on,
            };
            Ok(Value::Places(reached.map(member).collect()))
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Steps;
impl Meaning for Steps {
    const TAKES: &'static [Slot] = &[
        Slot::new_name(2),
        Slot::new_name(2),
        Slot::AMONG,
        Slot::TRUTH,
        Slot::PLACE.outside(),
        TOUCH,
    ];
    fn name(self) -> &'static str {
        "steps"
    }
    fn say(self) -> &'static str {
        "the fewest steps from {2} to {4}, going from {0} to {1}{5: } where {3}"
    }
    fn gives(self, given: &Given) -> Gives {
        if given.kind(2) != given.kind(4) {
            let (start, to) = (given.describe(2), given.describe(4));
            return Err(format!("Steps from {start} never lead to {to}."));
        }
        fits(given.kind(2), given.word(5)).map(|()| Sort::Number)
    }
    /// The steps to all places are counted at once, so it doesn't matter for them which one is asked
    /// for.
    fn leaves_out(self) -> Option<usize> {
        Some(4)
    }
    fn mean<M: Mode>(self, ask: &Ask<M>) -> Result<ValueOf<M>> {
        let &Ask {
            walker,
            mode,
            node,
            env,
            ..
        } = ask;
        let far = walker.distances_once(node, env, || {
            let GoingOn { start, steps, .. } = going_on(ask, node.word(5))?;
            mode.distances(&start, &steps)
        })?;
        let to = ask.place(4)?;
        Ok(Value::Number(far[to.index].clone()))
    }
}
