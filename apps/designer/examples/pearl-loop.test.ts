import { expect, it } from "vitest";
import type { LineMark, SymbolMark } from "../src/document/design";
import { isClosed } from "../src/document/lines";
import { Board, proofOf } from "../src/testing/boards";
import { isOneLoop, passesOnce, type Edge } from "../src/testing/loops";
import { example } from "../src/testing/pictures";
import type { Rule } from "../src/testing/solving";

const SIZE = 6;
const cellAt = (x: number, y: number) => `g1/f:${x},${y}`;
const WAYS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;

it("has one loop, which End shows as one closed line, and needs every pearl", () => {
  const board = new Board(example("pearl-loop"));
  const spots = [...Array(SIZE * SIZE).keys()].map((i) => [i % SIZE, Math.floor(i / SIZE)] as const);
  const edges = spots.flatMap(([x, y]): Edge[] => [...(x + 1 < SIZE ? [[cellAt(x, y), cellAt(x + 1, y)] as const] : []), ...(y + 1 < SIZE ? [[cellAt(x, y), cellAt(x, y + 1)] as const] : [])]);
  const edge = (a: string, b: string) => edges.findIndex((ends) => ends.includes(a) && ends.includes(b));
  const pearls = board.marks<SymbolMark>("symbol").map(([key, { look }]): Rule<number> => {
    const [x, y] = key.slice("symbol|g1/f:".length).split(",").map(Number) as [number, number];
    // The edges that leave the pearl each way, and behind them the next ones straight on. There is none over the rim.
    const near = WAYS.map(([dx, dy]) => edge(cellAt(x, y), cellAt(x + dx, y + dy)));
    const next = WAYS.map(([dx, dy]) => edge(cellAt(x + dx, y + dy), cellAt(x + 2 * dx, y + 2 * dy)));
    const cells = [...near, ...next].filter((one) => one >= 0);
    return {
      cells,
      holds: (values) => {
        const can = (one: number, value: number) => (one < 0 ? value === 0 : [undefined, value].includes(values[cells.indexOf(one)]));
        const passes = (...ways: number[]) => near.every((one, way) => can(one, ways.includes(way) ? 1 : 0));
        // Straight through an open pearl, with a turn right before or behind it. A turn on a black one, and straight on both ways.
        if (look.open) return [[0, 1], [2, 3]].some((ways) => passes(...ways) && ways.some((way) => can(next[way]!, 0)));
        return [0, 1].some((a) => [2, 3].some((b) => passes(a, b) && can(next[a]!, 1) && can(next[b]!, 1)));
      },
    };
  });
  expect(pearls).toHaveLength(5);
  const [[, loop], ...others] = board.marks<LineMark>("line", "end") as [[string, LineMark], ...unknown[]];
  expect([others.length, loop.runs.length, isClosed(loop)]).toEqual([0, 1, true]);
  const stops = loop.runs[0]!;
  const drawn = new Set(stops.slice(1).map((stop, i) => edge(stops[i]!, stop)));
  const { solutions, spare } = proofOf(edges.length, [0, 1], passesOnce(edges), pearls, isOneLoop(edges));
  expect(solutions).toEqual([edges.map((_, i) => (drawn.has(i) ? "1" : "0"))]);
  expect(spare).toBe(0);
});
