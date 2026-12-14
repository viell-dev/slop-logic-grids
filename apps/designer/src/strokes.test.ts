import { describe, expect, it } from "vitest";
import type { Point } from "./canvasView";
import type { Border, Paint } from "./document";
import { createStroke, targetKey } from "./strokes";

const COLS = 5;
const ROWS = 4;
const blue: Border = { color: "blue", width: 0.1 };
const red: Border = { color: "red", width: 0.25 };

function paintOf(fills: Record<string, string> = {}, borders: Record<string, Border> = {}): Paint {
  return { fills, borders };
}

/** Runs one stroke through the points, the first being the press. */
function drag(paint: Paint, tool: "fill" | "border", style: Border | null, points: [number, number][]): void {
  const stroke = createStroke(paint, COLS, ROWS, tool, style);
  for (const [x, y] of points) stroke.move({ x, y });
}

const at = (x: number, y: number): Point => ({ x, y });

describe("targetKey", () => {
  it("names the cell under the point for a fill", () => {
    expect(targetKey(at(2.3, 1.9), COLS, ROWS, "fill")).toBe("2,1");
    expect(targetKey(at(0, 0), COLS, ROWS, "fill")).toBe("0,0");
    expect(targetKey(at(COLS, ROWS), COLS, ROWS, "fill")).toBe("4,3");
  });

  it("misses a fill outside the grid", () => {
    expect(targetKey(at(-0.01, 1), COLS, ROWS, "fill")).toBeNull();
    expect(targetKey(at(1, ROWS + 0.01), COLS, ROWS, "fill")).toBeNull();
    expect(targetKey(at(Number.NaN, 1), COLS, ROWS, "fill")).toBeNull();
    expect(targetKey(at(0.5, 0.5), 0, ROWS, "fill")).toBeNull();
  });

  it("names the nearest edge of the cell for a border", () => {
    expect(targetKey(at(2.5, 1.1), COLS, ROWS, "border")).toBe("h,2,1");
    expect(targetKey(at(2.5, 1.9), COLS, ROWS, "border")).toBe("h,2,2");
    expect(targetKey(at(2.1, 1.5), COLS, ROWS, "border")).toBe("v,2,1");
    expect(targetKey(at(2.9, 1.5), COLS, ROWS, "border")).toBe("v,3,1");
  });

  it("reaches the perimeter from on it and from just outside", () => {
    expect(targetKey(at(0, 1.5), COLS, ROWS, "border")).toBe("v,0,1");
    expect(targetKey(at(COLS, 1.5), COLS, ROWS, "border")).toBe("v,5,1");
    expect(targetKey(at(2.5, ROWS), COLS, ROWS, "border")).toBe("h,2,4");
    expect(targetKey(at(2.5, -0.4), COLS, ROWS, "border")).toBe("h,2,0");
    expect(targetKey(at(COLS + 0.4, 1.5), COLS, ROWS, "border")).toBe("v,5,1");
    expect(targetKey(at(2.5, -0.6), COLS, ROWS, "border")).toBeNull();
  });

  it("settles equally near edges on the horizontal, then the upper or left", () => {
    expect(targetKey(at(2.5, 1.5), COLS, ROWS, "border")).toBe("h,2,1");
    expect(targetKey(at(2.25, 1.25), COLS, ROWS, "border")).toBe("h,2,1");
    expect(targetKey(at(2.75, 1.75), COLS, ROWS, "border")).toBe("h,2,2");
    expect(targetKey(at(2, 1), COLS, ROWS, "border")).toBe("h,2,1");
    expect(targetKey(at(2.25, 1.5), COLS, ROWS, "border")).toBe("v,2,1");
  });
});

describe("fill strokes", () => {
  it("fills the pressed cell, matching the hover target", () => {
    const paint = paintOf();
    drag(paint, "fill", blue, [[2.3, 1.9]]);
    expect(paint.fills).toEqual({ [targetKey(at(2.3, 1.9), COLS, ROWS, "fill") ?? ""]: "blue" });
    expect(paint.borders).toEqual({});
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

  it("restores earlier colours in reverse order when a drag is taken back", () => {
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

  it("erases fills with a null style and brings them back in reverse", () => {
    const paint = paintOf({ "0,0": "red", "1,0": "green" }, { "h,0,0": red });
    const stroke = createStroke(paint, COLS, ROWS, "fill", null);
    stroke.move(at(0.5, 0.5));
    stroke.move(at(2.5, 0.5));
    expect(paint.fills).toEqual({});
    expect(paint.borders).toEqual({ "h,0,0": red });
    stroke.move(at(0.5, 0.5));
    expect(paint.fills).toEqual({ "1,0": "green" });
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
});

describe("border strokes", () => {
  it("marks only the pressed edge, matching the hover target, with its own copy of the style", () => {
    const paint = paintOf({ "2,1": "red" });
    drag(paint, "border", blue, [[2.5, 1.1]]);
    expect(paint.borders).toEqual({ [targetKey(at(2.5, 1.1), COLS, ROWS, "border") ?? ""]: blue });
    expect(paint.borders["h,2,1"]).not.toBe(blue);
    expect(paint.fills).toEqual({ "2,1": "red" });
  });

  it("keeps the pressed edge and extends from either end", () => {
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

  it("restores earlier colours and weights in reverse order when a sweep is taken back", () => {
    const paint = paintOf({}, { "h,1,1": red });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(0.4, 1));
    stroke.move(at(3, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue, "h,2,1": blue });
    stroke.move(at(2, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": blue });
    stroke.move(at(0, 1));
    expect(paint.borders).toEqual({ "h,0,1": blue, "h,1,1": red });
    expect(paint.borders["h,1,1"]).toBe(red);
  });

  it("erases borders with a null style and leaves fills alone", () => {
    const paint = paintOf({ "0,1": "green" }, { "h,0,1": red, "h,1,1": blue, "v,2,1": blue });
    const stroke = createStroke(paint, COLS, ROWS, "border", null);
    stroke.move(at(0.4, 1));
    stroke.move(at(2, 1));
    expect(paint.borders).toEqual({ "v,2,1": blue });
    expect(paint.fills).toEqual({ "0,1": "green" });
    stroke.move(at(1, 1));
    expect(paint.borders).toEqual({ "h,1,1": blue, "v,2,1": blue });
  });

  it("treats travelling its own earlier edge again as a new mark, not a step back", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    // Round a cell and on along the pressed edge a second time.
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
    stroke.move(at(1, 2));
    expect(Object.keys(paint.borders).sort()).toEqual(["h,1,1", "h,1,2", "v,2,1"]);
  });

  it("still marks the hover target for a click on a lattice point", () => {
    const paint = paintOf();
    drag(paint, "border", blue, [[2, 2]]);
    expect(paint.borders).toEqual({ [targetKey(at(2, 2), COLS, ROWS, "border") ?? ""]: blue });
  });

  it("lets the first direction from a lattice point choose the edge, leaving no spur", () => {
    const ways: [[number, number], string][] = [
      [[3, 2], "h,2,2"],
      [[1, 2], "h,1,2"],
      [[2, 3], "v,2,2"],
      [[2, 1], "v,2,1"],
    ];
    for (const [to, key] of ways) {
      const paint = paintOf({}, { "h,2,2": red });
      drag(paint, "border", blue, [[2, 2], to]);
      // The placeholder edge gets its earlier mark back unless it is the edge travelled.
      expect(paint.borders).toEqual({ "h,2,2": red, [key]: blue });
    }
  });

  it("draws only the perimeter side when swept from a grid corner", () => {
    const paint = paintOf();
    const stroke = createStroke(paint, 9, 9, "border", blue);
    stroke.move(at(0, 0));
    stroke.move(at(0, 9));
    expect(Object.keys(paint.borders).sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((y) => `v,0,${y}`));
  });

  it("restores the original marks when retraced to the lattice point it started from", () => {
    const paint = paintOf({}, { "h,2,2": red, "v,2,3": red });
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
    stroke.move(at(2, 2));
    stroke.move(at(2, 4));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,2": blue, "v,2,3": blue });
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,3": red });
    expect(paint.borders["h,2,2"]).toBe(red);
    // The stroke is free to leave again another way.
    stroke.move(at(1, 2));
    expect(paint.borders).toEqual({ "h,1,2": blue, "h,2,2": red, "v,2,3": red });
  });

  it("erases only the edges travelled from a lattice point and restores them when retraced", () => {
    const paint = paintOf({}, { "h,2,2": red, "v,2,2": blue, "v,2,1": blue });
    const stroke = createStroke(paint, COLS, ROWS, "border", null);
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "v,2,2": blue, "v,2,1": blue });
    stroke.move(at(2, 3));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,1": blue });
    stroke.move(at(2, 2));
    expect(paint.borders).toEqual({ "h,2,2": red, "v,2,2": blue, "v,2,1": blue });
  });

  it("treats a press a little off a lattice point as on it, and one further along an edge as that edge", () => {
    const near = paintOf();
    drag(near, "border", blue, [
      [2.15, 1.9],
      [2.1, 3],
    ]);
    expect(Object.keys(near.borders)).toEqual(["v,2,2"]);
    const along = paintOf();
    drag(along, "border", blue, [
      [2.3, 2],
      [2, 3],
    ]);
    expect(Object.keys(along.borders).sort()).toEqual(["h,2,2", "v,2,2"]);
  });
});
