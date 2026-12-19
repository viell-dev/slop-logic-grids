import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyOf, kindOf, placeOf, type Key, type LineMark, type Mark, type SymbolLook, type TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { compareKeys } from "../document/writeFile";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { toField, toSheet } from "../geometry/fields";
import { halfName, partName, spokeName, spotName, type Place, type Point } from "../geometry/names";
import { centreOf, middle, pointOf, sidesOf } from "../geometry/shape";
import { chance, samples } from "../testing/kinds";
import { awayFrom, bodiesOf } from "./bodies";
import { borderLines } from "./borderShapes";
import { marksAt, marksIn } from "./hits";
import { heightOf } from "./layers";
import { sceneOf } from "./scene";

const REACH = 0.07;
const at = (document: DesignDocument, p: Point, reach = REACH) => marksAt(document, sceneOf(document), "start", p, reach);
const write = (document: DesignDocument, marks: Record<Key, Mark>) =>
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });

const fill: Mark = { look: { paint: "#ffcc00" } };
const border: Mark = { look: { ink: "#111111", width: 0.06, dash: "solid" } };
const letters: TextLook = { ink: "auto", size: 0.6, weight: 400, face: "sans" };
const text = (words = "5", look: Partial<TextLook> = {}): Mark => ({ look: { ...letters, ...look }, text: words });
const symbol = (look: Partial<SymbolLook> = {}): Mark => ({ look: { shape: "dot", ink: "auto", size: 0.3, ...look } });
const line = (...runs: Place[][]): LineMark => ({ look: { ink: "#b45309", width: 0.2, dash: "solid", ends: ["bulb", "none"] }, runs });
const area = (cells: Place[], outline: "dashes" | "none" = "dashes", wash?: "#eeeeee"): Mark => ({ look: { outline, ink: "auto", width: 0.05, ...(wash ? { wash } : {}) }, cells });

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("the marks at a point of $name", ({ document, field, start }) => {
  const { lattice } = field;
  const on = (p: Point) => toSheet(field, p);

  it("finds a mark of each sort on each sort of place", () => {
    const [side, other] = sidesOf(lattice, start) as [Place, Place];
    const corner = lattice.corners(start)[0]!;
    const marks: Record<Key, Mark> = {
      [keyOf("fill", start)]: fill, [keyOf("border", side)]: border, [keyOf("border", halfName(other, 0))]: border, [keyOf("border", spokeName(start, 0))]: border,
      [keyOf("text", spotName(start, 1))]: text("2", { size: 0.2 }), [keyOf("text", partName(start, 2, 3))]: text("3", { size: 0.2 }),
      [keyOf("symbol", corner)]: symbol(), "line|#1": line([start, corner]), "area|#2": area([start]),
    };
    write(document, marks);
    for (const key of Object.keys(marks).filter((one) => !one.includes("|#"))) {
      const place = placeOf(key);
      // Along a gap a border is drawn on both of its edges, and the middle between them is no part of it.
      const points = kindOf(key) === "border" ? borderLines(field, place).map(([a, b]) => middle(a, b)) : [on(pointOf(lattice, place))];
      for (const p of points) expect(at(document, p).under, key).toContain(key);
    }
    const inside = at(document, on(centreOf(lattice, start)));
    expect(inside.cell).toBe(start);
    expect(inside.under).toEqual(["border|" + spokeName(start, 0), "line|#1", "fill|" + start, "area|#2"]);
    // The cell holds its own marks, and those on its sides and corners are there only under the pointer.
    expect(new Set(inside.here)).toEqual(new Set(Object.keys(marks).filter((key) => key !== keyOf("border", side) && key !== keyOf("border", halfName(other, 0)) && key !== keyOf("symbol", corner))));
    document.undo();
  });
});

describe("the marks at a point", () => {
  const sheet = () => new DesignDocument(newDesign({ kind: "square", columns: 6, rows: 6 }, { dots: false, lines: "solid", frame: "heavy" }, { sides: [], slots: 1 }));
  const point = (document: DesignDocument, x: number, y: number) => toSheet(document.fields.get("g1")!, [x, y]);

  it("misses none that a look at every mark of the design would find", () => {
    const examples = ["../../../../docs/plans/example-design.json", "../../examples/gaps-and-clues.json"];
    for (const name of examples) {
      const document = new DesignDocument(readDesign(readFileSync(new URL(name, import.meta.url), "utf8")));
      const scene = sceneOf(document);
      const bodies = [...document.marks("start")].map(([key, mark]) => ({ key, bodies: bodiesOf(scene, "start", key, mark) }));
      const random = chance(7);
      const field = document.fields.list[0]!;
      for (let i = 0; i < 400; i++) {
        const p = toSheet(field, [random() * 14 - 3, random() * 14 - 3]);
        const found = bodies.filter((one) => one.bodies.some((body) => awayFrom(body, p) <= REACH)).map(({ key }) => key);
        expect([...at(document, p).under].sort(), `${name} at ${toField(field, p)}`).toEqual(found.sort());
      }
    }
  });

  it("lists them from the top, in the order in which the sheet draws", () => {
    const document = sheet();
    write(document, {
      "fill|g1/f:1,1": fill, "text|g1/f:1,1": text(), "symbol|g1/f:1,1": symbol({ size: 0.8 }), "line|#3": line(["g1/f:0,1", "g1/f:1,1"]), "line|#4": line(["g1/f:1,1", "g1/f:2,1"]),
      "area|#5": area(["g1/f:1,1", "g1/f:2,1"]), "area|#6": area(["g1/f:1,1"], "none", "#eeeeee"), "text|g1/f:1,1~1": text("6"),
    });
    const { under, here } = at(document, point(document, 1.5, 1.5));
    expect(under).toEqual(["text|g1/f:1,1~1", "text|g1/f:1,1", "symbol|g1/f:1,1", "line|#4", "line|#3", "fill|g1/f:1,1", "area|#6", "area|#5"]);
    // In the list a cage stands where its outline lies, above the fill.
    expect(here).toEqual(["text|g1/f:1,1~1", "text|g1/f:1,1", "symbol|g1/f:1,1", "line|#4", "line|#3", "area|#5", "fill|g1/f:1,1", "area|#6"]);
    // On its outline the cage comes before the fill.
    expect(at(document, point(document, 1.1, 1.9)).under.slice(0, 2)).toEqual(["area|#5", "fill|g1/f:1,1"]);
    const order = here.map((key) => Math.floor(heightOf(bodiesOf(sceneOf(document), "start", key, document.get("start", key)!)[0]!.layer)));
    expect(order).toEqual([...order].sort((a, b) => b - a));
  });

  it("takes something thin from a little way off, and letters and paint only where they are", () => {
    const document = sheet();
    write(document, { "border|g1/e:2,1,W": border, "fill|g1/f:1,1": fill, "text|g1/f:1,1": text("1"), "symbol|g1/v:2,2": symbol() });
    expect(at(document, point(document, 1.91, 1.5)).under).toEqual(["border|g1/e:2,1,W", "fill|g1/f:1,1"]);
    expect(at(document, point(document, 1.88, 1.5)).under).toEqual(["fill|g1/f:1,1"]);
    expect(at(document, point(document, 1.5, 1.5)).under[0]).toBe("text|g1/f:1,1");
    expect(at(document, point(document, 1.15, 1.15)).under).toEqual(["fill|g1/f:1,1"]);
    // Nearer ones come first among those of one sort.
    write(document, { "border|g1/e:2,2,N": border, "symbol|g1/v:2,2": undefined as never });
    expect(at(document, point(document, 2.04, 1.95)).under[0]).toBe("border|g1/e:2,1,W");
    expect(at(document, point(document, 2.06, 1.98)).under[0]).toBe("border|g1/e:2,2,N");
  });

  it("takes a clue without a number by its paint, and one with a number by both", () => {
    const document = sheet();
    const place: Partial<TextLook> = { backing: "place", backingPaint: "#33691e" };
    write(document, { "text|g1/f:1,1": text("", place), "text|g1/f:2,1": text("5", place), "fill|g1/f:1,1": fill, "line|#1": line(["g1/f:1,1", "g1/f:2,1"]) });
    expect(at(document, point(document, 1.1, 1.1)).under).toEqual(["text|g1/f:1,1", "fill|g1/f:1,1"]);
    // Its paint lies under a line, and its number above.
    expect(at(document, point(document, 1.5, 1.5)).under).toEqual(["line|#1", "text|g1/f:1,1", "fill|g1/f:1,1"]);
    expect(at(document, point(document, 2.5, 1.5)).under).toEqual(["text|g1/f:2,1", "line|#1"]);
    expect(at(document, point(document, 2.1, 1.1)).under).toEqual(["text|g1/f:2,1"]);
  });

  it("follows a turned text, and finds a free one off the grid", () => {
    const document = sheet();
    const long = text("turned", { size: 0.3 });
    write(document, { "text|#1": { ...long, at: "@-3,2" } as Mark, "text|#2": { ...long, at: "@-3,5", turn: 90 } as Mark });
    const keys = (x: number, y: number) => at(document, [x, y]);
    expect(keys(-3.4, 2)).toEqual({ cell: null, under: ["text|#1"], here: ["text|#1"] });
    expect(keys(-3, 2.4).under).toEqual([]);
    expect(keys(-3, 5.4).under).toEqual(["text|#2"]);
    expect(keys(-3.4, 5).under).toEqual([]);
  });
});

describe("the marks in a box", () => {
  it("takes what has its middle in the box, and lines and areas that are in it with every cell", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 6, rows: 6 }, { dots: false, lines: "solid", frame: "heavy" }, { sides: [], slots: 1 }));
    write(document, {
      "fill|g1/f:1,1": fill, "fill|g1/f:4,4": fill, "border|g1/e:2,1,W": border, "text|g1/f:2,2": text(), "text|#9": { ...text(), at: "@-5,-5" } as Mark,
      "line|#1": line(["g1/f:1,1", "g1/f:2,1"]), "line|#2": line(["g1/f:1,1", "g1/f:1,2", "g1/f:1,3"]), "area|#3": area(["g1/f:1,1", "g1/f:2,2"]), "area|#4": area(["g1/f:2,2", "g1/f:3,2"]),
    });
    const field = document.fields.get("g1")!;
    const box = (a: Point, b: Point) => marksIn(document.fields, document.marks("start"), toSheet(field, a), toSheet(field, b));
    const expected = ["area|#3", "border|g1/e:2,1,W", "fill|g1/f:1,1", "line|#1", "text|g1/f:2,2"];
    expect(box([1.2, 1.2], [2.7, 2.7])).toEqual(expected);
    expect(box([2.7, 1.2], [1.2, 2.7])).toEqual(expected);
    expect(box([-99, -99], [99, 99])).toEqual([...document.marks("start").keys()].sort(compareKeys));
    expect(new Set(box([-99, -99], [99, 99]).map(kindOf)).size).toBe(5);
  });
});
