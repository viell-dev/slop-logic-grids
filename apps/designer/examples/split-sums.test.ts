import { expect, it } from "vitest";
import type { Key, TextMark } from "../src/document/design";
import { example } from "../src/testing/pictures";

const SIZE = 5;
/** The piece of a cut cell above its cut, and the one below, with the way that the cells of its sum go. */
const PIECES = [["0-3", 1, 0], ["4-7", 0, 1]] as const;

it("has fourteen dark cells, nine cuts, thirteen totals and one solution", () => {
  const document = example("split-sums");
  const dark = (x: number, y: number): boolean => x >= SIZE || y >= SIZE || document.get("start", `fill|g1/f:${x},${y}` as Key) !== undefined;
  const all = Array.from({ length: SIZE * SIZE }, (_, i) => [i % SIZE, Math.floor(i / SIZE)] as const);
  const white = all.filter(([x, y]) => !dark(x, y)).map(String);
  const sums = all.flatMap(([x, y]) => PIECES.flatMap(([piece, dx, dy]) => {
    const total = document.get("start", `text|g1/p:${x},${y},${piece}` as Key) as TextMark | undefined;
    const cells: string[] = [];
    for (let i = 1; !dark(x + dx * i, y + dy * i); i++) cells.push(String([x + dx * i, y + dy * i]));
    // A run has a total exactly where a dark cell stands before it.
    expect(total !== undefined, `${x},${y} ${piece}`).toBe(dark(x, y) && cells.length > 0);
    return total ? [{ total: Number(total.text), cells }] : [];
  }));
  const cuts = all.filter(([x, y]) => document.get("start", `border|g1/r:${x},${y},0` as Key));
  expect([all.length - white.length, cuts.length, sums.length]).toEqual([14, 9, 13]);

  const solutions: string[] = [];
  const digits = new Map<string, number>();
  const fits = ({ total, cells }: (typeof sums)[number]): boolean => {
    const known = cells.flatMap((cell) => digits.get(cell) ?? []);
    const sum = known.reduce((a, b) => a + b, 0);
    return new Set(known).size === known.length && (known.length === cells.length ? sum === total : sum < total);
  };
  const go = (at: number): void => {
    const cell = white[at];
    if (cell === undefined) return void solutions.push([...digits.values()].join(""));
    for (let digit = 1; digit <= 9; digit++) {
      digits.set(cell, digit);
      if (sums.every((sum) => !sum.cells.includes(cell) || fits(sum))) go(at + 1);
    }
    digits.delete(cell);
  };
  go(0);
  expect(solutions).toEqual(["75489136289"]);
});
