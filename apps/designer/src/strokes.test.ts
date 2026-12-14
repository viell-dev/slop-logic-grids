import { describe, expect, it } from "vitest";
import type { Point } from "./canvasView";
import type { Border, Paint } from "./document";
import { createStroke, fillTarget } from "./strokes";

const COLS = 5;
const ROWS = 4;
const blue: Border = { color: "blue", width: 0.1 };
const red: Border = { color: "red", width: 0.25 };

function paintOf(fills: Record<string, string> = {}, borders: Record<string, Border> = {}): Paint {
  return { fills, borders };
}

/** Runs one stroke through the points, the first being the press. */
function drag(paint: Paint, tool: "fill" | "border", style: Border, points: [number, number][]): void {
  const stroke = createStroke(paint, COLS, ROWS, tool, style);
  for (const [x, y] of points) stroke.move({ x, y });
}

const at = (x: number, y: number): Point => ({ x, y });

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
});

describe("fill strokes", () => {
  it("fills the pressed cell, matching the hover target", () => {
    const paint = paintOf();
    drag(paint, "fill", blue, [[2.3, 1.9]]);
    expect(paint.fills).toEqual({ "2,1": "blue" });
    expect(paint.borders).toEqual({});
  });

  it("toggles the pressed cell on a click, emptying a filled one whatever its colour", () => {
    const paint = paintOf({ "1,0": "red", "2,0": "blue" }, { "h,0,0": red });
    drag(paint, "fill", blue, [[0.5, 0.5]]);
    expect(paint.fills).toEqual({ "0,0": "blue", "1,0": "red", "2,0": "blue" });
    drag(paint, "fill", blue, [[0.5, 0.5]]);
    drag(paint, "fill", blue, [[1.5, 0.5]]);
    drag(paint, "fill", blue, [[2.5, 0.5]]);
    expect(paint.fills).toEqual({});
    expect(paint.borders).toEqual({ "h,0,0": red });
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

  it("erases every cell a drag from a filled cell touches and never refills, even when taken back", () => {
    const paint = paintOf({ "0,0": "red", "1,0": "green", "3,0": "blue", "1,1": "red" }, { "h,0,0": red });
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

  it("erases for the whole drag when the first edge traced has a border, whatever its style", () => {
    for (const first of [red, { ...blue }]) {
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
      drag(paint, "border", blue, [[1.5, 2], to]);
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
    const stroke = createStroke(paint, COLS, ROWS, "border", blue);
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
});
