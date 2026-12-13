import type { DigitPuzzle } from "../engine";
import { givenMap } from "./model";

/**
 * A player's marks on a digit puzzle: entered digits and pencil notes. Neither ever covers a given,
 * and a cell has notes only while it has no entry. Marks are immutable; every change returns a new
 * object, or the same object when nothing changed.
 */
export interface DigitMarks {
  readonly entries: ReadonlyMap<number, number>;
  readonly notes: ReadonlyMap<number, readonly number[]>;
}

export const EMPTY_MARKS: DigitMarks = Object.freeze({ entries: new Map(), notes: new Map() });

export function isMarksEmpty(marks: DigitMarks): boolean {
  return marks.entries.size === 0 && marks.notes.size === 0;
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
  return { entries, notes };
}

/** Clears the cell's entry, or its notes when it has no entry. */
export function withErased(puzzle: DigitPuzzle, marks: DigitMarks, cell: number): DigitMarks {
  if (!editable(puzzle, cell, null)) return marks;
  if (marks.entries.has(cell)) {
    const entries = new Map(marks.entries);
    entries.delete(cell);
    return { entries, notes: marks.notes };
  }
  if (!marks.notes.has(cell)) return marks;
  const notes = new Map(marks.notes);
  notes.delete(cell);
  return { entries: marks.entries, notes };
}

/** Adds or removes one pencil note on an empty cell. A cell with an entry takes no notes. */
export function withNoteToggled(puzzle: DigitPuzzle, marks: DigitMarks, cell: number, digit: number): DigitMarks {
  if (!editable(puzzle, cell, digit) || marks.entries.has(cell)) return marks;
  const current = marks.notes.get(cell) ?? [];
  const next = current.includes(digit) ? current.filter((value) => value !== digit) : [...current, digit].sort((a, b) => a - b);
  const notes = new Map(marks.notes);
  if (next.length === 0) notes.delete(cell);
  else notes.set(cell, next);
  return { entries: marks.entries, notes };
}

/** Keeps only marks that still fit the puzzle, for example after a cell became a given. */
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
  const unchanged =
    entries.size === marks.entries.size &&
    notes.size === marks.notes.size &&
    [...notes].every(([cell, values]) => {
      const before = marks.notes.get(cell);
      return before !== undefined && before.length === values.length && before.every((value, at) => value === values[at]);
    });
  return unchanged ? marks : { entries, notes };
}

export interface StoredMarks {
  entries: [number, number][];
  notes: [number, number[]][];
}

export function storeMarks(marks: DigitMarks): StoredMarks {
  return {
    entries: [...marks.entries].sort((a, b) => a[0] - b[0]),
    notes: [...marks.notes].sort((a, b) => a[0] - b[0]).map(([cell, values]) => [cell, [...values]]),
  };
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
  const marks = sanitizeMarks(puzzle, { entries, notes });
  return isMarksEmpty(marks) ? EMPTY_MARKS : marks;
}
