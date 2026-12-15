import { describe, expect, it } from "vitest";
import { copyPaint, describeKey, samePaint } from "./canvasPaint";
import { parseEdge, parseFace } from "./document";
import { createStroke } from "./strokes";

const COLS = 7;
const ROWS = 5;

describe("keys", () => {
  it("reads face keys inside the grid only", () => {
    expect(parseFace("2,1", COLS, ROWS)).toEqual({ x: 2, y: 1 });
    expect(parseFace("6,4", COLS, ROWS)).toEqual({ x: 6, y: 4 });
    for (const key of ["7,0", "0,5", "-1,0", "1.5,2", "01,2", "h,1,1", "", "1,2,3"]) {
      expect(parseFace(key, COLS, ROWS)).toBeNull();
    }
  });

  it("reads border keys from their left or top lattice point, perimeter included", () => {
    expect(parseEdge("h,2,1", COLS, ROWS)).toEqual({ x1: 2, y1: 1, x2: 3, y2: 1 });
    expect(parseEdge("v,2,1", COLS, ROWS)).toEqual({ x1: 2, y1: 1, x2: 2, y2: 2 });
    expect(parseEdge("h,6,5", COLS, ROWS)).toEqual({ x1: 6, y1: 5, x2: 7, y2: 5 });
    expect(parseEdge("v,7,4", COLS, ROWS)).toEqual({ x1: 7, y1: 4, x2: 7, y2: 5 });
    for (const key of ["h,7,0", "h,0,6", "v,8,0", "v,0,5", "d,1,1", "2,1", "h,1", "v,-1,0"]) {
      expect(parseEdge(key, COLS, ROWS)).toBeNull();
    }
  });

  it("names faces and edges in one-based column,row terms", () => {
    expect(describeKey("2,1", COLS, ROWS)).toBe("Cell 3,2");
    expect(describeKey("h,2,0", COLS, ROWS)).toBe("Top edge of cell 3,1");
    expect(describeKey("h,2,5", COLS, ROWS)).toBe("Bottom edge of cell 3,5");
    expect(describeKey("h,2,2", COLS, ROWS)).toBe("Edge between cells 3,2 and 3,3");
    expect(describeKey("v,0,3", COLS, ROWS)).toBe("Left edge of cell 1,4");
    expect(describeKey("v,7,3", COLS, ROWS)).toBe("Right edge of cell 7,4");
    expect(describeKey("v,2,3", COLS, ROWS)).toBe("Edge between cells 2,4 and 3,4");
    expect(describeKey("nonsense", COLS, ROWS)).toBe("");
  });
});

describe("paint", () => {
  const drawing = {
    fills: { "0,0": "#cfe2f6" },
    borders: { "h,0,0": { color: "#232b38", width: 0.075 } },
    labels: [{ id: "label-1", x: 0.5, y: 0.5, text: "1", color: "#232b38", size: 0.55 }],
  };

  it("copies the layers a stroke edits and nothing else", () => {
    const copy = copyPaint(drawing);
    expect(copy).toEqual({ fills: drawing.fills, borders: drawing.borders });
    expect(copy.fills).not.toBe(drawing.fills);
    expect(copy.borders).not.toBe(drawing.borders);
  });

  it("compares by colour and width, not by object", () => {
    expect(samePaint(copyPaint(drawing), drawing)).toBe(true);
    expect(samePaint({ fills: { "0,0": "#cfe2f6" }, borders: { "h,0,0": { color: "#232b38", width: 0.075 } } }, drawing)).toBe(true);
    expect(samePaint({ fills: {}, borders: drawing.borders }, drawing)).toBe(false);
    expect(samePaint({ fills: { "1,0": "#cfe2f6" }, borders: drawing.borders }, drawing)).toBe(false);
    expect(samePaint({ fills: { "0,0": "#ffffff" }, borders: drawing.borders }, drawing)).toBe(false);
    expect(samePaint({ fills: drawing.fills, borders: {} }, drawing)).toBe(false);
    expect(samePaint({ fills: drawing.fills, borders: { "h,0,0": { color: "#232b38", width: 0.2 } } }, drawing)).toBe(false);
    expect(samePaint({ fills: drawing.fills, borders: { "v,0,0": { color: "#232b38", width: 0.075 } } }, drawing)).toBe(false);
  });

  it("lets a stroke edit the copy while the drawing stays as it was, so a cancelled drag leaves no trace", () => {
    const before = structuredClone(drawing);
    const fill = copyPaint(drawing);
    const stroke = createStroke(fill, COLS, ROWS, "fill", { color: "#fbe3b9", width: 0.075 });
    stroke.move({ x: 1.5, y: 0.5 });
    stroke.move({ x: 2.5, y: 0.5 });
    expect(Object.keys(fill.fills).sort()).toEqual(["0,0", "1,0", "2,0"]);
    expect(samePaint(fill, drawing)).toBe(false);
    expect(drawing).toEqual(before);

    const erased = copyPaint(drawing);
    const border = createStroke(erased, COLS, ROWS, "border", { color: "#232B38", width: 0.1 });
    border.move({ x: 0, y: 0 });
    border.move({ x: 1, y: 0 });
    expect(erased.borders).toEqual({});
    expect(drawing).toEqual(before);
  });

  it("detects no net change when a border is erased and redrawn in the same style", () => {
    const again = copyPaint(drawing);
    for (let pass = 0; pass < 2; pass++) {
      const stroke = createStroke(again, COLS, ROWS, "border", { color: "#232b38", width: 0.075 });
      stroke.move({ x: 0, y: 0 });
      stroke.move({ x: 1, y: 0 });
    }
    expect(again.borders["h,0,0"]).not.toBe(drawing.borders["h,0,0"]);
    expect(samePaint(again, drawing)).toBe(true);
  });
});
