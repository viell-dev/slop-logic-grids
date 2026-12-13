//! Sets of cells, one bit per cell ID, in the two widths the search runs at.
//!
//! Every search in this module is written once, over any [`CellSet`]. A
//! board that a document of versions 1 to 10 can describe has at most 64
//! cells, and its sets are single machine words, exactly as they were before
//! larger boards existed: the same search runs on it at the same speed and
//! spends the same nodes. A larger board takes the wider [`CellMask`], which
//! has a bit for every cell ID of the largest board. Nothing else differs
//! between the two, so a rule is never written or fixed for one size alone.

use std::ops::{BitAnd, BitAndAssign, BitOr, BitOrAssign, Not};

use super::Known;
use crate::puzzle::{CellMask, LEGACY_MAX_SIDE, MAX_SIDE};

/// A set of cells of one board.
pub(super) trait CellSet:
    Copy
    + Eq
    + BitAnd<Output = Self>
    + BitOr<Output = Self>
    + Not<Output = Self>
    + BitAndAssign
    + BitOrAssign
{
    /// The set without any cell.
    const EMPTY: Self;

    /// What a partial coloring knows about each line with a run clue. A
    /// search copies it at every choice, so it has room for the rows and
    /// columns of the largest board of its width and no more.
    type Lines: Copy + AsRef<[Known]> + AsMut<[Known]>;

    /// The lines of a coloring that knows nothing yet.
    const NO_LINES: Self::Lines;

    /// The nodes one look at a row or column takes from the budget while a
    /// choice is followed through.
    ///
    /// A board that fits one word has lines of at most 8 places, and
    /// following a choice through reads a handful of them, so it takes
    /// nothing, as it never has. On a larger board one choice can send the
    /// search over dozens of long lines again and again, and a budget that
    /// counted choices alone would bound the time by nothing a caller could
    /// plan with. There every look at a line takes a node too.
    const LINE_NODES: u64;

    /// How many cells the search for regions may walk over, in the
    /// look-aheads it makes at every choice, for one node of the budget, or
    /// 0 when walking takes nothing.
    ///
    /// A look-ahead asks what the cells still free can become: it floods
    /// them, or tries the shapes that could cover them. On a board that fits
    /// one word that is a few machine steps, and it takes nothing, as it
    /// never has. On a larger board one look-ahead can walk over hundreds of
    /// cells, each a set of several words, so there the walking is counted
    /// and paid for, for the same reason a look at a line is.
    const WALK_PER_NODE: u64;

    /// The set of one cell.
    fn of(cell: usize) -> Self;

    /// Whether the set holds `cell`.
    fn has(self, cell: usize) -> bool;

    /// Whether the set holds no cell.
    fn is_empty(self) -> bool;

    /// The number of cells in the set.
    fn count(self) -> u32;

    /// The lowest cell of the set, when it has one.
    fn lowest(self) -> Option<usize>;

    /// Whether the two sets share a cell.
    fn meets(self, other: Self) -> bool {
        !(self & other).is_empty()
    }

    /// Whether every cell of the set is a cell of `other`.
    fn within(self, other: Self) -> bool {
        (self & !other).is_empty()
    }
}

/// The cells of `set`, lowest first, as array indices.
pub(super) fn indices<S: CellSet>(mut set: S) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        let lowest = set.lowest()?;
        set &= !S::of(lowest);
        Some(lowest)
    })
}

impl CellSet for u64 {
    const EMPTY: Self = 0;

    type Lines = [Known; 2 * LEGACY_MAX_SIDE as usize];

    const NO_LINES: Self::Lines = [Known::NOTHING; 2 * LEGACY_MAX_SIDE as usize];

    const LINE_NODES: u64 = 0;

    const WALK_PER_NODE: u64 = 0;

    fn of(cell: usize) -> Self {
        1 << cell
    }

    fn has(self, cell: usize) -> bool {
        self >> cell & 1 == 1
    }

    fn is_empty(self) -> bool {
        self == 0
    }

    fn count(self) -> u32 {
        self.count_ones()
    }

    fn lowest(self) -> Option<usize> {
        (self != 0).then(|| self.trailing_zeros() as usize)
    }
}

impl CellSet for CellMask {
    const EMPTY: Self = Self::EMPTY;

    type Lines = [Known; 2 * MAX_SIDE as usize];

    const NO_LINES: Self::Lines = [Known::NOTHING; 2 * MAX_SIDE as usize];

    const LINE_NODES: u64 = 1;

    const WALK_PER_NODE: u64 = 64;

    fn of(cell: usize) -> Self {
        let mut set = Self::EMPTY;
        set.insert(cell);
        set
    }

    fn has(self, cell: usize) -> bool {
        self.contains(cell)
    }

    fn is_empty(self) -> bool {
        self.words.iter().all(|&word| word == 0)
    }

    fn count(self) -> u32 {
        self.words.iter().map(|word| word.count_ones()).sum()
    }

    fn lowest(self) -> Option<usize> {
        let (index, word) = (0..).zip(self.words).find(|&(_, word)| word != 0)?;
        Some(index * 64 + word.trailing_zeros() as usize)
    }
}

impl BitAnd for CellMask {
    type Output = Self;

    fn bitand(mut self, other: Self) -> Self {
        self &= other;
        self
    }
}

impl BitOr for CellMask {
    type Output = Self;

    fn bitor(mut self, other: Self) -> Self {
        self |= other;
        self
    }
}

impl BitAndAssign for CellMask {
    fn bitand_assign(&mut self, other: Self) {
        for (word, other) in self.words.iter_mut().zip(other.words) {
            *word &= other;
        }
    }
}

impl BitOrAssign for CellMask {
    fn bitor_assign(&mut self, other: Self) {
        for (word, other) in self.words.iter_mut().zip(other.words) {
            *word |= other;
        }
    }
}

impl Not for CellMask {
    type Output = Self;

    /// Every cell ID the set does not hold, IDs past the largest board
    /// included. A search only ever takes this together with a set of cells
    /// of its board.
    fn not(mut self) -> Self {
        for word in &mut self.words {
            *word = !*word;
        }
        self
    }
}

#[cfg(test)]
mod tests {
    use super::{CellSet, indices};
    use crate::puzzle::{CellMask, MAX_CELLS};

    /// The wide sets hold every cell ID of the largest board, and they do so
    /// across the ends of their words as within them.
    #[test]
    fn a_wide_set_has_a_bit_for_every_cell_of_the_largest_board() {
        let cells = [0, 1, 63, 64, 65, 127, 128, 255, 256, 511, 512, 623, 624];
        let set = cells
            .iter()
            .fold(CellMask::EMPTY, |set, &cell| set | CellMask::of(cell));
        assert_eq!(indices(set).collect::<Vec<_>>(), cells);
        assert_eq!(set.count(), 13);
        assert_eq!(set.lowest(), Some(0));
        for cell in 0..MAX_CELLS {
            assert_eq!(set.has(cell), cells.contains(&cell), "cell {cell}");
        }
        let high = set & !CellMask::of(0) & !CellMask::of(1);
        assert_eq!(high.lowest(), Some(63));
        assert_eq!((set & !high).count(), 2);
        assert!(CellMask::of(624).within(set) && !CellMask::of(622).meets(set));
        assert!((set & !set).is_empty() && !set.is_empty());
        assert!(!CellMask::of(624).has(MAX_CELLS + 64));
    }

    /// One word and several words answer every question alike.
    #[test]
    fn narrow_and_wide_sets_agree() {
        let cells = [0_usize, 5, 17, 31, 32, 62, 63];
        let narrow = cells.iter().fold(0_u64, |set, &cell| set | u64::of(cell));
        let wide = cells
            .iter()
            .fold(CellMask::EMPTY, |set, &cell| set | CellMask::of(cell));
        assert_eq!(
            indices(narrow).collect::<Vec<_>>(),
            indices(wide).collect::<Vec<_>>()
        );
        assert_eq!(narrow.count(), wide.count());
        assert_eq!(narrow.lowest(), wide.lowest());
        assert_eq!(u64::EMPTY.lowest(), CellMask::EMPTY.lowest());
        for cell in 0..64 {
            assert_eq!(narrow.has(cell), wide.has(cell));
        }
    }
}
