import { describe, expect, it } from "vitest";
import { cellsAlong, templateCellAt, withTemplateCells } from "./shapeDraft";

describe("template strokes", () => {
  it("finds the cell under a point and nothing outside the grid", () => {
    expect(templateCellAt({ x: 0.5, y: 0.5 })).toBe(0);
    expect(templateCellAt({ x: 7.99, y: 7.99 })).toBe(63);
    expect(templateCellAt({ x: 2.5, y: 1.2 })).toBe(10);
    expect(templateCellAt({ x: -0.1, y: 3 })).toBeNull();
    expect(templateCellAt({ x: 8, y: 3 })).toBeNull();
    expect(templateCellAt({ x: Number.NaN, y: 3 })).toBeNull();
  });

  it("marks every cell a fast drag crosses, once and in order", () => {
    expect(cellsAlong({ x: 0.5, y: 0.5 }, { x: 5.5, y: 0.5 })).toEqual([1, 2, 3, 4, 5]);
    expect(cellsAlong({ x: 0.5, y: 0.5 }, { x: 0.5, y: 3.5 })).toEqual([8, 16, 24]);
    expect(cellsAlong({ x: 2.5, y: 2.5 }, { x: 2.6, y: 2.4 })).toEqual([]);
  });

  it("marks nothing for the part of a drag outside the grid", () => {
    expect(cellsAlong({ x: 6.5, y: 0.5 }, { x: 10.5, y: 0.5 })).toEqual([7]);
    expect(cellsAlong({ x: -3, y: -3 }, { x: -1, y: -1 })).toEqual([]);
  });

  it("fills or clears cells and keeps the same drawing when nothing changes", () => {
    const draft = new Set([1, 2]);
    expect(withTemplateCells(draft, [1, 2], true)).toBe(draft);
    expect(withTemplateCells(draft, [3], false)).toBe(draft);
    expect([...withTemplateCells(draft, [2, 3], true)]).toEqual([1, 2, 3]);
    expect([...withTemplateCells(draft, [1, 3], false)]).toEqual([2]);
    expect([...draft]).toEqual([1, 2]);
  });
});
