import { MAX_RUN_LENGTH, MAX_RUNS_PER_LINE, type Puzzle, type RunLine } from "../engine";
import { holeSet } from "./geometry";
import { colorClueMap, runsOf } from "./puzzle";
import { allLines, clueOf, lineName, sameLine, type LineRef } from "./runClues";
import { readRuns, runLineCells, type LineMark, type RunAxis } from "./runLines";

// Drawing a picture to generate row and column run clues. The drawing is the fill pattern the
// author wants players to find: ink or background on every active cell. It stays in the editor and
// the local draft; only the clues it produces are saved in the puzzle. Fixed colors are part of the
// picture and cannot be changed while drawing, and holes stay empty and break runs.

/** What a pointer stroke or key does to the cells it covers. */
export type PictureTool = "ink" | "erase";

/** How a cell takes part in a drawing: drawable, a hole, or held by a fixed color clue. */
export type PictureCellKind = "free" | "hole" | "fixed-ink" | "fixed-background";

/** The cells of a puzzle as a drawing sees them. */
export interface PictureBoard {
  readonly width: number;
  readonly height: number;
  /** One entry per cell ID. */
  readonly kinds: readonly PictureCellKind[];
}

/** The ink cells of a drawing. Every other active cell is background. */
export type PictureInk = ReadonlySet<number>;

export function pictureBoard(puzzle: Puzzle): PictureBoard {
  const { width, height } = puzzle;
  const holes = holeSet(puzzle);
  const givens = colorClueMap(puzzle);
  // Without run clues yet, blue is the ink a new run rule starts with.
  const ink = runsOf(puzzle)?.ink ?? "blue";
  const kinds = Array.from({ length: width * height }, (_, id): PictureCellKind => {
    if (holes.has(id)) return "hole";
    const given = givens.get(id);
    if (given === undefined) return "free";
    return given === ink ? "fixed-ink" : "fixed-background";
  });
  return { width, height, kinds };
}

/** Whether a stroke or key may change the cell. */
export function isDrawable(board: PictureBoard, id: number): boolean {
  return board.kinds[id] === "free";
}

/** The fixed ink cells, which every drawing holds. */
function fixedInk(board: PictureBoard): number[] {
  return board.kinds.flatMap((kind, id) => (kind === "fixed-ink" ? [id] : []));
}

/**
 * The drawing an editor opens with: an earlier drawing's ink on cells that can still hold it, or
 * none, plus every fixed ink cell. Cells that became holes or fixed background since are dropped.
 */
export function startingInk(board: PictureBoard, drawing: readonly number[] | null): PictureInk {
  const ink = new Set(fixedInk(board));
  for (const id of drawing ?? []) if (isDrawable(board, id)) ink.add(id);
  return ink;
}

/**
 * Applies a tool to cells, skipping holes and fixed colors. Returns the same set when nothing
 * changes, so callers can leave the stroke out of undo history.
 */
export function paintCells(board: PictureBoard, ink: PictureInk, cells: readonly number[], tool: PictureTool): PictureInk {
  const changed = cells.filter((id) => isDrawable(board, id) && ink.has(id) !== (tool === "ink"));
  if (changed.length === 0) return ink;
  const next = new Set(ink);
  for (const id of changed) {
    if (tool === "ink") next.add(id);
    else next.delete(id);
  }
  return next;
}

/** Switches one drawable cell between ink and background. */
export function toggleCell(board: PictureBoard, ink: PictureInk, id: number): PictureInk {
  return paintCells(board, ink, [id], ink.has(id) ? "erase" : "ink");
}

/** Erases every drawable cell; fixed ink stays. */
export function clearInk(board: PictureBoard, ink: PictureInk): PictureInk {
  return paintCells(board, ink, [...ink], "erase");
}

/** The drawing as sorted cell IDs, the form an editor hands back. */
export function inkList(ink: PictureInk): number[] {
  return [...ink].sort((a, b) => a - b);
}

/** The clues a drawing produces: every line has one, `[]` where it holds no ink. */
export interface PictureClues {
  readonly rows: number[][];
  readonly columns: number[][];
}

function lineRuns(board: PictureBoard, ink: PictureInk, axis: RunAxis, index: number): number[] {
  const marks = runLineCells(board, axis, index).map(
    (id): LineMark => (board.kinds[id] === "hole" ? "hole" : ink.has(id) ? "ink" : "background"),
  );
  return readRuns(marks);
}

export function pictureClues(board: PictureBoard, ink: PictureInk): PictureClues {
  return {
    rows: Array.from({ length: board.height }, (_, index) => lineRuns(board, ink, "row", index)),
    columns: Array.from({ length: board.width }, (_, index) => lineRuns(board, ink, "column", index)),
  };
}

/** The clue a drawing gives one line. */
export function pictureClue(clues: PictureClues, line: LineRef): number[] {
  return (line.axis === "row" ? clues.rows : clues.columns)[line.index] ?? [];
}

/** A line whose saved clue would differ from the one the puzzle has now. */
export interface ClueChange {
  readonly line: LineRef;
  /** The puzzle's clue now, `null` for none. */
  readonly before: RunLine;
  readonly after: number[];
}

/** Every line, rows then columns, whose clue the drawing would add or replace. */
export function clueChanges(puzzle: Puzzle, clues: PictureClues): ClueChange[] {
  const runs = runsOf(puzzle);
  return allLines(puzzle).flatMap((line) => {
    const before = runs === null ? null : clueOf(runs, line);
    const after = pictureClue(clues, line);
    return sameLine(before, after) ? [] : [{ line, before, after }];
  });
}

/** Lines whose clue cannot be stored: runs longer, or more of them, than a file allows. */
export function unstorableLines(clues: PictureClues): LineRef[] {
  const tooBig = (runs: readonly number[]): boolean =>
    runs.length > MAX_RUNS_PER_LINE || runs.some((length) => length > MAX_RUN_LENGTH);
  return [
    ...clues.rows.flatMap((runs, index): LineRef[] => (tooBig(runs) ? [{ axis: "row", index }] : [])),
    ...clues.columns.flatMap((runs, index): LineRef[] => (tooBig(runs) ? [{ axis: "column", index }] : [])),
  ];
}

/** A clue as the editor shows and reads it: `0` for a line with no ink, otherwise its runs in order. */
export function pictureClueText(runs: readonly number[]): string {
  return runs.length === 0 ? "0" : runs.join(" ");
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

/**
 * What saving would do to the puzzle's clues, in one sentence. Existing clues that would be
 * replaced are named first, since they are what an author could lose.
 */
export function changeSummary(changes: readonly ClueChange[]): string {
  if (changes.length === 0) return "The run clues already match this picture. Saving changes nothing.";
  const replaced = changes.filter((change) => change.before !== null);
  const added = changes.length - replaced.length;
  const parts: string[] = [];
  if (replaced.length > 0) {
    const names = replaced.map((change) => lineName(change.line));
    const listed =
      names.length <= 3 ? names.join(", ").replace(/, ([^,]*)$/u, " and $1") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
    parts.push(`replaces the existing ${replaced.length === 1 ? "clue" : "clues"} of ${listed}`);
  }
  if (added > 0) parts.push(`adds clues to ${plural(added, "line")} that ${added === 1 ? "has" : "have"} none`);
  return `Saving ${parts.join(" and ")}.`;
}
