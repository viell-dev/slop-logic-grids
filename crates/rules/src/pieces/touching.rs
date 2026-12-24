//! The ways in which places touch each other.
use crate::form::{Gives, Kind, Slot, Words, missing_part, wrong};
use crate::grids::{Grid, Spot};

pub const BY_SIDE: &str = "by side";
pub const BY_SIDE_OR_CORNER: &str = "by side or corner";
const AT_A_CELL: &str = "at a cell";
const AT_A_CORNER: &str = "at a corner";
const ALONG_A_SIDE: &str = "along a side";

/// The first way is meant when none is named, except for sides.
fn ways(spot: Spot) -> &'static [&'static str] {
    match spot {
        Spot::Cell => &[BY_SIDE, BY_SIDE_OR_CORNER],
        Spot::Side => &[AT_A_CELL, AT_A_CORNER],
        Spot::Corner => &[ALONG_A_SIDE],
    }
}

pub const TOUCH: Slot = Slot::word(
    "way to touch",
    Words::These(&[
        BY_SIDE,
        BY_SIDE_OR_CORNER,
        AT_A_CELL,
        AT_A_CORNER,
        ALONG_A_SIDE,
    ]),
)
.optional();

/// Complains when places of this kind don't touch, or not in this way.
/// `at` is the position of the part that says how.
pub fn fits(kind: Kind, how: Option<&str>, at: usize) -> Gives<()> {
    let spot = match kind {
        Kind::Spot(spot) => spot,
        Kind::Direction | Kind::Line | Kind::Item(_) | Kind::Area(_) | Kind::Puzzle => {
            let word = match kind {
                Kind::Direction => "directions",
                Kind::Line => "lines",
                Kind::Item(_) => "items",
                Kind::Area(_) => "areas",
                _ => "the puzzle",
            };
            return wrong(format!(
                "Only cells, sides and corners touch each other, not {word}."
            ));
        }
    };
    let ways = ways(spot);
    let all = ways.join(" or ");
    match how {
        None if spot == Spot::Side => missing_part(
            at,
            format!("Sides can touch {all}. Say which one is meant."),
        ),
        Some(how) if !ways.contains(&how) => {
            let what = match spot {
                Spot::Cell => "Cells",
                Spot::Side => "Sides",
                Spot::Corner => "Corners",
            };
            wrong(format!("{what} touch {all}, not {how}."))
        }
        _ => Ok(()),
    }
}

/// The places that every place of this spot touches.
pub fn touching<'a>(grid: &'a Grid, spot: Spot, how: Option<&str>) -> &'a [Vec<usize>] {
    match how.unwrap_or(ways(spot)[0]) {
        BY_SIDE_OR_CORNER => &grid.near,
        AT_A_CELL => &grid.crossed,
        _ => &grid.at[spot][spot],
    }
}
