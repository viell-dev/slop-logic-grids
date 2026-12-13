import { describe, expect, it } from "vitest";
import type { DigitBoardShape } from "./board";
import { baseCells, cellAt, cellsAlong, isBatch, NoteDrag, noteKeyAction, toggled, type NoteKeyState } from "./note-selection";

const grid = { width: 4, height: 4 };
const small: DigitBoardShape = { title: "Four corners", width: 4, height: 4, givens: [[1, 2], [5, 4]], rules: { boxes: { width: 2, height: 2 } } };
/** Cells 1 and 5 are givens and cell 6 holds an entry; the rest can take notes. */
const locked = new Set([1, 5, 6]);
const eligible = (cell: number): boolean => cell >= 0 && cell < 16 && !locked.has(cell);
const center = (cell: number): { x: number; y: number } => ({ x: (cell % 4) + 0.5, y: Math.floor(cell / 4) + 0.5 });

describe("cells under the pointer", () => {
  it("finds the cell under a point and nothing outside the grid", () => {
    expect(cellAt(grid, { x: 0, y: 0 })).toBe(0);
    expect(cellAt(grid, { x: 3.99, y: 3.99 })).toBe(15);
    expect(cellAt(grid, { x: 2.5, y: 1.2 })).toBe(6);
    expect(cellAt(grid, { x: -0.01, y: 1 })).toBeNull();
    expect(cellAt(grid, { x: 4, y: 1 })).toBeNull();
    expect(cellAt(grid, { x: Number.NaN, y: 1 })).toBeNull();
  });

  it("visits every cell between two distant samples of a fast movement", () => {
    expect(cellsAlong(grid, center(0), center(3))).toEqual([1, 2, 3]);
    expect(cellsAlong(grid, center(12), center(0))).toEqual([8, 4, 0]);
    expect(cellsAlong(grid, center(0), center(0))).toEqual([]);
  });

  it("follows a diagonal through the cells it crosses, not the corners it grazes", () => {
    expect(cellsAlong(grid, center(0), center(15))).toEqual([5, 10, 15]);
  });

  it("skips the part of a movement outside the grid and resumes inside", () => {
    expect(cellsAlong(grid, { x: -2, y: 0.5 }, { x: 1.5, y: 0.5 })).toEqual([0, 1]);
    expect(cellsAlong(grid, { x: 0.5, y: 0.5 }, { x: 0.5, y: -3 })).toEqual([]);
  });
});

describe("selection sets", () => {
  it("toggles one cell and keeps the order of the others", () => {
    expect(toggled([2, 7], 4)).toEqual([2, 7, 4]);
    expect(toggled([2, 7, 4], 7)).toEqual([2, 4]);
    expect(toggled([], 3)).toEqual([3]);
  });

  it("starts from the shell's selection, or the active cell when it can take notes", () => {
    expect(baseCells([3, 8], 0, eligible)).toEqual([3, 8]);
    expect(baseCells([], 0, eligible)).toEqual([]);
    expect(baseCells(undefined, 0, eligible)).toEqual([0]);
    expect(baseCells(undefined, 5, eligible)).toEqual([]);
  });

  it("is a batch only when it differs from the active cell alone", () => {
    expect(isBatch([0], 0, eligible)).toBe(false);
    expect(isBatch([], 5, eligible)).toBe(false);
    expect(isBatch([], 0, eligible)).toBe(true);
    expect(isBatch([3], 0, eligible)).toBe(true);
    expect(isBatch([0, 3], 0, eligible)).toBe(true);
    expect(isBatch([3], 5, eligible)).toBe(true);
  });
});

describe("dragging", () => {
  it("chooses the editable cells it passes and skips givens and entries", () => {
    const drag = new NoteDrag(grid, 0, center(0), [], eligible);
    expect(drag.dragged).toBe(false);
    expect(drag.moveTo(center(3))).toBe(true);
    expect(drag.selection).toEqual({ cells: [0, 2, 3], active: 3 });
    expect(drag.dragged).toBe(true);
  });

  it("chooses a cell once however often the pointer crosses it", () => {
    const drag = new NoteDrag(grid, 0, center(0), [], eligible);
    drag.moveTo(center(2));
    drag.moveTo(center(0));
    drag.moveTo(center(2));
    expect(drag.selection).toEqual({ cells: [0, 2], active: 2 });
  });

  it("starting on a given chooses only the editable cells it reaches", () => {
    const drag = new NoteDrag(grid, 5, center(5), [], eligible);
    expect(drag.selection).toEqual({ cells: [], active: 5 });
    drag.moveTo(center(6));
    expect(drag.dragged).toBe(true);
    expect(drag.selection).toEqual({ cells: [], active: 5 });
    drag.moveTo(center(7));
    expect(drag.selection).toEqual({ cells: [7], active: 7 });
  });

  it("adds to an earlier selection without dropping any of it", () => {
    const drag = new NoteDrag(grid, 8, center(8), [15, 0], eligible);
    drag.moveTo(center(10));
    expect(drag.selection).toEqual({ cells: [15, 0, 8, 9, 10], active: 10 });
  });

  it("stays a press while the pointer remains in its first cell", () => {
    const drag = new NoteDrag(grid, 0, { x: 0.1, y: 0.1 }, [], eligible);
    expect(drag.moveTo({ x: 0.9, y: 0.9 })).toBe(false);
    expect(drag.dragged).toBe(false);
  });

  it("is a drag when it reaches another cell even if that cell is locked", () => {
    const drag = new NoteDrag(grid, 0, center(0), [], eligible);
    expect(drag.moveTo(center(1))).toBe(true);
    expect(drag.dragged).toBe(true);
    expect(drag.selection).toEqual({ cells: [0], active: 0 });
  });
});

describe("selection keys", () => {
  const state = (overrides: Partial<NoteKeyState> = {}): NoteKeyState => ({ selected: 0, cells: [0], addCells: false, eligible, ...overrides });

  it("extends to the next cell with Shift and an arrow, passing over locked cells", () => {
    expect(noteKeyAction(small, state(), { key: "ArrowRight", shiftKey: true })).toEqual({ kind: "selection", cells: [0], active: 1 });
    expect(noteKeyAction(small, state({ selected: 1 }), { key: "ArrowRight", shiftKey: true })).toEqual({ kind: "selection", cells: [0, 2], active: 2 });
    expect(noteKeyAction(small, state({ cells: [0, 4] }), { key: "ArrowDown", shiftKey: true })).toEqual({ kind: "selection", cells: [0, 4], active: 4 });
  });

  it("starts an extension from a given with only the cells it reaches", () => {
    expect(noteKeyAction(small, state({ selected: 5, cells: [] }), { key: "ArrowDown", shiftKey: true })).toEqual({ kind: "selection", cells: [9], active: 9 });
  });

  it("does nothing at the edge but keeps the key from the page", () => {
    expect(noteKeyAction(small, state(), { key: "ArrowLeft", shiftKey: true })).toEqual({ kind: "none" });
  });

  it("toggles the active cell with Space, and only an editable one", () => {
    expect(noteKeyAction(small, state({ cells: [0, 3] }), { key: " " })).toEqual({ kind: "selection", cells: [3], active: 0 });
    expect(noteKeyAction(small, state({ selected: 2, cells: [0] }), { key: " " })).toEqual({ kind: "selection", cells: [0, 2], active: 2 });
    expect(noteKeyAction(small, state({ selected: 5, cells: [] }), { key: " " })).toEqual({ kind: "none" });
  });

  it("moves without dropping chosen cells while adding cells, and replaces otherwise", () => {
    expect(noteKeyAction(small, state({ addCells: true, cells: [0, 3] }), { key: "ArrowDown" })).toEqual({ kind: "selection", cells: [0, 3], active: 4 });
    expect(noteKeyAction(small, state({ addCells: true }), { key: "End" })).toEqual({ kind: "selection", cells: [0], active: 3 });
    expect(noteKeyAction(small, state({ cells: [0, 3] }), { key: "ArrowDown" })).toBeNull();
  });

  it("returns to one cell with Escape only when there is more to drop", () => {
    expect(noteKeyAction(small, state({ cells: [0, 3] }), { key: "Escape" })).toEqual({ kind: "single" });
    expect(noteKeyAction(small, state({ addCells: true }), { key: "Escape" })).toEqual({ kind: "single" });
    expect(noteKeyAction(small, state({ cells: [] }), { key: "Escape" })).toEqual({ kind: "single" });
    expect(noteKeyAction(small, state(), { key: "Escape" })).toBeNull();
  });

  it("leaves digits, erasing and modified keys to the board and the shell", () => {
    expect(noteKeyAction(small, state({ cells: [0, 3] }), { key: "2" })).toBeNull();
    expect(noteKeyAction(small, state({ cells: [0, 3] }), { key: "Delete" })).toBeNull();
    expect(noteKeyAction(small, state(), { key: "ArrowRight", shiftKey: true, ctrlKey: true })).toBeNull();
    expect(noteKeyAction(small, state({ addCells: true }), { key: "ArrowRight", altKey: true })).toBeNull();
  });
});
