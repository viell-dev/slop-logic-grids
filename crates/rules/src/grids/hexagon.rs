use super::Spot;
use super::pattern::{At, Axis, Id, Pattern, Stretch, Table};

/// Cells are `f:q,r`: q steps to the right, then r steps down to the right. They stand on a corner.
/// Every corner is the top of a cell, `v:q,r,N`, or the bottom of one, `v:q,r,S`.
pub struct Hexagon;

const TOP: i32 = 0;
const BOTTOM: i32 = 1;
/// The sides of a cell from its left to its top right. The other three belong to its neighbours.
const LEFT: i32 = 0;
const TOP_LEFT: i32 = 1;
const TOP_RIGHT: i32 = 2;

static AXES: [Axis; 3] = [
    Axis {
        family: "row",
        ahead: "right",
        back: "left",
        lane: |[_, r, _]| r,
        along: |[q, ..]| q,
    },
    Axis {
        family: "falling strip",
        ahead: "down right",
        back: "up left",
        lane: |[q, ..]| q,
        along: |[_, r, _]| r,
    },
    Axis {
        family: "rising strip",
        ahead: "up right",
        back: "down left",
        lane: |[q, r, _]| q + r,
        along: |[q, ..]| q,
    },
];

impl Pattern for Hexagon {
    fn name(&self) -> &'static str {
        "hexagon"
    }
    fn spell(&self, spot: Spot, [q, r, which]: Id) -> String {
        let which = which.unsigned_abs() as usize;
        match spot {
            Spot::Cell => format!("f:{q},{r}"),
            Spot::Side => format!("e:{q},{r},{}", ["W", "NW", "NE"][which]),
            Spot::Corner => format!("v:{q},{r},{}", ["N", "S"][which]),
        }
    }

    fn corners(&self, [q, r, _]: Id) -> Vec<Id> {
        vec![
            [q, r, TOP],
            [q + 1, r - 1, BOTTOM],
            [q, r + 1, TOP],
            [q, r, BOTTOM],
            [q - 1, r + 1, TOP],
            [q, r - 1, BOTTOM],
        ]
    }
    fn sides(&self, [q, r, _]: Id) -> Vec<Id> {
        vec![
            [q, r, TOP_RIGHT],
            [q + 1, r, LEFT],
            [q, r + 1, TOP_LEFT],
            [q - 1, r + 1, TOP_RIGHT],
            [q, r, LEFT],
            [q, r, TOP_LEFT],
        ]
    }
    fn ends(&self, [q, r, which]: Id) -> [Id; 2] {
        match which {
            LEFT => [[q, r - 1, BOTTOM], [q - 1, r + 1, TOP]],
            TOP_LEFT => [[q, r - 1, BOTTOM], [q, r, TOP]],
            _ => [[q, r, TOP], [q + 1, r - 1, BOTTOM]],
        }
    }
    fn beside(&self, [q, r, which]: Id) -> [Id; 2] {
        let other = match which {
            LEFT => [q - 1, r, 0],
            TOP_LEFT => [q, r - 1, 0],
            _ => [q + 1, r - 1, 0],
        };
        [other, [q, r, 0]]
    }
    fn around(&self, [q, r, which]: Id) -> Vec<Id> {
        if which == TOP {
            vec![[q, r - 1, 0], [q + 1, r - 1, 0], [q, r, 0]]
        } else {
            vec![[q, r, 0], [q, r + 1, 0], [q - 1, r + 1, 0]]
        }
    }

    fn axes(&self) -> &'static [Axis] {
        &AXES
    }
    /// The first number counts steps up to the right, and the second one steps down, each as long as
    /// a side. The middle of a cell lies at `[2 * q + r, q + 2 * r]`.
    fn at(&self, [q, r, which]: Id) -> At {
        let down = if which == TOP { -1 } else { 1 };
        [2 * q + r, q + 2 * r + down]
    }
    /// By a sixth: up to the right becomes down to the right, and down becomes down to the left.
    fn turn(&self) -> Table {
        [[1, -1], [1, 0]]
    }
    fn flip(&self) -> Table {
        [[-1, 0], [-1, 1]]
    }

    fn cell(&self, line: i32, at: i32) -> Id {
        [at, line, 0]
    }
    /// One large hexagon, whose longest row has `wide` cells. It is in the middle, and every other
    /// row has one cell less than the one before it.
    fn board(&self, wide: i32, high: i32) -> Vec<Stretch> {
        let middle = (high.min(2 * wide - 1) - 1) / 2;
        let rows = (0..high.min(2 * wide - 1)).map(|r| {
            let first = (middle - r).max(0);
            [r, first, first + wide - (r - middle).abs() - 1]
        });
        rows.collect()
    }
}
