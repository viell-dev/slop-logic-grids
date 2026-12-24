import { describe, expect, it } from "vitest";
import { keyOf, type Key, type Mark, type SymbolMark, type TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toSheet, type Field } from "../geometry/fields";
import { partName, spotName, type Place, type Point } from "../geometry/names";
import { distance, mean, outlineOf, sidesOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { drawnIn, fakePage } from "../testing/page";
import { bodiesOf, boxAround, overlap, within, type Body } from "./bodies";
import { caretPicture } from "./caret";
import { previewShapes } from "./overlay";
import { gapsOn, sceneOf } from "./scene";
import { Sheet } from "./sheet";

type Share = "beside" | "over";
const text = (words: string, share?: Share, look: Partial<TextMark["look"]> = {}): TextMark =>
  ({ look: { ink: "#222222", size: 0.4, weight: 400, face: "sans", ...look }, text: words, ...(share ? { share } : {}) });
const symbol = (share?: Share, size = 0.3): SymbolMark => ({ look: { shape: "dot", ink: "#333333", size }, ...(share ? { share } : {}) });

const write = (document: DesignDocument, marks: Record<Key, Mark | undefined>) =>
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
const bodyOf = (document: DesignDocument, key: Key): Body => bodiesOf(sceneOf(document), "start", key, document.get("start", key)!)[0]!;
const middle = (body: Body): Point => {
  const [left, top, right, bottom] = boxAround(body);
  return [(left + right) / 2, (top + bottom) / 2];
};
const onSheet = (field: Field, cell: Place): Point[] => outlineOf(field.lattice, cell).map((p) => toSheet(field, p));

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("marks that share a place on $name", ({ document, field, start }) => {
  const places: [string, Place][] = [["a cell", start], ["a piece", partName(start, 0, 2)], ["a spot", spotName(start, 3)]];

  it.each(places)("stand in a row on %s when they are told to, inside its cell", (_, place) => {
    const keys = [keyOf("symbol", place), keyOf("text", place), `${keyOf("text", place)}~1`];
    write(document, { [keys[0]!]: symbol("beside"), [keys[1]!]: text("12", "beside"), [keys[2]!]: text("3", "beside") });
    const bodies = keys.map((key) => bodyOf(document, key));
    for (const [i, a] of bodies.entries()) for (const b of bodies.slice(i + 1)) expect(overlap(a, b)).toBe(false);
    const [x1, x2, x3] = bodies.map((body) => middle(body)[0]) as [number, number, number];
    expect(x1 < x2 && x2 < x3).toBe(true);
    if (place === start) for (const body of bodies) expect(within([onSheet(field, start)], middle(body))).toBe(true);
    // Without it they lie over each other around one point.
    write(document, { [keys[0]!]: symbol(), [keys[1]!]: text("12"), [keys[2]!]: text("3") });
    const [a, b, c] = keys.map((key) => middle(bodyOf(document, key))) as [Point, Point, Point];
    expect(Math.max(distance(a, b), distance(b, c))).toBeLessThan(0.02);
    document.undo();
    document.undo();
  });

  it("lie over each other on a side when they are told to, and the line opens for both", () => {
    const side = sidesOf(field.lattice, start)[0]!;
    const keys = [keyOf("symbol", side), keyOf("text", side)];
    write(document, { [keys[0]!]: symbol("over", 0.5), [keys[1]!]: text("1", "over", { size: 0.2 }) });
    const [a, b] = keys.map((key) => middle(bodyOf(document, key))) as [Point, Point];
    expect(distance(a, b)).toBeLessThan(0.02);
    expect(gapsOn(sceneOf(document), side)).toHaveLength(2);
    // One of them over a row of the others stands in the middle of it.
    write(document, { [keys[0]!]: symbol(undefined, 0.2), [`${keys[0]!}~1`]: { ...symbol(undefined, 0.2), look: { ...symbol().look, shape: "ring", size: 0.2 } } });
    const row = [keys[0]!, `${keys[0]!}~1`].map((key) => middle(bodyOf(document, key)));
    expect(distance(mean(row), middle(bodyOf(document, keys[1]!)))).toBeLessThan(0.02);
    expect(distance(row[0]!, row[1]!)).toBeGreaterThan(0.15);
    document.undo();
    document.undo();
  });
});

describe("marks that share a place", () => {
  const cell = "g1/f:1,1";

  it("are drawn after each change as they would be at once", () => {
    const page = fakePage();
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }, { dots: false, lines: "solid", frame: "heavy" }));
    const host = page.host();
    new Sheet(host, document);
    const [, side] = sidesOf(document.fields.get("g1")!.lattice, cell) as [Place, Place];
    const cage: Mark = { look: { outline: "dashes", ink: "#444444", width: 0.05 }, cells: [cell, "g1/f:2,1"] };
    const halo = text("12", "beside", { backing: "halo", size: 0.8 });
    const steps: Record<Key, Mark | undefined>[] = [
      { "area|#1": cage, [`text|${cell}`]: halo },
      { [`symbol|${cell}`]: symbol("beside", 0.6) },
      { [`text|${cell}~1`]: text("3", "beside") },
      { [`symbol|${cell}`]: undefined },
      { [`text|${cell}`]: text("12", undefined, { backing: "halo", size: 0.8 }), [`text|${cell}~1`]: text("3") },
      { [`symbol|${side}`]: symbol(), [`text|${side}`]: text("1"), [`text|${side}~1`]: text("2") },
      { [`text|${side}`]: text("1", "over") },
      { [`symbol|${side}`]: symbol("over"), [`text|${side}~1`]: text("2", "over") },
      { [`symbol|${side}`]: undefined },
    ];
    const same = () => {
      page.frame();
      const fresh = page.host();
      new Sheet(fresh, document);
      expect(drawnIn(host)).toEqual(drawnIn(fresh));
    };
    for (const step of steps) {
      write(document, step);
      same();
    }
    while (document.canUndo) {
      document.undo();
      same();
    }
  });

  it("show in the faint preview as they would stand, also in a cell", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    write(document, { [`text|${cell}`]: text("1", "beside") });
    const { shapes, hides } = previewShapes(sceneOf(document), [{ key: `text|${cell}~1`, value: text("2", "beside") }], cell);
    expect(shapes).toHaveLength(2);
    expect(hides).toEqual([`text|${cell}`]);
    // Where they lie over each other the one that is there stays as it is.
    write(document, { [`text|${cell}`]: text("1") });
    expect(previewShapes(sceneOf(document), [{ key: `text|${cell}~1`, value: text("2") }], cell).hides).toEqual([]);
  });

  it("have the caret around the text where it stands, beside a symbol too", () => {
    const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
    const field = document.fields.get("g1")!;
    const side = sidesOf(field.lattice, cell)[0]!;
    write(document, { [`symbol|${side}`]: symbol(), [`text|${side}`]: text("1") });
    const { bar } = caretPicture(document, "start", { field, target: { place: side, key: `text|${side}` }, heading: null }, true, { size: 0.4 });
    const [x] = middle(bodyOf(document, `text|${side}`));
    expect(bar.at[0]).toBeGreaterThan(x);
    expect(bar.at[0] - x).toBeLessThan(0.3);
  });
});
