import { cellColumn, cellName, cellRow } from "../model/geometry";
import { MAX_PATH_CELLS, MIN_PATH_CELLS } from "../model/puzzle";

// Drawing a count path: an ordered list of distinct active cells, each sharing a side with the next.
// Every edit returns a new list, so the dialog can keep a step it may throw away.

export interface PathBoard {
  readonly width: number;
  readonly height: number;
  /** Whether a cell is on the board and not cut out. */
  readonly active: (cell: number) => boolean;
}

export function sharesSide(width: number, a: number, b: number): boolean {
  const dr = Math.abs(cellRow(width, a) - cellRow(width, b));
  const dc = Math.abs(cellColumn(width, a) - cellColumn(width, b));
  return dr + dc === 1;
}

export type PathChange = "start" | "extend" | "shorten" | "cut" | "clear" | "refused";

export interface PathEdit {
  readonly cells: number[];
  readonly change: PathChange;
  /** What happened, or why nothing did, for the status line and screen readers. */
  readonly message: string;
}

const refused = (cells: readonly number[], message: string): PathEdit => ({ cells: [...cells], change: "refused", message });

/**
 * A tap, click, Space or Enter on a cell. The first cell starts the path, a cell beside its end
 * extends it, its last cell is taken back, and an earlier cell cuts the path short there. Any other
 * cell is refused with the reason, so a stray tap never throws away a drawing.
 */
export function tapPath(board: PathBoard, cells: readonly number[], cell: number): PathEdit {
  const name = cellName(board.width, cell);
  if (!board.active(cell)) return refused(cells, `${name} is cut out, so a path cannot use it.`);
  const last = cells.at(-1);
  if (last === undefined) return { cells: [cell], change: "start", message: `Path starts at ${name}.` };
  if (cell === last) {
    const next = cells.slice(0, -1);
    return next.length === 0
      ? { cells: next, change: "clear", message: "Path cleared." }
      : { cells: next, change: "shorten", message: `Took back ${name}. The path ends at ${cellName(board.width, next.at(-1)!)}.` };
  }
  const at = cells.indexOf(cell);
  if (at >= 0) {
    const next = cells.slice(0, at + 1);
    return { cells: next, change: "cut", message: `Path now ends at ${name}, ${next.length} ${next.length === 1 ? "cell" : "cells"}.` };
  }
  const lastName = cellName(board.width, last);
  if (!sharesSide(board.width, last, cell)) {
    return refused(cells, `${name} is not next to ${lastName}, the end of the path. Choose a cell beside ${lastName}, or start over.`);
  }
  if (cells.length >= MAX_PATH_CELLS) return refused(cells, `A path can have at most ${MAX_PATH_CELLS} cells.`);
  return { cells: [...cells, cell], change: "extend", message: `Added ${name}, ${cells.length + 1} cells.` };
}

/**
 * The next cell a drag or Shift + Arrow reaches. Going back onto the cell before the end takes the end
 * back, so a drag can retrace its steps. A cell beside the end that the path has not used extends it.
 * Anything else, such as a cell already on the path or a jump across a corner, changes nothing.
 */
export function stepPath(board: PathBoard, cells: readonly number[], cell: number): PathEdit {
  const last = cells.at(-1);
  if (last === undefined) return tapPath(board, cells, cell);
  if (cell === last) return refused(cells, "");
  if (cells.length >= 2 && cell === cells.at(-2)) {
    return { cells: cells.slice(0, -1), change: "shorten", message: `Took back ${cellName(board.width, last)}.` };
  }
  const name = cellName(board.width, cell);
  if (!board.active(cell)) return refused(cells, `${name} is cut out, so a path cannot use it.`);
  if (cells.includes(cell)) return refused(cells, `${name} is already on the path. A path visits each cell once.`);
  if (!sharesSide(board.width, last, cell)) return refused(cells, "");
  if (cells.length >= MAX_PATH_CELLS) return refused(cells, `A path can have at most ${MAX_PATH_CELLS} cells.`);
  return { cells: [...cells, cell], change: "extend", message: `Added ${name}, ${cells.length + 1} cells.` };
}

/** Whether a path can be saved, and why not. */
export function pathProblem(board: PathBoard, cells: readonly number[]): string | null {
  if (cells.length < MIN_PATH_CELLS) {
    return cells.length === 0
      ? "Draw a path of at least 2 cells: press a cell and drag, or tap cells one after another."
      : "Add at least one more cell next to the end of the path.";
  }
  if (cells.length > MAX_PATH_CELLS) return `A path can have at most ${MAX_PATH_CELLS} cells.`;
  if (new Set(cells).size !== cells.length) return "A path visits each cell once.";
  for (const cell of cells) if (!board.active(cell)) return `${cellName(board.width, cell)} is cut out.`;
  for (let step = 1; step < cells.length; step += 1) {
    if (!sharesSide(board.width, cells[step - 1]!, cells[step]!)) return "Each cell of a path must share a side with the next.";
  }
  return null;
}

/** The board cells a pointer passes between two points, given in cell widths from the grid's corner. */
export function cellsBetween(
  board: Pick<PathBoard, "width" | "height">,
  from: { x: number; y: number },
  to: { x: number; y: number },
): number[] {
  const at = ({ x, y }: { x: number; y: number }): number | null => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const column = Math.floor(x);
    const row = Math.floor(y);
    return column < 0 || row < 0 || column >= board.width || row >= board.height ? null : row * board.width + column;
  };
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 0.2));
  const start = at(from);
  const result: number[] = [];
  let previous = start;
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const cell = at({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    if (cell !== null && cell !== previous) {
      result.push(cell);
      previous = cell;
    }
  }
  return result;
}
