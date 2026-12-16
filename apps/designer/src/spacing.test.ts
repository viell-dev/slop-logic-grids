import { describe, expect, it } from "vitest";
import type { Layout } from "./document";
import { MAX_EXTRA_GAP, NO_SPACING, spacing } from "./spacing";

const layoutOf = (changes: Partial<Layout> = {}): Layout => ({ gap: 0, added: [], removed: [], ...changes });

describe("spacing", () => {
  it("changes nothing when the layout inserts no space", () => {
    for (const layout of [layoutOf(), layoutOf({ gap: 0.4 }), layoutOf({ columnGaps: {}, rowGaps: {} })]) {
      const { x, y } = spacing(layout);
      for (const axis of [x, y]) {
        for (const value of [-1000, -3, -0.25, 0, 0.5, 7, 999.75]) {
          expect(axis.at(value)).toBe(value);
          expect(axis.inverse(value)).toBe(value);
        }
        expect(axis.start(-4)).toBe(-4);
        expect(axis.end(-4)).toBe(-3);
        expect(axis.gap(0)).toBe(0);
      }
    }
    expect(NO_SPACING.x.at(2.5)).toBe(2.5);
    expect(NO_SPACING.y.end(2)).toBe(3);
  });

  it("moves the cells past a boundary away from cell 0, which stays put", () => {
    const { x } = spacing(layoutOf({ columnGaps: { "2": 1, "5": 0.5 } }));
    expect([0, 1, 2, 4, 5, 6].map(x.start)).toEqual([0, 1, 3, 5, 6.5, 7.5]);
    expect([0, 1, 2, 4, 5].map(x.end)).toEqual([1, 2, 4, 6, 7.5]);
    expect([-3, -1].map(x.start)).toEqual([-3, -1]);
    expect(x.gap(2)).toBe(1);
    expect(x.gap(3)).toBe(0);
  });

  it("pushes the negative cells left or up for space at boundary 0 or below", () => {
    const { x, y } = spacing(layoutOf({ columnGaps: { "0": 2 }, rowGaps: { "-1": 1, "0": 0.5, "3": 1 } }));
    expect(x.start(0)).toBe(0);
    expect(x.end(-1)).toBe(-2);
    expect(x.start(-1)).toBe(-3);
    expect(x.start(5)).toBe(5);
    expect([-3, -2, -1, 0, 2, 3].map(y.start)).toEqual([-4.5, -3.5, -1.5, 0, 2, 4]);
    expect(y.end(-2)).toBe(-2.5);
  });

  it("keeps each axis to its own boundaries", () => {
    const { x, y } = spacing(layoutOf({ columnGaps: { "1": 1 } }));
    expect(x.start(1)).toBe(2);
    expect(y.start(1)).toBe(1);
  });

  it("puts a whole coordinate in the middle of the space and a fraction where it was in its cell", () => {
    const { x } = spacing(layoutOf({ columnGaps: { "0": 2, "2": 1 } }));
    expect(x.at(2)).toBe(2.5);
    expect(x.at(0)).toBe(-1);
    expect(x.at(1)).toBe(1);
    expect(x.at(3)).toBe(4);
    expect(x.at(1.75)).toBe(1.75);
    expect(x.at(2.25)).toBe(3.25);
    expect(x.at(-0.5)).toBe(-2.5);
    expect(x.at(-1)).toBe(-3);
  });

  it("maps a display position back, and all of the inserted space to its boundary", () => {
    const { x } = spacing(layoutOf({ columnGaps: { "0": 2, "2": 1 } }));
    for (const inside of [2, 2.01, 2.5, 2.99, 3]) expect(x.inverse(inside)).toBe(2);
    for (const inside of [-2, -1.3, 0]) expect(x.inverse(inside)).toBe(0);
    expect(x.inverse(1.75)).toBe(1.75);
    expect(x.inverse(3.25)).toBe(2.25);
    expect(x.inverse(-2.5)).toBe(-0.5);
    expect(x.inverse(40)).toBe(39);
    expect(x.inverse(-40)).toBe(-38);
    expect(x.inverse(Number.NaN)).toBeNaN();
    expect(x.inverse(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });

  it("returns every logical coordinate it displays, with awkward sizes", () => {
    const { x } = spacing(layoutOf({ columnGaps: { "-7": 0.1, "-2": 0.7, "0": 0.3, "1": 0.2, "4": 2.9, "900": 0.1 } }));
    for (let cell = -1000; cell < 1000; cell++) {
      expect(x.inverse(x.at(cell))).toBe(cell);
      expect(x.inverse(x.start(cell))).toBe(cell);
      expect(Math.floor(x.inverse(x.at(cell + 0.5)))).toBe(cell);
      expect(x.inverse(x.at(cell + 0.5))).toBeCloseTo(cell + 0.5, 9);
      // Neighbours share a side exactly unless space separates them.
      expect(x.start(cell + 1) - x.end(cell) > 0).toBe(x.gap(cell + 1) > 0);
      expect(x.end(cell)).toBeGreaterThan(x.start(cell));
    }
  });

  it("skips entries that name no boundary or add no space, and caps the rest", () => {
    const gaps = { "1": 0, "2": -1, "3": Number.NaN, "1.5": 1, "01": 1, "-0": 1, x: 1, "": 1, "4": 9, "6": "1" };
    const { x } = spacing(layoutOf({ columnGaps: gaps as unknown as Record<string, number> }));
    expect([1, 2, 3, 4, 6].map(x.gap)).toEqual([0, 0, 0, MAX_EXTRA_GAP, 0]);
    expect(MAX_EXTRA_GAP).toBe(3);
    expect(x.start(3)).toBe(3);
    expect(x.start(4)).toBe(7);
    expect(x.start(-5)).toBe(-5);
  });

  it("answers for each layout separately and leaves a frozen one unchanged", () => {
    const first = Object.freeze(layoutOf({ columnGaps: Object.freeze({ "1": 1 }) }));
    const second = layoutOf({ columnGaps: { "1": 2 } });
    for (let round = 0; round < 2; round++) {
      expect(spacing(first).x.start(1)).toBe(2);
      expect(spacing(second).x.start(1)).toBe(3);
    }
    expect(spacing(first)).toBe(spacing(first));
    expect(first).toEqual(layoutOf({ columnGaps: { "1": 1 } }));
  });
});
