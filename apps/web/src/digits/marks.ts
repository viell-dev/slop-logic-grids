import { allDigitGroups, type DigitPuzzle } from "../engine";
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
  if (!hasIndependentShading(puzzle) || !onBoard(puzzle, cell)) return marks;
  const shades = new Map(marks.shades);
  const current = shades.get(cell);
  if (current === undefined) shades.set(cell, true);
  else if (current) shades.set(cell, false);
  else shades.delete(cell);
  return { ...marks, shades };
}

function onBoard(puzzle: DigitPuzzle, cell: number): boolean {
  return Number.isInteger(cell) && cell >= 0 && cell < puzzle.width * puzzle.width;
}

function isDigitOf(puzzle: DigitPuzzle, digit: number): boolean {
  return Number.isInteger(digit) && digit >= 1 && digit <= puzzle.width;
}

function editable(puzzle: DigitPuzzle, cell: number, digit: number | null): boolean {
  if (!onBoard(puzzle, cell)) return false;
  if (digit !== null && !isDigitOf(puzzle, digit)) return false;
  return !puzzle.givens.some(([at]) => at === cell);
}

/**
 * The cells that may not repeat `cell`'s digit: every other cell of each row, column, box and custom
 * group holding it. Only direct membership counts, so a peer's own peers are not included, and
 * shading adds none.
 */
function noRepeatPeers(puzzle: DigitPuzzle, cell: number): Set<number> {
  const peers = new Set<number>();
  for (const group of allDigitGroups(puzzle)) {
    if (!group.cells.includes(cell)) continue;
    for (const other of group.cells) if (other !== cell) peers.add(other);
  }
  return peers;
}

/** The notes without `digit`, or null when none are left. */
function notesWithout(values: readonly number[], digit: number): readonly number[] | null {
  const kept = values.filter((value) => value !== digit);
  return kept.length === 0 ? null : kept;
}

/**
 * Enters a digit, replacing the cell's notes. Entering the digit already there changes nothing.
 * With `clearPeerNotes`, a new or changed entry also removes that digit from the notes of the cells
 * that may not repeat it. Nothing else is inferred, and erasing the entry later restores no note.
 */
export function withEntry(puzzle: DigitPuzzle, marks: DigitMarks, cell: number, digit: number, clearPeerNotes = false): DigitMarks {
  if (!editable(puzzle, cell, digit) || marks.entries.get(cell) === digit) return marks;
  const entries = new Map(marks.entries).set(cell, digit);
  const notes = new Map(marks.notes);
  notes.delete(cell);
  if (clearPeerNotes) {
    for (const peer of noRepeatPeers(puzzle, cell)) {
      const current = notes.get(peer);
      if (current === undefined || !current.includes(digit)) continue;
      const kept = notesWithout(current, digit);
      if (kept === null) notes.delete(peer);
      else notes.set(peer, kept);
    }
  }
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

/**
 * The cells of a batch that can take notes: on the board, not a given and without an entry. Each
 * cell is listed once, in the order it first appears.
 */
export function noteCells(puzzle: DigitPuzzle, marks: DigitMarks, cells: readonly number[]): number[] {
  const givens = new Set(puzzle.givens.map(([cell]) => cell));
  const kept = new Set<number>();
  for (const cell of cells) {
    if (onBoard(puzzle, cell) && !givens.has(cell) && !marks.entries.has(cell)) kept.add(cell);
  }
  return [...kept];
}

/**
 * Adds or removes one pencil note across a batch of cells. Only the cells that can take notes
 * count: when each of them already has the note it is removed from all of them, and otherwise it is
 * added to those missing it. Entries and shades stay as they are.
 */
export function withNotesToggled(puzzle: DigitPuzzle, marks: DigitMarks, cells: readonly number[], digit: number): DigitMarks {
  if (!isDigitOf(puzzle, digit)) return marks;
  const eligible = noteCells(puzzle, marks, cells);
  if (eligible.length === 0) return marks;
  const remove = eligible.every((cell) => marks.notes.get(cell)?.includes(digit) ?? false);
  const notes = new Map(marks.notes);
  for (const cell of eligible) {
    const current = marks.notes.get(cell) ?? [];
    if (remove) {
      const kept = notesWithout(current, digit);
      if (kept === null) notes.delete(cell);
      else notes.set(cell, kept);
    } else if (!current.includes(digit)) {
      notes.set(cell, [...current, digit].sort((a, b) => a - b));
    }
  }
  return { ...marks, notes };
}

/** Removes every pencil note from the cells of a batch that can take notes. */
export function withNotesCleared(puzzle: DigitPuzzle, marks: DigitMarks, cells: readonly number[]): DigitMarks {
  const noted = noteCells(puzzle, marks, cells).filter((cell) => marks.notes.has(cell));
  if (noted.length === 0) return marks;
  const notes = new Map(marks.notes);
  for (const cell of noted) notes.delete(cell);
  return { ...marks, notes };
}

/** Adds or removes one pencil note on an empty cell. A cell with an entry takes no notes. */
export function withNoteToggled(puzzle: DigitPuzzle, marks: DigitMarks, cell: number, digit: number): DigitMarks {
  return withNotesToggled(puzzle, marks, [cell], digit);
}

/**
 * Keeps only marks that still fit the puzzle, for example after a cell became a given. Shades stay
 * only while the puzzle's shading is a separate answer.
 */
export function sanitizeMarks(puzzle: DigitPuzzle, marks: DigitMarks): DigitMarks {
  const givens = givenMap(puzzle);
  const fits = (cell: number): boolean => onBoard(puzzle, cell) && !givens.has(cell);
  const digit = (value: number): boolean => isDigitOf(puzzle, value);
  const entries = new Map([...marks.entries].filter(([cell, value]) => fits(cell) && digit(value)));
  const notes = new Map<number, readonly number[]>();
  for (const [cell, values] of marks.notes) {
    if (!fits(cell) || entries.has(cell)) continue;
    const kept = [...new Set(values.filter(digit))].sort((a, b) => a - b);
    if (kept.length > 0) notes.set(cell, kept);
  }
  const independent = hasIndependentShading(puzzle);
  const shades = new Map(independent ? [...marks.shades].filter(([cell, shade]) => onBoard(puzzle, cell) && typeof shade === "boolean") : []);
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
