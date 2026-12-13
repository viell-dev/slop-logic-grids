import { describe, expect, it } from "vitest";
import type { DigitPuzzle } from "../engine";
import { addedGroups, gridName, marginSpan } from "./rule-proposal";

function puzzle(groups: number[][], shading: DigitPuzzle["rules"]["shading"] = null, title = "Boxed four"): DigitPuzzle {
  return { version: 13, title, width: 4, height: 4, givens: [], rules: { boxes: { width: 2, height: 2 }, groups, shading } };
}

describe("added groups", () => {
  it("lists only groups the proposal adds, numbered by their place in the proposed grid", () => {
    const base = puzzle([[0, 5, 10, 15]]);
    const proposed = puzzle([
      [0, 5, 10, 15],
      [0, 2, 8, 10],
      [1, 3, 9, 11],
    ]);
    expect(addedGroups(base, proposed)).toEqual([
      { index: 1, number: 2, cells: "A1, C1, A3, C3", size: 4 },
      { index: 2, number: 3, cells: "B1, D1, B3, D3", size: 4 },
    ]);
  });

  it("matches groups by their cells in any order and counts repeated groups", () => {
    const base = puzzle([[10, 5]]);
    const proposed = puzzle([
      [5, 10],
      [5, 10],
    ]);
    expect(addedGroups(base, proposed).map((group) => group.index)).toEqual([1]);
  });

  it("describes diagonals by their ends and finds nothing new in an unchanged grid", () => {
    expect(addedGroups(puzzle([]), puzzle([[0, 5, 10, 15]]))).toEqual([{ index: 0, number: 1, cells: "Diagonal A1 to D4", size: 4 }]);
    expect(addedGroups(puzzle([[1, 2]]), puzzle([[1, 2]]))).toEqual([]);
  });
});

describe("previews", () => {
  it("measures clue margins as the board draws them", () => {
    expect(marginSpan(puzzle([]))).toBe(0);
    const shading = { rows: [null, null, [1, 1], [2]], columns: [null, null, null, [2]], digits: [2, 4] };
    expect(marginSpan(puzzle([], shading))).toBe(1.25);
  });

  it("names untitled grids", () => {
    expect(gridName(puzzle([], null, "  "))).toBe("Untitled grid");
    expect(gridName(puzzle([], null, "Morning squares"))).toBe("Morning squares");
  });
});
