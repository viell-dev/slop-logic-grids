import {
  DIGIT_BOXES,
  MIN_DIGIT_GROUP_CELLS,
  digitGroupsOf,
  type Answer,
  type CellDigit,
  type DigitBoxes,
  type DigitPuzzle,
} from "../engine";
import { cellName, clampTitle, columnName } from "../model/geometry";

/** The board sizes a digit puzzle supports: 4 by 4 or 9 by 9. */
export type DigitSize = DigitPuzzle["width"];

/**
 * A new board stays compatible with the original Sudoku player until the author saves a custom group.
 */
export function blankDigitPuzzle(size: DigitSize, boxes = true, title = ""): DigitPuzzle {
  return {
    version: 11,
    title,
    width: size,
    height: size,
    givens: [],
    rules: { boxes: boxes ? { ...DIGIT_BOXES[size] } : null },
  };
}

/** The custom groups in file order; none for a version 11 document. */
export function customGroupsOf(puzzle: DigitPuzzle): readonly (readonly number[])[] {
  return digitGroupsOf(puzzle);
}

/**
 * A key that changes exactly when the design changes. Given order is kept in files but ignored
 * here. Group order and cell order inside a group are kept: they set group numbers and the file.
 * The version counts too, so undo can tell a version 12 file without groups from version 11.
 */
export function digitKey(puzzle: DigitPuzzle): string {
  const givens = [...puzzle.givens].sort((a, b) => a[0] - b[0]);
  const key: unknown[] = [puzzle.title, puzzle.width, givens, puzzle.rules.boxes];
  if (puzzle.version === 12) key.push(puzzle.rules.groups);
  return JSON.stringify(key);
}

/** The same document with other rules, keeping its version and, for version 12, its groups. */
function withRules(puzzle: DigitPuzzle, boxes: DigitBoxes | null, groups = customGroupsOf(puzzle)): DigitPuzzle {
  if (puzzle.version === 12) {
    return { ...puzzle, rules: { boxes, groups: groups.map((group) => [...group]) } };
  }
  return { ...puzzle, rules: { boxes } };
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
  return withRules(puzzle, enabled ? { ...DIGIT_BOXES[puzzle.width] } : null);
}

// ----- Custom groups -----

/**
 * Adds a group at the end, or replaces the group at `index`, keeping every other group and the file
 * order. A version 11 document becomes version 12. Cells keep the order given.
 */
export function withCustomGroup(puzzle: DigitPuzzle, cells: readonly number[], index: number | null = null): DigitPuzzle {
  const groups = customGroupsOf(puzzle).map((group) => [...group]);
  if (index === null) groups.push([...cells]);
  else if (index >= 0 && index < groups.length) groups[index] = [...cells];
  else return puzzle;
  return { ...puzzle, version: 12, rules: { boxes: puzzle.rules.boxes, groups } };
}

/** Removes one group. The document stays version 12 even with no groups left. */
export function withoutCustomGroup(puzzle: DigitPuzzle, index: number): DigitPuzzle {
  const groups = customGroupsOf(puzzle);
  if (puzzle.version !== 12 || index < 0 || index >= groups.length) return puzzle;
  return withRules(puzzle, puzzle.rules.boxes, groups.filter((_, at) => at !== index));
}

/** Zero-based indices of the custom groups containing `cell`, in file order. */
export function customGroupsAt(puzzle: DigitPuzzle, cell: number): number[] {
  const result: number[] = [];
  customGroupsOf(puzzle).forEach((group, index) => {
    if (group.includes(cell)) result.push(index);
  });
  return result;
}

/**
 * The next group the inspect key shows for `cell`: the first group containing it, then each later
 * one, then none. A highlight of a group without the cell starts again at the first.
 */
export function nextInspectedGroup(puzzle: DigitPuzzle, cell: number, current: number | null): number | null {
  const groups = customGroupsAt(puzzle, cell);
  if (groups.length === 0) return null;
  const at = current === null ? -1 : groups.indexOf(current);
  if (at < 0) return groups[0]!;
  return groups[at + 1] ?? null;
}

/** Cell names in the given order, such as "B2, C3". */
export function cellList(puzzle: DigitPuzzle, cells: readonly number[]): string {
  return cells.map((cell) => cellName(puzzle.width, cell)).join(", ");
}

/** The cells of the main diagonal, top-left to bottom-right. */
export function mainDiagonal(size: number): number[] {
  return Array.from({ length: size }, (_, step) => step * (size + 1));
}

/** The cells of the other diagonal, top-right to bottom-left. */
export function otherDiagonal(size: number): number[] {
  return Array.from({ length: size }, (_, step) => (step + 1) * (size - 1));
}

/** Adds the cell at the end, or removes it, keeping the order of the rest. */
export function toggledGroupCell(cells: readonly number[], cell: number): number[] {
  return cells.includes(cell) ? cells.filter((other) => other !== cell) : [...cells, cell];
}

export type GroupDraftCheck =
  | { readonly ok: true; readonly duplicate: number | null }
  | { readonly ok: false; readonly problem: "few" | "many" };

/**
 * Whether a drawn group can be saved: 2 to N distinct cells. `duplicate` names another group with
 * the same cells, which is allowed and changes no answer, so the editor only points it out.
 */
export function checkGroupDraft(puzzle: DigitPuzzle, cells: readonly number[], editing: number | null): GroupDraftCheck {
  if (cells.length < MIN_DIGIT_GROUP_CELLS) return { ok: false, problem: "few" };
  if (cells.length > puzzle.width) return { ok: false, problem: "many" };
  const sorted = (list: readonly number[]): string => JSON.stringify([...list].sort((a, b) => a - b));
  const mine = sorted(cells);
  const duplicate = customGroupsOf(puzzle).findIndex((group, index) => index !== editing && sorted(group) === mine);
  return { ok: true, duplicate: duplicate < 0 ? null : duplicate };
}

export type GroupKind = "row" | "column" | "box" | "group";

export interface DigitGroup {
  readonly kind: GroupKind;
  /**
   * Zero-based within its kind: row 0 is the top row, box 0 the top-left box, and group 0 the first
   * custom group in the file, called Group 1.
   */
  readonly index: number;
  readonly cells: readonly number[];
}

/**
 * Every group whose digits must differ: rows, then columns, then boxes when enabled, then custom
 * groups in file order. Only groups as large as the board hold every digit.
 */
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
  customGroupsOf(puzzle).forEach((cells, index) => groups.push({ kind: "group", index, cells }));
  return groups;
}

function groupName(group: DigitGroup): string {
  if (group.kind === "row") return `Row ${group.index + 1}`;
  if (group.kind === "column") return `Column ${columnName(group.index)}`;
  if (group.kind === "group") return `Group ${group.index + 1}`;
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

/**
 * Whether pasting a grid of `size` would drop custom groups: cell IDs mean other cells on a board
 * of another size, so groups only survive a paste of the same size.
 */
export function gridDropsGroups(puzzle: DigitPuzzle, size: DigitSize): boolean {
  return size !== puzzle.width && customGroupsOf(puzzle).length > 0;
}

/**
 * Replaces the givens, and the size when it differs, keeping the title, the version and whether
 * boxes apply. Custom groups stay on a board of the same size and are dropped on another size.
 */
export function withGrid(puzzle: DigitPuzzle, size: DigitSize, givens: CellDigit[]): DigitPuzzle {
  const boxes = puzzle.rules.boxes === null ? null : { ...DIGIT_BOXES[size] };
  return {
    ...withRules(puzzle, boxes, size === puzzle.width ? customGroupsOf(puzzle) : []),
    width: size,
    height: size,
    givens,
  };
}

/** A copy without reactive proxies, for the worker and storage. The version and groups are kept. */
export function cloneDigitPuzzle(puzzle: DigitPuzzle): DigitPuzzle {
  const fields = {
    title: puzzle.title,
    width: puzzle.width,
    height: puzzle.height,
    givens: puzzle.givens.map(([cell, digit]): CellDigit => [cell, digit]),
  };
  const boxes = puzzle.rules.boxes === null ? null : { ...puzzle.rules.boxes };
  if (puzzle.version === 12) {
    return { ...fields, version: 12, rules: { boxes, groups: puzzle.rules.groups.map((group) => [...group]) } };
  }
  return { ...fields, version: 11, rules: { boxes } };
}

export function rulesText(puzzle: DigitPuzzle): string {
  const size = puzzle.width;
  const boxes = puzzle.rules.boxes;
  const groups = boxes === null ? "row and column" : `row, column and ${boxes.width} × ${boxes.height} box`;
  const base = `Fill every cell with a digit from 1 to ${size}. Each ${groups} holds every digit once.`;
  const custom = customGroupsOf(puzzle);
  if (custom.length === 0) return base;
  const count = custom.length === 1 ? "the custom group" : `each of the ${custom.length} custom groups`;
  return `${base} Digits in ${count} must all differ; a group of ${size} cells holds every digit once, and a shorter group may leave some digits out.`;
}

/** What an explicit check found without the engine: empty cells or repeated digits, by name. */
export interface DigitFeedback {
  readonly empty: readonly string[];
  readonly clashes: readonly string[];
}
