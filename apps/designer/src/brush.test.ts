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

  it("draw and clear on the sheet beyond the grid when asked, still passing over holes", () => {
    const layout = layoutOf(["4,0"], ["1,0"]);
    const points: [number, number][] = [
      [-1.5, 0.5],
      [5.5, 0.5],
    ];
    const onSheet = drag({ tool: "diagonal", layout, sheet: true }, points);
    expect(Object.keys(onSheet.drawing.diagonals)).toEqual(["-2,0", "-1,0", "0,0", "2,0", "3,0", "4,0", "5,0"]);
    expect(onSheet.layout).toBe(layout);
    const onGrid = drag({ tool: "diagonal", layout }, points);
    expect(Object.keys(onGrid.drawing.diagonals)).toEqual(["0,0", "2,0", "3,0", "4,0"]);

    const drawing = drawingOf({ diagonals: { "-1,0": slash(), "5,5": backslash() } });
    expect(drag({ tool: "diagonal", drawing }, [[-0.5, 0.5]]).drawing).toBe(drawing);
    const cleared = drag({ tool: "diagonal", drawing, sheet: true }, [[-0.5, 0.5]]);
    expect(cleared.drawing.diagonals).toEqual({ "5,5": backslash() });
    expect(drag({ tool: "diagonal", drawing, sheet: true }, [[1000.5, 0.5]]).drawing).toBe(drawing);
  });
});
describe("region strokes", () => {
  const first: Region = { cells: ["0,0", "1,0"], color: "#111111" };
  const second: Region = { cells: ["3,0"], color: "#222222" };
  const layout = layoutOf(["4,1"], ["2,1"]);
  const drawing = drawingOf({ regions: [first, second], fills: { "0,0": GREEN } });
  const region = (options: Partial<BrushOptions>, points: [number, number][]): BrushPreview =>
    drag({ tool: "region", layout, drawing, ...options }, points);

  it("start a new region on a cell in none, and take the cells crossed from other regions", () => {
    const preview = region({}, [
      [0.5, 1.5],
      [1.5, 1.5],
      [1.5, 0.5],
      [3.5, 0.5],
    ]);
    expect(preview.drawing.regions).toEqual([
      { cells: ["0,0"], color: "#111111" },
      { cells: ["0,1", "1,1", "1,0", "2,0", "3,0"], color: RED },
    ]);
    expect(preview.drawing.fills).toBe(drawing.fills);
    expect(preview.selectedRegion).toBe(1);
    expect(preview.layout).toBe(layout);
  });

  it("return cells to their regions when the drag steps back", () => {
    const stroke = brush({ tool: "region", layout, drawing });
    stroke.move({ x: 0.5, y: 1.5 });
    stroke.move({ x: 1.5, y: 1.5 });
    stroke.move({ x: 1.5, y: 0.5 });
    expect(stroke.preview().drawing.regions).toEqual([
      { cells: ["0,0"], color: "#111111" },
      second,
      { cells: ["0,1", "1,1", "1,0"], color: RED },
    ]);

    stroke.move({ x: 1.5, y: 1.5 });
    const back = stroke.preview();
    expect(back.drawing.regions).toEqual([first, second, { cells: ["0,1", "1,1"], color: RED }]);
    expect(back.drawing.regions[0]).toBe(first);
    expect(back.selectedRegion).toBe(2);

    // Coming back to the newest cell over a hole is not a step back.
    stroke.move({ x: 2.5, y: 1.5 });
    stroke.move({ x: 1.5, y: 1.5 });
    expect(stroke.preview()).toBe(back);

    stroke.move({ x: 0.5, y: 1.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, second, { cells: ["0,1"], color: RED }]);
    stroke.move({ x: 1.5, y: 1.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, second, { cells: ["0,1", "1,1"], color: RED }]);
  });

  it("keep a cell the stroke crossed twice until it has stepped back over both crossings", () => {
    const stroke = brush({ tool: "region", layout, drawing });
    const loop: [number, number][] = [
      [0.5, 1.5],
      [1.5, 1.5],
      [1.5, 2.5],
      [0.5, 2.5],
      [0.5, 1.5],
      [1.5, 1.5],
    ];
    for (const [x, y] of loop) stroke.move({ x, y });
    const looped = { cells: ["0,1", "1,1", "1,2", "0,2"], color: RED };
    expect(stroke.preview().drawing.regions).toEqual([first, second, looped]);
    stroke.move({ x: 0.5, y: 1.5 });
    stroke.move({ x: 0.5, y: 2.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, second, looped]);
    stroke.move({ x: 1.5, y: 2.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, second, { cells: ["0,1", "1,1", "1,2"], color: RED }]);
  });

  it("select a pressed region without changing the drawing", () => {
    expect(region({}, [[0.5, 0.5]])).toEqual({ layout, drawing, selectedRegion: 0 });
    expect(region({}, [[0.5, 0.5]]).drawing).toBe(drawing);
    expect(region({ selectedRegion: 0 }, [[3.5, 0.5]]).selectedRegion).toBe(1);
    expect(region({ selectedRegion: 1 }, [[3.5, 0.5]]).drawing).toBe(drawing);
    expect(
      region({}, [
        [0.5, 0.5],
        [1.5, 0.5],
      ]).drawing,
    ).toBe(drawing);
  });

  it("extend a pressed region over free cells and other regions, whatever their colour", () => {
    const preview = region({ selectedRegion: 1 }, [
      [1.5, 0.5],
      [2.5, 0.5],
      [2.5, 2.5],
      [1.5, 2.5],
    ]);
    expect(preview.drawing.regions).toEqual([{ cells: ["0,0", "1,0", "2,0", "2,2", "1,2"], color: "#111111" }, second]);
    expect(preview.drawing.regions[1]).toBe(second);
    expect(preview.selectedRegion).toBe(0);

    const third: Region = { cells: ["3,1", "3,2"], color: "#333333" };
    const crossing = region({ drawing: drawingOf({ regions: [first, second, third] }) }, [
      [1.5, 0.5],
      [3.5, 0.5],
      [3.5, 1.5],
    ]);
    expect(crossing.drawing.regions).toEqual([
      { cells: ["0,0", "1,0", "2,0", "3,0", "3,1"], color: "#111111" },
      { cells: ["3,2"], color: "#333333" },
    ]);
    expect(crossing.selectedRegion).toBe(0);
  });

  it("follow the dragged region to its new index when a region before it is emptied", () => {
    const third: Region = { cells: ["0,2"], color: "#333333" };
    const stroke = brush({ tool: "region", layout, drawing: drawingOf({ regions: [first, second, third] }) });
    stroke.move({ x: 3.5, y: 0.5 });
    expect(stroke.preview().selectedRegion).toBe(1);
    stroke.move({ x: 1.5, y: 0.5 });
    expect(stroke.preview().selectedRegion).toBe(1);
    stroke.move({ x: 0.5, y: 0.5 });
    const preview = stroke.preview();
    expect(preview.drawing.regions).toEqual([{ cells: ["3,0", "2,0", "1,0", "0,0"], color: "#222222" }, third]);
    expect(preview.drawing.regions[1]).toBe(third);
    expect(preview.selectedRegion).toBe(0);

    stroke.move({ x: 1.5, y: 0.5 });
    expect(stroke.preview().drawing.regions).toEqual([
      { cells: ["0,0"], color: "#111111" },
      { cells: ["3,0", "2,0", "1,0"], color: "#222222" },
      third,
    ]);
    expect(stroke.preview().selectedRegion).toBe(1);
  });

  it("begin a new region on a pressed region when asked, unless Shift is held", () => {
    const preview = region({ newRegion: true, selectedRegion: 0 }, [
      [0.5, 0.5],
      [0.5, 1.5],
    ]);
    expect(preview.drawing.regions).toEqual([
      { cells: ["1,0"], color: "#111111" },
      second,
      { cells: ["0,0", "0,1"], color: RED },
    ]);
    expect(preview.drawing.regions[1]).toBe(second);
    expect(preview.selectedRegion).toBe(2);

    const replaced = region({ newRegion: true, color: "auto" }, [[3.5, 0.5]]);
    expect(replaced.drawing.regions).toEqual([first, { cells: ["3,0"], color: "auto" }]);
    expect(replaced.drawing.regions[0]).toBe(first);
    expect(replaced.selectedRegion).toBe(1);

    const free = region({ newRegion: true }, [[0.5, 2.5]]);
    expect(free.drawing.regions).toEqual([first, second, { cells: ["0,2"], color: RED }]);

    const subtracted = region({ newRegion: true, shift: true }, [[3.5, 0.5]]);
    expect(subtracted.drawing.regions).toEqual([first]);
    expect(subtracted.selectedRegion).toBeNull();
  });

  it("take cells out of a region pressed with Shift, nothing else, and keep them out when the drag returns", () => {
    const wide: Region = { cells: ["0,0", "1,0", "1,1", "0,1"], color: "#111111" };
    const preview = region({ shift: true, drawing: drawingOf({ regions: [wide, second] }) }, [
      [1.5, 0.5],
      [3.5, 0.5],
      [1.5, 0.5],
      [1.5, 2.5],
      [1.5, 0.5],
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

  it("add to the selected region from a free cell pressed with Shift, even apart from it, crossing others", () => {
    const preview = region({ shift: true, selectedRegion: 1 }, [
      [0.5, 2.5],
      [1.5, 2.5],
      [1.5, 0.5],
    ]);
    expect(preview.drawing.regions).toEqual([
      { cells: ["0,0"], color: "#111111" },
      { cells: ["3,0", "0,2", "1,2", "1,1", "1,0"], color: "#222222" },
    ]);
    expect(preview.selectedRegion).toBe(1);
  });

  it("move the selected region down an index and back as a Shift drag empties and restores a region", () => {
    const stroke = brush({ tool: "region", layout, drawing, shift: true, selectedRegion: 1 });
    stroke.move({ x: 2.5, y: 0.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, { cells: ["3,0", "2,0"], color: "#222222" }]);
    expect(stroke.preview().drawing.regions[0]).toBe(first);
    expect(stroke.preview().selectedRegion).toBe(1);

    stroke.move({ x: 0.5, y: 0.5 });
    expect(stroke.preview().drawing.regions).toEqual([{ cells: ["3,0", "2,0", "1,0", "0,0"], color: "#222222" }]);
    expect(stroke.preview().selectedRegion).toBe(0);

    stroke.move({ x: 1.5, y: 0.5 });
    stroke.move({ x: 2.5, y: 0.5 });
    expect(stroke.preview().drawing.regions).toEqual([first, { cells: ["3,0", "2,0"], color: "#222222" }]);
    expect(stroke.preview().drawing.regions[0]).toBe(first);
    expect(stroke.preview().selectedRegion).toBe(1);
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

  it("work on the sheet beyond the grid when asked, still passing over holes and places out of reach", () => {
    const beside: [number, number][] = [
      [5.5, 2.5],
      [4.5, 2.5],
    ];
    expect(region({}, beside).drawing).toBe(drawing);
    const preview = region({ sheet: true }, beside);
    expect(preview.drawing.regions).toEqual([first, second, { cells: ["5,2", "4,2"], color: RED }]);
    expect(preview.selectedRegion).toBe(2);
    expect(preview.layout).toBe(layout);

    const sheetRegion: Region = { cells: ["-1,0", "-2,0"], color: "#333333" };
    const outside = drawingOf({ regions: [first, sheetRegion] });
    // Without the sheet a press beside the grid lands on nothing.
    expect(region({ drawing: outside }, [[-0.5, 0.5]]).drawing).toBe(outside);
    const extended = region({ sheet: true, drawing: outside }, [
      [-0.5, 0.5],
      [0.5, 0.5],
    ]);
    expect(extended.drawing.regions).toEqual([
      { cells: ["1,0"], color: "#111111" },
      { cells: ["-1,0", "-2,0", "0,0"], color: "#333333" },
    ]);
    expect(extended.selectedRegion).toBe(1);
    const shrunk = region({ sheet: true, shift: true, drawing: outside }, [
      [-0.5, 0.5],
      [-1.5, 0.5],
    ]);
    expect(shrunk.drawing.regions).toEqual([first]);
    expect(shrunk.selectedRegion).toBeNull();

    expect(region({ sheet: true }, [[2.5, 1.5]]).drawing).toBe(drawing);
    expect(region({ sheet: true }, [[1000.5, 0.5]]).drawing).toBe(drawing);
    expect(region({ sheet: true }, [[0.5, -1000.5]]).drawing).toBe(drawing);
    expect(region({ sheet: true }, [[-999.5, 999.5]]).drawing.regions[2]).toEqual({
      cells: ["-1000,999"],
      color: RED,
    });
  });
});

describe("trimDrawing", () => {
  const layout = layoutOf(["3,0"], ["0,0"]);
  const label = { id: "a", x: 500, y: -500, text: "far", color: RED, size: 0.5 };
  const border = { color: RED, width: 0.1 };
  const line = { x1: -3, y1: 0.5, x2: 40, y2: 7, color: RED, width: 0.1 };

  it("returns the drawing itself when every mark has a place, on the grid or beside it", () => {
    const drawing = freeze(
      drawingOf({
        fills: { "1,0": RED, "3,0": RED, "4,0": RED, "-7,12": RED, "-1000,999": RED },
        borders: {
          "v,1,0": border,
          "h,0,1": border,
          "v,4,0": border,
          "h,3,1": border,
          "h,3,0": border,
          "v,0,0": border,
          "h,20,-20": border,
          "v,1000,0": border,
        },
        labels: [label],
        regions: [
          { cells: ["2,1", "3,0"], color: RED },
          { cells: ["5,5", "5,6"], color: "auto" },
        ],
        diagonals: { "0,1": slash(), "-1,-1": backslash() },
        lines: [line],
      }),
    );
    expect(trimDrawing(drawing, 3, 2, layout)).toBe(drawing);
    expect(trimDrawing(drawing, 3, 2, layout, layout)).toBe(drawing);
    expect(trimDrawing(freeze(drawingOf()), 3, 2, layout)).toEqual(emptyDrawing());
  });

  it("removes marks in holes and out of reach, and keeps every label and line", () => {
    const holes = layoutOf(["3,0"], ["0,0", "1,0"]);
    const kept: Region = { cells: ["2,1", "5,5"], color: "#333333" };
    const drawing = freeze(
      drawingOf({
        fills: { "0,0": RED, "1,0": RED, "2,0": GREEN, "3,0": RED, "4,0": RED, "1000,0": RED, nowhere: RED },
        borders: {
          "v,1,0": border,
          "v,0,0": border,
          "v,2,0": border,
          "v,9,9": border,
          "v,1001,0": border,
          "h,0,-1001": border,
          "x,1,1": border,
        },
        labels: [label],
        regions: [
          { cells: ["0,0", "2,0"], color: "#111111" },
          { cells: ["1,0", "0,0"], color: "#222222" },
          kept,
          { cells: [], color: "#444444" },
        ],
        diagonals: { "0,0": slash(), "2,1": backslash(), "-1,0": slash() },
        lines: [line],
      }),
    );
    const trimmed = trimDrawing(drawing, 3, 2, holes);
    expect(trimmed).toEqual({
      fills: { "2,0": GREEN, "3,0": RED, "4,0": RED },
      borders: { "v,0,0": border, "v,2,0": border, "v,9,9": border },
      labels: [label],
      regions: [{ cells: ["2,0"], color: "#111111" }, kept],
      diagonals: { "2,1": backslash(), "-1,0": slash() },
      lines: [line],
    });
    expect(trimmed.labels).toBe(drawing.labels);
    expect(trimmed.lines).toBe(drawing.lines);
    expect(trimmed.regions[1]).toBe(kept);

    const design = { ...newDesign(3, 2), layout: holes };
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

  describe("given the layout before a cut", () => {
    const before = layoutOf(["3,0", "3,1"], []);
    const after = layoutOf(["3,1"], ["0,0"]);
    const free: Region = { cells: ["6,0"], color: GREEN };
    const drawing = freeze(
      drawingOf({
        fills: { "3,0": RED, "0,0": RED, "3,1": RED, "1,1": RED, "5,0": GREEN },
        borders: {
          // Round the added cell that was cut: only the sides the grid still has a cell beside stay.
          "h,3,0": border,
          "v,4,0": border,
          "v,3,0": border,
          "h,3,1": border,
          // Round the core cell that was cut.
          "v,0,0": border,
          "v,1,0": border,
          // On the sheet, away from the cut.
          "v,7,0": border,
          "h,4,0": border,
        },
        labels: [label],
        regions: [{ cells: ["3,0", "3,1"], color: RED }, free],
        diagonals: { "3,0": slash(), "4,0": slash() },
        lines: [line],
      }),
    );

    it("takes the marks off the cells that were cut, added cells included", () => {
      const trimmed = trimDrawing(drawing, 3, 2, after, before);
      expect(trimmed).toEqual({
        fills: { "3,1": RED, "1,1": RED, "5,0": GREEN },
        borders: { "v,3,0": border, "h,3,1": border, "v,1,0": border, "v,7,0": border, "h,4,0": border },
        labels: [label],
        regions: [{ cells: ["3,1"], color: RED }, free],
        diagonals: { "4,0": slash() },
        lines: [line],
      });
      expect(trimmed.regions[1]).toBe(free);
      expect(trimmed.lines).toBe(drawing.lines);
    });

    it("keeps what sits on the sheet when the layout before is not given", () => {
      const trimmed = trimDrawing(drawing, 3, 2, after);
      expect(trimmed.fills).toEqual({ "3,0": RED, "3,1": RED, "1,1": RED, "5,0": GREEN });
      expect(trimmed.borders).toBe(drawing.borders);
      expect(trimmed.regions).toBe(drawing.regions);
      expect(trimmed.diagonals).toBe(drawing.diagonals);
    });

    it("leaves marks on the sheet alone when the shape changes elsewhere", () => {
      const sheet = freeze(
        drawingOf({
          fills: { "5,0": GREEN, "1,1": RED, "3,0": RED },
          borders: { "v,7,0": border, "h,3,0": border },
          regions: [free],
          diagonals: { "4,0": slash() },
        }),
      );
      // Cutting another cell, adding one and restoring a hole all leave these marks where they are.
      expect(trimDrawing(sheet, 3, 2, layoutOf(["3,0"], []), before)).toBe(sheet);
      expect(trimDrawing(sheet, 3, 2, layoutOf(["3,0", "3,1", "5,0"], []), before)).toBe(sheet);
      expect(trimDrawing(sheet, 3, 2, before, layoutOf(["3,0", "3,1"], ["2,0"]))).toBe(sheet);
      // A cell added where a mark already sat keeps the mark.
      expect(trimDrawing(sheet, 3, 2, layoutOf(["3,0", "3,1", "4,0"], []), before)).toBe(sheet);
    });
  });
});
