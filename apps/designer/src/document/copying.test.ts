import { describe, expect, it } from "vitest";
import { partName, spotName, type Place } from "../geometry/names";
import { sidesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { copyOf, fitted, readCopy } from "./copying";
import { keyOf, type Grid, type GridEntry, type Key, type Mark } from "./design";
import { DesignDocument } from "./document";
import { beside, firstCell, placesOf } from "./moving";
import { newDesign, rectangle, type NewClues, type Size } from "./newDesign";
import { placedOf } from "./placed";
import { writeDesign } from "./writeFile";

const LOOK = { dots: false, lines: "solid", frame: "heavy" } as const;
const fill: Mark = { look: { paint: "#ffcc00" } };
const border: Mark = { look: { ink: "#111111", width: 0.06, dash: "solid" } };
const text = (words = "5"): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: words });
const symbol: Mark = { look: { shape: "dot", ink: "auto", size: 0.3 } };
const line = (...runs: Place[][]): Mark => ({ look: { ink: "#b45309", width: 0.2, dash: "solid", ends: ["bulb", "none"] }, runs });
const area = (...cells: Place[]): Mark => ({ look: { outline: "dashes", ink: "auto", width: 0.05 }, cells });
const free = (at: Place): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "free", at });

function design(size: Size, marks: Record<Key, Mark>, clues: NewClues = { sides: [], slots: 1 }, more: Record<string, GridEntry> = {}) {
  const made = newDesign(size, LOOK, clues);
  return new DesignDocument({ ...made, grids: new Map([...made.grids, ...Object.entries(more)]), start: new Map(Object.entries(marks)) });
}
const square: Size = { kind: "square", columns: 6, rows: 6 };
const top: NewClues = { sides: [{ axis: "y", end: "start" }], slots: 3 };
const keysOf = (document: DesignDocument) => [...document.marks("start").keys()];

describe("copied marks", () => {
  it("are a design of their own, with the grids they are on and nothing else", () => {
    const marks = { "fill|g1/f:1,1": fill, "text|g1.top/f:2;1": text(), "line|#4": line(["g1/f:1,1", "g1/f:2,1"]), "text|#9": free("@3,9"), "fill|g2/f:0,0": fill, "fill|g1/f:5,5": fill };
    const other: Grid = { ...(design(square, {}).grids.get("g1") as Grid), at: [9, 0] };
    const document = design(square, marks, top, { g2: other });
    const text1 = copyOf(document, "start", ["fill|g1/f:1,1", "text|g1.top/f:2;1", "line|#4", "text|#9"]);
    const copy = readCopy(text1)!;
    expect([...copy.grids.keys()]).toEqual(["g1", "g1.top"]);
    expect([...copy.start.values()]).toEqual(expect.arrayContaining([fill, text(), marks["line|#4"], marks["text|#9"]]));
    expect(copy.start.size).toBe(4);
    expect([...copy.start.keys()].sort()).toEqual(["fill|g1/f:1,1", "line|#1", "text|#2", "text|g1.top/f:2;1"]);
    expect(copy.id).not.toBe(document.id);
    // A free mark alone is on no grid, and still reads back.
    expect(readCopy(copyOf(document, "start", ["text|#9"]))!.start.size).toBe(1);
  });

  it("are nothing when the text is something else", () => {
    for (const other of ["", "1 2 3", "{}", "[1]", JSON.stringify({ format: "logic-grids", version: 6 }), writeDesign(newDesign(square))]) expect(readCopy(other)).toBeNull();
  });

  it("go to the same grid where it still is, or else to another of its kind", () => {
    const from = design(square, { "fill|g1/f:1,1": fill, "text|g1.top/f:2;1": text() }, top);
    const copy = readCopy(copyOf(from, "start", keysOf(from)))!;
    const placed = (document: DesignDocument, near: string | null = null) => {
      const { marks, left } = fitted(copy, document.fields, near === null ? null : document.fields.get(near)!);
      return { keys: marks.map(({ key }) => key), left };
    };
    expect(placed(from)).toEqual({ keys: ["fill|g1/f:1,1", "text|g1.top/f:2;1"], left: 0 });
    // A design without clues above has no place for them.
    expect(placed(design(square, {}))).toEqual({ keys: ["fill|g1/f:1,1"], left: 1 });
    expect(placed(design({ kind: "triangle", side: 3 }, {}))).toEqual({ keys: [], left: 2 });
    const grid: Grid = { kind: "square", name: "Other", at: [20, 0], unit: 1, cells: rectangle(4, 4), gaps: [], look: LOOK };
    const block = from.grids.get("g1.top")!;
    const mixed = design({ kind: "triangle", side: 3 }, {}, undefined, { a: grid, b: { ...grid, at: [30, 0] }, "b.top": { ...block, of: "b" } as GridEntry });
    expect(placed(mixed)).toEqual({ keys: ["fill|a/f:1,1"], left: 1 });
    expect(placed(mixed, "b")).toEqual({ keys: ["fill|b/f:1,1", "text|b.top/f:2;1"], left: 0 });
    expect(placed(mixed, "b.top")).toEqual({ keys: ["fill|b/f:1,1", "text|b.top/f:2;1"], left: 0 });
  });

  it("stay on two grids when they come from two", () => {
    const grid: Grid = { kind: "square", name: "Other", at: [20, 0], unit: 1, cells: rectangle(4, 4), gaps: [], look: LOOK };
    const from = design(square, { "fill|g1/f:1,1": fill, "fill|x/f:2,2": fill }, undefined, { x: grid });
    const copy = readCopy(copyOf(from, "start", keysOf(from)))!;
    const to = design(square, {}, undefined, { y: grid });
    expect(fitted(copy, to.fields, to.fields.get("g1")!).marks.map(({ key }) => key)).toEqual(["fill|g1/f:1,1", "fill|y/f:2,2"]);
    expect(fitted(copy, design(square, {}).fields, null).marks.map(({ key }) => key)).toEqual(["fill|g1/f:1,1"]);
  });
});

describe("the cell that goes to the pointer", () => {
  const { document } = { document: design(square, {}, top) };
  const first = (marks: Record<Key, Mark>) => firstCell(document.fields, Object.entries(marks).map(([key, mark]) => ({ key, mark })));
  const [north, east, south, west] = sidesOf(document.fields.get("g1")!.lattice, "g1/f:2,3") as [Place, Place, Place, Place];

  it.each<[string, Record<Key, Mark>, Place | null]>([
    ["the cell of one mark", { "text|g1/f:2,3#4": text() }, "g1/f:2,3"],
    ["the top left one of several", { "fill|g1/f:4,1": fill, "fill|g1/f:2,3": fill, "fill|g1/f:2,1": fill }, "g1/f:2,1"],
    ["one that has a mark, where the corner has none", { "fill|g1/f:3,1": fill, "fill|g1/f:1,4": fill }, "g1/f:3,1"],
    ["the cell in a box of borders", { [keyOf("border", north)]: border, [keyOf("border", east)]: border, [keyOf("border", south)]: border, [keyOf("border", west)]: border }, "g1/f:2,3"],
    ["the cell to the right of a side", { [keyOf("border", west)]: border }, "g1/f:2,3"],
    ["the cell beneath a side", { [keyOf("symbol", north)]: symbol }, "g1/f:2,3"],
    ["the cell beneath and to the right of a corner", { "symbol|g1/v:2,3": symbol }, "g1/f:2,3"],
    ["a cell of a line", { "line|#1": line(["g1/f:3,3", "g1/f:2,3", "g1/f:2,4"]) }, "g1/f:2,3"],
    ["one of the grid, also when there are clues", { "text|g1.top/f:0;2": text(), "area|#1": area("g1/f:4,4", "g1/f:3,4") }, "g1/f:3,4"],
    ["a clue slot, when there are only clues", { "text|g1.top/f:3;0": text(), "text|g1.top/f:3;1": text() }, "g1.top/f:3;1"],
    ["none of marks off the grid", { "text|#1": free("@1,1") }, null],
  ])("is %s", (_, marks, expected) => {
    expect(first(marks)).toBe(expected);
  });
});

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("a copy beside on $name", ({ document, field, start }) => {
  const { lattice } = field;

  it("covers nothing of what is copied, and one after the other keeps to free cells", () => {
    const { fields } = document;
    const marks = [{ key: keyOf("fill", start), mark: fill }, { key: keyOf("text", spotName(start, 1)), mark: text() }, { key: keyOf("symbol", partName(start, 2, 3)), mark: symbol }];
    const seen = new Set([start]);
    let now = marks;
    for (let i = 0; i < 2; i++) {
      now = beside(fields, now, (copies) => !seen.has(placesOf(copies[0]!)[0]!))!;
      const [cell] = placesOf(now[0]!) as [Place];
      expect(seen.has(cell)).toBe(false);
      expect(field.cells.has(cell)).toBe(true);
      expect(now.flatMap(placesOf).slice(1)).toEqual([spotName(cell, 1), partName(cell, 2, 3)]);
      seen.add(cell);
    }
  });

  it("keeps a run of cells clear", () => {
    const { fields } = document;
    const cells = [start, ...lattice.axes.flatMap((axis) => lattice.step(start, axis, 1)?.cell ?? []).slice(0, 1)];
    const copy = beside(fields, cells.map((cell) => ({ key: keyOf("fill", cell), mark: fill })))!.flatMap(placesOf);
    expect(copy).toHaveLength(cells.length);
    for (const place of copy) expect(cells).not.toContain(place);
  });
});

describe("a copy beside", () => {
  it("goes beneath on triangles too, whichever way the first one points", () => {
    const { fields } = design({ kind: "triangle", side: 3 }, {});
    const read = (cell: Place) => /,(-?\d+),([LR])$/.exec(cell)!.slice(1) as [string, string];
    const cells = [...fields.get("g1")!.cells];
    for (const cell of cells) {
      const [row, hand] = read(cell);
      // Its own row is full.
      const [copy] = beside(fields, [{ key: keyOf("fill", cell), mark: fill }], ([one]) => read(placesOf(one!)[0]!)[0] !== row)!.flatMap(placesOf);
      const beneath = `${Number(row) + 1}`;
      const wanted = cells.some((other) => read(other).join() === [beneath, hand].join()) ? beneath : `${Number(row) - 1}`;
      expect(read(copy!)).toEqual([wanted, hand]);
    }
  });

  const document = design(square, {});
  const go = (...marks: [Key, Mark][]) => beside(document.fields, marks.map(([key, mark]) => ({ key, mark })))!.flatMap(placesOf);
  const box = (cell: Place) => sidesOf(document.fields.get("g1")!.lattice, cell).map((side): [Key, Mark] => [keyOf("border", side), border]);

  it("goes as far as the marks are wide, and beneath, to the left or above where there is no more room", () => {
    expect(go(["line|#1", line(["g1/f:0,0", "g1/f:1,0", "g1/f:1,1"])])).toEqual(["g1/f:2,0", "g1/f:3,0", "g1/f:3,1"]);
    expect(go(["area|#1", area("g1/f:2,0", "g1/f:5,0")])).toEqual(["g1/f:2,1", "g1/f:5,1"]);
    expect(go(["fill|g1/f:5,5", fill])).toEqual(["g1/f:4,5"]);
    // Two boxed cells share the side between them.
    expect(go(...box("g1/f:1,1"))).toEqual(box("g1/f:2,1").map(([key]) => key.slice("border|".length)));
    // What fills the grid goes beyond it.
    expect(go(["fill|g1/f:0,0", fill], ["fill|g1/f:5,5", fill])).toEqual(["g1/f:6,0", "g1/f:11,5"]);
    expect(go(["symbol|g1/v:2,2", symbol])).toEqual(["g1/v:3,2"]);
  });

  it("keeps off what is there already, and goes on to the nearest place that is free", () => {
    const one = [{ key: "fill|g1/f:1,1", mark: fill }];
    const taken = (...full: Place[]) => beside(document.fields, one, (copies) => !copies.flatMap(placesOf).some((place) => full.includes(place)))!.flatMap(placesOf);
    expect(taken("g1/f:2,1")).toEqual(["g1/f:1,2"]);
    expect(taken("g1/f:2,1", "g1/f:1,2", "g1/f:0,1")).toEqual(["g1/f:1,0"]);
    expect(taken("g1/f:2,1", "g1/f:1,2", "g1/f:0,1", "g1/f:1,0")).toEqual(["g1/f:3,1"]);
    const all = [...document.fields.get("g1")!.cells];
    // Where the rows and columns of the marks are full they go off the grid, where nothing is lost.
    expect(taken(...all)).toEqual(["g1/f:-1,1"]);
    expect(taken(...all, "g1/f:6,1", "g1/f:1,6", "g1/f:-1,1", "g1/f:1,-1")).toEqual(["g1/f:2,1"]);
  });

  it("takes marks off the grid along", () => {
    expect(placedOf(design(square, { "fill|g1/f:1,1": fill, "text|#1": free("@1.5,0") }), "start", ["fill|g1/f:1,1", "text|#1"]).length).toBe(2);
    expect(go(["fill|g1/f:1,1", fill], ["text|#1", free("@1.5,0")])).toEqual(["g1/f:2,1", "@2.5,0"]);
  });
});
