import { describe, expect, it } from "vitest";
import {
  diagonalDirection,
  groupDetail,
  groupList,
  groupSummary,
  groupViews,
  groupsByCell,
  OUTLINE_INSETS,
  outlinePath,
  pieceCount,
  type GroupShape,
} from "./board-groups";

const MAIN = [0, 10, 20, 30, 40, 50, 60, 70, 80];
const ANTI = [8, 16, 24, 32, 40, 48, 56, 64, 72];
const crossing: GroupShape = { width: 9, height: 9, rules: { groups: [MAIN, ANTI] } };
const threeAndTwo: GroupShape = { width: 4, height: 4, rules: { groups: [[5, 9, 14], [5, 10]] } };
const hooks: GroupShape = { width: 4, height: 4, rules: { groups: [[0, 1, 2, 4], [3, 5, 6, 7], [8, 9, 10, 12], [11, 13, 14, 15]] } };
const plain: GroupShape = { width: 9, height: 9, rules: {} };

/** Parses the path data this module writes back into segments, for checking geometry. */
function segments(path: string): [number, number, number, number][] {
  const result: [number, number, number, number][] = [];
  for (const match of path.matchAll(/M([\d.-]+) ([\d.-]+)([HVL])([\d.-]+)(?: ([\d.-]+))?/g)) {
    const [x, y, kind, a, b] = [Number(match[1]), Number(match[2]), match[3], Number(match[4]), Number(match[5])];
    if (kind === "H") result.push([x, y, a, y]);
    else if (kind === "V") result.push([x, y, x, a]);
    else result.push([x, y, a, b]);
  }
  return result;
}

describe("diagonals", () => {
  it("recognizes touching diagonal runs in either direction and any cell order", () => {
    expect(diagonalDirection(9, MAIN)).toBe(1);
    expect(diagonalDirection(9, [...ANTI].reverse())).toBe(-1);
    expect(diagonalDirection(4, [5, 10])).toBe(1);
    expect(diagonalDirection(4, [6, 9])).toBe(-1);
  });

  it("rejects gaps, wraps, straight lines and single cells", () => {
    expect(diagonalDirection(9, [0, 20])).toBeNull();
    expect(diagonalDirection(4, [3, 4])).toBeNull();
    expect(diagonalDirection(4, [3, 8])).toBeNull();
    expect(diagonalDirection(4, [0, 1, 2])).toBeNull();
    expect(diagonalDirection(4, [0, 4])).toBeNull();
    expect(diagonalDirection(4, [0, 5, 9])).toBeNull();
    expect(diagonalDirection(4, [5])).toBeNull();
  });
});

describe("outlines", () => {
  it("draws a single cell as a closed inset square", () => {
    const inset = 0.1;
    expect(segments(outlinePath(4, 4, [5], inset))).toEqual([
      [1.1, 1.1, 1.9, 1.1],
      [1.1, 1.9, 1.9, 1.9],
      [1.1, 1.1, 1.1, 1.9],
      [1.9, 1.1, 1.9, 1.9],
    ]);
  });

  it("runs straight across touching cells and turns inside an L", () => {
    // A1, B1, A2: the top edge spans both cells, and the inner corner at B2's top-left extends
    // the lines so they meet.
    const drawn = segments(outlinePath(4, 4, [0, 1, 4], 0.1));
    expect(drawn).toContainEqual([0.1, 0.1, 1.9, 0.1]);
    expect(drawn).toContainEqual([0.9, 0.9, 1.9, 0.9]);
    expect(drawn).toContainEqual([0.9, 0.9, 0.9, 1.9]);
    expect(drawn).toContainEqual([0.1, 0.1, 0.1, 1.9]);
    expect(drawn).toHaveLength(6);
  });

  it("outlines separate pieces separately", () => {
    expect(pieceCount(4, [5, 9, 14])).toBe(2);
    expect(pieceCount(4, [5, 12])).toBe(2);
    expect(pieceCount(4, [0, 1, 2, 4])).toBe(1);
    expect(pieceCount(4, [3, 4])).toBe(2);
    expect(segments(outlinePath(4, 4, [5, 12], 0.1))).toHaveLength(8);
  });
});

describe("group views", () => {
  it("draws the two diagonals as crossing lines through the centers", () => {
    const [main, anti] = groupViews(crossing);
    expect(main).toMatchObject({ index: 0, number: 1, drawing: "line", layer: 0, path: "M0.2 0.2L8.8 8.8", pieces: 9 });
    expect(anti).toMatchObject({ index: 1, number: 2, drawing: "line", layer: 0, path: "M8.8 0.2L0.2 8.8" });
  });

  it("offsets diagonals that share cells and direction", () => {
    const views = groupViews({ width: 9, height: 9, rules: { groups: [[0, 10, 20], [10, 20, 30], [40, 50]] } });
    expect(views.map((view) => view.layer)).toEqual([0, 1, 0]);
    expect(views[1]!.path).not.toBe("M1.5 1.5L3.5 3.5");
  });

  it("sets overlapping outlines at different insets and keeps disjoint ones on the first", () => {
    const views = groupViews(threeAndTwo);
    expect(views.map((view) => view.drawing)).toEqual(["outline", "line"]);
    const overlapping = groupViews({ width: 4, height: 4, rules: { groups: [[5, 9, 14], [5, 12], [0, 3], [1, 5, 15]] } });
    expect(overlapping.map((view) => view.layer)).toEqual([0, 1, 0, 2]);
    expect(segments(overlapping[1]!.path)[0]![1]).toBeCloseTo(1 + OUTLINE_INSETS[1]!);
    expect(groupViews(hooks).map((view) => view.layer)).toEqual([0, 0, 0, 0]);
  });

  it("reuses the last layer when more groups share a cell than there are layers", () => {
    const views = groupViews({ width: 4, height: 4, rules: { groups: [[0, 1], [0, 2], [0, 3], [0, 6], [0, 7]] } });
    expect(views.map((view) => view.layer)).toEqual([0, 1, 2, 2, 2]);
  });

  it("is empty for a version 11 puzzle", () => {
    expect(groupViews(plain)).toEqual([]);
    expect(groupsByCell(plain).size).toBe(0);
  });

  it("drops repeats and out-of-range cells rather than drawing them", () => {
    const [view] = groupViews({ width: 4, height: 4, rules: { groups: [[1, 1, 2, 99, -1]] } });
    expect(view!.cells).toEqual([1, 2]);
  });
});

describe("membership and text", () => {
  it("lists the groups holding each cell", () => {
    const byCell = groupsByCell(crossing);
    expect(byCell.get(40)).toEqual([0, 1]);
    expect(byCell.get(0)).toEqual([0]);
    expect(byCell.has(1)).toBe(false);
  });

  it("names groups for labels", () => {
    expect(groupList([0])).toBe("group 1");
    expect(groupList([0, 2])).toBe("groups 1 and 3");
    expect(groupList([0, 1, 3])).toBe("groups 1, 2 and 4");
    expect(groupList([])).toBe("");
  });

  it("summarizes diagonals by their ends and other groups by their cells", () => {
    const [main, anti] = groupViews(crossing);
    expect(groupSummary(crossing, main!)).toBe("Diagonal A1 to I9");
    expect(groupSummary(crossing, anti!)).toBe("Diagonal I1 to A9");
    expect(groupDetail(crossing, main!)).toBe("9 cells, line through the cells, holds each digit 1–9 once");
    const [three] = groupViews(threeAndTwo);
    expect(groupSummary(threeAndTwo, three!)).toBe("B2, B3, C4");
    expect(groupDetail(threeAndTwo, three!)).toBe("3 cells, outlined in 2 separate parts, all different");
    expect(groupDetail(hooks, groupViews(hooks)[0]!)).toBe("4 cells, outlined, holds each digit 1–4 once");
  });
});
