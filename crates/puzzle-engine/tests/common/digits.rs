//! A reference reading of digit puzzles for the tests, written from the
//! rules alone and sharing nothing with the engine. Boards are plain lists of
//! digits in row-major order, with zero for an empty cell.

use serde_json::{Value, json};

/// A digit puzzle as the tests see it.
#[derive(Clone, Debug)]
pub struct Reference {
    pub side: usize,
    pub boxed: bool,
    pub givens: Vec<(usize, u8)>,
    /// The custom groups of a version 12 puzzle in the order of its
    /// document, or nothing for a version 11 puzzle, which has no such list.
    pub groups: Option<Vec<Vec<usize>>>,
    /// The `rules.shading` of a version 13 puzzle, which may say there is
    /// none, or nothing for an earlier version, which has no such field.
    #[expect(
        clippy::option_option,
        reason = "the field is absent, null, or shading, as it is in the document"
    )]
    pub shading: Option<Option<Shading>>,
}

/// The run clues of a version 13 puzzle and the digits that shade.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Shading {
    /// The clue of each row from the top, nothing for a row without one.
    pub rows: Vec<Option<Vec<usize>>>,
    /// The clue of each column from the left.
    pub columns: Vec<Option<Vec<usize>>>,
    /// The digits whose cells are shaded, or nothing when the shading is an
    /// answer value of its own.
    pub digits: Option<Vec<u8>>,
}

impl Shading {
    /// Shading written out: each clue is the runs separated by spaces, `-`
    /// for a line without a clue, and an empty string for a line that must
    /// stay unshaded.
    pub fn written(rows: &[&str], columns: &[&str], digits: Option<&[u8]>) -> Self {
        let clues = |lines: &[&str]| {
            lines
                .iter()
                .map(|line| {
                    (*line != "-").then(|| {
                        line.split_whitespace()
                            .map(|run| run.parse().expect("a run length"))
                            .collect()
                    })
                })
                .collect()
        };
        Self {
            rows: clues(rows),
            columns: clues(columns),
            digits: digits.map(<[u8]>::to_vec),
        }
    }

    fn read(shading: &Value) -> Self {
        let clues = |name: &str| {
            let lines = shading[name].as_array().expect("clues");
            lines
                .iter()
                .map(|line| {
                    line.as_array().map(|runs| {
                        runs.iter()
                            .map(|run| {
                                usize::try_from(run.as_u64().expect("a run")).expect("small")
                            })
                            .collect()
                    })
                })
                .collect()
        };
        let digits = shading["digits"].as_array().map(|digits| {
            digits
                .iter()
                .map(|digit| u8::try_from(digit.as_u64().expect("a digit")).expect("small"))
                .collect()
        });
        Self {
            rows: clues("rows"),
            columns: clues("columns"),
            digits,
        }
    }
}

/// The lengths of the stretches of shaded cells along a line, in order.
pub fn runs_along(line: &[bool]) -> Vec<usize> {
    line.split(|&shaded| !shaded)
        .map(<[bool]>::len)
        .filter(|&length| length > 0)
        .collect()
}

impl Reference {
    pub fn new(side: usize, boxed: bool, givens: &[(usize, u8)]) -> Self {
        Self {
            side,
            boxed,
            givens: givens.to_vec(),
            groups: None,
            shading: None,
        }
    }

    /// The same puzzle as a version 13 document with this shading or with
    /// none, keeping its custom groups.
    pub fn shaded(&self, shading: Option<Shading>) -> Self {
        let mut changed = self.clone();
        changed.groups.get_or_insert_default();
        changed.shading = Some(shading);
        changed
    }

    /// The shading of the puzzle, if it has any.
    pub fn shading(&self) -> Option<&Shading> {
        self.shading.as_ref()?.as_ref()
    }

    /// The digits that shade, where digits decide the shading.
    pub fn shading_digits(&self) -> Option<&[u8]> {
        self.shading()?.digits.as_deref()
    }

    /// Whether an answer lists shaded cells of its own.
    pub fn independent(&self) -> bool {
        self.shading()
            .is_some_and(|shading| shading.digits.is_none())
    }

    /// The clued lines of the puzzle as the cells of each and its runs, rows
    /// first.
    pub fn clued_lines(&self) -> Vec<(Vec<usize>, &[usize])> {
        let Some(shading) = self.shading() else {
            return Vec::new();
        };
        let side = self.side;
        let rows = shading.rows.iter().enumerate().map(|(row, clue)| {
            let cells: Vec<usize> = (0..side).map(|column| row * side + column).collect();
            (cells, clue)
        });
        let columns = shading.columns.iter().enumerate().map(|(column, clue)| {
            let cells: Vec<usize> = (0..side).map(|row| row * side + column).collect();
            (cells, clue)
        });
        rows.chain(columns)
            .filter_map(|(cells, clue)| Some((cells, clue.as_deref()?)))
            .collect()
    }

    /// Whether every clued line holds exactly the runs of its clue, given
    /// which cells of the board are shaded.
    pub fn holds_runs(&self, shaded: &[bool]) -> bool {
        self.clued_lines().iter().all(|(cells, clue)| {
            let line: Vec<bool> = cells.iter().map(|&cell| shaded[cell]).collect();
            runs_along(&line) == *clue
        })
    }

    /// Whether every clued line could still hold its runs, given the cells
    /// already known to be shaded or not: each line is tried with its
    /// unknown cells shaded in every way.
    pub fn runs_possible(&self, known: &[Option<bool>]) -> bool {
        self.clued_lines().iter().all(|(cells, clue)| {
            let unknown: Vec<usize> = (0..cells.len())
                .filter(|&position| known[cells[position]].is_none())
                .collect();
            (0..1_u32 << unknown.len()).any(|choice| {
                let mut line: Vec<bool> = cells
                    .iter()
                    .map(|&cell| known[cell].unwrap_or(false))
                    .collect();
                for (bit, &position) in unknown.iter().enumerate() {
                    line[position] = choice >> bit & 1 == 1;
                }
                runs_along(&line) == *clue
            })
        })
    }

    /// Up to `cap` ways of shading the board that hold every run clue, each
    /// as its shaded cells in ascending order, found by trying both values
    /// of each cell in the order of the board. Digits play no part.
    pub fn shadings(&self, cap: usize) -> Vec<Vec<usize>> {
        let mut found = Vec::new();
        let mut known = vec![None; self.side * self.side];
        self.shade(&mut known, 0, cap, &mut found);
        found
    }

    fn shade(
        &self,
        known: &mut Vec<Option<bool>>,
        cell: usize,
        cap: usize,
        found: &mut Vec<Vec<usize>>,
    ) {
        if found.len() >= cap || !self.runs_possible(known) {
            return;
        }
        if cell == known.len() {
            found.push(
                (0..cell)
                    .filter(|&cell| known[cell] == Some(true))
                    .collect(),
            );
            return;
        }
        for value in [false, true] {
            known[cell] = Some(value);
            self.shade(known, cell + 1, cap, found);
        }
        known[cell] = None;
    }

    /// The same puzzle as a version 12 document with these custom groups,
    /// replacing any it had.
    pub fn grouped(&self, groups: &[&[usize]]) -> Self {
        let mut changed = self.clone();
        changed.groups = Some(groups.iter().map(|group| group.to_vec()).collect());
        changed
    }

    /// The custom groups, none for a version 11 puzzle.
    pub fn custom_groups(&self) -> &[Vec<usize>] {
        self.groups.as_deref().unwrap_or_default()
    }

    /// A puzzle whose givens are written as one row-major string, with a dot
    /// or a zero for an empty cell and anything else but digits ignored.
    pub fn written(side: usize, boxed: bool, text: &str) -> Self {
        let cells = cells_of(text);
        assert_eq!(cells.len(), side * side, "{text}");
        let givens: Vec<(usize, u8)> = cells
            .iter()
            .enumerate()
            .filter(|&(_, &digit)| digit != 0)
            .map(|(cell, &digit)| (cell, digit))
            .collect();
        Self::new(side, boxed, &givens)
    }

    /// Reads the parts of a version 11, 12 or 13 document the rules depend
    /// on.
    pub fn read(document: &Value) -> Self {
        let side = usize::try_from(document["width"].as_u64().expect("a width")).expect("small");
        let givens = document["givens"].as_array().expect("givens");
        let givens: Vec<(usize, u8)> = givens
            .iter()
            .map(|given| {
                let cell = given[0].as_u64().expect("a cell");
                let digit = given[1].as_u64().expect("a digit");
                (
                    usize::try_from(cell).expect("small"),
                    u8::try_from(digit).expect("small"),
                )
            })
            .collect();
        let mut read = Self::new(side, !document["rules"]["boxes"].is_null(), &givens);
        read.groups = document["rules"].get("groups").map(|groups| {
            let groups = groups.as_array().expect("groups");
            groups
                .iter()
                .map(|group| {
                    let cells = group.as_array().expect("a group").iter();
                    cells
                        .map(|cell| usize::try_from(cell.as_u64().expect("a cell")).expect("small"))
                        .collect()
                })
                .collect()
        });
        read.shading = document["rules"]
            .get("shading")
            .map(|shading| (!shading.is_null()).then(|| Shading::read(shading)));
        read
    }

    /// The puzzle as a document: version 11, version 12 when it has a list
    /// of custom groups, even an empty one, or version 13 when it says
    /// whether it has shading.
    pub fn document(&self) -> Value {
        let givens: Vec<Value> = self
            .givens
            .iter()
            .map(|&(cell, digit)| json!([cell, digit]))
            .collect();
        let box_side = if self.side == 4 { 2 } else { 3 };
        let boxes = self
            .boxed
            .then(|| json!({ "width": box_side, "height": box_side }));
        let mut document = json!({
            "version": 11,
            "title": "",
            "width": self.side,
            "height": self.side,
            "givens": givens,
            "rules": { "boxes": boxes },
        });
        if let Some(groups) = &self.groups {
            document["version"] = json!(12);
            document["rules"]["groups"] = json!(groups);
        }
        if let Some(shading) = &self.shading {
            document["version"] = json!(13);
            document["rules"]["shading"] = shading.as_ref().map_or(Value::Null, |shading| {
                json!({
                    "rows": shading.rows,
                    "columns": shading.columns,
                    "digits": shading.digits,
                })
            });
        }
        document
    }

    /// The same puzzle with one given set, replacing any on that cell.
    pub fn with(&self, cell: usize, digit: u8) -> Self {
        let mut changed = self.without(cell);
        changed.givens.push((cell, digit));
        changed
    }

    /// The same puzzle with the given on one cell removed.
    pub fn without(&self, cell: usize) -> Self {
        let mut changed = self.clone();
        changed.givens.retain(|&(given, _)| given != cell);
        changed
    }

    /// The same givens on a board without boxes, keeping any custom groups.
    pub fn without_boxes(&self) -> Self {
        let mut changed = self.clone();
        changed.boxed = false;
        changed
    }

    /// The side of a box, for a board that has boxes.
    fn box_side(&self) -> usize {
        if self.side == 4 { 2 } else { 3 }
    }

    /// Whether two different cells may not hold the same digit.
    pub fn see_each_other(&self, first: usize, second: usize) -> bool {
        let (row, column) = (first / self.side, first % self.side);
        let (other_row, other_column) = (second / self.side, second % self.side);
        let part = self.box_side();
        first != second
            && (row == other_row
                || column == other_column
                || (self.boxed
                    && row / part == other_row / part
                    && column / part == other_column / part)
                || self
                    .custom_groups()
                    .iter()
                    .any(|group| group.contains(&first) && group.contains(&second)))
    }

    /// Whether two givens that see each other hold the same digit.
    pub fn givens_clash(&self) -> bool {
        self.givens.iter().any(|&(cell, digit)| {
            self.givens
                .iter()
                .any(|&(other, same)| same == digit && self.see_each_other(cell, other))
        })
    }

    /// Whether a full board holds digits of the puzzle only and no two cells
    /// that see each other hold the same one. Givens play no part.
    pub fn obeys_groups(&self, board: &[u8]) -> bool {
        let cells = self.side * self.side;
        board.len() == cells
            && board
                .iter()
                .all(|&digit| (1..=self.side).contains(&usize::from(digit)))
            && (0..cells).all(|first| {
                (first + 1..cells).all(|second| {
                    board[first] != board[second] || !self.see_each_other(first, second)
                })
            })
    }

    /// Whether a full board keeps every given.
    pub fn keeps_givens(&self, board: &[u8]) -> bool {
        self.givens
            .iter()
            .all(|&(cell, digit)| board.get(cell) == Some(&digit))
    }

    /// Whether a full board is an answer to the puzzle, as far as its digits
    /// go: it obeys the groups, keeps the givens, and, where digits decide
    /// the shading, holds every run clue. Shading that is an answer value
    /// of its own plays no part; see [`Reference::accepts_answer`].
    pub fn accepts(&self, board: &[u8]) -> bool {
        self.obeys_groups(board)
            && self.keeps_givens(board)
            && self.shading_digits().is_none_or(|digits| {
                let shaded: Vec<bool> = board.iter().map(|digit| digits.contains(digit)).collect();
                self.holds_runs(&shaded)
            })
    }

    /// Whether a full board and, where the shading is an answer value of
    /// its own, a set of shaded cells make an answer to the puzzle.
    pub fn accepts_with(&self, board: &[u8], shaded: Option<&[usize]>) -> bool {
        if !self.accepts(board) || self.independent() != shaded.is_some() {
            return false;
        }
        shaded.is_none_or(|shaded| {
            let cells: Vec<bool> = (0..board.len())
                .map(|cell| shaded.contains(&cell))
                .collect();
            self.holds_runs(&cells)
        })
    }

    /// Whether an answer document that follows the answer format is an
    /// answer to the puzzle.
    pub fn accepts_answer(&self, answer: &Value) -> bool {
        self.accepts_with(&board_of(answer), shaded_of(answer).as_deref())
    }

    /// Which cells of a partly filled board are known to be shaded, where
    /// digits decide the shading: those holding a digit.
    fn known_shading(&self, board: &[u8]) -> Option<Vec<Option<bool>>> {
        let digits = self.shading_digits()?;
        Some(
            board
                .iter()
                .map(|digit| (*digit != 0).then(|| digits.contains(digit)))
                .collect(),
        )
    }

    /// For every cell, the cells that may not hold the same digit as it.
    fn seen_cells(&self) -> Vec<Vec<usize>> {
        let cells = self.side * self.side;
        (0..cells)
            .map(|cell| {
                (0..cells)
                    .filter(|&other| self.see_each_other(cell, other))
                    .collect()
            })
            .collect()
    }

    /// The digits an empty cell could take beside what the cells it sees
    /// hold.
    fn open_digits(&self, board: &[u8], seen: &[usize]) -> Vec<u8> {
        let side = u8::try_from(self.side).expect("small");
        let mut taken = [false; 10];
        for &other in seen {
            taken[usize::from(board[other])] = true;
        }
        (1..=side)
            .filter(|&digit| !taken[usize::from(digit)])
            .collect()
    }

    /// The board holding the givens alone, or nothing when two givens clash.
    fn start(&self) -> Option<Vec<u8>> {
        let mut board = vec![0; self.side * self.side];
        for &(cell, digit) in &self.givens {
            board[cell] = digit;
        }
        (!self.givens_clash()).then_some(board)
    }

    /// Up to `cap` boards of digits that answer the puzzle, found by filling
    /// the emptiest cell with each digit the cells it shares a row, column,
    /// box, or custom group with leave free, and nothing cleverer. A custom
    /// group asks for nothing but different digits, whatever its length.
    /// Where digits decide the shading, a board is given up as soon as a
    /// clued line can no longer hold its runs however its empty cells are
    /// shaded.
    pub fn answers(&self, cap: usize) -> Vec<Vec<u8>> {
        let mut found = Vec::new();
        if let Some(mut board) = self.start() {
            self.fill(&mut board, &self.seen_cells(), cap, &mut found);
        }
        found
    }

    fn fill(&self, board: &mut Vec<u8>, seen: &[Vec<usize>], cap: usize, found: &mut Vec<Vec<u8>>) {
        if found.len() >= cap {
            return;
        }
        if self
            .known_shading(board)
            .is_some_and(|known| !self.runs_possible(&known))
        {
            return;
        }
        let choice = (0..board.len())
            .filter(|&cell| board[cell] == 0)
            .map(|cell| (cell, self.open_digits(board, &seen[cell])))
            .min_by_key(|(_, digits)| digits.len());
        let Some((cell, digits)) = choice else {
            found.push(board.clone());
            return;
        };
        for digit in digits {
            board[cell] = digit;
            self.fill(board, seen, cap, found);
        }
        board[cell] = 0;
    }

    /// The board a player reaches by filling, again and again, a cell that
    /// has one possible digit, and nothing else.
    pub fn fill_single_candidates(&self) -> Vec<u8> {
        let mut board = self.start().expect("givens that do not clash");
        let seen = self.seen_cells();
        loop {
            let single = (0..board.len())
                .filter(|&cell| board[cell] == 0)
                .find_map(
                    |cell| match self.open_digits(&board, &seen[cell]).as_slice() {
                        &[digit] => Some((cell, digit)),
                        _ => None,
                    },
                );
            match single {
                Some((cell, digit)) => board[cell] = digit,
                None => return board,
            }
        }
    }

    /// The status a solve request must give the puzzle. Shading that is an
    /// answer value of its own multiplies the boards of digits by the ways
    /// of shading them.
    pub fn status(&self) -> &'static str {
        let shadings = if self.independent() {
            self.shadings(2).len()
        } else {
            1
        };
        match self.answers(2).len() * shadings {
            0 => "none",
            1 => "unique",
            _ => "multiple",
        }
    }
}

/// The digits of a board written as one string. A dot is an empty cell, and
/// anything else that is not a digit is skipped.
pub fn cells_of(text: &str) -> Vec<u8> {
    text.chars()
        .filter_map(|character| match character {
            '.' => Some(0),
            other => other
                .to_digit(10)
                .map(|digit| u8::try_from(digit).expect("small")),
        })
        .collect()
}

/// A full board as an answer document.
pub fn answer_document(board: &[u8]) -> Value {
    let digits: Vec<Value> = board
        .iter()
        .enumerate()
        .map(|(cell, digit)| json!([cell, digit]))
        .collect();
    json!({ "colors": [], "edges": [], "digits": digits })
}

/// The board an answer document holds, read without the engine.
pub fn board_of(answer: &Value) -> Vec<u8> {
    let digits = answer["digits"].as_array().expect("digits");
    digits
        .iter()
        .map(|pair| u8::try_from(pair[1].as_u64().expect("a digit")).expect("small"))
        .collect()
}

/// The shaded cells an answer document lists, read without the engine, or
/// nothing for an answer without the field.
pub fn shaded_of(answer: &Value) -> Option<Vec<usize>> {
    let shaded = answer.get("shaded")?.as_array().expect("shaded cells");
    Some(
        shaded
            .iter()
            .map(|cell| usize::try_from(cell.as_u64().expect("a cell")).expect("small"))
            .collect(),
    )
}

/// Every way of writing 1 to 4 once in each of four rows: 24 rows to the
/// power of four boards, most of which repeat a digit in a column. The rows
/// come from all 256 rows of four digits, keeping those without a repeat.
pub fn all_row_boards() -> Vec<[u8; 16]> {
    let mut rows: Vec<[u8; 4]> = Vec::new();
    for code in 0..256_u32 {
        let row = [0, 2, 4, 6].map(|shift| u8::try_from((code >> shift) & 3).expect("small") + 1);
        let repeats = (0..4).any(|first| (first + 1..4).any(|second| row[first] == row[second]));
        if !repeats {
            rows.push(row);
        }
    }
    assert_eq!(rows.len(), 24);
    let mut boards = Vec::with_capacity(24 * 24 * 24 * 24);
    for first in &rows {
        for second in &rows {
            for third in &rows {
                for fourth in &rows {
                    let mut board = [0; 16];
                    board[..4].copy_from_slice(first);
                    board[4..8].copy_from_slice(second);
                    board[8..12].copy_from_slice(third);
                    board[12..].copy_from_slice(fourth);
                    boards.push(board);
                }
            }
        }
    }
    boards
}

/// Every full 4 by 4 board that obeys the rows and columns, and the boxes
/// when asked, picked out of [`all_row_boards`] one board at a time.
pub fn full_four_by_four(boxed: bool) -> Vec<[u8; 16]> {
    let rules = Reference::new(4, boxed, &[]);
    all_row_boards()
        .into_iter()
        .filter(|board| rules.obeys_groups(board))
        .collect()
}
