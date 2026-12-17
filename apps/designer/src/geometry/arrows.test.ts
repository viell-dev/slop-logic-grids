import { describe, expect, it } from "vitest";
import { samples } from "../testing/kinds";
import { arrowFrom, type Arrow } from "./arrows";
import { centreOf } from "./shape";

const BACK: Record<Arrow, Arrow> = { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft", ArrowUp: "ArrowDown", ArrowDown: "ArrowUp" };
const arrows = Object.keys(BACK) as Arrow[];

describe.each(samples())("The arrow keys on $name", ({ field: { lattice }, start }) => {
  it.each(arrows)("%s goes that way, and the opposite arrow comes back", (arrow) => {
    const next = arrowFrom(lattice, start, arrow);
    if (!next) return;
    const [a, b] = [centreOf(lattice, start), centreOf(lattice, next)];
    const way = { ArrowLeft: a[0] - b[0], ArrowRight: b[0] - a[0], ArrowUp: a[1] - b[1], ArrowDown: b[1] - a[1] }[arrow];
    expect(way).toBeGreaterThan(0);
    expect(arrowFrom(lattice, next, BACK[arrow], start)).toBe(start);
  });

  it("goes on for as long as a key is pressed", () => {
    for (const arrow of arrows) {
      const seen = new Set([start]);
      let [cell, before]: [string, string | null] = [start, null];
      for (let i = 0; i < 12; i++) {
        const next = arrowFrom(lattice, cell, arrow, before);
        if (!next) break;
        expect(seen.has(next)).toBe(false);
        seen.add(next);
        [before, cell] = [cell, next];
      }
    }
  });
});
