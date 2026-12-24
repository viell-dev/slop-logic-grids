import { describe, expect, it } from "vitest";
import { SQUARE } from "../document/splits";
import type { Shape } from "../sheet/shapes";
import { UNIT } from "../sheet/units";
import { fillMark } from "../tools/fill";
import type { Using } from "../tools/toolbox";
import { nextMark, sampleOf } from "./sample";

const flat = (shapes: readonly Shape[]): Shape[] => shapes.flatMap((shape) => [shape, ...flat(shape.children ?? [])]);

describe("the sample of the next mark", () => {
  it("shows a paint on one whole cell, so that both halves of a split show as one tile", () => {
    const { shapes, box } = sampleOf("fill", fillMark({ paint: { split: ["#2f9c95", "#cdc7ba"] } }, SQUARE));
    expect(box).toBe(`0 0 ${5 * UNIT} ${UNIT}`);
    const painted = flat(shapes).filter((shape) => ["#2f9c95", "#cdc7ba"].includes(String(shape.attributes.fill)));
    expect(painted.map((shape) => shape.attributes.fill).sort()).toEqual(["#2f9c95", "#cdc7ba"]);
    // Every corner of the tile lies in the middle cell of the row that shows.
    const numbers = painted.flatMap((shape) => String(shape.attributes.d).match(/-?[\d.]+/g)!.map(Number));
    const xs = numbers.filter((_, i) => i % 2 === 0);
    const ys = numbers.filter((_, i) => i % 2 === 1);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([2 * UNIT, 3 * UNIT, 0, UNIT]);
  });

  it("shows a text that runs on at its own size, from the edge of a cell", () => {
    const using: Using = { tool: "text", settings: { ink: "auto", size: 0.4, weight: 400, face: "sans", runsOn: true, lands: "cell", turn: 0, single: false, continues: false } };
    const { shapes, box } = sampleOf("text", nextMark(using));
    expect(box).toBe(`0 0 ${5 * UNIT} ${UNIT}`);
    expect(flat(shapes).find(({ tag }) => tag === "text")!.attributes).toMatchObject({ x: 1.06 * UNIT, "font-size": 22.4 });
  });
});
