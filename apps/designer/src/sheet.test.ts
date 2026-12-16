import { describe, expect, it } from "vitest";
import { emptyDrawing, emptyLayout, MAX_LABEL_OFFSET } from "./document";
import { cluePoint, labelCenter, nearestSeam, sheetBounds, textPoint } from "./sheet";
import { NO_SPACING, spacing } from "./spacing";

describe("placement on the continuous sheet", () => {
  it("uses the half under the pointer while keeping edge and vertex labels reachable", () => {
    const drawing = emptyDrawing();
    drawing.diagonals["-1,2"] = { direction: "\\", width: 0.05, color: "#ffffff" };
    const place = (x: number, y: number) => textPoint({ x, y }, drawing, false, false);
    expect(place(-0.49, 2.45)).toEqual({ x: -0.25, y: 2.25, placement: "split" });
    expect(place(-0.49, 2.55)).toEqual({ x: -0.75, y: 2.75, placement: "split" });
    expect(place(-0.03, 2.55)).toEqual({ x: 0, y: 2.5 });
    expect(place(-0.99, 2.02)).toEqual({ x: -1, y: 2 });
  });

  it("keeps inset text inside its face as the text grows and spacing changes", () => {
    const axes = spacing({ ...emptyLayout(), columnGaps: { "1": 2 }, rowGaps: { "0": 1 } });
    const label = { ...cluePoint({ x: 1.1, y: -0.95 }), placement: "clue" } as const;
    expect(label).toEqual({ x: 1.25, y: -0.75, placement: "clue" });
    for (const width of [0.2, 0.55]) {
      const centre = labelCenter(label, width, 0.3, axes, 0.2);
      expect(centre.x - width / 2).toBeCloseTo(3.165);
      expect(centre.y - 0.15).toBeCloseTo(-1.835);
    }
    const side = { ...cluePoint({ x: 1.55, y: -0.99 }), placement: "clue" } as const;
    expect(labelCenter(side, 0.4, 0.25, axes, 0).x).toBe(3.5);
  });

  it("keeps side clues storable at both extremes", () => {
    const limit = MAX_LABEL_OFFSET;
    expect(cluePoint({ x: limit + 0.5, y: 0.12 })).toEqual({ x: limit, y: 0.25 });
    expect(cluePoint({ x: 0.95, y: -limit - 0.5 })).toEqual({ x: 0.75, y: -limit });
  });

  it("identifies each boundary above and to the left of the grid", () => {
    expect(nearestSeam({ x: -3.1, y: 0.25 })).toEqual({ axis: "x", index: -3 });
    expect(nearestSeam({ x: -4.5, y: -2.05 })).toEqual({ axis: "y", index: -2 });
  });

  it("includes the full width of a distant line and a region beyond the printed cells in Fit", () => {
    const drawing = emptyDrawing();
    drawing.lines = [{ x1: -9.5, y1: -8.5, x2: -5.5, y2: -2.5, color: "#444444", width: 0.5 }];
    drawing.regions = [{ color: "auto", cells: ["5,6"] }];
    const bounds = sheetBounds(2, 3, emptyLayout(), drawing, NO_SPACING);
    expect(bounds).toEqual({ x: -9.75, y: -8.75, width: 15.75, height: 15.75 });
  });
});
