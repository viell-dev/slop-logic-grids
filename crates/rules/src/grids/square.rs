use super::Spot;
use super::pattern::{At, Axis, Id, Pattern, Stretch, Table};

/// Cells are `f:column,row`. The third number of a side tells whether it's the one above a cell or
/// the one to its left.
pub struct Square;

const ABOVE: i32 = 0;
const LEFT: i32 = 1;

static AXES: [Axis; 2] = [
    Axis {
        family: "row",
        ahead: "right",
        back: "left",
        lane: |[_, r, _]| r,
        along: |[c, ..]| c,
    },
    Axis {
        family: "column",
        ahead: "down",
        back: "up",
        lane: |[c, ..]| c,
        along: |[_, r, _]| r,
    },
];

impl Pattern for Square {
    fn name(&self) -> &'static str {
        "square"
    }
    fn spell(&self, spot: Spot, [c, r, which]: Id) -> String {
        match spot {
            Spot::Cell => format!("f:{c},{r}"),
            Spot::Side => format!("e:{c},{r},{}", if which == ABOVE { "N" } else { "W" }),
            Spot::Corner => format!("v:{c},{r}"),
        }
    }

    fn corners(&self, [c, r, _]: Id) -> Vec<Id> {
        vec![[c, r, 0], [c + 1, r, 0], [c + 1, r + 1, 0], [c, r + 1, 0]]
    }
    fn sides(&self, [c, r, _]: Id) -> Vec<Id> {
        vec![
            [c, r, ABOVE],
            [c + 1, r, LEFT],
            [c, r + 1, ABOVE],
            [c, r, LEFT],
        ]
    }
    fn ends(&self, [c, r, which]: Id) -> [Id; 2] {
        [
            [c, r, 0],
            if which == ABOVE {
                [c + 1, r, 0]
            } else {
                [c, r + 1, 0]
            },
        ]
    }
    fn beside(&self, [c, r, which]: Id) -> [Id; 2] {
        [
            if which == ABOVE {
                [c, r - 1, 0]
            } else {
                [c - 1, r, 0]
            },
            [c, r, 0],
        ]
    }
    fn around(&self, [c, r, _]: Id) -> Vec<Id> {
        vec![[c - 1, r - 1, 0], [c, r - 1, 0], [c, r, 0], [c - 1, r, 0]]
    }

    fn axes(&self) -> &'static [Axis] {
        &AXES
    }
    fn at(&self, [c, r, _]: Id) -> At {
        [c, r]
    }
    fn turn(&self) -> Table {
        [[0, -1], [1, 0]]
    }
    fn flip(&self) -> Table {
        [[-1, 0], [0, 1]]
    }

    fn cell(&self, line: i32, at: i32) -> Id {
        [at, line, 0]
    }
    fn board(&self, wide: i32, high: i32) -> Vec<Stretch> {
        (0..high).map(|r| [r, 0, wide - 1]).collect()
    }
}
