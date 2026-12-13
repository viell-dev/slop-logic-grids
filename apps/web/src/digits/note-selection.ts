// How pointer and keyboard gestures choose several cells for pencil notes. The shell owns the
// selection: the board reports the cells a gesture chose and the active cell that keeps keyboard
// focus, and the shell narrows them again to cells that can take notes. Only empty, editable cells
// are chosen; givens and entered digits are passed over. Choosing cells never changes a mark.
import { isCell, keyAction, type DigitBoardShape, type DigitKey } from "./board";

/** A pointer position in cell widths from the grid's top-left corner. */
export interface GridPoint {
  readonly x: number;
  readonly y: number;
}

export interface GridSize {
  readonly width: number;
  readonly height: number;
}

/** The cells chosen for notes and the active cell, which need not be one of them. */
export interface NoteSelection {
  readonly cells: readonly number[];
  readonly active: number;
}

/** The longest gap, in cell widths, between points checked along a fast pointer movement. */
export const SAMPLE_SPACING = 0.25;

/** The cell under a grid point, or null outside the grid. */
export function cellAt(grid: GridSize, point: GridPoint): number | null {
  const column = Math.floor(point.x);
  const row = Math.floor(point.y);
  if (!Number.isFinite(column) || !Number.isFinite(row)) return null;
  return column >= 0 && row >= 0 && column < grid.width && row < grid.height ? row * grid.width + column : null;
}

/**
 * The cells a pointer passes over moving in a straight line from one point to the next, in order,
 * without the cell it started in. Points are checked at most `SAMPLE_SPACING` apart, so a fast
 * movement still visits the cells in between, while barely clipping a corner does not.
 */
export function cellsAlong(grid: GridSize, from: GridPoint, to: GridPoint): number[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / SAMPLE_SPACING));
  const result: number[] = [];
  let previous = cellAt(grid, from);
  for (let step = 1; step <= steps; step += 1) {
    const t = step / steps;
    const cell = cellAt(grid, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    if (cell !== null && cell !== previous) result.push(cell);
    if (cell !== null) previous = cell;
  }
  return result;
}

/** Adds a cell that is missing from a selection, or removes one that is in it. */
export function toggled(cells: readonly number[], cell: number): number[] {
  return cells.includes(cell) ? cells.filter((other) => other !== cell) : [...cells, cell];
}

/**
 * The cells chosen for notes before a gesture: the shell's selection, or, from a shell that does
 * not report one, the active cell when it can take notes.
 */
export function baseCells(selection: readonly number[] | undefined, active: number, eligible: (cell: number) => boolean): readonly number[] {
  return selection ?? (eligible(active) ? [active] : []);
}

/**
 * Whether a selection differs from the active cell alone: another cell is chosen, or the active
 * cell can take notes but was left out. Only then does the board show the chosen cells apart from
 * the active one; otherwise it looks and reads as an ordinary single selection.
 */
export function isBatch(cells: readonly number[], active: number, eligible: (cell: number) => boolean): boolean {
  return cells.some((cell) => cell !== active) || (eligible(active) && !cells.includes(active));
}

/**
 * One pointer drag over the board. Each eligible cell it reaches is added once and is never
 * removed again, so passing back over a cell during the same drag changes nothing. The active cell
 * follows the last eligible cell reached, or stays on the starting cell until one is.
 */
export class NoteDrag {
  /** Whether the pointer reached a cell other than the one it pressed. */
  dragged = false;
  active: number;
  private readonly chosen: number[];
  private last: GridPoint;

  constructor(
    private readonly grid: GridSize,
    readonly start: number,
    point: GridPoint,
    base: readonly number[],
    private readonly eligible: (cell: number) => boolean,
  ) {
    this.chosen = [...new Set(base)];
    this.active = start;
    this.last = point;
    this.visit(start);
  }

  get selection(): NoteSelection {
    return { cells: [...this.chosen], active: this.active };
  }

  /** Follows the pointer to a new position; returns whether the selection or active cell changed. */
  moveTo(point: GridPoint): boolean {
    const before = this.chosen.length;
    const active = this.active;
    const dragged = this.dragged;
    for (const cell of cellsAlong(this.grid, this.last, point)) {
      if (cell !== this.start) this.dragged = true;
      this.visit(cell);
    }
    this.last = point;
    return this.chosen.length !== before || this.active !== active || this.dragged !== dragged;
  }

  private visit(cell: number): void {
    if (!this.eligible(cell)) return;
    if (!this.chosen.includes(cell)) this.chosen.push(cell);
    this.active = cell;
  }
}

export interface NoteKeyState {
  /** The active cell. */
  readonly selected: number;
  /** The cells chosen for notes, from `baseCells`. */
  readonly cells: readonly number[];
  /** Whether a tap or move keeps the cells already chosen. */
  readonly addCells: boolean;
  readonly eligible: (cell: number) => boolean;
}

export type NoteKeyAction =
  | { readonly kind: "selection"; readonly cells: readonly number[]; readonly active: number }
  /** Return to the active cell alone and stop adding cells. */
  | { readonly kind: "single" }
  /** The key belongs to the selection but changes nothing, so the page must not act on it either. */
  | { readonly kind: "none" };

const ARROWS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const MOVES = new Set([...ARROWS, "Home", "End", "PageUp", "PageDown"]);

/**
 * Maps a key press on the board in Notes to a selection change, or null to handle it as usual.
 * Shift+arrow extends the selection to the next cell, Space adds or removes the active cell,
 * Escape returns to the active cell alone, and while adding cells the movement keys move the
 * active cell without dropping the chosen ones. Without Shift, Ctrl, Alt or Meta the movement keys
 * otherwise replace the selection through the ordinary board keys.
 */
export function noteKeyAction(puzzle: DigitBoardShape, state: NoteKeyState, event: DigitKey & { readonly shiftKey?: boolean }): NoteKeyAction | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  const { selected, cells, addCells, eligible } = state;
  if (event.key === "Escape") {
    return !event.shiftKey && (addCells || isBatch(cells, selected, eligible)) ? { kind: "single" } : null;
  }
  if (event.key === " " && !event.shiftKey) {
    return isCell(puzzle, selected) && eligible(selected) ? { kind: "selection", cells: toggled(cells, selected), active: selected } : { kind: "none" };
  }
  const extend = event.shiftKey && ARROWS.has(event.key);
  if (!extend && !(addCells && !event.shiftKey && MOVES.has(event.key))) return null;
  const action = keyAction(puzzle, "play", selected, { key: event.key });
  if (action?.kind !== "move" || action.cell === selected) return { kind: "none" };
  const target = action.cell;
  const next = extend && eligible(target) && !cells.includes(target) ? [...cells, target] : [...cells];
  return { kind: "selection", cells: next, active: target };
}
