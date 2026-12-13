//! What the path conditions ask of the search for colorings.
//!
//! A step of a path compares the colors of two cells, so it either holds or
//! fails exactly as a relation between those cells would. A condition is one
//! of two things once its negation is carried down to its steps:
//!
//! - *Every* step must come out one way: an unnegated "all" needs every step
//!   to match, and a negated "any" needs every step to fail. Each step is
//!   then a tie between its two cells, no different from a relation, and the
//!   condition joins the [`Pairs`] before the search begins.
//! - *Some* step must come out one way: an unnegated "any" needs a step that
//!   matches, and a negated "all" needs a step that fails. The condition is
//!   then a *clause*: a list of ties of which at least one must hold.
//!
//! The ties already known settle some steps of a clause before any cell has
//! a color. A step between two cells of one group of tied cells holds or
//! fails whatever colors the group takes, so it either meets the clause for
//! good or drops out of it. A clause left with one step is that tie, which
//! may settle steps of other clauses in turn, and a clause left with none
//! rules out every coloring. Two steps that tie the same two groups in
//! opposite ways cannot both fail, so their clause asks for nothing.
//!
//! During the search a clause is met as soon as one of its steps holds
//! between two colored cells. When every other step has failed, the last one
//! must hold, and it colors its second cell as soon as its first has a
//! color. The search never lists the colorings of a path: it tries a color
//! on one cell of a clause only while no step of the clause holds yet, and
//! the cells of a met clause are left to whatever else asks about them.

use super::{CellSet, Coloring, Pairs, indices};
use crate::puzzle::{ChainClue, ChainJoin, Color, Puzzle, Relation};

/// A set of clauses, one bit per clause. A puzzle has at most 64 path
/// conditions, and each gives one clause at most.
pub(super) type ClauseSet = u64;

/// One step of a clause: a tie between two cells that may hold or fail.
#[derive(Clone, Copy)]
struct Step {
    first: usize,
    second: usize,
    /// Whether the step holds when the two colors differ, and not when they
    /// are the same.
    differ: bool,
}

impl Step {
    /// Whether the step holds in `colors`, once both its cells have a color.
    fn holds<S: CellSet>(self, colors: &Coloring<S>) -> Option<bool> {
        let decided = colors.decided();
        if !(decided.has(self.first) && decided.has(self.second)) {
            return None;
        }
        let differ = colors.blue.has(self.first) != colors.blue.has(self.second);
        Some(differ == self.differ)
    }

    /// The cell and the color that make the step hold, once exactly one of
    /// its cells has a color: blue beside a blue cell that must be the same
    /// or beside a yellow cell that must differ, and yellow otherwise.
    fn completion<S: CellSet>(self, colors: &Coloring<S>) -> Option<(usize, Color)> {
        let decided = colors.decided();
        let (known, open) = match (decided.has(self.first), decided.has(self.second)) {
            (true, false) => (self.first, self.second),
            (false, true) => (self.second, self.first),
            _ => return None,
        };
        let known_is_blue = colors.blue.has(known);
        let color = if known_is_blue == self.differ {
            Color::Yellow
        } else {
            Color::Blue
        };
        Some((open, color))
    }
}

/// The steps of which at least one must hold.
struct Clause {
    steps: Vec<Step>,
}

/// How a clause stands in a partial coloring.
enum Standing {
    /// A step holds between two colored cells.
    Met,
    /// Every step has failed.
    Failed,
    /// No step holds yet, and this many may still. One of them is given,
    /// with a colored cell where one of them has one.
    Open(usize, Step),
}

impl Clause {
    fn standing<S: CellSet>(&self, colors: &Coloring<S>) -> Standing {
        let decided = colors.decided();
        let mut open = 0;
        let mut chosen: Option<Step> = None;
        for &step in &self.steps {
            match step.holds(colors) {
                Some(true) => return Standing::Met,
                Some(false) => {}
                None => {
                    open += 1;
                    let begun = decided.has(step.first) || decided.has(step.second);
                    if chosen.is_none() || begun {
                        chosen = Some(step);
                    }
                }
            }
        }
        chosen.map_or(Standing::Failed, |step| Standing::Open(open, step))
    }
}

/// The clauses of a puzzle.
pub(super) struct Clauses {
    clauses: Vec<Clause>,
    /// For each cell, the clauses with a step at it.
    touching: Vec<ClauseSet>,
}

impl Clauses {
    /// No clauses at all on a board of `cells` cell IDs, which leaves a
    /// search exactly as it was without them.
    pub(super) fn none(cells: usize) -> Self {
        Self {
            clauses: Vec::new(),
            touching: vec![0; cells],
        }
    }

    /// Reads the path conditions of `puzzle`. Those that tie cells are added
    /// to `pairs`, together with every clause the ties leave a single step,
    /// and the rest are kept as clauses. Returns nothing when the ties leave
    /// some clause no step that could hold, or contradict one another.
    pub(super) fn new<S: CellSet>(puzzle: &Puzzle, pairs: &mut Pairs<S>) -> Option<Self> {
        let cells = pairs.same.len();
        if puzzle.chains().is_empty() {
            return Some(Self::none(cells));
        }
        let mut clauses = Vec::new();
        for clue in puzzle.chains() {
            let steps = steps_of(clue);
            if asks_for_every_step(clue) {
                for step in steps {
                    pairs.tie(step.first, step.second, step.differ);
                }
            } else {
                clauses.push(Clause {
                    steps: steps.collect(),
                });
            }
        }

        // Each round reads the clauses against the ties known so far. A
        // clause that becomes a tie changes them, so the rest are read again.
        loop {
            let groups = Groups::new(&clauses, pairs)?;
            let mut tied = false;
            let mut kept = Vec::with_capacity(clauses.len());
            for clause in clauses {
                let steps = groups.reduce(&clause)?;
                match steps.as_slice() {
                    [] => {}
                    &[step] => {
                        pairs.tie(step.first, step.second, step.differ);
                        tied = true;
                    }
                    _ => kept.push(Clause { steps }),
                }
            }
            clauses = kept;
            if !tied {
                break;
            }
        }

        let mut touching = vec![0; cells];
        for (index, clause) in clauses.iter().enumerate() {
            for step in &clause.steps {
                touching[step.first] |= 1 << index;
                touching[step.second] |= 1 << index;
            }
        }
        Some(Self { clauses, touching })
    }

    /// Every clause, for a first look at each.
    pub(super) fn all(&self) -> ClauseSet {
        match self.clauses.len() {
            0 => 0,
            count => ClauseSet::MAX >> (ClauseSet::BITS as usize - count),
        }
    }

    /// The clauses with a step at `cell`.
    pub(super) fn touching(&self, cell: usize) -> ClauseSet {
        self.touching[cell]
    }

    /// What clause `index` settles in a partial coloring: the cells that
    /// must be blue and those that must be yellow, as two sets of cells.
    /// Returns nothing when every step of the clause has failed.
    pub(super) fn follow<S: CellSet>(&self, index: usize, colors: &Coloring<S>) -> Option<(S, S)> {
        match self.clauses[index].standing(colors) {
            Standing::Failed => None,
            // The last step left must hold. Its second cell takes the color
            // that makes it hold once its first has one; until then the tie
            // is between two open cells, which the search decides.
            Standing::Open(1, step) => Some(match step.completion(colors) {
                Some((cell, Color::Blue)) => (S::of(cell), S::EMPTY),
                Some((cell, Color::Yellow)) => (S::EMPTY, S::of(cell)),
                None => (S::EMPTY, S::EMPTY),
            }),
            Standing::Met | Standing::Open(..) => Some((S::EMPTY, S::EMPTY)),
        }
    }

    /// A cell without a color on which some clause still depends, taken from
    /// the clause with the fewest steps left that could hold, or nothing
    /// when every clause is met whatever colors the open cells take. The
    /// cell comes with the color that meets the clause at once, where one
    /// does: looking into that color first finds a coloring without walking
    /// the rest of the path.
    pub(super) fn open_cell<S: CellSet>(
        &self,
        colors: &Coloring<S>,
    ) -> Option<(usize, Option<Color>)> {
        let open = self
            .clauses
            .iter()
            .filter_map(|clause| match clause.standing(colors) {
                Standing::Open(count, step) => Some((count, step)),
                Standing::Met | Standing::Failed => None,
            });
        open.min_by_key(|&(count, _)| count).map(|(_, step)| {
            step.completion(colors)
                .map_or((step.first, None), |(cell, color)| (cell, Some(color)))
        })
    }
}

/// Whether the clue asks every one of its steps to come out one way, which
/// makes each of them a tie, and not just some step.
fn asks_for_every_step(clue: &ChainClue) -> bool {
    (clue.join() == ChainJoin::All) != clue.negate()
}

/// The steps of a clue as ties, each holding when the step comes out the
/// way the clue needs: matching its comparison, or failing it for a negated
/// clue.
fn steps_of(clue: &ChainClue) -> impl Iterator<Item = Step> + '_ {
    let ends = clue.cells().windows(2);
    ends.zip(clue.steps()).map(|(ends, &relation)| Step {
        first: usize::from(ends[0]),
        second: usize::from(ends[1]),
        differ: (relation == Relation::Different) != clue.negate(),
    })
}

/// The groups of tied cells that the clauses meet.
struct Groups<S> {
    /// For each cell of a clause, the cell that stands for its group.
    lead: Vec<usize>,
    /// The cells that take the other color than the lead of their group.
    against: S,
}

impl<S: CellSet> Groups<S> {
    /// Groups the cells of `clauses` by the ties of `pairs`, or returns
    /// nothing when the ties of a group contradict one another.
    fn new(clauses: &[Clause], pairs: &Pairs<S>) -> Option<Self> {
        let mut groups = Self {
            lead: vec![0; pairs.same.len()],
            against: S::EMPTY,
        };
        let cells = clauses
            .iter()
            .flat_map(|clause| &clause.steps)
            .fold(S::EMPTY, |cells, step| {
                cells | S::of(step.first) | S::of(step.second)
            });
        let mut grouped = S::EMPTY;
        for cell in indices(cells) {
            if grouped.has(cell) {
                continue;
            }
            // Painting one cell of a group paints all of it, and fails when
            // its ties contradict one another.
            let mut group = Coloring::NONE;
            if !group.paint(cell, Color::Blue, pairs) {
                return None;
            }
            grouped |= group.decided();
            groups.against |= group.yellow;
            for member in indices(group.decided()) {
                groups.lead[member] = cell;
            }
        }
        Some(groups)
    }

    /// The steps of `clause` that the ties leave open, each once. The list
    /// is empty when the clause is met whatever the colors: a step holds
    /// within one group, or two steps tie the same groups in opposite ways.
    /// Returns nothing when every step fails within its group.
    fn reduce(&self, clause: &Clause) -> Option<Vec<Step>> {
        // Each open step with the groups it ties and whether it holds when
        // the two leads differ.
        let mut open: Vec<(Step, (usize, usize, bool))> = Vec::new();
        for &step in &clause.steps {
            let (first, second) = (self.lead[step.first], self.lead[step.second]);
            let opposed = self.against.has(step.first) != self.against.has(step.second);
            let holds_apart = step.differ != opposed;
            if first == second {
                // Within a group the leads are one cell, which never differs
                // from itself.
                if !holds_apart {
                    return Some(Vec::new());
                }
                continue;
            }
            let tie = (first.min(second), first.max(second), holds_apart);
            let opposite = (tie.0, tie.1, !holds_apart);
            if open.iter().any(|&(_, other)| other == opposite) {
                return Some(Vec::new());
            }
            if open.iter().all(|&(_, other)| other != tie) {
                open.push((step, tie));
            }
        }
        if open.is_empty() {
            return None;
        }
        Some(open.into_iter().map(|(step, _)| step).collect())
    }
}
