import type { Puzzle, TileLine, TileRun, TileRuns } from "../engine";
import type { Attempt } from "./answers";
import { activeCellIds, columnName, holeSet } from "./geometry";
import {
  answerModeOf,
  asksColors,
  isTileValue,
  tileClueMap,
  tileRunsOf,
  tileRunsProblems,
  TILE_BACKGROUND,
} from "./puzzle";
import { runLineCells, type LineState, type RunAxis } from "./runLines";

// Tile play and line feedback. Each active cell of a tile puzzle holds one value: a tile, named by
// its ID, or the background. A run is a maximal stretch of one tile along a row or column, so two
// runs of the same tile need a background cell or a hole between them while different tiles may
// touch. Tiles compare by ID alone: two tiles that look alike are still different values. Each line
// is judged on its own from the values along it, and an unmarked cell is undecided, never background.

/**
 * One gesture, tap, or key on tile cells: the cells it covered and the value they all take, a tile
 * ID, `"."` for background, or `null` to erase. The board decides what a repeated tap toggles and
 * which cells a gesture covers.
 */
export interface TileStroke {
  readonly cells: readonly number[];
  readonly value: string | null;
}

/** A cell of a line as the feedback reads it: a hole, an undecided cell, or a tile ID or `"."`. */
export type TileMark = { readonly kind: "hole" } | { readonly kind: "blank" } | { readonly kind: "value"; readonly value: string };

/** One row or column with its clue and how it stands. */
export interface TileLineReport {
  readonly axis: RunAxis;
  readonly index: number;
  /** The line's name as players read it: `Row 1` or `Column A`. */
  readonly name: string;
  readonly clue: TileLine;
  /**
   * `unclued` lines are unrestricted; `impossible` lines cannot match their clue whatever the
   * undecided cells become; `satisfied` lines match it once every undecided cell is read as
   * background; `open` lines can still go either way.
   */
  readonly state: LineState;
  /** Active cells along the line that hold neither a tile nor a background mark. */
  readonly blanks: number;
}

export interface TileReport {
  readonly rows: readonly TileLineReport[];
  readonly columns: readonly TileLineReport[];
}

const HOLE: TileMark = { kind: "hole" };
const BLANK: TileMark = { kind: "blank" };

/** The tile a mark holds, or `null` for a hole, an undecided cell, or background. */
function tileAt(mark: TileMark | undefined): string | null {
  return mark?.kind === "value" && mark.value !== TILE_BACKGROUND ? mark.value : null;
}

/** The clue of one row or column, `null` when the line has none or does not exist. */
export function tileLineClue(tiles: Pick<TileRuns, "rows" | "columns">, axis: RunAxis, index: number): TileLine {
  return (axis === "row" ? tiles.rows : tiles.columns)[index] ?? null;
}

/** The runs along a line in order, reading undecided cells as background. */
export function readTileRuns(marks: readonly TileMark[]): TileRun[] {
  const runs: TileRun[] = [];
  let current: string | null = null;
  let length = 0;
  for (const mark of marks) {
    const tile = tileAt(mark);
    if (tile !== null && tile === current) {
      length += 1;
      continue;
    }
    if (current !== null) runs.push([length, current]);
    current = tile;
    length = 1;
  }
  if (current !== null) runs.push([length, current]);
  return runs;
}

function sameRuns(first: readonly TileRun[], second: readonly TileRun[]): boolean {
  return (
    first.length === second.length &&
    first.every(([length, tile], index) => length === second[index]![0] && tile === second[index]![1])
  );
}

/**
 * Whether the undecided cells along a line can still be filled so that its runs equal the clue.
 * Marked tiles and background stay as they are, and a hole never holds a tile.
 *
 * The search walks the line once per clue position and never tries palette values, so its cost
 * depends on the line and the clue alone. At each cell it either leaves the cell without a tile or
 * starts the next run there. A run fits when every cell it covers is undecided or already holds its
 * tile, the cell after it does not hold that tile too, and it does not directly follow a run of the
 * same tile, since the two would merge into one.
 */
export function tileLineFeasible(marks: readonly TileMark[], clue: readonly TileRun[]): boolean {
  const size = marks.length;
  const runs = clue.length;
  // can[adjacent][i][j]: cells i.. can hold runs j.., where `adjacent` says cell i - 1 ends run j - 1.
  const table = (): boolean[][] => Array.from({ length: size + 1 }, () => new Array<boolean>(runs + 1).fill(false));
  const can = [table(), table()] as const;
  can[0][size]![runs] = true;
  can[1][size]![runs] = true;
  // A run may cover undecided cells and cells that already hold its tile, and nothing else.
  const spanFits = (start: number, length: number, tile: string): boolean => {
    for (let cell = start; cell < start + length; cell += 1) {
      const mark = marks[cell]!;
      if (mark.kind === "hole" || (mark.kind === "value" && mark.value !== tile)) return false;
    }
    return true;
  };
  for (let i = size - 1; i >= 0; i -= 1) {
    const empty = tileAt(marks[i]) === null;
    for (let j = runs; j >= 0; j -= 1) {
      const run = clue[j];
      let place = false;
      let touching = false;
      if (run !== undefined) {
        const [length, tile] = run;
        const end = i + length;
        if (length >= 1 && end <= size && spanFits(i, length, tile) && tileAt(marks[end]) !== tile) {
          place = can[1][end]![j + 1]!;
          touching = j > 0 && clue[j - 1]![1] === tile;
        }
      }
      const skip = empty && can[0][i + 1]![j]!;
      can[0][i]![j] = skip || place;
      can[1][i]![j] = skip || (place && !touching);
    }
  }
  return can[0][0]![0]!;
}

/** Judges one line from its marks alone. */
export function tileLineState(marks: readonly TileMark[], clue: TileLine): LineState {
  if (clue === null) return "unclued";
  if (sameRuns(readTileRuns(marks), clue)) return "satisfied";
  return tileLineFeasible(marks, clue) ? "open" : "impossible";
}

/**
 * Every decided cell's value in a tile puzzle: the given marks or answer values, then the fixed
 * values, which always win. Marks off the active cells and values the palette lacks are left out.
 */
export function tileValues(puzzle: Puzzle, marks?: ReadonlyMap<number, string>): Map<number, string> {
  const values = new Map<number, string>();
  const tiles = tileRunsOf(puzzle);
  if (tiles === null) return values;
  const active = new Set(activeCellIds(puzzle));
  for (const [id, value] of marks ?? []) if (active.has(id) && isTileValue(tiles, value)) values.set(id, value);
  for (const [id, value] of tileClueMap(puzzle)) if (active.has(id)) values.set(id, value);
  return values;
}

/**
 * Judges every row and column of a tile puzzle from the fixed values and the given marks, such as
 * an attempt's tiles or a complete answer's. Returns `null` when the puzzle has no tile palette.
 */
export function tileReport(puzzle: Puzzle, marks?: ReadonlyMap<number, string>): TileReport | null {
  const tiles = tileRunsOf(puzzle);
  if (tiles === null || !asksColors(answerModeOf(puzzle))) return null;
  const holes = holeSet(puzzle);
  const values = tileValues(puzzle, marks);
  const report = (axis: RunAxis, index: number): TileLineReport => {
    const line = runLineCells(puzzle, axis, index).map((id): TileMark => {
      if (holes.has(id)) return HOLE;
      const value = values.get(id);
      return value === undefined ? BLANK : { kind: "value", value };
    });
    const clue = tileLineClue(tiles, axis, index);
    return {
      axis,
      index,
      name: axis === "row" ? `Row ${index + 1}` : `Column ${columnName(index)}`,
      clue,
      state: tileLineState(line, clue),
      blanks: line.filter((mark) => mark.kind === "blank").length,
    };
  };
  return {
    rows: Array.from({ length: puzzle.height }, (_, index) => report("row", index)),
    columns: Array.from({ length: puzzle.width }, (_, index) => report("column", index)),
  };
}

/** How a clue reads aloud and in labels: `1W 2A`, `0, no tiles`, or `no clue`. */
export function tileClueText(clue: TileLine): string {
  if (clue === null) return "no clue";
  return clue.length === 0 ? "0, no tiles" : clue.map(([length, tile]) => `${length}${tile}`).join(" ");
}

/**
 * Applies one stroke as one edit: a tile ID or `"."` marks every covered cell with that value and
 * `null` erases. Holes, fixed cells, cells off the board, and repeated cells are skipped, and a
 * value the palette does not hold changes nothing. Returns the same attempt when nothing changes,
 * including on a puzzle without tiles, so the caller can leave it out of undo history. Borders and
 * every other kind of mark are left as they are.
 */
export function applyTileStroke(puzzle: Puzzle, attempt: Attempt, stroke: TileStroke): Attempt {
  const palette = tileRunsOf(puzzle);
  if (palette === null || !asksColors(answerModeOf(puzzle))) return attempt;
  const { value } = stroke;
  if (value !== null && !isTileValue(palette, value)) return attempt;
  const active = new Set(activeCellIds(puzzle));
  const fixed = tileClueMap(puzzle);
  const tiles = new Map(attempt.tiles);
  let changed = false;
  for (const id of stroke.cells) {
    if (!active.has(id) || fixed.has(id) || (tiles.get(id) ?? null) === value) continue;
    if (value === null) tiles.delete(id);
    else tiles.set(id, value);
    changed = true;
  }
  return changed ? { ...attempt, tiles } : attempt;
}

/**
 * Whether every row and column has a clue and the fixed values and marks satisfy each one with the
 * undecided cells read as background. Only then does reading them as background give one concrete
 * answer worth checking unasked; a line without a clue leaves its cells undecided. This says nothing
 * about borders or other rules.
 */
export function allTileRunsSatisfied(puzzle: Puzzle, attempt: Attempt): boolean {
  const tiles = tileRunsOf(puzzle);
  const report = tileReport(puzzle, attempt.tiles);
  if (tiles === null || report === null) return false;
  if (tiles.rows.length !== puzzle.height || tiles.columns.length !== puzzle.width) return false;
  return [...report.rows, ...report.columns].every((line) => line.clue !== null && line.state === "satisfied");
}

const nameList = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * Problems an author can see without solving: everything in the palette that the file format
 * rejects, then the lines whose clue cannot fit their holes and fixed values. An impossible clue is
 * well formed and stays in the puzzle for analysis; it only leaves the puzzle without an answer.
 */
export function tileWarnings(puzzle: Puzzle): string[] {
  const tiles = tileRunsOf(puzzle);
  if (tiles === null) return [];
  const warnings = tileRunsProblems(tiles);
  const report = tileReport(puzzle);
  const stuck = report === null ? [] : [...report.rows, ...report.columns].filter((line) => line.state === "impossible");
  if (stuck.length > 0) {
    const names = nameList(stuck.map((line) => line.name));
    warnings.push(
      `${names} cannot hold ${stuck.length === 1 ? "its clue" : "their clues"} between the ends, holes and fixed cells, so the puzzle has no answer.`,
    );
  }
  return warnings;
}
