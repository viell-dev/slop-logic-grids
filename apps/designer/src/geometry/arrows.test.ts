import { describe, expect, it } from "vitest";
import { samples } from "../testing/kinds";
import { cellTowards, slantOf, stepped, wayOf, type Arrow, type Standing } from "./arrows";
import { centreOf, dot, subtract } from "./shape";

const BACK: Record<Arrow, Arrow> = { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft", ArrowUp: "ArrowDown", ArrowDown: "ArrowUp" };
const arrows = Object.keys(BACK) as Arrow[];

describe.each(samples())("The arrow keys on $name", ({ field: { lattice }, start }) => {
  const go = (from: Standing, arrow: Arrow) => stepped(from, wayOf(arrow), (cell, way) => cellTowards(lattice, cell, way));

  it.each(arrows)("%s goes that way, and the opposite arrow comes back", (arrow) => {
    const next = go({ place: start }, arrow);
    if (!next) return;
    expect(dot(subtract(centreOf(lattice, next.place), centreOf(lattice, start)), wayOf(arrow))).toBeGreaterThan(0);
    const back = go(next, BACK[arrow])!;
    expect(back.place).toBe(start);
    expect(go(back, arrow)!.place).toBe(next.place);
  });

  it("goes on for as long as a key is pressed", () => {
    for (const arrow of arrows) {
      const seen = new Set([start]);
      for (let at: Standing | null = { place: start }, i = 0; i < 12; i++) {
        at = go(at, arrow);
        if (!at) break;
        expect(seen.has(at.place)).toBe(false);
        seen.add(at.place);
      }
    }
  });
});

it("makes a slanted way of two arrows that are not opposite", () => {
  expect(slantOf(["ArrowRight", "ArrowDown"])).toEqual([Math.SQRT1_2, Math.SQRT1_2]);
  expect(slantOf(["ArrowLeft", "ArrowRight"])).toBeNull();
  expect(slantOf(["ArrowLeft"])).toBeNull();
  expect(slantOf(["ArrowLeft", "ArrowUp", "ArrowDown"])).toBeNull();
});
