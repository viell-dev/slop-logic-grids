import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BARE, TRAYS } from "../document/clueBlocks";
import type { ClueLook, Grid, GridEntry, GridLook, Ink, Mark, Paint, TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { setFill } from "../document/fills";
import { wedgeAt } from "../document/pieces";
import { newDesign, rectangle } from "../document/newDesign";
import { toSheet } from "../geometry/fields";
import type { Point } from "../geometry/names";
import { outlineShapes } from "./areaShapes";
import { contrast, inkOn, seen } from "./contrast";
import { gridShapes, paperOf } from "./gridShapes";
import { SHEET } from "../document/inks";
import { readDesign } from "../document/readFile";
import { markOutline, markParts, markShapes, nearestText } from "./markShapes";
import { mergedLook } from "./merged";
import { pictureOf } from "./picture";
import type { Shape } from "./shapes";
import { boxOf, estimate, layText, plainText, textShapes } from "./textShapes";
import type { TextMark } from "../document/design";
import { outlineOf, pointOf, sidesOf } from "../geometry/shape";
import { previewShapes } from "./overlay";
import { crowdAt, gapsOn, openings, sceneOf } from "./scene";
import { paintShapes } from "./paintShapes";
import { fromPixel, show, stepZoom, toPixel, wheelZoom, zoomAt, type View } from "./view";

describe("the view", () => {
  const view: View = { zoom: 0.8, x: 37, y: -12 };

  it("goes from the window to the sheet and back", () => {
    const [x, y] = fromPixel(view, toPixel(view, [3.2, -1.7]));
    expect([x, y].map((value) => value.toFixed(9))).toEqual(["3.200000000", "-1.700000000"]);
  });

  it("keeps the point under the pointer while it zooms, also at the limits", () => {
    const pixel: Point = [412, 93];
    const before = fromPixel(view, pixel);
    for (const zoom of [0.0001, 0.3, 2, 1000]) {
      const after = zoomAt(view, pixel, zoom);
      expect(after.zoom).toBeGreaterThanOrEqual(0.05);
      expect(after.zoom).toBeLessThanOrEqual(8);
      fromPixel(after, pixel).forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 9));
    }
  });

  it("shows bounds in the middle, whole, and no larger than asked", () => {
    const window = { width: 1000, height: 600 };
    const wide = show({ left: -10, top: 0, right: 40, bottom: 5 }, window);
    expect(toPixel(wide, [-10, 0])[0]).toBeGreaterThan(0);
    expect(toPixel(wide, [40, 5])[0]).toBeLessThan(1000);
    expect(Math.abs(toPixel(wide, [15, 2.5])[0] - 500)).toBeLessThanOrEqual(1);
    expect(show({ left: 0, top: 0, right: 2, bottom: 2 }, window).zoom).toBe(1.4);
    expect(show({ left: 0, top: 0, right: 2, bottom: 2 }, window, 1).zoom).toBe(1);
  });

  it("goes through round steps with the buttons and undoes a turn of the wheel with the opposite one", () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.83, 1)).toBe(1);
    expect(stepZoom(8, 1)).toBe(8);
    expect(wheelZoom(wheelZoom(1, 100, false), -100, false)).toBeCloseTo(1, 9);
  });
});

describe("contrast", () => {
  it("gives black on white 21 and a colour on itself 1", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrast("#2f9c95", "#2f9c95")).toBe(1);
  });

  it("mixes see-through colours with what lies below before it compares", () => {
    expect(seen(["#00000080", "#ffffff"])).toBe("#7f7f7f");
    expect(seen(["#ffffff00"])).toBe("#fcfaf5");
    expect(inkOn(seen(["#1a203010"]))).toBe("#1a2030");
    expect(inkOn("#22335c")).toBe("#ffffff");
    expect(inkOn("#cdc7ba")).toBe("#1a2030");
  });
});

describe("what paint looks like", () => {
  const square: Point[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const all = [0, 1, 2, 3, 4, 5, 6, 7];
  const ink = "#2f9c95";

  it("covers the cell in one colour", () => {
    const [shape, ...more] = paintShapes(ink, square, all);
    expect(more).toEqual([]);
    expect(shape!.attributes.fill).toBe(ink);
    expect(shape!.attributes.d).toBe("M0 0L56 0L56 56L0 56Z");
  });

  it("does not thicken the edge of a see-through colour, where it would show", () => {
    expect(paintShapes("#2f9c9580", square, all)[0]!.attributes).not.toHaveProperty("stroke");
  });

  it("puts two colours next to each other without a gap or an overlap", () => {
    for (const from of all) {
      const parts = paintShapes({ split: [ink, "#c8452f"] }, square, all, from);
      expect(parts.map((part) => part.attributes.fill).sort()).toEqual([ink, "#c8452f"]);
    }
  });

  it("grows a pattern with the unit of the grid, so that a large cell holds no more of it", () => {
    const moves = (d: unknown) => String(d).match(/M/g)!.length;
    for (const pattern of ["dots", "cross"] as const) {
      const small = paintShapes({ pattern, ink }, square, all)[1]!;
      const large = paintShapes({ pattern, ink }, square.map(([x, y]): Point => [x * 1000, y * 1000]), all, 0, 1000)[1]!;
      expect(moves(large.attributes.d)).toBe(moves(small.attributes.d));
    }
  });

  it("keeps two colours to the piece they paint, when one of them reaches both of its ends", () => {
    // The first colour has slices 7, 0, 1 and 2. In the piece of slices 2 to 7 it has the two ends, apart.
    const parts = paintShapes({ split: [ink, "#c8452f"] }, square, [2, 3, 4, 5, 6, 7], 7);
    expect(parts.map((part) => part.attributes.fill)).toEqual([ink, ink, "#c8452f"]);
    // None of them reaches the middle of the top side, which lies outside the piece.
    expect(parts.filter((part) => /[ML]28 0[LZ]/.test(String(part.attributes.d)))).toEqual([]);
  });

  it.each<Paint>([{ pattern: "hatch", ink }, { pattern: "cross", ink }, { pattern: "dots", ink }])("lays $pattern over a tint", (paint) => {
    const [tint, lines] = paintShapes(paint, square, all);
    expect(tint!.attributes["fill-opacity"]).toBeLessThan(0.3);
    // A cell further along shows the same pattern moved with the sheet, so that it goes on.
    const next = paintShapes(paint, square.map(([x, y]): Point => [x + 3, y]), all)[1]!;
    expect(String(lines!.attributes.d).length).toBeGreaterThan(40);
    expect(String(next.attributes.d).match(/M/g)!.length).toBe(String(lines!.attributes.d).match(/M/g)!.length);
  });
});

describe("what a grid prints", () => {
  const shapes = (look: Parameters<typeof newDesign>[1], size = { kind: "square", columns: 3, rows: 2 } as const) => {
    return gridShapes(new DesignDocument(newDesign(size, look)).fields.list[0]!);
  };
  const moves = (d: unknown) => String(d).match(/M/g)!.length;

  it("is only dots at first", () => {
    const { paper, printed } = shapes(undefined);
    expect(paper).toEqual([]);
    expect(printed).toHaveLength(1);
    expect(moves(printed[0]!.attributes.d)).toBe(12);
  });

  it("is a line between every two cells, and a frame around all of them", () => {
    const { paper, printed } = shapes({ dots: false, lines: "solid", frame: "thin", paper: "#f4efe3" });
    expect(paper[0]!.attributes.fill).toBe("#f4efe3");
    const [lines, frame] = printed;
    expect(moves(lines!.attributes.d)).toBe(7);
    expect(frame!.attributes.d).toMatch(/^M0 0L56 0(L[^LZ]+){8}Z$/);
  });

  it("leaves out the half of a line or of the frame that half a border covers", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 2 }, { dots: false, lines: "solid", frame: "thin" }));
    const look = { ink: "#22335c", width: 0.1, dash: "blank" } as const;
    document.edit((draft) => {
      // The upper half of the line right of the first cell, and the right half of the frame above it.
      draft.set("start", "border|g1/h:1,0,W,0", { look });
      draft.set("start", "border|g1/h:0,0,N,1", { look });
    });
    const [lines, frame] = gridShapes(document.fields.list[0]!, openings(sceneOf(document))).printed;
    expect(lines!.attributes.d).toContain("M56 28L56 56");
    expect(lines!.attributes.d).not.toContain("M56 0L56 56");
    expect(frame!.attributes.d).toBe("M56 0L112 0L168 0L168 56L168 112L112 112L56 112L0 112L0 56L0 0L28 0");
  });

  it("makes every n-th line heavier, counted from the first printed one", () => {
    const { printed } = shapes({ dots: false, lines: "dotted", frame: "none", heavyEvery: 2 });
    expect(printed.map((shape) => moves(shape.attributes.d))).toEqual([5, 2]);
  });

  it("gives clue blocks lines between their slots, a frame round them and paper under the marks, each on its own", () => {
    const of = (look: ClueLook) => gridShapes(clues(look).document.fields.get("t")!);
    const all = of({ lines: "dotted", frame: "heavy", paper: "#ffffff" });
    expect(all.paper.map((shape) => [shape.attributes.fill, moves(shape.attributes.d)])).toEqual([["#ffffff", 1]]);
    // Four lines between three stacks of two slots, and one across each stack. The frame is one stroke round them.
    const strokes = (wanted: string) => all.printed.filter((shape) => shape.attributes.stroke === wanted).reduce((sum, shape) => sum + moves(shape.attributes.d), 0);
    expect([strokes("#b7ab94"), strokes("#1a2030")]).toEqual([7, 1]);
    expect(of({ lines: "solid", frame: "none" }).printed.every((shape) => shape.attributes.stroke === "#a7adb8")).toBe(true);
    expect(of({ lines: "solid", frame: "none" }).paper).toEqual([]);
    expect(of({ lines: "none", frame: "thin" }).printed).toHaveLength(1);
    expect(of(BARE)).toEqual({ paper: [], printed: [] });
    // Paper alone stands under each clue as a tray.
    const trays = of(TRAYS);
    expect(trays.paper.map((shape) => moves(shape.attributes.d))).toEqual([6]);
    expect(trays.printed).toEqual([]);
  });

  it("makes the lines between two stacks heavier where those of the grid are, also where a line has no stack", () => {
    const heavy = (cells: Grid["cells"], lines: GridLook["lines"] = "solid") => {
      const { document } = clues({ lines: "solid", frame: "none" }, 0, { dots: false, lines, frame: "none", heavyEvery: 2 }, cells);
      return gridShapes(document.fields.get("t")!).printed.filter((shape) => shape.attributes.stroke === "#1a2030").flatMap((shape) => segmentsOf(shape.attributes.d)).sort();
    };
    expect(heavy(rectangle(3, 2))).toEqual(["112 -112 112 -56", "112 -56 112 0"]);
    // Counted from the first line of the grid, whose second row begins one column further left.
    expect(heavy([[0, 0, 2], [1, -1, 2]])).toEqual(["56 -112 56 -56", "56 -56 56 0"]);
    expect(heavy(rectangle(3, 2), "none")).toEqual([]);
  });

  it("leaves the line of a clue block open under a border, also where the block stands on the rim of its grid", () => {
    const { document, lines } = clues({ lines: "solid", frame: "thin" }, 0.12);
    const { lattice } = document.fields.get("t")!;
    const all = lines();
    const draw = (side: string) => {
      document.edit((draft) => draft.set("start", `border|${side}`, { look: { ink: "auto", width: 0.1, dash: "blank" } }));
      const now = lines();
      document.undo();
      return all.filter((line) => !now.includes(line));
    };
    // Between two stacks, and the end of a stack, which is a part of the frame.
    expect(draw("t/e:1;0,L")).toEqual(["56 -6.72 56 -62.72"]);
    expect(draw("t/e:1;1,A")).toEqual(["112 -118.72 56 -118.72"]);
    // The inner side of the first slot goes by the name of the grid's rim.
    expect(sidesOf(lattice, "t/f:1;0")).toContain("g/e:1,0,N");
    expect(draw("g/e:1,0,N")).toEqual(["112 -6.72 56 -6.72"]);
    expect(draw("g/e:1,1,N")).toEqual([]);
  });
});

/** The straight pieces of a path, each as its two ends, the one that sorts first before the other. */
const segmentsOf = (d: unknown): string[] =>
  String(d).split(/(?=M)/).flatMap((part) => {
    const points = part.replace("Z", "").slice(1).split("L");
    if (part.endsWith("Z")) points.push(points[0]!);
    return points.slice(1).map((point, i) => [points[i]!, point].sort().join(" "));
  });

/** A 3 × 2 grid with a clue block on top, two slots deep, and the pieces of its lines. */
function clues(look: ClueLook, gap = 0, own: GridLook = { dots: true, lines: "none", frame: "none" }, cells = rectangle(3, 2)) {
  const design = newDesign({ kind: "square", columns: 3, rows: 2 });
  design.grids = new Map<string, GridEntry>([
    ["g", { kind: "square", name: "", at: [0, 0], unit: 1, cells, gaps: [], look: own }],
    ["t", { kind: "clues", name: "", of: "g", axis: "y", end: "start", depth: 2, slot: 1, gap, shifts: true, look }],
  ]);
  const document = new DesignDocument(design);
  const lines = () => gridShapes(document.fields.get("t")!, openings(sceneOf(document))).printed.flatMap((shape) => segmentsOf(shape.attributes.d));
  return { document, lines };
}

describe("the lines under texts, and under the marks on a corner", () => {
  /** A ruled 3 × 2 grid with some marks, and its printed lines: a side is 56 long, from 0 0 to 168 112. */
  const ruled = (marks: Record<string, Mark>) => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 2 }, { dots: false, lines: "solid", frame: "thin" }));
    document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
    const scene = sceneOf(document);
    const near = (side: string) => gapsOn(scene, side).map((stretch) => stretch.map((end) => Number(end.toFixed(4))));
    const shapes = (key: string) => markShapes(scene, key, document.marks("start").get(key)!)!.shapes;
    return { lines: String(gridShapes(document.fields.list[0]!, openings(scene)).printed[0]!.attributes.d), near, shapes };
  };
  const text = (value: string, look: Partial<TextLook> = {}): Mark => ({ look: { ink: "#22335c", size: 0.5, weight: 400, face: "sans", ...look }, text: value });
  const dot = (line?: "keep"): Mark => ({ look: { shape: "dot", ink: "#22335c", size: 0.3, ...(line ? { line } : {}) } });

  it("opens the line under a text on a side, 0.05 of a cell beyond its letters", () => {
    // Upright on an upright side, the 7 takes 0.4 of it, the height of its letters at size 0.5.
    const { lines, near } = ruled({ "text|g1/e:1,0,W": text("7") });
    expect(near("g1/e:1,0,W")).toEqual([[0.25, 0.75]]);
    expect(lines).toContain("M56 0L56 14M56 42L56 56");
  });

  it("opens every line that meets at a corner as far as a ringed number there reaches, and a border too", () => {
    const { lines, near, shapes } = ruled({ "text|g1/v:2,1": text("3", { backing: "ring" }), "border|g1/e:2,0,W": { look: { ink: "#c8452f", width: 0.1, dash: "solid" } } });
    // The ring is 0.287 across from its middle, and 0.05 more stays open.
    const reach = 0.337;
    for (const side of ["g1/e:2,1,W", "g1/e:2,1,N"]) expect(near(side)).toEqual([[0, reach]]);
    for (const side of ["g1/e:2,0,W", "g1/e:1,1,N"]) expect(near(side)).toEqual([[1 - reach, 1]]);
    expect(lines).toContain("M56 56L93.13 56M130.87 56L168 56");
    expect(lines).toContain("M112 74.87L112 112");
    // The border stops short of the gap by half its width as well, so that its end stays out of it.
    expect(shapes("border|g1/e:2,0,W").map((shape) => shape.attributes.d)).toEqual(["M112 0L112 34.33"]);
  });

  it("opens the lines at a corner as far as the box of a text without a backing, which is wider than it is high", () => {
    const { near } = ruled({ "text|g1/v:1,1": text("12") });
    // 12 is 0.58 wide and 0.4 high at size 0.5.
    expect(near("g1/e:1,1,N")).toEqual([[0, 0.34]]);
    expect(near("g1/e:1,1,W")).toEqual([[0, 0.25]]);
  });

  it("opens the lines at a corner around a symbol, unless the symbol keeps them", () => {
    expect(ruled({ "symbol|g1/v:1,1": dot() }).near("g1/e:1,1,W")).toEqual([[0, 0.2]]);
    expect(ruled({ "symbol|g1/v:1,1": dot("keep") }).near("g1/e:1,1,W")).toEqual([]);
  });
});

describe("the total of a cage", () => {
  /** A cage with round corners over two cells, its total on a spot of the first, and other marks. */
  const caged = (marks: Record<string, Mark> = {}) => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 }));
    const total: TextMark = { look: { ink: "#1a2030", size: 0.3, weight: 400, face: "sans", backing: "halo" }, text: "15" };
    document.edit((draft) => {
      draft.set("start", "area|#1", { look: { outline: "dashes", ink: "#1a2030", width: 0.04, round: true }, cells: ["g1/f:1,1", "g1/f:2,1"] });
      draft.set("start", "text|g1/f:1,1#0", total);
      for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark);
    });
    const scene = sceneOf(document);
    const field = document.fields.list[0]!;
    const laid = layText(field, "g1/f:1,1#0", total, [total], undefined, crowdAt(scene, "start", field, "g1/f:1,1#0"));
    const stretches = markParts(scene, "area|#1", document.marks("start").get("area|#1")!)!.shapes.map(({ attributes }) => attributes);
    return { field, laid, stretches, outline: stretches.map(({ d }) => d).join("") };
  };
  const ring: Mark = { look: { ink: "#1a2030", size: 0.4, weight: 400, face: "sans", backing: "ring" }, text: "2" };
  const dot = (line?: "keep"): Mark => ({ look: { shape: "dot", ink: "#1a2030", size: 0.3, ...(line ? { line } : {}) } });

  it("stands on its spot, and beside a mark on the corner it moves toward the middle of the cell until it is 0.06 clear", () => {
    const { field, laid } = caged();
    expect(laid.at).toEqual(pointOf(field.lattice, "g1/f:1,1#0"));
    const beside = caged({ "text|g1/v:1,1": ring }).laid;
    const [left, top] = boxOf(beside)[0]!;
    // The ring reaches 0.2296 from the corner, which is at 1, 1.
    expect(Math.hypot(left - 1, top - 1)).toBeCloseTo(0.2296 + 0.06, 3);
    expect(beside.at[0] - laid.at[0]).toBeCloseTo(beside.at[1] - laid.at[1], 6);
  });

  it("opens the outline of its cage, round corners too, and so does a mark on a corner unless it keeps the lines", () => {
    const { outline } = caged();
    // Without the total the outline would be one closed path.
    expect(outline).not.toMatch(/Z$/);
    expect(outline.match(/M/g)).toHaveLength(1);
    expect(caged({ "symbol|g1/v:2,2": dot() }).outline.match(/M/g)).toHaveLength(2);
    expect(caged({ "symbol|g1/v:2,2": dot("keep") }).outline).toBe(outline);
  });

  it("leaves whole dashes on every stretch of the outline, and no speck at an end", () => {
    const rim: Point[] = [[0, 0], [2, 0], [2, 1], [0, 1]];
    const boxes: Point[][] = [[[-1, -1], [0.4, -1], [0.4, 0.4], [-1, 0.4]], [[1.7, 0.7], [3, 0.7], [3, 2], [1.7, 2]]];
    const shapes = outlineShapes({ outline: "dashes", ink: "auto", width: 0.04 }, { rims: [rim], inner: 0.5, unit: 1 }, "#1a2030", boxes);
    const counts = shapes.map(({ attributes }) => {
      const points = String(attributes.d).slice(1).split("L").map((point) => point.split(" ").map(Number) as [number, number]);
      const length = points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0);
      const [dash, gap] = String(attributes["stroke-dasharray"]).split(" ").map(Number) as [number, number];
      return length / (dash + gap);
    });
    expect(counts).toHaveLength(2);
    for (const count of counts) expect(count).toBeCloseTo(Math.round(count), 2);
  });
});

describe("texts", () => {
  const look = { ink: "auto", size: 0.6, weight: 400, face: "sans" } as const;
  const mark = (text: string): TextMark => ({ look, text });
  const document = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 }));
  const field = document.fields.list[0]!;
  const cell = field.lattice.cell(1, 1);

  it("draws signs that have an emoji form as plain text, unless the emoji form was typed", () => {
    expect(plainText("➡1#→")).toBe("➡\uFE0E1#→");
    expect(plainText("❤\uFE0F ❤")).toBe("❤\uFE0F ❤\uFE0E");
    expect(plainText("😀 ★ ✔")).toBe("😀 ★ ✔\uFE0E");
  });

  it("wraps a long text and shrinks it until it fits inside its cell", () => {
    const laid = layText(field, cell, mark("a few words of text"), undefined, estimate);
    expect(laid.lines.length).toBeGreaterThan(1);
    expect(laid.size).toBeLessThan(0.6);
    const [[left, top], , [right, bottom]] = boxOf(laid) as [Point, Point, Point, Point];
    const [[x0, y0], , [x1, y1]] = outlineOf(field.lattice, cell) as Point[] as [Point, Point, Point];
    expect([left > x0, top > y0, right < x1, bottom < y1]).toEqual([true, true, true, true]);
  });

  it("stands the texts of a side in a row, which shrinks to the side", () => {
    const [a, b] = field.lattice.corners(cell);
    const side = field.lattice.side(a!, b!)!;
    const row = [mark("12"), mark("345")];
    const [first, second] = row.map((one) => layText(field, side, one, row, estimate));
    expect(first!.at[0]).toBeLessThan(second!.at[0]);
    expect(first!.at[1]).toBeCloseTo(second!.at[1]);
    const ends = [boxOf(first!)[0]![0], boxOf(second!)[1]![0]];
    expect(ends[1]! - ends[0]!).toBeLessThanOrEqual(0.9 + 1e-9);
  });

  it("picks black or white for Auto ink by what is under the text", () => {
    const own = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 1 }));
    const { lattice } = own.fields.list[0]!;
    const [dark, light] = [lattice.cell(0, 0), lattice.cell(0, 1)];
    own.edit((draft) => draft.set("start", `fill|${dark}`, { look: { paint: "#1a2030" } }));
    const scene = sceneOf(own);
    const fillOf = (place: string) => JSON.stringify(markShapes(scene, `text|${place}`, mark("5"))!.shapes).match(/"fill":"(#[0-9a-f]+)"/)?.[1];
    expect(fillOf(dark)).toBe("#ffffff");
    expect(fillOf(light)).not.toBe("#ffffff");
  });

  it("draws a halo of paper, and a dark one around white Auto ink on a dark fill", () => {
    const own = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 1 }));
    const { lattice } = own.fields.list[0]!;
    const [dark, light] = [lattice.cell(0, 0), lattice.cell(0, 1)];
    own.edit((draft) => draft.set("start", `fill|${dark}`, { look: { paint: "#1a2030" } }));
    const scene = sceneOf(own);
    const haloed = { ...mark("5"), look: { ...look, backing: "halo" } } as const;
    const letters = (place: string) => markShapes(scene, `text|${place}`, haloed)!.shapes.find((shape) => shape.tag === "text")!.attributes;
    expect(letters(dark).fill).toBe("#ffffff");
    expect(contrast(letters(dark).stroke as Ink, "#ffffff")).toBeGreaterThan(4.5);
    expect(letters(light).stroke).toBe(paperOf(own.fields.list[0]!, light) ?? SHEET);
  });

  it("picks Auto ink by the backing that is drawn: a disc of a free text, and no Place on a side", () => {
    const scene = sceneOf(document);
    const dark = { ...look, backing: "disc", backingPaint: "#1a2030" } as const;
    const free = markShapes(scene, "text|#1", { look: dark, text: "Hi", at: "@1,4" })!.shapes;
    const letters = (shapes: Shape[]) => shapes.flatMap((shape) => [shape, ...(shape.children ?? [])]).find((shape) => shape.tag === "text")!;
    expect(letters(free).attributes.fill).toBe("#ffffff");
    const [a, b] = field.lattice.corners(cell);
    const side = field.lattice.side(a!, b!)!;
    const onSide = markShapes(scene, `text|${side}`, { look: { ...dark, backing: "place" }, text: "5" })!.shapes;
    expect(onSide).toHaveLength(1);
    expect(letters(onSide).attributes.fill).not.toBe("#ffffff");
  });

  it("makes room in a row for the rings of its texts", () => {
    const [a, b] = field.lattice.corners(cell);
    const side = field.lattice.side(a!, b!)!;
    const ringed = (text: string): TextMark => ({ look: { ...look, backing: "ring" }, text });
    const row = [ringed("1"), ringed("2")];
    const [first, second] = row.map((one) => textShapes(layText(field, side, one, row, estimate), one, "#1a2030", { toSheet: (p) => p, unit: 1, paper: "#ffffff" }));
    const ring = (shapes: Shape[]) => {
      const [x, y, r] = shapes[0]!.attributes.d!.toString().match(/-?[\d.]+/g)!.map(Number) as [number, number, number];
      return { x: x + r, r };
    };
    // A ring's path starts at its leftmost point and goes round with its radius.
    const [left, right] = [ring(first!), ring(second!)];
    expect(right.x - left.x).toBeGreaterThanOrEqual(left.r + right.r - 1e-9);
  });

  it("turns a text on a backing of its place without turning the backing", () => {
    const turned: TextMark = { look: { ...look, backing: "place", backingPaint: "#c8452f" }, text: "5", turn: 45 };
    const shapes = markShapes(sceneOf(document), `text|${cell}`, turned)!.shapes;
    expect(shapes[0]!.tag).toBe("path");
    expect(shapes.at(-1)!.attributes.transform).toMatch(/^rotate\(45 /);
    expect(JSON.stringify(shapes.at(-1))).not.toContain("#c8452f");
  });

  it("lies on the fills with a backing of its place, where the Auto ink of a border shows on it, also without a character", () => {
    const own = new DesignDocument(newDesign({ kind: "square", columns: 1, rows: 1 }));
    const inkOfBorder = (backingPaint: Ink) => {
      own.edit((draft) => {
        draft.set("start", "fill|g1/f:0,0", { look: { paint: "#ffffff" } });
        draft.set("start", "text|g1/f:0,0", { look: { ...look, backing: "place", backingPaint }, text: "" });
      });
      const under = markParts(sceneOf(own), "text|g1/f:0,0", own.get("start", "text|g1/f:0,0")!, "start")!;
      expect([under.under.length, under.shapes.length]).toEqual([1, 0]);
      const border: Mark = { look: { ink: "auto", width: 0.1, dash: "solid" } };
      return JSON.stringify(markShapes(sceneOf(own), "border|g1/r:0,0,0", border)!.shapes).match(/"stroke":"(#[0-9a-f]+)"/)?.[1];
    };
    expect(inkOfBorder("#1a2030")).toBe("#ffffff");
    expect(inkOfBorder("#f2d36b")).not.toBe("#ffffff");
  });

  it("leaves a strip between two clues that fill their slots, and none between two cells", () => {
    const { document: own } = clues(BARE);
    const reach = (place: string) => {
      const shape = markShapes(sceneOf(own), `text|${place}`, { look: { ...look, backing: "place", backingPaint: "#1a2030" }, text: "" })!.shapes[0]!;
      const across = String(shape.attributes.d).match(/-?[\d.]+/g)!.map(Number).filter((_, i) => i % 2 === 0);
      return [Math.min(...across), Math.max(...across)] as const;
    };
    expect(reach("t/f:1;0")[0] - reach("t/f:0;0")[1]).toBeCloseTo(0.03 * 56 + 1.2, 1);
    expect(reach("g/f:1,0")[0] - reach("g/f:0,0")[1]).toBe(0);
  });

  it("finds the text of a row nearest to a point, among the texts of the drawing asked for", () => {
    const own = new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 }));
    const { lattice } = own.fields.list[0]!;
    const [a, b] = lattice.corners(cell) as [string, string];
    const side = lattice.side(a, b)!;
    own.edit((draft) => draft.set("start", `text|${side}`, mark("1")), "start");
    own.edit((draft) => {
      draft.set("end", `text|${side}`, mark("2"));
      draft.set("end", `text|${side}~1`, mark("3"));
    }, "end");
    const nearest = [a, b].map((corner) => nearestText(own, "end", side, toSheet(own.fields.list[0]!, lattice.point(corner, cell))));
    expect(new Set(nearest)).toEqual(new Set([`text|${side}`, `text|${side}~1`]));
    expect(nearestText(own, "start", side, toSheet(own.fields.list[0]!, lattice.point(b, cell)))).toBe(`text|${side}`);
  });
});

describe("marks on places that are not there", () => {
  it("keeps a border on a clue line that the grid does not have, and draws everything else", () => {
    const file = JSON.parse(readFileSync(new URL("../../examples/gaps-and-clues.json", import.meta.url), "utf8"));
    // The grid has seven columns, so there is no clue line above an eighth one.
    file.start["border|g1.top/e:8;0,A"] = { look: "l1" };
    const document = new DesignDocument(readDesign(JSON.stringify(file)));
    expect(markOutline(document.fields, "border|g1.top/e:8;0,A")).toEqual([]);
    expect(pictureOf(document).length).toBeGreaterThan(0);
    expect(document.marks("start").has("border|g1.top/e:8;0,A")).toBe(true);
  });
});

describe("the look at the next mark", () => {
  it("shows the mark faintly, and paler paint where a click would only erase", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
    const scene = sceneOf(document);
    const { lattice } = document.fields.list[0]!;
    const cell = lattice.cell(0, 0);
    const read = (key: string) => document.marks("start").get(key);
    const drawing = setFill(read, lattice, cell, { look: { paint: "#22335c" } });
    const [added] = previewShapes(scene, drawing, cell).shapes;
    expect(added!.attributes.opacity).toBeLessThan(0.5);
    expect(added!.children).toEqual(markShapes(scene, `fill|${cell}`, { look: { paint: "#22335c" } })!.shapes);
    document.edit((draft) => drawing.forEach(({ key, value }) => draft.set("start", key, value)));
    const [erased] = previewShapes(scene, setFill(read, lattice, cell, undefined), cell).shapes;
    expect(erased!.attributes).toMatchObject({ fill: "#fcfaf5", "fill-opacity": 0.55 });
  });

  it("keeps the number of a clue as it is where a click would only take its paint off", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
    const look = { ink: "auto", size: 0.6, weight: 700, face: "sans" } as const;
    document.edit((draft) => draft.set("start", "text|g1/f:0,0", { look: { ...look, backing: "place", backingPaint: "#22335c" }, text: "3" }));
    const scene = sceneOf(document);
    const bare = { look, text: "3" };
    const [pale, ...number] = previewShapes(scene, [{ key: "text|g1/f:0,0", value: bare }], "g1/f:0,0").shapes;
    expect(pale!.attributes).toMatchObject({ fill: "#fcfaf5", "fill-opacity": 0.55 });
    expect(number).toEqual(markShapes(scene, "text|g1/f:0,0", bare)!.shapes);
  });

  it("shows a symbol faintly in the corner of a cell, and paler where a click would take it away", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
    const scene = sceneOf(document);
    const spot = "g1/f:0,0#0";
    const dot: Mark = { look: { shape: "circle", ink: "#1a1a1a", size: 0.24 } };
    const key = `symbol|${spot}`;
    const [added] = previewShapes(scene, [{ key, value: dot }], spot).shapes;
    expect(added!.children).toEqual(markShapes(scene, key, dot)!.shapes);
    expect(added!.attributes.opacity).toBeLessThan(0.5);
    document.edit((draft) => draft.set("start", key, dot));
    const { shapes: [going], hides } = previewShapes(sceneOf(document), [{ key, value: undefined }], spot);
    expect(hides).toEqual([key]);
    expect(going!.children).toEqual(added!.children);
    expect(going!.attributes.opacity).toBeLessThan(added!.attributes.opacity as number);
  });

  it("shows only what a click does to its own piece, not the rest of the fill that it writes again", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 2, rows: 2 }));
    const scene = sceneOf(document);
    const { lattice } = document.fields.list[0]!;
    const cell = lattice.cell(0, 0);
    const read = (key: string) => document.marks("start").get(key);
    document.edit((draft) => draft.set("start", `fill|${cell}`, { look: { paint: "#22335c" } }));
    const piece = wedgeAt(lattice, cell, [0.5, 0.1]);
    // Taking the piece out of the fill writes the rest again in its paint. The piece grows pale.
    const erasing = setFill(read, lattice, piece, undefined);
    expect(erasing.some(({ value }) => value !== undefined)).toBe(true);
    const [pale] = previewShapes(scene, erasing, piece).shapes;
    expect(pale!.attributes).toMatchObject({ "fill-opacity": 0.55 });
    // Another paint shows on the piece alone.
    const [faint] = previewShapes(scene, setFill(read, lattice, piece, { look: { paint: "#2f9c95" } }), piece).shapes;
    expect(faint!.children).toEqual(markShapes(scene, `fill|${piece}`, { look: { paint: "#2f9c95" } })!.shapes);
  });
});

describe("paths that marks share", () => {
  const scene = sceneOf(new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 1 })));
  const fill = (cell: string, paint: Paint) => markShapes(scene, `fill|g1/f:${cell}`, { look: { paint } })!.shapes;
  const border = (edge: string, ink: Ink) => markShapes(scene, `border|g1/e:${edge}`, { look: { ink, width: 0.1, dash: "solid" } })!.shapes;

  it("are for fills and borders of one path that look the same, whatever their outlines", () => {
    expect(mergedLook("fill|g1/f:0,0", fill("0,0", "#22335c"))).not.toBeNull();
    expect(mergedLook("fill|g1/f:0,0", fill("0,0", "#22335c"))).toBe(mergedLook("fill|g1/f:1,0", fill("1,0", "#22335c")));
    expect(mergedLook("fill|g1/f:0,0", fill("0,0", "#22335c"))).not.toBe(mergedLook("fill|g1/f:1,0", fill("1,0", "#2f9c95")));
    expect(mergedLook("border|g1/e:1,0,W", border("1,0,W", "#22335c"))).not.toBeNull();
    expect(mergedLook("border|g1/e:1,0,W", border("1,0,W", "#22335c"))).toBe(mergedLook("border|g1/e:2,0,W", border("2,0,W", "#22335c")));
  });

  it("are not for texts, marks of several shapes, or keys that a list of keys could not hold", () => {
    const path = (d: string): Shape => ({ tag: "path", attributes: { d } });
    expect(mergedLook("text|g1/f:0,0", [path("M0 0")])).toBeNull();
    expect(mergedLook("fill|g1/f:0,0", [path("M0 0"), path("M1 1")])).toBeNull();
    expect(mergedLook("fill|g1/f:0,0", [{ tag: "g", attributes: {}, children: [path("M0 0")] }])).toBeNull();
    expect(mergedLook("fill|g1/f:0 0", [path("M0 0")])).toBeNull();
  });
});
