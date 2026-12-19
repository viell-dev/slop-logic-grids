import { describe, expect, it } from "vitest";
import type { Key, Mark } from "../document/design";
import { DesignDocument } from "../document/document";
import { newDesign } from "../document/newDesign";
import { samples } from "../testing/kinds";
import { sceneOf } from "./scene";
import { covered, coveredBy, outlineShapes } from "./selected";
import type { Shape } from "./shapes";

const line = { look: { ink: "auto", width: 0.3, dash: "solid", ends: ["bulb", "none"] }, runs: [["g1/f:0,0", "g1/f:1,0", "g1/f:2,0"]] } as Mark;
const text = { look: { ink: "auto", size: 0.6, weight: 400, face: "sans" }, text: "5" } as Mark;
const fill = { look: { paint: "#ffcc00" } } as Mark;
const area = { look: { outline: "dashes", ink: "auto", width: 0.04 }, cells: ["g1/f:1,1", "g1/f:2,1"] } as Mark;

function outlines(marks: Record<Key, Mark>, pixel = 1 / 56) {
  const document = new DesignDocument(newDesign({ kind: "square", columns: 4, rows: 4 }));
  document.edit((draft) => { for (const [key, mark] of Object.entries(marks)) draft.set("start", key, mark); });
  return coveredBy(sceneOf(document), "start", Object.keys(marks)).map((one) => outlineShapes(one, pixel));
}
const widths = (shape: Shape | undefined) => (shape?.children ?? []).map(({ attributes }) => attributes["stroke-width"]);

describe("the outline of what is selected", () => {
  it("goes round a line and its bulb together, and keeps a pixel free", () => {
    const [[mask, around] = []] = outlines({ "line|#1": line });
    expect(mask!.tag).toBe("mask");
    expect(around!.attributes.mask).toBe(`url(#${mask!.attributes.id})`);
    const [wide, bulb] = [0.3 * 56, 2 * 56 * 0.36];
    // What is kept free, after the rectangle that lets the rest show.
    expect(widths(mask)).toEqual([undefined, wide + 2, bulb + 2].map((width) => width && expect.closeTo(width, 1)));
    // The white edge, and the line over it.
    expect(widths(around)).toEqual([wide + 8, bulb + 8, wide + 6, bulb + 6].map((width) => expect.closeTo(width, 1)));
  });

  it("is as wide on the screen at every zoom", () => {
    const [[, near] = []] = outlines({ "fill|g1/f:1,1": fill }, 1 / (4 * 56));
    expect(widths(near)).toEqual([2, 1.5]);
  });

  it("goes round each kind and each area by itself, so that what lies on another shows, and joins other marks of one kind", () => {
    const inner = { ...area, cells: ["g1/f:1,1"] } as Mark;
    const all = outlines({ "fill|g1/f:1,1": fill, "fill|g1/f:2,1": fill, "text|g1/f:1,1": text, "area|#1": area, "area|#2": inner });
    expect(all).toHaveLength(4);
    const parts = all.map(([, around]) => around!.children!.length);
    // Each time the edge and the line, for what is filled and for every width of stroke. An area has both: its line and its inside.
    expect(parts).toEqual([4, 4, 2, 2]);
    expect(String(all[2]![1]!.children![0]!.attributes.d).match(/M/g)).toHaveLength(2);
    expect(new Set(all.map(([mask]) => mask!.attributes.id)).size).toBe(4);
  });

  it("goes round the shape of a symbol, and round the circle of a character", () => {
    const symbol = (shape: unknown) => ({ look: { shape, ink: "auto", size: 0.5, open: false } }) as unknown as Mark;
    const around = (mark: Mark) => outlines({ "symbol|g1/f:1,1": mark })[0]![1]!.children!.map(({ attributes }) => String(attributes.d));
    const [square] = around(symbol("square"));
    const [character] = around(symbol({ character: "★" }));
    expect(square!.match(/Z/gi)).not.toBeNull();
    expect(character).toMatch(/h0$/);
  });

  it("is nothing around nothing", () => {
    expect(outlineShapes(covered([]), 1)).toEqual([]);
  });
});

describe.each(samples())("the outline on $name", ({ document }) => {
  it("goes round every mark there can be, at a place on the sheet", () => {
    const scene = sceneOf(document);
    for (const key of document.marks("start").keys()) {
      for (const { from, to } of coveredBy(scene, "start", [key])) expect([...from, ...to].every(Number.isFinite)).toBe(true);
    }
  });
});
