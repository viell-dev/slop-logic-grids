import { describe, expect, it } from "vitest";
import type { TextLook, TextMark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { wedgeAt } from "../document/pieces";
import type { Point } from "../geometry/names";
import { caretPicture } from "./caret";
import type { Shape } from "./shapes";
import { UNIT } from "./units";

const LOOK: TextLook = { ink: "#000000", size: 0.6, weight: 400, face: "sans" };
const design = () => new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
const PIECE = wedgeAt(design().fields.get("g1")!.lattice, "g1/f:1,1", [1.5, 1.1]);
const PLACES = { cell: "g1/f:1,1", piece: PIECE, side: "g1/e:1,1,W", corner: "g1/v:1,1", spot: "g1/f:1,1#0", free: "@2.5,2.5" };

/** The caret on a place with a text that waits there, one that is written, or none. */
function caretAt(place: string, state: "empty" | "waits" | "written" | "held", mark: Partial<TextMark> = {}, heading: Point | null = [1, 0], taken = false) {
  const document = design();
  const target = place.startsWith("@") ? { place, key: "text|#1" } : { place };
  const text: TextMark = { look: LOOK, text: "12", ...(target.key ? { at: place } : {}), ...mark };
  if (state !== "empty") document.edit((draft) => draft.set("start", target.key ?? `text|${place}`, text));
  const caret = { field: document.fields.get("g1")!, target, heading, held: state === "held", taken };
  return caretPicture(document, "start", caret, state === "waits", LOOK);
}

const pathOf = (shape: Shape): string => String(shape.attributes.d);
/** The points of a path of straight lines, in cells. */
const pointsOf = (shape: Shape): Point[] =>
  [...pathOf(shape).matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [Number(x) / UNIT, Number(y) / UNIT]);

describe("the caret of Text", () => {
  it("outlines an empty place, with an arrow for the way typing goes and a bar", () => {
    for (const place of [PLACES.cell, PLACES.piece, PLACES.side, PLACES.corner, PLACES.spot]) expect(caretAt(place, "empty").shapes, place).toHaveLength(6);
    // Typing goes nowhere from a free text.
    expect(caretAt(PLACES.free, "empty").shapes).toHaveLength(3);
  });

  it("leaves what is typed free: no arrow, and the outline goes round the text on a place smaller than a cell", () => {
    for (const [name, place] of Object.entries(PLACES)) {
      const { shapes, bar } = caretAt(place, "waits");
      // The outline with its halo, and the bar.
      expect(shapes, name).toHaveLength(3);
      if (name === "cell" || name === "piece") expect(pathOf(shapes[0]!), name).toBe(pathOf(caretAt(place, "empty").shapes[0]!));
      else {
        const box = pointsOf(shapes[0]!);
        const [left, right] = [Math.min(...box.map(([x]) => x)), Math.max(...box.map(([x]) => x))];
        expect(box, name).toHaveLength(4);
        expect(right, name).toBeGreaterThan(bar.at[0]);
        // The bar follows the last character, so the text lies as far to the left of the middle.
        expect(left, name).toBeLessThan(left + right - bar.at[0]);
        expect(Math.max(...box.map(([, y]) => y)), name).toBeGreaterThan(bar.at[1] + bar.height / 2);
      }
    }
  });

  it("lays a wash over a text that the next key replaces, in place of the bar", () => {
    for (const [name, place] of Object.entries(PLACES)) {
      const { shapes } = caretAt(place, "waits", {}, [1, 0], true);
      // The outline with its halo, and the wash.
      expect(shapes, name).toHaveLength(3);
      expect(shapes[2]!.attributes.class, name).toBe("taken");
    }
    // There is nothing to take in an empty place.
    expect(caretAt(PLACES.cell, "empty", {}, [1, 0], true).shapes.some((shape) => shape.attributes.class === "taken")).toBe(false);
  });

  it("waits in an empty box for a label, which goes nowhere from its place", () => {
    const { shapes, bar } = caretAt(PLACES.spot, "empty", {}, null);
    // The box on white, its outline, and the bar.
    expect(shapes).toHaveLength(3);
    expect(shapes[0]!.attributes.fill).toBe("#ffffff");
    const box = pointsOf(shapes[0]!);
    expect(box).toHaveLength(4);
    const middle = (Math.min(...box.map(([x]) => x)) + Math.max(...box.map(([x]) => x))) / 2;
    expect(middle).toBeCloseTo(bar.at[0], 2);
    // A number that stands there already can still be read.
    expect(caretAt(PLACES.spot, "written", {}, null).shapes[0]!.attributes.fill).toBe("none");
  });

  it("goes round a character that its place keeps, without a bar", () => {
    const { shapes } = caretAt(PLACES.spot, "held", { text: "8" });
    expect(shapes).toHaveLength(2);
    expect(pathOf(shapes[0]!)).not.toBe(pathOf(caretAt(PLACES.spot, "empty").shapes[0]!));
  });

  it("goes round the backing of a text, and turns with it, but the outline of a cell never turns", () => {
    const wide = (mark: Partial<TextMark>) => Math.max(...pointsOf(caretAt(PLACES.corner, "waits", mark).shapes[0]!).map(([x]) => x));
    expect(wide({ look: { ...LOOK, backing: "ring" } })).toBeGreaterThan(wide({}));
    const turns = (place: string) => caretAt(place, "waits", { turn: 90 }).shapes.map((shape) => shape.attributes.transform);
    // The outline goes round the middle of the text, and the bar round its own, which then lies below that.
    expect(turns(PLACES.corner).slice(0, 2)).toEqual(["rotate(90 56 56)", "rotate(90 56 56)"]);
    expect(turns(PLACES.cell).slice(0, 2)).toEqual([undefined, undefined]);
    for (const [place, middle] of [[PLACES.corner, 1], [PLACES.cell, 1.5]] as const) {
      const { shapes, bar } = caretAt(place, "waits", { turn: 90 });
      expect(bar.at[0], place).toBeCloseTo(middle);
      expect(bar.at[1], place).toBeGreaterThan(middle);
      expect(shapes[2]!.attributes.transform, place).toMatch(/^rotate\(90 /);
    }
  });
});
