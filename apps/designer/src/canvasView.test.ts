import { describe, expect, it } from "vitest";
import { labelBox } from "./canvasLabels";
import {
  fitView,
  GUTTER,
  MARGIN,
  PAPER_PAD,
  paperRect,
  toCell,
  toPixel,
  wheelFactor,
  zoomAbout,
  zoomLimits,
  zoomPercent,
  type Rect,
  type Size,
  type View,
} from "./canvasView";

describe("paperRect", () => {
  it("surrounds the grid with the margin on every side", () => {
    expect(paperRect(7, 5)).toEqual({ x: -MARGIN, y: -MARGIN, width: 7 + 2 * MARGIN, height: 5 + 2 * MARGIN });
  });

  it("stays put for the two usual clue positions outside every side of the grid", () => {
    const clue = (x: number, y: number) => labelBox({ x, y, size: 0.55 }, 0.6);
    const clues = [clue(-0.5, 2), clue(-1, 2), clue(2, -0.5), clue(2, -1), clue(5, 2), clue(2, 5)];
    expect(paperRect(4, 4, clues)).toEqual(paperRect(4, 4));
  });

  it("stretches only the sides that text reaches beyond, by the text's box and a little padding", () => {
    const stretched = paperRect(4, 4, [{ x: -6, y: 9, width: 5, height: 0.6 }]);
    expect(stretched.x).toBeCloseTo(-6 - PAPER_PAD);
    expect(stretched.y).toBe(-MARGIN);
    expect(stretched.y + stretched.height).toBeCloseTo(9.6 + PAPER_PAD);
    expect(stretched.x + stretched.width).toBe(4 + MARGIN);
  });

  it("holds clues stacked several deep and the whole width of a long line of text", () => {
    const stack = [-1, -1.5, -2, -2.5, -3].map((y) => labelBox({ x: 2.5, y, size: 0.55 }, 0.6));
    const long = labelBox({ x: 9, y: 2, size: 0.55 }, 14);
    const bounds = paperRect(4, 4, [...stack, long]);
    for (const box of [...stack, long]) {
      expect(box.x).toBeGreaterThan(bounds.x);
      expect(box.y).toBeGreaterThan(bounds.y);
      expect(box.x + box.width).toBeLessThan(bounds.x + bounds.width);
      expect(box.y + box.height).toBeLessThan(bounds.y + bounds.height);
    }
    expect(bounds.y).toBeLessThan(-3);
    // The side nothing was written on keeps the plain margin.
    expect(bounds.y + bounds.height).toBe(4 + MARGIN);
  });

  it("reaches text at the furthest positions a label can have", () => {
    const bounds = paperRect(4, 4, [
      { x: -1000.5, y: -1000.5, width: 1, height: 1 },
      { x: 999.5, y: 999.5, width: 1, height: 1 },
    ]);
    expect(bounds.x).toBeCloseTo(-1000.5 - PAPER_PAD);
    expect(bounds.y).toBeCloseTo(-1000.5 - PAPER_PAD);
    expect(bounds.x + bounds.width).toBeCloseTo(1000.5 + PAPER_PAD);
    expect(bounds.y + bounds.height).toBeCloseTo(1000.5 + PAPER_PAD);
  });

  it("ignores boxes with unusable numbers", () => {
    expect(paperRect(4, 4, [{ x: Number.NaN, y: 0, width: 1, height: 1 }])).toEqual(paperRect(4, 4));
    expect(paperRect(4, 4, [{ x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 1 }])).toEqual(paperRect(4, 4));
  });
});

describe("fitView", () => {
  /** Checks that a view shows the whole of the bounds with the gutter clear on every side. */
  function expectFramed(view: View, bounds: Rect, room: Size): void {
    const topLeft = toPixel(view, { x: bounds.x, y: bounds.y });
    const bottomRight = toPixel(view, { x: bounds.x + bounds.width, y: bounds.y + bounds.height });
    expect(topLeft.x).toBeGreaterThanOrEqual(GUTTER - 1e-9);
    expect(topLeft.y).toBeGreaterThanOrEqual(GUTTER - 1e-9);
    expect(bottomRight.x).toBeLessThanOrEqual(room.width - GUTTER + 1e-9);
    expect(bottomRight.y).toBeLessThanOrEqual(room.height - GUTTER + 1e-9);
  }

  it("centres the bounds and leaves the gutter on the tighter axis", () => {
    const bounds = paperRect(7, 5);
    const room = { width: 1200, height: 700 };
    const view = fitView(bounds, room);
    // Height is the tighter axis: 8 cells in 700 - 64 pixels.
    expect(view.scale).toBeCloseTo((700 - 2 * GUTTER) / 8);
    const topLeft = toPixel(view, { x: bounds.x, y: bounds.y });
    const bottomRight = toPixel(view, { x: bounds.x + bounds.width, y: bounds.y + bounds.height });
    expect(topLeft.y).toBeCloseTo(GUTTER);
    expect(bottomRight.y).toBeCloseTo(700 - GUTTER);
    expect(topLeft.x).toBeCloseTo(1200 - bottomRight.x);
    expect(topLeft.x).toBeGreaterThanOrEqual(GUTTER);
  });

  it("uses the whole room on a very large screen rather than a capped size", () => {
    const view = fitView(paperRect(7, 4), { width: 3200, height: 1900 });
    expect(view.scale).toBeCloseTo(Math.min((3200 - 64) / 10, (1900 - 64) / 7));
  });

  it("shows the whole of the bounds stretched by text outside the grid", () => {
    const bounds = paperRect(7, 5, [labelBox({ x: -9, y: -4, size: 0.55 }, 20)]);
    const room = { width: 1200, height: 700 };
    expectFramed(fitView(bounds, room), bounds, room);
  });

  it("frames the largest labels at the furthest positions on both sides, even in a short window", () => {
    const corners = [-1000, 1000].flatMap((x) => [-1000, 1000].map((y) => labelBox({ x, y, size: 10 }, 12)));
    const bounds = paperRect(4, 4, corners);
    for (const room of [
      { width: 2500, height: 1300 },
      { width: 694, height: 626 },
      { width: 694, height: 200 },
    ]) {
      expectFramed(fitView(bounds, room), bounds, room);
    }
  });

  it("still gives a usable view when there is no room at all", () => {
    for (const room of [{ width: 0, height: 0 }, { width: 40, height: 40 }]) {
      const view = fitView(paperRect(3, 3), room);
      expect(view.scale).toBeGreaterThan(0);
      expect(Number.isFinite(view.x + view.y)).toBe(true);
    }
  });
});

describe("zooming", () => {
  const view = { scale: 40, x: 100, y: 60 };
  const limits = zoomLimits(40);

  it("keeps the drawing under the anchor where it was", () => {
    const anchor = { x: 333, y: 217 };
    const before = toCell(view, anchor);
    for (const factor of [1.25, 0.8, 3.7, 0.31]) {
      const after = toCell(zoomAbout(view, anchor, factor, limits), anchor);
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
    }
  });

  it("stops at the limits, still anchored", () => {
    const anchor = { x: 10, y: 10 };
    const far = zoomAbout(view, anchor, 1e6, limits);
    expect(far.scale).toBe(limits.max);
    expect(toCell(far, anchor).x).toBeCloseTo(toCell(view, anchor).x, 9);
    expect(zoomAbout(view, anchor, 1e-6, limits).scale).toBe(limits.min);
  });

  it("lets a small fitted grid zoom in a long way and a large one reach a working cell size", () => {
    expect(zoomLimits(200).max).toBe(1600);
    expect(zoomLimits(8).max).toBe(256);
    expect(zoomLimits(8).min).toBe(2);
  });

  it("round-trips between pixels and cells", () => {
    const cell = { x: 2.345, y: -0.5 };
    const back = toCell(view, toPixel(view, cell));
    expect(back.x).toBeCloseTo(cell.x, 12);
    expect(back.y).toBeCloseTo(cell.y, 12);
  });

  it("reports the zoom as a percentage of the fit", () => {
    expect(zoomPercent(40, 40)).toBe(100);
    expect(zoomPercent(62.5, 40)).toBe(156);
    expect(zoomPercent(40, 0)).toBe(100);
  });
});

describe("wheelFactor", () => {
  it("zooms in when the wheel rolls away and out by the inverse when it rolls back", () => {
    const zoomIn = wheelFactor(-100, 0, false, 800);
    expect(zoomIn).toBeGreaterThan(1.1);
    expect(zoomIn).toBeLessThan(1.25);
    expect(zoomIn * wheelFactor(100, 0, false, 800)).toBeCloseTo(1);
  });

  it("reads line and page deltas, makes a pinch stronger, and bounds a single event", () => {
    expect(wheelFactor(-3, 1, false, 800)).toBeCloseTo(wheelFactor(-48, 0, false, 800));
    expect(wheelFactor(-1, 2, false, 300)).toBeCloseTo(wheelFactor(-300, 0, false, 800));
    expect(wheelFactor(-10, 0, true, 800)).toBeGreaterThan(wheelFactor(-10, 0, false, 800));
    expect(wheelFactor(-1e9, 0, false, 800)).toBe(wheelFactor(-480, 0, false, 800));
    expect(wheelFactor(Number.NaN, 0, false, 800)).toBe(1);
  });
});
