/** Texts that run on from their cell: where they begin, how they are drawn, and where the pointer and the caret find them. */
import { describe, expect, it } from "vitest";
import type { TextLook, TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { toSheet } from "../geometry/fields";
import { spotName, type Point } from "../geometry/names";
import { add, centreOf, distance, dot, outlineOf, pointOf, scale, sidesOf, subtract, turnedAround, widthOf } from "../geometry/shape";
import { samples } from "../testing/kinds";
import { caretBar } from "./caret";
import { marksAt } from "./hits";
import { extentOf, pictureOf } from "./picture";
import { sceneOf } from "./scene";
import type { Shape } from "./shapes";
import { estimate, layFree, layText, type Laid } from "./textShapes";
import { UNIT } from "./units";

const LOOK: TextLook = { ink: "auto", size: 0.4, weight: 400, face: "sans", runsOn: true };
const long = (turn = 0, text = "Alexander Samson"): TextMark => ({ look: LOOK, text, ...(turn && { turn }) });
const wayOf = (turn: number): Point => turnedAround([0, 0], turn)([1, 0]);
/** Where a text begins and ends. */
const endsOf = ({ at, width, size }: Laid, turn: number): [Point, Point] => {
  const half = scale(wayOf(turn), (width * size) / 2);
  return [subtract(at, half), add(at, half)];
};
/** How far a point is from the line through two others. */
const away = (p: Point, a: Point, b: Point): number => Math.abs(dot(subtract(p, a), [(b[1] - a[1]) / distance(a, b), (a[0] - b[0]) / distance(a, b)]));

describe.each(samples().filter(({ name }) => name !== "two stacked layers"))("a text that runs on, on $name", ({ document, field, start }) => {
  const { lattice } = field;
  const centre = centreOf(lattice, start);

  it.each([0, 90, -90, 180, 25])("begins at the edge of its cell and goes on the way it is turned, at its own size, turned by %i", (turn) => {
    const laid = layText(field, start, long(turn), undefined, estimate);
    expect(laid).toMatchObject({ lines: ["Alexander Samson"], size: 0.4 });
    const [begin, end] = endsOf(laid, turn);
    // It runs through the middle of the cell, from 0.06 of its width before the side behind that.
    const ahead = subtract(centre, begin);
    expect(ahead[0] * wayOf(turn)[1] - ahead[1] * wayOf(turn)[0]).toBeCloseTo(0);
    const edge = subtract(begin, scale(wayOf(turn), 0.06 * widthOf(lattice, start)));
    const outline = outlineOf(lattice, start);
    expect(Math.min(...outline.map((a, i) => away(edge, a, outline[(i + 1) % outline.length]!)))).toBeCloseTo(0);
    expect(dot(ahead, wayOf(turn))).toBeGreaterThan(0);
    expect(distance(begin, end)).toBeCloseTo(estimate("Alexander Samson") * 0.4);
  });

  it("is found at its far end, and the cell that it belongs to holds it", () => {
    document.edit((draft) => draft.set("start", `text|${start}`, long()));
    const scene = sceneOf(document);
    const [begin, end] = endsOf(layText(field, start, long()), 0).map((p) => toSheet(field, p)) as [Point, Point];
    const under = (p: Point) => marksAt(document, scene, "start", p, 0.001).under;
    expect(under(add(begin, [0.05, 0]))).toEqual([`text|${start}`]);
    expect(under(subtract(end, [0.05, 0]))).toEqual([`text|${start}`]);
    expect(under(add(end, [0.05, 0]))).toEqual([]);
    expect(marksAt(document, scene, "start", toSheet(field, centre), 0.001).here).toContain(`text|${start}`);
    document.undo();
  });
});

describe("a text that runs on", () => {
  const design = () => new DesignDocument(newDesign({ kind: "square", columns: 3, rows: 3 }));
  const field = design().fields.get("g1")!;
  const { lattice } = field;
  const cell = lattice.cell(1, 1);

  it("begins at the same line in every cell of a column, and so do all of its lines", () => {
    const begins = ["Al", "Alexander Samson", "7"].map((text, line) => endsOf(layText(field, lattice.cell(line, 1), long(0, text)), 0)[0][0]);
    for (const x of begins) expect(x).toBeCloseTo(1.06);
    const document = design();
    document.edit((draft) => draft.set("start", `text|${cell}`, long(0, "One\nand a longer one")));
    const text = pictureOf(document).find(({ tag }) => tag === "text") as Shape;
    expect(text.attributes).toMatchObject({ "text-anchor": "start", x: 1.06 * UNIT });
    expect(text.children!.map(({ attributes }) => attributes.x)).toEqual([1.06 * UNIT, 1.06 * UNIT]);
  });

  it("goes round its middle when it is turned, so that it still begins at the edge", () => {
    const document = design();
    document.edit((draft) => draft.set("start", `text|${cell}`, long(-90)));
    const [, turn] = pictureOf(document).flatMap(({ attributes: { transform } }) => /^rotate\(-90 ([\d.-]+) ([\d.-]+)\)$/.exec(String(transform)) ?? []);
    expect(Number(turn) / UNIT).toBeCloseTo(1.5);
    // It goes up, past the top of the grid, and the picture has room for it there.
    const { left, top, right, bottom } = extentOf(document, ["start"]);
    const [begin, end] = endsOf(layText(field, cell, long(-90)), -90);
    expect(begin[1]).toBeCloseTo(1.94);
    expect(top).toBeCloseTo(end[1]);
    expect([left, right, bottom]).toEqual([0, 3, 3]);
  });

  it("begins on a spot where a digit would, or at the edge where that is nearer", () => {
    const beginsAt = (spoke: number, size: number) => endsOf(layText(field, spotName(cell, spoke), { ...long(), look: { ...LOOK, size } }), 0)[0][0];
    const xOf = (spoke: number) => pointOf(lattice, spotName(cell, spoke))[0];
    const [left, right] = [0, 1, 2, 3, 4, 5, 6, 7].toSorted((a, b) => xOf(a) - xOf(b)).filter((_, i) => i % 7 === 0) as [number, number];
    expect(beginsAt(right, 0.2)).toBeCloseTo(xOf(right) - 0.058);
    expect(beginsAt(left, 0.2)).toBeCloseTo(xOf(left) - 0.058);
    expect(beginsAt(left, 1)).toBeCloseTo(1.042);
  });

  it("fits in as any other on a side, and beside another mark in its cell", () => {
    const [side] = sidesOf(lattice, cell) as [string];
    const plain: TextMark = { ...long(), look: { ink: "auto", size: 0.4, weight: 400, face: "sans" } };
    expect(layText(field, side, long())).toEqual(layText(field, side, plain));
    const [a, b] = [long(), long(0, "7")];
    const { size, width } = layText(field, cell, a, [a, b]);
    expect(size * width).toBeLessThan(0.9);
  });

  it("begins at its point when it is free", () => {
    for (const turn of [0, -90, 40]) {
      const [begin] = endsOf(layFree(long(turn), [4, 2]), turn);
      expect(distance(begin, [4, 2])).toBeCloseTo(0);
    }
  });

  it("has the caret at its beginning before a word is typed, and then at its end, turned as it is", () => {
    const document = design();
    const barOf = (waits: boolean, turn: number) => caretBar(document, "start", document.fields.get("g1")!, { place: cell }, waits, { size: 0.4, runsOn: true, turn });
    for (const [turn, first] of [[0, [1.06, 1.5]], [-90, [1.5, 1.94]]] as [number, Point][]) {
      expect(barOf(false, turn).turn).toBe(turn);
      expect(distance(barOf(false, turn).at, first)).toBeCloseTo(0);
      document.edit((draft) => draft.set("start", `text|${cell}`, long(turn)));
      const [, end] = endsOf(layText(field, cell, long(turn)), turn);
      const bar = barOf(true, turn);
      expect(bar.turn).toBe(turn);
      expect(distance(bar.at, add(end, scale(wayOf(turn), 0.06 * 0.4)))).toBeCloseTo(0);
      document.undo();
    }
  });
});
