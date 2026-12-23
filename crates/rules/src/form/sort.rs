use super::puzzle::Puzzle;
use crate::grids::Spot;

/// What kind of thing a place is. A side is never taken for a cell.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Kind {
    Spot(Spot),
    Direction,
    Line,
    /// An item of this set, such as a cage. The number is the position of the set in the file.
    Item(usize),
    /// One of these areas.
    Area(usize),
    Puzzle,
}

impl Kind {
    pub const CELL: Self = Self::Spot(Spot::Cell);
    pub const SIDE: Self = Self::Spot(Spot::Side);

    /// What a single one is called: `cell`, or `cage` for an item of that set.
    pub fn word(self, puzzle: &Puzzle) -> &str {
        match self {
            Self::Spot(spot) => spot.word(),
            Self::Direction => "direction",
            Self::Line => "line",
            Self::Item(set) => &puzzle.sets[set].name,
            Self::Area(areas) => &puzzle.areas[areas].name,
            Self::Puzzle => "puzzle",
        }
    }
}

/// What a part of a rule stands for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sort {
    Number,
    Truth,
    Place(Kind),
    Places(Kind),
}

impl Sort {
    #[must_use]
    pub fn kind(self) -> Option<Kind> {
        match self {
            Self::Place(kind) | Self::Places(kind) => Some(kind),
            Self::Number | Self::Truth => None,
        }
    }
    /// One of these places.
    #[must_use]
    pub fn single(self) -> Self {
        self.kind().map_or(self, Self::Place)
    }

    /// `a number`, `a cell`, `cells`, `every cage`.
    pub fn describe(self, puzzle: &Puzzle) -> String {
        let named = |kind: Kind| matches!(kind, Kind::Item(_) | Kind::Area(_));
        match self {
            Self::Number => "a number".into(),
            Self::Truth => "a yes or no".into(),
            Self::Place(Kind::Puzzle) | Self::Places(Kind::Puzzle) => "the puzzle".into(),
            Self::Place(kind) => format!("a {}", kind.word(puzzle)),
            Self::Places(kind) if named(kind) => format!("every {}", kind.word(puzzle)),
            Self::Places(kind) => format!("{}s", kind.word(puzzle)),
        }
    }
}
