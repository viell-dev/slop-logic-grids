import { describe, expect, it } from "vitest";
import type { Point } from "./canvasView";
import type { Border, Drawing, Layout, Paint } from "./document";
import { createStroke, fillTarget } from "./strokes";

const COLS = 5;
const ROWS = 4;
const blue: Border = { color: "blue", width: 0.1 };
const red: Border = { color: "red", width: 0.25 };
/** A clue column on the left and a clue row above, with no cell in the corner between them. */
const margins: Layout = {
  gap: 0,
  added: ["-1,0", "-1,1", "-1,2", "-1,3", "0,-1", "1,-1", "2,-1", "3,-1", "4,-1"],
  removed: [],
};
/** Two holes side by side in the second row. */
const holes: Layout = { gap: 0, added: [], removed: ["2,1", "3,1"] };

function paintOf(fills: Record<string, string> = {}, borders: Record<string, Border> = {}): Paint {
  return { fills, borders };
}

/** Runs one stroke through the points, the first being the press. */
function drag(
  paint: Paint,
  tool: "fill" | "border",
  style: Border,
  points: [number, number][],
  layout?: Layout,
  sheet?: boolean,
): void {
  const stroke = createStroke(paint, COLS, ROWS, tool, style, layout, sheet);
  for (const [x, y] of points) stroke.move({ x, y });
}

const at = (x: number, y: number): Point => ({ x, y });

describe("connected border gestures", () => {
  function sheet(diagonals: Drawing["diagonals"] = {}) {
    return { ...paintOf(), diagonals };
  }

  it("can mix ordinary edges and both slopes, even on an imprecise fast stroke", () => {
    const paint = sheet();
    const pen = createStroke(paint, COLS, ROWS, "border", blue, undefined, true);
    pen.move(at(1.05, 0.1));
    pen.move(at(1.12, 0.19));
    expect(pen.traced).toBe(false);
    pen.move(at(2.03, 0.04));
    pen.move(at(4.01, 2.08), true);
    pen.move(at(5.1, 0.93), true);
    pen.move(at(5.04, 3));
    expect(pen.traced).toBe(true);
    expect(paint.borders).toEqual({ "h,1,0": blue, "v,5,1": blue, "v,5,2": blue });
    expect(paint.diagonals).toEqual({
      "2,0": { ...blue, direction: "\\" },
      "3,1": { ...blue, direction: "\\" },
      "4,1": { ...blue, direction: "/" },
    });
  });

  it("follows a parallel diagonal from a slightly missed intersection in both trace modes", () => {
    for (const splitOnly of [false, true]) {
      for (const offset of [-0.28, -0.2, 0.15, 0.2, 0.28]) {
        const paint = sheet();
        const pen = createStroke(paint, COLS, ROWS, "border", blue, undefined, true, splitOnly);
        const start = at(1 + offset, 1 - offset);
        pen.move(start);
        pen.move(at(4 + offset, 4 - offset), !splitOnly);
        expect(Object.keys(paint.diagonals)).toEqual(["1,1", "2,2", "3,3"]);
        expect(paint.borders).toEqual({});
        pen.move(start);
        expect(paint).toEqual(sheet());
      }
    }
  });

  it("resolves a slightly short straight step on release while Shift is held", () => {
    const paint = sheet();
    const pen = createStroke(paint, COLS, ROWS, "border", blue);
    pen.move(at(1, 1));
    pen.move(at(1.74, 1.24), true);
    pen.finish?.();
    expect(paint.borders).toEqual({ "h,1,1": blue });
    expect(paint.diagonals).toEqual({});
  });

  it("allows releasing Shift to retrace and keeps a fully reversed drag distinct from a click", () => {
    const paint = sheet();
    const pen = createStroke(paint, COLS, ROWS, "border", blue);
    pen.move(at(0, 0));
    pen.move(at(3, 3), true);
    pen.move(at(0, 0));
    expect(paint).toEqual(sheet());
    expect(pen.traced).toBe(true);
  });

  it("replaces another slope and ignores width when starting the eraser", () => {
    const paint = sheet({ "0,0": { ...blue, direction: "/" } });
    const draw = createStroke(paint, COLS, ROWS, "border", blue);
    draw.move(at(0, 0));
    draw.move(at(1, 1), true);
    draw.move(at(2, 1));
    expect(paint.diagonals).toEqual({ "0,0": { ...blue, direction: "\\" } });
    expect(paint.borders).toEqual({ "h,1,1": blue });
    const clear = createStroke(paint, COLS, ROWS, "border", { color: "BLUE", width: 0.2 });
    clear.move(at(0, 0));
    clear.move(at(1, 1), true);
    clear.move(at(2, 1));
    expect(paint).toEqual(sheet());
  });

  it("a split-only stroke skips holes and straight steps, and draws outside cells", () => {
    const paint = sheet();
    const pen = createStroke(paint, COLS, ROWS, "border", blue, holes, true, true);
    pen.move(at(1, 0));
    pen.move(at(4, 3));
    pen.move(at(5, 3));
    pen.move(at(6, 2));
    expect(paint.borders).toEqual({});
    expect(paint.diagonals).toEqual({
      "1,0": { ...blue, direction: "\\" },
      "3,2": { ...blue, direction: "\\" },
      "5,2": { ...blue, direction: "/" },
    });
  });

  it("notches replace straight edges and the opposite direction in the same colour", () => {
    const positive = { ...blue, notch: "positive" } as const;
    for (const before of [blue, { ...blue, notch: "negative" } as const]) {
      const paint = paintOf({}, { "v,1,1": before });
      drag(paint, "border", positive, [[1, 1], [1, 3]]);
      expect(paint.borders).toEqual({ "v,1,1": positive, "v,1,2": positive });
      drag(paint, "border", positive, [[1, 3], [1, 1]]);
      expect(paint.borders).toEqual({});
    }
  });
});

describe("fillTarget", () => {
  it("finds the cell under the point, including the perimeter", () => {
    expect(fillTarget(at(2.3, 1.9), COLS, ROWS)).toEqual(at(2, 1));
    expect(fillTarget(at(0, 0), COLS, ROWS)).toEqual(at(0, 0));
    expect(fillTarget(at(COLS, ROWS), COLS, ROWS)).toEqual(at(4, 3));
  });

  it("misses a fill outside the grid", () => {
    expect(fillTarget(at(-0.01, 1), COLS, ROWS)).toBeNull();
    expect(fillTarget(at(1, ROWS + 0.01), COLS, ROWS)).toBeNull();
    expect(fillTarget(at(Number.NaN, 1), COLS, ROWS)).toBeNull();
    expect(fillTarget(at(0.5, 0.5), 0, ROWS)).toBeNull();
  });

  it("finds cells added outside the base rectangle, but not the corner the layout leaves out", () => {
    expect(fillTarget(at(-0.5, 1.5), COLS, ROWS, margins)).toEqual(at(-1, 1));
    expect(fillTarget(at(2.5, -0.5), COLS, ROWS, margins)).toEqual(at(2, -1));
    expect(fillTarget(at(-1, 3.5), COLS, ROWS, margins)).toEqual(at(-1, 3));
    expect(fillTarget(at(2.3, 1.9), COLS, ROWS, margins)).toEqual(at(2, 1));
    expect(fillTarget(at(COLS, ROWS), COLS, ROWS, margins)).toEqual(at(4, 3));
    expect(fillTarget(at(-0.5, -0.5), COLS, ROWS, margins)).toBeNull();
    expect(fillTarget(at(-1.01, 1.5), COLS, ROWS, margins)).toBeNull();
    // Without the layout the same points lie off the grid.
    expect(fillTarget(at(-0.5, 1.5), COLS, ROWS)).toBeNull();
    expect(fillTarget(at(2.5, -0.5), COLS, ROWS)).toBeNull();
  });

  it("misses a hole, and gives the lines round it to the cells beside it", () => {
    expect(fillTarget(at(2.5, 1.5), COLS, ROWS, holes)).toBeNull();
    expect(fillTarget(at(3.5, 1.5), COLS, ROWS, holes)).toBeNull();
    expect(fillTarget(at(3, 1.5), COLS, ROWS, holes)).toBeNull();
    expect(fillTarget(at(2, 1.5), COLS, ROWS, holes)).toEqual(at(1, 1));
    expect(fillTarget(at(4, 1.5), COLS, ROWS, holes)).toEqual(at(4, 1));
    expect(fillTarget(at(2.5, 1), COLS, ROWS, holes)).toEqual(at(2, 0));
    expect(fillTarget(at(2.5, 2), COLS, ROWS, holes)).toEqual(at(2, 2));
    expect(fillTarget(at(1.5, 1.5), COLS, ROWS, holes)).toEqual(at(1, 1));
  });
});

describe("fill strokes", () => {
  it("fills the pressed cell, matching the hover target", () => {
    const paint = paintOf();
    drag(paint, "fill", blue, [[2.3, 1.9]]);
    expect(paint.fills).toEqual({ "2,1": "blue" });
    expect(paint.borders).toEqual({});
  });

  it("toggles the pressed cell on a click when it holds the style's colour, and paints over any other", () => {
    const paint = paintOf({ "1,0": "red", "2,0": "blue" }, { "h,0,0": red });
    drag(paint, "fill", blue, [[0.5, 0.5]]);
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "red", "2,0": "blue" });
    drag(paint, "fill", blue, [[0.5, 0.5]]);
    drag(paint, "fill", blue, [[1.5, 0.5]]);
    drag(paint, "fill", blue, [[2.5, 0.5]]);
    // The red cell was painted over, not emptied; a second click on it now finds the style's colour.
    expect(paint.fills).toEqual({ "1,0": "blue" });
    drag(paint, "fill", blue, [[1.5, 0.5]]);
    expect(paint.fills).toEqual({});
    expect(paint.borders).toEqual({ "h,0,0": red });
  });

  it("compares the pressed cell's colour whatever its letter case", () => {
    const upper = paintOf({ "0,0": "#AABBCC", "1,0": "#aabbcc" });
    drag(upper, "fill", { color: "#aabbcc", width: 0.1 }, [
      [0.5, 0.5],
      [1.5, 0.5],
    ]);
    expect(upper.fills).toEqual({});
    const lower = paintOf({ "0,0": "#aabbcc" });
    drag(lower, "fill", { color: "#AaBbCc", width: 0.1 }, [[0.5, 0.5]]);
    expect(lower.fills).toEqual({});
    const other = paintOf({ "0,0": "#aabbcd" });
    drag(other, "fill", { color: "#AABBCC", width: 0.1 }, [[0.5, 0.5]]);
    expect(other.fills).toEqual({ "0,0": "#AABBCC" });
  });

  it("fills every cell crossed by one fast movement", () => {
    const paint = paintOf();
    drag(paint, "fill", blue, [
      [0.5, 0.5],
      [4.5, 0.5],
    ]);
    expect(Object.keys(paint.fills).sort()).toEqual(["0,0", "1,0", "2,0", "3,0", "4,0"]);
  });

  it("leaves A and B filled after A B C B", () => {
    const paint = paintOf();
    drag(paint, "fill", blue, [
      [0.5, 0.5],
      [1.5, 0.5],
      [2.5, 0.5],
      [1.5, 0.5],
    ]);
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue" });
  });

  it("paints over the colours a drag from an empty cell crosses, restoring them in reverse when taken back", () => {
    const paint = paintOf({ "1,0": "red", "3,0": "green" });
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue);
    stroke.move(at(0.5, 0.5));
    stroke.move(at(4.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue", "2,0": "blue", "3,0": "blue", "4,0": "blue" });
    stroke.move(at(2.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue", "2,0": "blue", "3,0": "green" });
    stroke.move(at(0.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "red", "3,0": "green" });
    stroke.move(at(1.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue", "3,0": "green" });
  });

  it("paints for the whole drag from a cell of another colour, over cells of the style's colour too", () => {
    const paint = paintOf({ "0,0": "red", "1,0": "blue", "3,0": "green" });
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue);
    stroke.move(at(0.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue", "3,0": "green" });
    stroke.move(at(4.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue", "2,0": "blue", "3,0": "blue", "4,0": "blue" });
    // Taking the drag back restores what it painted over, and the pressed cell stays painted.
    stroke.move(at(0.5, 0.5));
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "blue", "3,0": "green" });
  });

  it("erases every cell a drag from a cell of its colour touches and never refills, even when taken back", () => {
    const paint = paintOf({ "0,0": "blue", "1,0": "green", "3,0": "blue", "1,1": "red" }, { "h,0,0": red });
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue);
    stroke.move(at(0.5, 0.5));
    expect(paint.fills).toEqual({ "1,0": "green", "3,0": "blue", "1,1": "red" });
    stroke.move(at(4.5, 0.5));
    // The empty cells on the way stay empty: the drag never paints.
    expect(paint.fills).toEqual({ "1,1": "red" });
    stroke.move(at(0.5, 0.5));
    expect(paint.fills).toEqual({ "1,1": "red" });
    stroke.move(at(1.5, 0.5));
    stroke.move(at(1.5, 1.5));
    stroke.move(at(1.5, 0.5));
    expect(paint.fills).toEqual({});
    expect(paint.borders).toEqual({ "h,0,0": red });
  });

  it("treats crossing its own earlier cell as a new mark, not a step back", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue);
    // Round a block and back into the starting cell from the other side.
    for (const [x, y] of [
      [0.5, 0.5],
      [1.5, 0.5],
      [1.5, 1.5],
      [0.5, 1.5],
      [0.5, 0.5],
    ] as const) {
      stroke.move(at(x, y));
    }
    expect(Object.keys(paint.fills).sort()).toEqual(["0,0", "0,1", "1,0", "1,1"]);
    // Stepping back off the crossing keeps the first visit's mark.
    stroke.move(at(0.5, 1.5));
    expect(Object.keys(paint.fills).sort()).toEqual(["0,0", "0,1", "1,0", "1,1"]);
    stroke.move(at(1.5, 1.5));
    expect(Object.keys(paint.fills).sort()).toEqual(["0,0", "1,0", "1,1"]);
  });

  it("does not fill a neighbour whose corner a diagonal drag brushes", () => {
    const through = paintOf();
    drag(through, "fill", blue, [
      [0.5, 0.5],
      [1.5, 1.5],
    ]);
    expect(Object.keys(through.fills).sort()).toEqual(["0,0", "1,1"]);
    const clipped = paintOf();
    drag(clipped, "fill", blue, [
      [0.5, 0.4],
      [1.5, 1.4],
    ]);
    expect(Object.keys(clipped.fills).sort()).toEqual(["0,0", "1,1"]);
  });

  it("waits for the pointer to be a little way inside the next cell", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue);
    stroke.move(at(0.5, 0.5));
    stroke.move(at(1.1, 0.5));
    expect(Object.keys(paint.fills)).toEqual(["0,0"]);
    stroke.move(at(1.3, 0.5));
    expect(Object.keys(paint.fills).sort()).toEqual(["0,0", "1,0"]);
  });

  it("starts only once the pointer is on the grid and then follows it along the perimeter", () => {
    const paint = paintOf();
    drag(paint, "fill", blue, [
      [-2, 0.5],
      [0.5, 3.5],
      [9, 3.5],
      [9, -3],
    ]);
    expect(Object.keys(paint.fills).sort()).toEqual(["0,3", "1,3", "2,3", "3,3", "4,0", "4,1", "4,2", "4,3"]);
  });

  it("fills added cells at negative coordinates, on from a margin into the base rectangle", () => {
    const paint = paintOf();
    drag(
      paint,
      "fill",
      blue,
      [
        [-0.5, 1.5],
        [2.5, 1.5],
      ],
      margins,
    );
    expect(paint.fills).toEqual({ "-1,1": "blue", "0,1": "blue", "1,1": "blue", "2,1": "blue" });
    // The margin toggles like any other cell.
    drag(paint, "fill", blue, [[-0.5, 1.5]], margins);
    expect(paint.fills).toEqual({ "0,1": "blue", "1,1": "blue", "2,1": "blue" });
  });

  it("follows the bounds of a shaped grid when the pointer leaves them, passing over the missing corner", () => {
    const paint = paintOf();
    drag(
      paint,
      "fill",
      blue,
      [
        [0.5, 3.5],
        [-5, 3.5],
        [-5, -5],
        [2.5, -5],
      ],
      margins,
    );
    expect(Object.keys(paint.fills).sort()).toEqual(["-1,0", "-1,1", "-1,2", "-1,3", "0,-1", "0,3", "1,-1", "2,-1"]);
  });

  it("skips holes and carries on beyond them, taking cells back across the gap", () => {
    const paint = paintOf({ "4,1": "red" });
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue, holes);
    stroke.move(at(0.5, 1.5));
    stroke.move(at(4.5, 1.5));
    expect(paint.fills).toEqual({ "0,1": "blue", "1,1": "blue", "4,1": "blue" });
    stroke.move(at(1.5, 1.5));
    expect(paint.fills).toEqual({ "0,1": "blue", "1,1": "blue", "4,1": "red" });
    // Dipping into the hole and back is not a step back.
    stroke.move(at(2.5, 1.5));
    stroke.move(at(1.5, 1.5));
    expect(paint.fills).toEqual({ "0,1": "blue", "1,1": "blue", "4,1": "red" });
    stroke.move(at(0.5, 1.5));
    expect(paint.fills).toEqual({ "0,1": "blue", "4,1": "red" });
  });

  it("takes its mode from the first cell it reaches, not from a hole, and leaves holes untouched", () => {
    // A fill left where the layout now has a hole is not the stroke's to change.
    const paint = paintOf({ "0,1": "green", "2,1": "red", "4,1": "blue", "4,2": "red" });
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue, holes);
    stroke.move(at(2.5, 1.5));
    stroke.move(at(3.5, 1.5));
    expect(paint.fills).toEqual({ "0,1": "green", "2,1": "red", "4,1": "blue", "4,2": "red" });
    stroke.move(at(4.5, 1.5));
    expect(paint.fills).toEqual({ "0,1": "green", "2,1": "red", "4,2": "red" });
    stroke.move(at(0.5, 1.5));
    expect(paint.fills).toEqual({ "2,1": "red", "4,2": "red" });

    const painted = paintOf({ "2,1": "blue" });
    drag(
      painted,
      "fill",
      blue,
      [
        [2.5, 1.5],
        [2.5, 2.5],
        [2.5, 1.5],
        [2.5, 0.5],
      ],
      holes,
    );
    expect(painted.fills).toEqual({ "2,0": "blue", "2,1": "blue", "2,2": "blue" });
  });
});

describe("border strokes", () => {
  it("marks nothing on a press or click, on an edge or on a lattice point", () => {
    for (const press of [
      [2.5, 1.1],
      [1.5, 2],
      [2, 2],
      [0, 0],
      [2.5, -0.4],
    ] as [number, number][]) {
      const empty = paintOf({ "2,1": "red" });
      drag(empty, "border", blue, [press]);
      expect(empty).toEqual({ fills: { "2,1": "red" }, borders: {} });
      const drawn = paintOf({}, { "h,2,1": red, "h,1,2": red, "h,2,2": red, "h,0,0": red, "h,2,0": red });
      drag(drawn, "border", blue, [press]);
      expect(drawn.borders).toEqual({ "h,2,1": red, "h,1,2": red, "h,2,2": red, "h,0,0": red, "h,2,0": red });
    }
  });

  it("marks nothing while the pointer only jitters around the press", () => {
    const jitters: [number, number][][] = [
      // Halfway along an edge.
      [
        [1.5, 2],
        [1.6, 2.05],
        [1.4, 1.95],
        [1.7, 2],
        [1.3, 2],
      ],
      // On a lattice point.
      [
        [2, 2],
        [2.2, 2.1],
        [1.8, 1.9],
        [2, 2.2],
      ],
    ];
    for (const points of jitters) {
      const empty = paintOf();
      drag(empty, "border", blue, points);
      expect(empty.borders).toEqual({});
      const drawn = paintOf({}, { "h,1,2": red, "h,2,2": red, "v,2,2": red });
      drag(drawn, "border", blue, points);
      expect(drawn.borders).toEqual({ "h,1,2": red, "h,2,2": red, "v,2,2": red });
    }
  });

  it("starts tracing only once the pointer has left the press", () => {
    const paint = paintOf({ "1,1": "red" });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(1.5, 2));
    stroke.move(at(1.7, 2));
    expect(paint.borders).toEqual({});
    stroke.move(at(1.76, 2));
    expect(paint.borders).toEqual({ "h,1,2": blue });
    // The border is the stroke's own copy of the style, and the fill layer is left alone.
    expect(paint.borders["h,1,2"]).not.toBe(blue);
    expect(paint.fills).toEqual({ "1,1": "red" });
  });

  it("traces a natural stroke from one lattice point to another, leaving no spur at either end", () => {
    const exact = paintOf();
    drag(exact, "border", blue, [
      [1, 2],
      [3, 2],
    ]);
    expect(Object.keys(exact.borders).sort()).toEqual(["h,1,2", "h,2,2"]);
    const loose = paintOf();
    drag(loose, "border", blue, [
      [0.8, 2.1],
      [3.2, 1.9],
    ]);
    expect(Object.keys(loose.borders).sort()).toEqual(["h,1,2", "h,2,2"]);
    const upright = paintOf();
    drag(upright, "border", blue, [
      [2, 1.1],
      [2.1, 2.9],
    ]);
    expect(Object.keys(upright.borders).sort()).toEqual(["v,2,1", "v,2,2"]);
  });

  it("traces the edge a press is halfway along when dragged along it either way", () => {
    const ways: [[number, number], [number, number], string][] = [
      [[1.5, 2], [2, 2], "h,1,2"],
      [[1.5, 2], [1, 2], "h,1,2"],
      [[3, 1.5], [3, 2], "v,3,1"],
      [[3, 1.5], [3, 1], "v,3,1"],
      [[1.4, 2.1], [2, 2], "h,1,2"],
      [[1.6, 1.9], [1, 2], "h,1,2"],
    ];
    for (const [from, to, key] of ways) {
      const paint = paintOf();
      drag(paint, "border", blue, [from, to]);
      expect(paint.borders).toEqual({ [key]: blue });
    }
    // The same in the small movements of a slow drag.
    const slow = paintOf();
    const stroke = createStroke(slow, COLS, ROWS, "border", blue);
    for (let step = 0; step <= 10; step++) stroke.move(at(1.5 + step * 0.05, 2));
    expect(slow.borders).toEqual({ "h,1,2": blue });
  });

  it("keeps the edge pressed halfway along and extends past either end", () => {
    const right = paintOf();
    drag(right, "border", blue, [
      [1.4, 2],
      [3, 2],
    ]);
    expect(Object.keys(right.borders).sort()).toEqual(["h,1,2", "h,2,2"]);
    const left = paintOf();
    drag(left, "border", blue, [
      [1.6, 2],
      [0, 2],
    ]);
    expect(Object.keys(left.borders).sort()).toEqual(["h,0,2", "h,1,2"]);
  });

  it("starts from the nearer lattice point when pressed towards an end of an edge, leaving no spur", () => {
    const left = paintOf();
    drag(left, "border", blue, [
      [1.3, 2],
      [0, 2],
    ]);
    expect(Object.keys(left.borders)).toEqual(["h,0,2"]);
    const right = paintOf();
    drag(right, "border", blue, [
      [1.7, 2],
      [3, 2],
    ]);
    expect(Object.keys(right.borders)).toEqual(["h,2,2"]);
    const near = paintOf();
    drag(near, "border", blue, [
      [2.15, 1.9],
      [2.1, 3],
    ]);
    expect(Object.keys(near.borders)).toEqual(["v,2,2"]);
    const turned = paintOf();
    drag(turned, "border", blue, [
      [2.3, 2],
      [2, 3],
    ]);
    expect(Object.keys(turned.borders)).toEqual(["v,2,2"]);
  });

  it("carries a fast sweep round turns as connected edges", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [
      [0.4, 1],
      [2, 1],
      [2, 3],
      [4, 3],
    ]);
    expect(Object.keys(paint.borders).sort()).toEqual(["h,0,1", "h,1,1", "h,2,3", "h,3,3", "v,2,1", "v,2,2"]);
  });

  it("tolerates wobble beside the line being followed", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [
      [0.4, 1],
      [1, 1.3],
      [2, 0.7],
      [3, 1.2],
    ]);
    expect(Object.keys(paint.borders).sort()).toEqual(["h,0,1", "h,1,1", "h,2,1"]);
  });

  it("marks the two edges on the pointer's side when cutting diagonally across a cell", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [
      [1.1, 1],
      [2, 2],
    ]);
    expect(Object.keys(paint.borders).sort()).toEqual(["h,1,1", "v,2,1"]);
  });

  it("follows the perimeter when the pointer leaves the grid", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [
      [0, 0.4],
      [-3, 2],
      [-3, 9],
      [2, 9],
    ]);
    expect(Object.keys(paint.borders).sort()).toEqual(["h,0,4", "h,1,4", "v,0,0", "v,0,1", "v,0,2", "v,0,3"]);
  });

  it("traces the perimeter from a press just outside the grid", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [
      [-0.4, 0.5],
      [-0.4, 3],
    ]);
    expect(Object.keys(paint.borders).sort()).toEqual(["v,0,0", "v,0,1", "v,0,2"]);
    const missed = paintOf();
    drag(missed, "border", blue, [[-0.6, 0.5], [-0.6, 3]]);
    expect(missed.borders).toEqual({});
  });

  it("draws only the perimeter side when swept from a grid corner", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, 9, 9, "border", blue);
    stroke.move(at(0, 0));
    stroke.move(at(0, 9));
    expect(Object.keys(paint.borders).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((y) => `v,0,${y}`));
  });

  it("lets the first direction from a lattice point choose the edge, leaving no spur", () => {
    const ways: [[number, number], string][] = [
      [[3, 2], "h,2,2"],
      [[1, 2], "h,1,2"],
      [[2, 3], "v,2,2"],
      [[2, 1], "v,2,1"],
    ];
    for (const [to, key] of ways) {
      const paint = paintOf();
      drag(paint, "border", blue, [[2, 2], to]);
      expect(paint.borders).toEqual({ [key]: blue });
    }
    // A border on another edge at the lattice point is neither erased nor a reason to erase.
    const beside = paintOf({}, { "h,2,2": red });
    drag(beside, "border", blue, [
      [2, 2],
      [2, 3],
    ]);
    expect(beside.borders).toEqual({ "h,2,2": red, "v,2,2": blue });
    expect(beside.borders["h,2,2"]).toBe(red);
  });

  it("draws for the whole drag when the first edge traced has no border, replacing those it crosses", () => {
    const paint = paintOf({ "0,1": "green" }, { "h,1,1": red, "v,3,1": red });
    drag(paint, "border", blue, [
      [0, 1],
      [3, 1],
      [3, 2],
    ]);
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue, "h,2,1": blue, "v,3,1": blue });
    expect(paint.fills).toEqual({ "0,1": "green" });
  });

  it("draws for the whole drag when the first edge traced has a border of another colour", () => {
    const wide: Border = { color: "blue", width: 0.5 };
    const paint = paintOf({ "0,1": "green" }, { "h,0,1": red, "h,1,1": { ...blue }, "v,2,1": wide });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(0, 1));
    stroke.move(at(1, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue, "v,2,1": wide });
    // Borders of the style's colour further along are redrawn in the style, not erased.
    stroke.move(at(2, 1));
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue, "v,2,1": blue });
    expect(paint.fills).toEqual({ "0,1": "green" });
  });

  it("erases for the whole drag when the first edge traced has its colour, whatever the width or letter case", () => {
    for (const first of [{ ...blue }, { color: "blue", width: 0.5 }, { color: "BLUE", width: 0.25 }]) {
      const paint = paintOf({ "0,1": "green" }, { "h,0,1": first, "h,1,1": red, "v,2,2": blue, "v,3,1": red });
      const stroke = createStroke(paint, COLS, ROWS, "border", blue);
      stroke.move(at(0, 1));
      expect(Object.keys(paint.borders).sort()).toEqual(["h,0,1", "h,1,1", "v,2,2", "v,3,1"]);
      stroke.move(at(2, 1));
      expect(paint.borders).toEqual({ "v,2,2": blue, "v,3,1": red });
      // Round the turn, over an edge with no border, which stays without one.
      stroke.move(at(2, 3));
      expect(paint.borders).toEqual({ "v,3,1": red });
      expect(paint.fills).toEqual({ "0,1": "green" });
    }
  });

  it("erases the edge a press is halfway along when dragged along it either way", () => {
    for (const to of [
      [2, 2],
      [1, 2],
    ] as [number, number][]) {
      const paint = paintOf({}, { "h,1,2": red, "h,2,2": red });
      drag(paint, "border", { color: "red", width: 0.1 }, [[1.5, 2], to]);
      expect(paint.borders).toEqual({ "h,2,2": red });
    }
  });

  it("leaves retraced edges without a border, even ones that had a border before the stroke", () => {
    const paint = paintOf({}, { "h,1,1": red });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(0.4, 1));
    stroke.move(at(3, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue, "h,2,1": blue });
    stroke.move(at(2, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue });
    stroke.move(at(1, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue });
    // Tracing forward again redraws what was taken back.
    stroke.move(at(3, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue, "h,2,1": blue });
    stroke.move(at(0, 1));
    expect(paint.borders).toEqual({});
  });

  it("takes back part of a sweep within one fast movement", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [
      [0, 1],
      [4, 1],
      [2, 1],
    ]);
    expect(Object.keys(paint.borders).sort()).toEqual(["h,0,1", "h,1,1"]);
  });

  it("keeps erased edges erased when the drag is taken back", () => {
    const paint = paintOf({ "0,1": "green" }, { "h,0,1": red, "h,1,1": blue, "v,2,1": blue });
    // The first edge is red, so a red stroke erases, and it erases the blue borders after it too.
    const stroke = createStroke(paint, COLS, ROWS, "border", red);
    stroke.move(at(0.4, 1));
    stroke.move(at(2, 1));
    expect(paint.borders).toEqual({ "v,2,1": blue });
    expect(paint.fills).toEqual({ "0,1": "green" });
    stroke.move(at(0, 1));
    expect(paint.borders).toEqual({ "v,2,1": blue });
    // Forward again and on round the turn it still erases.
    stroke.move(at(2, 1));
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({});
  });

  it("can be retraced to the lattice point it started from and led another way, still drawing", () => {
    const paint = paintOf({}, { "h,2,2": red, "v,2,3": red, "h,1,2": red });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(2, 2));
    stroke.move(at(2, 4));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,2": blue, "v,2,3": blue, "h,1,2": red });
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "h,2,2": red, "h,1,2": red });
    expect(paint.borders["h,2,2"]).toBe(red);
    // The drag began by drawing, so it draws over the border it now meets first.
    stroke.move(at(1, 2));
    expect(paint.borders).toEqual({ "h,2,2": red, "h,1,2": blue });
  });

  it("erases only the edges travelled from a lattice point and keeps erasing when led another way", () => {
    const paint = paintOf({}, { "h,2,2": red, "v,2,2": blue, "v,2,1": blue });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,2": blue, "v,2,1": blue });
    stroke.move(at(2, 3));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,1": blue });
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,1": blue });
    // An edge with no border is not drawn on the way.
    stroke.move(at(1, 2));
    stroke.move(at(2, 2));
    stroke.move(at(2, 1));
    expect(paint.borders).toEqual({ "h,2,2": red });
  });

  it("erases on reversal even when the path has looped over an edge twice", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    // Round a cell and on along the first edge a second time.
    for (const [x, y] of [
      [1.4, 1],
      [2, 1],
      [2, 2],
      [1, 2],
      [1, 1],
      [2, 1],
    ] as const) {
      stroke.move(at(x, y));
    }
    expect(Object.keys(paint.borders).sort()).toEqual(["h,1,1", "h,1,2", "v,1,1", "v,2,1"]);
    stroke.move(at(1, 1));
    expect(Object.keys(paint.borders).sort()).toEqual(["h,1,2", "v,1,1", "v,2,1"]);
    stroke.move(at(1, 2));
    expect(Object.keys(paint.borders).sort()).toEqual(["h,1,2", "v,2,1"]);
    stroke.move(at(2, 2));
    stroke.move(at(2, 1));
    expect(paint.borders).toEqual({});
    stroke.move(at(1, 1));
    expect(paint.borders).toEqual({});
  });

  it("steps back round a corner when one movement cuts straight back across it", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(0, 1));
    stroke.move(at(2, 1));
    stroke.move(at(2, 2));
    expect(Object.keys(paint.borders).sort()).toEqual(["h,0,1", "h,1,1", "v,2,1"]);
    stroke.move(at(1, 1));
    expect(Object.keys(paint.borders)).toEqual(["h,0,1"]);
  });

  it("outlines added cells at negative coordinates, from a press just outside the grid's bounds", () => {
    const press: [number, number][] = [
      [-1.4, 0.5],
      [-1.4, 3],
    ];
    const paint = paintOf();
    drag(paint, "border", blue, press, margins);
    expect(Object.keys(paint.borders).sort()).toEqual(["v,-1,0", "v,-1,1", "v,-1,2"]);
    // Without the layout that press is out of reach of the grid.
    const missed = paintOf();
    drag(missed, "border", blue, press);
    expect(missed.borders).toEqual({});
  });

  it("draws the edges a missing corner shares with the cells beside it", () => {
    const paint = paintOf();
    drag(
      paint,
      "border",
      blue,
      [
        [-1, 0],
        [0, 0],
        [0, -1],
      ],
      margins,
    );
    expect(Object.keys(paint.borders).sort()).toEqual(["h,-1,0", "v,0,-1"]);
  });

  it("follows the bounds round a missing corner without marking the edges no cell lies beside", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, COLS, ROWS, "border", blue, margins);
    stroke.move(at(-1, 1));
    stroke.move(at(-5, -5));
    expect(Object.keys(paint.borders)).toEqual(["v,-1,0"]);
    stroke.move(at(1, -5));
    expect(Object.keys(paint.borders).sort()).toEqual(["h,0,-1", "v,-1,0"]);
    // Taking the drag back round the corner retraces it as one path.
    stroke.move(at(-5, -5));
    stroke.move(at(-1, 1));
    expect(paint.borders).toEqual({});
  });

  it("draws the edges round a hole but not the one between two holes, carrying on beyond the gap", () => {
    const through = paintOf();
    drag(
      through,
      "border",
      blue,
      [
        [3, 0],
        [3, 3],
      ],
      holes,
    );
    expect(Object.keys(through.borders).sort()).toEqual(["v,3,0", "v,3,2"]);
    const round = paintOf();
    drag(
      round,
      "border",
      blue,
      [
        [2, 1],
        [4, 1],
        [4, 2],
        [2, 2],
        [2, 1],
      ],
      holes,
    );
    expect(Object.keys(round.borders).sort()).toEqual(["h,2,1", "h,2,2", "h,3,1", "h,3,2", "v,2,1", "v,4,1"]);
  });

  it("retraces across a gap, leaving alone a border where no cell remains", () => {
    const paint = paintOf({}, { "v,3,1": red });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue, holes);
    stroke.move(at(3, 0));
    stroke.move(at(3, 3));
    expect(paint.borders).toEqual({ "v,3,0": blue, "v,3,1": red, "v,3,2": blue });
    expect(paint.borders["v,3,1"]).toBe(red);
    stroke.move(at(3, 2));
    expect(paint.borders).toEqual({ "v,3,0": blue, "v,3,1": red });
    stroke.move(at(3, 0));
    expect(paint.borders).toEqual({ "v,3,1": red });
    expect(paint.borders["v,3,1"]).toBe(red);
  });

  it("takes its mode from the first edge beside a cell, not from an edge in a gap", () => {
    const erased = paintOf({}, { "v,3,1": { ...blue }, "v,3,2": { color: "BLUE", width: 0.5 }, "v,3,3": red });
    const erasing = createStroke(erased, COLS, ROWS, "border", blue, holes);
    erasing.move(at(3, 1));
    erasing.move(at(3, 2));
    expect(erased.borders).toEqual({ "v,3,1": blue, "v,3,2": { color: "BLUE", width: 0.5 }, "v,3,3": red });
    erasing.move(at(3, 4));
    expect(erased.borders).toEqual({ "v,3,1": blue });

    // A border of the style's colour in the gap does not make the drag erase.
    const drawn = paintOf({}, { "v,3,1": { ...blue }, "v,3,3": red });
    drag(
      drawn,
      "border",
      blue,
      [
        [3, 1],
        [3, 4],
      ],
      holes,
    );
    expect(drawn.borders).toEqual({ "v,3,1": blue, "v,3,2": blue, "v,3,3": blue });
  });
});

describe("sheet mode", () => {
  /** A stroke over the sheet round a grid without a layout. */
  const onSheet = (paint: Paint, tool: "fill" | "border", points: [number, number][], layout?: Layout): void =>
    drag(paint, tool, blue, points, layout, true);

  it("finds any cell of the sheet but a hole in the base rectangle", () => {
    const target = (x: number, y: number, layout?: Layout): Point | null =>
      fillTarget(at(x, y), COLS, ROWS, layout, true);
    expect(target(2.3, 1.9)).toEqual(at(2, 1));
    expect(target(-3.5, 20.5)).toEqual(at(-4, 20));
    expect(target(COLS, ROWS)).toEqual(at(5, 4));
    expect(target(-0.5, -0.5, margins)).toEqual(at(-1, -1));
    expect(target(2.5, 1.5, holes)).toBeNull();
    expect(target(2, 1.5, holes)).toEqual(at(1, 1));
  });

  it("finds nothing past the sheet's limit", () => {
    const target = (x: number, y: number): Point | null => fillTarget(at(x, y), COLS, ROWS, undefined, true);
    expect(target(-1000, -1000)).toEqual(at(-1000, -1000));
    expect(target(1000, 1000)).toEqual(at(999, 999));
    expect(target(1000.01, 0.5)).toBeNull();
    expect(target(0.5, -1000.01)).toBeNull();
    expect(target(Number.NaN, 0.5)).toBeNull();
    expect(target(Number.POSITIVE_INFINITY, 0.5)).toBeNull();
  });

  it("does not read the added cells one by one to find the hovered cell", () => {
    let reads = 0;
    const added = new Proxy(["-1,0"], {
      get(list, key, receiver) {
        reads++;
        return Reflect.get(list, key, receiver) as unknown;
      },
    });
    const layout: Layout = { gap: 0, added, removed: [] };
    fillTarget(at(-5.5, 0.5), COLS, ROWS, layout, true);
    const first = reads;
    for (let x = 0; x < 100; x++) fillTarget(at(-5.5 - x, 0.5), COLS, ROWS, layout, true);
    expect(reads - first).toBeLessThanOrEqual(100);
  });

  it("fills from outside the grid into it, restoring fills when taken back", () => {
    const paint = paintOf({ "-2,1": "red" });
    const stroke = createStroke(paint, COLS, ROWS, "fill", blue, undefined, true);
    stroke.move(at(-2.5, 1.5));
    stroke.move(at(1.5, 1.5));
    expect(paint.fills).toEqual({ "-3,1": "blue", "-2,1": "blue", "-1,1": "blue", "0,1": "blue", "1,1": "blue" });
    stroke.move(at(-2.5, 1.5));
    expect(paint.fills).toEqual({ "-3,1": "blue", "-2,1": "red" });
  });

  it("erases outside the grid when started on the chosen colour", () => {
    const paint = paintOf({ "7,1": "BLUE", "8,1": "red" });
    onSheet(paint, "fill", [
      [7.5, 1.5],
      [9.5, 1.5],
    ]);
    expect(paint.fills).toEqual({});
  });

  it("passes over holes without filling them", () => {
    const paint = paintOf();
    onSheet(
      paint,
      "fill",
      [
        [1.5, 1.5],
        [5.5, 1.5],
      ],
      holes,
    );
    expect(Object.keys(paint.fills).sort()).toEqual(["1,1", "4,1", "5,1"]);
  });

  it("marks no border on a press or click outside the grid", () => {
    const paint = paintOf();
    onSheet(paint, "border", [
      [-4.5, 2],
      [-4.4, 2.1],
    ]);
    expect(paint.borders).toEqual({});
  });

  it("traces outside the grid, erases edges taken back and toggles on the chosen colour", () => {
    const paint = paintOf();
    const path: [number, number][] = [
      [7, 1],
      [9, 1],
      [9, 2],
    ];
    onSheet(paint, "border", path);
    expect(paint.borders).toEqual({ "h,7,1": blue, "h,8,1": blue, "v,9,1": blue });
    onSheet(paint, "border", path);
    expect(paint.borders).toEqual({});
    onSheet(paint, "border", [...path, [9, 1], [8, 1]]);
    expect(paint.borders).toEqual({ "h,7,1": blue });
  });

  it("follows the perimeter along it but can trace the first outside edge toward the grid", () => {
    const along = paintOf();
    onSheet(along, "border", [
      [-0.45, 1],
      [-0.45, 3],
    ]);
    expect(Object.keys(along.borders).sort()).toEqual(["v,0,1", "v,0,2"]);
    const into = paintOf();
    onSheet(into, "border", [
      [-0.45, 2],
      [1, 2],
    ]);
    expect(Object.keys(into.borders)).toEqual(["h,-1,2", "h,0,2"]);
    const out = paintOf();
    onSheet(out, "border", [
      [-0.45, 2],
      [-2, 2],
    ]);
    expect(Object.keys(out.borders).sort()).toEqual(["h,-1,2", "h,-2,2"]);
    const beyond = paintOf();
    onSheet(beyond, "border", [
      [-0.8, 2],
      [1, 2],
    ]);
    expect(Object.keys(beyond.borders).sort()).toEqual(["h,-1,2", "h,0,2"]);
  });

  it("draws the edges round a hole but not the one between two holes", () => {
    const paint = paintOf();
    onSheet(
      paint,
      "border",
      [
        [3, -1],
        [3, 3],
      ],
      holes,
    );
    expect(Object.keys(paint.borders).sort()).toEqual(["v,3,-1", "v,3,0", "v,3,2"]);
  });

  it("marks up to the sheet's limit and nothing along it while the pointer is beyond", () => {
    const fills = paintOf();
    onSheet(fills, "fill", [
      [997.5, 0.5],
      [900_000, 0.5],
      [900_000, 800_000],
      [0.5, 800_000],
    ]);
    expect(Object.keys(fills.fills)).toEqual(["997,0", "998,0", "999,0"]);
    const borders = paintOf();
    onSheet(borders, "border", [
      [-998, 1],
      [-5000, 1],
      [-5000, -900],
    ]);
    expect(Object.keys(borders.borders).sort()).toEqual(["h,-1000,1", "h,-999,1"]);
  });

  it("keeps to the line of a movement that ends far beyond the limit", () => {
    const paint = paintOf();
    // The slope is an eighth, so the pointer leaves the sheet before it reaches the next row.
    onSheet(paint, "fill", [
      [996.5, 0.1],
      [8996.5, 1000.1],
    ]);
    expect(Object.keys(paint.fills)).toEqual(["996,0", "997,0", "998,0", "999,0"]);
  });

  it("resumes where the pointer comes back, without joining the two places", () => {
    const borders = paintOf();
    onSheet(borders, "border", [
      [998, 1],
      [1500, 1],
      [1500, 6],
      [998, 6],
    ]);
    expect(Object.keys(borders.borders).sort()).toEqual(["h,998,1", "h,998,6", "h,999,1", "h,999,6"]);
    const back = paintOf();
    onSheet(back, "border", [
      [998, 1],
      [1500, 1],
      [998, 1],
    ]);
    expect(back.borders).toEqual({});
  });

  it("ignores a press past the limit and positions that are not finite", () => {
    const paint = paintOf();
    onSheet(paint, "border", [
      [1200, 1],
      [1205, 1],
    ]);
    onSheet(paint, "fill", [
      [1200.5, 1.5],
      [1205.5, 1.5],
    ]);
    expect(paint).toEqual(paintOf());
    onSheet(paint, "fill", [
      [-1.5, 0.5],
      [Number.POSITIVE_INFINITY, 0.5],
      [-2.5, 0.5],
    ]);
    expect(Object.keys(paint.fills).sort()).toEqual(["-2,0", "-3,0"]);
  });
});
