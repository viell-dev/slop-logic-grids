import { describe, expect, it } from "vitest";
import { createBrush, trimDrawing, type Brush, type BrushOptions, type BrushPreview } from "./brush";
import { emptyDrawing, newDesign, serializeDesign } from "./document";
import type { Diagonal, Drawing, Layout, Region } from "./document";

const COLS = 4;
const ROWS = 3;
const RED = "#ff0000";
const GREEN = "#00ff00";

const layoutOf = (added: string[] = [], removed: string[] = [], gap = 0): Layout => ({ gap, added, removed });
const drawingOf = (parts: Partial<Drawing> = {}): Drawing => ({ ...emptyDrawing(), ...parts });
const slash = (color = RED, width = 0.1): Diagonal => ({ direction: "/", color, width });
const backslash = (color = RED, width = 0.1): Diagonal => ({ direction: "\\", color, width });

/** Freezes a value all the way down, so a brush that wrote to its originals would throw. */
function freeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const part of Object.values(value)) freeze(part);
  }
  return value;
}

function brush(options: Partial<BrushOptions> = {}): Brush {
  return createBrush({
    tool: "grid",
    cols: COLS,
    rows: ROWS,
    layout: freeze(options.layout ?? layoutOf()),
    drawing: freeze(options.drawing ?? drawingOf()),
    color: RED,
    width: 0.1,
    direction: "/",
    shift: false,
    selectedRegion: null,
    ...options,
  });
}

/** Runs one stroke through the points, the first being the press, and returns its last preview. */
function drag(options: Partial<BrushOptions>, points: [number, number][]): BrushPreview {
  const stroke = brush(options);
  for (const [x, y] of points) stroke.move({ x, y });
  return stroke.preview();
}

describe("a brush", () => {
  it("returns the originals until a stroke changes something", () => {
    const layout = layoutOf(["4,0"], ["1,1"], 0.2);
    const drawing = drawingOf({ fills: { "0,0": RED } });
    for (const tool of ["grid", "region", "diagonal"] as const) {
      const stroke = brush({ tool, layout, drawing, selectedRegion: 3 });
      stroke.move({ x: Number.NaN, y: 0.5 });
      stroke.move({ x: 0.5, y: Number.NaN });
      expect(stroke.preview()).toEqual({ layout, drawing, selectedRegion: 3 });
      expect(stroke.preview().layout).toBe(layout);
      expect(stroke.preview().drawing).toBe(drawing);
    }
  });

  it("returns the same preview until the stroke changes, and never edits one it returned", () => {
    const stroke = brush({ tool: "region" });
    stroke.move({ x: 0.5, y: 0.5 });
    const first = stroke.preview();
    const copy = structuredClone(first);
    stroke.move({ x: 0.6, y: 0.6 });
    expect(stroke.preview()).toBe(first);

    stroke.move({ x: 1.5, y: 0.5 });
    const second = stroke.preview();
    expect(second).not.toBe(first);
    expect(first).toEqual(copy);
    expect(second.drawing.regions).toEqual([{ cells: ["0,0", "1,0"], color: RED }]);
  });

  it("takes the cell under a position as its floor, on the negative side too", () => {
    expect(drag({}, [[-0.2, -0.2]]).layout.added).toEqual(["-1,-1"]);
    expect(drag({}, [[4, 2.999]]).layout.added).toEqual(["4,2"]);
  });
});

describe("grid strokes", () => {
  it("add the cells crossed after a press where there is no cell", () => {
    const layout = layoutOf(["5,0"], ["1,1"], 0.2);
    const drawing = drawingOf({ fills: { "0,0": RED } });
    const preview = drag({ layout, drawing }, [
      [4.5, 0.5],
      [6.5, 0.5],
      [6.5, 1.5],
      [4.5, 0.5],
    ]);
    expect(preview.layout).toEqual({ gap: 0.2, added: ["5,0", "4,0", "6,0", "6,1", "5,1"], removed: ["1,1"] });
    expect(preview.layout.removed).toBe(layout.removed);
    expect(preview.drawing).toBe(drawing);
    expect(preview.error).toBeUndefined();
  });

  it("restore holes in the core rectangle when adding, and pass over cells that exist", () => {
    const layout = layoutOf(["4,1"], ["1,1", "2,1", "0,0"]);
    const preview = drag({ layout }, [
      [1.5, 1.5],
      [5.5, 1.5],
    ]);
    expect(preview.layout).toEqual({ gap: 0, added: ["4,1", "5,1"], removed: ["0,0"] });
    expect(drag({ layout }, [[2.5, 1.5]]).layout.added).toBe(layout.added);
  });

  it("remove the cells crossed after a press on a cell, and pass over places without one", () => {
    const layout = layoutOf(["4,0", "-1,0"], ["1,0"]);
    const drawing = drawingOf({ fills: { "0,0": RED }, regions: [{ cells: ["0,0", "2,0"], color: RED }] });
    const preview = drag({ layout, drawing }, [
      [0.5, 0.5],
      [6.5, 0.5],
    ]);
    expect(preview.layout).toEqual({ gap: 0, added: ["-1,0"], removed: ["1,0", "0,0", "2,0", "3,0"] });
    expect(preview.drawing).toBe(drawing);
    expect(trimDrawing(preview.drawing, COLS, ROWS, preview.layout)).not.toBe(drawing);
  });

  it("report an error and change nothing once a stroke adds a cell out of reach", () => {
    const layout = layoutOf();
    expect(drag({ layout }, [[1000.5, 0.5]])).toEqual({
      layout,
      drawing: expect.anything(),
      selectedRegion: null,
      error: expect.stringMatching(/at most 1000 cells from/),
    });

    const stroke = brush({ layout });
    stroke.move({ x: 998.5, y: 0.5 });
    stroke.move({ x: 999.5, y: 0.5 });
    expect(stroke.preview().layout.added).toEqual(["998,0", "999,0"]);
    stroke.move({ x: 1e12, y: 0.5 });
    expect(stroke.preview().error).toMatch(/at most 1000 cells from/);
    expect(stroke.preview().layout).toBe(layout);
    stroke.move({ x: 999.5, y: 1.5 });
    expect(stroke.preview().error).toBeDefined();
    expect(stroke.preview().layout).toBe(layout);

    expect(drag({ layout }, [[-999.5, -999.5]]).layout.added).toEqual(["-1000,-1000"]);
    expect(drag({ layout }, [[-1000.5, 0.5]]).error).toBeDefined();
  });

  it("report an error and change nothing once a stroke adds too many cells", () => {
    const added = Array.from({ length: 9_999 }, (_, index) => `${10 + (index % 100)},${10 + Math.floor(index / 100)}`);
    const layout = layoutOf(added, ["0,0"]);
    const stroke = brush({ layout });
    stroke.move({ x: 4.5, y: 0.5 });
    expect(stroke.preview().layout.added).toHaveLength(10_000);
    stroke.move({ x: 5.5, y: 0.5 });
    expect(stroke.preview().error).toMatch(/at most 10000 cells outside/);
    expect(stroke.preview().layout).toBe(layout);
    stroke.move({ x: 4.5, y: 0.5 });
    expect(stroke.preview().layout).toBe(layout);

    // Holes in the core rectangle do not count towards the limit.
    const full = layoutOf([...added, "4,0"], ["0,0"]);
    expect(drag({ layout: full }, [[0.5, 0.5]]).layout.removed).toEqual([]);
  });
});

describe("grid rectangles", () => {
  it("add the rectangle between the pressed cell and the pointer, following the pointer", () => {
    const layout = layoutOf(["5,1"], ["3,1", "0,2"]);
    const stroke = brush({ layout, shift: true });
    stroke.move({ x: 4.5, y: 0.5 });
    expect(stroke.preview().layout).toEqual({ gap: 0, added: ["5,1", "4,0"], removed: ["3,1", "0,2"] });
    stroke.move({ x: 9.5, y: 9.5 });
    expect(stroke.preview().layout.added).toHaveLength(1 + 6 * 10 - 1);
    stroke.move({ x: 2.5, y: 1.5 });
    expect(stroke.preview().layout).toEqual({ gap: 0, added: ["5,1", "4,0", "4,1"], removed: ["0,2"] });
    stroke.move({ x: 4.5, y: -0.5 });
    expect(stroke.preview().layout).toEqual({ gap: 0, added: ["5,1", "4,-1", "4,0"], removed: ["3,1", "0,2"] });
    expect(stroke.preview().layout.removed).toBe(layout.removed);
  });

  it("remove the rectangle when the pressed cell exists", () => {
    const layout = layoutOf(["4,0", "4,2", "6,0"], ["3,1"]);
    const drawing = drawingOf({ fills: { "3,0": RED } });
    const preview = drag({ layout, drawing, shift: true }, [
      [3.5, 0.5],
      [5.5, 1.5],
    ]);
    expect(preview.layout).toEqual({ gap: 0, added: ["4,2", "6,0"], removed: ["3,1", "3,0"] });
    expect(preview.drawing).toBe(drawing);
  });

  it("remove every cell up to a pointer that is far away", () => {
    const preview = drag({ layout: layoutOf(["4,0", "-1,0", "900,900"]), shift: true }, [
      [0.5, 0.5],
      [1e9, 1e9],
    ]);
    expect(preview.error).toBeUndefined();
    expect(preview.layout.added).toEqual(["-1,0"]);
    expect(preview.layout.removed).toHaveLength(COLS * ROWS);
  });

  it("report an error for a rectangle out of reach, until the pointer comes back", () => {
    const layout = layoutOf();
    const stroke = brush({ layout, shift: true });
    stroke.move({ x: 4.5, y: 0.5 });
    stroke.move({ x: 1e9, y: -1e9 });
    expect(stroke.preview().error).toMatch(/at most 1000 cells from/);
    expect(stroke.preview().layout).toBe(layout);
    stroke.move({ x: Number.POSITIVE_INFINITY, y: 0.5 });
    expect(stroke.preview().error).toMatch(/at most 1000 cells from/);
    stroke.move({ x: 5.5, y: 0.5 });
    expect(stroke.preview()).toEqual({
      layout: { gap: 0, added: ["4,0", "5,0"], removed: [] },
      drawing: expect.anything(),
      selectedRegion: null,
    });
  });

  it("report an error for a rectangle with too many cells, without building it", () => {
    const layout = layoutOf(["5,0", "50,50"], ["1,1"]);
    const stroke = brush({ layout, shift: true });
    stroke.move({ x: 4.5, y: 0.5 });
    // Columns 4 to 103 of rows 0 to 99 are 10,000 cells outside the core rectangle, two of them there already.
    stroke.move({ x: 103.5, y: 0.5 });
    stroke.move({ x: 103.5, y: 99.5 });
    expect(stroke.preview().error).toBeUndefined();
    expect(stroke.preview().layout.added).toHaveLength(10_000);
    expect(new Set(stroke.preview().layout.added).size).toBe(10_000);

    stroke.move({ x: 104.5, y: 99.5 });
    expect(stroke.preview().error).toMatch(/at most 10000 cells outside/);
    expect(stroke.preview().layout).toBe(layout);

    // The widest rectangle in reach holds four million cells.
    stroke.move({ x: 999.5, y: 999.5 });
    stroke.move({ x: -999.5, y: -999.5 });
    expect(stroke.preview().error).toMatch(/at most 10000 cells outside/);

    // Reaching back over the core rectangle restores its holes and adds only what lies outside it.
    stroke.move({ x: 0.5, y: 3.5 });
    expect(stroke.preview().layout).toEqual({
      gap: 0,
      added: ["5,0", "50,50", "4,0", "4,1", "4,2", "0,3", "1,3", "2,3", "3,3", "4,3"],
      removed: [],
    });
  });
});

describe("diagonal strokes", () => {
  it("draw on every cell crossed, passing over places without one", () => {
    const layout = layoutOf(["4,0"], ["1,0"]);
    const drawing = drawingOf({ fills: { "0,0": GREEN }, regions: [{ cells: ["0,0"], color: GREEN }] });
    const preview = drag({ tool: "diagonal", layout, drawing, direction: "\\", width: 0.2 }, [
      [0.5, 0.5],
      [5.5, 0.5],
    ]);
    const drawn = backslash(RED, 0.2);
    expect(preview.drawing.diagonals).toEqual({ "0,0": drawn, "2,0": drawn, "3,0": drawn, "4,0": drawn });
    expect(preview.drawing.diagonals["0,0"]).not.toBe(preview.drawing.diagonals["2,0"]);
    expect(preview.drawing.fills).toBe(drawing.fills);
    expect(preview.drawing.regions).toBe(drawing.regions);
    expect(preview.drawing.labels).toBe(drawing.labels);
    expect(preview.layout).toBe(layout);
    expect(preview.selectedRegion).toBeNull();
  });

  it("clear every cell crossed when the first has the same direction and colour", () => {
    const drawing = drawingOf({
      diagonals: { "0,0": slash("#FF0000", 0.3), "1,0": backslash(GREEN), "0,2": slash() },
    });
    const preview = drag({ tool: "diagonal", drawing }, [
      [0.5, 0.5],
      [2.5, 0.5],
      [0.5, 0.5],
    ]);
    expect(preview.drawing.diagonals).toEqual({ "0,2": slash() });
  });

  it("replace other diagonals when the first differs, and leave matching ones as they are", () => {
    const diagonals = { "0,0": backslash(), "1,0": slash(GREEN), "2,0": slash(), "3,0": slash(RED, 0.3) };
    const drawing = drawingOf({ diagonals });
    const preview = drag({ tool: "diagonal", drawing }, [
      [0.5, 0.5],
      [3.5, 0.5],
    ]);
    expect(preview.drawing.diagonals).toEqual({ "0,0": slash(), "1,0": slash(), "2,0": slash(), "3,0": slash() });
    expect(preview.drawing.diagonals["2,0"]).toBe(diagonals["2,0"]);
  });

  it("start at the first cell the pointer reaches", () => {
    const drawing = drawingOf({ diagonals: { "0,0": slash() } });
    const stroke = brush({ tool: "diagonal", drawing });
    stroke.move({ x: -2.5, y: 0.5 });
    expect(stroke.preview().drawing).toBe(drawing);
    stroke.move({ x: 1.5, y: 0.5 });
    expect(stroke.preview().drawing.diagonals).toEqual({});
  });

  it("keep the drawing when nothing changes", () => {
    const drawing = drawingOf({ diagonals: { "1,0": slash() } });
    const preview = drag({ tool: "diagonal", drawing, layout: layoutOf([], ["0,0"]) }, [
      [0.5, 0.5],
      [-3.5, 0.5],
    ]);
    expect(preview.drawing).toBe(drawing);
  });
});

describe("region strokes", () => {
  const first: Region = { cells: ["0,0", "1,0"], color: "#111111" };
  const second: Region = { cells: ["3,0"], color: "#222222" };
  const layout = layoutOf(["4,1"], ["2,1"]);
  const drawing = drawingOf({ regions: [first, second], fills: { "0,0": GREEN } });
  const region = (options: Partial<BrushOptions>, points: [number, number][]): BrushPreview =>
    drag({ tool: "region", layout, drawing, ...options }, points);

  it("start a new region on a cell in none, and take in the free cells crossed", () => {
    const preview = region({}, [
      [0.5, 1.5],
      [4.5, 1.5],
      [3.5, 1.5],
      [3.5, 0.5],
      [3.5, 1.5],
      [0.5, 1.5],
    ]);
    expect(preview.drawing.regions).toEqual([first, second, { cells: ["0,1", "1,1", "3,1", "4,1"], color: RED }]);
    expect(preview.drawing.regions[0]).toBe(first);
    expect(preview.drawing.regions[1]).toBe(second);
    expect(preview.drawing.fills).toBe(drawing.fills);
    expect(preview.selectedRegion).toBe(2);
    expect(preview.layout).toBe(layout);
  });

  it("select a pressed region without changing the drawing", () => {
    expect(region({}, [[0.5, 0.5]])).toEqual({ layout, drawing, selectedRegion: 0 });
    expect(region({}, [[0.5, 0.5]]).drawing).toBe(drawing);
    expect(region({ selectedRegion: 0 }, [[3.5, 0.5]]).selectedRegion).toBe(1);
    expect(region({ selectedRegion: 1 }, [[3.5, 0.5]]).drawing).toBe(drawing);
  });

  it("extend a pressed region into the free cells crossed", () => {
    const preview = region({ selectedRegion: 1 }, [
      [1.5, 0.5],
      [3.5, 0.5],
      [2.5, 0.5],
      [2.5, 2.5],
      [1.5, 2.5],
    ]);
    expect(preview.drawing.regions).toEqual([{ cells: ["0,0", "1,0", "2,0", "2,2", "1,2"], color: "#111111" }, second]);
    expect(preview.drawing.regions[1]).toBe(second);
    expect(preview.selectedRegion).toBe(0);
  });

  it("take cells out of a region pressed with Shift, and nothing else", () => {
    const wide: Region = { cells: ["0,0", "1,0", "1,1", "0,1"], color: "#111111" };
    const preview = region({ shift: true, drawing: drawingOf({ regions: [wide, second] }) }, [
      [1.5, 0.5],
      [3.5, 0.5],
      [1.5, 0.5],
      [1.5, 2.5],
    ]);
    expect(preview.drawing.regions).toEqual([{ cells: ["0,0", "0,1"], color: "#111111" }, second]);
    expect(preview.drawing.regions[1]).toBe(second);
    expect(preview.selectedRegion).toBe(0);
  });

  it("remove and deselect a region left with no cells", () => {
    const preview = region({ shift: true, selectedRegion: 0 }, [
      [0.5, 0.5],
      [3.5, 0.5],
    ]);
    expect(preview.drawing.regions).toEqual([second]);
    expect(preview.drawing.regions[0]).toBe(second);
    expect(preview.selectedRegion).toBeNull();
  });

  it("add to the selected region from a free cell pressed with Shift, even apart from it", () => {
    const preview = region({ shift: true, selectedRegion: 1 }, [
      [0.5, 2.5],
      [1.5, 2.5],
      [1.5, 0.5],
    ]);
    expect(preview.drawing.regions).toEqual([first, { cells: ["3,0", "0,2", "1,2", "1,1"], color: "#222222" }]);
    expect(preview.drawing.regions[0]).toBe(first);
    expect(preview.selectedRegion).toBe(1);
  });

  it("start a new region from a free cell pressed with Shift when none is selected", () => {
    for (const selectedRegion of [null, 2, -1, 0.5]) {
      const preview = region({ shift: true, selectedRegion }, [[0.5, 2.5]]);
      expect(preview.drawing.regions).toEqual([first, second, { cells: ["0,2"], color: RED }]);
      expect(preview.selectedRegion).toBe(2);
    }
  });

  it("start at the first cell the pointer reaches", () => {
    const stroke = brush({ tool: "region", layout, drawing, selectedRegion: 1 });
    stroke.move({ x: 2.5, y: 1.5 });
    stroke.move({ x: 2.9, y: 1.1 });
    expect(stroke.preview()).toEqual({ layout, drawing, selectedRegion: 1 });
    stroke.move({ x: 2.5, y: 2.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, second, { cells: ["2,2"], color: RED }]);
  });
});

describe("trimDrawing", () => {
  const layout = layoutOf(["3,0"], ["0,0"]);
  const label = { id: "a", x: 500, y: -500, text: "far", color: RED, size: 0.5 };
  const border = { color: RED, width: 0.1 };

  it("returns the drawing itself when every mark has a place", () => {
    const drawing = freeze(
      drawingOf({
        fills: { "1,0": RED, "3,0": RED },
        borders: { "v,1,0": border, "h,0,1": border, "v,4,0": border, "h,3,1": border, "h,3,0": border },
        labels: [label],
        regions: [{ cells: ["2,1", "3,0"], color: RED }],
        diagonals: { "0,1": slash() },
      }),
    );
    expect(trimDrawing(drawing, 3, 2, layout)).toBe(drawing);
    expect(trimDrawing(freeze(drawingOf()), 3, 2, layout)).toEqual(emptyDrawing());
  });

  it("removes marks on places without a cell and keeps every label", () => {
    const kept: Region = { cells: ["2,1", "3,0"], color: "#333333" };
    const drawing = freeze(
      drawingOf({
        fills: { "0,0": RED, "1,0": GREEN, "3,0": RED, "4,0": RED, "3,1": RED, nowhere: RED },
        borders: {
          "h,0,0": border,
          "v,0,0": border,
          "v,1,0": border,
          "h,0,1": border,
          "v,4,0": border,
          "v,5,0": border,
          "h,3,2": border,
        },
        labels: [label],
        regions: [
          { cells: ["0,0", "1,0"], color: "#111111" },
          { cells: ["4,0", "0,0"], color: "#222222" },
          kept,
          { cells: [], color: "#444444" },
        ],
        diagonals: { "0,0": slash(), "2,1": backslash(), "-1,0": slash() },
      }),
    );
    const trimmed = trimDrawing(drawing, 3, 2, layout);
    expect(trimmed).toEqual({
      fills: { "1,0": GREEN, "3,0": RED },
      borders: { "v,1,0": border, "h,0,1": border, "v,4,0": border },
      labels: [label],
      regions: [{ cells: ["1,0"], color: "#111111" }, kept],
      diagonals: { "2,1": backslash() },
    });
    expect(trimmed.labels).toBe(drawing.labels);
    expect(trimmed.regions[1]).toBe(kept);

    const design = { ...newDesign(3, 2), layout };
    expect(() => serializeDesign({ ...design, start: drawing })).toThrow();
    expect(() => serializeDesign({ ...design, start: trimmed })).not.toThrow();
  });

  it("keeps the parts that lose nothing", () => {
    const drawing = freeze(
      drawingOf({
        fills: { "0,0": RED },
        borders: { "v,1,0": border },
        regions: [{ cells: ["1,0"], color: RED }],
        diagonals: { "1,1": slash() },
      }),
    );
    const trimmed = trimDrawing(drawing, 3, 2, layout);
    expect(trimmed).not.toBe(drawing);
    expect(trimmed.fills).toEqual({});
    expect(trimmed.borders).toBe(drawing.borders);
    expect(trimmed.regions).toBe(drawing.regions);
    expect(trimmed.diagonals).toBe(drawing.diagonals);
  });
});
