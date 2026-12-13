// Pure layout, navigation, highlighting, and labelling for the digit board. No rule checking or
// solving lives here: the shell supplies conflicts and answers, and this module only describes how
// to show them.
import { cellName } from "../model/geometry";
import { groupList, groupsByCell, rawGroups } from "./board-groups";
import { shadeWords, type CellShade } from "./board-shading";

/** The parts of a digit puzzle the board needs to draw it. */
export interface DigitBoardShape {
  readonly title: string;
  readonly width: number;
  readonly height: number;
  readonly givens: readonly (readonly [number, number])[];
  readonly rules: {
    readonly boxes: { readonly width: number; readonly height: number } | null;
    /** Custom groups whose digits must differ, zero-based in file order. Absent before version 12. */
    readonly groups?: readonly (readonly number[])[];
    readonly shading?: { readonly digits: readonly number[] | null } | null;
  };
}

export type DigitBoardMode = "design" | "play" | "view";

export interface DigitBoardState {
  readonly entries: ReadonlyMap<number, number>;
  readonly notes: ReadonlyMap<number, readonly number[]>;
  readonly selected: number;
  readonly conflicts: ReadonlySet<number>;
  readonly differences?: ReadonlySet<number>;
  readonly mode: DigitBoardMode;
  /** The custom group picked out from the key, zero-based, or null. */
  readonly highlightGroup?: number | null;
  /** Each cell's shading in row-major order, only on a puzzle with shading run clues. */
  readonly shades?: readonly CellShade[];
}

/** How one cell looks. The board turns these flags into classes and an accessible name. */
export interface DigitCellView {
  readonly id: number;
  readonly row: number;
  readonly column: number;
  readonly name: string;
  readonly value: number | null;
  readonly given: boolean;
  /** Pencil marks, ascending and limited to 1..N, shown only on an empty play cell. */
  readonly notes: readonly number[];
  readonly selected: boolean;
  readonly peer: boolean;
  /** Holds the same value as the selected cell. */
  readonly same: boolean;
  readonly conflict: boolean;
  readonly differs: boolean;
  /** Zero-based indices of the custom groups holding this cell, in file order. */
  readonly groups: readonly number[];
  /** Belongs to the custom group picked out from the key. */
  readonly shown: boolean;
  /** A heavier line follows this cell on the right / below it, at a box boundary. */
  readonly boxEnd: { readonly column: boolean; readonly row: boolean };
  /** Shading on a puzzle with shading run clues, otherwise null. */
  readonly shade: CellShade | null;
  readonly label: string;
}

export function boardSize(puzzle: DigitBoardShape): number {
  return puzzle.width;
}

export function isCell(puzzle: DigitBoardShape, id: number): boolean {
  return Number.isInteger(id) && id >= 0 && id < puzzle.width * puzzle.height;
}

/** Positions of the inner lines that separate boxes, in cells from the top-left corner. */
export function boxLines(puzzle: DigitBoardShape): { columns: number[]; rows: number[] } {
  const boxes = puzzle.rules.boxes;
  if (boxes === null) return { columns: [], rows: [] };
  const columns: number[] = [];
  const rows: number[] = [];
  for (let x = boxes.width; x < puzzle.width; x += boxes.width) columns.push(x);
  for (let y = boxes.height; y < puzzle.height; y += boxes.height) rows.push(y);
  return { columns, rows };
}

/** Positions of the remaining thin inner lines. */
export function cellLines(puzzle: DigitBoardShape): { columns: number[]; rows: number[] } {
  const heavy = boxLines(puzzle);
  const columns: number[] = [];
  const rows: number[] = [];
  for (let x = 1; x < puzzle.width; x += 1) if (!heavy.columns.includes(x)) columns.push(x);
  for (let y = 1; y < puzzle.height; y += 1) if (!heavy.rows.includes(y)) rows.push(y);
  return { columns, rows };
}

function boxOf(puzzle: DigitBoardShape, id: number): number | null {
  const boxes = puzzle.rules.boxes;
  if (boxes === null) return null;
  const row = Math.floor(id / puzzle.width);
  const column = id % puzzle.width;
  return Math.floor(row / boxes.height) * Math.ceil(puzzle.width / boxes.width) + Math.floor(column / boxes.width);
}

/** Cells sharing a row, column, box, or custom group with `id`, excluding `id` itself. */
export function peers(puzzle: DigitBoardShape, id: number): Set<number> {
  const result = new Set<number>();
  if (!isCell(puzzle, id)) return result;
  const row = Math.floor(id / puzzle.width);
  const column = id % puzzle.width;
  const box = boxOf(puzzle, id);
  for (let other = 0; other < puzzle.width * puzzle.height; other += 1) {
    if (other === id) continue;
    const sameLine = Math.floor(other / puzzle.width) === row || other % puzzle.width === column;
    if (sameLine || (box !== null && boxOf(puzzle, other) === box)) result.add(other);
  }
  for (const group of rawGroups(puzzle)) {
    if (!group.includes(id)) continue;
    for (const other of group) if (other !== id && isCell(puzzle, other)) result.add(other);
  }
  return result;
}

export type DigitKeyAction =
  | { readonly kind: "move"; readonly cell: number }
  | { readonly kind: "digit"; readonly digit: number }
  | { readonly kind: "erase" }
  | { readonly kind: "notes" }
  /** Asks the shell to pick out the next custom group holding this cell. */
  | { readonly kind: "inspect"; readonly cell: number };

export interface DigitKey {
  readonly key: string;
  readonly code?: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
}

/**
 * Maps a key press on the focused board to an action, or null to leave the key to the page.
 * Modified presses are never taken, so the shell keeps shortcuts such as Ctrl+Z. Digits come from
 * the key, or from the physical key on layouts that need Shift for digits.
 */
export function keyAction(puzzle: DigitBoardShape, mode: DigitBoardMode, selected: number, event: DigitKey): DigitKeyAction | null {
  if (mode === "view" || event.altKey || event.ctrlKey || event.metaKey) return null;
  const size = puzzle.width;
  const from = isCell(puzzle, selected) ? selected : 0;
  const row = Math.floor(from / size);
  const column = from % size;
  const move = (r: number, c: number): DigitKeyAction => ({
    kind: "move",
    cell: Math.min(puzzle.height - 1, Math.max(0, r)) * size + Math.min(size - 1, Math.max(0, c)),
  });
  switch (event.key) {
    case "ArrowUp":
      return move(row - 1, column);
    case "ArrowDown":
      return move(row + 1, column);
    case "ArrowLeft":
      return move(row, column - 1);
    case "ArrowRight":
      return move(row, column + 1);
    case "Home":
      return move(row, 0);
    case "End":
      return move(row, size - 1);
    case "PageUp":
      return move(0, column);
    case "PageDown":
      return move(puzzle.height - 1, column);
    case "Delete":
    case "Backspace":
    case "0":
      return { kind: "erase" };
    case "n":
    case "N":
      return mode === "play" ? { kind: "notes" } : null;
    case "i":
    case "I":
      return rawGroups(puzzle).length > 0 ? { kind: "inspect", cell: from } : null;
  }
  const digit = /^[1-9]$/.test(event.key)
    ? Number(event.key)
    : /^(Digit|Numpad)[0-9]$/.test(event.code ?? "")
      ? Number(event.code!.slice(-1))
      : null;
  if (digit === 0) return { kind: "erase" };
  if (digit !== null && digit <= size) return { kind: "digit", digit };
  return null;
}

export function boardLabel(puzzle: DigitBoardShape, mode: DigitBoardMode, viewLabel?: string): string {
  const kind = puzzle.rules.boxes === null ? "Latin square" : "Sudoku";
  const what = mode === "view" ? (viewLabel ?? `${kind} answer`) : `${kind} grid`;
  const count = rawGroups(puzzle).length;
  const groups = count === 0 ? "" : count === 1 ? ", 1 custom group" : `, ${count} custom groups`;
  const { shading } = puzzle.rules;
  const runs = !shading ? "" : shading.digits ? ", run clues linked to digits" : ", independent shading";
  return `${what}, ${puzzle.width} columns by ${puzzle.height} rows${groups}${runs}`;
}

function cellLabel(cell: Omit<DigitCellView, "label">, mode: DigitBoardMode): string {
  const parts: string[] = [];
  if (cell.value !== null) parts.push(cell.given && mode !== "design" ? `${cell.value}, given` : String(cell.value));
  else if (cell.notes.length > 0) parts.push(`notes ${cell.notes.join(" ")}`);
  else parts.push("empty");
  const shade = shadeWords(cell.shade);
  if (shade !== null) parts.push(shade);
  if (cell.conflict) parts.push("conflict");
  if (cell.differs) parts.push("differs");
  if (cell.groups.length > 0) parts.push(`in ${groupList(cell.groups)}${cell.shown ? ", shown" : ""}`);
  return `Cell ${cell.name}: ${parts.join(", ")}`;
}

/** Everything the board shows, one entry per cell in row-major order. */
export function cellViews(puzzle: DigitBoardShape, state: DigitBoardState): DigitCellView[] {
  const size = puzzle.width;
  const count = size * puzzle.height;
  const givens = new Map<number, number>();
  for (const [id, digit] of puzzle.givens) if (isCell(puzzle, id)) givens.set(id, digit);
  const valueOf = (id: number): number | null => givens.get(id) ?? state.entries.get(id) ?? null;
  const interactive = state.mode !== "view";
  const selected = interactive && isCell(puzzle, state.selected) ? state.selected : -1;
  const near = selected >= 0 ? peers(puzzle, selected) : new Set<number>();
  const selectedValue = selected >= 0 ? valueOf(selected) : null;
  const heavy = boxLines(puzzle);
  const membership = groupsByCell(puzzle);
  const highlight = state.highlightGroup ?? null;
  const views: DigitCellView[] = [];
  for (let id = 0; id < count; id += 1) {
    const row = Math.floor(id / size);
    const column = id % size;
    const value = valueOf(id);
    const raw = state.mode === "play" && value === null ? (state.notes.get(id) ?? []) : [];
    const notes = [...new Set(raw)].filter((digit) => Number.isInteger(digit) && digit >= 1 && digit <= size).sort((a, b) => a - b);
    const groups = membership.get(id) ?? [];
    const base = {
      id,
      row,
      column,
      name: cellName(size, id),
      value,
      given: givens.has(id),
      notes,
      selected: id === selected,
      peer: near.has(id),
      same: selectedValue !== null && id !== selected && value === selectedValue,
      conflict: state.conflicts.has(id),
      differs: state.differences?.has(id) ?? false,
      groups,
      shown: highlight !== null && groups.includes(highlight),
      boxEnd: { column: heavy.columns.includes(column + 1), row: heavy.rows.includes(row + 1) },
      shade: state.shades?.[id] ?? null,
    };
    views.push({ ...base, label: cellLabel(base, state.mode) });
  }
  return views;
}

/** Columns of the pencil-mark grid. Each digit keeps a fixed slot so it is always in one spot. */
export function noteColumns(size: number): number {
  return Math.ceil(Math.sqrt(size));
}
