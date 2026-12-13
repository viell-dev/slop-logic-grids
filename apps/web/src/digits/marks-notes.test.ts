import { describe, expect, it } from "vitest";
import type { DigitPuzzle, DigitShading } from "../engine";
import { peers } from "./board";
import {
  EMPTY_MARKS,
  noteCells,
  storeMarks,
  withEntry,
  withErased,
  withNoteToggled,
  withNotesCleared,
  withNotesToggled,
  withShadeCycled,
  type DigitMarks,
} from "./marks";
import { blankDigitPuzzle, withCustomGroup, withGiven, withShading } from "./model";

// Cell ids run row by row. On the 4 by 4 board:
//    0  1 |  2  3
//    4  5 |  6  7
//   ------+------
//    8  9 | 10 11
//   12 13 | 14 15

interface MarkParts {
  entries?: [number, number][];
  notes?: [number, number[]][];
  shades?: [number, boolean][];
}

/** Marks built directly. The note lists are frozen, so a change in place would throw. */
function marksOf(parts: MarkParts): DigitMarks {
  return {
    entries: new Map(parts.entries ?? []),
    notes: new Map((parts.notes ?? []).map(([cell, values]) => [cell, Object.freeze([...values])])),
    shades: new Map(parts.shades ?? []),
  };
}

/** Every cell of the board holding the same notes. */
function allNoting(puzzle: DigitPuzzle, digits: number[]): DigitMarks {
  return marksOf({ notes: Array.from({ length: puzzle.width * puzzle.width }, (_, cell) => [cell, digits]) });
}

/** The cells whose notes include `digit`, ascending. */
function noting(marks: DigitMarks, digit: number): number[] {
  return [...marks.notes]
    .filter(([, values]) => values.includes(digit))
    .map(([cell]) => cell)
    .sort((a, b) => a - b);
}

/** Cells of a board of `size` chosen by row and column, ascending. */
function cellsWhere(size: number, keep: (row: number, column: number, cell: number) => boolean): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < size * size; cell += 1) {
    if (keep(Math.floor(cell / size), cell % size, cell)) cells.push(cell);
  }
  return cells;
}

const text = (marks: DigitMarks): string => JSON.stringify(storeMarks(marks));

const four = blankDigitPuzzle(4);
const fourPlain = blankDigitPuzzle(4, false);
const nine = blankDigitPuzzle(9);
const ninePlain = blankDigitPuzzle(9, false);

const noRuns = (size: number): null[] => Array.from({ length: size }, () => null);
const shading = (size: number, digits: number[] | null): DigitShading => ({ rows: noRuns(size), columns: noRuns(size), digits });

describe("entering a digit with peer notes kept", () => {
  it("only replaces the notes of the cell itself, by default and when switched off", () => {
    const before = allNoting(four, [2, 3]);
    for (const next of [withEntry(four, before, 5, 3), withEntry(four, before, 5, 3, false)]) {
      expect(next.entries).toEqual(new Map([[5, 3]]));
      expect(next.notes.has(5)).toBe(false);
      const others = cellsWhere(4, (_row, _column, cell) => cell !== 5);
      expect(noting(next, 3)).toEqual(others);
      expect(noting(next, 2)).toEqual(others);
    }
  });
});

describe("entering a digit with peer notes cleared", () => {
  it("clears the digit from the row, column and box on a 4 by 4 board", () => {
    const before = allNoting(four, [2, 3]);
    const next = withEntry(four, before, 5, 3, true);
    expect(next.entries).toEqual(new Map([[5, 3]]));
    // Row 4 6 7, column 1 9 13 and box 0 1 4 lose the note; the rest keep it.
    expect(noting(next, 3)).toEqual([2, 3, 8, 10, 11, 12, 14, 15]);
    // Other notes stay everywhere except the overwritten cell.
    expect(noting(next, 2)).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(next.notes.get(4)).toEqual([2]);
    expect(next.notes.get(10)).toEqual([2, 3]);
  });

  it("leaves box-only neighbours alone when the puzzle has no boxes", () => {
    const next = withEntry(fourPlain, allNoting(fourPlain, [3]), 5, 3, true);
    expect(noting(next, 3)).toEqual([0, 2, 3, 8, 10, 11, 12, 14, 15]);
    const wide = withEntry(ninePlain, allNoting(ninePlain, [7]), 40, 7, true);
    expect(noting(wide, 7)).toEqual(cellsWhere(9, (row, column) => row !== 4 && column !== 4));
    expect(wide.notes.has(30)).toBe(true);
  });

  it("clears the digit from the row, column and box on a 9 by 9 board", () => {
    const next = withEntry(nine, allNoting(nine, [7, 9]), 40, 7, true);
    const centreBox = (row: number, column: number): boolean => Math.floor(row / 3) === 1 && Math.floor(column / 3) === 1;
    const kept = cellsWhere(9, (row, column) => row !== 4 && column !== 4 && !centreBox(row, column));
    expect(kept).toHaveLength(60);
    expect(noting(next, 7)).toEqual(kept);
    expect(noting(next, 9)).toEqual(cellsWhere(9, (_row, _column, cell) => cell !== 40));
    // A row peer, a column peer and a peer through the box alone.
    expect(next.notes.get(36)).toEqual([9]);
    expect(next.notes.get(76)).toEqual([9]);
    expect(next.notes.get(30)).toEqual([9]);
    // Cells sharing nothing with the entry, including one touching the box at a corner.
    expect(next.notes.get(0)).toEqual([7, 9]);
    expect(next.notes.get(29)).toEqual([7, 9]);
    expect(next.notes.get(80)).toEqual([7, 9]);
  });

  it("removes a peer's last note entirely and keeps the order of the others", () => {
    const before = marksOf({
      notes: [
        [4, [3]],
        [6, [1, 3, 4]],
        [10, [3]],
      ],
    });
    const next = withEntry(four, before, 5, 3, true);
    expect([...next.notes]).toEqual([
      [6, [1, 4]],
      [10, [3]],
    ]);
  });

  it("follows two overlapping short custom groups without passing through them", () => {
    // 30 and 61 are in both groups, 8 only in the first and 74 only in the second. No two of the
    // four share a row, column or box.
    const grouped = withCustomGroup(withCustomGroup(nine, [30, 61, 8]), [74, 30, 61]);
    const all = allNoting(grouped, [5]);
    const centreBox = (row: number, column: number): boolean => Math.floor(row / 3) === 1 && Math.floor(column / 3) === 1;

    const shared = withEntry(grouped, all, 30, 5, true);
    expect(noting(shared, 5)).toEqual(
      cellsWhere(9, (row, column, cell) => row !== 3 && column !== 3 && !centreBox(row, column) && ![8, 61, 74].includes(cell)),
    );
    // 7 is a row peer of 8, which is a group peer of 30: that is two steps away, so it stays.
    expect(shared.notes.has(7)).toBe(true);

    const first = withEntry(grouped, all, 8, 5, true);
    expect(first.notes.has(30)).toBe(false);
    expect(first.notes.has(61)).toBe(false);
    expect(first.notes.has(74)).toBe(true);
    expect(noting(first, 5)).toEqual(
      cellsWhere(9, (row, column, cell) => row !== 0 && column !== 8 && !(row < 3 && column > 5) && ![30, 61].includes(cell)),
    );

    const second = withEntry(grouped, all, 74, 5, true);
    expect(second.notes.has(30)).toBe(false);
    expect(second.notes.has(61)).toBe(false);
    expect(second.notes.has(8)).toBe(true);

    const both = withEntry(grouped, all, 61, 5, true);
    expect([8, 30, 74].some((cell) => both.notes.has(cell))).toBe(false);

    // With the setting off the groups change nothing either.
    expect(noting(withEntry(grouped, all, 30, 5), 5)).toEqual(cellsWhere(9, (_row, _column, cell) => cell !== 30));
  });

  it("follows overlapping custom groups on a 4 by 4 board without boxes", () => {
    const grouped = withCustomGroup(withCustomGroup(fourPlain, [0, 5, 10]), [10, 5, 15]);
    const all = allNoting(grouped, [1]);
    // From 0: row 1 2 3, column 4 8 12 and group cells 5 10. 15 only shares a group with 5 and 10.
    expect(noting(withEntry(grouped, all, 0, 1, true), 1)).toEqual([6, 7, 9, 11, 13, 14, 15]);
    // From 5: row 4 6 7, column 1 9 13 and group cells 0 10 15.
    expect(noting(withEntry(grouped, all, 5, 1, true), 1)).toEqual([2, 3, 8, 11, 12, 14]);
  });

  it("cleans exactly the cells highlighted as peers on the board", () => {
    const crossing = withCustomGroup(withCustomGroup(nine, [30, 61, 8]), [74, 30, 61]);
    for (const puzzle of [four, fourPlain, ninePlain, crossing]) {
      const before = allNoting(puzzle, [2]);
      for (const cell of before.notes.keys()) {
        const after = withEntry(puzzle, before, cell, 2, true);
        const cleared = [...before.notes.keys()].filter((id) => id !== cell && !after.notes.has(id));
        expect(new Set(cleared)).toEqual(peers(puzzle, cell));
      }
    }
  });

  it("ignores shading rules and leaves shade marks alone", () => {
    const independent = withShading(four, shading(4, null));
    let before = allNoting(independent, [2, 3]);
    // A shaded peer, a clear peer and a shaded cell elsewhere.
    before = withShadeCycled(independent, before, 4);
    before = withShadeCycled(independent, withShadeCycled(independent, before, 6), 6);
    before = withShadeCycled(independent, before, 15);
    expect([...before.shades]).toEqual([
      [4, true],
      [6, false],
      [15, true],
    ]);
    const next = withEntry(independent, before, 5, 3, true);
    expect(next.shades).toBe(before.shades);
    expect(noting(next, 3)).toEqual([2, 3, 8, 10, 11, 12, 14, 15]);

    // Shading that follows the digits adds no peers: 2 and 4 are shaded digits, 3 is not.
    const linked = withShading(four, shading(4, [2, 4]));
    expect(noting(withEntry(linked, allNoting(linked, [2]), 5, 2, true), 2)).toEqual([2, 3, 8, 10, 11, 12, 14, 15]);
    expect(noting(withEntry(linked, allNoting(linked, [3]), 5, 3, true), 3)).toEqual([2, 3, 8, 10, 11, 12, 14, 15]);
  });

  it("clears for a changed entry, not for the same digit again, and infers nothing on erase", () => {
    const before = marksOf({
      entries: [[5, 2]],
      notes: [
        [4, [2, 3]],
        [10, [2, 3]],
      ],
    });
    expect(withEntry(four, before, 5, 2, true)).toBe(before);
    const changed = withEntry(four, before, 5, 3, true);
    expect(changed.entries).toEqual(new Map([[5, 3]]));
    expect([...changed.notes]).toEqual([
      [4, [2]],
      [10, [2, 3]],
    ]);
    const erased = withErased(four, changed, 5);
    expect(erased.entries.size).toBe(0);
    expect(erased.notes).toBe(changed.notes);
  });

  it("changes no other entry and no given, and does not touch the marks it was given", () => {
    const puzzle = withGiven(four, 1, 4);
    const before = marksOf({
      entries: [
        [4, 3],
        [10, 3],
      ],
      notes: [
        [6, [1, 3]],
        [9, [3]],
        [11, [3]],
      ],
    });
    const snapshot = text(before);
    const next = withEntry(puzzle, before, 5, 3, true);
    // The clash with the 3 already in the row is the player's to resolve.
    expect([...next.entries]).toEqual([
      [4, 3],
      [10, 3],
      [5, 3],
    ]);
    expect([...next.notes]).toEqual([
      [6, [1]],
      [11, [3]],
    ]);
    expect(next.shades).toBe(before.shades);
    expect(text(before)).toBe(snapshot);
    expect(puzzle.givens).toEqual([[1, 4]]);
  });

  it("rejects a given, a cell off the board and a digit outside the size", () => {
    const puzzle = withGiven(four, 0, 1);
    const before = allNoting(four, [3]);
    expect(withEntry(puzzle, before, 0, 3, true)).toBe(before);
    for (const cell of [-1, 16, 1.5, Number.NaN]) expect(withEntry(puzzle, before, cell, 3, true)).toBe(before);
    for (const digit of [0, 5, 2.5, Number.NaN]) expect(withEntry(puzzle, before, 5, digit, true)).toBe(before);
    const wide = allNoting(nine, [9]);
    expect(withEntry(nine, wide, 81, 9, true)).toBe(wide);
    expect(withEntry(nine, wide, 80, 10, true)).toBe(wide);
    expect(withEntry(nine, wide, 80, 9, true).notes.has(72)).toBe(false);
  });
});

describe("cells that take notes", () => {
  const puzzle = withGiven(four, 0, 1);
  const marks = marksOf({ entries: [[5, 2]], notes: [[7, [3]]] });

  it("keeps empty cells that are not givens, once each, in the order given", () => {
    const batch = Object.freeze([7, 0, 5, 7, 2, 16, -1, 1.5, Number.NaN, 2, 3]);
    expect(noteCells(puzzle, marks, batch)).toEqual([7, 2, 3]);
    expect(noteCells(puzzle, marks, [])).toEqual([]);
    expect(noteCells(puzzle, marks, [0, 5])).toEqual([]);
  });

  it("uses the size of the board", () => {
    expect(noteCells(nine, EMPTY_MARKS, [80, 81, 16, 0])).toEqual([80, 16, 0]);
    expect(noteCells(four, EMPTY_MARKS, [80, 81, 16, 0])).toEqual([0]);
  });
});

describe("toggling a note on several cells", () => {
  const puzzle = withGiven(four, 0, 1);

  it("adds the note to every cell when none has it, keeping each cell's notes sorted", () => {
    const before = marksOf({
      notes: [
        [1, [1, 4]],
        [2, [3]],
        [9, [4]],
      ],
    });
    const snapshot = text(before);
    const next = withNotesToggled(puzzle, before, [2, 1, 6], 2);
    expect([...next.notes].sort((a, b) => a[0] - b[0])).toEqual([
      [1, [1, 2, 4]],
      [2, [2, 3]],
      [6, [2]],
      [9, [4]],
    ]);
    expect(next.entries).toBe(before.entries);
    expect(next.shades).toBe(before.shades);
    expect(text(before)).toBe(snapshot);
  });

  it("adds the note only where it is missing when some cells have it", () => {
    const before = marksOf({
      notes: [
        [1, [2, 4]],
        [2, [3]],
      ],
    });
    const next = withNotesToggled(puzzle, before, [1, 2, 3], 2);
    expect(next.notes.get(1)).toBe(before.notes.get(1));
    expect(next.notes.get(2)).toEqual([2, 3]);
    expect(next.notes.get(3)).toEqual([2]);
  });

  it("removes the note from every cell when all of them have it", () => {
    const before = marksOf({
      notes: [
        [1, [2, 4]],
        [2, [2]],
        [3, [1, 2, 3]],
        [9, [2]],
      ],
    });
    const snapshot = text(before);
    const next = withNotesToggled(puzzle, before, [3, 2, 1], 2);
    expect([...next.notes].sort((a, b) => a[0] - b[0])).toEqual([
      [1, [4]],
      [3, [1, 3]],
      [9, [2]],
    ]);
    expect(text(before)).toBe(snapshot);
  });

  it("decides from the cells that take notes when the batch holds givens, entries and repeats", () => {
    let before = marksOf({
      entries: [[5, 2]],
      notes: [
        [6, [3]],
        [7, [3, 4]],
      ],
    });
    const shaded = withShading(puzzle, shading(4, null));
    before = withShadeCycled(shaded, before, 6);
    // The given 0, the entry 5 and the cell off the board lack the note but do not count.
    const removed = withNotesToggled(shaded, before, [0, 5, 6, 7, 6, 16], 3);
    expect([...removed.notes]).toEqual([[7, [4]]]);
    expect(removed.entries).toBe(before.entries);
    expect(removed.shades).toBe(before.shades);
    // A repeated cell is toggled once, not on and off again.
    const added = withNotesToggled(shaded, before, [8, 8, 0, 5], 3);
    expect(added.notes.get(8)).toEqual([3]);
    expect(added.notes.has(0) || added.notes.has(5)).toBe(false);
    expect(added.entries).toBe(before.entries);
    expect(added.shades).toBe(before.shades);
  });

  it("returns the same marks when no cell takes notes or the digit is outside the size", () => {
    const before = marksOf({ entries: [[5, 2]], notes: [[6, [3]]] });
    expect(withNotesToggled(puzzle, before, [], 3)).toBe(before);
    expect(withNotesToggled(puzzle, before, [0, 5, 16, -1, 1.5], 3)).toBe(before);
    for (const digit of [0, 5, 2.5, Number.NaN]) expect(withNotesToggled(puzzle, before, [6, 7], digit)).toBe(before);
    expect(withNotesToggled(nine, EMPTY_MARKS, [80], 10)).toBe(EMPTY_MARKS);
    expect(withNotesToggled(nine, EMPTY_MARKS, [80, 0], 9).notes).toEqual(
      new Map([
        [80, [9]],
        [0, [9]],
      ]),
    );
  });

  it("matches the single-cell toggle", () => {
    const before = marksOf({ entries: [[5, 2]], notes: [[6, [1, 3]]] });
    for (const [cell, digit] of [
      [6, 3],
      [6, 2],
      [7, 4],
    ] as const) {
      expect(text(withNoteToggled(puzzle, before, cell, digit))).toBe(text(withNotesToggled(puzzle, before, [cell], digit)));
    }
    expect(withNoteToggled(puzzle, before, 6, 2).notes.get(6)).toEqual([1, 2, 3]);
    expect(withNoteToggled(puzzle, before, 6, 3).notes.get(6)).toEqual([1]);
    expect(withNoteToggled(puzzle, before, 5, 3)).toBe(before);
    expect(withNoteToggled(puzzle, before, 0, 3)).toBe(before);
    expect(withNoteToggled(puzzle, before, 6, 5)).toBe(before);
  });
});

describe("clearing notes on several cells", () => {
  const puzzle = withShading(withGiven(four, 0, 1), shading(4, null));

  it("removes every note from the cells that take notes and nothing else", () => {
    let before = marksOf({
      entries: [[5, 2]],
      notes: [
        [6, [1, 3]],
        [7, [4]],
        [9, [2]],
      ],
    });
    before = withShadeCycled(puzzle, before, 6);
    const snapshot = text(before);
    const next = withNotesCleared(puzzle, before, [7, 0, 5, 6, 8, 6, 16]);
    expect([...next.notes]).toEqual([[9, [2]]]);
    expect(next.entries).toBe(before.entries);
    expect(next.shades).toBe(before.shades);
    expect(text(before)).toBe(snapshot);
  });

  it("returns the same marks when the batch has no notes to clear", () => {
    const before = marksOf({ entries: [[5, 2]], notes: [[6, [1, 3]]] });
    expect(withNotesCleared(puzzle, before, [])).toBe(before);
    expect(withNotesCleared(puzzle, before, [0, 5, 7, 16, -1])).toBe(before);
    expect(withNotesCleared(nine, EMPTY_MARKS, [0, 40, 80])).toBe(EMPTY_MARKS);
  });
});
