/** Where the stacks of clue blocks stand on outlines of every form, with gaps between lines. */
import { describe, expect, it } from "vitest";
import { hexagon, rectangle } from "../document/newDesign";
import { chance } from "../testing/kinds";
import { cellsOf, edgeCells } from "./cells";
import { clueBlocks, clueRoom } from "./clues";
import { spacingOf, withGaps } from "./gaps";
import { KINDS } from "./kinds";
import type { Cell, Point } from "./names";
import { dot, outlineOf, subtract } from "./shape";

/** Whether two convex outlines share more than a line: no side of either one separates them. */
function share(a: readonly Point[], b: readonly Point[]): boolean {
  return [...a.map((p, i) => [p, a[(i + 1) % a.length]!]), ...b.map((p, i) => [p, b[(i + 1) % b.length]!])].every((ends) => {
    const [x, y] = subtract(ends[1]!, ends[0]!);
    const [first, second] = [a, b].map((outline) => outline.map((p) => dot(p, [-y, x])));
    return Math.min(...first!) < Math.max(...second!) - 1e-6 && Math.min(...second!) < Math.max(...first!) - 1e-6;
  });
}

/** A grid with holes, notches and gaps, and clue blocks on some of its sides, all chosen by chance. */
function example(kind: "square" | "triangle", seed: number) {
  const random = chance(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const base = KINDS[kind].lattice("g/");
  const printed = new Set<Cell>([...cellsOf(base, kind === "square" ? rectangle(5, 5) : hexagon(2))].filter(() => random() > 0.25));
  const gaps = base.axes.flatMap((axis) => [1, 2, 3].filter(() => random() < 0.3).map((before) => ({ axis, before, size: pick([0.2, 0.5, 1, 1.5, 2.5]) })));
  const shown = withGaps(base, spacingOf(base, printed, gaps));
  const sides = base.axes.flatMap((axis) => (["start", "end"] as const).map((end) => ({ axis, end }))).sort(() => random() - 0.5);
  const blocks = sides.slice(0, 2 + Math.floor(random() * 3)).map((side, i) =>
    ({ ...side, prefix: `b${i}/`, depth: pick([1, 2, 4]), slot: pick([0.5, 1, 1.7]), gap: pick([0, 0.12, 1]) }));
  return { base, shown, printed, blocks };
}

describe.each(["square", "triangle"] as const)("The stacks on %ss", (kind) => {
  it("lie on no printed cell and on no other stack, and every line has one or is left out", () => {
    let leftOut = 0;
    for (let seed = 0; seed < 40; seed++) {
      const { base, shown, printed, blocks } = example(kind, seed);
      const cells = [...printed].map((cell) => outlineOf(shown, cell));
      const made = clueBlocks(base, shown, printed, blocks);
      const slots: { stack: string; outline: Point[] }[] = made.flatMap((block, b) => block.lines.flatMap((line) =>
        Array.from({ length: blocks[b]!.depth }, (_, slot) => ({ stack: `${b} ${line}`, outline: outlineOf(block, block.cell(line, slot)) }))));
      slots.forEach(({ stack, outline }, i) => {
        expect(cells.some((cell) => share(cell, outline)), `stack ${stack} of seed ${seed}`).toBe(false);
        expect(slots.slice(0, i).some((other) => other.stack !== stack && share(other.outline, outline)), `stack ${stack} of seed ${seed}`).toBe(false);
      });
      made.forEach(({ lines, leftOut: none }, b) => {
        leftOut += none.length;
        expect([...lines, ...none].sort((p, q) => p - q)).toEqual([...new Set([...printed].map((cell) => base.lane(cell, blocks[b]!.axis)))].sort((p, q) => p - q));
      });
    }
    expect(leftOut).toBeGreaterThan(20);
  });

  it("are where the sides without a block would have them", () => {
    for (let seed = 0; seed < 20; seed++) {
      const { base, shown, printed, blocks } = example(kind, seed);
      const room = clueRoom(base, shown, printed, blocks, { slot: 1, gap: 0.12 });
      expect(room).toHaveLength(2 * base.axes.length - blocks.length);
      for (const { axis, end, lines, leftOut, rims } of room) {
        const added = clueBlocks(base, shown, printed, [...blocks, { prefix: "new/", axis, end, depth: 1, slot: 1, gap: 0.12 }]).at(-1)!;
        expect([lines, leftOut, rims]).toEqual([added.lines, added.leftOut, added.rims]);
      }
    }
  });

  it("need only the cells on the edge of the grid, those beside one that is not printed", () => {
    const { base, printed } = example(kind, 3);
    const beside = (cell: Cell) => base.axes.flatMap((axis) => ([1, -1] as const).map((dir) => base.step(cell, axis, dir)!.cell));
    expect(edgeCells(base, printed)).toEqual([...printed].filter((cell) => beside(cell).some((other) => !printed.has(other))));
  });
});
