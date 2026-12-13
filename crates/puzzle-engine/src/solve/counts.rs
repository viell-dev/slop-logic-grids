//! What the count clues ask of the search for colorings.
//!
//! A count clue reads only the set of its cells, so a row, a column, and a
//! path are alike here, and the order and the drawing of a path are gone. Each
//! clue becomes a *tally*: a set of cells and the number of them that must be
//! blue. A clue that counts yellow asks for the rest of its cells to be blue.
//!
//! The ties between cells decide how a tally is followed. Cells tied through
//! relations or the alternating rule take their colors together, so each such
//! group gives a tally one of two numbers of blue cells, one for each color of
//! the group's *lead* cell. A group whose two numbers are the same, such as
//! two cells that must differ, leaves the tally nothing to decide. The groups
//! still without a color must then add up to what the tally still needs, which
//! is a question about sums of a few small numbers and never about the ways of
//! placing colors along a path. Whatever every such sum agrees on is colored
//! at once, so a tally on its own never leads the search astray, however long
//! its path is.
//!
//! Tallies that share cells are followed one at a time. Where one holds every
//! cell of another, the cells left over have a tally of their own, which is
//! added before the search begins: nested clues that cannot both be met would
//! otherwise be found out only by trying their colorings.

use super::{CellSet, Coloring, Pairs, indices};
use crate::puzzle::{CellId, Color, CountClue, CountTarget, Grid, MAX_PATH_CELLS, Puzzle};

/// A set of tallies, one bit per tally.
pub(super) type TallySet = u128;

/// The most tallies a search keeps: the count clues and what follows from
/// pairs of them. Further consequences are left to the search.
const MAX_TALLIES: usize = TallySet::BITS as usize;

/// The most cells one tally can have. A clue counts a row, a column, or a
/// path, and the longest of those is the longest path whatever the size of
/// the board; what follows from two clues counts some of the cells of one.
const MAX_TALLY_CELLS: usize = MAX_PATH_CELLS;

/// The cells of one tally that take their colors together.
struct Group {
    /// The cell that stands for the group. Coloring any cell of the group
    /// colors them all, so the group has a color exactly when this cell has.
    lead: usize,
    /// The number of the tally's cells that take the color of the lead.
    with: u32,
    /// The number of the tally's cells that take the other color.
    against: u32,
}

/// A set of cells with the number of them that must be blue.
struct Tally<S> {
    cells: S,
    blue: u32,
    /// The groups of tied cells that `cells` meets. No two share a cell, and
    /// together they hold all of `cells`.
    groups: Vec<Group>,
}

/// The tallies of a puzzle.
pub(super) struct Tallies<S> {
    tallies: Vec<Tally<S>>,
    /// For each cell, the tallies that count it.
    counting: Vec<TallySet>,
}

impl<S: CellSet> Tallies<S> {
    /// No tallies at all on a board of `cells` cell IDs, which leaves a
    /// search exactly as it was without them.
    pub(super) fn none(cells: usize) -> Self {
        Self {
            tallies: Vec::new(),
            counting: vec![0; cells],
        }
    }

    /// Reads the count clues of `puzzle`, or returns nothing when they rule
    /// out every coloring before any search: a count above the cells of its
    /// target, two totals for the same cells, a part asked to hold more than
    /// the whole, or cells tied into a contradiction.
    pub(super) fn new(puzzle: &Puzzle, pairs: &Pairs<S>) -> Option<Self> {
        let grid = puzzle.grid();
        let mut asked: Vec<(S, u32)> = Vec::new();
        for clue in puzzle.counts() {
            let cells: S = counted(grid, clue);
            let count = u32::from(clue.count());
            let blue = match clue.color() {
                Color::Blue => count,
                Color::Yellow => cells.count().checked_sub(count)?,
            };
            note(&mut asked, cells, blue)?;
        }
        // The cells a tally has beyond those of a tally inside it hold the
        // difference of the two. Each new tally is compared with the earlier
        // ones in turn, so what follows from it is found as well.
        let mut next = 1;
        while next < asked.len() {
            for earlier in 0..next {
                let pair = [asked[earlier], asked[next]];
                for (inner, outer) in [(pair[0], pair[1]), (pair[1], pair[0])] {
                    if inner.0.within(outer.0) {
                        note(
                            &mut asked,
                            outer.0 & !inner.0,
                            outer.1.checked_sub(inner.1)?,
                        )?;
                    }
                }
            }
            next += 1;
        }

        let mut tallies: Vec<Tally<S>> = asked
            .into_iter()
            .map(|(cells, blue)| Tally {
                cells,
                blue,
                groups: Vec::new(),
            })
            .collect();
        let counted = tallies
            .iter()
            .fold(S::EMPTY, |all, tally| all | tally.cells);
        let mut grouped = S::EMPTY;
        for lead in indices(counted) {
            if grouped.has(lead) {
                continue;
            }
            // Painting one cell of a group paints all of it, and fails when
            // its ties contradict one another.
            let mut group = Coloring::NONE;
            if !group.paint(lead, Color::Blue, pairs) {
                return None;
            }
            grouped |= group.decided();
            for tally in &mut tallies {
                let with = (tally.cells & group.blue).count();
                let against = (tally.cells & group.yellow).count();
                if with + against != 0 {
                    tally.groups.push(Group {
                        lead,
                        with,
                        against,
                    });
                }
            }
        }

        let mut counting = vec![0; pairs.same.len()];
        for (index, tally) in tallies.iter().enumerate() {
            for cell in indices(tally.cells) {
                counting[cell] |= 1 << index;
            }
        }
        Some(Self { tallies, counting })
    }

    /// Every tally, for a first look at each.
    pub(super) fn all(&self) -> TallySet {
        match self.tallies.len() {
            MAX_TALLIES => TallySet::MAX,
            count => (1 << count) - 1,
        }
    }

    /// The tallies that count `cell`.
    pub(super) fn counting(&self, cell: usize) -> TallySet {
        self.counting[cell]
    }

    /// An exact total for these cells, including one implied by nested targets.
    pub(super) fn blue_total(&self, cells: S) -> Option<u32> {
        self.tallies
            .iter()
            .find(|tally| tally.cells == cells)
            .map(|tally| tally.blue)
    }

    /// What tally `index` settles in a partial coloring: the lead cells that
    /// must be blue and those that must be yellow, as two sets of cells.
    /// Returns nothing when no coloring of the cells still open gives the
    /// tally its number.
    pub(super) fn follow(&self, index: usize, colors: &Coloring<S>) -> Option<(S, S)> {
        let tally = &self.tallies[index];
        let decided = colors.decided();
        // The blue cells the tally has at least: those colored already, and
        // the smaller of the two numbers each open group can give.
        let mut least = (tally.cells & colors.blue).count();
        // The open groups whose color matters: the lead, how many more blue
        // cells the group's larger number gives, and whether a blue lead
        // gives the larger. A tally has at most 64 cells, and so at most 64
        // groups.
        let mut swings = [(0_usize, 0_u32, false); MAX_TALLY_CELLS];
        // The sums of extra blue cells the first so many of those groups can
        // give, one bit per sum. A tally has at most 64 cells, so no sum is
        // above 64.
        let mut reach = [1_u128; MAX_TALLY_CELLS + 1];
        let mut count = 0;
        for group in &tally.groups {
            if decided.has(group.lead) {
                continue;
            }
            least += group.with.min(group.against);
            let extra = group.with.abs_diff(group.against);
            if extra != 0 {
                swings[count] = (group.lead, extra, group.with > group.against);
                reach[count + 1] = reach[count] | reach[count] << extra;
                count += 1;
            }
        }
        let needed = tally.blue.checked_sub(least)?;
        if reach[count] >> needed & 1 == 0 {
            return None;
        }

        // Whether the groups before one and the groups after it can give
        // `total` extra blue cells between them: some sum of the first and
        // the rest of `total` from the second. Turning the second set around
        // lines each sum up with what it leaves of `total`.
        let together = |before: u128, after: u128, total: u32| {
            before & (after << (u128::BITS - 1 - total)).reverse_bits() != 0
        };
        let (mut blue, mut yellow) = (S::EMPTY, S::EMPTY);
        let mut after = 1_u128;
        for (&(lead, extra, blue_gives_more), &before) in
            swings[..count].iter().zip(&reach[..count]).rev()
        {
            let fewer = together(before, after, needed);
            let more = needed >= extra && together(before, after, needed - extra);
            match (fewer, more) {
                (true, true) => {}
                // Only one of the group's two numbers leaves the others a
                // sum that fits.
                (true, false) | (false, true) => {
                    if more == blue_gives_more {
                        blue |= S::of(lead);
                    } else {
                        yellow |= S::of(lead);
                    }
                }
                // Some choice of numbers reaches the sum, as found above, and
                // that choice has a number for this group.
                (false, false) => return None,
            }
            after |= after << extra;
        }
        Some((blue, yellow))
    }

    /// The lead of a group whose color some tally still depends on, taken
    /// from the tally with the fewest such groups, or nothing when every
    /// tally has its number whatever colors the open cells take.
    pub(super) fn open_cell(&self, colors: &Coloring<S>) -> Option<usize> {
        let decided = colors.decided();
        let open = self.tallies.iter().filter_map(|tally| {
            let mut swings = tally
                .groups
                .iter()
                .filter(|group| !decided.has(group.lead) && group.with != group.against);
            let first = swings.next()?;
            Some((swings.count(), first.lead))
        });
        open.min_by_key(|&(others, _)| others).map(|(_, lead)| lead)
    }
}

/// The cells a clue counts, each once. Holes in a row or column are left out.
fn counted<S: CellSet>(grid: &Grid, clue: &CountClue) -> S {
    let set = |cells: &mut dyn Iterator<Item = CellId>| {
        cells
            .filter(|&cell| grid.is_active(cell))
            .fold(S::EMPTY, |set, cell| set | S::of(usize::from(cell)))
    };
    match clue.target() {
        &CountTarget::Row(row) => set(&mut grid.row_cells(row)),
        &CountTarget::Column(column) => set(&mut grid.column_cells(column)),
        CountTarget::Path(cells) => set(&mut cells.iter().copied()),
    }
}

/// Adds a tally of `blue` blue cells among `cells` to `asked`, unless it is
/// there already. Returns nothing when it cannot be met: the cells are fewer
/// than the number, or they have been asked for another number.
fn note<S: CellSet>(asked: &mut Vec<(S, u32)>, cells: S, blue: u32) -> Option<()> {
    if blue > cells.count() {
        return None;
    }
    if let Some(&(_, listed)) = asked.iter().find(|&&(listed, _)| listed == cells) {
        return (listed == blue).then_some(());
    }
    // No cells hold no blue ones, which asks for nothing.
    if !cells.is_empty() && asked.len() < MAX_TALLIES {
        asked.push((cells, blue));
    }
    Some(())
}
