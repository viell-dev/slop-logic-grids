import { describe, expect, it } from "vitest";
import { keyOf, type Key, type LineMark, type Mark, type TextLook } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign, newGrid, type NewClues } from "../document/newDesign";
import { toSheet } from "../geometry/fields";
import { partName, spokeName, type Place, type Point } from "../geometry/names";
import { centreOf, middle, pointOf, sidesOf } from "../geometry/shape";
import { borderLines } from "../sheet/borderShapes";
import { chance, samples } from "../testing/kinds";
import { Erasing, ERASES_ALL, type Erases } from "./eraser";

const REACH = 0.07;
const LOOK = { dots: false, lines: "solid", frame: "heavy" } as const;

const fill = (paint = "#ffcc00"): Mark => ({ look: { paint } }) as Mark;
const border: Mark = { look: { ink: "#111111", width: 0.12, dash: "solid" } };
const text = (words: string, look: Partial<TextLook> = {}): Mark => ({ look: { ink: "auto", size: 0.6, weight: 400, face: "sans", ...look }, text: words });
const symbol = (size = 0.3): Mark => ({ look: { shape: "dot", ink: "auto", size } });
const line = (runs: Place[][]): LineMark => ({ look: { ink: "#cdc7ba", width: 0.3, dash: "solid", ends: ["none", "none"] }, runs });
const area = (cells: Place[], wash?: "#eeeeee"): Mark => ({ look: { outline: "dashes", ink: "auto", width: 0.04, ...(wash ? { wash } : {}) }, cells });

/** Marks by their places without the grid's name, as `kind|place`. */
function sheet(marks: Record<Key, Mark>, erases: Partial<Erases> = {}, clues: NewClues = { sides: [], slots: 1 }) {
  const design = newDesign({ kind: "square", columns: 6, rows: 6 }, LOOK, clues);
  const document = new DesignDocument(design);
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
  const highest = Math.max(0, ...Object.keys(marks).map((key) => Number(/\|#(\d+)$/.exec(key)?.[1] ?? 0)));
  while (highest && document.nextNumber() < highest) continue;
  const erasing = new Erasing(document, { ...ERASES_ALL, ...erases });
  const on = (point: Point) => toSheet(document.fields.get("g1")!, point);
  const press = (...way: Point[]) => {
    const pressed = erasing.press(on(way[0]!), REACH);
    for (const point of way.slice(1)) pressed.move(on(point));
    return pressed;
  };
  return { document, erasing, on, press, keys: () => [...document.marks("start").keys()].sort(), mark: (key: Key) => document.get("start", key) };
}

/** A cell with a digit on a fill in a cage, and a line through it. */
const STACK: Record<Key, Mark> = {
  "fill|g1/f:1,1": fill(), "text|g1/f:1,1": text("5"), "line|#1": line([["g1/f:1,1", "g1/f:2,1", "g1/f:3,1"]]), "area|#2": area(["g1/f:1,1", "g1/f:1,2"]),
};

describe("a click of the Eraser", () => {
  it("takes the whole top mark, and the next click the one below", () => {
    const { press, keys, document } = sheet(STACK);
    const left: string[][] = [];
    for (let i = 0; i < 4; i++) {
      press([1.5, 1.5]).release();
      left.push(keys());
    }
    expect(left).toEqual([["area|#2", "fill|g1/f:1,1", "line|#1"], ["area|#2", "fill|g1/f:1,1"], ["area|#2"], []]);
    for (let i = 0; i < 4; i++) document.undo();
    expect(keys()).toHaveLength(4);
  });

  it("changes nothing before it is let go, and is no step where nothing lies", () => {
    const { press, keys, document } = sheet(STACK);
    const { revision } = document;
    const pressed = press([1.5, 1.5]);
    expect(pressed.under[0]).toBe("text|g1/f:1,1");
    expect(keys()).toHaveLength(4);
    pressed.drop();
    press([4.5, 4.5]).release();
    expect([keys().length, document.revision]).toEqual([4, revision]);
  });

  it("leaves the kinds alone that are switched off, also on top", () => {
    const { press, keys } = sheet(STACK, { text: false, line: false });
    press([1.5, 1.5]).release();
    expect(keys()).toEqual(["area|#2", "line|#1", "text|g1/f:1,1"]);
    press([1.5, 1.5]).release();
    press([1.5, 1.5]).release();
    expect(keys()).toEqual(["line|#1", "text|g1/f:1,1"]);
  });

  it("takes one side of a border and one piece of a paint, as they are marks of their own", () => {
    const { press, keys } = sheet({ "border|g1/e:1,1,N": border, "border|g1/e:2,1,N": border, [`fill|${partName("g1/f:3,3", 0, 3)}`]: fill(), [`fill|${partName("g1/f:3,3", 4, 7)}`]: fill("#112233") });
    press([1.5, 1]).release();
    press([3.8, 3.2]).release();
    expect(keys()).toEqual(["border|g1/e:2,1,N", `fill|${partName("g1/f:3,3", 4, 7)}`]);
  });

  it("takes the number of a clue with its colour", () => {
    const { press, keys } = sheet({ "text|g1.top/f:2;0": text("4", { backing: "place", backingPaint: "#2f9c95" }) }, {}, { sides: [{ axis: "y", end: "start" }], slots: 2 });
    press([2.9, -0.2]).release();
    expect(keys()).toEqual([]);
  });
});

describe("a drag of the Eraser", () => {
  it("takes what it passes over, of every kind, as one step", () => {
    const { press, keys, mark, document } = sheet({
      ...STACK, "line|#1": line([["g1/f:1,1", "g1/f:2,1", "g1/f:3,1", "g1/f:4,1"]]), "fill|g1/f:2,1": fill(), "fill|g1/f:2,2": fill(), "border|g1/e:2,1,W": border, "border|g1/e:2,2,W": border, "symbol|g1/v:2,1": symbol(), "symbol|g1/e:3,1,W": symbol(),
    });
    press([0.5, 1.5], [3.1, 1.5]).release();
    expect(keys()).toEqual(["area|#2", "border|g1/e:2,2,W", "fill|g1/f:2,2", "line|#1", "symbol|g1/v:2,1"]);
    expect((mark("area|#2") as { cells: Place[] }).cells).toEqual(["g1/f:1,2"]);
    expect((mark("line|#1") as LineMark).runs).toEqual([["g1/f:3,1", "g1/f:4,1"]]);
    document.undo();
    expect(keys()).toHaveLength(10);
  });

  it("cuts a line in two, and leaves the rest of both", () => {
    const { press, document } = sheet({ "line|#1": line([["g1/f:0,1", "g1/f:1,1", "g1/f:2,1", "g1/f:3,1", "g1/f:4,1"]]) });
    press([2.5 - 0.3, 0.2], [2.2, 1.9]).release();
    const runs = [...document.marks("start").values()].map((mark) => (mark as LineMark).runs);
    expect(runs).toEqual([[["g1/f:0,1", "g1/f:1,1"]], [["g1/f:2,1", "g1/f:3,1", "g1/f:4,1"]]]);
  });

  it("crosses a line beside a stop without taking what goes on from there, and takes a bulb by its edge", () => {
    const bulb = { ...line([["g1/f:3,0", "g1/f:3,1", "g1/f:3,2", "g1/f:3,3"]]), look: { ink: "#cdc7ba", width: 0.3, dash: "solid", ends: ["bulb", "none"] } } as LineMark;
    const { press, document } = sheet({ "line|#1": bulb });
    const runs = () => [...document.marks("start").values()].map((mark) => (mark as LineMark).runs);
    press([2.5, 1.6], [4.5, 1.6]).release();
    expect(runs()).toEqual([[["g1/f:3,0", "g1/f:3,1"]], [["g1/f:3,2", "g1/f:3,3"]]]);
    press([2.5, 0.25], [4.5, 0.25]).release();
    expect(runs()).toEqual([[["g1/f:3,2", "g1/f:3,3"]]]);
  });

  it("finds a thin border also when the pointer has to be right on it", () => {
    const thin: Mark = { look: { ink: "#111111", width: 0.02, dash: "solid" } };
    const { document, on, keys } = sheet({ "border|g1/e:2,2,W": thin, "border|g1/e:3,2,W": thin });
    const pressed = new Erasing(document, ERASES_ALL).press(on([1.43, 2.5]), 0.001);
    pressed.move(on([3.6, 2.4]));
    pressed.release();
    expect(keys()).toEqual([]);
  });

  it("only takes the kinds that are switched on", () => {
    const { press, keys } = sheet(STACK, { text: false, symbol: false, border: false, line: false, area: false });
    press([0.5, 1.5], [3.1, 1.5]).release();
    expect(keys()).toEqual(["area|#2", "line|#1", "text|g1/f:1,1"]);
  });

  it("goes along a border without taking the ones that end there", () => {
    const along = [0, 1, 2, 3].map((x) => `border|g1/e:${x},2,N`);
    const across = [1, 2, 3].flatMap((x) => [`border|g1/e:${x},1,W`, `border|g1/e:${x},2,W`]);
    const { press, keys } = sheet(Object.fromEntries([...along, ...across].map((key) => [key, border])));
    // A hand is never quite straight.
    press([0.5, 2], [1, 2.1], [1.5, 1.95], [2.1, 1.92], [2.5, 2.04]).release();
    expect(keys()).toEqual([...across, "border|g1/e:3,2,N"].sort());
  });

  it("takes a border that it crosses", () => {
    const { press, keys } = sheet({ "border|g1/e:2,2,W": border, "border|g1/e:2,3,W": border, [`border|${spokeName("g1/f:3,2", 1)}`]: border });
    press([1.5, 2.3], [3.9, 2.3]).release();
    expect(keys()).toEqual(["border|g1/e:2,3,W"]);
  });

  it("brings back what the last step took when it backs up, and takes it again after that", () => {
    const cells = [1, 2, 3].map((x) => `fill|g1/f:${x},0`);
    const marks = Object.fromEntries([...cells, "text|g1/f:2,0", "text|g1/f:3,0"].map((key) => [key, key.startsWith("fill") ? fill() : text("7")]));
    const { press, keys } = sheet(marks);
    const pressed = press([0.5, 0.5], [3.5, 0.5]);
    expect(keys()).toEqual([]);
    pressed.move([2.5, 0.5]);
    expect(keys()).toEqual(["fill|g1/f:3,0", "text|g1/f:3,0"]);
    pressed.move([1.5, 0.5]);
    expect(keys()).toEqual(["fill|g1/f:2,0", "fill|g1/f:3,0", "text|g1/f:2,0", "text|g1/f:3,0"]);
    pressed.move([3.5, 0.5]);
    pressed.release();
    expect(keys()).toEqual([]);
  });

  it("goes on from one grid to another, and over what lies beside them", () => {
    const design = newDesign({ kind: "square", columns: 2, rows: 2 }, LOOK, { sides: [], slots: 1 });
    design.grids.set("g2", { ...newGrid({ kind: "triangle", side: 2 }, LOOK), name: "Grid 2", unit: 1, at: [4, 0] });
    const document = new DesignDocument(design);
    const there = [...document.fields.get("g2")!.cells][0]!;
    document.edit((draft) => {
      draft.set("start", "fill|g1/f:1,0", fill());
      draft.set("start", "text|#1", { ...text("Hi"), at: "@3,0.5" } as Mark);
      draft.set("start", keyOf("fill", there), fill());
    });
    const { lattice } = document.fields.get("g2")!;
    const pressed = new Erasing(document, ERASES_ALL).press([0.5, 0.5], REACH);
    pressed.move([3, 0.5]);
    pressed.move(toSheet(document.fields.get("g2")!, centreOf(lattice, there)));
    pressed.release();
    expect([...document.marks("start").keys()]).toEqual([]);
  });

  it("puts everything back when it is dropped", () => {
    const { press, keys, document } = sheet(STACK);
    const { revision } = document;
    const pressed = press([0.5, 1.5], [3.5, 1.5]);
    expect(keys()).toEqual(["area|#2"]);
    pressed.drop();
    expect(keys()).toHaveLength(4);
    expect(document.revision).toBeGreaterThanOrEqual(revision);
    document.undo();
    expect(keys()).toEqual([]);
  });

  it("takes the washed cells and the piece of a paint that it is in", () => {
    const cut = { [`border|${spokeName("g1/f:1,1", 0)}`]: border, [`border|${spokeName("g1/f:1,1", 4)}`]: border };
    const { press, keys } = sheet({ ...cut, "fill|g1/f:1,1": fill(), "area|#1": area(["g1/f:4,4", "g1/f:5,4"], "#eeeeee") });
    press([0.9, 1.8], [1.2, 1.8]).release();
    expect(keys().filter((key) => key.startsWith("fill"))).toEqual([`fill|${partName("g1/f:1,1", 0, 3)}`]);
    press([4.5, 4.5], [5.5, 4.5]).release();
    expect(keys().filter((key) => key.startsWith("area"))).toEqual([]);
  });
});

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("the Eraser on $name", ({ document, field, start }) => {
  const { lattice } = field;
  const on = (p: Point) => toSheet(field, p);
  const random = chance(7);

  it("takes the cells, the sides and the marks on them along its way, and the same at any speed", () => {
    const cells = [...field.cells];
    document.edit((draft) => {
      for (const cell of cells) {
        draft.set("start", keyOf("fill", cell), fill());
        draft.set("start", keyOf("text", cell), text("5", { size: 0.2 }));
      }
      for (const side of sidesOf(lattice, start)) draft.set("start", keyOf("border", side), border);
    });
    const erasing = new Erasing(document, ERASES_ALL);
    const from = centreOf(lattice, start);
    for (const [i, side] of sidesOf(lattice, start).entries()) {
      const to = pointOf(lattice, side);
      const left = [1, 7].map((moves) => {
        const pressed = erasing.press(on(from), REACH);
        for (let k = 1; k <= moves; k++) pressed.move(on([from[0] + ((to[0] - from[0]) * k) / moves, from[1] + ((to[1] - from[1]) * k) / moves]));
        const keys = [...document.marks("start").keys()].sort();
        pressed.drop();
        return keys;
      });
      expect(left[0], side).toEqual(left[1]);
      for (const key of [keyOf("fill", start), keyOf("text", start)]) expect(left[0]).not.toContain(key);
      // Where a gap runs along a side, it is drawn on both edges, and the pointer comes to the nearer one first.
      expect(left[0]!.includes(keyOf("border", side)), side).toBe(!borderLines(field, side).length);
      for (const other of sidesOf(lattice, start).filter((_, k) => k !== i)) expect(left[0]!.includes(keyOf("border", other)), other).toBe(true);
    }
    // Over the whole grid and back by chance, and one step puts everything back.
    const before = [...document.marks("start")];
    const pressed = erasing.press(on(from), REACH);
    for (let i = 0; i < 12; i++) pressed.move(on(middle(centreOf(lattice, cells[Math.floor(random() * cells.length)]!), from)));
    pressed.release();
    expect(document.marks("start").size).toBeLessThan(before.length);
    document.undo();
    expect(new Map(document.marks("start"))).toEqual(new Map(before));
    document.undo();
  });
});
