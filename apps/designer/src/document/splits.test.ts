import { describe, expect, it } from "vitest";
import type { Paint } from "./design";
import { DesignDocument } from "./document";
import { newDesign } from "./newDesign";
import type { Point } from "../geometry/names";
import { outlineOf } from "../geometry/shape";
import { fillTool } from "../tools/fill";
import { backingOutline, textMark, type TextSettings } from "../tools/text";
import { NO_KEYS, type Ground, type Keys } from "../tools/tool";
import { facingOf, paintOn, splitFrom, SQUARE, turnedFacing } from "./splits";

const TEAL = "#2f9c95";
const SAND = "#cdc7ba";
const UP: Point[] = [[0.5, 0], [1, 0.866], [0, 0.866]];
const DOWN: Point[] = [[0, 0], [1, 0], [0.5, 0.866]];
const HEXAGON: Point[] = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);

/** Every way that R reaches from a start, until it comes round again. */
function round(outline: readonly Point[], back = false): number[] {
  const ways = [turnedFacing(outline, 45, back)];
  while (ways.length < 20) {
    const next = turnedFacing(outline, ways.at(-1)!, back);
    if (next === ways[0]) break;
    ways.push(next);
  }
  return ways;
}

describe("Splits", () => {
  it("split a square from corner to corner, the first colour toward the corner between", () => {
    expect([0, 2, 4, 6].map((from) => facingOf(SQUARE, from))).toEqual([45, 135, 225, 315]);
    expect([45, 130, 225, 300, 0.5].map((facing) => splitFrom(SQUARE, facing))).toEqual([0, 2, 4, 6, 0]);
  });

  it("turn a square a quarter round with R and back with Shift+R", () => {
    expect(round(SQUARE)).toEqual([135, 225, 315, 45]);
    expect(round(SQUARE, true)).toEqual([315, 225, 135, 45]);
  });

  it("split a triangle from a corner to the middle of the side across, six ways, the same for both that point", () => {
    for (const outline of [UP, DOWN]) {
      expect(round(outline).map(Math.round)).toEqual([90, 150, 210, 270, 330, 30]);
      for (const facing of [30, 90, 150, 210, 270, 330]) expect(Math.round(facingOf(outline, splitFrom(outline, facing)))).toBe(facing);
    }
  });

  it("split a hexagon from corner to corner only", () => {
    const ways = round(HEXAGON);
    expect(ways).toHaveLength(6);
    for (const way of ways) expect(splitFrom(HEXAGON, way) % 2).toBe(0);
  });

  it("store the ink that sorts first in front, turned half way round, and two halves of one colour as that colour", () => {
    expect(paintOn({ split: [TEAL, SAND] }, SQUARE, 45)).toEqual({ paint: { split: [TEAL, SAND] } });
    expect(paintOn({ split: [SAND, TEAL] }, SQUARE, 225)).toEqual({ paint: { split: [TEAL, SAND] } });
    expect(paintOn({ split: [SAND, TEAL] }, SQUARE, 45)).toEqual({ paint: { split: [TEAL, SAND] }, from: 4 });
    expect(paintOn({ split: [SAND, TEAL] }, UP, 90)).toEqual({ paint: { split: [TEAL, SAND] }, from: 3 });
    expect(paintOn({ split: [TEAL, TEAL] }, SQUARE, 45)).toEqual({ paint: TEAL });
    expect(paintOn({ pattern: "dots", ink: TEAL }, SQUARE, 135)).toEqual({ paint: { pattern: "dots", ink: TEAL } });
  });
});

describe("Fill with two colours", () => {
  function sheet() {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 1 }));
    const field = document.fields.list[0]!;
    const ground: Ground = { document, drawing: "start", field };
    const drag = (paint: Paint, facing: number, points: readonly Point[], keys: Partial<Keys> = {}) => {
      const draft = document.begin();
      const stroke = fillTool({ paint, facing }).start(ground, draft, points[0]!, { ...NO_KEYS, ...keys });
      for (const point of points.slice(1)) stroke.move(point);
      draft.commit();
      return Object.fromEntries([...document.marks("start")].map(([key, mark]) => [key.replace(/^.*\//, ""), mark]));
    };
    return { drag };
  }

  it("paints every cell split the same way", () => {
    const { drag } = sheet();
    const tile = { look: { paint: { split: [TEAL, SAND] } }, from: 2 };
    expect(drag({ split: [TEAL, SAND] }, 135, [[0.5, 0.5], [2.5, 0.5]])).toEqual({ "f:0,0": tile, "f:1,0": tile, "f:2,0": tile });
  });

  it("erases a tile split the same way, also with its colours swapped and turned half way round, and replaces one turned", () => {
    const { drag } = sheet();
    drag({ split: [TEAL, SAND] }, 45, [[0.5, 0.5], [1.5, 0.5]]);
    expect(drag({ split: [SAND, TEAL] }, 225, [[0.5, 0.5]])).toEqual({ "f:1,0": { look: { paint: { split: [TEAL, SAND] } } } });
    expect(drag({ split: [TEAL, SAND] }, 135, [[1.5, 0.5]])).toEqual({ "f:1,0": { look: { paint: { split: [TEAL, SAND] } }, from: 2 } });
  });
});

describe("Text on two colours", () => {
  const settings: TextSettings = {
    ink: "auto", size: 0.6, weight: 400, face: "sans", lands: "auto", turn: 0, single: true, continues: false,
    backing: "place", backingPaint: { split: [SAND, TEAL] }, facing: 90,
  };
  const document = new DesignDocument(newDesign({ kind: "triangle", side: 2 }));
  const { lattice, cells } = document.fields.list[0]!;
  const cell = [...cells][0]!;

  it("splits a backing on the text's cell, and on a square where it stands in none", () => {
    expect(backingOutline(lattice, cell)).toEqual(outlineOf(lattice, cell));
    const mark = textMark(settings, "3", backingOutline(lattice, cell));
    expect(mark.look.backingPaint).toEqual({ split: [TEAL, SAND] });
    expect(facingOf(outlineOf(lattice, cell), mark.from ?? 0)).toBeCloseTo(270);
    const side = lattice.side(...(lattice.corners(cell).slice(0, 2) as [string, string]))!;
    expect(backingOutline(lattice, side)).toBe(SQUARE);
    expect(textMark({ ...settings, backing: "disc", facing: 135 }, "3", SQUARE).from).toBe(6);
  });
});
