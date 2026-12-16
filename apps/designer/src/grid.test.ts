import { describe, expect, it } from "vitest";
import type { Layout } from "./document";
import { gridBounds, gridPath, hasCell, isDrawable, onGridLine, REGION_INSET, regionPath, SHEET_REACH } from "./grid";
import { spacing } from "./spacing";

const layoutOf = (changes: Partial<Layout> = {}): Layout => ({ gap: 0, added: [], removed: [], ...changes });

/** A repeatable stream of numbers from 0 up to 1, so a failing random case can be run again. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("hasCell", () => {
  it("has exactly the core rectangle without a layout", () => {
    expect(hasCell(0, 0, 3, 2)).toBe(true);
    expect(hasCell(2, 1, 3, 2)).toBe(true);
    expect(hasCell(-0, 0, 3, 2)).toBe(true);
    for (const [x, y] of [[3, 0], [0, 2], [-1, 0], [0, -1]] as const) {
      expect(hasCell(x, y, 3, 2)).toBe(false);
      expect(hasCell(x, y, 3, 2, layoutOf())).toBe(false);
    }
  });

  it("drops removed cells and gains added ones", () => {
    const layout = layoutOf({ added: ["-1,0", "3,1", "1,-2"], removed: ["1,1", "0,0"] });
    expect(hasCell(1, 1, 3, 2, layout)).toBe(false);
    expect(hasCell(0, 0, 3, 2, layout)).toBe(false);
    expect(hasCell(1, 0, 3, 2, layout)).toBe(true);
    expect(hasCell(-1, 0, 3, 2, layout)).toBe(true);
    expect(hasCell(3, 1, 3, 2, layout)).toBe(true);
    expect(hasCell(1, -2, 3, 2, layout)).toBe(true);
    expect(hasCell(-1, 1, 3, 2, layout)).toBe(false);
  });

  it("reads removals inside the core only and additions outside it only", () => {
    const layout = layoutOf({ added: ["1,1"], removed: ["5,5", "1,1"] });
    expect(hasCell(1, 1, 3, 2, layout)).toBe(false);
    expect(hasCell(5, 5, 3, 2, layout)).toBe(false);
    expect(hasCell(1, 1, 3, 2, layoutOf({ added: ["1,1"] }))).toBe(true);
  });

  it("has no cell at a position that is not a whole column and row", () => {
    const layout = layoutOf({ added: ["-1,0"] });
    for (const [x, y] of [[0.5, 0], [0, 0.5], [Number.NaN, 0], [0, Number.POSITIVE_INFINITY]] as const) {
      expect(hasCell(x, y, 3, 2)).toBe(false);
      expect(hasCell(x, y, 3, 2, layout)).toBe(false);
    }
  });

  it("answers for each layout separately, however often it is asked", () => {
    const first = layoutOf({ removed: ["0,0"] });
    const second = layoutOf({ removed: ["1,0"] });
    for (let round = 0; round < 2; round++) {
      expect(hasCell(0, 0, 2, 1, first)).toBe(false);
      expect(hasCell(1, 0, 2, 1, first)).toBe(true);
      expect(hasCell(0, 0, 2, 1, second)).toBe(true);
      expect(hasCell(1, 0, 2, 1, second)).toBe(false);
    }
  });
});

describe("isDrawable", () => {
  it("is every whole column and row within reach, on the printed grid or off it", () => {
    const layout = layoutOf({ added: ["-1,0"] });
    for (const [x, y] of [[0, 0], [2, 1], [-1, 0], [-1, 1], [3, 0], [40, -70], [-0, 0]] as const) {
      expect(isDrawable(x, y, 3, 2)).toBe(true);
      expect(isDrawable(x, y, 3, 2, layout)).toBe(true);
    }
    expect(hasCell(-1, 1, 3, 2, layout)).toBe(false);
  });

  it("leaves out only the cells cut from the core rectangle", () => {
    const layout = layoutOf({ added: ["1,1"], removed: ["1,1", "5,5", "-2,0"] });
    expect(isDrawable(1, 1, 3, 2, layout)).toBe(false);
    expect(isDrawable(0, 1, 3, 2, layout)).toBe(true);
    // A removal is read inside the core only, as hasCell reads it.
    expect(isDrawable(5, 5, 3, 2, layout)).toBe(true);
    expect(isDrawable(-2, 0, 3, 2, layout)).toBe(true);
  });

  it("stops at the reach of the sheet", () => {
    expect(SHEET_REACH).toBe(1000);
    expect(isDrawable(-1000, -1000, 3, 2)).toBe(true);
    expect(isDrawable(999, 999, 3, 2, layoutOf())).toBe(true);
    for (const [x, y] of [[-1001, 0], [0, -1001], [1000, 0], [0, 1000]] as const) {
      expect(isDrawable(x, y, 3, 2)).toBe(false);
      expect(isDrawable(x, y, 3, 2, layoutOf({ added: [`${x},${y}`] }))).toBe(false);
    }
  });

  it("has nothing at a position that is not a whole column and row", () => {
    for (const [x, y] of [[0.5, 0], [0, 0.5], [Number.NaN, 0], [0, Number.NEGATIVE_INFINITY]] as const) {
      expect(isDrawable(x, y, 3, 2)).toBe(false);
      expect(isDrawable(x, y, 3, 2, layoutOf({ removed: ["0,0"] }))).toBe(false);
    }
  });
});

describe("gridBounds", () => {
  it("is the core rectangle until a cell is added outside it", () => {
    expect(gridBounds(4, 3)).toEqual({ x: 0, y: 0, width: 4, height: 3 });
    expect(gridBounds(4, 3, layoutOf({ removed: ["0,0", "3,2"] }))).toEqual({ x: 0, y: 0, width: 4, height: 3 });
  });

  it("stretches to hold added cells on every side", () => {
    expect(gridBounds(4, 3, layoutOf({ added: ["-2,1"] }))).toEqual({ x: -2, y: 0, width: 6, height: 3 });
    expect(gridBounds(4, 3, layoutOf({ added: ["4,-1", "1,5"] }))).toEqual({ x: 0, y: -1, width: 5, height: 7 });
    expect(gridBounds(4, 3, layoutOf({ added: ["-1,-1", "6,3"] }))).toEqual({ x: -1, y: -1, width: 8, height: 5 });
  });

  it("ignores keys that name no cell", () => {
    const layout = layoutOf({ added: ["", "x,1", "1.5,2", "-0,9", "01,9", "9", "1,2,3"] });
    expect(gridBounds(4, 3, layout)).toEqual({ x: 0, y: 0, width: 4, height: 3 });
  });
});

/** The grid lines DrawingCanvas.vue drew before layouts: every lattice line from one side of the grid to the other. */
function plainLines(cols: number, rows: number, scale: number): string {
  const px = (cells: number): number => Math.round(cells * scale);
  let path = "";
  for (let x = 0; x <= cols; x++) path += `M${px(x) + 0.5} 0V${px(rows) + 1}`;
  for (let y = 0; y <= rows; y++) path += `M0 ${px(y) + 0.5}H${px(cols) + 1}`;
  return path;
}

/** The unit edges a joined grid path covers, named like border keys: `h,x,y` or `v,x,y` from a lattice point. */
function unitEdges(path: string, scale: number): Set<string> {
  const edges = new Set<string>();
  const segments = path.matchAll(/M(-?[\d.]+) (-?[\d.]+)([HV])(-?[\d.]+)/g);
  for (const [, startX, startY, command, end] of segments) {
    if (command === "V") {
      const x = (Number(startX) - 0.5) / scale;
      for (let y = Number(startY) / scale; y < (Number(end) - 1) / scale; y++) edges.add(`v,${x},${y}`);
    } else {
      const y = (Number(startY) - 0.5) / scale;
      for (let x = Number(startX) / scale; x < (Number(end) - 1) / scale; x++) edges.add(`h,${x},${y}`);
    }
  }
  return edges;
}

describe("gridPath", () => {
  it("draws an unchanged grid exactly as before, at whole and fractional scales", () => {
    expect(gridPath(2, 1, layoutOf(), 10)).toBe("M0.5 0V11M10.5 0V11M20.5 0V11M0 0.5H21M0 10.5H21");
    for (const scale of [32, 17.3, 4.6]) {
      expect(gridPath(7, 5, layoutOf(), scale)).toBe(plainLines(7, 5, scale));
    }
  });

  it("keeps the rim of a hole and drops only lines no cell touches", () => {
    // One missing cell is still outlined by its neighbours.
    expect(gridPath(3, 3, layoutOf({ removed: ["1,1"] }), 10)).toBe(plainLines(3, 3, 10));
    // Two missing neighbours lose the line between them and nothing else.
    const wide = unitEdges(gridPath(4, 3, layoutOf({ removed: ["1,1", "2,1"] }), 10), 10);
    const full = unitEdges(plainLines(4, 3, 10), 10);
    expect([...full].filter((edge) => !wide.has(edge))).toEqual(["v,2,1"]);
  });

  it("breaks a line where the grid has no cell on either side", () => {
    expect(gridPath(4, 1, layoutOf({ removed: ["1,0", "2,0"] }), 10)).toBe(
      "M0.5 0V11M10.5 0V11M30.5 0V11M40.5 0V11M0 0.5H11M30 0.5H41M0 10.5H11M30 10.5H41",
    );
    expect(gridPath(2, 2, layoutOf({ removed: ["0,0"] }), 10)).toBe(
      "M0.5 10V21M10.5 0V21M20.5 0V21M10 0.5H21M0 10.5H21M0 20.5H21",
    );
  });

  it("draws added cells, joined to the grid where they touch it", () => {
    expect(gridPath(1, 1, layoutOf({ added: ["-1,0", "1,-1"] }), 10)).toBe(
      "M-9.5 0V11M0.5 0V11M10.5 -10V11M20.5 -10V1M10 -9.5H21M-10 0.5H21M-10 10.5H11",
    );
  });

  it("draws a line for exactly the edges that touch a cell, whatever the layout", () => {
    const next = random(21);
    for (let round = 0; round < 60; round++) {
      const cols = 1 + Math.floor(next() * 6);
      const rows = 1 + Math.floor(next() * 6);
      const added: string[] = [];
      const removed: string[] = [];
      for (let y = -2; y < rows + 2; y++) {
        for (let x = -2; x < cols + 2; x++) {
          const inside = x >= 0 && y >= 0 && x < cols && y < rows;
          if (next() < (inside ? 0.35 : 0.25)) (inside ? removed : added).push(`${x},${y}`);
        }
      }
      const layout = layoutOf({ added, removed });
      const expected = new Set<string>();
      for (let y = -2; y < rows + 2; y++) {
        for (let x = -2; x < cols + 2; x++) {
          if (!hasCell(x, y, cols, rows, layout)) continue;
          for (const edge of [`h,${x},${y}`, `h,${x},${y + 1}`, `v,${x},${y}`, `v,${x + 1},${y}`]) expected.add(edge);
        }
      }
      const drawn = unitEdges(gridPath(cols, rows, layout, 10), 10);
      expect([...drawn].sort()).toEqual([...expected].sort());
    }
  });

  it("boxes each cell half the gap inside its square when the layout has a gap", () => {
    expect(gridPath(2, 1, layoutOf({ gap: 0.2 }), 10)).toBe("M1.5 1.5h8v8h-8zM11.5 1.5h8v8h-8z");
    expect(gridPath(2, 2, layoutOf({ gap: 0.5, added: ["-1,0"], removed: ["0,0", "1,1"] }), 20)).toBe(
      "M25.5 5.5h10v10h-10zM5.5 25.5h10v10h-10zM-14.5 5.5h10v10h-10z",
    );
  });

  it("leaves inserted space empty, with a line along each side of it", () => {
    // One unit before column 1: the first column closes at 10 and the second opens at 20.
    expect(gridPath(2, 1, layoutOf({ columnGaps: { "1": 1 } }), 10)).toBe(
      "M0.5 0V11M10.5 0V11M20.5 0V11M30.5 0V11M0 0.5H11M20 0.5H31M0 10.5H11M20 10.5H31",
    );
    // Space across the rows as well leaves four separate boxes.
    expect(gridPath(2, 2, layoutOf({ columnGaps: { "1": 1 }, rowGaps: { "1": 0.5 } }), 10)).toBe(
      "M0.5 0V11M0.5 15V26M10.5 0V11M10.5 15V26M20.5 0V11M20.5 15V26M30.5 0V11M30.5 15V26" +
        "M0 0.5H11M20 0.5H31M0 10.5H11M20 10.5H31M0 15.5H11M20 15.5H31M0 25.5H11M20 25.5H31",
    );
  });

  it("keeps cell 0 in place and moves the cells before it", () => {
    expect(gridPath(1, 1, layoutOf({ added: ["-1,0"], columnGaps: { "0": 2 } }), 10)).toBe(
      "M-29.5 0V11M-19.5 0V11M0.5 0V11M10.5 0V11M-30 0.5H-19M0 0.5H11M-30 10.5H-19M0 10.5H11",
    );
  });

  it("joins lines across the cells between two insertions and ignores space where it has no cells", () => {
    const layout = layoutOf({ columnGaps: { "2": 1, "9": 1, "-4": 1 }, rowGaps: { "7": 2 } });
    expect(gridPath(4, 1, layout, 10)).toBe(
      "M0.5 0V11M10.5 0V11M20.5 0V11M30.5 0V11M40.5 0V11M50.5 0V11M0 0.5H21M30 0.5H51M0 10.5H21M30 10.5H51",
    );
  });

  it("boxes each cell where the spacing puts it when the layout also has a gap", () => {
    expect(gridPath(2, 1, layoutOf({ gap: 0.2, columnGaps: { "1": 1 } }), 10)).toBe("M1.5 1.5h8v8h-8zM21.5 1.5h8v8h-8z");
  });

  it("draws every cell's four sides and nothing in the inserted space, whatever the layout", () => {
    const next = random(80);
    const scale = 10;
    for (let round = 0; round < 60; round++) {
      const cols = 1 + Math.floor(next() * 6);
      const rows = 1 + Math.floor(next() * 6);
      const added: string[] = [];
      const removed: string[] = [];
      const columnGaps: Record<string, number> = {};
      const rowGaps: Record<string, number> = {};
      for (let line = -2; line <= 8; line++) {
        if (next() < 0.3) columnGaps[line] = 1 + Math.floor(next() * 3);
        if (next() < 0.3) rowGaps[line] = 1 + Math.floor(next() * 3);
      }
      for (let y = -2; y < rows + 2; y++) {
        for (let x = -2; x < cols + 2; x++) {
          const inside = x >= 0 && y >= 0 && x < cols && y < rows;
          if (next() < (inside ? 0.35 : 0.25)) (inside ? removed : added).push(`${x},${y}`);
        }
      }
      const layout = layoutOf({ added, removed, columnGaps, rowGaps });
      const sheet = spacing(layout);
      // Whole sizes keep every display position on a whole cell, so the drawn edges can be named as before.
      const expected = new Set<string>();
      for (let y = -2; y < rows + 2; y++) {
        for (let x = -2; x < cols + 2; x++) {
          if (!hasCell(x, y, cols, rows, layout)) continue;
          const [left, top, right, bottom] = [sheet.x.start(x), sheet.y.start(y), sheet.x.end(x), sheet.y.end(y)];
          for (const edge of [`h,${left},${top}`, `h,${left},${bottom}`, `v,${left},${top}`, `v,${right},${top}`]) {
            expected.add(edge);
          }
        }
      }
      const drawn = unitEdges(gridPath(cols, rows, layout, scale), scale);
      expect([...drawn].sort()).toEqual([...expected].sort());
    }
  });

  it("stays compact on the largest grid", () => {
    const plain = gridPath(100, 100, layoutOf(), 12.5);
    expect(plain).toBe(plainLines(100, 100, 12.5));
    expect(plain.match(/M/g)).toHaveLength(202);

    // Every other cell missing breaks only the outer lines: an edge inside the grid still touches a cell.
    const removed: string[] = [];
    for (let y = 0; y < 100; y++) for (let x = y % 2; x < 100; x += 2) removed.push(`${x},${y}`);
    const chequered = gridPath(100, 100, layoutOf({ removed }), 10);
    expect(chequered.match(/M/g)).toHaveLength(2 * 99 + 4 * 50);
    const drawn = unitEdges(chequered, 10);
    const missing = [...unitEdges(plainLines(100, 100, 10), 10)].filter((edge) => !drawn.has(edge));
    expect(missing).toHaveLength(4 * 50);
    expect(missing.every((edge) => /^(h,\d+,(0|100)|v,(0|100),\d+)$/.test(edge))).toBe(true);

    expect(gridPath(100, 100, layoutOf({ gap: 0.1 }), 12.5).match(/z/g)).toHaveLength(10000);
  });

  it("measures a far-away added cell without walking the space between", () => {
    const path = gridPath(1, 1, layoutOf({ added: ["900000,-900000"] }), 10);
    expect(path).toBe(
      "M0.5 0V11M10.5 0V11M9000000.5 -9000000V-8999989M9000010.5 -9000000V-8999989" +
        "M9000000 -8999999.5H9000011M9000000 -8999989.5H9000011M0 0.5H11M0 10.5H11",
    );
  });
});

describe("gridPath without some edges", () => {
  const without = (...keys: string[]): ReadonlySet<string> => new Set(keys);

  it("leaves an edge out from corner to corner and keeps both corners filled", () => {
    expect(gridPath(3, 1, layoutOf(), 10, without("h,1,0"))).toBe(
      "M0.5 0V11M10.5 0V11M20.5 0V11M30.5 0V11M0 0.5H11M20 0.5H31M0 10.5H31",
    );
    expect(gridPath(1, 3, layoutOf(), 10, without("v,1,1"))).toBe(
      "M0.5 0V31M10.5 0V11M10.5 20V31M0 0.5H11M0 10.5H11M0 20.5H11M0 30.5H11",
    );
  });

  it("leaves no empty stretch where omitted edges are neighbours or end a line", () => {
    expect(gridPath(4, 1, layoutOf(), 10, without("h,2,0", "h,1,0", "h,0,1", "h,3,1"))).toBe(
      "M0.5 0V11M10.5 0V11M20.5 0V11M30.5 0V11M40.5 0V11M0 0.5H11M30 0.5H41M10 10.5H31",
    );
    expect(gridPath(1, 1, layoutOf(), 10, without("h,0,0", "h,0,1", "v,0,0", "v,1,0"))).toBe("");
  });

  it("ends the remaining lines on the same pixels as the whole grid at a fractional scale", () => {
    const scale = 17.3;
    const px = (cells: number): number => Math.round(cells * scale);
    const whole = `M0 ${px(1) + 0.5}H${px(5) + 1}`;
    const full = gridPath(5, 2, layoutOf(), scale);
    expect(full).toContain(whole);
    expect(gridPath(5, 2, layoutOf(), scale, without("h,2,1"))).toBe(
      full.replace(whole, `M0 ${px(1) + 0.5}H${px(2) + 1}M${px(3)} ${px(1) + 0.5}H${px(5) + 1}`),
    );
  });

  it("drops exactly the named edges, whatever the layout, and is whole again without them", () => {
    const next = random(66);
    for (let round = 0; round < 60; round++) {
      const cols = 1 + Math.floor(next() * 6);
      const rows = 1 + Math.floor(next() * 6);
      const added: string[] = [];
      const removed: string[] = [];
      const omitted = new Set<string>();
      for (let y = -2; y < rows + 3; y++) {
        for (let x = -2; x < cols + 3; x++) {
          const inside = x >= 0 && y >= 0 && x < cols && y < rows;
          if (next() < 0.3) (inside ? removed : added).push(`${x},${y}`);
          if (next() < 0.3) omitted.add(`h,${x},${y}`);
          if (next() < 0.3) omitted.add(`v,${x},${y}`);
        }
      }
      const layout = layoutOf({ added, removed });
      const full = gridPath(cols, rows, layout, 10);
      const expected = [...unitEdges(full, 10)].filter((edge) => !omitted.has(edge));
      const drawn = unitEdges(gridPath(cols, rows, layout, 10, omitted), 10);
      expect([...drawn].sort()).toEqual(expected.sort());
      expect(gridPath(cols, rows, layout, 10)).toBe(full);
    }
  });

  it("keeps the dimensions of one layout apart", () => {
    const layout = layoutOf();
    for (const [cols, rows] of [[2, 1], [1, 2], [2, 1]] as const) {
      expect(gridPath(cols, rows, layout, 10)).toBe(plainLines(cols, rows, 10));
    }
  });

  it("leaves out both outlines of an edge with inserted space", () => {
    const layout = layoutOf({ columnGaps: { "1": 1 } });
    expect(gridPath(2, 1, layout, 10, without("v,1,0"))).toBe(
      "M0.5 0V11M30.5 0V11M0 0.5H11M20 0.5H31M0 10.5H11M20 10.5H31",
    );
  });

  it("opens only the boxes beside an omitted edge when the layout has a gap", () => {
    expect(gridPath(3, 1, layoutOf({ gap: 0.2 }), 10, without("v,1,0"))).toBe(
      "M1 1.5h9M1 9.5h9M1.5 1v9M11 1.5h9M19.5 1v9M11 9.5h9M21.5 1.5h8v8h-8z",
    );
  });
});

describe("onGridLine", () => {
  it("is every edge of a grid without space", () => {
    for (const scale of [4.6, 17.3, 100]) {
      for (const key of ["h,0,0", "h,2,3", "v,3,1", "v,-1,-2"]) expect(onGridLine(key, layoutOf(), scale)).toBe(true);
    }
  });

  it("leaves out edges along inserted space, and only those", () => {
    const layout = layoutOf({ columnGaps: { "1": 0.5 }, rowGaps: { "-1": 0.5 } });
    expect(onGridLine("v,1,0", layout, 40)).toBe(false);
    expect(onGridLine("h,4,-1", layout, 40)).toBe(false);
    for (const key of ["h,1,0", "v,0,0", "v,2,0", "h,0,1", "v,-1,-1"]) expect(onGridLine(key, layout, 40)).toBe(true);
  });

  it("leaves out every edge of a gap until its outlines are too close to tell apart", () => {
    const layout = layoutOf({ gap: 0.1 });
    for (const key of ["h,0,0", "v,2,1"]) {
      expect(onGridLine(key, layout, 40)).toBe(false);
      expect(onGridLine(key, layout, 6)).toBe(true);
    }
  });
});

type Point = { x: number; y: number };

/** The closed loops of a region path, as corner points in cell units. */
function loops(path: string, scale: number): Point[][] {
  expect(path).toMatch(/^(M-?[\d.]+ -?[\d.]+([HV]-?[\d.]+){3,}Z)*$/);
  const cell = (pixel: number): number => (pixel - 0.5) / scale;
  return [...path.matchAll(/M(-?[\d.]+) (-?[\d.]+)([^Z]*)Z/g)].map(([, startX, startY, rest]) => {
    const points = [{ x: cell(Number(startX)), y: cell(Number(startY)) }];
    for (const [, command, value] of (rest ?? "").matchAll(/([HV])(-?[\d.]+)/g)) {
      const last = points[points.length - 1] ?? { x: 0, y: 0 };
      points.push(command === "H" ? { x: cell(Number(value)), y: last.y } : { x: last.x, y: cell(Number(value)) });
    }
    return points;
  });
}

/** Whether the loops enclose a point: a ray to the right crosses their vertical sides an odd number of times. */
function encloses(shapes: Point[][], x: number, y: number): boolean {
  let crossings = 0;
  for (const points of shapes) {
    points.forEach((from, index) => {
      const to = points[(index + 1) % points.length] ?? from;
      if (from.x === to.x && from.x > x && Math.min(from.y, to.y) < y && y < Math.max(from.y, to.y)) crossings++;
    });
  }
  return crossings % 2 === 1;
}

describe("regionPath", () => {
  it("draws nothing for no cells", () => {
    expect(regionPath([], 100, 0)).toBe("");
    expect(regionPath(["", "x,1", "1.5,2"], 100, 0)).toBe("");
  });

  it("outlines one cell just inside its sides", () => {
    expect(regionPath(["0,0"], 100, 0)).toBe("M8.5 8.5H92.5V92.5H8.5Z");
    expect(regionPath(["-2,3"], 100, 0)).toBe("M-191.5 308.5H-107.5V392.5H-191.5Z");
    expect(REGION_INSET).toBe(0.08);
  });

  it("draws nothing between the cells of a block", () => {
    expect(regionPath(["0,0", "1,0", "0,1", "1,1"], 100, 0)).toBe("M8.5 8.5H192.5V192.5H8.5Z");
  });

  it("follows a concave corner", () => {
    expect(regionPath(["0,0", "0,1", "1,1"], 100, 0)).toBe("M8.5 8.5H92.5V108.5H192.5V192.5H8.5Z");
  });

  it("rings a hole with a second loop outside the missing cell", () => {
    const ring = ["0,0", "1,0", "2,0", "0,1", "2,1", "0,2", "1,2", "2,2"];
    expect(regionPath(ring, 100, 0)).toBe("M8.5 8.5H292.5V292.5H8.5ZM92.5 92.5V208.5H208.5V92.5Z");
  });

  it("gives cells that only touch at a corner a loop each", () => {
    expect(regionPath(["0,0", "1,1"], 100, 0)).toBe("M8.5 8.5H92.5V92.5H8.5ZM108.5 108.5H192.5V192.5H108.5Z");
    expect(regionPath(["1,0", "0,1"], 100, 0)).toBe("M108.5 8.5H192.5V92.5H108.5ZM8.5 108.5H92.5V192.5H8.5Z");
  });

  it("keeps one loop where a single part meets itself at a corner", () => {
    // A ring whose hole touches the outside diagonally: the outline passes that corner twice without crossing.
    const cells = ["1,0", "2,0", "0,1", "2,1", "0,2", "1,2", "2,2"];
    const shapes = loops(regionPath(cells, 100, 0), 100);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]).toHaveLength(10);
    expect(shapes[0]).toContainEqual({ x: 1.08, y: 0.92 });
    expect(shapes[0]).toContainEqual({ x: 0.92, y: 1.08 });
  });

  it("gives separate parts a loop each", () => {
    expect(regionPath(["0,0", "3,0", "4,0"], 100, 0)).toBe("M8.5 8.5H92.5V92.5H8.5ZM308.5 8.5H492.5V92.5H308.5Z");
  });

  it("does not depend on the order or repetition of the keys", () => {
    const cells = ["0,0", "0,1", "1,1", "3,3", "2,2"];
    const expected = regionPath(cells, 40, 0);
    expect(regionPath([...cells].reverse(), 40, 0)).toBe(expected);
    expect(regionPath([...cells, ...cells], 40, 0)).toBe(expected);
  });

  it("stays the same distance inside the faces when the layout has a gap", () => {
    // Faces run from 10 to 90 pixels of each 100; the outline sits 8 inside them and crosses the gap in a pair.
    expect(regionPath(["0,0"], 100, 0.2)).toBe("M18.5 18.5H82.5V82.5H18.5Z");
    expect(regionPath(["0,0", "1,0"], 100, 0.2)).toBe("M18.5 18.5H182.5V82.5H18.5Z");
    expect(regionPath(["0,0", "0,1", "1,1"], 100, 0.2)).toBe("M18.5 18.5H82.5V118.5H182.5V182.5H18.5Z");
  });

  it("stays on whole pixels beside the grid lines at a fractional scale", () => {
    const scale = 17.3;
    const px = (cells: number): number => Math.round(cells * scale);
    // Round(0.08 * 17.3) is one pixel inside each line of the grid.
    expect(regionPath(["3,2", "4,2"], scale, 0)).toBe(
      `M${px(3) + 1.5} ${px(2) + 1.5}H${px(5) - 0.5}V${px(3) - 0.5}H${px(3) + 1.5}Z`,
    );
  });

  it.each([
    { gap: 0, edge: 0.04 },
    { gap: 0.2, edge: 0.1 },
    { gap: 0.5, edge: 0.2 },
  ])("encloses exactly the points further than its inset from the outside, with a gap of $gap", ({ gap, edge }) => {
    const scale = 100;
    const inset = gap / 2 + REGION_INSET;
    const next = random(7);
    for (let round = 0; round < 150; round++) {
      const size = 2 + Math.floor(next() * 5);
      const density = 0.3 + next() * 0.6;
      const members = new Set<string>();
      for (let y = -3; y < size - 3; y++) {
        for (let x = -2; x < size - 2; x++) if (next() < density) members.add(`${x},${y}`);
      }
      const shapes = loops(regionPath([...members], scale, gap), scale);
      for (let y = -4; y < size - 2; y++) {
        for (let x = -3; x < size - 1; x++) {
          for (const offsetY of [edge, 0.5, 1 - edge]) {
            for (const offsetX of [edge, 0.5, 1 - edge]) {
              const pointX = x + offsetX;
              const pointY = y + offsetY;
              // Inside means the square of the inset's size around the point lies wholly in the group's cells.
              let expected = true;
              for (const cellY of [Math.floor(pointY - inset), Math.floor(pointY + inset)]) {
                for (const cellX of [Math.floor(pointX - inset), Math.floor(pointX + inset)]) {
                  expected &&= members.has(`${cellX},${cellY}`);
                }
              }
              if (encloses(shapes, pointX, pointY) !== expected) {
                throw new Error(`Round ${round}: wrong at ${pointX},${pointY} for ${[...members].join(" ")}`);
              }
            }
          }
        }
      }
    }
  });

  it("draws the same outline with a layout that inserts no space", () => {
    const cells = ["0,0", "0,1", "1,1", "3,3", "-2,2"];
    for (const gap of [0, 0.2]) {
      expect(regionPath(cells, 100, gap, layoutOf({ gap }))).toBe(regionPath(cells, 100, gap));
      expect(regionPath(cells, 17.3, gap, layoutOf({ gap, columnGaps: {} }))).toBe(regionPath(cells, 17.3, gap));
    }
  });

  it("moves an outline with its cells and gives each side of inserted space its own loop", () => {
    const layout = layoutOf({ columnGaps: { "1": 1 } });
    expect(regionPath(["1,0", "2,0"], 100, 0, layout)).toBe("M208.5 8.5H392.5V92.5H208.5Z");
    expect(regionPath(["0,0", "1,0"], 100, 0, layout)).toBe("M8.5 8.5H92.5V92.5H8.5ZM208.5 8.5H292.5V92.5H208.5Z");
    // Rows are not separated here, so each column of the block is one loop.
    expect(regionPath(["0,0", "1,0", "0,1", "1,1"], 100, 0, layout)).toBe(
      "M8.5 8.5H92.5V192.5H8.5ZM208.5 8.5H292.5V192.5H208.5Z",
    );
    expect(regionPath(["0,0", "1,0"], 100, 0.2, layout)).toBe("M18.5 18.5H82.5V82.5H18.5ZM218.5 18.5H282.5V82.5H218.5Z");
  });

  it("separates all four cells where inserted space crosses", () => {
    const layout = layoutOf({ columnGaps: { "0": 0.5 }, rowGaps: { "0": 1 } });
    expect(regionPath(["-1,-1", "0,-1", "-1,0", "0,0"], 100, 0, layout)).toBe(
      "M-141.5 -191.5H-57.5V-107.5H-141.5ZM8.5 -191.5H92.5V-107.5H8.5Z" +
        "M-141.5 8.5H-57.5V92.5H-141.5ZM8.5 8.5H92.5V92.5H8.5Z",
    );
  });

  it("encloses exactly the points further than its inset from the outside or from inserted space", () => {
    const scale = 100;
    const next = random(80);
    for (let round = 0; round < 150; round++) {
      const size = 2 + Math.floor(next() * 5);
      const density = 0.3 + next() * 0.6;
      const columnGaps: Record<string, number> = {};
      const rowGaps: Record<string, number> = {};
      for (let line = -3; line < size; line++) {
        if (next() < 0.3) columnGaps[line] = 1 + Math.floor(next() * 2);
        if (next() < 0.3) rowGaps[line] = 1 + Math.floor(next() * 2);
      }
      const layout = layoutOf({ columnGaps, rowGaps });
      const sheet = spacing(layout);
      const members = new Set<string>();
      for (let y = -3; y < size - 3; y++) {
        for (let x = -2; x < size - 2; x++) if (next() < density) members.add(`${x},${y}`);
      }
      const shapes = loops(regionPath([...members], scale, 0, layout), scale);
      /** The cell under a display position, or nothing in inserted space. */
      const cellAt = (x: number, y: number): string => {
        const [column, row] = [sheet.x.inverse(x), sheet.y.inverse(y)];
        return Number.isInteger(column) || Number.isInteger(row) ? "" : `${Math.floor(column)},${Math.floor(row)}`;
      };
      for (let y = -4; y < size - 2; y++) {
        for (let x = -3; x < size - 1; x++) {
          for (const offsetY of [0.04, 0.5, 0.96]) {
            for (const offsetX of [0.04, 0.5, 0.96]) {
              const pointX = sheet.x.start(x) + offsetX;
              const pointY = sheet.y.start(y) + offsetY;
              let expected = true;
              for (const cornerY of [pointY - REGION_INSET, pointY + REGION_INSET]) {
                for (const cornerX of [pointX - REGION_INSET, pointX + REGION_INSET]) {
                  expected &&= members.has(cellAt(cornerX, cornerY));
                }
              }
              if (encloses(shapes, pointX, pointY) !== expected) {
                throw new Error(`Round ${round}: wrong at ${pointX},${pointY} for ${[...members].join(" ")}`);
              }
            }
          }
        }
      }
    }
  });

  it("outlines the largest grid as one box", () => {
    const cells: string[] = [];
    for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) cells.push(`${x},${y}`);
    expect(regionPath(cells, 10, 0)).toBe("M1.5 1.5H999.5V999.5H1.5Z");
  });
});

describe("frozen data", () => {
  it("is read without being changed", () => {
    const layout: Layout = Object.freeze({
      gap: 0.2,
      added: Object.freeze(["-1,0", "2,2"]) as string[],
      removed: Object.freeze(["0,0"]) as string[],
    });
    const cells = Object.freeze(["1,0", "1,1"]);
    for (let round = 0; round < 2; round++) {
      expect(hasCell(0, 0, 2, 2, layout)).toBe(false);
      expect(hasCell(-1, 0, 2, 2, layout)).toBe(true);
      expect(gridBounds(2, 2, layout)).toEqual({ x: -1, y: 0, width: 4, height: 3 });
      expect(gridPath(2, 2, layout, 10).match(/z/g)).toHaveLength(5);
      expect(gridPath(2, 2, Object.freeze({ ...layout, gap: 0 }), 10)).toContain("M-10 0.5H1");
      expect(regionPath(cells, 100, layout.gap)).toBe("M118.5 18.5H182.5V182.5H118.5Z");
    }
    expect(layout).toEqual({ gap: 0.2, added: ["-1,0", "2,2"], removed: ["0,0"] });
    expect(cells).toEqual(["1,0", "1,1"]);
  });
});
