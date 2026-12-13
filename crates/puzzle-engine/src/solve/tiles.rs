//! Search for the ways to give every cell a tile or background.
//!
//! A cell of a tile puzzle takes one of up to 27 values, so a line of eight
//! open cells has far too many fillings to list. Each clue is instead turned
//! into a small machine that reads its line one place at a time and knows
//! which run it is in and how far along. Running the machine forwards from
//! the start and backwards from the end over the values still open to each
//! place tells exactly which values some filling of the whole line can still
//! use, and every other value is struck out. Striking a value on a row can
//! strike more on the column through the same cell, so the lines are looked
//! at again until nothing more follows.
//!
//! Where that leaves a cell of a clued line with several values, the search
//! tries each of them. Every value tried takes one node from the budget;
//! following a choice through takes none. Cells on no clued line never need
//! a choice: each takes any value it has left, whatever the others take.

use super::{Budget, bit, indices};
use crate::puzzle::{CellId, Grid, MAX_CELLS, MAX_SIDE, Puzzle, TileRun, TileRuns, TileValue};

/// The values still open to a cell, one bit per value: bit 0 for background
/// and bit `n` for the tile at place `n - 1` of the palette.
type Domain = u32;

/// Background, as the index of a value.
const BLANK: u8 = 0;

/// Marks a move a machine cannot make.
const DEAD: u8 = u8::MAX;

/// A set of states of one machine, one bit per state. A clue has at most 8
/// runs of at most 8 cells, and each run takes one state per cell and one
/// for the gap after it, so a machine has at most 73 states.
type States = u128;

/// One value per active cell in ascending order, independent of palette order.
pub(super) type Tiling = Vec<(CellId, TileValue)>;

/// The machine that reads a line against its clue.
///
/// State 0 is the start, before any run. Each run then has one state for
/// every cell of it read so far, the last of which means the run is complete
/// with nothing after it yet, followed by one state for the gap after the
/// run. A place without a tile, background or hole alike, is read as a
/// blank.
struct Machine {
    /// For each state, where a blank leads, or [`DEAD`]. Only a state
    /// between runs can read one.
    on_blank: Vec<u8>,
    /// For each state, the one tile it can read, as the index of a value, or
    /// [`DEAD`] when it can read none.
    tile: Vec<u8>,
    /// For each state, where its tile leads.
    on_tile: Vec<u8>,
    /// The states in which the whole clue has been read.
    accepting: States,
}

impl Machine {
    /// Builds the machine for a clue whose runs name values by index.
    fn new(runs: &[(u8, u8)]) -> Self {
        // Before any run, a blank changes nothing.
        let mut machine = Self {
            on_blank: vec![0],
            tile: vec![DEAD],
            on_tile: vec![DEAD],
            accepting: 0,
        };
        // The state between runs that was reached last.
        let mut gap = 0;
        // The state of the last complete run, with the run's tile.
        let mut complete: Option<(usize, u8)> = None;
        for &(length, tile) in runs {
            // A run begins after a gap. It also begins straight after the
            // run before when that run holds another tile. One more of the
            // same tile would only make that run too long.
            let first = machine.push();
            machine.read(gap, tile, first);
            if let Some((end, previous)) = complete
                && previous != tile
            {
                machine.read(end, tile, first);
            }
            // Each further cell of the run follows the one before it.
            let mut last = first;
            for _ in 1..length {
                let next = machine.push();
                machine.read(last, tile, next);
                last = next;
            }
            // Blanks follow the complete run, as many as there are.
            let after = machine.push();
            machine.on_blank[last] = number(after);
            machine.on_blank[after] = number(after);
            gap = after;
            complete = Some((last, tile));
        }
        machine.accepting = 1 << gap;
        if let Some((end, _)) = complete {
            machine.accepting |= 1 << end;
        }
        machine
    }

    /// Adds a state that can read nothing yet and returns its index.
    fn push(&mut self) -> usize {
        self.on_blank.push(DEAD);
        self.tile.push(DEAD);
        self.on_tile.push(DEAD);
        self.tile.len() - 1
    }

    /// Lets `state` read `tile` and go on to `next`.
    fn read(&mut self, state: usize, tile: u8, next: usize) {
        self.tile[state] = tile;
        self.on_tile[state] = number(next);
    }
    /// Where `state` leads on a blank, as a set of at most one state.
    fn blank_from(&self, state: usize) -> States {
        match self.on_blank[state] {
            DEAD => 0,
            next => 1 << next,
        }
    }

    /// Where `state` leads on its tile when `domain` still has that tile, as
    /// a set of at most one state.
    fn tile_from(&self, state: usize, domain: Domain) -> States {
        match self.tile[state] {
            DEAD => 0,
            tile if domain >> tile & 1 == 0 => 0,
            _ => 1 << self.on_tile[state],
        }
    }
}

/// One row or column that has a tile clue.
struct Line {
    /// The cell at each place along the line, holes included, followed by
    /// zeros.
    cells: [CellId; MAX_SIDE as usize],
    /// The places that are cells, and not holes, one bit per place.
    open: u8,
    length: usize,
    machine: Machine,
}

impl Line {
    /// The line of `length` places that begins at the cell `start`, where
    /// each place is `step` cells after the one before.
    fn new(grid: &Grid, start: u8, step: u8, length: u8, runs: &[(u8, u8)]) -> Self {
        let mut cells = [0; MAX_SIDE as usize];
        let mut open = 0;
        for (cell, place) in cells.iter_mut().zip(0..length) {
            *cell = start + step * place;
            if grid.is_active(*cell) {
                open |= 1 << place;
            }
        }
        Self {
            cells,
            open,
            length: usize::from(length),
            machine: Machine::new(runs),
        }
    }

    /// The values at each place that some filling of the whole line can
    /// use, given the values still open to each of its cells. A hole has
    /// none. Nothing comes back when the line has no filling left at all.
    fn supported(&self, domains: &[Domain; MAX_CELLS]) -> Option<[Domain; MAX_SIDE as usize]> {
        let machine = &self.machine;
        // What each place can still be read as: its cell's values, or a
        // blank alone for a hole.
        let mut open = [1 << BLANK; MAX_SIDE as usize];
        for place in 0..self.length {
            if self.open >> place & 1 == 1 {
                open[place] = domains[usize::from(self.cells[place])];
            }
        }
        let blank = |place: usize| open[place] >> BLANK & 1 == 1;

        // The states the machine can be in before each place, and after the
        // last.
        let mut before: [States; MAX_SIDE as usize + 1] = [0; MAX_SIDE as usize + 1];
        before[0] = 1;
        for place in 0..self.length {
            let mut next = 0;
            for state in states(before[place]) {
                if blank(place) {
                    next |= machine.blank_from(state);
                }
                next |= machine.tile_from(state, open[place]);
            }
            before[place + 1] = next;
        }
        // The states from which the rest of the line can still complete the
        // clue, before each place and after the last.
        let mut live: [States; MAX_SIDE as usize + 1] = [0; MAX_SIDE as usize + 1];
        live[self.length] = machine.accepting;
        for place in (0..self.length).rev() {
            let mut reaching = 0;
            for state in 0..machine.tile.len() {
                let mut next = machine.tile_from(state, open[place]);
                if blank(place) {
                    next |= machine.blank_from(state);
                }
                if next & live[place + 1] != 0 {
                    reaching |= 1 << state;
                }
            }
            live[place] = reaching;
        }
        if before[0] & live[0] == 0 {
            return None;
        }

        let mut supported = [0; MAX_SIDE as usize];
        for place in 0..self.length {
            if self.open >> place & 1 == 0 {
                continue;
            }
            for state in states(before[place] & live[place]) {
                if blank(place) && machine.blank_from(state) & live[place + 1] != 0 {
                    supported[place] |= 1 << BLANK;
                }
                if machine.tile_from(state, open[place]) & live[place + 1] != 0 {
                    supported[place] |= 1 << machine.tile[state];
                }
            }
        }
        Some(supported)
    }
}

/// The states of a set, lowest first, as indices.
fn states(mut set: States) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if set == 0 {
            return None;
        }
        let state = set.trailing_zeros() as usize;
        set &= set - 1;
        Some(state)
    })
}

/// The values still open to every cell.
#[derive(Clone, Copy)]
struct Partial {
    domains: [Domain; MAX_CELLS],
}

/// The valid ways to fill a tile puzzle's cells, found a few at a time.
pub(super) struct Tilings {
    /// The value each index stands for: background, then the tiles in the
    /// order of the palette.
    values: Vec<TileValue>,
    /// The active cells.
    cells: u64,
    /// The rows and columns that have a clue.
    lines: Vec<Line>,
    /// For each cell, the row and the column it lies on, where they have a
    /// clue, as indices of `lines`.
    crossings: [[Option<usize>; 2]; MAX_CELLS],
    /// The cells that lie on a line with a clue.
    clued: u64,
    /// Partial fillings still to look into. Everything that follows from
    /// each has been struck out, no two of them share a filling, and none of
    /// them shares one with a filling already handed out.
    pending: Vec<Partial>,
}

impl Tilings {
    pub(super) fn new(puzzle: &Puzzle, tile_runs: &TileRuns, cells: u64) -> Self {
        let grid = puzzle.grid();
        let (width, height) = (grid.width(), grid.height());
        let mut values = vec![TileValue::Background];
        values.extend(
            tile_runs
                .tiles()
                .iter()
                .map(|tile| TileValue::Tile(tile.id())),
        );
        // The decoder has matched every run to a tile of the palette, which
        // lists at most 26, so every index is small.
        let indexed = |clue: &[TileRun]| -> Vec<(u8, u8)> {
            let runs = clue.iter();
            runs.map(|&(length, tile)| (length, index(&values, TileValue::Tile(tile))))
                .collect()
        };

        let mut lines = Vec::new();
        for row in 0..height {
            if let Some(clue) = tile_runs.row(row) {
                lines.push(Line::new(grid, row * width, 1, width, &indexed(clue)));
            }
        }
        for column in 0..width {
            if let Some(clue) = tile_runs.column(column) {
                lines.push(Line::new(grid, column, width, height, &indexed(clue)));
            }
        }
        let mut crossings = [[None; 2]; MAX_CELLS];
        let mut clued = 0;
        for (line, found) in lines.iter().enumerate() {
            for place in indices(u64::from(found.open)) {
                // A cell lies on one row and one column, so it has room for
                // both.
                let cell = found.cells[place];
                let places = &mut crossings[usize::from(cell)];
                places[usize::from(places[0].is_some())] = Some(line);
                clued |= bit(cell);
            }
        }

        let mut tilings = Self {
            values,
            cells,
            lines,
            crossings,
            clued,
            pending: Vec::new(),
        };
        let every: Domain = (1 << tilings.values.len()) - 1;
        let mut start = Partial {
            domains: [0; MAX_CELLS],
        };
        for cell in indices(cells) {
            start.domains[cell] = every;
        }
        for &(cell, value) in tile_runs.fixed() {
            start.domains[usize::from(cell)] = 1 << index(&tilings.values, value);
        }
        let all_lines = (1 << tilings.lines.len()) - 1;
        if totals_can_agree(grid, tile_runs) && tilings.settle(&mut start, all_lines) {
            tilings.pending.push(start);
        }
        tilings
    }

    /// Whether every filling has been handed out or ruled out.
    pub(super) fn finished(&self) -> bool {
        self.pending.is_empty()
    }

    /// Looks for fillings not handed out before: one, and a second when it
    /// takes no further search. Nothing comes back when there is no other
    /// filling, which [`finished`](Self::finished) then confirms, or when
    /// `budget` runs out first.
    pub(super) fn next(&mut self, budget: &mut Budget) -> Option<(Tiling, Option<Tiling>)> {
        while let Some(state) = self.pending.pop() {
            let Some(cell) = self.open_cell(&state) else {
                return Some(self.complete(&state));
            };
            let domain = state.domains[cell];
            // All the values are tried or none is, so that a search cut
            // short leaves nothing half looked into.
            if !budget.spend_all(u64::from(domain.count_ones())) {
                self.pending.push(state);
                return None;
            }
            // The choices share no filling, since they differ on this cell.
            // The one pushed last is looked into first: background last, so
            // that a clue's tiles are laid before the gaps between them.
            let lines = self.crossings[cell].iter().flatten();
            let lines = lines.fold(0_u32, |lines, line| lines | 1 << line);
            for value in indices(u64::from(domain)) {
                let mut choice = state;
                choice.domains[cell] = 1 << value;
                if self.settle(&mut choice, lines) {
                    self.pending.push(choice);
                }
            }
        }
        None
    }

    /// Strikes out every value no filling of a pending line can use, and
    /// goes on with the lines this touches until none is pending. Returns
    /// `false` when a line is left without a filling.
    fn settle(&self, state: &mut Partial, mut pending: u32) -> bool {
        while pending != 0 {
            let index = pending.trailing_zeros() as usize;
            pending &= pending - 1;
            let line = &self.lines[index];
            let Some(supported) = line.supported(&state.domains) else {
                return false;
            };
            for place in indices(u64::from(line.open)) {
                let cell = usize::from(line.cells[place]);
                if state.domains[cell] & !supported[place] == 0 {
                    continue;
                }
                state.domains[cell] &= supported[place];
                // Every value left has a filling of this line made of values
                // left, so only the line across needs another look.
                for &across in self.crossings[cell].iter().flatten() {
                    if across != index {
                        pending |= 1 << across;
                    }
                }
            }
        }
        true
    }

    /// A cell of a clued line that still has several values: the one with
    /// the fewest, and the lowest of those. Nothing comes back when every
    /// such cell has its value, and every clue is then met.
    fn open_cell(&self, state: &Partial) -> Option<usize> {
        indices(self.clued)
            .filter(|&cell| state.domains[cell].count_ones() > 1)
            .min_by_key(|&cell| state.domains[cell].count_ones())
    }

    /// Completes a partial filling that leaves no clued line a choice: one
    /// filling, and a second when the first is not the only one. The cells
    /// that still have several values lie on no line with a clue, so each
    /// can take any of them.
    fn complete(&self, state: &Partial) -> (Tiling, Option<Tiling>) {
        let mut first = Vec::with_capacity(self.cells.count_ones() as usize);
        let mut second = None;
        for cell in indices(self.cells) {
            let domain = state.domains[cell];
            let lowest = self.values[domain.trailing_zeros() as usize];
            let others = domain & (domain - 1);
            if others != 0 && second.is_none() {
                second = Some((first.len(), self.values[others.trailing_zeros() as usize]));
            }
            // A board has at most 64 cells.
            first.push((CellId::try_from(cell).unwrap_or(CellId::MAX), lowest));
        }
        let second = second.map(|(position, value)| {
            let mut other = first.clone();
            other[position].1 = value;
            other
        });
        (first, second)
    }
}

/// The rows and the columns must agree on how many cells hold each tile.
/// Clues on every row settle that number, and the clued columns can then ask
/// for no more than it, and likewise the other way around. A single mistyped
/// clue can otherwise cost the entire search budget even when the totals
/// prove the contradiction.
fn totals_can_agree(grid: &Grid, tile_runs: &TileRuns) -> bool {
    let rows: Vec<_> = (0..grid.height()).map(|row| tile_runs.row(row)).collect();
    let columns: Vec<_> = (0..grid.width())
        .map(|column| tile_runs.column(column))
        .collect();
    let total = |clues: &[Option<&[TileRun]>], tile: char| -> u32 {
        let runs = clues.iter().flatten().flat_map(|clue| clue.iter());
        runs.filter(|&&(_, listed)| listed == tile)
            .map(|&(length, _)| u32::from(length))
            .sum()
    };
    let rows_exact = rows.iter().all(Option::is_some);
    let columns_exact = columns.iter().all(Option::is_some);
    tile_runs.tiles().iter().all(|tile| {
        let (in_rows, in_columns) = (total(&rows, tile.id()), total(&columns, tile.id()));
        (!rows_exact || in_columns <= in_rows) && (!columns_exact || in_rows <= in_columns)
    })
}

/// The index of a value among `values`.
fn index(values: &[TileValue], value: TileValue) -> u8 {
    let place = values.iter().position(|&listed| listed == value);
    u8::try_from(place.unwrap_or(0)).unwrap_or(BLANK)
}

/// The number of a state, which is below 73 as [`States`] explains.
fn number(state: usize) -> u8 {
    u8::try_from(state).unwrap_or(DEAD)
}
