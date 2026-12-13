import { describe, expect, it } from "vitest";
import {
  anchoredScroll,
  clampScale,
  fitScale,
  revealScroll,
  stepZoom,
  wantsCanvas,
  zoomLevels,
  zoomPercent,
} from "./boardZoom";

describe("wantsCanvas", () => {
  it("keeps boards up to 8 cells a side on the shell's sizing", () => {
    expect(wantsCanvas(8, 8, true)).toBe(false);
    expect(wantsCanvas(1, 8, true)).toBe(false);
  });

  it("puts any larger interactive board on a canvas, whichever side grows", () => {
    expect(wantsCanvas(9, 1, true)).toBe(true);
    expect(wantsCanvas(4, 25, true)).toBe(true);
    expect(wantsCanvas(25, 25, true)).toBe(true);
  });

  it("leaves finished answers and comparisons to shrink", () => {
    expect(wantsCanvas(25, 25, false)).toBe(false);
  });
});

describe("fitScale", () => {
  it("fits the narrower direction", () => {
    expect(fitScale({ width: 2000, height: 1000 }, { width: 400, height: 400 }, 1.08)).toBeCloseTo(0.2);
    expect(fitScale({ width: 1000, height: 2000 }, { width: 400, height: 400 }, 1.08)).toBeCloseTo(0.2);
  });

  it("never enlarges past the largest cell", () => {
    expect(fitScale({ width: 300, height: 300 }, { width: 2000, height: 2000 }, 1.08)).toBe(1.08);
  });

  it("survives an empty view or room", () => {
    expect(fitScale({ width: 0, height: 100 }, { width: 400, height: 400 }, 1.08)).toBe(1.08);
    expect(fitScale({ width: 100, height: 100 }, { width: 0, height: 400 }, 1.08)).toBe(1.08);
  });
});

describe("zoomLevels", () => {
  const rounded = (fit: number, max: number): number[] => zoomLevels(fit, max).map((level) => Number(level.toFixed(3)));

  it("steps by readable multiples of the fitted board and ends at exactly the largest cell", () => {
    expect(rounded(0.1, 1.08)).toEqual([0.1, 0.15, 0.2, 0.3, 0.4, 0.6, 0.8, 1.08]);
    expect(rounded(0.3, 1.08)).toEqual([0.3, 0.45, 0.6, 0.9, 1.08]);
    expect(rounded(0.27, 1.08)).toEqual([0.27, 0.405, 0.54, 0.81, 1.08]);
  });

  it("does not leave a sliver of a step just below the largest cell", () => {
    expect(rounded(0.16, 1.08)).toEqual([0.16, 0.24, 0.32, 0.48, 0.64, 1.08]);
    expect(rounded(0.5, 1.08)).toEqual([0.5, 0.75, 1.08]);
  });

  it("has a single level when the board already fits close to the largest cell", () => {
    expect(zoomLevels(1.08, 1.08)).toEqual([1.08]);
    expect(zoomLevels(0.95, 1.08)).toEqual([0.95]);
    expect(rounded(0.93, 1.08)).toEqual([0.93]);
    expect(rounded(0.9, 1.08)).toEqual([0.9, 1.08]);
  });
});

describe("stepZoom", () => {
  const levels = [0.2, 0.3, 0.4, 0.6];

  it("moves one level from a level", () => {
    expect(stepZoom(levels, 0.3, 1)).toBe(0.4);
    expect(stepZoom(levels, 0.3, -1)).toBe(0.2);
  });

  it("moves to the nearest level beyond a pinched scale", () => {
    expect(stepZoom(levels, 0.35, 1)).toBe(0.4);
    expect(stepZoom(levels, 0.35, -1)).toBe(0.3);
  });

  it("stops at the ends", () => {
    expect(stepZoom(levels, 0.6, 1)).toBe(0.6);
    expect(stepZoom(levels, 0.2, -1)).toBe(0.2);
  });

  it("clamps a pinch to the levels", () => {
    expect(clampScale(levels, 0.05)).toBe(0.2);
    expect(clampScale(levels, 3)).toBe(0.6);
    expect(clampScale(levels, 0.33)).toBe(0.33);
  });
});

it("shows the zoom as a share of the fitted board", () => {
  expect(zoomPercent(0.2, 0.2)).toBe(100);
  expect(zoomPercent(0.2, 0.3)).toBe(150);
});

describe("anchoredScroll", () => {
  it("keeps the anchored board point in place", () => {
    // At scale 1 the point 300 units in sits under x = 100; doubled, it is 600 px in.
    expect(anchoredScroll({ left: 200, top: 0 }, { x: 100, y: 50 }, { x: 100, y: 50 }, 1, 2)).toEqual({ left: 500, top: 50 });
  });

  it("follows two fingers that also move", () => {
    expect(anchoredScroll({ left: 200, top: 100 }, { x: 100, y: 100 }, { x: 160, y: 80 }, 1, 1)).toEqual({ left: 140, top: 120 });
  });

  it("never scrolls before the start", () => {
    expect(anchoredScroll({ left: 0, top: 0 }, { x: 10, y: 10 }, { x: 300, y: 300 }, 1, 1.5)).toEqual({ left: 0, top: 0 });
  });
});

describe("revealScroll", () => {
  const view = { width: 300, height: 200 };

  it("leaves a target already in view alone", () => {
    expect(revealScroll({ left: 100, top: 100 }, view, { x: 150, y: 150, width: 40, height: 40 }, 20)).toEqual({ left: 100, top: 100 });
  });

  it("scrolls just far enough to show a target past either end, with its margin", () => {
    expect(revealScroll({ left: 0, top: 0 }, view, { x: 400, y: 260, width: 40, height: 40 }, 20)).toEqual({ left: 160, top: 120 });
    expect(revealScroll({ left: 400, top: 300 }, view, { x: 380, y: 100, width: 40, height: 40 }, 20)).toEqual({ left: 360, top: 80 });
  });

  it("shows the start of a target too large for the view", () => {
    expect(revealScroll({ left: 0, top: 0 }, view, { x: 500, y: 0, width: 600, height: 40 }, 20)).toEqual({ left: 480, top: 0 });
  });

  it("never scrolls before the start", () => {
    expect(revealScroll({ left: 50, top: 50 }, view, { x: 5, y: 5, width: 40, height: 40 }, 20)).toEqual({ left: 0, top: 0 });
  });
});
