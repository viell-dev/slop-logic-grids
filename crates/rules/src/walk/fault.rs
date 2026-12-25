//! Finds the part of a rule that it comes down to when an answer breaks it.
use super::mode::{Mode, Result, Way};
use super::walker::{Ask, Walker, bind};
use crate::form::{Is, Node, Place, Rule};

/// What is wrong where an answer breaks a rule.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fault {
    /// The way there from what the rule demands. Each step names a part by its position, and tells
    /// whether that should hold. It shouldn't inside of a "not".
    pub path: Vec<(usize, bool)>,
    pub seen: Seen,
    /// The places that made it fail, apart from the one that the rule is about.
    pub places: Vec<Place>,
}

/// What the answer has there.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Seen {
    /// Nothing that can be told by numbers.
    Nothing,
    /// The two numbers that are compared, where some can be missing. `open` are those that depend on
    /// the answer.
    Numbers {
        are: [Option<i64>; 2],
        open: [bool; 2],
    },
    /// Which of two conditions hold.
    Truths([bool; 2]),
    /// A number that comes more than once.
    Repeated(i64),
}

impl Fault {
    pub(crate) fn here(seen: Seen, places: Vec<Place>) -> Self {
        Self {
            path: vec![],
            seen,
            places,
        }
    }
    fn inside(mut self, part: usize, wanted: bool) -> Self {
        self.path.insert(0, (part, wanted));
        self
    }
}

impl<M: Mode> Ask<'_, M> {
    /// The fault of a part that should hold and doesn't, or the other way round.
    pub(crate) fn fault(&self, k: usize, wanted: bool) -> Result<Fault> {
        let fault = self.walker.fault(self.node.tree(k), self.env, wanted)?;
        Ok(fault.inside(k, wanted))
    }
    /// The same for the last part of a piece that goes through places: at the first of them where
    /// that isn't as wanted.
    pub(crate) fn fault_among(&self, wanted: bool) -> Result<Option<Fault>> {
        let (name, among, says) = (self.node.new_name(0), self.node.tree(1), self.node.tree(2));
        for member in self.walker.places(among, self.env)? {
            let inside = bind(self.env, name, member.place);
            let holds = self.walker.truth(says, &inside, Way::Asked)?;
            let is = [&member.on, &holds].map(|one| self.mode.known(one));
            if is == [Some(true), Some(!wanted)] {
                let mut fault = self.walker.fault(says, &inside, wanted)?;
                fault.places.insert(0, member.place);
                return Ok(Some(fault.inside(2, wanted)));
            }
        }
        Ok(None)
    }
}

impl<M: Mode> Walker<'_, M> {
    fn fault(&self, node: &Node, env: &[Place], wanted: bool) -> Result<Fault> {
        let Is::Piece { piece, .. } = node.is else {
            return Ok(Fault::here(Seen::Nothing, vec![]));
        };
        let ask = Ask {
            walker: self,
            mode: self.mode,
            node,
            env,
            way: Way::Asked,
        };
        piece.fault(&ask, wanted)
    }
    /// Tells what is wrong where a rule is broken. There is no place if it speaks about the whole
    /// puzzle.
    pub fn fault_of(&self, rule: &Rule, place: Option<Place>) -> Result<Fault> {
        self.fault(&rule.must, place.as_slice(), true)
    }
}
