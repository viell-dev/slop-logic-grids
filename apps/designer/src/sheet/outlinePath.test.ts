/** Outlines whose corners turn in arcs, and the openings that boxes leave in them. */
import { describe, expect, it } from "vitest";
import type { Point } from "../geometry/names";
import { partedPaths, roundedPath as roundedIn } from "./outlinePath";

/** Paths are written in pixels of the sheet, 56 to a cell, so the outlines here are given in pixels as well. */
const cells = (points: readonly Point[]): Point[] => points.map(([x, y]) => [x / 56, y / 56]);
const parted = (loop: readonly Point[], radius: number, boxes: readonly (readonly Point[])[]) => partedPaths(cells(loop), radius / 56, boxes.map(cells));
const partedPath = (...given: Parameters<typeof parted>) => parted(...given)?.map(({ d }) => d).join("") ?? null;
const roundedPath = (loop: readonly Point[], radius: number) => roundedIn(cells(loop), radius / 56);

const SQUARE: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
const box = (left: number, top: number, right: number, bottom: number): Point[] => [[left, top], [right, top], [right, bottom], [left, bottom]];

/** Points along a path of lines and arcs, close together. */
function along(d: string): Point[] {
  const points: Point[] = [];
  let last: Point = [0, 0];
  for (const [, command, rest] of d.matchAll(/([MLA])([^MLAZ]*)/g)) {
    const numbers = rest!.trim().split(/\s+/).map(Number);
    const to = numbers.slice(-2) as [number, number];
    if (command === "M") points.push(to);
    else if (command === "L") for (let i = 1; i <= 50; i++) points.push([last[0] + ((to[0] - last[0]) * i) / 50, last[1] + ((to[1] - last[1]) * i) / 50]);
    else {
      // Every arc here is less than half a turn, so it bulges to one side of its chord, by the height its radius gives.
      const [radius, , , , sweep] = numbers as [number, number, number, number, number, number, number];
      const [mx, my] = [(last[0] + to[0]) / 2, (last[1] + to[1]) / 2];
      const [dx, dy] = [to[0] - last[0], to[1] - last[1]];
      const chord = Math.hypot(dx, dy);
      const off = Math.sqrt(Math.max(0, radius * radius - (chord / 2) ** 2)) * (sweep ? -1 : 1);
      const [cx, cy] = [mx + (-dy / chord) * -off, my + (dx / chord) * -off];
      const [from, until] = [Math.atan2(last[1] - cy, last[0] - cx), Math.atan2(to[1] - cy, to[0] - cx)];
      let by = until - from;
      if (sweep && by < 0) by += 2 * Math.PI;
      if (!sweep && by > 0) by -= 2 * Math.PI;
      for (let i = 1; i <= 50; i++) points.push([cx + radius * Math.cos(from + (by * i) / 50), cy + radius * Math.sin(from + (by * i) / 50)]);
    }
    last = to;
  }
  return points;
}
const inside = ([x, y]: Point, [a, , c]: Point[]) => x > a![0] + 0.02 && x < c![0] - 0.02 && y > a![1] + 0.02 && y < c![1] - 0.02;

describe("an outline that boxes open", () => {
  it("leaves the stretches in a box out, and goes on past the start of the loop as one path", () => {
    expect(partedPath(SQUARE, 0, [box(-20, -20, 20, 20)])).toBe("M20 0L100 0L100 100L0 100L0 20");
    expect(partedPath(SQUARE, 0, [box(40, -10, 60, 10), box(90, 30, 110, 50)])).toBe("M100 50L100 100L0 100L0 0L40 0M60 0L100 0L100 30");
  });

  it("is left alone where no box reaches it, and is gone where boxes cover all of it", () => {
    expect(partedPath(SQUARE, 0, [box(20, 20, 80, 80)])).toBeNull();
    expect(partedPath(SQUARE, 30, [box(20, 20, 80, 80)])).toBeNull();
    expect(partedPath(SQUARE, 30, [box(-10, -10, 110, 110)])).toBe("");
  });

  it("tells how long each stretch is, also around an arc", () => {
    const lengths = (radius: number, ...boxes: Point[][]) => parted(SQUARE, radius, boxes)!.map(({ length }) => Math.round(length * 56));
    expect(lengths(0, box(40, -10, 60, 10), box(90, 30, 110, 50))).toEqual([290, 70]);
    // Three quarters of a circle and the sides between them, without what the box takes of two sides.
    expect(lengths(50, box(-10, -10, 50, 50))).toEqual([Math.round(0.75 * 2 * Math.PI * 50)]);
  });

  it("opens an arc where the box begins and ends on it, whichever way the box is turned", () => {
    const corner = box(-10, -10, 25, 25);
    const d = partedPath(SQUARE, 30, [corner])!;
    const points = along(d);
    expect(points.some((p) => inside(p, corner))).toBe(false);
    // Both ends of the opening lie on the edge of the box, and the rest of the outline stays as it was.
    const [start, end] = [points[0]!, points.at(-1)!];
    expect([Math.max(...start), Math.max(...end)].map((value) => Number(value.toFixed(1)))).toEqual([25, 25]);
    expect(points.length).toBeGreaterThan(along(roundedPath(SQUARE, 30)).length * 0.9);
    const turned: Point[] = [[0, -20], [20, 0], [0, 20], [-20, 0]];
    const rest = along(partedPath(SQUARE, 30, [turned])!);
    expect(rest.some(([x, y]) => Math.abs(x) + Math.abs(y) < 19.9)).toBe(false);
  });
});
