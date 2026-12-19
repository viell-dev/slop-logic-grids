import { describe, expect, it } from "vitest";
import { keyOf, type Key, type LineMark, type Mark, type SymbolMark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { readDesign } from "../document/readFile";
import { writeDesign } from "../document/writeFile";
import { toSheet } from "../geometry/fields";
import { halfName, spotName, type Place, type Point } from "../geometry/names";
import { centreOf, sidesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { drawnIn, fakePage } from "../testing/page";
import { boxAround, overlap, type Body } from "./bodies";
import { marksAt } from "./hits";
import { heightOf, LAYERS } from "./layers";
import { pictureOf } from "./picture";
import { sceneOf } from "./scene";
import { Sheet } from "./sheet";
import { pastNext, type Way } from "./stacking";

const fill: Mark = { look: { paint: "#ffcc00" } };
const border: Mark = { look: { ink: "#111111", width: 0.1, dash: "solid" } };
const text = (words = "5", more: Partial<TextMark> = {}): TextMark => ({ look: { ink: "#222222", size: 0.6, weight: 400, face: "sans" }, text: words, ...more });
const symbol = (size = 0.8, more: Partial<SymbolMark> = {}): SymbolMark => ({ look: { shape: "dot", ink: "#333333", size }, ...more });
const line = (...runs: Place[][]): LineMark => ({ look: { ink: "#b45309", width: 0.2, dash: "solid", ends: ["bulb", "none"] }, runs });
const area = (cells: Place[], wash?: "#eeeeee"): Mark => ({ look: { outline: "dashes", ink: "#444444", width: 0.05, ...(wash ? { wash } : {}) }, cells });

const write = (document: DesignDocument, marks: Record<Key, Mark>) =>
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
function press(document: DesignDocument, keys: readonly Key[], way: Way): Record<Key, number> {
  const orders = pastNext(document, ["start"], "start", keys, way);
  document.edit((draft) => { for (const [key, z] of orders) draft.set("start", key, { ...document.get("start", key)!, z }); });
  return Object.fromEntries(orders);
}
/** The marks at the middle of a cell, the top one first. */
const at = (document: DesignDocument, cell: Place): Key[] => {
  const field = document.fields.of(cell)!;
  return marksAt(document, sceneOf(document), "start", toSheet(field, centreOf(field.lattice, cell)), 0.01).under;
};

describe("what lies above what", () => {
  it("goes past whole groups, and the paper stays at the bottom", () => {
    const height = heightOf;
    expect([...LAYERS].sort((a, b) => height(a) - height(b))).toEqual([...LAYERS]);
    expect(height("start line +1")).toBeGreaterThan(height("start line"));
    expect(height("start line +1")).toBeLessThan(height("start border"));
    expect(height("start line +2")).toBeGreaterThan(height("start border"));
    expect(height("start line +2")).toBeLessThan(height("start symbol"));
    expect(height("start line -1")).toBeLessThan(height("start line"));
    expect(height("start line -1")).toBeGreaterThan(height("start area"));
    // Between the same two groups the order of the groups goes on.
    expect(height("start border +1")).toBeGreaterThan(height("start line +2"));
    expect(height("start symbol -1")).toBeGreaterThan(height("start line +2"));
    expect(height("start fill -999")).toBeGreaterThan(height("guides"));
    expect(height("end text +2")).toBeGreaterThan(height("end text +1"));
  });

  it("is a step past one thing at a time, and back again", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    const cell = "g1/f:1,1";
    write(document, { [`fill|${cell}`]: fill, [`text|${cell}`]: text(), [`symbol|${cell}`]: symbol(), "line|#1": line(["g1/f:0,1", cell]), "line|#2": line([cell, "g1/f:1,2"]) });
    const names = () => at(document, cell).map((key) => key.replace(`|${cell}`, ""));
    expect(names()).toEqual(["text", "symbol", "line|#2", "line|#1", "fill"]);
    // Over the other line, and still under the symbol and the digit.
    expect(press(document, ["line|#1"], 1)).toEqual({ "line|#1": 1 });
    expect(names()).toEqual(["text", "symbol", "line|#1", "line|#2", "fill"]);
    expect(press(document, ["line|#1"], 1)).toEqual({ "line|#1": 3 });
    expect(names()).toEqual(["text", "line|#1", "symbol", "line|#2", "fill"]);
    press(document, ["line|#1"], 1);
    expect(names()).toEqual(["line|#1", "text", "symbol", "line|#2", "fill"]);
    expect(press(document, ["line|#1"], 1)).toEqual({});
    for (const order of [["text", "line|#1", "symbol", "line|#2", "fill"], ["text", "symbol", "line|#1", "line|#2", "fill"], ["text", "symbol", "line|#2", "line|#1", "fill"], ["text", "symbol", "line|#2", "fill", "line|#1"]]) {
      press(document, ["line|#1"], -1);
      expect(names()).toEqual(order);
    }
    expect(press(document, ["line|#1"], -1)).toEqual({});
    // A digit that is written afterwards lies over what was brought over another line.
    press(document, ["line|#1"], 1);
    expect(names()).toEqual(["text", "symbol", "line|#2", "line|#1", "fill"]);
  });

  it("goes under the printed lines, where there are any", () => {
    const printed = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }, { dots: false, lines: "solid", frame: "heavy" }));
    const marks = { "line|#1": line(["g1/f:0,1", "g1/f:1,1"]), "text|g1/f:0,1": text(), "symbol|g1/f:3,3": symbol(0.6) };
    write(printed, marks);
    expect(press(printed, ["line|#1"], -1)).toEqual({ "line|#1": -3 });
    expect(heightOf("start line -3")).toBeLessThan(heightOf("printed"));
    // What keeps clear of every line has nothing to go under.
    expect(press(printed, ["symbol|g1/f:3,3"], -1)).toEqual({});
    const dots = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    write(dots, marks);
    expect(press(dots, ["line|#1"], -1)).toEqual({});
  });

  it("leaves out what nothing covers, and takes it back to its own group from the other side", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    write(document, { "line|#1": line(["g1/f:0,0", "g1/f:1,0"]), "line|#2": line(["g1/f:1,0", "g1/f:1,1"]), "line|#3": line(["g1/f:3,0", "g1/f:3,1"]) });
    expect(press(document, ["line|#1", "line|#3"], 1)).toEqual({ "line|#1": 1 });
    document.edit((draft) => draft.set("start", "line|#2", undefined));
    expect(press(document, ["line|#1"], 1)).toEqual({});
    expect(press(document, ["line|#1"], -1)).toEqual({ "line|#1": 0 });
  });

  it("keeps the order of marks that go together", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    const cell = "g1/f:1,1";
    // A disc with its digit, and a text between them that stays.
    write(document, { [`symbol|${cell}`]: symbol(), [`text|${cell}`]: text("1"), [`text|${cell}~1`]: text("2") });
    press(document, [`symbol|${cell}`, `text|${cell}~1`], 1);
    expect(at(document, cell)).toEqual([`text|${cell}~1`, `symbol|${cell}`, `text|${cell}`]);
    press(document, [`symbol|${cell}`, `text|${cell}~1`], -1);
    expect(at(document, cell)).toEqual([`text|${cell}`, `text|${cell}~1`, `symbol|${cell}`]);
  });

  it("moves a tinted area and a clue in colour in one piece when they come forward, and only as far as they must back", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    const cell = "g1/f:1,1";
    write(document, { "area|#1": area([cell, "g1/f:2,1"], "#eeeeee"), [`fill|${cell}`]: fill, "line|#2": line(["g1/f:0,1", cell]) });
    expect(at(document, cell)).toEqual(["line|#2", `fill|${cell}`, "area|#1"]);
    press(document, ["area|#1"], 1);
    expect(at(document, cell)).toEqual(["line|#2", "area|#1", `fill|${cell}`]);
    press(document, ["area|#1"], 1);
    expect(at(document, cell)).toEqual(["area|#1", "line|#2", `fill|${cell}`]);
    press(document, ["area|#1"], -1);
    press(document, ["area|#1"], -1);
    expect(at(document, cell)).toEqual(["line|#2", `fill|${cell}`, "area|#1"]);
  });
});

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("bringing forward on $name", ({ document, field, start }) => {
  it("goes by what marks cover, and not by what cell they are in", () => {
    const { lattice } = field;
    const [side, other] = sidesOf(lattice, start) as [Place, Place];
    // The half of another side that does not meet the first one.
    const away = lattice.ends(side).includes(lattice.ends(other)[0]) ? 1 : 0;
    write(document, {
      [keyOf("text", start)]: text("5", { look: { ...text().look, size: 0.3 } }), [keyOf("text", spotName(start, 1))]: text("1", { look: { ...text().look, size: 0.12 } }),
      [keyOf("symbol", side)]: symbol(0.2), [keyOf("border", side)]: border, [keyOf("border", halfName(other, away))]: border, [keyOf("fill", start)]: fill,
    });
    // The wall goes over the dot on it, and nothing lies over the dot.
    expect(press(document, [keyOf("border", side)], 1)).toEqual({ [keyOf("border", side)]: 2 });
    expect(press(document, [keyOf("border", side)], 1)).toEqual({});
    expect(press(document, [keyOf("text", spotName(start, 1))], 1)).toEqual({});
    // Back it goes under the paint, at the latest once it has gone past what lies on the side that it is near.
    let steps = 0;
    while (Object.keys(press(document, [keyOf("text", spotName(start, 1))], -1)).length) steps++;
    const { z } = document.get("start", keyOf("text", spotName(start, 1)))!;
    expect(heightOf(`start text -${-z!}`)).toBeLessThan(heightOf("start fill"));
    expect(steps).toBeLessThanOrEqual(3);
    while (document.canUndo) document.undo();
  });
});

describe("a design with marks brought forward", () => {
  const order = (shapes: readonly { attributes: Record<string, unknown> }[]) => shapes.map(({ attributes }) => attributes.fill ?? attributes.stroke);

  it("looks the same on the sheet after each step as drawn at once, in pictures, and from a file", () => {
    const page = fakePage();
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }, { dots: false, lines: "solid", frame: "heavy" }));
    const host = page.host();
    const sheet = new Sheet(host, document);
    const cell = "g1/f:1,1";
    const clue = text("7", { look: { ...text().look, ink: "auto", backing: "place", backingPaint: "#000000" } });
    const same = () => {
      page.frame();
      const fresh = page.host();
      new Sheet(fresh, document);
      expect(drawnIn(host)).toEqual(drawnIn(fresh));
    };
    write(document, { [`fill|${cell}`]: fill, [`text|${cell}`]: clue, [`symbol|${cell}`]: symbol(0.3), "line|#1": line(["g1/f:0,1", cell]), "area|#2": area([cell, "g1/f:2,1"], "#eeeeee"), [`border|${sidesOf(document.fields.get("g1")!.lattice, cell)[0]!}`]: border });
    same();
    const keys = [...document.marks("start").keys()];
    const before = order(pictureOf(document));
    for (const way of [1, 1, -1, -1, -1, 1] as const) {
      for (const key of keys) {
        press(document, [key], way);
        same();
      }
    }
    press(document, ["line|#1"], 1);
    expect(order(pictureOf(document))).not.toEqual(before);
    const again = new DesignDocument(readDesign(writeDesign(document.toDesign())));
    expect(pictureOf(again)).toEqual(pictureOf(document));
    while (document.canUndo) {
      document.undo();
      same();
    }
    sheet.dispose();
  });

  it("keeps the ink of what lies on a clue in colour right when that is brought forward and taken away", () => {
    const page = fakePage();
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    const host = page.host();
    const sheet = new Sheet(host, document);
    const clue = text("7", { z: 1, look: { ...text().look, backing: "place", backingPaint: "#000000" } });
    write(document, { "text|g1/f:1,1": clue, "symbol|g1/f:1,1": { look: { shape: "dot", ink: "auto", size: 0.3 } } });
    page.frame();
    document.edit((draft) => draft.set("start", "text|g1/f:1,1", undefined));
    page.frame();
    const fresh = page.host();
    new Sheet(fresh, document);
    expect(drawnIn(host)).toEqual(drawnIn(fresh));
    sheet.dispose();
  });
});

describe("whether two shapes overlap", () => {
  const box = (x: number, y: number, w = 1, h = 1): Body => ({ layer: "start fill", loops: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]], inside: [[x + w / 2, y + h / 2]] });
  const circle = (at: Point, radius: number): Body => ({ layer: "start symbol", circle: { at, radius } });
  const stroke = (width: number, ...run: Point[]): Body => ({ layer: "start line", strokes: { runs: [run], width } });

  it.each<[string, Body, Body, boolean]>([
    ["a cell and itself", box(0, 0), box(0, 0), true],
    ["two cells side by side", box(0, 0), box(1, 0), false],
    ["two cells at a corner", box(0, 0), box(1, 1), false],
    ["a cell and two that hold it", box(0, 0), box(0, 0, 2, 1), true],
    ["a box in a box", box(0, 0), box(0.4, 0.4, 0.1, 0.1), true],
    ["a cross of two boxes", box(0, 1, 3, 1), box(1, 0, 1, 3), true],
    ["a dot in a cell", box(0, 0), circle([0.5, 0.5], 0.1), true],
    ["a dot on a side", box(0, 0), circle([1, 0.5], 0.1), true],
    ["a dot that touches a side", box(0, 0), circle([1.1, 0.5], 0.1), false],
    ["a line through a cell", box(1, 0), stroke(0.1, [0.5, 0.5], [2.5, 0.5]), true],
    ["a line past a cell", box(1, 0), stroke(0.1, [0.5, 1.5], [2.5, 1.5]), false],
    ["a border on a side", box(0, 0), stroke(0.06, [0, 0], [1, 0]), true],
    ["two lines that cross", stroke(0.1, [0, 0], [1, 1]), stroke(0.1, [0, 1], [1, 0]), true],
    ["two lines that meet", stroke(0.1, [0, 0], [1, 0]), stroke(0.1, [1, 0], [1, 1]), true],
    ["two lines beside each other", stroke(0.1, [0, 0], [1, 0]), stroke(0.1, [0, 0.2], [1, 0.2]), false],
    ["a ring of cells and what is in its hole", { layer: "start wash", loops: [box(0, 0, 3, 3).loops![0]!, box(1, 1).loops![0]!.toReversed()], inside: [[0.5, 0.5]] }, circle([1.5, 1.5], 0.3), false],
  ])("%s", (_, a, b, expected) => {
    expect(overlap(a, b)).toBe(expected);
    expect(overlap(b, a)).toBe(expected);
  });

  it("has a box around it", () => {
    expect(boxAround(circle([1, 2], 0.5))).toEqual([0.5, 1.5, 1.5, 2.5]);
    expect(boxAround(stroke(0.2, [0, 0], [1, 0]))).toEqual([-0.1, -0.1, 1.1, 0.1]);
  });
});
