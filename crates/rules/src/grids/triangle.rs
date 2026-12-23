use super::Spot;
use super::pattern::{At, Axis, Id, Pattern, Stretch, Table};

/// Corners are `v:q,r`: q steps to the right, then r steps down to the right. Cells come in pairs.
/// `f:q,r,L` hangs from its flat side, and `f:q,r,R` beside it stands on one.
pub struct Triangle;

const HANGS: i32 = 0;
const STANDS: i32 = 1;
/// The sides of the cell that hangs: the flat one, the left one, and the one that both cells share.
const FLAT: i32 = 0;
const LEFT: i32 = 1;
const SHARED: i32 = 2;

static AXES: [Axis; 3] = [
    Axis {
        family: "row",
        ahead: "right",
        back: "left",
        lane: |[_, r, _]| r,
        along: |[q, _, half]| 2 * q + half,
    },
    Axis {
        family: "falling strip",
        ahead: "down right",
        back: "up left",
        lane: |[q, ..]| q,
        along: |[_, r, half]| 2 * r + half,
    },
    Axis {
        family: "rising strip",
        ahead: "up right",
        back: "down left",
        lane: |[q, r, half]| q + r + half,
        along: |[q, _, half]| 2 * q + half,
    },
];

impl Pattern for Triangle {
    fn name(&self) -> &'static str {
        "triangle"
    }
    fn spell(&self, spot: Spot, [q, r, which]: Id) -> String {
        match spot {
            Spot::Cell => format!("f:{q},{r},{}", if which == HANGS { "L" } else { "R" }),
            Spot::Side => format!(
                "e:{q},{r},{}",
                ["N", "W", "E"][which.unsigned_abs() as usize]
            ),
            Spot::Corner => format!("v:{q},{r}"),
        }
    }

    fn corners(&self, [q, r, half]: Id) -> Vec<Id> {
        let own = if half == HANGS {
            [q, r, 0]
        } else {
            [q + 1, r + 1, 0]
        };
        let [right, below] = [[q + 1, r, 0], [q, r + 1, 0]];
        if half == HANGS {
            vec![own, right, below]
        } else {
            vec![right, own, below]
        }
    }
    fn sides(&self, [q, r, half]: Id) -> Vec<Id> {
        if half == HANGS {
            vec![[q, r, FLAT], [q, r, SHARED], [q, r, LEFT]]
        } else {
            vec![[q + 1, r, LEFT], [q, r + 1, FLAT], [q, r, SHARED]]
        }
    }
    fn ends(&self, [q, r, which]: Id) -> [Id; 2] {
        match which {
            FLAT => [[q, r, 0], [q + 1, r, 0]],
            LEFT => [[q, r, 0], [q, r + 1, 0]],
            _ => [[q + 1, r, 0], [q, r + 1, 0]],
        }
    }
    fn beside(&self, [q, r, which]: Id) -> [Id; 2] {
        match which {
            FLAT => [[q, r - 1, STANDS], [q, r, HANGS]],
            LEFT => [[q - 1, r, STANDS], [q, r, HANGS]],
            _ => [[q, r, HANGS], [q, r, STANDS]],
        }
    }
    fn around(&self, [q, r, _]: Id) -> Vec<Id> {
        vec![
            [q, r, HANGS],
            [q - 1, r, STANDS],
            [q - 1, r, HANGS],
            [q - 1, r - 1, STANDS],
            [q, r - 1, HANGS],
            [q, r - 1, STANDS],
        ]
    }

    fn axes(&self) -> &'static [Axis] {
        &AXES
    }
    fn at(&self, [q, r, _]: Id) -> At {
        [q, r]
    }
    /// By a sixth: right becomes down to the right, and that becomes down to the left.
    fn turn(&self) -> Table {
        [[0, -1], [1, 1]]
    }
    fn flip(&self) -> Table {
        [[0, 1], [1, 0]]
    }

    fn cell(&self, line: i32, at: i32) -> Id {
        [at.div_euclid(2), line, at.rem_euclid(2)]
    }
    /// One large triangle that stands on a side of `wide` cells, or only its lowest `high` rows.
    fn board(&self, wide: i32, high: i32) -> Vec<Stretch> {
        let rows = wide - wide.min(high)..wide;
        rows.map(|r| [r, 2 * (wide - 1 - r) + 1, 2 * (wide - 1) + 1])
            .collect()
    }
}
