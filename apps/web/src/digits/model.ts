import { DIGIT_BOXES, DIGIT_PUZZLE_VERSION, type Answer, type CellDigit, type DigitPuzzle } from "../engine";
import { cellName, clampTitle, columnName } from "../model/geometry";

/** The board sizes a digit puzzle supports: 4 by 4 or 9 by 9. */
export type DigitSize = DigitPuzzle["width"];

export function blankDigitPuzzle(size: DigitSize, boxes = true, title = ""): DigitPuzzle {
  return {
    version: DIGIT_PUZZLE_VERSION,
    title,
    width: size,
    height: size,
    givens: [],
    rules: { boxes: boxes ? { ...DIGIT_BOXES[size] } : null },
  };
}

/** A key that changes exactly when the design changes. Given order is kept in files but ignored here. */
export function digitKey(puzzle: DigitPuzzle): string {
  const givens = [...puzzle.givens].sort((a, b) => a[0] - b[0]);
  return JSON.stringify([puzzle.title, puzzle.width, givens, puzzle.rules.boxes]);
}

export function givenMap(puzzle: DigitPuzzle): Map<number, number> {
  return new Map(puzzle.givens.map(([cell, digit]) => [cell, digit]));
}

/** Sets or removes one given, keeping the file order of the others. */
export function withGiven(puzzle: DigitPuzzle, cell: number, digit: number | null): DigitPuzzle {
  const index = puzzle.givens.findIndex(([at]) => at === cell);
  const current = index < 0 ? null : puzzle.givens[index]![1];
  if (current === digit) return puzzle;
  let givens: CellDigit[];
  if (digit === null) givens = puzzle.givens.filter(([at]) => at !== cell);
  else if (index < 0) givens = [...puzzle.givens, [cell, digit]];
  else givens = puzzle.givens.map((pair, at) => (at === index ? [cell, digit] : pair));
  return { ...puzzle, givens };
}

export function withDigitTitle(puzzle: DigitPuzzle, title: string): DigitPuzzle {
  const next = clampTitle(title);
  return next === puzzle.title ? puzzle : { ...puzzle, title: next };
}

export function withBoxes(puzzle: DigitPuzzle, enabled: boolean): DigitPuzzle {
  if ((puzzle.rules.boxes !== null) === enabled) return puzzle;
  return { ...puzzle, rules: { boxes: enabled ? { ...DIGIT_BOXES[puzzle.width] } : null } };
}

export type GroupKind = "row" | "column" | "box";

export interface DigitGroup {
  readonly kind: GroupKind;
  /** Zero-based within its kind: row 0 is the top row, box 0 the top-left box. */
  readonly index: number;
  readonly cells: readonly number[];
}

/** Every group that must hold each digit once: rows, then columns, then boxes when enabled. */
export function groupsOf(puzzle: DigitPuzzle): DigitGroup[] {
  const size = puzzle.width;
  const groups: DigitGroup[] = [];
  for (let row = 0; row < size; row += 1) {
    groups.push({ kind: "row", index: row, cells: Array.from({ length: size }, (_, column) => row * size + column) });
  }
  for (let column = 0; column < size; column += 1) {
    groups.push({ kind: "column", index: column, cells: Array.from({ length: size }, (_, row) => row * size + column) });
  }
  const boxes = puzzle.rules.boxes;
  if (boxes !== null) {
    const across = size / boxes.width;
    for (let box = 0; box < size; box += 1) {
      const top = Math.floor(box / across) * boxes.height;
      const left = (box % across) * boxes.width;
      const cells: number[] = [];
      for (let y = 0; y < boxes.height; y += 1) {
        for (let x = 0; x < boxes.width; x += 1) cells.push((top + y) * size + left + x);
      }
      groups.push({ kind: "box", index: box, cells });
    }
  }
  return groups;
}

function groupName(group: DigitGroup): string {
  if (group.kind === "row") return `Row ${group.index + 1}`;
  if (group.kind === "column") return `Column ${columnName(group.index)}`;
  return `Box ${group.index + 1}`;
}

export interface Clash {
  readonly group: DigitGroup;
  readonly digit: number;
  readonly cells: readonly number[];
}

/** Every digit that appears more than once in a group. `values` holds givens and entries together. */
export function clashesOf(puzzle: DigitPuzzle, values: ReadonlyMap<number, number>): Clash[] {
  const clashes: Clash[] = [];
  for (const group of groupsOf(puzzle)) {
    const seen = new Map<number, number[]>();
    for (const cell of group.cells) {
      const digit = values.get(cell);
      if (digit === undefined) continue;
      seen.set(digit, [...(seen.get(digit) ?? []), cell]);
    }
    for (const [digit, cells] of seen) if (cells.length > 1) clashes.push({ group, digit, cells });
  }
  return clashes;
}

export function conflictCells(clashes: readonly Clash[]): Set<number> {
  return new Set(clashes.flatMap((clash) => clash.cells));
}

export function describeClash(puzzle: DigitPuzzle, clash: Clash): string {
  const names = clash.cells.map((cell) => cellName(puzzle.width, cell)).join(", ");
  return `${groupName(clash.group)} has ${clash.cells.length === 2 ? "two" : clash.cells.length} ${clash.digit}s (${names}).`;
}

/** Givens and entries together, as the board reads them. Entries never cover givens. */
export function valuesOf(puzzle: DigitPuzzle, entries: ReadonlyMap<number, number>): Map<number, number> {
  const values = new Map(entries);
  for (const [cell, digit] of puzzle.givens) values.set(cell, digit);
  return values;
}

export function emptyCellsOf(puzzle: DigitPuzzle, values: ReadonlyMap<number, number>): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < puzzle.width * puzzle.height; cell += 1) if (!values.has(cell)) cells.push(cell);
  return cells;
}

/** The complete answer for a full board: every cell in ascending order, givens included. */
export function answerFrom(puzzle: DigitPuzzle, values: ReadonlyMap<number, number>): Answer | null {
  const digits: CellDigit[] = [];
  for (let cell = 0; cell < puzzle.width * puzzle.height; cell += 1) {
    const digit = values.get(cell);
    if (digit === undefined) return null;
    digits.push([cell, digit]);
  }
  return { colors: [], edges: [], digits };
}

/** An answer's non-given digits, as entries to show on a board. */
export function entriesOfAnswer(puzzle: DigitPuzzle, answer: Answer): Map<number, number> {
  const givens = givenMap(puzzle);
  return new Map((answer.digits ?? []).filter(([cell]) => !givens.has(cell)));
}

export function answerDifferences(first: Answer, second: Answer): number[] {
  const other = new Map(second.digits ?? []);
  return (first.digits ?? []).filter(([cell, digit]) => other.get(cell) !== digit).map(([cell]) => cell);
}

export type GridParse =
  | { ok: true; size: DigitSize; givens: CellDigit[] }
  | { ok: false; message: string };

/**
 * Reads one whole grid typed or pasted as text, row by row: digits for givens and `.` or `0` for
 * blanks. Whitespace is ignored, so rows may be on separate lines. 16 symbols make a 4 by 4 board
 * and 81 a 9 by 9 board.
 */
export function parseDigitGrid(text: string): GridParse {
  const symbols = Array.from(text.replace(/\s+/gu, ""));
  if (symbols.length === 0) return { ok: false, message: "Type or paste a grid first." };
  const wrong = symbols.find((symbol) => !/^[0-9.]$/u.test(symbol));
  if (wrong !== undefined) {
    return { ok: false, message: `“${wrong}” is not a digit. Use 1–9 for givens and . or 0 for blank cells.` };
  }
  if (symbols.length !== 16 && symbols.length !== 81) {
    return {
      ok: false,
      message: `Found ${symbols.length} cells. A grid needs 81 cells for 9 × 9 or 16 cells for 4 × 4, counting blanks.`,
    };
  }
  const size: DigitSize = symbols.length === 16 ? 4 : 9;
  const givens: CellDigit[] = [];
  for (const [cell, symbol] of symbols.entries()) {
    if (symbol === "." || symbol === "0") continue;
    const digit = Number(symbol);
    if (digit > size) {
      return { ok: false, message: `${cellName(size, cell)} holds ${digit}, but a 4 × 4 grid only uses 1–4.` };
    }
    givens.push([cell, digit]);
  }
  return { ok: true, size, givens };
}

/** The givens as text that `parseDigitGrid` reads back: one row per line, `.` for blanks. */
export function formatDigitGrid(puzzle: DigitPuzzle): string {
  const givens = givenMap(puzzle);
  const rows: string[] = [];
  for (let row = 0; row < puzzle.height; row += 1) {
    let line = "";
    for (let column = 0; column < puzzle.width; column += 1) line += String(givens.get(row * puzzle.width + column) ?? ".");
    rows.push(line);
  }
  return rows.join("\n");
}

/** Replaces the givens, and the size when it differs, keeping the title and whether boxes apply. */
export function withGrid(puzzle: DigitPuzzle, size: DigitSize, givens: CellDigit[]): DigitPuzzle {
  return {
    ...puzzle,
    width: size,
    height: size,
    givens,
    rules: { boxes: puzzle.rules.boxes === null ? null : { ...DIGIT_BOXES[size] } },
  };
}

/** A copy without reactive proxies, for the worker and storage. */
export function cloneDigitPuzzle(puzzle: DigitPuzzle): DigitPuzzle {
  return {
    version: DIGIT_PUZZLE_VERSION,
    title: puzzle.title,
    width: puzzle.width,
    height: puzzle.height,
    givens: puzzle.givens.map(([cell, digit]): CellDigit => [cell, digit]),
    rules: { boxes: puzzle.rules.boxes === null ? null : { ...puzzle.rules.boxes } },
  };
}

export function rulesText(puzzle: DigitPuzzle): string {
  const size = puzzle.width;
  const boxes = puzzle.rules.boxes;
  const groups = boxes === null ? "row and column" : `row, column and ${boxes.width} × ${boxes.height} box`;
  return `Fill every cell with a digit from 1 to ${size}. Each ${groups} holds every digit once.`;
}

/** What an explicit check found without the engine: empty cells or repeated digits, by name. */
export interface DigitFeedback {
  readonly empty: readonly string[];
  readonly clashes: readonly string[];
}
