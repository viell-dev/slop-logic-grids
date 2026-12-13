//! Search for the ways to give every cell a tile or background.
//!
//! A cell of a tile puzzle takes one of up to 27 values, so even a line of
//! eight open cells has far too many fillings to list. Each clue is instead turned
//! into a small machine that reads its line one place at a time and knows
//! which run it is in and how far along. Running the machine forwards from
//! the start and backwards from the end over the values still open to each
//! place tells exactly which values some filling of the whole line can still
//! use, and every other value is struck out. Striking a value on a row can
//! strike more on the column through the same cell, so the lines are looked
//! at again until nothing more follows.
//!
//! Where that leaves a cell of a clued line with several values, the search
//! tries each of them. Every value tried takes one node from the budget. On
//! a board of at most 8 by 8, following a choice through takes none; on a
//! larger board, where it can mean reading many long lines, each look at a
//! line takes a node too. Cells on no clued line never need a choice: each
//! takes any value it has left, whatever the others take.

use super::{Budget, CellSet, Followed, indices};
use crate::puzzle::{CellId, Grid, MAX_SIDE, MAX_TILES, Puzzle, TileRun, TileRuns, TileValue};

/// The most places a line has.
const MAX_PLACES: usize = MAX_SIDE as usize;

/// The values still open to a cell, one bit per value: bit 0 for background
/// and bit `n` for the tile at place `n - 1` of the palette.
type Domain = u32;

/// Background, as the index of a value.
const BLANK: u8 = 0;

/// The most values a cell can take: background and every tile of the
/// largest palette.
const MAX_VALUES: usize = MAX_TILES + 1;

/// A set of states of one machine, one bit per state. Each run takes one
/// state per cell and one for the gap after it. A clue that asks for more
/// tiles than its line has places gets no machine at all, so the runs of a
/// machine have at most 25 cells between them and it has at most 51 states.
/// The clues of a board of at most 8 by 8 are no exception: 8 runs of 8
/// cells would take 73 states, and never fit a line of 8.
type States = u64;

/// One value per active cell in ascending order, independent of palette order.
pub(super) type Tiling = Vec<(CellId, TileValue)>;

/// The machine that reads a line against its clue.
///
/// State 0 is the start, before any run. Each run then has one state for
/// every cell of it read so far, the last of which means the run is complete
/// with nothing after it yet, followed by one state for the gap after the
/// run. A place without a tile, background or hole alike, is read as a
/// blank. The states are numbered in the order a line passes through them,
/// so every move leads on by one state, except that a blank between runs
/// changes nothing and that a run which follows another of a different tile
/// without a gap skips the state of the gap. Whole sets of states are
/// therefore moved at once, by shifting them.
struct Machine {
    /// The states a blank leaves as they are: the start and the gaps.
    stays: States,
    /// The states a blank leads on from, to the gap that follows: the
    /// complete runs.
    ends: States,
    /// For each value by index, the states that can read it as a tile. A
    /// state reads at most one tile.
    reads: [States; MAX_VALUES],
    /// The states whose tile leads two states on and not one: a complete
    /// run that is followed at once by a run of another tile.
    jumps: States,
    /// The tiles the clue names, each once, as indices of values.
    tiles: Vec<u8>,
    /// The states in which the whole clue has been read.
    accepting: States,
}

impl Machine {
    /// The machine of a clue no line can meet: it never finishes.
    const fn dead() -> Self {
        Self {
            stays: 0,
            ends: 0,
            reads: [0; MAX_VALUES],
            jumps: 0,
            tiles: Vec::new(),
            accepting: 0,
        }
    }

    /// Builds the machine for a clue whose runs name values by index, on a
    /// line of `length` places.
    fn new(runs: &[(u8, u8)], length: usize) -> Self {
        // A clue with more tiles than the line has places is met by nothing,
        // and what follows counts on the runs fitting the line.
        let cells: usize = runs.iter().map(|&(length, _)| usize::from(length)).sum();
        if cells > length {
            return Self::dead();
        }
        // Before any run, a blank changes nothing.
        let mut machine = Self {
            stays: 1,
            ..Self::dead()
        };
        // The state between runs that was reached last.
        let mut gap = 0;
        // The state of the last complete run, with the run's tile.
        let mut complete: Option<(usize, u8)> = None;
        for &(length, tile) in runs {
            // A run begins after a gap. It also begins straight after the
            // run before when that run holds another tile, which skips the
            // gap. One more of the same tile would only make that run too
            // long.
            machine.read(gap, tile);
            if let Some((end, previous)) = complete
                && previous != tile
            {
                machine.read(end, tile);
                machine.jumps |= 1 << end;
            }
            // Each further cell of the run follows the one before it.
            let last = gap + usize::from(length);
            for state in gap + 1..last {
                machine.read(state, tile);
            }
            // Blanks follow the complete run, as many as there are.
            machine.ends |= 1 << last;
            gap = last + 1;
            machine.stays |= 1 << gap;
            complete = Some((last, tile));
            if !machine.tiles.contains(&tile) {
                machine.tiles.push(tile);
            }
        }
        machine.accepting = 1 << gap;
        if let Some((end, _)) = complete {
            machine.accepting |= 1 << end;
        }
        machine
    }

    /// Lets `state` read `tile` and go on.
    fn read(&mut self, state: usize, tile: u8) {
        self.reads[usize::from(tile)] |= 1 << state;
    }

    /// The states that can read one of the tiles `domain` still has.
    fn able(&self, domain: Domain) -> States {
        let open = self.tiles.iter().filter(|&&tile| domain >> tile & 1 == 1);
        open.fold(0, |able, &tile| able | self.reads[usize::from(tile)])
    }

    /// Where a blank leads from any of `states`.
    const fn after_blank(&self, states: States) -> States {
        states & self.stays | (states & self.ends) << 1
    }

    /// Where their tiles lead from any of `states`, all of which can read
    /// one.
    const fn after_tile(&self, states: States) -> States {
        (states & !self.jumps) << 1 | (states & self.jumps) << 2
    }

    /// The states a blank leads from into one of `states`.
    const fn before_blank(&self, states: States) -> States {
        states & self.stays | states >> 1 & self.ends
    }

    /// The states whose tile would lead into one of `states`.
    const fn before_tile(&self, states: States) -> States {
        states >> 1 & !self.jumps | states >> 2 & self.jumps
    }
}

/// One row or column that has a tile clue.
struct Line {
    /// The cell at each place along the line, holes included.
    cells: Vec<CellId>,
    /// The places that are cells, and not holes, one bit per place.
    open: u32,
    machine: Machine,
}

impl Line {
    /// The line through `cells` in order, holes included.
    fn new(grid: &Grid, cells: impl Iterator<Item = CellId>, runs: &[(u8, u8)]) -> Self {
        let cells: Vec<CellId> = cells.collect();
        let mut open = 0;
        for (place, &cell) in cells.iter().enumerate() {
            if grid.is_active(cell) {
                open |= 1 << place;
            }
        }
        let machine = Machine::new(runs, cells.len());
        Self {
            cells,
            open,
            machine,
        }
    }

    /// The values at each place that some filling of the whole line can
    /// use, given the values still open to each of its cells. A hole has
    /// none. Nothing comes back when the line has no filling left at all.
    fn supported(&self, domains: &[Domain]) -> Option<[Domain; MAX_PLACES]> {
        let machine = &self.machine;
        let length = self.cells.len();
        // What each place can still be read as: its cell's values, or a
        // blank alone for a hole.
        let mut open = [1 << BLANK; MAX_PLACES];
        for (place, &cell) in self.cells.iter().enumerate() {
            if self.open >> place & 1 == 1 {
                open[place] = domains[usize::from(cell)];
            }
        }
        let blank = |place: usize| open[place] >> BLANK & 1 == 1;

        // The states that can read a tile each place still has.
        let mut able = [0; MAX_PLACES];
        for place in 0..length {
            able[place] = machine.able(open[place]);
        }

        // The states the machine can be in before each place, and after the
        // last.
        let mut before: [States; MAX_PLACES + 1] = [0; MAX_PLACES + 1];
        before[0] = 1;
        for place in 0..length {
            let here = before[place];
            let mut next = machine.after_tile(here & able[place]);
            if blank(place) {
                next |= machine.after_blank(here);
            }
            before[place + 1] = next;
        }
        // The states from which the rest of the line can still complete the
        // clue, before each place and after the last.
        let mut live: [States; MAX_PLACES + 1] = [0; MAX_PLACES + 1];
        live[length] = machine.accepting;
        for place in (0..length).rev() {
            let next = live[place + 1];
            let mut reaching = machine.before_tile(next) & able[place];
            if blank(place) {
                reaching |= machine.before_blank(next);
            }
            live[place] = reaching;
        }
        if before[0] & live[0] == 0 {
            return None;
        }

        let mut supported = [0; MAX_PLACES];
        for place in 0..length {
            if self.open >> place & 1 == 0 {
                continue;
            }
            let (here, next) = (before[place] & live[place], live[place + 1]);
            if blank(place) && machine.after_blank(here) & next != 0 {
                supported[place] |= 1 << BLANK;
            }
            // The states that can be here, can read a tile the place still
            // has, and go on to the end with it.
            let movers = here & able[place] & machine.before_tile(next);
            for &tile in &machine.tiles {
                if movers & machine.reads[usize::from(tile)] != 0 {
                    supported[place] |= 1 << tile;
                }
            }
        }
        Some(supported)
    }
}

/// The places of a set, lowest first.
fn places(mut set: u32) -> impl Iterator<Item = usize> {
    std::iter::from_fn(move || {
        if set == 0 {
            return None;
        }
        let place = set.trailing_zeros() as usize;
        set &= set - 1;
        Some(place)
    })
}

/// The values still open to every cell, by cell ID.
#[derive(Clone)]
struct Partial {
    domains: Vec<Domain>,
}

/// A set of the lines of one board, one bit per line. A board has at most 25
/// rows and 25 columns.
type LineSet = u64;

/// The valid ways to fill a tile puzzle's cells, found a few at a time.
pub(super) struct Tilings<S> {
    /// The value each index stands for: background, then the tiles in the
    /// order of the palette.
    values: Vec<TileValue>,
    /// The active cells.
    cells: S,
    /// The rows and columns that have a clue.
    lines: Vec<Line>,
    /// For each cell, the row and the column it lies on, where they have a
    /// clue, as indices of `lines`.
    crossings: Vec<[Option<usize>; 2]>,
    /// The cells that lie on a line with a clue.
    clued: S,
    /// Partial fillings still to look into. Everything that follows from
    /// each has been struck out, no two of them share a filling, and none of
    /// them shares one with a filling already handed out.
    pending: Vec<Partial>,
}

impl<S: CellSet> Tilings<S> {
    pub(super) fn new(puzzle: &Puzzle, tile_runs: &TileRuns, cells: S) -> Self {
        let grid = puzzle.grid();
        let count = usize::from(grid.cell_count());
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
        for row in 0..grid.height() {
            if let Some(clue) = tile_runs.row(row) {
                lines.push(Line::new(grid, grid.row_cells(row), &indexed(clue)));
            }
        }
        for column in 0..grid.width() {
            if let Some(clue) = tile_runs.column(column) {
                lines.push(Line::new(grid, grid.column_cells(column), &indexed(clue)));
            }
        }
        let mut crossings = vec![[None; 2]; count];
        let mut clued = S::EMPTY;
        for (line, found) in lines.iter().enumerate() {
            for place in places(found.open) {
                // A cell lies on one row and one column, so it has room for
                // both.
                let cell = usize::from(found.cells[place]);
                let across = &mut crossings[cell];
                across[usize::from(across[0].is_some())] = Some(line);
                clued |= S::of(cell);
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
            domains: vec![0; count],
        };
        for cell in indices(cells) {
            start.domains[cell] = every;
        }
        for &(cell, value) in tile_runs.fixed() {
            start.domains[usize::from(cell)] = 1 << index(&tilings.values, value);
        }
        let all_lines: LineSet = (1 << tilings.lines.len()) - 1;
        // Nothing has been chosen yet, so this takes no node.
        let free = &mut Budget::unbounded();
        if totals_can_agree(grid, tile_runs)
            && tilings.settle(&mut start, all_lines, free) == Followed::Through
        {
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
            let lines = lines.fold(0, |lines: LineSet, line| lines | 1 << line);
            let mark = self.pending.len();
            for value in places(domain) {
                let mut choice = state.clone();
                choice.domains[cell] = 1 << value;
                match self.settle(&mut choice, lines, budget) {
                    Followed::Through => self.pending.push(choice),
                    Followed::Refuted => {}
                    Followed::CutShort => {
                        // Every value is followed through or none is.
                        self.pending.truncate(mark);
                        self.pending.push(state);
                        return None;
                    }
                }
            }
        }
        None
    }

    /// Strikes out every value no filling of a pending line can use, and
    /// goes on with the lines this touches until none is pending. The
    /// choice is refuted when a line is left without a filling. Each look
    /// at a line takes what a look costs on a board of this size from
    /// `budget`.
    fn settle(&self, state: &mut Partial, mut pending: LineSet, budget: &mut Budget) -> Followed {
        while pending != 0 {
            let index = pending.trailing_zeros() as usize;
            pending &= pending - 1;
            if !budget.spend_all(S::LINE_NODES) {
                return Followed::CutShort;
            }
            let line = &self.lines[index];
            let Some(supported) = line.supported(&state.domains) else {
                return Followed::Refuted;
            };
            for place in places(line.open) {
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
        Followed::Through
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
        let mut first = Vec::with_capacity(self.cells.count() as usize);
        let mut second = None;
        for cell in indices(self.cells) {
            let domain = state.domains[cell];
            let lowest = self.values[domain.trailing_zeros() as usize];
            let others = domain & (domain - 1);
            if others != 0 && second.is_none() {
                second = Some((first.len(), self.values[others.trailing_zeros() as usize]));
            }
            // A cell ID is below 625.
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
