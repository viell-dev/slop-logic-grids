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
}

impl Reference {
    pub fn new(side: usize, boxed: bool, givens: &[(usize, u8)]) -> Self {
        Self {
            side,
            boxed,
            givens: givens.to_vec(),
            groups: None,
        }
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

    /// Reads the parts of a version 11 or 12 document the rules depend on.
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
        read
    }

    /// The puzzle as a document: version 11, or version 12 when it has a
    /// list of custom groups, even an empty one.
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

    /// Whether a full board is an answer to the puzzle.
    pub fn accepts(&self, board: &[u8]) -> bool {
        self.obeys_groups(board) && self.keeps_givens(board)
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

    /// Up to `cap` answers, found by filling the emptiest cell with each
    /// digit the cells it shares a row, column, box, or custom group with
    /// leave free, and nothing cleverer. A custom group asks for nothing
    /// but different digits, whatever its length.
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

    /// The status a solve request must give the puzzle.
    pub fn status(&self) -> &'static str {
        match self.answers(2).len() {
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
