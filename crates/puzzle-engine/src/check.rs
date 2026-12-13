//! Validation of one answer against a puzzle's clues and rules.
//!
//! The checker reads the rules directly and shares no code with the search, so
//! it can confirm what the solver reports.

use crate::puzzle::{
    Answer, CellId, ChainClue, ChainJoin, Color, CountClue, CountTarget, EdgeState, Grid, Puzzle,
    RegionShape, Relation, Runs, TileRun, TileRuns, TileValue, Transformations,
};

/// Checks that `answer` solves `puzzle`.
///
/// The answer must color every active cell, give every shared edge a state,
/// agree with the clues and relations, and satisfy the enabled rules. A border
/// must always have different regions on its two sides. For a kind of variable
/// the puzzle's [`AnswerMode`](crate::AnswerMode) leaves out, the answer must
/// instead assign nothing. For a puzzle with [`TileRuns`], the answer gives
/// every active cell a tile of the palette or background in place of a color,
/// agreeing with the fixed values and the tile clues, and any other answer
/// must list no tiles.
///
/// # Errors
///
/// Returns a sentence describing the first problem found. Problems are looked
/// for in a fixed order: completeness, clues, relations, colors, runs,
/// counts, path conditions, fixed tiles, tile runs, borders, region sizes,
/// region shapes, area clues, difference clues, shape clues. Run, count, path
/// condition, tile, area, difference, and shape clue errors use the row
/// numbers and column letters shown on the board. A tile clue error names
/// its line, the runs the line holds, and the runs its clue calls for.
pub fn check(puzzle: &Puzzle, answer: &Answer) -> Result<(), String> {
    let grid = puzzle.grid();
    let mode = puzzle.answer_mode();
    let count = usize::from(grid.cell_count());
    // A puzzle has no clue or rule about a kind of variable its answers leave
    // out, so the placeholders below are never read.
    let tiles = answered_tiles(puzzle, answer)?;
    let colors = if tiles.is_some() {
        // A tile puzzle has no clue or rule that reads a color.
        vec![None; count]
    } else if mode.uses_colors() {
        cell_colors(grid, answer)?
    } else if let Some(&(cell, _)) = answer.colors.first() {
        return Err(format!(
            "cell {cell} is colored, but this puzzle's answers have no colors"
        ));
    } else {
        vec![None; count]
    };
    let adjacencies = grid.adjacencies();
    let edges = if mode.uses_borders() {
        edge_states(&adjacencies, answer)?
    } else if let Some(&(low, high, _)) = answer.edges.first() {
        return Err(format!(
            "the edge between cells {low} and {high} has a state, but this puzzle's answers have \
             no borders"
        ));
    } else {
        Vec::new()
    };

    for &(cell, color) in puzzle.color_clues() {
        if colors[usize::from(cell)] != Some(color) {
            return Err(format!(
                "cell {cell} must be {}, as the puzzle gives it",
                color.name()
            ));
        }
    }
    for clue in puzzle.edge_clues() {
        if !edges.contains(clue) {
            let &(low, high, state) = clue;
            let demand = match state {
                EdgeState::Open => "stay open",
                EdgeState::Border => "be a border",
            };
            return Err(format!(
                "the edge between cells {low} and {high} must {demand}, as the puzzle gives it"
            ));
        }
    }
    for &(low, high, relation) in puzzle.relations() {
        let alike = colors[usize::from(low)] == colors[usize::from(high)];
        if alike != (relation == Relation::Same) {
            let demand = match relation {
                Relation::Same => "the same color",
                Relation::Different => "different colors",
            };
            return Err(format!(
                "cells {low} and {high} must have {demand}, as the puzzle gives it"
            ));
        }
    }

    if puzzle.rules().alternate {
        for &(low, high) in &adjacencies {
            if let Some(color) = colors[usize::from(low)]
                && colors[usize::from(high)] == Some(color)
            {
                return Err(format!(
                    "cells {low} and {high} share a side and are both {}",
                    color.name()
                ));
            }
        }
    }

    if let Some(runs) = &puzzle.rules().runs {
        line_runs(grid, &colors, runs)?;
    }

    counted_cells(grid, &colors, puzzle.counts())?;
    path_conditions(grid, &colors, puzzle.chains())?;

    if let Some((tile_runs, tiles)) = puzzle.tile_runs().zip(tiles.as_ref()) {
        fixed_tiles(grid, tiles, tile_runs)?;
        tile_lines(grid, tiles, tile_runs)?;
    }

    let regions = Regions::new(grid, &edges);
    for &(low, high, state) in &edges {
        if state == EdgeState::Border && regions.of(low) == regions.of(high) {
            return Err(format!(
                "the border between cells {low} and {high} has the same region on both sides"
            ));
        }
    }

    if let Some(size) = puzzle.rules().region_size {
        region_sizes(grid, &regions, usize::from(size))?;
    }

    if let Some(shape) = puzzle.rules().region_shape {
        region_shapes(grid, &regions, shape)?;
    }

    region_areas(grid, &regions, puzzle.area_clues())?;
    region_differences(grid, &regions, puzzle.difference_clues())?;
    marked_shapes(grid, &regions, puzzle.shape_clues())
}

/// The letter the board shows for a column. A board has at most 25 columns,
/// so the letters run from A to Y.
fn column_letter(column: u8) -> char {
    char::from(b'A' + column)
}

/// The name of a cell as the board shows it: its column letter and its row
/// number.
fn coordinate(grid: &Grid, cell: CellId) -> String {
    let column = column_letter(grid.column(cell));
    let row = u16::from(grid.row(cell)) + 1;
    format!("{column}{row}")
}

/// Checks that the regions beside each side with a difference clue differ in
/// size as the clue says, in the order of the sides. Two cells in one region
/// are in regions that differ by nothing.
fn region_differences(
    grid: &Grid,
    regions: &Regions,
    differences: &[(CellId, CellId, u8)],
) -> Result<(), String> {
    for &(low, high, difference) in differences {
        let (first, second) = (regions.of(low), regions.of(high));
        let (low_name, high_name) = (coordinate(grid, low), coordinate(grid, high));
        let low_count = regions.count(first);
        if first == second {
            if difference != 0 {
                return Err(format!(
                    "{low_name} and {high_name} are in the same region of {}. The clue between \
                     them calls for a difference of {difference}.",
                    cells(low_count)
                ));
            }
            continue;
        }
        let high_count = regions.count(second);
        let found = low_count.abs_diff(high_count);
        if found != usize::from(difference) {
            return Err(format!(
                "{low_name} is in a region of {} and {high_name} is in a region of {}, a \
                 difference of {found}. The clue between them calls for {difference}.",
                cells(low_count),
                cells(high_count)
            ));
        }
    }
    Ok(())
}

/// Checks that the region containing each marked cell has as many cells as
/// the cell's number says, in the order of the marked cells.
fn region_areas(grid: &Grid, regions: &Regions, areas: &[(CellId, u8)]) -> Result<(), String> {
    for &(marked, size) in areas {
        let count = regions.count(regions.of(marked));
        if count != usize::from(size) {
            return Err(format!(
                "{} is in a region of {}. Its number calls for {size}.",
                coordinate(grid, marked),
                cells(count)
            ));
        }
    }
    Ok(())
}

/// Checks that every count clue finds its number of cells of its color in its
/// row, column, or path, in the order of the clues. Every clue is judged on
/// its own, whatever other clues its cells carry, and a hole in a row or
/// column has no color to count.
fn counted_cells(
    grid: &Grid,
    colors: &[Option<Color>],
    counts: &[CountClue],
) -> Result<(), String> {
    for (index, clue) in counts.iter().enumerate() {
        let (color, count) = (clue.color(), clue.count());
        let has_color = |cell: &CellId| colors[usize::from(*cell)] == Some(color);
        let (found, total, name) = match clue.target() {
            &CountTarget::Row(row) => {
                let cells = grid.row_cells(row);
                let cells: Vec<CellId> = cells.filter(|&cell| grid.is_active(cell)).collect();
                let found = cells.iter().filter(|&cell| has_color(cell)).count();
                (found, cells.len(), format!("Row {}", row + 1))
            }
            &CountTarget::Column(column) => {
                let cells = grid.column_cells(column);
                let cells: Vec<CellId> = cells.filter(|&cell| grid.is_active(cell)).collect();
                let found = cells.iter().filter(|&cell| has_color(cell)).count();
                let letter = column_letter(column);
                (found, cells.len(), format!("Column {letter}"))
            }
            CountTarget::Path(cells) => {
                let found = cells.iter().filter(|&cell| has_color(cell)).count();
                let ends = cells.first().zip(cells.last());
                let name = ends.map_or_else(String::new, |(&first, &last)| {
                    format!(
                        "The path from {} to {}",
                        coordinate(grid, first),
                        coordinate(grid, last)
                    )
                });
                (found, cells.len(), name)
            }
        };
        if found != usize::from(count) {
            let color = color.name();
            let cells = if found == 1 { "cell" } else { "cells" };
            // Even two paths with the same ends and length can visit different cells.
            let number = index + 1;
            return Err(format!(
                "{name} has {found} {color} {cells} out of {total}. Count #{number} calls for {count}."
            ));
        }
    }
    Ok(())
}

/// Checks that every path condition holds, in the order of the clues. Each
/// step is read from the two colors at its ends and compared with what the
/// step says, the results are joined as the clue says, and the statement they
/// make must be true, or false for a negated clue. Every clue is judged on
/// its own, whatever else its cells and sides carry.
fn path_conditions(
    grid: &Grid,
    colors: &[Option<Color>],
    chains: &[ChainClue],
) -> Result<(), String> {
    for (index, clue) in chains.iter().enumerate() {
        // The first mismatch decides "all". The first match decides "any".
        // Apply the negation only after that decision.
        let cells = clue.cells();
        let same = |pair: &[CellId]| colors[usize::from(pair[0])] == colors[usize::from(pair[1])];
        let any = clue.join() == ChainJoin::Any;
        let decisive = cells
            .windows(2)
            .zip(clue.steps())
            .position(|(pair, &step)| {
                let matched = same(pair) == (step == Relation::Same);
                matched == any
            });
        let statement = if any {
            decisive.is_some()
        } else {
            decisive.is_none()
        };
        if statement != clue.negate() {
            continue;
        }

        // Every validated path has at least one step. If they all had the
        // same outcome, use the first to illustrate the failed condition.
        let step = decisive.unwrap_or(0);
        let from = coordinate(grid, cells[step]);
        let to = coordinate(grid, cells[step + 1]);
        let actual = if same(&cells[step..]) {
            "the same color"
        } else {
            "different colors"
        };
        let comparison = match clue.steps()[step] {
            Relation::Same => "same",
            Relation::Different => "different",
        };
        let reason = match (clue.join(), clue.negate()) {
            (ChainJoin::All, false) => "Every step must match. This step does not.",
            (ChainJoin::Any, true) => "No step may match. This step matches.",
            (ChainJoin::All, true) => "At least one step must fail, but every step matches.",
            (ChainJoin::Any, false) => "At least one step must match, but none do.",
        };
        let number = index + 1;
        let first = coordinate(grid, cells[0]);
        let last = coordinate(grid, cells[cells.len() - 1]);
        return Err(format!(
            "Path condition #{number} from {first} to {last}. {from} and {to} have {actual}. \
             The step is marked {comparison}. {reason}"
        ));
    }
    Ok(())
}

/// Checks that every row and column with a clue holds the runs of ink its
/// clue lists, rows first.
fn line_runs(grid: &Grid, colors: &[Option<Color>], runs: &Runs) -> Result<(), String> {
    let ink = runs.ink();
    // A hole has no color, so it ends a run just as a background cell does.
    let inked = |cell: CellId| colors[usize::from(cell)] == Some(ink);
    for row in 0..grid.height() {
        if let Some(clue) = runs.row(row) {
            compare_runs(
                format_args!("Row {}", row + 1),
                &stretches(grid.row_cells(row).map(inked)),
                clue,
            )?;
        }
    }
    for column in 0..grid.width() {
        if let Some(clue) = runs.column(column) {
            let letter = column_letter(column);
            compare_runs(
                format_args!("Column {letter}"),
                &stretches(grid.column_cells(column).map(inked)),
                clue,
            )?;
        }
    }
    Ok(())
}

/// The value the answer gives each cell of a puzzle with tile runs, once the
/// answer is known to hold tiles and no colors. Any other puzzle has nothing
/// here, and its answer must list no tiles.
fn answered_tiles(
    puzzle: &Puzzle,
    answer: &Answer,
) -> Result<Option<Vec<Option<TileValue>>>, String> {
    let Some(tile_runs) = puzzle.tile_runs() else {
        return match answer.tiles.first() {
            Some(&(cell, _)) => Err(format!(
                "cell {cell} has a tile value, but this puzzle's answers have no tiles"
            )),
            None => Ok(None),
        };
    };
    if let Some(&(cell, _)) = answer.colors.first() {
        return Err(format!(
            "cell {cell} is colored, but this puzzle's cells take tiles"
        ));
    }
    cell_tiles(puzzle.grid(), tile_runs, answer).map(Some)
}

/// The value the answer gives each cell, indexed by cell ID, once it is known
/// to give every active cell exactly one value the palette has, and nothing
/// else.
fn cell_tiles(
    grid: &Grid,
    tile_runs: &TileRuns,
    answer: &Answer,
) -> Result<Vec<Option<TileValue>>, String> {
    let mut tiles = vec![None; usize::from(grid.cell_count())];
    for &(cell, value) in &answer.tiles {
        if !grid.is_active(cell) {
            return Err(format!("cell {cell} is not a cell of this puzzle"));
        }
        if let TileValue::Tile(id) = value
            && !tile_runs.has_tile(id)
        {
            return Err(format!(
                "cell {cell} has tile {id:?}, which is not in this puzzle's palette"
            ));
        }
        if tiles[usize::from(cell)].replace(value).is_some() {
            return Err(format!("cell {cell} has more than one value"));
        }
    }
    match grid
        .cells()
        .find(|&cell| tiles[usize::from(cell)].is_none())
    {
        Some(cell) => Err(format!("cell {cell} has neither a tile nor background")),
        None => Ok(tiles),
    }
}

/// Checks that every cell with a fixed value holds it, in the order of the
/// cells.
fn fixed_tiles(
    grid: &Grid,
    tiles: &[Option<TileValue>],
    tile_runs: &TileRuns,
) -> Result<(), String> {
    for &(cell, fixed) in tile_runs.fixed() {
        if tiles[usize::from(cell)] != Some(fixed) {
            let demand = match fixed {
                TileValue::Background => "background".to_owned(),
                TileValue::Tile(id) => format!("tile {id}"),
            };
            return Err(format!(
                "{} must be {demand}, as the puzzle gives it.",
                coordinate(grid, cell)
            ));
        }
    }
    Ok(())
}

/// Checks that every row and column with a tile clue holds the runs its clue
/// lists, rows first. The runs are read off the line itself: each stretch of
/// one tile, ended by background, a hole, another tile, or the end of the
/// line.
fn tile_lines(
    grid: &Grid,
    tiles: &[Option<TileValue>],
    tile_runs: &TileRuns,
) -> Result<(), String> {
    // A hole has no value, so it ends a run just as background does.
    let tile = |cell: CellId| match tiles[usize::from(cell)] {
        Some(TileValue::Tile(id)) => Some(id),
        Some(TileValue::Background) | None => None,
    };
    for row in 0..grid.height() {
        if let Some(clue) = tile_runs.row(row) {
            compare_tile_runs(
                format_args!("Row {}", row + 1),
                &tile_stretches(grid.row_cells(row).map(tile)),
                clue,
            )?;
        }
    }
    for column in 0..grid.width() {
        if let Some(clue) = tile_runs.column(column) {
            let letter = column_letter(column);
            compare_tile_runs(
                format_args!("Column {letter}"),
                &tile_stretches(grid.column_cells(column).map(tile)),
                clue,
            )?;
        }
    }
    Ok(())
}

/// The unbroken stretches of one tile along a line, in order, each with its
/// length and its tile. A place without a tile ends a stretch, and so does a
/// place with another tile, which begins the next one at once.
fn tile_stretches(places: impl Iterator<Item = Option<char>>) -> Vec<TileRun> {
    let mut stretches: Vec<TileRun> = Vec::new();
    let mut previous = None;
    for place in places {
        if let Some(id) = place {
            match stretches.last_mut() {
                Some((length, tile)) if previous == Some(id) && *tile == id => *length += 1,
                _ => stretches.push((1, id)),
            }
        }
        previous = place;
    }
    stretches
}

/// Show the player the runs their line holds beside the runs its clue lists.
fn compare_tile_runs(
    line: std::fmt::Arguments<'_>,
    found: &[TileRun],
    clue: &[TileRun],
) -> Result<(), String> {
    if found == clue {
        return Ok(());
    }
    let list = |runs: &[TileRun]| {
        let runs: Vec<_> = runs
            .iter()
            .map(|(length, tile)| format!("{length}{tile}"))
            .collect();
        runs.join(", ")
    };
    Err(match (found, clue) {
        (_, []) => format!(
            "{line} has runs of {}. The clue calls for no tiles.",
            list(found)
        ),
        ([], _) => format!("{line} has no tiles. The clue calls for {}.", list(clue)),
        _ => format!(
            "{line} has runs of {}. The clue calls for {}.",
            list(found),
            list(clue)
        ),
    })
}

/// The lengths of the unbroken stretches of marked places along a line, in
/// order.
fn stretches(marks: impl Iterator<Item = bool>) -> Vec<u8> {
    let mut lengths = Vec::new();
    let mut current = 0;
    for marked in marks {
        if marked {
            current += 1;
        } else if current > 0 {
            lengths.push(current);
            current = 0;
        }
    }
    if current > 0 {
        lengths.push(current);
    }
    lengths
}

/// Show the player the clue and the runs they marked, whichever color is ink.
fn compare_runs(line: std::fmt::Arguments<'_>, found: &[u8], clue: &[u8]) -> Result<(), String> {
    if found == clue {
        return Ok(());
    }
    let list = |lengths: &[u8]| {
        let lengths: Vec<_> = lengths.iter().map(u8::to_string).collect();
        lengths.join(", ")
    };
    Err(match (found, clue) {
        (_, []) => format!("{line} must have no ink."),
        ([], _) => format!("{line} has no ink. The clue calls for {}.", list(clue)),
        _ => format!(
            "{line} has runs of {}. The clue calls for {}.",
            list(found),
            list(clue)
        ),
    })
}

/// Counts active cells by region and reports the first cell in a region of the wrong size.
fn region_sizes(grid: &Grid, regions: &Regions, size: usize) -> Result<(), String> {
    for cell in grid.cells() {
        let count = regions.count(regions.of(cell));
        if count != size {
            return Err(format!(
                "the region containing cell {cell} has {}, but every region needs {}",
                cells(count),
                cells(size)
            ));
        }
    }
    Ok(())
}

/// Checks that the region containing each marked cell matches the cell's
/// shape, in the order of the marked cells. Every clue is judged on its own,
/// so two marked cells in one region are each compared with it.
fn marked_shapes(
    grid: &Grid,
    regions: &Regions,
    shapes: &[(CellId, RegionShape)],
) -> Result<(), String> {
    for &(marked, shape) in shapes {
        let region = region_outline(grid, regions, regions.of(marked));
        let name = coordinate(grid, marked);
        if region.len() != usize::from(shape.cell_count()) {
            return Err(format!(
                "{name} is in a region of {}. Its shape has {}.",
                cells(region.len()),
                cells(usize::from(shape.cell_count()))
            ));
        }
        if !turns(shape).contains(&region) {
            return Err(format!(
                "The region containing {name} does not match the shape in {name}, which may be \
                 turned but not flipped."
            ));
        }
    }
    Ok(())
}

/// The outline of the region that `name` names.
fn region_outline(grid: &Grid, regions: &Regions, name: CellId) -> Vec<(u8, u8)> {
    outline(
        grid.cells()
            .filter(|&member| regions.of(member) == name)
            .map(|member| (grid.column(member), grid.row(member))),
    )
}

/// Checks that every region matches `shape`.
fn region_shapes(grid: &Grid, regions: &Regions, shape: RegionShape) -> Result<(), String> {
    let turns = turns(shape);
    // Each region is looked at once, when its lowest cell comes up.
    let mut seen = vec![false; usize::from(grid.cell_count())];
    for cell in grid.cells() {
        let name = regions.of(cell);
        if std::mem::replace(&mut seen[usize::from(name)], true) {
            continue;
        }
        let region = region_outline(grid, regions, name);
        if region.len() != usize::from(shape.cell_count()) {
            return Err(format!(
                "the region containing cell {cell} has {}, but the required shape has {}",
                cells(region.len()),
                cells(usize::from(shape.cell_count()))
            ));
        }
        if !turns.contains(&region) {
            return Err(format!(
                "the region containing cell {cell} does not match the required shape, which may \
                 be turned but not flipped"
            ));
        }
    }
    Ok(())
}

/// A set of cells as offsets from the top left corner of the smallest
/// rectangle around them, row by row. Two sets have the same outline exactly
/// when moving one of them gives the other.
fn outline(cells: impl Iterator<Item = (u8, u8)>) -> Vec<(u8, u8)> {
    let cells: Vec<_> = cells.collect();
    let left = cells.iter().map(|&(x, _)| x).min().unwrap_or(0);
    let top = cells.iter().map(|&(_, y)| y).min().unwrap_or(0);
    let mut outline: Vec<_> = cells
        .into_iter()
        .map(|(x, y)| (x - left, y - top))
        .collect();
    outline.sort_unstable_by_key(|&(x, y)| (y, x));
    outline
}

/// The outline of the shape after each turn its transformations allow.
fn turns(shape: RegionShape) -> Vec<Vec<(u8, u8)>> {
    let quarter_turns = match shape.transformations() {
        Transformations::Rotations => 3,
    };
    let mut turns = vec![outline(shape.cells())];
    for _ in 0..quarter_turns {
        // A quarter turn clockwise sends the bottom row to the left column.
        let last: &[(u8, u8)] = &turns[turns.len() - 1];
        let bottom = last.iter().map(|&(_, y)| y).max().unwrap_or(0);
        let turned = outline(last.iter().map(|&(x, y)| (bottom - y, x)));
        turns.push(turned);
    }
    turns
}

/// The color the answer gives each cell, indexed by cell ID, once it is known
/// to color every active cell exactly once and nothing else.
fn cell_colors(grid: &Grid, answer: &Answer) -> Result<Vec<Option<Color>>, String> {
    let mut colors = vec![None; usize::from(grid.cell_count())];
    for &(cell, color) in &answer.colors {
        if !grid.is_active(cell) {
            return Err(format!("cell {cell} is not a cell of this puzzle"));
        }
        if colors[usize::from(cell)].replace(color).is_some() {
            return Err(format!("cell {cell} is colored more than once"));
        }
    }
    match grid
        .cells()
        .find(|&cell| colors[usize::from(cell)].is_none())
    {
        Some(cell) => Err(format!("cell {cell} has no color")),
        None => Ok(colors),
    }
}

/// Each of `adjacencies`, in their order, with the state the answer gives it,
/// once the answer is known to settle every one of them exactly once and
/// nothing else.
fn edge_states(
    adjacencies: &[(CellId, CellId)],
    answer: &Answer,
) -> Result<Vec<(CellId, CellId, EdgeState)>, String> {
    let mut states = vec![None; adjacencies.len()];
    for &(low, high, state) in &answer.edges {
        let Ok(index) = adjacencies.binary_search(&(low, high)) else {
            return Err(format!(
                "cells {low} and {high} do not share an edge of this puzzle"
            ));
        };
        if states[index].replace(state).is_some() {
            return Err(format!(
                "the edge between cells {low} and {high} is listed more than once"
            ));
        }
    }
    adjacencies
        .iter()
        .zip(states)
        .map(|(&(low, high), state)| {
            state.map(|state| (low, high, state)).ok_or_else(|| {
                format!("the edge between cells {low} and {high} is neither open nor a border")
            })
        })
        .collect()
}

fn cells(count: usize) -> String {
    if count == 1 {
        "1 cell".to_owned()
    } else {
        format!("{count} cells")
    }
}

/// The regions formed by joining cells across open edges, as a union-find
/// forest in which every region is named by one of its cells.
///
/// Once every open edge has joined its two cells, every cell points
/// straight at the cell that names its region, and each name knows how many
/// cells its region has. A large board can have several hundred regions and
/// as many clues that ask about them, so neither is worked out again for
/// each question.
struct Regions {
    /// For each cell ID, the cell that names its region. While the regions
    /// are being joined it may be a cell on the way to that one.
    parent: Vec<CellId>,
    /// For each cell ID that names a region, the number of active cells in
    /// the region.
    counts: Vec<usize>,
}

impl Regions {
    /// The regions of `grid` that the open edges among `edges` make.
    fn new(grid: &Grid, edges: &[(CellId, CellId, EdgeState)]) -> Self {
        let mut regions = Self {
            parent: (0..grid.cell_count()).collect(),
            counts: Vec::new(),
        };
        for &(low, high, state) in edges {
            if state == EdgeState::Open {
                regions.join(low, high);
            }
        }
        regions.settle(grid);
        regions
    }

    /// The cell that names the region containing `cell`.
    fn of(&self, mut cell: CellId) -> CellId {
        while self.parent[usize::from(cell)] != cell {
            cell = self.parent[usize::from(cell)];
        }
        cell
    }

    fn join(&mut self, first: CellId, second: CellId) {
        let (first, second) = (self.of(first), self.of(second));
        self.parent[usize::from(first)] = second;
    }

    /// Points every cell straight at the name of its region and counts the
    /// active cells of each region.
    fn settle(&mut self, grid: &Grid) {
        for cell in 0..grid.cell_count() {
            let name = self.of(cell);
            // Every cell on the way gets the name too, so no chain is walked
            // twice.
            let mut on_the_way = cell;
            while on_the_way != name {
                on_the_way = std::mem::replace(&mut self.parent[usize::from(on_the_way)], name);
            }
        }
        self.counts = vec![0; self.parent.len()];
        for cell in grid.cells() {
            self.counts[usize::from(self.parent[usize::from(cell)])] += 1;
        }
    }

    /// The number of cells in the region that `name` names.
    fn count(&self, name: CellId) -> usize {
        self.counts[usize::from(name)]
    }
}
