import { describe, expect, it } from "vitest";
import type { Border, DrawingLine } from "./document";
import { drawLine, linePoint, notchKey, stampNotch, sweepNotches } from "./marks";

describe("notchKey", () => {
  it("names the nearest edge on each side of a cell", () => {
    expect(notchKey({ x: 2.5, y: 1.1 })).toBe("h,2,1");
    expect(notchKey({ x: 2.5, y: 1.9 })).toBe("h,2,2");
    expect(notchKey({ x: 2.1, y: 1.5 })).toBe("v,2,1");
    expect(notchKey({ x: 2.9, y: 1.5 })).toBe("v,3,1");
  });

  it("works at negative coordinates and never writes a negative zero", () => {
    expect(notchKey({ x: -0.1, y: -0.5 })).toBe("v,0,-1");
    expect(notchKey({ x: -2.5, y: -0.1 })).toBe("h,-3,0");
    expect(notchKey({ x: -2.5, y: -1.9 })).toBe("h,-3,-2");
  });

  it("gives a point equally near both kinds of edge to the horizontal one", () => {
    expect(notchKey({ x: 0.5, y: 0.5 })).toBe("h,0,1");
    expect(notchKey({ x: 2, y: 3 })).toBe("h,2,3");
  });
});

describe("stampNotch", () => {
  const positive: Border = { color: "#112233", width: 0.1, notch: "positive" };
  const negative: Border = { ...positive, notch: "negative" };
  const other: Border = { color: "#ff0000", width: 0.2 };

  it("adds a copy of the style and leaves its input alone", () => {
    const borders = Object.freeze({ "h,0,0": other });
    const stamped = stampNotch(borders, "v,1,0", positive);
    expect(stamped).toEqual({ "h,0,0": other, "v,1,0": positive });
    expect(stamped["v,1,0"]).not.toBe(positive);
    expect(borders).toEqual({ "h,0,0": other });
  });

  it("clears the same notch in the same colour, whatever the width or letter case", () => {
    const borders = Object.freeze({ "h,0,0": other, "v,1,0": { ...positive, color: "#AABBCC" } });
    expect(stampNotch(borders, "v,1,0", { ...positive, color: "#aabbcc", width: 0.5 })).toEqual({ "h,0,0": other });
    expect(Object.keys(borders)).toEqual(["h,0,0", "v,1,0"]);
  });

  it("replaces another notch, another colour or a plain border", () => {
    expect(stampNotch({ "v,1,0": positive }, "v,1,0", negative)).toEqual({ "v,1,0": negative });
    const red: Border = { ...positive, color: "#ff0000" };
    expect(stampNotch({ "v,1,0": positive }, "v,1,0", red)).toEqual({ "v,1,0": red });
    const plain: Border = { color: positive.color, width: positive.width };
    expect(stampNotch({ "v,1,0": plain }, "v,1,0", positive)).toEqual({ "v,1,0": positive });
  });
});

describe("sweepNotches", () => {
  const style: Border = { color: "#223344", width: 0.05, notch: "positive" };
  const first = { x: -0.5, y: -2 };
  const at = (point: typeof first) => Math.abs(point.y - Math.round(point.y)) < 0.2 && Math.round(point.y) !== 0
    ? notchKey(point) : null;

  it("replaces a different direction, crosses a gap, and removes only the last steps on reversal", () => {
    const borders: Record<string, Border> = { "h,-1,-2": { ...style, notch: "negative" } };
    const stroke = sweepNotches(borders, style, first, at);
    stroke.move({ x: -0.5, y: 3 });
    expect(borders).toEqual({ "h,-1,-2": style, "h,-1,-1": style, "h,-1,1": style, "h,-1,2": style, "h,-1,3": style });
    stroke.move({ x: -0.5, y: -1 });
    expect(borders).toEqual({ "h,-1,-2": style, "h,-1,-1": style });
  });

  it("starting on matching ink clears the sweep even across gaps and when reversing", () => {
    const borders = { "h,-1,-2": { ...style, width: 0.2 }, "h,-1,1": { ...style, color: "#112233" } };
    const stroke = sweepNotches(borders, style, { x: -0.5, y: -2.5 }, at);
    expect(stroke.traced).toBe(false);
    stroke.move({ x: -0.5, y: 2 });
    expect(stroke.traced).toBe(true);
    stroke.move(first);
    expect(borders).toEqual({});
  });
});

describe("linePoint", () => {
  it("snaps to the nearest cell centre, outside the grid too", () => {
    expect(linePoint({ x: 2.1, y: 1.9 }, false)).toEqual({ x: 2.5, y: 1.5 });
    expect(linePoint({ x: -0.1, y: -3.9 }, false)).toEqual({ x: -0.5, y: -3.5 });
  });

  it("keeps a free point to a thousandth of a cell, without a negative zero", () => {
    expect(linePoint({ x: 1.23456, y: -2.0006 }, true)).toEqual({ x: 1.235, y: -2.001 });
    expect(linePoint({ x: -0.0001, y: 0 }, true)).toEqual({ x: 0, y: 0 });
  });

  it("stays on the sheet", () => {
    expect(linePoint({ x: 1000, y: -4000 }, false)).toEqual({ x: 999.5, y: -999.5 });
    expect(linePoint({ x: 1000.4, y: -4000 }, true)).toEqual({ x: 1000, y: -1000 });
  });
});

describe("drawLine", () => {
  const line: DrawingLine = { x1: 0.5, y1: 0.5, x2: 2.5, y2: 1.5, color: "#112233", width: 0.1 };
  const reversed: DrawingLine = { ...line, x1: 2.5, y1: 1.5, x2: 0.5, y2: 0.5 };
  const other: DrawingLine = { ...line, x2: 3.5 };

  it("adds a copy of the line and leaves its input alone", () => {
    const lines = Object.freeze([other]) as DrawingLine[];
    const drawn = drawLine(lines, line);
    expect(drawn).toEqual([other, line]);
    expect(drawn[1]).not.toBe(line);
    expect(lines).toEqual([other]);
  });

  it("removes a line of the same colour drawn again either way, whatever the width or letter case", () => {
    const lines = Object.freeze([{ ...line, color: "#AABBCC" }, other]) as DrawingLine[];
    expect(drawLine(lines, { ...line, color: "#aabbcc", width: 0.5 })).toEqual([other]);
    expect(drawLine(lines, { ...reversed, color: "#aabbcc" })).toEqual([other]);
    expect(lines).toHaveLength(2);
  });

  it("puts a line of another colour in the place of the one it covers", () => {
    const red = { ...reversed, color: "#ff0000" };
    expect(drawLine([line, other], red)).toEqual([red, other]);
  });

  it("does not take lines that share only their bounding box for the same line", () => {
    const crossing: DrawingLine = { ...line, y1: 1.5, y2: 0.5 };
    expect(drawLine([line], crossing)).toEqual([line, crossing]);
  });

  it("draws nothing without length", () => {
    const lines = [line];
    expect(drawLine(lines, { ...other, x2: 0.5, y2: 0.5 })).toBe(lines);
  });
});
