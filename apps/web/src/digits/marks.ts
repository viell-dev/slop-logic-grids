import type { DigitPuzzle } from "../engine";
import { givenMap } from "./model";
import { hasIndependentShading } from "./shading";

/**
 * A player's marks on a digit puzzle: entered digits, pencil notes and, only for a puzzle whose
 * shading is a separate answer, each cell's shade. Entries and notes never cover a given, and a
 * cell has notes only while it has no entry. Shades are kept on givens too, since every cell's
 * shading is part of the answer: `true` is shaded, `false` clear, and a missing cell undecided.
 * Marks are immutable; every change returns a new object, or the same object when nothing changed.
 */
export interface DigitMarks {
  readonly entries: ReadonlyMap<number, number>;
  readonly notes: ReadonlyMap<number, readonly number[]>;
  readonly shades: ReadonlyMap<number, boolean>;
}

export const EMPTY_MARKS: DigitMarks = Object.freeze({ entries: new Map(), notes: new Map(), shades: new Map() });

export function isMarksEmpty(marks: DigitMarks): boolean {
  return marks.entries.size === 0 && marks.notes.size === 0 && marks.shades.size === 0;
}

/** A cell's shade as the board and announcements name it. */
export type ShadeState = "shaded" | "clear" | "undecided";

export function shadeState(marks: DigitMarks, cell: number): ShadeState {
  const shade = marks.shades.get(cell);
  return shade === undefined ? "undecided" : shade ? "shaded" : "clear";
}

/**
 * Steps a cell's shade from undecided to shaded, then clear, then undecided again. Givens take a
 * shade like any other cell. Digits and notes stay as they are. Without independent shading the
 * marks are returned unchanged.
 */
export function withShadeCycled(puzzle: DigitPuzzle, marks: DigitMarks, cell: number): DigitMarks {
  const size = puzzle.width;
  if (!hasIndependentShading(puzzle) || !Number.isInteger(cell) || cell < 0 || cell >= size * size) return marks;
  const shades = new Map(marks.shades);
  const current = shades.get(cell);
  if (current === undefined) shades.set(cell, true);
  else if (current) shades.set(cell, false);
  else shades.delete(cell);
  return { ...marks, shades };
}

function editable(puzzle: DigitPuzzle, cell: number, digit: number | null): boolean {
  const size = puzzle.width;
  if (!Number.isInteger(cell) || cell < 0 || cell >= size * size) return false;
  if (digit !== null && (!Number.isInteger(digit) || digit < 1 || digit > size)) return false;
  return !puzzle.givens.some(([at]) => at === cell);
}

/** Enters a digit, replacing the cell's notes. Entering the digit already there changes nothing. */
export function withEntry(puzzle: DigitPuzzle, marks: DigitMarks, cell: number, digit: number): DigitMarks {
  if (!editable(puzzle, cell, digit) || marks.entries.get(cell) === digit) return marks;
  const entries = new Map(marks.entries).set(cell, digit);
  const notes = new Map(marks.notes);
  notes.delete(cell);
  return { ...marks, entries, notes };
}

/** Clears the cell's entry, or its notes when it has no entry. */
export function withErased(puzzle: DigitPuzzle, marks: DigitMarks, cell: number): DigitMarks {
  if (!editable(puzzle, cell, null)) return marks;
  if (marks.entries.has(cell)) {
    const entries = new Map(marks.entries);
    entries.delete(cell);
    return { ...marks, entries };
  }
  if (!marks.notes.has(cell)) return marks;
  const notes = new Map(marks.notes);
  notes.delete(cell);
  return { ...marks, notes };
}

/** Adds or removes one pencil note on an empty cell. A cell with an entry takes no notes. */
export function withNoteToggled(puzzle: DigitPuzzle, marks: DigitMarks, cell: number, digit: number): DigitMarks {
  if (!editable(puzzle, cell, digit) || marks.entries.has(cell)) return marks;
  const current = marks.notes.get(cell) ?? [];
  const next = current.includes(digit) ? current.filter((value) => value !== digit) : [...current, digit].sort((a, b) => a - b);
  const notes = new Map(marks.notes);
  if (next.length === 0) notes.delete(cell);
  else notes.set(cell, next);
  return { ...marks, notes };
}

/**
 * Keeps only marks that still fit the puzzle, for example after a cell became a given. Shades stay
 * only while the puzzle's shading is a separate answer.
 */
export function sanitizeMarks(puzzle: DigitPuzzle, marks: DigitMarks): DigitMarks {
  const givens = givenMap(puzzle);
  const size = puzzle.width;
  const fits = (cell: number): boolean => Number.isInteger(cell) && cell >= 0 && cell < size * size && !givens.has(cell);
  const digit = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= size;
  const entries = new Map([...marks.entries].filter(([cell, value]) => fits(cell) && digit(value)));
  const notes = new Map<number, readonly number[]>();
  for (const [cell, values] of marks.notes) {
    if (!fits(cell) || entries.has(cell)) continue;
    const kept = [...new Set(values.filter(digit))].sort((a, b) => a - b);
    if (kept.length > 0) notes.set(cell, kept);
  }
  const independent = hasIndependentShading(puzzle);
  const onBoard = (cell: number): boolean => Number.isInteger(cell) && cell >= 0 && cell < size * size;
  const shades = new Map(independent ? [...marks.shades].filter(([cell, shade]) => onBoard(cell) && typeof shade === "boolean") : []);
  const unchanged =
    shades.size === marks.shades.size &&
    entries.size === marks.entries.size &&
    notes.size === marks.notes.size &&
    [...notes].every(([cell, values]) => {
      const before = marks.notes.get(cell);
      return before !== undefined && before.length === values.length && before.every((value, at) => value === values[at]);
    });
  return unchanged ? marks : { entries, notes, shades };
}

export interface StoredMarks {
  entries: [number, number][];
  notes: [number, number[]][];
  /** Present only when some cell has a shade, so older drafts and plain puzzles store the same. */
  shades?: [number, boolean][];
}

export function storeMarks(marks: DigitMarks): StoredMarks {
  const stored: StoredMarks = {
    entries: [...marks.entries].sort((a, b) => a[0] - b[0]),
    notes: [...marks.notes].sort((a, b) => a[0] - b[0]).map(([cell, values]) => [cell, [...values]]),
  };
  if (marks.shades.size > 0) stored.shades = [...marks.shades].sort((a, b) => a[0] - b[0]);
  return stored;
}

/** Reads stored marks leniently: anything that does not fit the puzzle is dropped. */
export function restoreMarks(puzzle: DigitPuzzle, value: unknown): DigitMarks {
  if (typeof value !== "object" || value === null) return EMPTY_MARKS;
  const record = value as Record<string, unknown>;
  const pairs = (list: unknown): unknown[][] =>
    Array.isArray(list) ? list.filter((item): item is unknown[] => Array.isArray(item) && item.length === 2) : [];
  const entries = new Map<number, number>();
  for (const [cell, digit] of pairs(record.entries)) {
    if (typeof cell === "number" && typeof digit === "number") entries.set(cell, digit);
  }
  const notes = new Map<number, readonly number[]>();
  for (const [cell, values] of pairs(record.notes)) {
    if (typeof cell === "number" && Array.isArray(values)) {
      notes.set(cell, values.filter((digit): digit is number => typeof digit === "number"));
    }
  }
  const shades = new Map<number, boolean>();
  for (const [cell, shade] of pairs(record.shades)) {
    if (typeof cell === "number" && typeof shade === "boolean") shades.set(cell, shade);
  }
  const marks = sanitizeMarks(puzzle, { entries, notes, shades });
  return isMarksEmpty(marks) ? EMPTY_MARKS : marks;
}
